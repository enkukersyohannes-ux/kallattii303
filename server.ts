import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import {createServer as createViteServer} from 'vite';
import {createFinancialRouter} from './serverFinancial.ts';
import {createUssdRouter} from './serverUssd.ts';
import {
  checkSupabaseHealth,
  getSupabaseAdmin,
} from './serverSupabase.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const COMMUNITY_DB_PATH = path.join(DATA_DIR, 'community_reports_table.json');
const SURVIVOR_DB_PATH = path.join(DATA_DIR, 'survivor_vault_table.json');

// Separate encryption / signing keys per table & purpose (never hardcoded literals)
const COMMUNITY_ENCRYPTION_KEY = deriveKey32(
  process.env.COMMUNITY_REPORT_KEY || crypto.randomBytes(32).toString('hex')
);
const CHALLENGE_HMAC_KEY = deriveKey32(
  process.env.CHALLENGE_HMAC_KEY || crypto.randomBytes(32).toString('hex')
);
const RATE_LIMIT_SALT = crypto.randomBytes(16).toString('hex');

function deriveKey32(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFileAtomic(filePath: string, data: unknown): void {
  ensureDataDir();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function encryptCommunityPayload(plaintextObj: unknown): {iv: string; tag: string; ciphertext: string} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', COMMUNITY_ENCRYPTION_KEY, iv);
  const json = JSON.stringify(plaintextObj);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

interface CommunityStoredRow {
  id: string;
  createdAt: string;
  encryptedBlob: {iv: string; tag: string; ciphertext: string};
  recipientId: string;
  deliveryStatus: 'stored_for_intake';
}

interface SurvivorEncryptedReport {
  id: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

interface SurvivorEncryptedContacts {
  iv: string;
  ciphertext: string;
  updatedAt: string;
}

interface SurvivorVaultRow {
  vaultId: string;
  clientSalt: string;
  serverSalt: string;
  verifierHash: string;
  createdAt: string;
  reports: SurvivorEncryptedReport[];
  encryptedContacts: SurvivorEncryptedContacts | null;
}

// Identity-free sliding window rate limiter (hashed ephemeral key, no raw IP stored)
const rateBucketMap = new Map<string, number[]>();

function isRateLimited(req: express.Request): boolean {
  const rawAddr = req.ip || req.socket.remoteAddress || 'unknown';
  const ua = req.get('user-agent') || '';
  const bucketKey = crypto
    .createHmac('sha256', RATE_LIMIT_SALT)
    .update(`${rawAddr}|${ua}`)
    .digest('hex');

  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 8;

  const history = (rateBucketMap.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (history.length >= maxRequests) {
    rateBucketMap.set(bucketKey, history);
    return true;
  }
  history.push(now);
  rateBucketMap.set(bucketKey, history);
  return false;
}

function verifyChallengeToken(token: string, issuedAt: number): boolean {
  if (!token || typeof token !== 'string' || !Number.isFinite(issuedAt)) return false;
  const now = Date.now();
  // Must be opened at least 1.2s ago and not older than 2 hours
  if (now - issuedAt < 1200 || now - issuedAt > 2 * 60 * 60 * 1000) {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', CHALLENGE_HMAC_KEY)
    .update(`${nonce}:${issuedAt}`)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedSig, 'hex'));
  } catch {
    return false;
  }
}

function hashVerifierWithServerSalt(authVerifier: string, serverSalt: string): string {
  return crypto.scryptSync(authVerifier, serverSalt, 32).toString('hex');
}

function verifyVaultAuth(vault: Pick<SurvivorVaultRow, 'serverSalt' | 'verifierHash'>, authVerifier: string): boolean {
  if (!authVerifier || typeof authVerifier !== 'string' || authVerifier.length < 32) {
    return false;
  }
  const computed = hashVerifierWithServerSalt(authVerifier, vault.serverSalt);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(computed, 'hex'),
      Buffer.from(vault.verifierHash, 'hex')
    );
  } catch {
    return false;
  }
}

