import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import {
  decryptCommunityDrafts,
  getRawCommunityDrafts,
  removeCommunityDraft,
  saveEncryptedCommunityDraft,
} from '../lib/crypto';
import {VoiceGuideBar} from './VoiceGuideBar';

export interface CommunityFormState {
  whatHappened: string;
  whenHappened: string;
  whereHappened: string;
  whoNeedsHelp: string;
  immediateDanger: string;
  helpNeeded: string[];
  extraDetails: string;
  honeypot: string;
}

export const INITIAL_COMMUNITY_FORM: CommunityFormState = {
  whatHappened: '',
  whenHappened: '',
  whereHappened: '',
  whoNeedsHelp: '',
  immediateDanger: '',
  helpNeeded: [],
  extraDetails: '',
  honeypot: '',
};

interface CommunityNotesViewProps {
  form: CommunityFormState;
  setForm: React.Dispatch<React.SetStateAction<CommunityFormState>>;
  onBack: () => void;
}

const HELP_OPTIONS: Array<{value: string; labelKey: TranslationKey}> = [
  {value: 'medical', labelKey: 'notes.helpMedical'},
  {value: 'shelter', labelKey: 'notes.helpShelter'},
  {value: 'police', labelKey: 'notes.helpPolice'},
  {value: 'legal', labelKey: 'notes.helpLegal'},
  {value: 'money', labelKey: 'notes.helpMoney'},
  {value: 'talk', labelKey: 'notes.helpTalk'},
];

const WHO_OPTIONS: Array<{value: string; labelKey: TranslationKey}> = [
  {value: 'self', labelKey: 'notes.field4Self'},
  {value: 'friend', labelKey: 'notes.field4Friend'},
  {value: 'child', labelKey: 'notes.field4Child'},
  {value: 'other', labelKey: 'notes.field4Other'},
];

