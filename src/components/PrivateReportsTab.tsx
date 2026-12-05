import React, {useEffect, useRef, useState} from 'react';
import {
  CheckCircle2,
  Lock,
  Mic,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import {
  decryptWithKey,
  encryptWithKey,
  getOfflineSurvivorDrafts,
  removeOfflineSurvivorDraft,
  saveEncryptedSurvivorDraft,
} from '../lib/crypto';
import type {UnlockedVaultSession} from './PrivateGateModal';

export interface DecryptedSurvivorReport {
  id: string;
  whatHappened: string;
  dateText: string;
  safetyLevel: 'low' | 'medium' | 'high';
  audioBase64?: string;
  audioMime?: string;
  createdAt: string;
  isOfflinePending?: boolean;
}

interface PrivateReportsTabProps {
  session: UnlockedVaultSession;
  reports: DecryptedSurvivorReport[];
  setReports: React.Dispatch<React.SetStateAction<DecryptedSurvivorReport[]>>;
  onVaultWiped: () => void;
}

export const PrivateReportsTab: React.FC<PrivateReportsTabProps> = ({
  session,
  reports,
  setReports,
  onVaultWiped,
}) => {
  const {t} = useI18n();
  const isOnline = useOnlineStatus();

  const [whatHappened, setWhatHappened] = useState('');
  const [dateText, setDateText] = useState(() => new Date().toISOString().slice(0, 10));
  const [safetyLevel, setSafetyLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>('audio/webm');

  const [isRecording, setIsRecording] = useState(false);
  const [micError, setMicError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusKey, setStatusKey] = useState<TranslationKey | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const offlineDraftsCount = getOfflineSurvivorDrafts(session.vaultId).length;

  // Clean up microphone stream on unmount / auto-lock
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const handleStartRecording = async () => {
    setMicError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {type: recorder.mimeType || 'audio/webm'});
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          setAudioBase64(result);
          setAudioMime(blob.type || 'audio/webm');
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((tr) => tr.stop());
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMicError(true);
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whatHappened.trim() && !audioBase64) return;
    setSaving(true);
    setStatusKey(null);

    const reportId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const plainReport: DecryptedSurvivorReport = {
      id: reportId,
      whatHappened: whatHappened.trim(),
      dateText,
      safetyLevel,
      audioBase64: audioBase64 || undefined,
      audioMime: audioBase64 ? audioMime : undefined,
      createdAt,
    };

    try {
      const encrypted = await encryptWithKey(session.aesKey, plainReport);

      if (!navigator.onLine) {
        saveEncryptedSurvivorDraft({
          id: reportId,
          vaultId: session.vaultId,
          iv: encrypted.iv,
          ciphertext: encrypted.ciphertext,
          createdAt,
        });
        setReports((prev) => [{...plainReport, isOfflinePending: true}, ...prev]);
        setStatusKey('report.savedOffline');
      } else {
        const res = await fetch('/api/survivor-vault/reports', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            vaultId: session.vaultId,
            authVerifier: session.authVerifier,
            report: {
              id: reportId,
              iv: encrypted.iv,
              ciphertext: encrypted.ciphertext,
              createdAt,
            },
          }),
        });

        if (res.ok) {
          setReports((prev) => [plainReport, ...prev]);
          setStatusKey('report.savedHonest');
        } else {
          saveEncryptedSurvivorDraft({
            id: reportId,
            vaultId: session.vaultId,
            iv: encrypted.iv,
            ciphertext: encrypted.ciphertext,
            createdAt,
          });
          setReports((prev) => [{...plainReport, isOfflinePending: true}, ...prev]);
          setStatusKey('report.savedOffline');
        }
      }

      setWhatHappened('');
      setAudioBase64(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncOfflineVaultDrafts = async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    try {
      const drafts = getOfflineSurvivorDrafts(session.vaultId);
      for (const d of drafts) {
        // Verify we can decrypt before uploading
        await decryptWithKey(session.aesKey, d.iv, d.ciphertext);
        const res = await fetch('/api/survivor-vault/reports', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            vaultId: session.vaultId,
            authVerifier: session.authVerifier,
            report: {
              id: d.id,
              iv: d.iv,
              ciphertext: d.ciphertext,
              createdAt: d.createdAt,
            },
          }),
        });
        if (res.ok) {
          removeOfflineSurvivorDraft(d.id);
          setReports((prev) =>
            prev.map((r) => (r.id === d.id ? {...r, isOfflinePending: false} : r))
          );
        }
      }
      setStatusKey('common.onlineSynced');
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteReport = async (id: string) => {
    removeOfflineSurvivorDraft(id);
    if (navigator.onLine) {
      await fetch(`/api/survivor-vault/reports/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          vaultId: session.vaultId,
          authVerifier: session.authVerifier,
        }),
      });
    }
    setReports((prev) => prev.filter((r) => r.id !== id));
  };

  const handleWipeAll = async () => {
    const drafts = getOfflineSurvivorDrafts(session.vaultId);
    drafts.forEach((d) => removeOfflineSurvivorDraft(d.id));
    if (navigator.onLine) {
      await fetch('/api/survivor-vault', {
        method: 'DELETE',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          vaultId: session.vaultId,
          authVerifier: session.authVerifier,
        }),
      });
    }
    onVaultWiped();
  };

  return (
    <div className="space-y-6">
      {offlineDraftsCount > 0 && isOnline && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6F5899]/25 bg-[#F0EBF8] p-4">
          <p className="text-sm font-medium text-[#2B2629] tabular-nums">
            {t('notes.offlineDraftsPending')} {offlineDraftsCount}
          </p>
          <button
            type="button"
            onClick={handleSyncOfflineVaultDrafts}
            disabled={syncing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6F5899] px-4 py-2 text-sm font-medium text-white"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>{t('common.syncNow')}</span>
          </button>
        </div>
      )}

      {/* New Encrypted Report Form */}
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm"
      >
        <div>
          <h2 className="text-xl font-semibold text-[#2B2629]">{t('report.title')}</h2>
          <p className="mt-1 text-sm text-[#6A6066]">{t('report.subtitle')}</p>
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#2B2629]">
            {t('report.whatLabel')}
          </label>
          <textarea
            rows={4}
            value={whatHappened}
            onChange={(e) => setWhatHappened(e.target.value)}
            placeholder={t('report.whatPlaceholder')}
            className="mt-2 w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] p-3.5 text-sm text-[#2B2629]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#2B2629]">
              {t('report.whenLabel')}
            </label>
            <input
              type="date"
              value={dateText}
              onChange={(e) => setDateText(e.target.value)}
              className="mt-2 min-h-[44px] w-full rounded-2xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629] tabular-nums"
            />
          </div>

          <div>
            <p className="text-sm font-semibold text-[#2B2629]">{t('report.safetyLevelLabel')}</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[
                {id: 'low' as const, label: t('report.levelLow')},
                {id: 'medium' as const, label: t('report.levelMedium')},
                {id: 'high' as const, label: t('report.levelHigh')},
              ].map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setSafetyLevel(lvl.id)}
                  className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-medium transition ${
                    safetyLevel === lvl.id
                      ? lvl.id === 'high'
                        ? 'border-[#C85A77] bg-[#C85A77] text-white'
                        : 'border-[#3D6B52] bg-[#3D6B52] text-white'
                      : 'border-[#2B2629]/12 bg-[#FCF8F5] text-[#2B2629]'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Encrypted Voice Recording */}
        <div className="rounded-2xl bg-[#FCF8F5] p-4">
          <p className="text-sm font-semibold text-[#2B2629]">{t('report.voiceRecordTitle')}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#EAE3F5] px-4 py-2 text-sm font-medium text-[#2B2629] hover:bg-[#DFD4F0]"
              >
                <Mic className="h-4 w-4 text-[#6F5899]" />
                <span>{t('report.startRecording')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#C85A77] px-4 py-2 text-sm font-medium text-white"
              >
                <Square className="h-4 w-4" />
                <span>{t('report.stopRecording')}</span>
              </button>
            )}

            {audioBase64 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3D6B52]">
                <Volume2 className="h-4 w-4" />
                <span>{t('report.recordingSaved')}</span>
              </span>
            )}
          </div>
          {micError && (
            <p className="mt-2 text-xs text-[#8C2B45]">{t('report.micUnavailable')}</p>
          )}
        </div>

        {statusKey && (
          <div className="flex items-center gap-2 rounded-2xl bg-[#E8F0E9] p-3.5 text-sm font-medium text-[#2B4D3B]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{t(statusKey)}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving || (!whatHappened.trim() && !audioBase64)}
          className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#6F5899] px-6 py-3 text-sm font-semibold text-white hover:bg-[#5E4886] disabled:opacity-50"
        >
          <Lock className="h-4 w-4" />
          <span>{saving ? t('common.loading') : t('report.savePrivateBtn')}</span>
        </button>
      </form>

      {/* Saved Encrypted Notes List */}
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <h3 className="text-lg font-semibold text-[#2B2629]">{t('report.savedListTitle')}</h3>

        {reports.length === 0 ? (
          <p className="text-sm text-[#6A6066]">{t('report.noReportsYet')}</p>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <article
                key={rep.id}
                className="rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#6A6066] tabular-nums">
                    {rep.dateText} ·{' '}
                    {rep.safetyLevel === 'high'
                      ? t('report.levelHigh')
                      : rep.safetyLevel === 'medium'
                        ? t('report.levelMedium')
                        : t('report.levelLow')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteReport(rep.id)}
                    aria-label={t('common.delete')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6A6066] hover:bg-white hover:text-[#C85A77]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {rep.whatHappened && (
                  <p className="text-sm leading-relaxed text-[#2B2629] whitespace-pre-wrap">
                    {rep.whatHappened}
                  </p>
                )}

                {rep.audioBase64 && (
                  <div className="pt-1">
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[#6F5899]">
                      <Play className="h-3.5 w-3.5" />
                      <span>{t('report.playAudio')}</span>
                    </p>
                    <audio controls src={rep.audioBase64} className="w-full h-10" />
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {/* Two-step Permanent Wipe */}
        <div className="border-t border-[#2B2629]/10 pt-4">
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="min-h-[44px] rounded-xl border border-[#C85A77]/35 px-4 py-2 text-xs font-semibold text-[#8C2B45] hover:bg-[#F9E8EC]"
            >
              {t('report.wipeVaultBtn')}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleWipeAll}
                className="min-h-[44px] rounded-xl bg-[#C85A77] px-4 py-2 text-xs font-semibold text-white"
              >
                {t('report.wipeConfirmBtn')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="min-h-[44px] rounded-xl border border-[#2B2629]/15 px-4 py-2 text-xs font-medium text-[#2B2629]"
              >
                {t('common.cancel')}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
