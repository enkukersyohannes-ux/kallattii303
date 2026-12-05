import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Bell,
  BookOpen,
  Calculator,
  CheckCircle2,
  Download,
  FileCheck2,
  HandCoins,
  Headphones,
  Landmark,
  Lock,
  PiggyBank,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import type {UnlockedVaultSession} from './PrivateGateModal';
import {VoiceGuideBar} from './VoiceGuideBar';

interface FinancialTransaction {
  id: string;
  type: 'deposit' | 'loan_disbursement' | 'loan_repayment';
  amountEtb: number;
  description: string;
  createdAt: string;
  auditRef: string;
}

interface FinancialReminder {
  id: string;
  messageKey: string;
  detailText: string;
  createdAt: string;
}

interface MemberFinancialProfile {
  memberId: string;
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

interface LoanInstallment {
  installmentNumber: number;
  dueDate: string;
  amountEtb: number;
  paidAt: string | null;
}

interface LoanApplication {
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

interface SupportRequestItem {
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

interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: 'member' | 'admin' | 'partner_lender';
  actorRef: string;
  action: string;
  details: string;
  amlCheckPassed: boolean;
}

interface AdminMemberRow {
  memberId: string;
  fullName: string;
  idLast4: string;
  phone: string;
  kycStatus: 'unverified' | 'pending' | 'verified';
  monthlyIncomeEtb: number;
  partnerInstitution: string;
  savingsBalanceEtb: number;
  savingsGoal: {title: string; targetEtb: number} | null;
  createdAt: string;
}

interface FinancialSupportTabProps {
  session: UnlockedVaultSession;
}

type RoleMode = 'member' | 'admin';
type MemberSubTab = 'overview' | 'loans' | 'learn' | 'support';

const ENAT_BANK_LOGO_URL =
  'https://asset.brandfetch.io/idhjVj0E9N/idQo7pEjOo.jpeg?updated=1716462546199';

const PARTNER_INSTITUTIONS = [
  'Authorized Partner MFI / Enat Women Desk',
  'Enat Bank Women Access Window',
  'Regional Women Microfinance Partner',
];

function computeLoanPreview(amountEtb: number, termMonths: number) {
  const safeAmount = Number.isFinite(amountEtb) && amountEtb > 0 ? Math.round(amountEtb) : 0;
  const annualRatePct = 12;
  const serviceFeeEtb = Math.round(safeAmount * 0.02);
  const interestEtb = Math.round(safeAmount * (annualRatePct / 100) * (termMonths / 12));
  const totalRepaymentEtb = safeAmount + interestEtb + serviceFeeEtb;
  const monthlyInstallmentEtb = termMonths > 0 ? Math.ceil(totalRepaymentEtb / termMonths) : 0;
  return {
    annualRatePct,
    serviceFeeEtb,
    interestEtb,
    totalRepaymentEtb,
    monthlyInstallmentEtb,
  };
}

export const FinancialSupportTab: React.FC<FinancialSupportTabProps> = ({session}) => {
  const {t} = useI18n();

  const [roleMode, setRoleMode] = useState<RoleMode>('member');
  const [memberTab, setMemberTab] = useState<MemberSubTab>('overview');
  const [logoError, setLogoError] = useState(false);

  // Member state
  const [profile, setProfile] = useState<MemberFinancialProfile | null>(null);
  const [loans, setLoans] = useState<LoanApplication[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportRequestItem[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberErrorKey, setMemberErrorKey] = useState<TranslationKey | null>(null);
  const [memberSuccessKey, setMemberSuccessKey] = useState<TranslationKey | null>(null);

  // Deposit & Goal inputs
  const [depositAmount, setDepositAmount] = useState('500');
  const [depositNote, setDepositNote] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  // KYC inputs
  const [fullName, setFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  // Loan calculator & application inputs
  const [loanAmount, setLoanAmount] = useState(5000);
  const [loanPurpose, setLoanPurpose] = useState('purposeShop');
  const [termMonths, setTermMonths] = useState<3 | 6 | 9 | 12>(6);

  // Human support inputs
  const [supportTopic, setSupportTopic] = useState('Loan application help');
  const [supportMethod, setSupportMethod] = useState('Phone Call');
  const [supportNote, setSupportNote] = useState('');

  // Admin state (Bearer token stored strictly in RAM)
  const [adminStatus, setAdminStatus] = useState<{
    envConfigured: boolean;
    claimed: boolean;
  } | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminErrorKey, setAdminErrorKey] = useState<TranslationKey | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminMembers, setAdminMembers] = useState<AdminMemberRow[]>([]);
  const [adminLoans, setAdminLoans] = useState<LoanApplication[]>([]);
  const [adminSupport, setAdminSupport] = useState<SupportRequestItem[]>([]);
  const [adminAudit, setAdminAudit] = useState<AuditLogEntry[]>([]);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [decisionPartners, setDecisionPartners] = useState<Record<string, string>>({});

  const loadMemberProfile = useCallback(async () => {
    setMemberLoading(true);
    setMemberErrorKey(null);
    try {
      const res = await fetch('/api/financial/member/profile', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          vaultId: session.vaultId,
          authVerifier: session.authVerifier,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        profile?: MemberFinancialProfile;
        loans?: LoanApplication[];
        supportRequests?: SupportRequestItem[];
        errorKey?: TranslationKey;
      };
      if (!res.ok || !data.ok || !data.profile) {
        setMemberErrorKey(data.errorKey || 'gate.errorGeneric');
        return;
      }
      setProfile(data.profile);
      setLoans(data.loans || []);
      setSupportRequests(data.supportRequests || []);
      if (data.profile.fullName) setFullName(data.profile.fullName);
      if (data.profile.phone) setPhone(data.profile.phone);
      if (data.profile.monthlyIncomeEtb > 0) setMonthlyIncome(String(data.profile.monthlyIncomeEtb));
      if (data.profile.consentAcceptedAt) setConsentAccepted(true);
      if (data.profile.savingsGoal) {
        setGoalTitle(data.profile.savingsGoal.title);
        setGoalTarget(String(data.profile.savingsGoal.targetEtb));
      }
    } catch {
      setMemberErrorKey('gate.errorGeneric');
    } finally {
      setMemberLoading(false);
    }
  }, [session.vaultId, session.authVerifier]);

  useEffect(() => {
    loadMemberProfile();
  }, [loadMemberProfile]);

  const loadAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/financial/admin/status');
      if (res.ok) {
        const data = (await res.json()) as {envConfigured: boolean; claimed: boolean};
        setAdminStatus({envConfigured: data.envConfigured, claimed: data.claimed});
      }
    } catch {
      // ignore offline
    }
  }, []);

  const loadAdminOverview = useCallback(async (token: string) => {
    setAdminLoading(true);
    try {
      const res = await fetch('/api/financial/admin/overview', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (res.status === 401) {
        setAdminToken(null);
        setAdminErrorKey('fin.adminUnauthorized');
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          members: AdminMemberRow[];
          loans: LoanApplication[];
          supportRequests: SupportRequestItem[];
          auditLog: AuditLogEntry[];
        };
        setAdminMembers(data.members || []);
        setAdminLoans(data.loans || []);
        setAdminSupport(data.supportRequests || []);
        setAdminAudit(data.auditLog || []);
      }
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    if (roleMode === 'admin') {
      loadAdminStatus();
      if (adminToken) {
        loadAdminOverview(adminToken);
      }
    }
  }, [roleMode, adminToken, loadAdminStatus, loadAdminOverview]);

  const loanPreview = useMemo(
    () => computeLoanPreview(loanAmount, termMonths),
    [loanAmount, termMonths]
  );

  const purposeOptions: Array<{id: string; labelKey: TranslationKey}> = [
    {id: 'purposeShop', labelKey: 'fin.purposeShop'},
    {id: 'purposeTailor', labelKey: 'fin.purposeTailor'},
    {id: 'purposeFood', labelKey: 'fin.purposeFood'},
    {id: 'purposeFarm', labelKey: 'fin.purposeFarm'},
    {id: 'purposeHome', labelKey: 'fin.purposeHome'},
  ];

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const res = await fetch('/api/financial/member/savings/deposit', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
        amountEtb: Number(depositAmount),
        note: depositNote,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      profile?: MemberFinancialProfile;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.profile) {
      setMemberErrorKey(data.errorKey || 'fin.invalidAmount');
      return;
    }
    setProfile(data.profile);
    setDepositNote('');
    setMemberSuccessKey('report.savedHonest');
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const res = await fetch('/api/financial/member/savings/goal', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
        title: goalTitle,
        targetEtb: Number(goalTarget),
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      profile?: MemberFinancialProfile;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.profile) {
      setMemberErrorKey(data.errorKey || 'fin.invalidAmount');
      return;
    }
    setProfile(data.profile);
    setMemberSuccessKey('report.savedHonest');
  };

  const handleSaveKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const res = await fetch('/api/financial/member/kyc', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
        fullName,
        idNumber,
        phone,
        monthlyIncomeEtb: Number(monthlyIncome),
        consentAccepted,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      profile?: MemberFinancialProfile;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.profile) {
      setMemberErrorKey(data.errorKey || 'fin.kycIncomplete');
      return;
    }
    setProfile(data.profile);
    setIdNumber('');
    setMemberSuccessKey('fin.kycSavedMsg');
  };

  const handleApplyLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const selectedPurposeLabel = t(`fin.${loanPurpose}` as TranslationKey);
    const res = await fetch('/api/financial/member/loans/apply', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
        amountEtb: loanAmount,
        purpose: selectedPurposeLabel,
        termMonths,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      loan?: LoanApplication;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.loan) {
      setMemberErrorKey(data.errorKey || 'fin.invalidLoanInput');
      return;
    }
    setLoans((prev) => [data.loan!, ...prev]);
    setMemberSuccessKey('fin.loanSubmittedMsg');
  };

  const handleRepayInstallment = async (loanId: string) => {
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const res = await fetch(`/api/financial/member/loans/${loanId}/repay`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      loan?: LoanApplication;
      profile?: MemberFinancialProfile;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.loan) {
      setMemberErrorKey(data.errorKey || 'fin.loanNotActive');
      return;
    }
    setLoans((prev) => prev.map((l) => (l.id === loanId ? data.loan! : l)));
    if (data.profile) setProfile(data.profile);
    setMemberSuccessKey('report.savedHonest');
  };

  const handleRequestSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorKey(null);
    setMemberSuccessKey(null);
    const res = await fetch('/api/financial/member/support', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        vaultId: session.vaultId,
        authVerifier: session.authVerifier,
        topic: supportTopic,
        preferredMethod: supportMethod,
        note: supportNote,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      supportRequest?: SupportRequestItem;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.supportRequest) {
      setMemberErrorKey(data.errorKey || 'notes.missingRequired');
      return;
    }
    setSupportRequests((prev) => [data.supportRequest!, ...prev]);
    setSupportNote('');
    setMemberSuccessKey('fin.supportSentMsg');
  };

  // Admin handlers
  const handleAdminAuthSubmit = async (e: React.FormEvent, mode: 'setup' | 'login') => {
    e.preventDefault();
    setAdminErrorKey(null);
    const endpoint =
      mode === 'setup' ? '/api/financial/admin/setup' : '/api/financial/admin/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({passcode: adminPasscode}),
    });
    const data = (await res.json()) as {
      ok: boolean;
      token?: string;
      errorKey?: TranslationKey;
    };
    if (!res.ok || !data.ok || !data.token) {
      setAdminErrorKey(data.errorKey || 'fin.adminUnauthorized');
      return;
    }
    setAdminPasscode('');
    setAdminToken(data.token);
    await loadAdminStatus();
    await loadAdminOverview(data.token);
  };

  const handleAdminVerifyKyc = async (memberId: string, partnerInstitution: string) => {
    if (!adminToken) return;
    await fetch(`/api/financial/admin/members/${memberId}/kyc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({kycStatus: 'verified', partnerInstitution}),
    });
    await loadAdminOverview(adminToken);
  };

  const handleAdminLoanDecision = async (
    loanId: string,
    decision: 'approved' | 'rejected' | 'under_review'
  ) => {
    if (!adminToken) return;
    await fetch(`/api/financial/admin/loans/${loanId}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        decision,
        decisionNote: decisionNotes[loanId] || '',
        partnerInstitution:
          decisionPartners[loanId] || 'Authorized Partner MFI / Enat Women Desk',
      }),
    });
    await loadAdminOverview(adminToken);
    await loadMemberProfile();
  };

  const handleAdminResolveSupport = async (reqId: string) => {
    if (!adminToken) return;
    await fetch(`/api/financial/admin/support/${reqId}/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({status: 'resolved', adminNote: 'Helper contacted member'}),
    });
    await loadAdminOverview(adminToken);
  };

  const handleDownloadCsv = async () => {
    if (!adminToken) return;
    const res = await fetch('/api/financial/admin/report.csv', {
      headers: {Authorization: `Bearer ${adminToken}`},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bruh-enat-financial-audit.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const kycBadgeLabel =
    profile?.kycStatus === 'verified'
      ? t('fin.kycVerified')
      : profile?.kycStatus === 'pending'
        ? t('fin.kycPending')
        : t('fin.kycUnverified');

  const kycBadgeClass =
    profile?.kycStatus === 'verified'
      ? 'bg-[#E8F0E9] text-[#2B4D3B]'
      : profile?.kycStatus === 'pending'
        ? 'bg-[#EAE3F5] text-[#6F5899]'
        : 'bg-[#F9E8EC] text-[#8C2B45]';

  const goalPct =
    profile?.savingsGoal && profile.savingsGoal.targetEtb > 0
      ? Math.min(
          100,
          Math.round((profile.savingsBalanceEtb / profile.savingsGoal.targetEtb) * 100)
        )
      : 0;

  const totalAdminSavings = adminMembers.reduce((acc, m) => acc + m.savingsBalanceEtb, 0);

  return (
    <div className="space-y-5">
      {/* Header Banner with Enat Bank Logo */}
      <section className="overflow-hidden rounded-3xl border border-[#2B2629]/10 bg-white shadow-sm">
        <div className="bg-gradient-to-r from-[#E8F0E9] via-[#FCF8F5] to-[#F9E8EC] p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#2B2629]/10 bg-white shadow-sm">
                {!logoError ? (
                  <img
                    src={ENAT_BANK_LOGO_URL}
                    alt={t('fin.title')}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError(true)}
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <Landmark className="h-7 w-7 text-[#3D6B52]" />
                )}
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold text-[#2B2629]">
                  {t('fin.title')}
                </h2>
                <p className="mt-0.5 text-sm font-medium text-[#3D6B52]">{t('fin.tagline')}</p>
              </div>
            </div>

            {/* Role Switcher: Member Dashboard vs Admin & Partner Desk */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white/90 p-1 shadow-sm border border-[#2B2629]/10 shrink-0">
              <button
                type="button"
                onClick={() => setRoleMode('member')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                  roleMode === 'member'
                    ? 'bg-[#3D6B52] text-white'
                    : 'text-[#6A6066] hover:text-[#2B2629]'
                }`}
              >
                {t('fin.roleMember')}
              </button>
              <button
                type="button"
                onClick={() => setRoleMode('admin')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                  roleMode === 'admin'
                    ? 'bg-[#6F5899] text-white'
                    : 'text-[#6A6066] hover:text-[#2B2629]'
                }`}
              >
                {t('fin.roleAdmin')}
              </button>
            </div>
          </div>

          <p className="mt-4 rounded-2xl bg-white/85 px-4 py-3 text-xs leading-relaxed text-[#6A6066]">
            {t('fin.platformNotice')}
          </p>
        </div>
      </section>

      <VoiceGuideBar textToRead={t('fin.voiceSummary')} />

      {roleMode === 'member' ? (
        <div className="space-y-5">
          {/* Member Sub-Navigation */}
          <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {id: 'overview' as MemberSubTab, label: t('fin.navOverview'), icon: <PiggyBank className="h-4 w-4" />},
              {id: 'loans' as MemberSubTab, label: t('fin.navLoanApply'), icon: <Calculator className="h-4 w-4" />},
              {id: 'learn' as MemberSubTab, label: t('fin.navLearn'), icon: <BookOpen className="h-4 w-4" />},
              {id: 'support' as MemberSubTab, label: t('fin.navSupport'), icon: <Headphones className="h-4 w-4" />},
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMemberTab(item.id);
                  setMemberErrorKey(null);
                  setMemberSuccessKey(null);
                }}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-xs sm:text-sm font-semibold transition ${
                  memberTab === item.id
                    ? 'border-[#3D6B52] bg-[#3D6B52] text-white shadow-sm'
                    : 'border-[#2B2629]/10 bg-white text-[#2B2629] hover:bg-[#FCF8F5]'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>

          {memberErrorKey && (
            <div className="rounded-2xl bg-[#F9E8EC] p-3.5 text-sm font-medium text-[#8C2B45]">
              {t(memberErrorKey)}
            </div>
          )}
          {memberSuccessKey && (
            <div className="flex items-center gap-2 rounded-2xl bg-[#E8F0E9] p-3.5 text-sm font-medium text-[#2B4D3B]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{t(memberSuccessKey)}</span>
            </div>
          )}

          {memberLoading && !profile && (
            <div className="rounded-3xl bg-white p-6 text-center text-sm text-[#6A6066]">
              {t('common.loading')}
            </div>
          )}

          {/* TAB 1: MY SAVINGS & TRANSACTIONS */}
          {memberTab === 'overview' && profile && (
            <div className="space-y-5">
              {/* Balance + Member ID + KYC Status */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 rounded-3xl border border-[#3D6B52]/20 bg-gradient-to-br from-[#E8F0E9] to-white p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#2B4D3B]">
                      {t('fin.savingsBalance')}
                    </span>
                    <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#2B2629] tabular-nums">
                      {t('fin.memberIdLabel')}: {profile.memberId}
                    </span>
                  </div>
                  <p className="mt-2 text-3xl sm:text-4xl font-bold text-[#2B2629] tabular-nums">
                    {profile.savingsBalanceEtb.toLocaleString()} ETB
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#6A6066]">{t('fin.kycBadge')}:</span>
                    <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${kycBadgeClass}`}>
                      {kycBadgeLabel}
                    </span>
                  </div>
                </div>

                {/* Reminders */}
                <div className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#2B2629]">
                    <Bell className="h-4 w-4 text-[#C85A77]" />
                    <span>{t('fin.remindersTitle')}</span>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {profile.reminders.slice(0, 3).map((rem) => {
                      const label =
                        rem.messageKey === 'fin.reminderLoanApproved'
                          ? t('fin.reminderLoanApproved')
                          : rem.messageKey === 'fin.reminderLoanRejected'
                            ? t('fin.reminderLoanRejected')
                            : t('fin.reminderWelcome');
                      return (
                        <li key={rem.id} className="rounded-xl bg-[#FCF8F5] p-2.5 text-xs text-[#2B2629]">
                          <p className="font-medium">{label}</p>
                          {rem.detailText && (
                            <p className="mt-0.5 text-[#6A6066]">{rem.detailText}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              {/* Deposit + Savings Goal */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form
                  onSubmit={handleDeposit}
                  className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <PiggyBank className="h-5 w-5 text-[#3D6B52]" />
                    <h3 className="text-base font-semibold text-[#2B2629]">
                      {t('fin.depositTitle')}
                    </h3>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={500000}
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder={t('fin.depositAmountPlaceholder')}
                    className="min-h-[46px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629] tabular-nums"
                  />
                  <input
                    type="text"
                    value={depositNote}
                    onChange={(e) => setDepositNote(e.target.value)}
                    placeholder={t('fin.depositNotePlaceholder')}
                    className="min-h-[46px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629]"
                  />
                  <button
                    type="submit"
                    className="min-h-[46px] w-full rounded-2xl bg-[#3D6B52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#315843]"
                  >
                    {t('fin.depositBtn')}
                  </button>
                </form>

                <form
                  onSubmit={handleSaveGoal}
                  className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Target className="h-5 w-5 text-[#6F5899]" />
                    <h3 className="text-base font-semibold text-[#2B2629]">
                      {t('fin.goalTitle')}
                    </h3>
                  </div>
                  <input
                    type="text"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder={t('fin.goalNamePlaceholder')}
                    className="min-h-[46px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629]"
                  />
                  <input
                    type="number"
                    min={50}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    placeholder={t('fin.goalTargetPlaceholder')}
                    className="min-h-[46px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629] tabular-nums"
                  />
                  {profile.savingsGoal && (
                    <div className="space-y-1.5 rounded-2xl bg-[#F0EBF8]/70 p-3">
                      <div className="flex justify-between text-xs font-semibold text-[#2B2629] tabular-nums">
                        <span>
                          {t('fin.goalProgress')}: {profile.savingsGoal.title}
                        </span>
                        <span>{goalPct}%</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full rounded-full bg-[#6F5899] transition-all"
                          style={{width: `${goalPct}%`}}
                        />
                      </div>
                    </div>
                  )}
                  <button
                    type="submit"
                    className="min-h-[46px] w-full rounded-2xl bg-[#6F5899] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5E4886]"
                  >
                    {t('fin.goalSaveBtn')}
                  </button>
                </form>
              </div>

              {/* Transaction History */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-base font-semibold text-[#2B2629]">
                  {t('fin.transactionsTitle')}
                </h3>
                {profile.transactions.length === 0 ? (
                  <p className="text-sm text-[#6A6066]">{t('fin.noTransactions')}</p>
                ) : (
                  <div className="space-y-2">
                    {profile.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FCF8F5] p-3.5"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#2B2629]">{tx.description}</p>
                          <p className="text-xs text-[#6A6066] tabular-nums">
                            {new Date(tx.createdAt).toLocaleDateString()} · {tx.auditRef}
                          </p>
                        </div>
                        <span className="text-sm font-bold text-[#3D6B52] tabular-nums">
                          +{tx.amountEtb.toLocaleString()} ETB
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: KYC, TRANSPARENT LOAN CALCULATOR, APPLICATION & REPAYMENTS */}
          {memberTab === 'loans' && (
            <div className="space-y-5">
              {/* Step 1: Identity & Consent (KYC) */}
              <form
                onSubmit={handleSaveKyc}
                className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-[#2B2629]">{t('fin.kycTitle')}</h3>
                    <p className="mt-0.5 text-xs text-[#6A6066]">{t('fin.kycSubtitle')}</p>
                  </div>
                  <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${kycBadgeClass}`}>
                    {kycBadgeLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.fullNameLabel')}
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.idNumberLabel')}
                    </label>
                    <input
                      type="text"
                      value={idNumber}
                      onChange={(e) => setIdNumber(e.target.value)}
                      placeholder={profile?.idLast4 ? `••••${profile.idLast4}` : 'ET-1234'}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.phoneLabel')}
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="09..."
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.incomeLabel')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={monthlyIncome}
                      onChange={(e) => setMonthlyIncome(e.target.value)}
                      placeholder="4000"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 rounded-2xl bg-[#FCF8F5] p-3 text-xs sm:text-sm text-[#2B2629] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 h-5 w-5 accent-[#3D6B52]"
                  />
                  <span>{t('fin.consentLabel')}</span>
                </label>

                <button
                  type="submit"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#3D6B52] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#315843]"
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>{t('fin.saveKycBtn')}</span>
                </button>
              </form>

              {/* Step 2: Transparent Loan Calculator & Application */}
              <form
                onSubmit={handleApplyLoan}
                className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-5"
              >
                <div className="flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-[#6F5899]" />
                  <h3 className="text-lg font-semibold text-[#2B2629]">{t('fin.calcTitle')}</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm font-semibold text-[#2B2629]">
                        <span>{t('fin.loanAmountLabel')}</span>
                        <span className="tabular-nums">{loanAmount.toLocaleString()} ETB</span>
                      </div>
                      <input
                        type="range"
                        min={500}
                        max={100000}
                        step={500}
                        value={loanAmount}
                        onChange={(e) => setLoanAmount(Number(e.target.value))}
                        className="mt-2 w-full accent-[#6F5899]"
                      />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[#2B2629]">
                        {t('fin.loanPurposeLabel')}
                      </p>
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {purposeOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setLoanPurpose(opt.id)}
                            className={`min-h-[42px] rounded-xl border px-3 py-1.5 text-start text-xs font-semibold transition ${
                              loanPurpose === opt.id
                                ? 'border-[#6F5899] bg-[#6F5899] text-white'
                                : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629]'
                            }`}
                          >
                            {t(opt.labelKey)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[#2B2629]">{t('fin.termLabel')}</p>
                      <div className="mt-2 grid grid-cols-4 gap-2">
                        {([3, 6, 9, 12] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setTermMonths(m)}
                            className={`min-h-[44px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                              termMonths === m
                                ? 'border-[#3D6B52] bg-[#3D6B52] text-white'
                                : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629]'
                            }`}
                          >
                            {m} {t('fin.monthsUnit')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Live Transparent Cost Summary */}
                  <div className="rounded-2xl border border-[#6F5899]/20 bg-[#F0EBF8]/60 p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-white p-3">
                        <p className="text-xs text-[#6A6066]">{t('fin.interestRateLabel')}</p>
                        <p className="mt-0.5 text-base font-bold text-[#2B2629] tabular-nums">
                          {loanPreview.annualRatePct}%
                        </p>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <p className="text-xs text-[#6A6066]">{t('fin.serviceFeeLabel')}</p>
                        <p className="mt-0.5 text-base font-bold text-[#2B2629] tabular-nums">
                          {loanPreview.serviceFeeEtb.toLocaleString()} ETB
                        </p>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <p className="text-xs text-[#6A6066]">{t('fin.monthlyPayLabel')}</p>
                        <p className="mt-0.5 text-lg font-bold text-[#3D6B52] tabular-nums">
                          {loanPreview.monthlyInstallmentEtb.toLocaleString()} ETB
                        </p>
                      </div>
                      <div className="rounded-xl bg-white p-3">
                        <p className="text-xs text-[#6A6066]">{t('fin.totalRepayLabel')}</p>
                        <p className="mt-0.5 text-lg font-bold text-[#2B2629] tabular-nums">
                          {loanPreview.totalRepaymentEtb.toLocaleString()} ETB
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-white/90 p-3 text-xs leading-relaxed text-[#2B2629]">
                      <p className="font-semibold text-[#3D6B52]">{t('fin.eligibilityTitle')}</p>
                      <p className="mt-0.5 text-[#6A6066]">{t('fin.eligibilityBody')}</p>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#6F5899] px-6 py-3 text-sm font-semibold text-white hover:bg-[#5E4886]"
                >
                  <HandCoins className="h-4 w-4" />
                  <span>{t('fin.submitLoanBtn')}</span>
                </button>
              </form>

              {/* My Loan Applications & Repayment Schedules */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4">
                <h3 className="text-lg font-semibold text-[#2B2629]">{t('fin.myLoansTitle')}</h3>
                {loans.length === 0 ? (
                  <p className="text-sm text-[#6A6066]">{t('fin.noLoansYet')}</p>
                ) : (
                  <div className="space-y-4">
                    {loans.map((loan) => {
                      const statusLabel =
                        loan.status === 'approved'
                          ? t('fin.statusApproved')
                          : loan.status === 'rejected'
                            ? t('fin.statusRejected')
                            : loan.status === 'under_review'
                              ? t('fin.statusReview')
                              : t('fin.statusSubmitted');
                      const statusClass =
                        loan.status === 'approved'
                          ? 'bg-[#E8F0E9] text-[#2B4D3B]'
                          : loan.status === 'rejected'
                            ? 'bg-[#F9E8EC] text-[#8C2B45]'
                            : 'bg-[#EAE3F5] text-[#6F5899]';
                      const hasDue = loan.repayments.some((r) => !r.paidAt);

                      return (
                        <article
                          key={loan.id}
                          className="rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-base font-semibold text-[#2B2629] tabular-nums">
                                {loan.amountEtb.toLocaleString()} ETB · {loan.purpose}
                              </p>
                              <p className="text-xs text-[#6A6066] tabular-nums">
                                {loan.id} · {loan.termMonths} {t('fin.monthsUnit')} · {loan.partnerInstitution}
                              </p>
                            </div>
                            <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${statusClass}`}>
                              {statusLabel}
                            </span>
                          </div>

                          {loan.decisionNote && (
                            <p className="rounded-xl bg-white p-2.5 text-xs text-[#2B2629]">
                              {loan.decisionNote}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs sm:text-sm tabular-nums">
                            <span>
                              {t('fin.remainingBalance')}:{' '}
                              <strong>{loan.remainingBalanceEtb.toLocaleString()} ETB</strong>
                            </span>
                            {loan.status === 'approved' && hasDue && (
                              <button
                                type="button"
                                onClick={() => handleRepayInstallment(loan.id)}
                                className="min-h-[40px] rounded-xl bg-[#3D6B52] px-4 py-2 text-xs font-semibold text-white hover:bg-[#315843]"
                              >
                                {t('fin.payNextBtn')}
                              </button>
                            )}
                          </div>

                          {loan.repayments.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {loan.repayments.map((inst) => (
                                <div
                                  key={inst.installmentNumber}
                                  className={`rounded-xl p-2.5 text-xs tabular-nums ${
                                    inst.paidAt
                                      ? 'bg-[#E8F0E9] text-[#2B4D3B]'
                                      : 'bg-white text-[#2B2629]'
                                  }`}
                                >
                                  <p className="font-semibold">
                                    {t('fin.installmentLabel')} #{inst.installmentNumber}
                                  </p>
                                  <p>{inst.amountEtb.toLocaleString()} ETB</p>
                                  <p className="text-[11px] opacity-80">
                                    {inst.paidAt ? t('fin.paidLabel') : `${t('fin.dueLabel')}: ${inst.dueDate}`}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 3: SIMPLE FINANCIAL EDUCATION */}
          {memberTab === 'learn' && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-[#2B2629]">{t('fin.learnTitle')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {titleKey: 'fin.learn1Title' as TranslationKey, bodyKey: 'fin.learn1Body' as TranslationKey, bg: 'bg-[#E8F0E9]/70'},
                  {titleKey: 'fin.learn2Title' as TranslationKey, bodyKey: 'fin.learn2Body' as TranslationKey, bg: 'bg-[#F0EBF8]'},
                  {titleKey: 'fin.learn3Title' as TranslationKey, bodyKey: 'fin.learn3Body' as TranslationKey, bg: 'bg-[#F9E8EC]/70'},
                ].map((card) => (
                  <article
                    key={card.titleKey}
                    className={`rounded-3xl border border-[#2B2629]/10 p-5 shadow-sm ${card.bg}`}
                  >
                    <h4 className="text-base font-semibold text-[#2B2629]">{t(card.titleKey)}</h4>
                    <p className="mt-2 text-sm leading-relaxed text-[#2B2629]">{t(card.bodyKey)}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: HUMAN SUPPORT */}
          {memberTab === 'support' && (
            <div className="space-y-5">
              <form
                onSubmit={handleRequestSupport}
                className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div>
                  <h3 className="text-lg font-semibold text-[#2B2629]">{t('fin.supportTitle')}</h3>
                  <p className="mt-0.5 text-sm text-[#6A6066]">{t('fin.supportSubtitle')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.supportTopicLabel')}
                    </label>
                    <select
                      value={supportTopic}
                      onChange={(e) => setSupportTopic(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm"
                    >
                      <option value="Loan application help">{t('fin.navLoanApply')}</option>
                      <option value="Savings & Goal help">{t('fin.navOverview')}</option>
                      <option value="Identity check (KYC)">{t('fin.kycBadge')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2B2629]">
                      {t('fin.supportMethodLabel')}
                    </label>
                    <select
                      value={supportMethod}
                      onChange={(e) => setSupportMethod(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3 text-sm"
                    >
                      <option value="Phone Call">Phone / Telebirr</option>
                      <option value="Local Desk Visit">Local Partner Desk</option>
                    </select>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={supportNote}
                  onChange={(e) => setSupportNote(e.target.value)}
                  placeholder={t('fin.supportNotePlaceholder')}
                  className="w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] p-3.5 text-sm"
                />

                <button
                  type="submit"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#3D6B52] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#315843]"
                >
                  <Headphones className="h-4 w-4" />
                  <span>{t('fin.supportSendBtn')}</span>
                </button>
              </form>

              {supportRequests.length > 0 && (
                <div className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-2.5">
                  {supportRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FCF8F5] p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#2B2629]">
                          {req.topic} ({req.preferredMethod})
                        </p>
                        <p className="text-xs text-[#6A6066]">{req.note}</p>
                        {req.adminNote && (
                          <p className="mt-1 text-xs font-medium text-[#3D6B52]">{req.adminNote}</p>
                        )}
                      </div>
                      <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#6F5899] uppercase">
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ADMIN & AUTHORIZED PARTNER LENDER DESK */
        <div className="space-y-5">
          {!adminToken ? (
            <form
              onSubmit={(e) =>
                handleAdminAuthSubmit(
                  e,
                  adminStatus && !adminStatus.claimed && !adminStatus.envConfigured
                    ? 'setup'
                    : 'login'
                )
              }
              className="mx-auto max-w-md rounded-3xl border border-[#6F5899]/25 bg-white p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAE3F5] text-[#6F5899]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-semibold text-[#2B2629]">
                  {adminStatus && !adminStatus.claimed && !adminStatus.envConfigured
                    ? t('fin.adminSetupTitle')
                    : t('fin.adminLoginTitle')}
                </h3>
              </div>

              {adminStatus && !adminStatus.claimed && !adminStatus.envConfigured && (
                <p className="text-xs leading-relaxed text-[#6A6066]">
                  {t('fin.adminSetupExplain')}
                </p>
              )}

              <input
                type="password"
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder={t('fin.adminPassPlaceholder')}
                className="min-h-[46px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-4 text-sm"
              />

              {adminErrorKey && (
                <p className="rounded-xl bg-[#F9E8EC] p-3 text-xs font-medium text-[#8C2B45]">
                  {t(adminErrorKey)}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-2xl bg-[#6F5899] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5E4886]"
              >
                {adminStatus && !adminStatus.claimed && !adminStatus.envConfigured
                  ? t('fin.adminSetupBtn')
                  : t('fin.adminLoginBtn')}
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Admin Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-[#2B2629]/10 p-4 shadow-sm">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3D6B52] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#315843]"
                >
                  <Download className="h-4 w-4" />
                  <span>{t('fin.adminDownloadCsv')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdminToken(null)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-4 py-2 text-xs sm:text-sm font-semibold text-[#2B2629]"
                >
                  <Lock className="h-4 w-4 text-[#6F5899]" />
                  <span>{t('fin.adminLogoutBtn')}</span>
                </button>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white border border-[#2B2629]/10 p-4 shadow-sm">
                  <p className="text-xs text-[#6A6066]">{t('fin.adminKpiMembers')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#2B2629] tabular-nums">
                    {adminMembers.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#2B2629]/10 p-4 shadow-sm">
                  <p className="text-xs text-[#6A6066]">{t('fin.adminKpiSavings')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#3D6B52] tabular-nums">
                    {totalAdminSavings.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#2B2629]/10 p-4 shadow-sm">
                  <p className="text-xs text-[#6A6066]">{t('fin.adminKpiLoans')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#6F5899] tabular-nums">
                    {adminLoans.length}
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-[#2B2629]/10 p-4 shadow-sm">
                  <p className="text-xs text-[#6A6066]">{t('fin.adminKpiSupport')}</p>
                  <p className="mt-1 text-2xl font-bold text-[#C85A77] tabular-nums">
                    {adminSupport.length}
                  </p>
                </div>
              </div>

              {adminLoading && (
                <p className="text-sm text-[#6A6066]">{t('common.loading')}</p>
              )}

              {/* Loan Review Queue */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-base font-semibold text-[#2B2629]">
                  {t('fin.adminLoansHeading')}
                </h3>
                {adminLoans.length === 0 ? (
                  <p className="text-sm text-[#6A6066]">{t('fin.noLoansYet')}</p>
                ) : (
                  <div className="space-y-3">
                    {adminLoans.map((loan) => (
                      <div
                        key={loan.id}
                        className="rounded-2xl bg-[#FCF8F5] border border-[#2B2629]/10 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#2B2629] tabular-nums">
                              {loan.applicantName} ({loan.memberId}) — {loan.amountEtb.toLocaleString()} ETB / {loan.termMonths}m
                            </p>
                            <p className="text-xs text-[#6A6066] tabular-nums">
                              {loan.id} · {loan.purpose} · Affordability {loan.affordabilityRatioPct}%
                            </p>
                          </div>
                          <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold uppercase text-[#6F5899]">
                            {loan.status}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select
                            value={decisionPartners[loan.id] || loan.partnerInstitution}
                            onChange={(e) =>
                              setDecisionPartners((prev) => ({...prev, [loan.id]: e.target.value}))
                            }
                            aria-label={t('fin.adminPartnerLabel')}
                            className="min-h-[42px] rounded-xl border border-[#2B2629]/15 bg-white px-3 text-xs"
                          >
                            {PARTNER_INSTITUTIONS.map((inst) => (
                              <option key={inst} value={inst}>
                                {inst}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={decisionNotes[loan.id] || ''}
                            onChange={(e) =>
                              setDecisionNotes((prev) => ({...prev, [loan.id]: e.target.value}))
                            }
                            placeholder={t('fin.adminDecisionNotePlaceholder')}
                            className="min-h-[42px] rounded-xl border border-[#2B2629]/15 bg-white px-3 text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdminLoanDecision(loan.id, 'approved')}
                            className="min-h-[40px] rounded-xl bg-[#3D6B52] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#315843]"
                          >
                            {t('fin.adminApproveBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminLoanDecision(loan.id, 'rejected')}
                            className="min-h-[40px] rounded-xl bg-[#C85A77] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#B24864]"
                          >
                            {t('fin.adminRejectBtn')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Members & KYC Table */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#3D6B52]" />
                  <h3 className="text-base font-semibold text-[#2B2629]">
                    {t('fin.adminMembersHeading')}
                  </h3>
                </div>
                <div className="space-y-2">
                  {adminMembers.map((m) => (
                    <div
                      key={m.memberId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FCF8F5] p-3.5 text-xs sm:text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#2B2629]">
                          {m.fullName || m.memberId} ({m.memberId})
                        </p>
                        <p className="text-xs text-[#6A6066] tabular-nums">
                          {m.savingsBalanceEtb.toLocaleString()} ETB · KYC: {m.kycStatus} · {m.partnerInstitution}
                        </p>
                      </div>
                      {m.kycStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() => handleAdminVerifyKyc(m.memberId, m.partnerInstitution)}
                          className="min-h-[40px] rounded-xl bg-[#6F5899] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5E4886]"
                        >
                          {t('fin.adminVerifyKycBtn')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {/* Human Support Queue */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-base font-semibold text-[#2B2629]">
                  {t('fin.adminSupportHeading')}
                </h3>
                {adminSupport.length === 0 ? (
                  <p className="text-sm text-[#6A6066]">—</p>
                ) : (
                  <div className="space-y-2">
                    {adminSupport.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FCF8F5] p-3.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#2B2629]">
                            {s.applicantName} · {s.topic} ({s.preferredMethod})
                          </p>
                          <p className="text-[#6A6066]">{s.note}</p>
                        </div>
                        {s.status !== 'resolved' ? (
                          <button
                            type="button"
                            onClick={() => handleAdminResolveSupport(s.id)}
                            className="min-h-[38px] rounded-xl bg-[#3D6B52] px-3 py-1.5 font-semibold text-white"
                          >
                            {t('fin.adminResolveBtn')}
                          </button>
                        ) : (
                          <span className="rounded-lg bg-[#E8F0E9] px-2.5 py-1 font-semibold text-[#2B4D3B]">
                            {s.status}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Compliance & AML Audit Trail */}
              <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm space-y-3">
                <h3 className="text-base font-semibold text-[#2B2629]">
                  {t('fin.adminAuditHeading')}
                </h3>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {adminAudit.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FCF8F5] px-3 py-2 text-xs tabular-nums"
                    >
                      <span>
                        <strong>{entry.action}</strong> · {entry.actorRef} · {entry.details}
                      </span>
                      <span className="text-[#6A6066]">
                        {new Date(entry.timestamp).toLocaleTimeString()} ·{' '}
                        {entry.amlCheckPassed ? 'AML OK' : 'AML REVIEW'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
