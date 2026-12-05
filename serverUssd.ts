import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {getSupabaseAdmin} from './serverSupabase.ts';
import type {
  AuditLogEntry,
  FinancialTransaction,
  FinancialReminder,
  LoanApplication,
  LoanInstallment,
  MemberFinancialProfile,
  SupportRequestItem,
  VerifyVaultFn,
} from './serverFinancial.ts';
import {calculateUssdLoanTerms, getUssdCopy} from './src/utils/ussdLocalization.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FINANCIAL_DB_PATH = path.join(DATA_DIR, 'financial_access_table.json');
const USSD_LOG_PATH = path.join(DATA_DIR, 'ussd_sessions_log.json');
const USSD_RATE_SALT = crypto.randomBytes(16).toString('hex');

interface LocalFinancialState {
  adminAuth: {salt: string; hash: string} | null;
  members: Record<string, MemberFinancialProfile>;
  loans: LoanApplication[];
  supportRequests: SupportRequestItem[];
  auditLog: AuditLogEntry[];
}

function readLocalFinancial(): LocalFinancialState {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, {recursive: true});
  if (!fs.existsSync(FINANCIAL_DB_PATH)) {
    return {adminAuth: null, members: {}, loans: [], supportRequests: [], auditLog: []};
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(FINANCIAL_DB_PATH, 'utf8')) as Partial<LocalFinancialState>;
    return {
      adminAuth: parsed.adminAuth ?? null,
      members: parsed.members ?? {},
      loans: parsed.loans ?? [],
      supportRequests: parsed.supportRequests ?? [],
      auditLog: parsed.auditLog ?? [],
    };
  } catch {
    return {adminAuth: null, members: {}, loans: [], supportRequests: [], auditLog: []};
  }
}

function writeLocalFinancial(state: LocalFinancialState): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, {recursive: true});
  const tmp = `${FINANCIAL_DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, FINANCIAL_DB_PATH);
}

interface UssdSessionLogRow {
  id: string;
  channel: 'telecom' | 'in_app';
  serviceCode: string;
  language: string;
  menuPath: string;
  responseMode: 'CON' | 'END';
  vaultId: string | null;
  createdAt: string;
}

async function logUssdSession(entry: Omit<UssdSessionLogRow, 'id' | 'createdAt'>): Promise<void> {
  const row: UssdSessionLogRow = {
    id: crypto.randomUUID(),
    ...entry,
    createdAt: new Date().toISOString(),
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, {recursive: true});
      const existing = fs.existsSync(USSD_LOG_PATH)
        ? (JSON.parse(fs.readFileSync(USSD_LOG_PATH, 'utf8')) as UssdSessionLogRow[])
        : [];
      const next = [row, ...(Array.isArray(existing) ? existing : [])].slice(0, 300);
      const tmp = `${USSD_LOG_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(tmp, USSD_LOG_PATH);
    } catch {
      // Non-critical session log
    }
    return;
  }

  try {
    const {error} = await supabase.from('ussd_sessions').insert({
      id: row.id,
      channel: row.channel,
      service_code: row.serviceCode,
      language: row.language,
      menu_path: row.menuPath,
      response_mode: row.responseMode,
      vault_id: row.vaultId,
      created_at: row.createdAt,
    });
    if (error) {
      console.warn('Supabase ussd_sessions insert skipped:', error.message);
    }
  } catch (err) {
    console.warn('Supabase ussd_sessions log error:', err);
  }
}

const ussdRateBuckets = new Map<string, number[]>();

