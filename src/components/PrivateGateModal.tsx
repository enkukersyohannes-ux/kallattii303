import React, {useState} from 'react';
import {Check, Copy, KeyRound, Lock, Shield, X} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import {
  deriveVaultId,
  deriveVaultKeys,
  formatRecoveryCode,
  generateRandomSalt,
  generateRecoveryCode,
} from '../lib/crypto';

export interface EncryptedVaultReport {
  id: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

export interface EncryptedVaultContacts {
  iv: string;
  ciphertext: string;
  updatedAt: string;
}

export interface UnlockedVaultSession {
  vaultId: string;
  authVerifier: string;
  aesKey: CryptoKey;
  initialEncryptedReports: EncryptedVaultReport[];
  initialEncryptedContacts: EncryptedVaultContacts | null;
}

interface PrivateGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUnlocked: (session: UnlockedVaultSession) => void;
}

const SALT_CACHE_KEY = 'cal_v_salts_v1';

function cachePublicSalt(vaultId: string, salt: string) {
  try {
    const raw = localStorage.getItem(SALT_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[vaultId] = salt;
    localStorage.setItem(SALT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function getCachedPublicSalt(vaultId: string): string | null {
  try {
    const raw = localStorage.getItem(SALT_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[vaultId] || null;
  } catch {
    return null;
  }
}

export const PrivateGateModal: React.FC<PrivateGateModalProps> = ({
  isOpen,
  onClose,
  onUnlocked,
}) => {
  const {t} = useI18n();
  const [tab, setTab] = useState<'unlock' | 'create'>('unlock');
  const [codeInput, setCodeInput] = useState('');
  const [generatedCode, setGeneratedCode] = useState<string>('');
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);

  if (!isOpen) return null;

  const handleGenerate = () => {
    setErrorKey(null);
    setSavedConfirmed(false);
    setCopied(false);
    setGeneratedCode(generateRecoveryCode());
  };

  const handleCopyGenerated = async () => {
    if (!generatedCode) return;
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateAndEnter = async () => {
    if (!generatedCode || !savedConfirmed) return;
    setLoading(true);
    setErrorKey(null);
    try {
      const vaultId = await deriveVaultId(generatedCode);
      const clientSalt = generateRandomSalt();
      const {authVerifier, aesKey} = await deriveVaultKeys(generatedCode, clientSalt);

      if (navigator.onLine) {
        const res = await fetch('/api/survivor-vault/register', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({vaultId, clientSalt, authVerifier}),
        });
        if (!res.ok) {
          setErrorKey('gate.errorGeneric');
          return;
        }
      }

      cachePublicSalt(vaultId, clientSalt);
      setGeneratedCode('');
      setSavedConfirmed(false);
      onUnlocked({
        vaultId,
        authVerifier,
        aesKey,
        initialEncryptedReports: [],
        initialEncryptedContacts: null,
      });
    } catch {
      setErrorKey('gate.errorGeneric');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatRecoveryCode(codeInput);
    if (formatted.length < 12) {
      setErrorKey('gate.invalidCode');
      return;
    }

    setLoading(true);
    setErrorKey(null);
    try {
      const vaultId = await deriveVaultId(formatted);
      let clientSalt: string | null = null;

      if (navigator.onLine) {
        const saltRes = await fetch('/api/survivor-vault/challenge-salt', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({vaultId}),
        });
        if (saltRes.ok) {
          const saltData = (await saltRes.json()) as {exists: boolean; clientSalt: string | null};
          if (!saltData.exists || !saltData.clientSalt) {
            setErrorKey('gate.invalidCode');
            return;
          }
          clientSalt = saltData.clientSalt;
          cachePublicSalt(vaultId, clientSalt);
        }
      } else {
        clientSalt = getCachedPublicSalt(vaultId);
      }

      if (!clientSalt) {
        setErrorKey('gate.invalidCode');
        return;
      }

      const {authVerifier, aesKey} = await deriveVaultKeys(formatted, clientSalt);

      if (navigator.onLine) {
        const unlockRes = await fetch('/api/survivor-vault/unlock', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({vaultId, authVerifier}),
        });
        if (!unlockRes.ok) {
          setErrorKey('gate.invalidCode');
          return;
        }
        const data = (await unlockRes.json()) as {
          reports: EncryptedVaultReport[];
          encryptedContacts: EncryptedVaultContacts | null;
        };
        setCodeInput('');
        onUnlocked({
          vaultId,
          authVerifier,
          aesKey,
          initialEncryptedReports: data.reports || [],
          initialEncryptedContacts: data.encryptedContacts || null,
        });
      } else {
        setCodeInput('');
        onUnlocked({
          vaultId,
          authVerifier,
          aesKey,
          initialEncryptedReports: [],
          initialEncryptedContacts: null,
        });
      }
    } catch {
      setErrorKey('gate.errorGeneric');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="private-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2629]/50 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#2B2629]/10 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAE3F5] text-[#6F5899]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 id="private-gate-title" className="text-xl font-semibold text-[#2B2629]">
                {t('gate.title')}
              </h2>
              <p className="text-xs text-[#6A6066]">{t('gate.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#6A6066] hover:bg-[#FCF8F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#FCF8F5] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('unlock');
              setErrorKey(null);
            }}
            className={`min-h-[44px] rounded-xl text-sm font-medium transition ${
              tab === 'unlock' ? 'bg-white text-[#2B2629] shadow-sm' : 'text-[#6A6066]'
            }`}
          >
            {t('gate.tabUnlock')}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setErrorKey(null);
            }}
            className={`min-h-[44px] rounded-xl text-sm font-medium transition ${
              tab === 'create' ? 'bg-white text-[#2B2629] shadow-sm' : 'text-[#6A6066]'
            }`}
          >
            {t('gate.tabCreate')}
          </button>
        </div>

        {tab === 'unlock' ? (
          <form onSubmit={handleUnlockSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#2B2629]">
                {t('gate.codeLabel')}
              </label>
              <div className="relative mt-2">
                <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A6066]" />
                <input
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder={t('gate.codePlaceholder')}
                  className="min-h-[48px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] ps-10 pe-4 py-2.5 text-sm font-mono uppercase tracking-wider text-[#2B2629]"
                />
              </div>
            </div>

            {errorKey && (
              <p className="rounded-xl bg-[#F9E8EC] p-3 text-xs font-medium text-[#8C2B45]">
                {t(errorKey)}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-2xl bg-[#6F5899] px-5 py-3 text-sm font-semibold text-white hover:bg-[#5E4886] disabled:opacity-60"
            >
              {loading ? t('common.loading') : t('gate.unlockBtn')}
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            <h3 className="text-base font-semibold text-[#2B2629]">{t('gate.createTitle')}</h3>
            <p className="text-sm leading-relaxed text-[#6A6066]">{t('gate.createExplain')}</p>

            {!generatedCode ? (
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#3D6B52] px-5 py-3 text-sm font-semibold text-white hover:bg-[#315843]"
              >
                <Lock className="h-4 w-4" />
                <span>{t('gate.generateBtn')}</span>
              </button>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#6F5899]/25 bg-[#F0EBF8] p-4">
                  <p className="text-xs font-medium text-[#6A6066]">{t('gate.yourNewCode')}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <code className="text-base sm:text-lg font-bold tracking-wider text-[#2B2629] tabular-nums">
                      {generatedCode}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyGenerated}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#2B2629] shadow-sm"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[#3D6B52]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? t('common.copied') : t('common.copy')}</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs font-medium text-[#8C2B45]">{t('gate.writeItDown')}</p>

                <label className="flex items-start gap-3 rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-3 text-sm text-[#2B2629] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savedConfirmed}
                    onChange={(e) => setSavedConfirmed(e.target.checked)}
                    className="mt-1 h-5 w-5 accent-[#3D6B52]"
                  />
                  <span>{t('gate.confirmSavedCheckbox')}</span>
                </label>

                {errorKey && (
                  <p className="rounded-xl bg-[#F9E8EC] p-3 text-xs font-medium text-[#8C2B45]">
                    {t(errorKey)}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!savedConfirmed || loading}
                  onClick={handleCreateAndEnter}
                  className="w-full min-h-[48px] rounded-2xl bg-[#6F5899] px-5 py-3 text-sm font-semibold text-white hover:bg-[#5E4886] disabled:opacity-45"
                >
                  {loading ? t('common.loading') : t('gate.enterPrivateBtn')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
