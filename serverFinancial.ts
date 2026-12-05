import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {getSupabaseAdmin} from './serverSupabase.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FINANCIAL_DB_PATH = path.join(DATA_DIR, 'financial_access_table.json');

const ADMIN_TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(process.env.CHALLENGE_HMAC_KEY || crypto.randomBytes(32).toString('hex'))
  .digest();

export interface FinancialTransaction {
  id: string;
  type: 'deposit' | 'loan_disbursement' | 'loan_repayment';
  amountEtb: number;
  description: string;
  createdAt: string;
  auditRef: string;
}

export interface FinancialReminder {
  id: string;
  messageKey: string;
  detailText: string;
  createdAt: string;
}

export interface MemberFinancialProfile {
  memberId: string;
  vaultId: string;
  fullName: string;
  idLast4: string;
  phone: string;
  kycStatus: 'unverified' | 'pending' | 'verified';
  monthlyIncomeEtb: number;
  consentAcceptedAt: string | null;
  partnerInstitution: string;
  savingsBalanceEtb: number;
  savingsGoal: {title: string; targetEtb: number} | null;
  transactions: FinancialTransaction[];
  reminders: FinancialReminder[];
  createdAt: string;
}

export interface LoanInstallment {
  installmentNumber: number;
  dueDate: string;
  amountEtb: number;
  paidAt: string | null;
}

export interface LoanApplication {
  id: string;
  memberId: string;
  applicantName: string;
  amountEtb: number;
  purpose: string;
  termMonths: number;
  annualRatePct: number;
  serviceFeeEtb: number;
  monthlyInstallmentEtb: number;
  totalRepaymentEtb: number;
  remainingBalanceEtb: number;
  monthlyIncomeEtb: number;
  affordabilityRatioPct: number;
  partnerInstitution: string;
  status: 'submitted' | 'under_review' | 'approved' | 'rejected';
  decisionNote: string;
  createdAt: string;
  updatedAt: string;
  repayments: LoanInstallment[];
}

export interface SupportRequestItem {
  id: string;
  memberId: string;
  applicantName: string;
  topic: string;
  preferredMethod: string;
  note: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminNote: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: 'member' | 'admin' | 'partner_lender';
  actorRef: string;
  action: string;
  details: string;
  amlCheckPassed: boolean;
}

interface FinancialDbState {
  adminAuth: {salt: string; hash: string} | null;
  members: Record<string, MemberFinancialProfile>;
  loans: LoanApplication[];
  supportRequests: SupportRequestItem[];
  auditLog: AuditLogEntry[];
}

const DEFAULT_DB: FinancialDbState = {
  adminAuth: null,
  members: {},
  loans: [],
  supportRequests: [],
  auditLog: [],
};

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, {recursive: true});
}