function isUssdRateLimited(req: express.Request): boolean {
  const rawAddr = req.ip || req.socket.remoteAddress || 'unknown';
  const ua = req.get('user-agent') || '';
  const key = crypto.createHmac('sha256', USSD_RATE_SALT).update(`${rawAddr}|${ua}`).digest('hex');
  const now = Date.now();
  const history = (ussdRateBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
  if (history.length >= 45) {
    ussdRateBuckets.set(key, history);
    return true;
  }
  history.push(now);
  ussdRateBuckets.set(key, history);
  return false;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function normalizeEthPhoneSuffix(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits;
}

function normalizeMemberLookupCode(input: string): string {
  const clean = input.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
  if (!clean) return '';
  if (clean.startsWith('ENAT-')) return clean;
  if (/^\d{3,6}$/.test(clean) || /^[A-F0-9]{6}$/.test(clean)) {
    return `ENAT-${clean}`;
  }
  return clean;
}

function mapMemberFromRow(row: Record<string, unknown>): MemberFinancialProfile {
  return {
    memberId: String(row.member_id || ''),
    vaultId: String(row.vault_id || ''),
    fullName: String(row.full_name || ''),
    idLast4: String(row.id_last4 || ''),
    phone: String(row.phone || ''),
    kycStatus: (row.kyc_status as MemberFinancialProfile['kycStatus']) || 'unverified',
    monthlyIncomeEtb: Number(row.monthly_income_etb || 0),
    consentAcceptedAt: row.consent_accepted_at ? String(row.consent_accepted_at) : null,
    partnerInstitution: String(
      row.partner_institution || 'Authorized Partner MFI / Enat Women Desk'
    ),
    savingsBalanceEtb: Number(row.savings_balance_etb || 0),
    savingsGoal: (row.savings_goal as MemberFinancialProfile['savingsGoal']) ?? null,
    transactions: Array.isArray(row.transactions)
      ? (row.transactions as FinancialTransaction[])
      : [],
    reminders: Array.isArray(row.reminders) ? (row.reminders as FinancialReminder[]) : [],
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapLoanFromRow(row: Record<string, unknown>): LoanApplication {
  return {
    id: String(row.id || ''),
    memberId: String(row.member_id || ''),
    applicantName: String(row.applicant_name || ''),
    amountEtb: Number(row.amount_etb || 0),
    purpose: String(row.purpose || ''),
    termMonths: Number(row.term_months || 6),
    annualRatePct: Number(row.annual_rate_pct || 12),
    serviceFeeEtb: Number(row.service_fee_etb || 0),
    monthlyInstallmentEtb: Number(row.monthly_installment_etb || 0),
    totalRepaymentEtb: Number(row.total_repayment_etb || 0),
    remainingBalanceEtb: Number(row.remaining_balance_etb || 0),
    monthlyIncomeEtb: Number(row.monthly_income_etb || 0),
    affordabilityRatioPct: Number(row.affordability_ratio_pct || 0),
    partnerInstitution: String(row.partner_institution || ''),
    status: (row.status as LoanApplication['status']) || 'submitted',
    decisionNote: String(row.decision_note || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
    repayments: Array.isArray(row.repayments) ? (row.repayments as LoanInstallment[]) : [],
  };
}

async function getMemberByVault(
  vaultId: string,
  createIfMissing = false
): Promise<MemberFinancialProfile | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const db = readLocalFinancial();
    if (db.members[vaultId]) return db.members[vaultId];
    if (!createIfMissing) return null;
    const num = 1000 + Object.keys(db.members).length + 1;
    const created: MemberFinancialProfile = {
      memberId: `ENAT-${num}`,
      vaultId,
      fullName: '',
      idLast4: '',
      phone: '',
      kycStatus: 'unverified',
      monthlyIncomeEtb: 0,
      consentAcceptedAt: null,
      partnerInstitution: 'Authorized Partner MFI / Enat Women Desk',
      savingsBalanceEtb: 0,
      savingsGoal: null,
      transactions: [],
      reminders: [
        {
          id: crypto.randomUUID(),
          messageKey: 'fin.reminderWelcome',
          detailText: '',
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };
    db.members[vaultId] = created;
    writeLocalFinancial(db);
    return created;
  }

  const {data: existing, error: fetchErr} = await supabase
    .from('financial_members')
    .select('*')
    .eq('vault_id', vaultId)
    .maybeSingle();
  if (fetchErr) throw new Error('Database read failed', {cause: fetchErr});
  if (existing) return mapMemberFromRow(existing);
  if (!createIfMissing) return null;

  const {count} = await supabase
    .from('financial_members')
    .select('*', {count: 'exact', head: true});

  const newProfile: MemberFinancialProfile = {
    memberId: `ENAT-${1000 + (count ?? 0) + 1}`,
    vaultId,
    fullName: '',
    idLast4: '',
    phone: '',
    kycStatus: 'unverified',
    monthlyIncomeEtb: 0,
    consentAcceptedAt: null,
    partnerInstitution: 'Authorized Partner MFI / Enat Women Desk',
    savingsBalanceEtb: 0,
    savingsGoal: null,
    transactions: [],
    reminders: [
      {
        id: crypto.randomUUID(),
        messageKey: 'fin.reminderWelcome',
        detailText: '',
        createdAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
  };

  const {data: inserted, error: insErr} = await supabase
    .from('financial_members')
    .upsert(
      {
        member_id: newProfile.memberId,
        vault_id: newProfile.vaultId,
        full_name: newProfile.fullName,
        id_last4: newProfile.idLast4,
        phone: newProfile.phone,
        kyc_status: newProfile.kycStatus,
        monthly_income_etb: newProfile.monthlyIncomeEtb,
        consent_accepted_at: newProfile.consentAcceptedAt,
        partner_institution: newProfile.partnerInstitution,
        savings_balance_etb: newProfile.savingsBalanceEtb,
        savings_goal: newProfile.savingsGoal,
        transactions: newProfile.transactions,
        reminders: newProfile.reminders,
        created_at: newProfile.createdAt,
      },
      {onConflict: 'vault_id'}
    )
    .select('*')
    .single();
  if (insErr) throw new Error('Member creation failed', {cause: insErr});
  return mapMemberFromRow(inserted);
}

async function findMemberByTelecomCredentials(
  memberCodeInput: string,
  phoneNumber: string
): Promise<MemberFinancialProfile | null> {
  const normalizedCode = normalizeMemberLookupCode(memberCodeInput);
  if (!normalizedCode) return null;
  const callerSuffix = normalizeEthPhoneSuffix(phoneNumber);

  const supabase = getSupabaseAdmin();
  let member: MemberFinancialProfile | null = null;
  if (!supabase) {
    const db = readLocalFinancial();
    member =
      Object.values(db.members).find((m) => m.memberId.toUpperCase() === normalizedCode) ?? null;
  } else {
    const {data, error} = await supabase
      .from('financial_members')
      .select('*')
      .eq('member_id', normalizedCode)
      .maybeSingle();
    if (error) throw new Error('Member lookup failed', {cause: error});
    if (data) member = mapMemberFromRow(data);
  }

  if (!member) return null;
  const storedSuffix = normalizeEthPhoneSuffix(member.phone);
  // Require verified phone match when a phone number is registered on the member profile
  if (storedSuffix && callerSuffix !== storedSuffix) {
    return null;
  }
  if (!storedSuffix) {
    return null;
  }
  return member;
}

async function getMemberLoans(memberId: string): Promise<LoanApplication[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const db = readLocalFinancial();
    return db.loans.filter((l) => l.memberId === memberId);
  }
  const {data, error} = await supabase
    .from('financial_loans')
    .select('*')
    .eq('member_id', memberId)
    .order('created_at', {ascending: false});
  if (error) throw new Error('Loan lookup failed', {cause: error});
  return (data || []).map(mapLoanFromRow);
}

async function createUssdSupportCallback(
  member: MemberFinancialProfile,
  topicLabel: string,
  phoneNumber: string
): Promise<SupportRequestItem> {
  const reqItem: SupportRequestItem = {
    id: `SUP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    memberId: member.memberId,
    applicantName: member.fullName || member.memberId,
    topic: topicLabel,
    preferredMethod: 'ussd_callback',
    note: phoneNumber
      ? `USSD callback requested (${cleanStr(phoneNumber, 24)})`
      : 'USSD callback requested inside Safe Place',
    status: 'open',
    adminNote: '',
    createdAt: new Date().toISOString(),
  };

  const auditEntry: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorRole: 'member',
    actorRef: member.memberId,
    action: 'USSD_SUPPORT_REQUEST',
    details: `USSD callback requested: ${topicLabel} (${reqItem.id})`,
    amlCheckPassed: true,
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const db = readLocalFinancial();
    db.supportRequests.unshift(reqItem);
    db.auditLog.unshift(auditEntry);
    if (db.auditLog.length > 500) db.auditLog = db.auditLog.slice(0, 500);
    writeLocalFinancial(db);
    return reqItem;
  }

  const [supRes, auditRes] = await Promise.all([
    supabase.from('financial_support_requests').insert({
      id: reqItem.id,
      member_id: reqItem.memberId,
      applicant_name: reqItem.applicantName,
      topic: reqItem.topic,
      preferred_method: reqItem.preferredMethod,
      note: reqItem.note,
      status: reqItem.status,
      admin_note: reqItem.adminNote,
      created_at: reqItem.createdAt,
    }),
    supabase.from('financial_audit_log').insert({
      id: auditEntry.id,
      timestamp: auditEntry.timestamp,
      actor_role: auditEntry.actorRole,
      actor_ref: auditEntry.actorRef,
      action: auditEntry.action,
      details: auditEntry.details,
      aml_check_passed: auditEntry.amlCheckPassed,
    }),
  ]);
  if (supRes.error) throw new Error('Support request write failed', {cause: supRes.error});
  if (auditRes.error) throw new Error('Audit write failed', {cause: auditRes.error});
  return reqItem;
}

interface EvaluateUssdParams {
  text: string;
  lang: string;
  phoneNumber: string;
  authenticatedVaultId: string | null;
}

async function evaluateUssdStateMachine(
  params: EvaluateUssdParams
): Promise<{mode: 'CON' | 'END'; message: string}> {
  const copy = getUssdCopy(params.lang);
  const rawText = cleanStr(params.text, 120);
  const parts = rawText
    ? rawText
        .split('*')
        .map((p) => cleanStr(p, 32))
        .filter((p) => p.length > 0)
        .slice(0, 6)
    : [];

  if (parts.length === 0) {
    return {mode: 'CON', message: copy.mainMenu};
  }

  const top = parts[0];
  if (top === '0') {
    return {mode: 'END', message: copy.goodbye};
  }

  // Branch 1: Savings & Goal
  if (top === '1') {
    if (parts.length === 1) {
      return {mode: 'CON', message: copy.savingsMenu};
    }
    const sub = parts[1];
    if (sub === '0') {
      return {mode: 'END', message: copy.goodbye};
    }
    if (sub === '2') {
      return {mode: 'END', message: copy.savingsTip};
    }
    if (sub === '1') {
      let member: MemberFinancialProfile | null = null;
      if (params.authenticatedVaultId) {
        member = await getMemberByVault(params.authenticatedVaultId, true);
      } else {
        if (parts.length < 3) {
          if (!params.phoneNumber) {
            return {mode: 'END', message: copy.unlockRequired};
          }
          return {mode: 'CON', message: copy.enterMemberIdPrompt};
        }
        member = await findMemberByTelecomCredentials(parts[2], params.phoneNumber);
      }

      if (!member) {
        return {mode: 'END', message: copy.memberNotFound};
      }
      const goalText = member.savingsGoal
        ? copy.goalSummary(member.savingsGoal.title, member.savingsGoal.targetEtb)
        : copy.noGoalSet;
      return {
        mode: 'END',
        message: copy.savingsBalanceResult(member.memberId, member.savingsBalanceEtb, goalText),
      };
    }
    return {mode: 'END', message: copy.invalidChoice};
  }

  // Branch 2: Loan Status & Calculator
  if (top === '2') {
    if (parts.length === 1) {
      return {mode: 'CON', message: copy.loanMenu};
    }
    const sub = parts[1];
    if (sub === '0') {
      return {mode: 'END', message: copy.goodbye};
    }
    if (sub === '1') {
      let member: MemberFinancialProfile | null = null;
      if (params.authenticatedVaultId) {
        member = await getMemberByVault(params.authenticatedVaultId, true);
      } else {
        if (parts.length < 3) {
          if (!params.phoneNumber) {
            return {mode: 'END', message: copy.unlockRequired};
          }
          return {mode: 'CON', message: copy.enterMemberIdPrompt};
        }
        member = await findMemberByTelecomCredentials(parts[2], params.phoneNumber);
      }
      if (!member) {
        return {mode: 'END', message: copy.memberNotFound};
      }
      const loans = await getMemberLoans(member.memberId);
      if (loans.length === 0) {
        return {mode: 'END', message: copy.noLoansYet};
      }
      const lines = loans
        .slice(0, 3)
        .map((l) => copy.loanLine(l.id, l.status, l.amountEtb, l.remainingBalanceEtb));
      return {mode: 'END', message: copy.loanStatusResult(lines)};
    }
    if (sub === '2') {
      if (parts.length === 2) {
        return {mode: 'CON', message: copy.loanEnterAmount};
      }
      const amount = Math.round(Number(parts[2]));
      if (!Number.isFinite(amount) || amount < 500 || amount > 100000) {
        return {mode: 'END', message: copy.loanInvalidAmount};
      }
      if (parts.length === 3) {
        return {mode: 'CON', message: copy.loanChooseMonths};
      }
      const mRaw = parts[3];
      const months =
        mRaw === '1' || mRaw === '3'
          ? 3
          : mRaw === '2' || mRaw === '6'
            ? 6
            : mRaw === '3' || mRaw === '12'
              ? 12
              : 0;
      if (!months) {
        return {mode: 'END', message: copy.invalidChoice};
      }
      const terms = calculateUssdLoanTerms(amount, months);
      return {
        mode: 'END',
        message: copy.loanEstimateResult(
          amount,
          months,
          terms.serviceFeeEtb,
          terms.monthlyInstallmentEtb,
          terms.totalRepaymentEtb
        ),
      };
    }
    return {mode: 'END', message: copy.invalidChoice};
  }

  // Branch 3: Emergency Numbers
  if (top === '3') {
    return {mode: 'END', message: copy.emergencyNumbers};
  }

  // Branch 4: Request Human Helper Callback
  if (top === '4') {
    if (parts.length === 1) {
      return {mode: 'CON', message: copy.callbackMenu};
    }
    const sub = parts[1];
    if (sub === '0') {
      return {mode: 'END', message: copy.goodbye};
    }
    const topicLabel =
      sub === '1'
        ? copy.callbackTopics.savings
        : sub === '2'
          ? copy.callbackTopics.loan
          : sub === '3'
            ? copy.callbackTopics.urgent
            : '';
    if (!topicLabel) {
      return {mode: 'END', message: copy.invalidChoice};
    }

    let member: MemberFinancialProfile | null = null;
    if (params.authenticatedVaultId) {
      member = await getMemberByVault(params.authenticatedVaultId, true);
    } else {
      if (parts.length < 3) {
        if (!params.phoneNumber) {
          return {mode: 'END', message: copy.unlockRequired};
        }
        return {mode: 'CON', message: copy.enterMemberIdPrompt};
      }
      member = await findMemberByTelecomCredentials(parts[2], params.phoneNumber);
    }

    if (!member) {
      return {mode: 'END', message: copy.memberNotFound};
    }

    const reqItem = await createUssdSupportCallback(member, topicLabel, params.phoneNumber);
    return {mode: 'END', message: copy.callbackSaved(reqItem.id, topicLabel)};
  }

  return {mode: 'END', message: copy.invalidChoice};
}

export function createUssdRouter(verifyVault: VerifyVaultFn): express.Router {
  const router = express.Router();
  router.use(express.urlencoded({extended: false}));

  // Standard Telecom USSD Gateway Webhook
  router.post('/', async (req, res) => {
    try {
      if (isUssdRateLimited(req)) {
        res.status(429).type('text/plain; charset=utf-8').send('END Too many requests. Please wait.');
        return;
      }

      const body = req.body || {};
      const phoneNumber = cleanStr(body.phoneNumber, 24);
      const serviceCode = cleanStr(body.serviceCode, 24) || '*845#';
      const text = cleanStr(body.text, 120);
      const lang = cleanStr(body.lang, 8) || 'en';

      const result = await evaluateUssdStateMachine({
        text,
        lang,
        phoneNumber,
        authenticatedVaultId: null,
      });

      await logUssdSession({
        channel: 'telecom',
        serviceCode,
        language: lang,
        menuPath: text.split('*').slice(0, 2).join('*'),
        responseMode: result.mode,
        vaultId: null,
      });

      res
        .status(200)
        .type('text/plain; charset=utf-8')
        .send(`${result.mode} ${result.message}`);
    } catch (err) {
      console.error('USSD gateway error:', err);
      const fallback = getUssdCopy(cleanStr(req.body?.lang, 8));
      res.status(200).type('text/plain; charset=utf-8').send(`END ${fallback.serviceUnavailable}`);
    }
  });

  // Authenticated In-App USSD Interactive Session Endpoint
  router.post('/session', async (req, res) => {
    try {
      if (isUssdRateLimited(req)) {
        res.status(429).json({ok: false, errorKey: 'notes.rateLimited'});
        return;
      }

      const {vaultId, authVerifier, lang, text} = req.body || {};
      let authenticatedVaultId: string | null = null;

      if (typeof vaultId === 'string' && vaultId.trim().length > 0) {
        const valid = await verifyVault(vaultId, authVerifier);
        if (!valid) {
          res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
          return;
        }
        authenticatedVaultId = vaultId.trim();
      }

      const cleanLang = cleanStr(lang, 8) || 'en';
      const cleanMenuText = typeof text === 'string' ? cleanStr(text, 120) : '';

      const result = await evaluateUssdStateMachine({
        text: cleanMenuText,
        lang: cleanLang,
        phoneNumber: '',
        authenticatedVaultId,
      });

      await logUssdSession({
        channel: 'in_app',
        serviceCode: '*845#',
        language: cleanLang,
        menuPath: cleanMenuText.split('*').slice(0, 2).join('*'),
        responseMode: result.mode,
        vaultId: authenticatedVaultId,
      });

      res.json({
        ok: true,
        mode: result.mode,
        message: result.message,
      });
    } catch (err) {
      console.error('USSD session error:', err);
      const fallback = getUssdCopy(cleanStr(req.body?.lang, 8));
      res.status(500).json({
        ok: false,
        mode: 'END',
        message: fallback.serviceUnavailable,
      });
    }
  });

  return router;
}
