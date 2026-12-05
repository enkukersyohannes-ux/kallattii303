import React, {useEffect, useState} from 'react';
import {Pause, Play, RotateCcw, Square, Volume2, VolumeX} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import {SUPPORTED_LANGUAGES} from '../i18n/types';

interface VoiceGuideBarProps {
  textToRead: string;
}

type SpeechState = 'idle' | 'playing' | 'paused';

export const VoiceGuideBar: React.FC<VoiceGuideBarProps> = ({textToRead}) => {
  const {language, t} = useI18n();
  const [speechState, setSpeechState] = useState<SpeechState>('idle');
  const [voiceAvailable, setVoiceAvailable] = useState<boolean>(true);

  const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === language);
  const targetPrefix = language;

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoiceAvailable(false);
      return;
    }

    const checkVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length === 0) {
        // Voices may still be loading; check conservatively
        setVoiceAvailable(language === 'en');
        return;
      }
      const hasMatch = voices.some((v) =>
        v.lang.toLowerCase().startsWith(targetPrefix.toLowerCase())
      );
      setVoiceAvailable(hasMatch);
    };

    checkVoices();
    window.speechSynthesis.onvoiceschanged = checkVoices;

    return () => {
      window.speechSynthesis.cancel();
      setSpeechState('idle');
    };
  }, [language, targetPrefix]);

  // Stop speaking if text or language changes
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setSpeechState('idle');
    }
  }, [textToRead, language]);

  const handlePlay = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.lang = langMeta?.speechLocale || language;
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith(targetPrefix.toLowerCase())
    );
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    utterance.rate = 0.92;
    utterance.onend = () => setSpeechState('idle');
    utterance.onerror = () => setSpeechState('idle');
    setSpeechState('playing');
    window.speechSynthesis.speak(utterance);
  };

  const handlePause = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.pause();
    setSpeechState('paused');
  };

  const handleResume = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.resume();
    setSpeechState('playing');
  };

  const handleStop = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    setSpeechState('idle');
  };

  return (
    <div className="rounded-2xl border border-[#2B2629]/10 bg-white/90 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAE3F5] text-[#6F5899]">
            {voiceAvailable ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </div>
          <div>
            <p className="text-sm font-semibold text-[#2B2629]">{t('voice.title')}</p>
            {speechState !== 'idle' && (
              <p className="text-xs text-[#6F5899]">{t('voice.readingNow')}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {speechState === 'idle' && (
            <button
              type="button"
              onClick={handlePlay}
              disabled={!voiceAvailable}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6F5899] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#5E4886] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Play className="h-4 w-4" />
              <span>{t('voice.play')}</span>
            </button>
          )}

          {speechState === 'playing' && (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#EAE3F5] px-4 py-2 text-sm font-medium text-[#2B2629] transition hover:bg-[#DFD4F0] whitespace-nowrap shrink-0"
            >
              <Pause className="h-4 w-4" />
              <span>{t('voice.pause')}</span>
            </button>
          )}

          {speechState === 'paused' && (
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6F5899] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#5E4886] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t('voice.resume')}</span>
            </button>
          )}

          {speechState !== 'idle' && (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#2B2629]/15 bg-white px-4 py-2 text-sm font-medium text-[#2B2629] transition hover:bg-[#FCF8F5] whitespace-nowrap shrink-0"
            >
              <Square className="h-4 w-4" />
              <span>{t('voice.stop')}</span>
            </button>
          )}
        </div>
      </div>

      {!voiceAvailable && (
        <div className="mt-3 rounded-xl bg-[#FCF8F5] p-3 text-xs leading-relaxed text-[#6A6066]">
          <p className="font-semibold text-[#2B2629]">{t('voice.unavailableTitle')}</p>
          <p className="mt-0.5">{t('voice.unavailableBody')}</p>
        </div>
      )}
    </div>
  );
};