function isValidHex64(val: unknown): val is string {
  return typeof val === 'string' && /^[a-f0-9]{64}$/i.test(val);
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function getVaultRecord(vaultId: string): Promise<SurvivorVaultRow | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
    return vaults[vaultId] || null;
  }
  const {data: vaultRow, error: vaultErr} = await supabase
    .from('survivor_vaults')
    .select('vault_id, client_salt, server_salt, verifier_hash, encrypted_contacts, created_at')
    .eq('vault_id', vaultId)
    .maybeSingle();
  if (vaultErr) throw new Error('Vault read failed', {cause: vaultErr});
  if (!vaultRow) return null;

  const {data: reportRows, error: repErr} = await supabase
    .from('survivor_reports')
    .select('id, iv, ciphertext, created_at')
    .eq('vault_id', vaultId)
    .order('created_at', {ascending: false});
  if (repErr) throw new Error('Reports read failed', {cause: repErr});

  return {
    vaultId: String(vaultRow.vault_id),
    clientSalt: String(vaultRow.client_salt),
    serverSalt: String(vaultRow.server_salt),
    verifierHash: String(vaultRow.verifier_hash),
    createdAt: String(vaultRow.created_at),
    encryptedContacts: (vaultRow.encrypted_contacts as SurvivorEncryptedContacts | null) ?? null,
    reports: (reportRows || []).map((r) => ({
      id: String(r.id),
      iv: String(r.iv),
      ciphertext: String(r.ciphertext),
      createdAt: String(r.created_at),
    })),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '4mb'}));

  // Prevent caching of any API endpoint
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const health = await checkSupabaseHealth();
    res.json({
      ok: true,
      persistenceMode: health.configured ? 'supabase' : 'local_json',
      supabaseConfigured: health.configured,
      supabaseConnected: health.connected,
      schemaReady: health.schemaReady,
    });
  });

  // Identity-free challenge for Community Notes bot protection
  app.get('/api/community-challenge', (_req, res) => {
    const nonce = crypto.randomBytes(16).toString('hex');
    const issuedAt = Date.now();
    const sig = crypto
      .createHmac('sha256', CHALLENGE_HMAC_KEY)
      .update(`${nonce}:${issuedAt}`)
      .digest('hex');
    res.json({
      challengeToken: `${nonce}.${sig}`,
      issuedAt,
    });
  });

  // Transparent named recipient & response arrangement status
  app.get('/api/community-recipient', (_req, res) => {
    res.json({
      recipientId: 'ewla-intake-desk-et',
      recipientName: 'Ethiopian Women Lawyers Association (EWLA) & Local Safe Support Desk',
      arrangementStatus: process.env.COMMUNITY_RECIPIENT_WEBHOOK_URL
        ? 'verified_forwarding_active'
        : 'local_encrypted_intake_only',
      liveForwardingEnabled: Boolean(process.env.COMMUNITY_RECIPIENT_WEBHOOK_URL),
    });
  });

  // Community Notes submission (strictly isolated table, key, and policy)
  app.post('/api/community-notes', async (req, res) => {
    try {
      if (isRateLimited(req)) {
        res.status(429).json({ok: false, errorKey: 'notes.rateLimited'});
        return;
      }

      const body = req.body || {};
      if (typeof body.website_url === 'string' && body.website_url.trim().length > 0) {
        res.status(400).json({ok: false, errorKey: 'notes.validationFailed'});
        return;
      }

      if (!verifyChallengeToken(body.challengeToken, Number(body.issuedAt))) {
        res.status(400).json({ok: false, errorKey: 'notes.botCheckFailed'});
        return;
      }

      const whatHappened = cleanText(body.whatHappened, 1500);
      const whenHappened = cleanText(body.whenHappened, 200);
      const whereHappened = cleanText(body.whereHappened, 300);
      const whoNeedsHelp = cleanText(body.whoNeedsHelp, 120);
      const immediateDanger = cleanText(body.immediateDanger, 60);
      const helpNeeded = Array.isArray(body.helpNeeded)
        ? body.helpNeeded.map((x: unknown) => cleanText(x, 60)).filter(Boolean).slice(0, 8)
        : [];
      const extraDetails = cleanText(body.extraDetails, 1500);

      if (
        !whatHappened ||
        !whenHappened ||
        !whereHappened ||
        !whoNeedsHelp ||
        !immediateDanger ||
        helpNeeded.length === 0
      ) {
        res.status(400).json({ok: false, errorKey: 'notes.missingRequired'});
        return;
      }

      const reportPayload = {
        whatHappened,
        whenHappened,
        whereHappened,
        whoNeedsHelp,
        immediateDanger,
        helpNeeded,
        extraDetails,
      };

      const row: CommunityStoredRow = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        encryptedBlob: encryptCommunityPayload(reportPayload),
        recipientId: 'ewla-intake-desk-et',
        deliveryStatus: 'stored_for_intake',
      };

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const existing = readJsonFile<CommunityStoredRow[]>(COMMUNITY_DB_PATH, []);
        existing.push(row);
        writeJsonFileAtomic(COMMUNITY_DB_PATH, existing);
      } else {
        const {error} = await supabase.from('community_reports').insert({
          id: row.id,
          created_at: row.createdAt,
          encrypted_blob: row.encryptedBlob,
          recipient_id: row.recipientId,
          delivery_status: row.deliveryStatus,
        });
        if (error) throw error;
      }

      res.status(201).json({
        ok: true,
        id: row.id,
        saved: true,
        deliveredToExternalOrg: false,
        messageKey: 'notes.savedHonest',
      });
    } catch (err) {
      console.error('Community note save error:', err);
      res.status(500).json({ok: false, errorKey: 'notes.validationFailed'});
    }
  });

  // Survivor Vault Endpoints (Zero-knowledge client encryption + separate storage)
  app.post('/api/survivor-vault/challenge-salt', async (req, res) => {
    try {
      const {vaultId} = req.body || {};
      if (!isValidHex64(vaultId)) {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        const vault = vaults[vaultId];
        if (!vault) {
          res.json({ok: true, exists: false, clientSalt: null});
          return;
        }
        res.json({ok: true, exists: true, clientSalt: vault.clientSalt});
        return;
      }

      const {data, error} = await supabase
        .from('survivor_vaults')
        .select('client_salt')
        .eq('vault_id', vaultId)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        res.json({ok: true, exists: false, clientSalt: null});
        return;
      }
      res.json({ok: true, exists: true, clientSalt: data.client_salt});
    } catch (err) {
      console.error('Challenge salt error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.post('/api/survivor-vault/register', async (req, res) => {
    try {
      const {vaultId, clientSalt, authVerifier} = req.body || {};
      if (
        !isValidHex64(vaultId) ||
        typeof clientSalt !== 'string' ||
        clientSalt.length < 16 ||
        typeof authVerifier !== 'string' ||
        authVerifier.length < 32
      ) {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }

      const serverSalt = crypto.randomBytes(16).toString('hex');
      const verifierHash = hashVerifierWithServerSalt(authVerifier, serverSalt);
      const createdAt = new Date().toISOString();

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        if (vaults[vaultId]) {
          res.status(409).json({ok: false, errorKey: 'vault.alreadyExists'});
          return;
        }
        vaults[vaultId] = {
          vaultId,
          clientSalt,
          serverSalt,
          verifierHash,
          createdAt,
          reports: [],
          encryptedContacts: null,
        };
        writeJsonFileAtomic(SURVIVOR_DB_PATH, vaults);
        res.status(201).json({ok: true});
        return;
      }

      const {data: existing, error: checkErr} = await supabase
        .from('survivor_vaults')
        .select('vault_id')
        .eq('vault_id', vaultId)
        .maybeSingle();
      if (checkErr) throw checkErr;
      if (existing) {
        res.status(409).json({ok: false, errorKey: 'vault.alreadyExists'});
        return;
      }

      const {error: insErr} = await supabase.from('survivor_vaults').insert({
        vault_id: vaultId,
        client_salt: clientSalt,
        server_salt: serverSalt,
        verifier_hash: verifierHash,
        encrypted_contacts: null,
        created_at: createdAt,
      });
      if (insErr) throw insErr;
      res.status(201).json({ok: true});
    } catch (err) {
      console.error('Vault register error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.post('/api/survivor-vault/unlock', async (req, res) => {
    try {
      const {vaultId, authVerifier} = req.body || {};
      if (!isValidHex64(vaultId) || typeof authVerifier !== 'string') {
        res.status(400).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }
      const vault = await getVaultRecord(vaultId);
      if (!vault || !verifyVaultAuth(vault, authVerifier)) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }
      res.json({
        ok: true,
        reports: vault.reports,
        encryptedContacts: vault.encryptedContacts,
      });
    } catch (err) {
      console.error('Vault unlock error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.post('/api/survivor-vault/reports', async (req, res) => {
    try {
      const {vaultId, authVerifier, report} = req.body || {};
      if (!isValidHex64(vaultId) || typeof authVerifier !== 'string' || !report) {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const vault = await getVaultRecord(vaultId);
      if (!vault || !verifyVaultAuth(vault, authVerifier)) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }
      if (
        typeof report.id !== 'string' ||
        typeof report.iv !== 'string' ||
        typeof report.ciphertext !== 'string' ||
        report.ciphertext.length > 3_000_000
      ) {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }

      const entry: SurvivorEncryptedReport = {
        id: report.id.slice(0, 64),
        iv: report.iv,
        ciphertext: report.ciphertext,
        createdAt: typeof report.createdAt === 'string' ? report.createdAt : new Date().toISOString(),
      };

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        const localVault = vaults[vaultId];
        if (localVault) {
          localVault.reports = [entry, ...localVault.reports.filter((r) => r.id !== entry.id)];
          writeJsonFileAtomic(SURVIVOR_DB_PATH, vaults);
        }
      } else {
        const {error} = await supabase.from('survivor_reports').upsert(
          {
            id: entry.id,
            vault_id: vaultId,
            iv: entry.iv,
            ciphertext: entry.ciphertext,
            created_at: entry.createdAt,
          },
          {onConflict: 'id'}
        );
        if (error) throw error;
      }

      res.status(201).json({ok: true, saved: true, messageKey: 'notes.savedHonest'});
    } catch (err) {
      console.error('Report save error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.delete('/api/survivor-vault/reports/:reportId', async (req, res) => {
    try {
      const {vaultId, authVerifier} = req.body || {};
      const {reportId} = req.params;
      if (!isValidHex64(vaultId) || typeof authVerifier !== 'string') {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const vault = await getVaultRecord(vaultId);
      if (!vault || !verifyVaultAuth(vault, authVerifier)) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        const localVault = vaults[vaultId];
        if (localVault) {
          localVault.reports = localVault.reports.filter((r) => r.id !== reportId);
          writeJsonFileAtomic(SURVIVOR_DB_PATH, vaults);
        }
      } else {
        const {error} = await supabase
          .from('survivor_reports')
          .delete()
          .eq('id', reportId)
          .eq('vault_id', vaultId);
        if (error) throw error;
      }
      res.json({ok: true});
    } catch (err) {
      console.error('Report delete error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.put('/api/survivor-vault/contacts', async (req, res) => {
    try {
      const {vaultId, authVerifier, encryptedContacts} = req.body || {};
      if (!isValidHex64(vaultId) || typeof authVerifier !== 'string' || !encryptedContacts) {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const vault = await getVaultRecord(vaultId);
      if (!vault || !verifyVaultAuth(vault, authVerifier)) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }
      if (typeof encryptedContacts.iv !== 'string' || typeof encryptedContacts.ciphertext !== 'string') {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const updatedContacts: SurvivorEncryptedContacts = {
        iv: encryptedContacts.iv,
        ciphertext: encryptedContacts.ciphertext,
        updatedAt: new Date().toISOString(),
      };

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        const localVault = vaults[vaultId];
        if (localVault) {
          localVault.encryptedContacts = updatedContacts;
          writeJsonFileAtomic(SURVIVOR_DB_PATH, vaults);
        }
      } else {
        const {error} = await supabase
          .from('survivor_vaults')
          .update({encrypted_contacts: updatedContacts})
          .eq('vault_id', vaultId);
        if (error) throw error;
      }
      res.json({ok: true});
    } catch (err) {
      console.error('Contacts update error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  app.delete('/api/survivor-vault', async (req, res) => {
    try {
      const {vaultId, authVerifier} = req.body || {};
      if (!isValidHex64(vaultId) || typeof authVerifier !== 'string') {
        res.status(400).json({ok: false, errorKey: 'vault.invalidFormat'});
        return;
      }
      const vault = await getVaultRecord(vaultId);
      if (!vault || !verifyVaultAuth(vault, authVerifier)) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
        delete vaults[vaultId];
        writeJsonFileAtomic(SURVIVOR_DB_PATH, vaults);
      } else {
        const {error} = await supabase
          .from('survivor_vaults')
          .delete()
          .eq('vault_id', vaultId);
        if (error) throw error;
      }
      res.json({ok: true});
    } catch (err) {
      console.error('Vault wipe error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  const verifyVaultCredentials = async (vaultId: unknown, authVerifier: unknown) => {
    if (!isValidHex64(vaultId) || typeof authVerifier !== 'string') return false;
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      const vaults = readJsonFile<Record<string, SurvivorVaultRow>>(SURVIVOR_DB_PATH, {});
      const vault = vaults[vaultId];
      if (!vault) return false;
      return verifyVaultAuth(vault, authVerifier);
    }
    const {data, error} = await supabase
      .from('survivor_vaults')
      .select('server_salt, verifier_hash')
      .eq('vault_id', vaultId)
      .maybeSingle();
    if (error || !data) return false;
    return verifyVaultAuth(
      {serverSalt: String(data.server_salt), verifierHash: String(data.verifier_hash)},
      authVerifier
    );
  };

  app.use('/api/financial', createFinancialRouter(verifyVaultCredentials));
  app.use('/api/ussd', createUssdRouter(verifyVaultCredentials));

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const bootSupabaseHealth = await checkSupabaseHealth();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Calendar server running on http://0.0.0.0:${PORT} (persistence: ${
        bootSupabaseHealth.configured ? 'supabase' : 'local_json'
      }, schemaReady: ${bootSupabaseHealth.schemaReady})`
    );
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
