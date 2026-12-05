import React, {useCallback, useEffect, useState} from 'react';
import {
  Calendar as CalendarIcon,
  LogOut,
  NotebookPen,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import {
  CommunityNotesView,
  INITIAL_COMMUNITY_FORM,
  type CommunityFormState,
} from './components/CommunityNotesView';
import {EthiopianCalendarView} from './components/EthiopianCalendarView';
import {PrivateDashboardView} from './components/PrivateDashboardView';
import {PrivateGateModal, type UnlockedVaultSession} from './components/PrivateGateModal';
import type {DecryptedSurvivorReport} from './components/PrivateReportsTab';
import {PwaGuideView} from './components/PwaGuideView';
import type {TrustedContactItem} from './components/TrustedContactsTab';
import {useAutoLockAndShake} from './hooks/useAutoLockAndShake';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {I18nProvider, useI18n} from './i18n/I18nContext';
import {SUPPORTED_LANGUAGES, type LanguageCode} from './i18n/types';
import {decryptWithKey, getOfflineSurvivorDrafts} from './lib/crypto';

type PublicPage = 'calendar' | 'notes' | 'guide';

const SHAKE_PREF_KEY = 'cal_shake_pref_v1';

const AppShell: React.FC = () => {
  const {language, setLanguage, isRtl, setSomaliRtl, t} = useI18n();
  const isOnline = useOnlineStatus();

  const [publicPage, setPublicPage] = useState<PublicPage>('calendar');
  const [communityForm, setCommunityForm] = useState<CommunityFormState>(INITIAL_COMMUNITY_FORM);

  // Safe Place ("Door 2") state — triple-tap opens Safe Place; code gate encrypts/unlocks support data
  const [isSafePlaceOpen, setIsSafePlaceOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [vaultSession, setVaultSession] = useState<UnlockedVaultSession | null>(null);
  const [decryptedReports, setDecryptedReports] = useState<DecryptedSurvivorReport[]>([]);
  const [decryptedContacts, setDecryptedContacts] = useState<TrustedContactItem[]>([]);
  const [safetyAccepted, setSafetyAccepted] = useState(false);

  const [shakeEnabled, setShakeEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHAKE_PREF_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  const wipePrivateMemory = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVaultSession(null);
    setDecryptedReports([]);
    setDecryptedContacts([]);
    setSafetyAccepted(false);
    setGateOpen(false);
    setIsSafePlaceOpen(false);
  }, []);

  // One-tap Quick Exit without confirmation
  const handleQuickExit = useCallback(() => {
    wipePrivateMemory();
    setPublicPage('calendar');
    try {
      window.history.replaceState(null, '', '/');
      window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
    } catch {
      // ignore
    }
  }, [wipePrivateMemory]);

  const {secondsLeft} = useAutoLockAndShake({
    isPrivateOpen: isSafePlaceOpen,
    inactivityLimitSeconds: 90,
    shakeEnabled,
    onAutoLock: wipePrivateMemory,
    onQuickExit: handleQuickExit,
  });

  // Keyboard shortcuts: Shift+L opens Safe Place, Escape triggers Quick Exit if inside Safe Place
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault();
        if (!isSafePlaceOpen) setIsSafePlaceOpen(true);
      } else if (e.key === 'Escape' && isSafePlaceOpen) {
        e.preventDefault();
        handleQuickExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSafePlaceOpen, handleQuickExit]);

  const handleToggleShake = () => {
    setShakeEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SHAKE_PREF_KEY, next ? 'on' : 'off');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleVaultUnlocked = async (session: UnlockedVaultSession) => {
    setGateOpen(false);

    // Decrypt reports in memory
    const reportsList: DecryptedSurvivorReport[] = [];
    for (const encRow of session.initialEncryptedReports) {
      try {
        const plain = await decryptWithKey<DecryptedSurvivorReport>(
          session.aesKey,
          encRow.iv,
          encRow.ciphertext
        );
        reportsList.push(plain);
      } catch {
        // skip corrupted item
      }
    }

    // Merge any offline encrypted drafts for this vault
    const offlineDrafts = getOfflineSurvivorDrafts(session.vaultId);
    for (const draft of offlineDrafts) {
      if (!reportsList.some((r) => r.id === draft.id)) {
        try {
          const plain = await decryptWithKey<DecryptedSurvivorReport>(
            session.aesKey,
            draft.iv,
            draft.ciphertext
          );
          reportsList.unshift({...plain, isOfflinePending: true});
        } catch {
          // skip
        }
      }
    }

    let contactsList: TrustedContactItem[] = [];
    if (session.initialEncryptedContacts) {
      try {
        contactsList = await decryptWithKey<TrustedContactItem[]>(
          session.aesKey,
          session.initialEncryptedContacts.iv,
          session.initialEncryptedContacts.ciphertext
        );
      } catch {
        contactsList = [];
      }
    }

    setDecryptedReports(reportsList);
    setDecryptedContacts(contactsList);
    setVaultSession(session);
    setIsSafePlaceOpen(true);
  };

  const navItems: Array<{id: PublicPage; label: string; icon: React.ReactNode}> = [
    {id: 'calendar', label: t('nav.calendar'), icon: <CalendarIcon className="h-5 w-5" />},
    {id: 'notes', label: t('nav.notes'), icon: <NotebookPen className="h-5 w-5" />},
    {id: 'guide', label: t('nav.guide'), icon: <Smartphone className="h-5 w-5" />},
  ];

  return (
    <div className="min-h-screen bg-[#FCF8F5] text-[#2B2629] flex flex-col">
      {/* Sticky Neutral Top Bar + Always-Visible Quick Exit */}
      <header className="sticky top-0 z-40 border-b border-[#2B2629]/10 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          {/* Zone 1: Neutral Calendar Wordmark */}
          <button
            type="button"
            onClick={() => {
              if (!isSafePlaceOpen) setPublicPage('calendar');
            }}
            className="flex min-h-[44px] items-center gap-2.5 text-start whitespace-nowrap shrink-0"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3D6B52] text-white">
              <CalendarIcon className="h-5 w-5" />
            </span>
            <span className="font-display text-lg font-semibold text-[#2B2629]">
              {t('app.title')}
            </span>
          </button>

          {/* Zone 2: Desktop Navigation Links (No SOS on public cover) */}
          {!isSafePlaceOpen && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6A6066]">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPublicPage(item.id)}
                  className={`min-h-[40px] border-b-2 px-1 transition whitespace-nowrap shrink-0 ${
                    publicPage === item.id
                      ? 'border-[#C85A77] text-[#2B2629] font-semibold'
                      : 'border-transparent hover:text-[#2B2629]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          {/* Zone 3: Language Switcher + Always-Visible Quick Exit */}
          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="lang-select" className="sr-only">
              Language
            </label>
            <select
              id="lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="min-h-[44px] max-w-[126px] sm:max-w-none rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-2.5 py-1.5 text-xs sm:text-sm font-medium text-[#2B2629]"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName}
                </option>
              ))}
            </select>

            {language === 'so' && (
              <button
                type="button"
                onClick={() => setSomaliRtl(!isRtl)}
                className="hidden sm:inline-flex min-h-[44px] items-center rounded-xl border border-[#2B2629]/15 bg-white px-2.5 py-1.5 text-xs font-medium text-[#2B2629] hover:bg-[#FCF8F5] whitespace-nowrap"
              >
                {isRtl ? t('nav.ltrToggle') : t('nav.rtlToggle')}
              </button>
            )}

            {/* Always-visible 1-tap Quick Exit without confirmation */}
            <button
              type="button"
              onClick={handleQuickExit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#C85A77] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition hover:bg-[#B24864] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span>{t('nav.quickExit')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Non-intrusive Offline Banner */}
      {!isOnline && (
        <div className="border-b border-[#6F5899]/20 bg-[#F0EBF8] px-4 py-2 text-center text-xs sm:text-sm font-medium text-[#2B2629]">
          <WifiOff className="inline h-4 w-4 me-1.5 text-[#6F5899]" />
          <span>{t('common.offlineBanner')}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 md:pb-10 sm:px-6">
        {isSafePlaceOpen ? (
          <PrivateDashboardView
            session={vaultSession}
            onRequestUnlockGate={() => setGateOpen(true)}
            reports={decryptedReports}
            setReports={setDecryptedReports}
            contacts={decryptedContacts}
            setContacts={setDecryptedContacts}
            secondsLeft={secondsLeft}
            safetyAccepted={safetyAccepted}
            onAcceptSafety={() => setSafetyAccepted(true)}
            onLockNow={wipePrivateMemory}
          />
        ) : (
          <>
            {publicPage === 'calendar' && (
              <EthiopianCalendarView
                onOpenSafePlace={() => setIsSafePlaceOpen(true)}
                onOpenNotes={() => setPublicPage('notes')}
              />
            )}
            {publicPage === 'notes' && (
              <CommunityNotesView
                form={communityForm}
                setForm={setCommunityForm}
                onBack={() => setPublicPage('calendar')}
              />
            )}
            {publicPage === 'guide' && (
              <PwaGuideView
                shakeEnabled={shakeEnabled}
                onToggleShake={handleToggleShake}
                onBack={() => setPublicPage('calendar')}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (Hidden inside Safe Place & Desktop) */}
      {!isSafePlaceOpen && (
        <nav
          aria-label="Mobile navigation"
          className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-3 border-t border-[#2B2629]/10 bg-white/95 backdrop-blur-md pb-safe md:hidden"
        >
          {navItems.map((item) => {
            const active = publicPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPublicPage(item.id)}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition ${
                  active ? 'text-[#C85A77] font-semibold' : 'text-[#6A6066]'
                }`}
              >
                {item.icon}
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Encryption Gate Modal (Triggered inside Safe Place when accessing protected support data) */}
      <PrivateGateModal
        isOpen={gateOpen}
        onClose={() => setGateOpen(false)}
        onUnlocked={handleVaultUnlocked}
      />
    </div>
  );
};

export default function App() {
  return (
    <I18nProvider>
      <AppShell />
    </I18nProvider>
  );
}