export const CommunityNotesView: React.FC<CommunityNotesViewProps> = ({
  form,
  setForm,
  onBack,
}) => {
  const {t} = useI18n();
  const isOnline = useOnlineStatus();

  const [challenge, setChallenge] = useState<{token: string; issuedAt: number} | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const [statusMessageKey, setStatusMessageKey] = useState<TranslationKey | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(() => getRawCommunityDrafts().length);
  const [syncing, setSyncing] = useState(false);

  const fetchChallenge = async () => {
    if (!navigator.onLine) return;
    try {
      const res = await fetch('/api/community-challenge');
      if (res.ok) {
        const data = (await res.json()) as {challengeToken: string; issuedAt: number};
        setChallenge({token: data.challengeToken, issuedAt: data.issuedAt});
      }
    } catch {
      // Offline or unreachable
    }
  };

  useEffect(() => {
    fetchChallenge();
  }, [isOnline]);

  const toggleHelpOption = (val: string) => {
    setForm((prev) => ({
      ...prev,
      helpNeeded: prev.helpNeeded.includes(val)
        ? prev.helpNeeded.filter((item) => item !== val)
        : [...prev.helpNeeded, val],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorKey(null);
    setStatusMessageKey(null);

    if (
      !form.whatHappened.trim() ||
      !form.whenHappened.trim() ||
      !form.whereHappened.trim() ||
      !form.whoNeedsHelp ||
      !form.immediateDanger ||
      form.helpNeeded.length === 0
    ) {
      setErrorKey('notes.missingRequired');
      return;
    }

    const payloadBase = {
      whatHappened: form.whatHappened.trim(),
      whenHappened: form.whenHappened.trim(),
      whereHappened: form.whereHappened.trim(),
      whoNeedsHelp: form.whoNeedsHelp,
      immediateDanger: form.immediateDanger,
      helpNeeded: form.helpNeeded,
      extraDetails: form.extraDetails.trim(),
    };

    if (!navigator.onLine) {
      await saveEncryptedCommunityDraft(payloadBase);
      setPendingCount(getRawCommunityDrafts().length);
      setForm(INITIAL_COMMUNITY_FORM);
      setStatusMessageKey('notes.savedOfflineDraft');
      return;
    }

    setSubmitting(true);
    try {
      let activeChallenge = challenge;
      if (!activeChallenge) {
        const chRes = await fetch('/api/community-challenge');
        if (chRes.ok) {
          const chData = (await chRes.json()) as {challengeToken: string; issuedAt: number};
          activeChallenge = {token: chData.challengeToken, issuedAt: chData.issuedAt};
          await new Promise((r) => setTimeout(r, 1250));
        }
      }

      const res = await fetch('/api/community-notes', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ...payloadBase,
          website_url: form.honeypot,
          challengeToken: activeChallenge?.token || '',
          issuedAt: activeChallenge?.issuedAt || 0,
        }),
      });

      const data = (await res.json()) as {
        ok: boolean;
        messageKey?: TranslationKey;
        errorKey?: TranslationKey;
      };

      if (!res.ok || !data.ok) {
        setErrorKey(data.errorKey || 'notes.validationFailed');
        await fetchChallenge();
        return;
      }

      setForm(INITIAL_COMMUNITY_FORM);
      setStatusMessageKey('notes.savedHonest');
      await fetchChallenge();
    } catch {
      await saveEncryptedCommunityDraft(payloadBase);
      setPendingCount(getRawCommunityDrafts().length);
      setForm(INITIAL_COMMUNITY_FORM);
      setStatusMessageKey('notes.savedOfflineDraft');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncOfflineDrafts = async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    setErrorKey(null);
    try {
      const drafts = await decryptCommunityDrafts();
      for (const draft of drafts) {
        const chRes = await fetch('/api/community-challenge');
        if (!chRes.ok) break;
        const ch = (await chRes.json()) as {challengeToken: string; issuedAt: number};
        await new Promise((r) => setTimeout(r, 1300));
        const res = await fetch('/api/community-notes', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            ...(draft.data as Record<string, unknown>),
            website_url: '',
            challengeToken: ch.challengeToken,
            issuedAt: ch.issuedAt,
          }),
        });
        if (res.ok) {
          removeCommunityDraft(draft.id);
        }
      }
      setPendingCount(getRawCommunityDrafts().length);
      if (getRawCommunityDrafts().length === 0) {
        setStatusMessageKey('common.onlineSynced');
      }
    } finally {
      setSyncing(false);
    }
  };

  const voiceText = `${t('notes.title')}. ${t('notes.subtitle')} ${t('notes.dangerBanner')}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#2B2629]/12 bg-white px-4 py-2 text-sm font-medium text-[#2B2629] hover:bg-[#FCF8F5] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t('common.goBack')}</span>
        </button>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3D6B52]">
          <Lock className="h-3.5 w-3.5" />
          <span>{t('notes.anonymousBadge')}</span>
        </span>
      </div>

      {/* Immediate Danger Banner with direct 911 call link (no SOS nav button) */}
      <div className="rounded-3xl border border-[#C85A77]/35 bg-[#F9E8EC] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-6 w-6 shrink-0 text-[#C85A77] mt-0.5" />
            <p className="text-sm sm:text-base font-medium text-[#2B2629]">
              {t('notes.dangerBanner')}
            </p>
          </div>
          <a
            href="tel:911"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C85A77] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#B24864] whitespace-nowrap shrink-0 tabular-nums"
          >
            <PhoneCall className="h-4 w-4" />
            <span>{t('sos.callNow')} 911</span>
          </a>
        </div>
      </div>

      <VoiceGuideBar textToRead={voiceText} />

      {/* Pending Offline Encrypted Drafts */}
      {pendingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6F5899]/25 bg-[#F0EBF8] p-4">
          <p className="text-sm font-medium text-[#2B2629] tabular-nums">
            {t('notes.offlineDraftsPending')} {pendingCount}
          </p>
          {isOnline && (
            <button
              type="button"
              onClick={handleSyncOfflineDrafts}
              disabled={syncing}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6F5899] px-4 py-2 text-sm font-medium text-white hover:bg-[#5E4886]"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{t('common.syncNow')}</span>
            </button>
          )}
        </div>
      )}

      {/* Header + Named Recipient Card (Clean SVG Visual, No AI Images) */}
      <div className="overflow-hidden rounded-3xl border border-[#2B2629]/10 bg-white shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3">
          <div className="sm:col-span-1 flex items-center justify-center bg-gradient-to-br from-[#E8F0E9] via-[#FCF8F5] to-[#EAE3F5] p-6">
            <div className="flex flex-col items-center gap-2">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-[#3D6B52] shadow-sm">
                <ShieldCheck className="h-9 w-9" />
              </div>
              <svg aria-hidden="true" viewBox="0 0 100 24" className="h-5 w-24 text-[#6F5899]/40">
                <circle cx="24" cy="12" r="5" fill="currentColor" />
                <circle cx="50" cy="12" r="6" fill="#C85A77" fillOpacity="0.45" />
                <circle cx="76" cy="12" r="5" fill="#3D6B52" fillOpacity="0.45" />
              </svg>
            </div>
          </div>
          <div className="sm:col-span-2 p-5 sm:p-6">
            <h1 className="text-2xl font-semibold text-[#2B2629]">{t('notes.title')}</h1>
            <p className="mt-1 text-sm text-[#6A6066]">{t('notes.subtitle')}</p>
            <div className="mt-4 rounded-2xl bg-[#FCF8F5] p-3.5 text-xs leading-relaxed text-[#6A6066]">
              <p className="font-semibold text-[#2B2629]">{t('notes.recipientHeading')}</p>
              <p className="mt-1">{t('notes.recipientBody')}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 7-Field Community Reporting Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-7 shadow-sm"
      >
        <div className="hidden" aria-hidden="true">
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={form.honeypot}
            onChange={(e) => setForm((p) => ({...p, honeypot: e.target.value}))}
          />
        </div>

        {/* Field 1 */}
        <div>
          <label className="block text-sm font-semibold text-[#2B2629]">
            {t('notes.field1Label')}
          </label>
          <textarea
            rows={3}
            value={form.whatHappened}
            onChange={(e) => setForm((p) => ({...p, whatHappened: e.target.value}))}
            placeholder={t('notes.field1Placeholder')}
            className="mt-2 w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] p-3.5 text-sm text-[#2B2629]"
          />
        </div>

        {/* Field 2 & Field 3 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#2B2629]">
              {t('notes.field2Label')}
            </label>
            <input
              type="text"
              value={form.whenHappened}
              onChange={(e) => setForm((p) => ({...p, whenHappened: e.target.value}))}
              placeholder={t('notes.field2Placeholder')}
              className="mt-2 min-h-[44px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2.5 text-sm text-[#2B2629]"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-[#2B2629]">
              {t('notes.field3Label')}
            </label>
            <input
              type="text"
              value={form.whereHappened}
              onChange={(e) => setForm((p) => ({...p, whereHappened: e.target.value}))}
              placeholder={t('notes.field3Placeholder')}
              className="mt-2 min-h-[44px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2.5 text-sm text-[#2B2629]"
            />
          </div>
        </div>

        {/* Field 4 */}
        <div>
          <p className="text-sm font-semibold text-[#2B2629]">{t('notes.field4Label')}</p>
          <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {WHO_OPTIONS.map((opt) => {
              const active = form.whoNeedsHelp === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm((p) => ({...p, whoNeedsHelp: opt.value}))}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'border-[#3D6B52] bg-[#3D6B52] text-white'
                      : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629] hover:bg-[#E8F0E9]'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Field 5 */}
        <div>
          <p className="text-sm font-semibold text-[#2B2629]">{t('notes.field5Label')}</p>
          <div className="mt-2 grid grid-cols-3 gap-2.5">
            {[
              {value: 'yes', labelKey: 'common.yes' as TranslationKey},
              {value: 'no', labelKey: 'common.no' as TranslationKey},
              {value: 'not_sure', labelKey: 'common.notSure' as TranslationKey},
            ].map((opt) => {
              const active = form.immediateDanger === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm((p) => ({...p, immediateDanger: opt.value}))}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'border-[#C85A77] bg-[#C85A77] text-white'
                      : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629] hover:bg-[#F9E8EC]'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Field 6 */}
        <div>
          <p className="text-sm font-semibold text-[#2B2629]">{t('notes.field6Label')}</p>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {HELP_OPTIONS.map((opt) => {
              const active = form.helpNeeded.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleHelpOption(opt.value)}
                  className={`min-h-[44px] rounded-xl border px-4 py-2 text-start text-sm font-medium transition ${
                    active
                      ? 'border-[#6F5899] bg-[#6F5899] text-white'
                      : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629] hover:bg-[#EAE3F5]'
                  }`}
                >
                  {t(opt.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Field 7 */}
        <div>
          <label className="block text-sm font-semibold text-[#2B2629]">
            {t('notes.field7Label')}
          </label>
          <textarea
            rows={2}
            value={form.extraDetails}
            onChange={(e) => setForm((p) => ({...p, extraDetails: e.target.value}))}
            placeholder={t('notes.field7Placeholder')}
            className="mt-2 w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] p-3.5 text-sm text-[#2B2629]"
          />
        </div>

        {errorKey && (
          <div className="rounded-2xl bg-[#F9E8EC] p-3.5 text-sm font-medium text-[#8C2B45]">
            {t(errorKey)}
          </div>
        )}

        {statusMessageKey && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#E8F0E9] p-4 text-sm font-medium text-[#2B4D3B]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{t(statusMessageKey)}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <p className="text-xs text-[#6A6066]">{t('notes.privacyNotice')}</p>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#3D6B52] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#315843] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? t('common.loading') : t('notes.submitBtn')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
