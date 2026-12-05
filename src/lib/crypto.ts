// Zero-knowledge WebCrypto utilities for BRUH-Enat Private Vault & Offline Encrypted Drafts
// Recovery codes are NEVER stored in plaintext on client or server.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatRecoveryCode(raw: string): string {
  const clean = normalizeRecoveryCode(raw);
  if (clean.startsWith('BRUH') && clean.length >= 16) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}`;
  }
  const chunks = clean.match(/.{1,4}/g) || [];
  return chunks.join('-');
}

export function generateRecoveryCode(): string {
  const randomBytes = new Uint8Array(12);
  crypto.getRandomValues(randomBytes);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += ALPHABET[randomBytes[i] % ALPHABET.length];
  }
  return `BRUH-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function generateRandomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

export async function deriveVaultId(recoveryCode: string): Promise<string> {
  const normalized = normalizeRecoveryCode(recoveryCode);
  const data = new TextEncoder().encode(`bruh-enat-vault-id-v1:${normalized}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hashBuffer));
}

export async function deriveVaultKeys(
  recoveryCode: string,
  clientSalt: string
): Promise<{authVerifier: string; aesKey: CryptoKey}> {
  const normalized = normalizeRecoveryCode(recoveryCode);
  const baseMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(normalized),
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  );

  // Domain-separated auth verifier (sent to server for scrypt verification)
  const authSalt = new TextEncoder().encode(`auth:${clientSalt}`);
  const authBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: authSalt,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseMaterial,
    256
  );
  const authVerifier = bytesToHex(new Uint8Array(authBits));

  // Domain-separated non-extractable AES-256-GCM key (stays in browser RAM only)
  const encSalt = new TextEncoder().encode(`enc:${clientSalt}`);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: encSalt,
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseMaterial,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt']
  );

  return {authVerifier, aesKey};
}

export async function encryptWithKey(
  aesKey: CryptoKey,
  payload: unknown
): Promise<{iv: string; ciphertext: string}> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    {name: 'AES-GCM', iv},
    aesKey,
    encoded
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptWithKey<T>(
  aesKey: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<T> {
  const iv = base64ToBytes(ivB64);
  const ciphertext = base64ToBytes(ciphertextB64);
  const decrypted = await crypto.subtle.decrypt(
    {name: 'AES-GCM', iv: new Uint8Array(iv)},
    aesKey,
    new Uint8Array(ciphertext)
  );
  const json = new TextDecoder().decode(decrypted);
  return JSON.parse(json) as T;
}

// Separate local draft wrapping (distinct key/namespace from survivor vault)
const COMMUNITY_DRAFT_STORAGE_KEY = 'cal_offline_notes_q';
const COMMUNITY_DRAFT_KEY_SALT = 'cal_notes_local_wrap_v1';

async function getCommunityDraftKey(): Promise<CryptoKey> {
  let rawSecret = '';
  try {
    rawSecret = sessionStorage.getItem('cal_d_k') || '';
    if (!rawSecret) {
      const rand = new Uint8Array(16);
      crypto.getRandomValues(rand);
      rawSecret = bytesToBase64(rand);
      sessionStorage.setItem('cal_d_k', rawSecret);
    }
  } catch {
    rawSecret = 'fallback-ephemeral-key';
  }
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(rawSecret + navigator.userAgent.slice(0, 24)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(COMMUNITY_DRAFT_KEY_SALT),
      iterations: 20000,
      hash: 'SHA-256',
    },
    base,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt']
  );
}

export interface OfflineCommunityDraft {
  id: string;
  createdAt: string;
  iv: string;
  ciphertext: string;
}

export async function saveEncryptedCommunityDraft(draftData: unknown): Promise<void> {
  const key = await getCommunityDraftKey();
  const enc = await encryptWithKey(key, draftData);
  const existing = getRawCommunityDrafts();
  existing.push({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    iv: enc.iv,
    ciphertext: enc.ciphertext,
  });
  localStorage.setItem(COMMUNITY_DRAFT_STORAGE_KEY, JSON.stringify(existing));
}

export function getRawCommunityDrafts(): OfflineCommunityDraft[] {
  try {
    const raw = localStorage.getItem(COMMUNITY_DRAFT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function decryptCommunityDrafts(): Promise<Array<{id: string; createdAt: string; data: unknown}>> {
  const rawList = getRawCommunityDrafts();
  if (rawList.length === 0) return [];
  const key = await getCommunityDraftKey();
  const results: Array<{id: string; createdAt: string; data: unknown}> = [];
  for (const item of rawList) {
    try {
      const data = await decryptWithKey(key, item.iv, item.ciphertext);
      results.push({id: item.id, createdAt: item.createdAt, data});
    } catch {
      // Skip unreadable draft from prior session
    }
  }
  return results;
}

export function removeCommunityDraft(id: string): void {
  const next = getRawCommunityDrafts().filter((d) => d.id !== id);
  localStorage.setItem(COMMUNITY_DRAFT_STORAGE_KEY, JSON.stringify(next));
}

// Offline encrypted survivor draft queue (stored encrypted using the survivor's own AES-GCM key!)
const SURVIVOR_DRAFT_STORAGE_KEY = 'cal_offline_vault_q';

export interface OfflineSurvivorDraft {
  id: string;
  vaultId: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

export function saveEncryptedSurvivorDraft(draft: OfflineSurvivorDraft): void {
  const existing = getOfflineSurvivorDrafts(draft.vaultId, true);
  existing.push(draft);
  localStorage.setItem(SURVIVOR_DRAFT_STORAGE_KEY, JSON.stringify(existing));
}

export function getOfflineSurvivorDrafts(vaultId?: string, all = false): OfflineSurvivorDraft[] {
  try {
    const raw = localStorage.getItem(SURVIVOR_DRAFT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OfflineSurvivorDraft[];
    if (!Array.isArray(parsed)) return [];
    if (all || !vaultId) return parsed;
    return parsed.filter((d) => d.vaultId === vaultId);
  } catch {
    return [];
  }
}

export function removeOfflineSurvivorDraft(id: string): void {
  const all = getOfflineSurvivorDrafts(undefined, true).filter((d) => d.id !== id);
  localStorage.setItem(SURVIVOR_DRAFT_STORAGE_KEY, JSON.stringify(all));
}
