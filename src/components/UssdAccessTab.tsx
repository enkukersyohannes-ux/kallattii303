import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Delete,
  Hash,
  KeyRound,
  Landmark,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {LanguageCode, TranslationKey} from '../i18n/types';
import {calculateUssdLoanTerms, getUssdCopy} from '../utils/ussdLocalization';
import type {UnlockedVaultSession} from './PrivateGateModal';
import {VoiceGuideBar} from './VoiceGuideBar';

interface UssdAccessTabProps {
  session: UnlockedVaultSession | null;
  onRequestUnlockGate: () => void;
}

interface QuickDialCode {
  id: string;
  code: string;
  telHref: string;
  labelKey: TranslationKey;
  descKey: TranslationKey;
  accentBg: string;
  accentText: string;
  useEnatLogo?: boolean;
}

const VERIFIED_USSD_CODES: QuickDialCode[] = [
  {
    id: 'enat',
    code: '*845#',
    telHref: 'tel:*845%23',
    labelKey: 'ussd.enatBankLabel',
    descKey: 'ussd.enatBankDesc',
    accentBg: 'bg-[#E5F0EA]',
    accentText: 'text-[#3D6B52]',
    useEnatLogo: true,
  },
];

function evaluateOfflineUssd(
  pathSegments: string[],
  lang: LanguageCode,
  hasSession: boolean
): {mode: 'CON' | 'END'; message: string} {
  const copy = getUssdCopy(lang);
  if (pathSegments.length === 0) {
    return {mode: 'CON', message: copy.mainMenu};
  }
  const top = pathSegments[0];
  if (top === '0') return {mode: 'END', message: copy.goodbye};

  if (top === '1') {
    if (pathSegments.length === 1) return {mode: 'CON', message: copy.savingsMenu};
    if (pathSegments[1] === '0') return {mode: 'END', message: copy.goodbye};
    if (pathSegments[1] === '2') return {mode: 'END', message: copy.savingsTip};
    if (pathSegments[1] === '1') {
      return {
        mode: 'END',
        message: hasSession ? copy.serviceUnavailable : copy.unlockRequired,
      };
    }
    return {mode: 'END', message: copy.invalidChoice};
  }

  if (top === '2') {
    if (pathSegments.length === 1) return {mode: 'CON', message: copy.loanMenu};
    if (pathSegments[1] === '0') return {mode: 'END', message: copy.goodbye};
    if (pathSegments[1] === '1') {
      return {
        mode: 'END',
        message: hasSession ? copy.serviceUnavailable : copy.unlockRequired,
      };
    }
    if (pathSegments[1] === '2') {
      if (pathSegments.length === 2) return {mode: 'CON', message: copy.loanEnterAmount};
      const amount = Math.round(Number(pathSegments[2]));
      if (!Number.isFinite(amount) || amount < 500 || amount > 100000) {
        return {mode: 'END', message: copy.loanInvalidAmount};
      }
      if (pathSegments.length === 3) return {mode: 'CON', message: copy.loanChooseMonths};
      const mRaw = pathSegments[3];
      const months =
        mRaw === '1' || mRaw === '3'
          ? 3
          : mRaw === '2' || mRaw === '6'
            ? 6
            : mRaw === '3' || mRaw === '12'
              ? 12
              : 0;
      if (!months) return {mode: 'END', message: copy.invalidChoice};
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

  if (top === '3') return {mode: 'END', message: copy.emergencyNumbers};

  if (top === '4') {
    if (pathSegments.length === 1) return {mode: 'CON', message: copy.callbackMenu};
    if (pathSegments[1] === '0') return {mode: 'END', message: copy.goodbye};
    return {
      mode: 'END',
      message: hasSession ? copy.serviceUnavailable : copy.unlockRequired,
    };
  }

  return {mode: 'END', message: copy.invalidChoice};
}

export const UssdAccessTab: React.FC<UssdAccessTabProps> = ({
  session,
  onRequestUnlockGate,
}) => {
  const {t, language} = useI18n();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  // Interactive USSD simulator state
  const [pathSegments, setPathSegments] = useState<string[]>([]);
  const [inputVal, setInputVal] = useState('');
  const [screenMode, setScreenMode] = useState<'CON' | 'END'>('CON');
  const [screenText, setScreenText] = useState(() => getUssdCopy(language).mainMenu);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const runUssdStep = useCallback(
    async (nextSegments: string[]) => {
      setLoading(true);
      try {
        if (navigator.onLine) {
          const resp = await fetch('/api/ussd/session', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              vaultId: session?.vaultId || undefined,
              authVerifier: session?.authVerifier || undefined,
              lang: language,
              text: nextSegments.join('*'),
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              ok: boolean;
              mode: 'CON' | 'END';
              message: string;
            };
            setPathSegments(nextSegments);
            setScreenMode(data.mode);
            setScreenText(data.message);
            setInputVal('');
            return;
          }
        }
      } catch {
        // Fallback smoothly to local offline USSD evaluator
      } finally {
        setLoading(false);
      }

      const offlineResult = evaluateOfflineUssd(nextSegments, language, Boolean(session));
      setPathSegments(nextSegments);
      setScreenMode(offlineResult.mode);
      setScreenText(offlineResult.message);
      setInputVal('');
    },
    [language, session]
  );

  // Refresh displayed screen cleanly when language or vault unlock changes at root or open menu
  useEffect(() => {
    void runUssdStep(pathSegments);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, session?.vaultId]);

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard blocked on restricted devices; tel link still works directly
    }
  };

  const handleSendInput = (overrideValue?: string) => {
    const chosen = (overrideValue ?? inputVal).trim();
    if (!chosen || loading) return;
    if (screenMode === 'END') {
      void runUssdStep([chosen]);
      return;
    }
    void runUssdStep([...pathSegments, chosen]);
  };

  const handleBack = () => {
    if (loading || pathSegments.length === 0) return;
    void runUssdStep(pathSegments.slice(0, -1));
  };

  const handleReset = () => {
    if (loading) return;
    setInputVal('');
    void runUssdStep([]);
  };

  const dialPreview =
    pathSegments.length === 0 ? '*845#' : `*845*${pathSegments.join('*')}#`;

  return (
    <div className="space-y-6">
      <VoiceGuideBar textToRead={t('ussd.voiceSummary')} />

      {/* Header */}
      <section className="rounded-3xl border border-[#3D6B52]/20 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E5F0EA] text-[#3D6B52]">
            <Hash className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-[#2B2629]">{t('ussd.title')}</h2>
            <p className="text-sm leading-relaxed text-[#6A6066]">{t('ussd.subtitle')}</p>
          </div>
        </div>
      </section>

      {/* Section 1: Verified Ethiopia Quick-Dial USSD Codes */}
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-[#2B2629]">{t('ussd.quickDialTitle')}</h3>
          <p className="text-sm text-[#6A6066]">{t('ussd.quickDialSubtitle')}</p>
        </div>

        <div className="grid grid-cols-1 gap-3.5">
          {VERIFIED_USSD_CODES.map((item) => {
            const isCopied = copiedId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-4"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${item.accentBg} ${item.accentText}`}
                  >
                    {item.useEnatLogo && !logoError ? (
                      <img
                        src="https://asset.brandfetch.io/idhjVj0E9N/idQo7pEjOo.jpeg?updated=1716462546199"
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setLogoError(true)}
                        className="h-8 w-8 rounded-xl object-cover bg-white"
                      />
                    ) : (
                      <Landmark className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#2B2629]">
                        {t(item.labelKey)}
                      </h4>
                      <span
                        dir="ltr"
                        className="rounded-xl bg-white px-2.5 py-1 text-sm font-bold text-[#2B2629] border border-[#2B2629]/10 tabular-nums"
                      >
                        {item.code}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#6A6066]">{t(item.descKey)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={item.telHref}
                    className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#3D6B52] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#315843]"
                  >
                    <PhoneCall className="h-4 w-4" />
                    <span>{t('ussd.dialNowBtn')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(item.id, item.code)}
                    aria-label={`${t('common.copy')} ${item.code}`}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#2B2629]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#2B2629] hover:bg-[#F5EFEA]"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-4 w-4 text-[#3D6B52]" />
                        <span>{t('common.copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[#6A6066]" />
                        <span>{t('common.copy')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Interactive USSD Menu (*845#) */}
      <section className="rounded-3xl border border-[#6F5899]/20 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-[#2B2629]">{t('ussd.simTitle')}</h3>
            <p className="text-sm text-[#6A6066]">{t('ussd.simSubtitle')}</p>
          </div>
          <span
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
              screenMode === 'CON'
                ? 'bg-[#E5F0EA] text-[#3D6B52]'
                : 'bg-[#F0EBF8] text-[#6F5899]'
            }`}
          >
            {screenMode === 'CON' ? t('ussd.simStatusReady') : t('ussd.simStatusEnded')}
          </span>
        </div>

        {!isOnline && (
          <div className="rounded-2xl border border-[#D49546]/30 bg-[#FCF6EC] px-4 py-3 text-xs sm:text-sm text-[#6C4B1D]">
            {t('ussd.simOfflineNotice')}
          </div>
        )}

        {!session && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6F5899]/20 bg-[#F4F0FA] px-4 py-3">
            <p className="text-xs sm:text-sm text-[#2B2629] flex-1 min-w-[200px]">
              {t('ussd.simUnlockHint')}
            </p>
            <button
              type="button"
              onClick={onRequestUnlockGate}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6F5899] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#5D4785]"
            >
              <KeyRound className="h-4 w-4" />
              <span>{t('private.encryptToAccessBtn')}</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Phone Screen Display */}
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-2xl border-2 border-[#2C3B32] bg-[#1E2923] p-4 sm:p-5 text-[#F2FBF5] shadow-inner space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5 text-xs text-[#A8C9B5] tabular-nums">
                <span dir="ltr">{dialPreview}</span>
                <span>{screenMode}</span>
              </div>
              <pre
                aria-live="polite"
                className="min-h-[168px] whitespace-pre-wrap font-sans text-sm sm:text-base leading-relaxed text-[#F5FCF8]"
              >
                {loading ? t('common.loading') : screenText}
              </pre>
            </div>

            {/* Quick Main Menu Choice Buttons when at root */}
            {pathSegments.length === 0 && screenMode === 'CON' && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#6A6066]">{t('ussd.quickPickLabel')}</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      {code: '1', labelKey: 'ussd.opt1'},
                      {code: '2', labelKey: 'ussd.opt2'},
                      {code: '3', labelKey: 'ussd.opt3'},
                      {code: '4', labelKey: 'ussd.opt4'},
                      {code: '0', labelKey: 'ussd.opt0'},
                    ] as Array<{code: string; labelKey: TranslationKey}>
                  ).map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      disabled={loading}
                      onClick={() => handleSendInput(opt.code)}
                      className="min-h-[44px] rounded-xl border border-[#3D6B52]/25 bg-[#FCF8F5] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#2B2629] hover:bg-[#E5F0EA]"
                    >
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Response Form & Navigation */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendInput();
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                inputMode="numeric"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder={t('ussd.simInputPlaceholder')}
                disabled={loading || screenMode === 'END'}
                aria-label={t('ussd.simInputPlaceholder')}
                className="min-h-[46px] flex-1 min-w-[160px] rounded-xl border border-[#2B2629]/20 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629] tabular-nums focus:border-[#3D6B52] focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={loading || screenMode === 'END' || !inputVal.trim()}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#3D6B52] px-4 py-2 text-sm font-semibold text-white hover:bg-[#315843] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                <span>{t('ussd.simSendBtn')}</span>
              </button>
              <button
                type="button"
                disabled={loading || pathSegments.length === 0}
                onClick={handleBack}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#2B2629]/15 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-[#2B2629] hover:bg-[#FCF8F5] disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{t('ussd.simBackBtn')}</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleReset}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#6F5899]/25 bg-[#F0EBF8] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#5E4886] hover:bg-[#E6DDF5]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{t('ussd.simResetBtn')}</span>
              </button>
            </form>
          </div>

          {/* Touch Numeric Keypad for Simple Phone-Style Entry */}
          <div className="lg:col-span-5 rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-4">
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={loading || screenMode === 'END'}
                  onClick={() => setInputVal((prev) => `${prev}${digit}`.slice(0, 12))}
                  className="min-h-[48px] rounded-xl border border-[#2B2629]/10 bg-white text-base font-semibold text-[#2B2629] shadow-xs hover:bg-[#E5F0EA] disabled:opacity-40 tabular-nums"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={loading || !inputVal}
                onClick={() => setInputVal((prev) => prev.slice(0, -1))}
                aria-label={t('common.delete')}
                className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#2B2629]/10 bg-white text-[#6A6066] hover:bg-[#F9E8EC] disabled:opacity-40"
              >
                <Delete className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={loading || screenMode === 'END'}
                onClick={() => setInputVal((prev) => `${prev}0`.slice(0, 12))}
                className="min-h-[48px] rounded-xl border border-[#2B2629]/10 bg-white text-base font-semibold text-[#2B2629] shadow-xs hover:bg-[#E5F0EA] disabled:opacity-40 tabular-nums"
              >
                0
              </button>
              <button
                type="button"
                disabled={loading || screenMode === 'END' || !inputVal.trim()}
                onClick={() => handleSendInput()}
                aria-label={t('ussd.simSendBtn')}
                className="flex min-h-[48px] items-center justify-center rounded-xl bg-[#3D6B52] text-sm font-semibold text-white hover:bg-[#315843] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Privacy & Safety Reassurance */}
      <section className="rounded-3xl border border-[#3D6B52]/20 bg-[#F3F8F5] p-5 flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#3D6B52] shadow-xs">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#2B2629]">{t('ussd.gatewayNoteTitle')}</h3>
          <p className="text-xs sm:text-sm leading-relaxed text-[#4E5A53]">
            {t('ussd.gatewayNoteBody')}
          </p>
        </div>
      </section>
    </div>
  );
};
