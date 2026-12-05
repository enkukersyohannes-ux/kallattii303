import React from 'react';
import {ArrowLeft, BellOff, Download, Smartphone, Vibrate} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {useI18n} from '../i18n/I18nContext';

interface PwaGuideViewProps {
  shakeEnabled: boolean;
  onToggleShake: () => void;
  onBack: () => void;
}

export const PwaGuideView: React.FC<PwaGuideViewProps> = ({
  shakeEnabled,
  onToggleShake,
  onBack,
}) => {
  const {t} = useI18n();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#2B2629]/12 bg-white px-4 py-2 text-sm font-medium text-[#2B2629] hover:bg-[#FCF8F5] whitespace-nowrap"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{t('common.goBack')}</span>
      </button>

      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F0E9] text-[#3D6B52]">
            <Smartphone className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-[#2B2629]">{t('pwa.title')}</h1>
            <p className="mt-1 text-sm text-[#6A6066]">{t('pwa.subtitle')}</p>
          </div>
        </div>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={install}
            className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#3D6B52] px-6 py-3 text-sm font-semibold text-white hover:bg-[#315843]"
          >
            <Download className="h-4 w-4" />
            <span>{t('pwa.installButton')}</span>
          </button>
        )}

        <div className="rounded-2xl bg-[#FCF8F5] p-4 space-y-2 text-sm text-[#2B2629]">
          {isIOS ? (
            <>
              <p>{t('pwa.iosStep1')}</p>
              <p>{t('pwa.iosStep2')}</p>
            </>
          ) : (
            <p>{t('pwa.androidSteps')}</p>
          )}
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-[#F0EBF8] p-4 text-sm text-[#2B2629]">
          <BellOff className="h-5 w-5 shrink-0 text-[#6F5899]" />
          <p>{t('pwa.notificationsOffNote')}</p>
        </div>

        {/* Shake-to-Exit backup setting */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#2B2629]/10 bg-white p-4">
          <div className="flex items-start gap-3">
            <Vibrate className="h-5 w-5 shrink-0 text-[#C85A77] mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#2B2629]">{t('pwa.shakeSettingLabel')}</p>
              <p className="text-xs text-[#6A6066]">{t('pwa.shakeSettingDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={shakeEnabled}
            onClick={onToggleShake}
            className={`min-h-[44px] min-w-[68px] rounded-xl px-3 py-2 text-xs font-semibold transition ${
              shakeEnabled
                ? 'bg-[#3D6B52] text-white'
                : 'bg-[#FCF8F5] text-[#6A6066] border border-[#2B2629]/15'
            }`}
          >
            {shakeEnabled ? t('common.yes') : t('common.no')}
          </button>
        </div>
      </section>
    </div>
  );
};