function readLocalDb(): FinancialDbState {
  ensureDir();
  if (!fs.existsSync(FINANCIAL_DB_PATH)) return structuredClone(DEFAULT_DB);
  try {
    const raw = fs.readFileSync(FINANCIAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FinancialDbState>;
    return {
      adminAuth: parsed.adminAuth ?? null,
      members: parsed.members ?? {},
      loans: parsed.loans ?? [],
      supportRequests: parsed.supportRequests ?? [],
      auditLog: parsed.auditLog ?? [],
    };
  } catch {
    return structuredClone(DEFAULT_DB);
  }
}

function writeLocalDb(state: FinancialDbState): void {
  ensureDir();
  const tmp = `${FINANCIAL_DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, FINANCIAL_DB_PATH);
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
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

function mapMemberToRow(m: MemberFinancialProfile) {
  return {
    member_id: m.memberId,
    vault_id: m.vaultId,
    full_name: m.fullName,
    id_last4: m.idLast4,
    phone: m.phone,
    kyc_status: m.kycStatus,
    monthly_income_etb: m.monthlyIncomeEtb,
    consent_accepted_at: m.consentAcceptedAt,
    partner_institution: m.partnerInstitution,
    savings_balance_etb: m.savingsBalanceEtb,
    savings_goal: m.savingsGoal,
    transactions: m.transactions,
    reminders: m.reminders,
    created_at: m.createdAt,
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

function mapLoanToRow(l: LoanApplication) {
  return {
    id: l.id,
    member_id: l.memberId,
    applicant_name: l.applicantName,
    amount_etb: l.amountEtb,
    purpose: l.purpose,
    term_months: l.termMonths,
    annual_rate_pct: l.annualRatePct,
    service_fee_etb: l.serviceFeeEtb,
    monthly_installment_etb: l.monthlyInstallmentEtb,
    total_repayment_etb: l.totalRepaymentEtb,
    remaining_balance_etb: l.remainingBalanceEtb,
    monthly_income_etb: l.monthlyIncomeEtb,
    affordability_ratio_pct: l.affordabilityRatioPct,
    partner_institution: l.partnerInstitution,
    status: l.status,
    decision_note: l.decisionNote,
    repayments: l.repayments,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
  };
}

function mapSupportFromRow(row: Record<string, unknown>): SupportRequestItem {
  return {
    id: String(row.id || ''),
    memberId: String(row.member_id || ''),
    applicantName: String(row.applicant_name || ''),
    topic: String(row.topic || ''),
    preferredMethod: String(row.preferred_method || 'phone'),
    note: String(row.note || ''),
    status: (row.status as SupportRequestItem['status']) || 'open',
    adminNote: String(row.admin_note || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapAuditFromRow(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id || ''),
    timestamp: String(row.timestamp || new Date().toISOString()),
    actorRole: (row.actor_role as AuditLogEntry['actorRole']) || 'member',
    actorRef: String(row.actor_ref || ''),
    action: String(row.action || ''),
    details: String(row.details || ''),
    amlCheckPassed: Boolean(row.aml_check_passed),
  };
}

export function calculateLoanTerms(amountEtb: number, termMonths: number) {
  const annualRatePct = 12;
  const serviceFeeEtb = Math.round(amountEtb * 0.02);
  const interestEtb = Math.round(amountEtb * (annualRatePct / 100) * (termMonths / 12));
  const totalRepaymentEtb = amountEtb + interestEtb + serviceFeeEtb;
  const monthlyInstallmentEtb = Math.ceil(totalRepaymentEtb / termMonths);
  return {
    annualRatePct,
    serviceFeeEtb,
    interestEtb,
    totalRepaymentEtb,
    monthlyInstallmentEtb,
  };
}

function issueAdminBearerToken(): string {
  const issuedAt = Date.now();
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${nonce}:${issuedAt}`;
  const sig = crypto.createHmac('sha256', ADMIN_TOKEN_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminBearerToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const [, tsStr] = payload.split(':');
  const issuedAt = Number(tsStr);
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > 2 * 60 * 60 * 1000) {
    return false;
  }
  const expected = crypto.createHmac('sha256', ADMIN_TOKEN_SECRET).update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

export type VerifyVaultFn = (
  vaultId: unknown,
  authVerifier: unknown
) => Promise<boolean> | boolean;

export function createFinancialRouter(verifyVault: VerifyVaultFn): express.Router {
  const router = express.Router();

  const requireMemberVault = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const {vaultId, authVerifier} = req.body || {};
      const ok = await verifyVault(vaultId, authVerifier);
      if (!ok) {
        res.status(401).json({ok: false, errorKey: 'vault.invalidCode'});
        return;
      }
      next();
    } catch (err) {
      console.error('Vault verification error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  };

  const requireAdmin = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!verifyAdminBearerToken(req.get('authorization'))) {
      res.status(401).json({ok: false, errorKey: 'fin.adminUnauthorized'});
      return;
    }
    next();
  };

  // --- Repository helpers (Supabase when configured, local JSON fallback otherwise) ---
  async function getOrCreateMember(vaultId: string): Promise<MemberFinancialProfile> {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      const db = readLocalDb();
      if (!db.members[vaultId]) {
        const num = 1000 + Object.keys(db.members).length + 1;
        db.members[vaultId] = {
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
        writeLocalDb(db);
      }
      return db.members[vaultId];
    }

    const {data: existing, error: fetchErr} = await supabase
      .from('financial_members')
      .select('*')
      .eq('vault_id', vaultId)
      .maybeSingle();
    if (fetchErr) throw new Error('Database read failed', {cause: fetchErr});
    if (existing) return mapMemberFromRow(existing);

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
      .upsert(mapMemberToRow(newProfile), {onConflict: 'vault_id'})
      .select('*')
      .single();
    if (insErr) {
      // Handle rare member_id collision with random suffix
      newProfile.memberId = `ENAT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const {data: retryData, error: retryErr} = await supabase
        .from('financial_members')
        .upsert(mapMemberToRow(newProfile), {onConflict: 'vault_id'})
        .select('*')
        .single();
      if (retryErr) throw new Error('Database write failed', {cause: retryErr});
      return mapMemberFromRow(retryData);
    }
    return mapMemberFromRow(inserted);
  }

  async function saveMember(member: MemberFinancialProfile): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      const db = readLocalDb();
      db.members[member.vaultId] = member;
      writeLocalDb(db);
      return;
    }
    const {error} = await supabase
      .from('financial_members')
      .update(mapMemberToRow(member))
      .eq('member_id', member.memberId);
    if (error) throw new Error('Database update failed', {cause: error});
  }

  async function recordAudit(
    actorRole: AuditLogEntry['actorRole'],
    actorRef: string,
    action: string,
    details: string,
    amlCheckPassed = true
  ): Promise<void> {
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      actorRole,
      actorRef,
      action,
      details,
      amlCheckPassed,
    };
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      const db = readLocalDb();
      db.auditLog.unshift(entry);
      if (db.auditLog.length > 500) db.auditLog = db.auditLog.slice(0, 500);
      writeLocalDb(db);
      return;
    }
    const {error} = await supabase.from('financial_audit_log').insert({
      id: entry.id,
      timestamp: entry.timestamp,
      actor_role: entry.actorRole,
      actor_ref: entry.actorRef,
      action: entry.action,
      details: entry.details,
      aml_check_passed: entry.amlCheckPassed,
    });
    if (error) throw new Error('Audit write failed', {cause: error});
  }

  // Member: Load profile, loans, support requests
  router.post('/member/profile', requireMemberVault, async (req, res) => {
    try {
      const {vaultId} = req.body as {vaultId: string};
      const member = await getOrCreateMember(vaultId);
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const db = readLocalDb();
        const loans = db.loans.filter((l) => l.memberId === member.memberId);
        const supportRequests = db.supportRequests.filter((s) => s.memberId === member.memberId);
        res.json({ok: true, profile: member, loans, supportRequests});
        return;
      }

      const [loansRes, supRes] = await Promise.all([
        supabase
          .from('financial_loans')
          .select('*')
          .eq('member_id', member.memberId)
          .order('created_at', {ascending: false}),
        supabase
          .from('financial_support_requests')
          .select('*')
          .eq('member_id', member.memberId)
          .order('created_at', {ascending: false}),
      ]);
      if (loansRes.error) throw loansRes.error;
      if (supRes.error) throw supRes.error;
      res.json({
        ok: true,
        profile: member,
        loans: (loansRes.data || []).map(mapLoanFromRow),
        supportRequests: (supRes.data || []).map(mapSupportFromRow),
      });
    } catch (err) {
      console.error('Failed to load member profile:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Update KYC & Data Privacy Consent
  router.post('/member/kyc', requireMemberVault, async (req, res) => {
    try {
      const {vaultId, fullName, idNumber, phone, monthlyIncomeEtb, consentAccepted} =
        req.body || {};
      const name = cleanStr(fullName, 80);
      const idStr = cleanStr(idNumber, 40);
      const phoneStr = cleanStr(phone, 24);
      const income = Number(monthlyIncomeEtb);

      if (
        !name ||
        idStr.length < 4 ||
        !phoneStr ||
        !Number.isFinite(income) ||
        income < 0 ||
        !consentAccepted
      ) {
        res.status(400).json({ok: false, errorKey: 'fin.kycIncomplete'});
        return;
      }

      const member = await getOrCreateMember(vaultId);
      member.fullName = name;
      member.idLast4 = idStr.slice(-4);
      member.phone = phoneStr;
      member.monthlyIncomeEtb = Math.round(income);
      member.consentAcceptedAt = new Date().toISOString();
      member.kycStatus = 'pending';

      await saveMember(member);
      await recordAudit(
        'member',
        member.memberId,
        'KYC_SUBMITTED',
        `KYC & consent submitted (ID ending ${member.idLast4})`
      );
      res.json({ok: true, profile: member});
    } catch (err) {
      console.error('Failed to save KYC:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Deposit Savings (with AML single-transaction check)
  router.post('/member/savings/deposit', requireMemberVault, async (req, res) => {
    try {
      const {vaultId, amountEtb, note} = req.body || {};
      const amount = Math.round(Number(amountEtb));
      if (!Number.isFinite(amount) || amount < 10 || amount > 500000) {
        res.status(400).json({ok: false, errorKey: 'fin.invalidAmount'});
        return;
      }

      const member = await getOrCreateMember(vaultId);
      const amlFlagged = amount >= 50000;
      const auditRef = `TX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      member.savingsBalanceEtb += amount;
      member.transactions.unshift({
        id: crypto.randomUUID(),
        type: 'deposit',
        amountEtb: amount,
        description: cleanStr(note, 80) || 'Savings deposit',
        createdAt: new Date().toISOString(),
        auditRef,
      });

      await saveMember(member);
      await recordAudit(
        'member',
        member.memberId,
        'SAVINGS_DEPOSIT',
        `Deposit ${amount} ETB (${auditRef})`,
        !amlFlagged
      );
      res.json({ok: true, profile: member});
    } catch (err) {
      console.error('Deposit failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Set Savings Goal
  router.post('/member/savings/goal', requireMemberVault, async (req, res) => {
    try {
      const {vaultId, title, targetEtb} = req.body || {};
      const cleanTitle = cleanStr(title, 60);
      const target = Math.round(Number(targetEtb));
      if (!cleanTitle || !Number.isFinite(target) || target < 50 || target > 2000000) {
        res.status(400).json({ok: false, errorKey: 'fin.invalidAmount'});
        return;
      }
      const member = await getOrCreateMember(vaultId);
      member.savingsGoal = {title: cleanTitle, targetEtb: target};
      await saveMember(member);
      await recordAudit(
        'member',
        member.memberId,
        'GOAL_UPDATED',
        `Goal set: ${cleanTitle} (${target} ETB)`
      );
      res.json({ok: true, profile: member});
    } catch (err) {
      console.error('Goal save failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Guided Loan Application
  router.post('/member/loans/apply', requireMemberVault, async (req, res) => {
    try {
      const {vaultId, amountEtb, purpose, termMonths} = req.body || {};
      const amount = Math.round(Number(amountEtb));
      const months = Math.round(Number(termMonths));
      const cleanPurpose = cleanStr(purpose, 80);

      if (
        !Number.isFinite(amount) ||
        amount < 500 ||
        amount > 200000 ||
        ![3, 6, 9, 12].includes(months) ||
        !cleanPurpose
      ) {
        res.status(400).json({ok: false, errorKey: 'fin.invalidLoanInput'});
        return;
      }

      const member = await getOrCreateMember(vaultId);
      if (!member.consentAcceptedAt || !member.fullName) {
        res.status(400).json({ok: false, errorKey: 'fin.kycRequiredFirst'});
        return;
      }

      const terms = calculateLoanTerms(amount, months);
      const income = Math.max(member.monthlyIncomeEtb, 1);
      const affordabilityRatioPct = Math.round((terms.monthlyInstallmentEtb / income) * 100);

      const loan: LoanApplication = {
        id: `LN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        memberId: member.memberId,
        applicantName: member.fullName,
        amountEtb: amount,
        purpose: cleanPurpose,
        termMonths: months,
        annualRatePct: terms.annualRatePct,
        serviceFeeEtb: terms.serviceFeeEtb,
        monthlyInstallmentEtb: terms.monthlyInstallmentEtb,
        totalRepaymentEtb: terms.totalRepaymentEtb,
        remainingBalanceEtb: terms.totalRepaymentEtb,
        monthlyIncomeEtb: member.monthlyIncomeEtb,
        affordabilityRatioPct,
        partnerInstitution: member.partnerInstitution,
        status: 'submitted',
        decisionNote: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        repayments: [],
      };

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const db = readLocalDb();
        db.loans.unshift(loan);
        writeLocalDb(db);
      } else {
        const {error} = await supabase.from('financial_loans').insert(mapLoanToRow(loan));
        if (error) throw error;
      }

      await recordAudit(
        'member',
        member.memberId,
        'LOAN_APPLIED',
        `Applied ${loan.id} for ${amount} ETB / ${months}mo (affordability ${affordabilityRatioPct}%)`,
        affordabilityRatioPct <= 50
      );
      res.status(201).json({ok: true, loan});
    } catch (err) {
      console.error('Loan application failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Repay Next Loan Installment
  router.post('/member/loans/:loanId/repay', requireMemberVault, async (req, res) => {
    try {
      const {vaultId} = req.body as {vaultId: string};
      const {loanId} = req.params;
      const member = await getOrCreateMember(vaultId);
      const supabase = getSupabaseAdmin();

      let loan: LoanApplication | undefined;
      if (!supabase) {
        const db = readLocalDb();
        loan = db.loans.find((l) => l.id === loanId && l.memberId === member.memberId);
      } else {
        const {data, error} = await supabase
          .from('financial_loans')
          .select('*')
          .eq('id', loanId)
          .eq('member_id', member.memberId)
          .maybeSingle();
        if (error) throw error;
        if (data) loan = mapLoanFromRow(data);
      }

      if (!loan || loan.status !== 'approved') {
        res.status(404).json({ok: false, errorKey: 'fin.loanNotActive'});
        return;
      }
      const nextInst = loan.repayments.find((r) => !r.paidAt);
      if (!nextInst) {
        res.status(400).json({ok: false, errorKey: 'fin.loanAlreadyPaid'});
        return;
      }

      const payAmount = Math.min(nextInst.amountEtb, loan.remainingBalanceEtb);
      nextInst.paidAt = new Date().toISOString();
      loan.remainingBalanceEtb = Math.max(0, loan.remainingBalanceEtb - payAmount);
      loan.updatedAt = new Date().toISOString();

      const auditRef = `RP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      member.transactions.unshift({
        id: crypto.randomUUID(),
        type: 'loan_repayment',
        amountEtb: payAmount,
        description: `Loan ${loan.id} installment #${nextInst.installmentNumber}`,
        createdAt: new Date().toISOString(),
        auditRef,
      });

      if (!supabase) {
        const db = readLocalDb();
        const idx = db.loans.findIndex((l) => l.id === loan!.id);
        if (idx >= 0) db.loans[idx] = loan;
        db.members[member.vaultId] = member;
        writeLocalDb(db);
      } else {
        const {error: loanErr} = await supabase
          .from('financial_loans')
          .update(mapLoanToRow(loan))
          .eq('id', loan.id);
        if (loanErr) throw loanErr;
        await saveMember(member);
      }

      await recordAudit(
        'member',
        member.memberId,
        'LOAN_REPAYMENT',
        `Paid ${payAmount} ETB on ${loan.id} (#${nextInst.installmentNumber})`
      );
      res.json({ok: true, loan, profile: member});
    } catch (err) {
      console.error('Loan repayment failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Member: Request Human Support
  router.post('/member/support', requireMemberVault, async (req, res) => {
    try {
      const {vaultId, topic, preferredMethod, note} = req.body || {};
      const cleanTopic = cleanStr(topic, 80);
      const cleanMethod = cleanStr(preferredMethod, 40);
      const cleanNote = cleanStr(note, 500);
      if (!cleanTopic || !cleanNote) {
        res.status(400).json({ok: false, errorKey: 'notes.missingRequired'});
        return;
      }
      const member = await getOrCreateMember(vaultId);
      const item: SupportRequestItem = {
        id: `SUP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        memberId: member.memberId,
        applicantName: member.fullName || member.memberId,
        topic: cleanTopic,
        preferredMethod: cleanMethod || 'phone',
        note: cleanNote,
        status: 'open',
        adminNote: '',
        createdAt: new Date().toISOString(),
      };

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const db = readLocalDb();
        db.supportRequests.unshift(item);
        writeLocalDb(db);
      } else {
        const {error} = await supabase.from('financial_support_requests').insert({
          id: item.id,
          member_id: item.memberId,
          applicant_name: item.applicantName,
          topic: item.topic,
          preferred_method: item.preferredMethod,
          note: item.note,
          status: item.status,
          admin_note: item.adminNote,
          created_at: item.createdAt,
        });
        if (error) throw error;
      }

      await recordAudit(
        'member',
        member.memberId,
        'HUMAN_SUPPORT_REQUESTED',
        `${item.id}: ${cleanTopic}`
      );
      res.status(201).json({ok: true, supportRequest: item});
    } catch (err) {
      console.error('Support request failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  async function getAdminAuth(): Promise<{salt: string; hash: string} | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      return readLocalDb().adminAuth;
    }
    const {data, error} = await supabase
      .from('financial_admin_auth')
      .select('salt, hash')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;
    return data ? {salt: data.salt, hash: data.hash} : null;
  }

  // Admin: Status (is passcode configured or claimed?)
  router.get('/admin/status', async (_req, res) => {
    try {
      const envPass = (process.env.FINANCIAL_ADMIN_PASSCODE || '').trim();
      const adminAuth = await getAdminAuth();
      res.json({
        ok: true,
        envConfigured: envPass.length > 0,
        claimed: Boolean(adminAuth) || envPass.length > 0,
      });
    } catch (err) {
      console.error('Admin status error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: First-run setup (locks permanently once claimed or if env var is configured)
  router.post('/admin/setup', async (req, res) => {
    try {
      const envPass = (process.env.FINANCIAL_ADMIN_PASSCODE || '').trim();
      if (envPass.length > 0) {
        res.status(403).json({ok: false, errorKey: 'fin.adminAlreadyClaimed'});
        return;
      }
      const existingAuth = await getAdminAuth();
      if (existingAuth) {
        res.status(403).json({ok: false, errorKey: 'fin.adminAlreadyClaimed'});
        return;
      }
      const passcode = cleanStr(req.body?.passcode, 80);
      if (passcode.length < 6) {
        res.status(400).json({ok: false, errorKey: 'fin.adminPassShort'});
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(passcode, salt, 32).toString('hex');

      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const db = readLocalDb();
        db.adminAuth = {salt, hash};
        writeLocalDb(db);
      } else {
        const {error} = await supabase
          .from('financial_admin_auth')
          .insert({id: 1, salt, hash, updated_at: new Date().toISOString()});
        if (error) {
          res.status(403).json({ok: false, errorKey: 'fin.adminAlreadyClaimed'});
          return;
        }
      }

      await recordAudit('admin', 'ADMIN-SETUP', 'ADMIN_CLAIMED', 'First-run admin credential claimed');
      res.status(201).json({ok: true, token: issueAdminBearerToken()});
    } catch (err) {
      console.error('Admin setup error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: Login
  router.post('/admin/login', async (req, res) => {
    try {
      const passcode = cleanStr(req.body?.passcode, 80);
      const envPass = (process.env.FINANCIAL_ADMIN_PASSCODE || '').trim();
      const adminAuth = envPass.length > 0 ? null : await getAdminAuth();

      let valid = false;
      if (envPass.length > 0) {
        const a = Buffer.from(passcode, 'utf8');
        const b = Buffer.from(envPass, 'utf8');
        valid = a.length === b.length && crypto.timingSafeEqual(a, b);
      } else if (adminAuth) {
        const derived = crypto.scryptSync(passcode, adminAuth.salt, 32);
        try {
          valid = crypto.timingSafeEqual(derived, Buffer.from(adminAuth.hash, 'hex'));
        } catch {
          valid = false;
        }
      }

      if (!valid) {
        res.status(401).json({ok: false, errorKey: 'fin.adminUnauthorized'});
        return;
      }
      res.json({ok: true, token: issueAdminBearerToken()});
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: Overview (sanitized member records — never exposes vaultId or private diary)
  router.get('/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      if (!supabase) {
        const db = readLocalDb();
        const members = Object.values(db.members).map((m) => ({
          memberId: m.memberId,
          fullName: m.fullName,
          idLast4: m.idLast4,
          phone: m.phone,
          kycStatus: m.kycStatus,
          monthlyIncomeEtb: m.monthlyIncomeEtb,
          partnerInstitution: m.partnerInstitution,
          savingsBalanceEtb: m.savingsBalanceEtb,
          savingsGoal: m.savingsGoal,
          createdAt: m.createdAt,
        }));
        res.json({
          ok: true,
          members,
          loans: db.loans,
          supportRequests: db.supportRequests,
          auditLog: db.auditLog.slice(0, 50),
        });
        return;
      }

      const [membersRes, loansRes, supRes, auditRes] = await Promise.all([
        supabase
          .from('financial_members')
          .select(
            'member_id, full_name, id_last4, phone, kyc_status, monthly_income_etb, partner_institution, savings_balance_etb, savings_goal, created_at'
          )
          .order('created_at', {ascending: false}),
        supabase.from('financial_loans').select('*').order('created_at', {ascending: false}),
        supabase
          .from('financial_support_requests')
          .select('*')
          .order('created_at', {ascending: false}),
        supabase
          .from('financial_audit_log')
          .select('*')
          .order('timestamp', {ascending: false})
          .limit(50),
      ]);
      if (membersRes.error) throw membersRes.error;
      if (loansRes.error) throw loansRes.error;
      if (supRes.error) throw supRes.error;
      if (auditRes.error) throw auditRes.error;

      const members = (membersRes.data || []).map((m) => ({
        memberId: String(m.member_id || ''),
        fullName: String(m.full_name || ''),
        idLast4: String(m.id_last4 || ''),
        phone: String(m.phone || ''),
        kycStatus: (m.kyc_status as MemberFinancialProfile['kycStatus']) || 'unverified',
        monthlyIncomeEtb: Number(m.monthly_income_etb || 0),
        partnerInstitution: String(m.partner_institution || ''),
        savingsBalanceEtb: Number(m.savings_balance_etb || 0),
        savingsGoal: (m.savings_goal as MemberFinancialProfile['savingsGoal']) ?? null,
        createdAt: String(m.created_at || ''),
      }));

      res.json({
        ok: true,
        members,
        loans: (loansRes.data || []).map(mapLoanFromRow),
        supportRequests: (supRes.data || []).map(mapSupportFromRow),
        auditLog: (auditRes.data || []).map(mapAuditFromRow),
      });
    } catch (err) {
      console.error('Admin overview failed:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: Verify Member KYC & Partner Institution
  router.post('/admin/members/:memberId/kyc', requireAdmin, async (req, res) => {
    try {
      const {memberId} = req.params;
      const {kycStatus, partnerInstitution} = req.body || {};
      if (!['verified', 'pending', 'unverified'].includes(kycStatus)) {
        res.status(400).json({ok: false});
        return;
      }

      const supabase = getSupabaseAdmin();
      let updatedPartner =
        typeof partnerInstitution === 'string' && partnerInstitution.trim()
          ? cleanStr(partnerInstitution, 80)
          : '';

      if (!supabase) {
        const db = readLocalDb();
        const member = Object.values(db.members).find((m) => m.memberId === memberId);
        if (!member) {
          res.status(404).json({ok: false});
          return;
        }
        member.kycStatus = kycStatus;
        if (updatedPartner) member.partnerInstitution = updatedPartner;
        updatedPartner = member.partnerInstitution;
        writeLocalDb(db);
      } else {
        const {data: existing, error: fetchErr} = await supabase
          .from('financial_members')
          .select('member_id, partner_institution')
          .eq('member_id', memberId)
          .maybeSingle();
        if (fetchErr) throw fetchErr;
        if (!existing) {
          res.status(404).json({ok: false});
          return;
        }
        updatedPartner = updatedPartner || String(existing.partner_institution || '');
        const {error: upErr} = await supabase
          .from('financial_members')
          .update({kyc_status: kycStatus, partner_institution: updatedPartner})
          .eq('member_id', memberId);
        if (upErr) throw upErr;
      }

      await recordAudit(
        'admin',
        'ADMIN-DESK',
        'KYC_REVIEWED',
        `${memberId} KYC -> ${kycStatus} (${updatedPartner})`
      );
      res.json({ok: true});
    } catch (err) {
      console.error('KYC verify error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin / Partner Lender: Approve or Reject Loan Application
  router.post('/admin/loans/:loanId/decision', requireAdmin, async (req, res) => {
    try {
      const {loanId} = req.params;
      const {decision, decisionNote, partnerInstitution} = req.body || {};
      if (!['approved', 'rejected', 'under_review'].includes(decision)) {
        res.status(400).json({ok: false});
        return;
      }

      const supabase = getSupabaseAdmin();
      let loan: LoanApplication | undefined;
      let member: MemberFinancialProfile | undefined;

      if (!supabase) {
        const db = readLocalDb();
        loan = db.loans.find((l) => l.id === loanId);
        if (loan) member = Object.values(db.members).find((m) => m.memberId === loan!.memberId);
      } else {
        const {data: loanRow, error: loanErr} = await supabase
          .from('financial_loans')
          .select('*')
          .eq('id', loanId)
          .maybeSingle();
        if (loanErr) throw loanErr;
        if (loanRow) {
          loan = mapLoanFromRow(loanRow);
          const {data: mRow} = await supabase
            .from('financial_members')
            .select('*')
            .eq('member_id', loan.memberId)
            .maybeSingle();
          if (mRow) member = mapMemberFromRow(mRow);
        }
      }

      if (!loan) {
        res.status(404).json({ok: false});
        return;
      }

      loan.status = decision;
      loan.decisionNote = cleanStr(decisionNote, 300);
      if (typeof partnerInstitution === 'string' && partnerInstitution.trim()) {
        loan.partnerInstitution = cleanStr(partnerInstitution, 80);
      }
      loan.updatedAt = new Date().toISOString();

      if (decision === 'approved' && loan.repayments.length === 0) {
        const now = new Date();
        for (let i = 1; i <= loan.termMonths; i++) {
          const due = new Date(now.getFullYear(), now.getMonth() + i, now.getDate());
          loan.repayments.push({
            installmentNumber: i,
            dueDate: due.toISOString().slice(0, 10),
            amountEtb: loan.monthlyInstallmentEtb,
            paidAt: null,
          });
        }
        if (member) {
          member.transactions.unshift({
            id: crypto.randomUUID(),
            type: 'loan_disbursement',
            amountEtb: loan.amountEtb,
            description: `Approved by ${loan.partnerInstitution} (${loan.id})`,
            createdAt: new Date().toISOString(),
            auditRef: `DS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          });
          member.reminders.unshift({
            id: crypto.randomUUID(),
            messageKey: 'fin.reminderLoanApproved',
            detailText: `${loan.id} — ${loan.amountEtb} ETB (${loan.partnerInstitution})`,
            createdAt: new Date().toISOString(),
          });
        }
      } else if (decision === 'rejected' && member) {
        member.reminders.unshift({
          id: crypto.randomUUID(),
          messageKey: 'fin.reminderLoanRejected',
          detailText: `${loan.id}${loan.decisionNote ? `: ${loan.decisionNote}` : ''}`,
          createdAt: new Date().toISOString(),
        });
      }

      if (!supabase) {
        const db = readLocalDb();
        const idx = db.loans.findIndex((l) => l.id === loan!.id);
        if (idx >= 0) db.loans[idx] = loan;
        if (member) db.members[member.vaultId] = member;
        writeLocalDb(db);
      } else {
        const {error: upLoanErr} = await supabase
          .from('financial_loans')
          .update(mapLoanToRow(loan))
          .eq('id', loan.id);
        if (upLoanErr) throw upLoanErr;
        if (member) await saveMember(member);
      }

      await recordAudit(
        'partner_lender',
        loan.partnerInstitution,
        `LOAN_${decision.toUpperCase()}`,
        `${loan.id} (${loan.memberId}) -> ${decision}`
      );
      res.json({ok: true, loan});
    } catch (err) {
      console.error('Loan decision error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: Update Human Support Request
  router.post('/admin/support/:reqId/update', requireAdmin, async (req, res) => {
    try {
      const {reqId} = req.params;
      const {status, adminNote} = req.body || {};
      if (!['open', 'in_progress', 'resolved'].includes(status)) {
        res.status(400).json({ok: false});
        return;
      }

      const cleanNote = cleanStr(adminNote, 300);
      const supabase = getSupabaseAdmin();
      let updatedItem: SupportRequestItem | undefined;

      if (!supabase) {
        const db = readLocalDb();
        const item = db.supportRequests.find((s) => s.id === reqId);
        if (!item) {
          res.status(404).json({ok: false});
          return;
        }
        item.status = status;
        item.adminNote = cleanNote;
        updatedItem = item;
        writeLocalDb(db);
      } else {
        const {data, error} = await supabase
          .from('financial_support_requests')
          .update({status, admin_note: cleanNote})
          .eq('id', reqId)
          .select('*')
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          res.status(404).json({ok: false});
          return;
        }
        updatedItem = mapSupportFromRow(data);
      }

      await recordAudit(
        'admin',
        'ADMIN-DESK',
        'SUPPORT_UPDATED',
        `${updatedItem.id} -> ${status}`
      );
      res.json({ok: true, supportRequest: updatedItem});
    } catch (err) {
      console.error('Support update error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  // Admin: Download CSV Audit & Operations Report
  router.get('/admin/report.csv', requireAdmin, async (_req, res) => {
    try {
      const supabase = getSupabaseAdmin();
      let logs: AuditLogEntry[];
      if (!supabase) {
        logs = readLocalDb().auditLog;
      } else {
        const {data, error} = await supabase
          .from('financial_audit_log')
          .select('*')
          .order('timestamp', {ascending: false})
          .limit(500);
        if (error) throw error;
        logs = (data || []).map(mapAuditFromRow);
      }

      const header = 'Timestamp,ActorRole,ActorRef,Action,Details,AMLCheckPassed\n';
      const rows = logs
        .map((entry) =>
          [
            entry.timestamp,
            entry.actorRole,
            entry.actorRef,
            entry.action,
            `"${entry.details.replace(/"/g, '""')}"`,
            entry.amlCheckPassed ? 'PASS' : 'REVIEW',
          ].join(',')
        )
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="enat-bank-financial-audit.csv"');
      res.send(header + rows);
    } catch (err) {
      console.error('CSV export error:', err);
      res.status(500).json({ok: false, errorKey: 'gate.errorGeneric'});
    }
  });

  return router;
}
