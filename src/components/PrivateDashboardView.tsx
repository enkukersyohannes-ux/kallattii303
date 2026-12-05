import React, {useState} from 'react';
import {
  FileLock2,
  Hash,
  KeyRound,
  Landmark,
  Lock,
  MapPin,
  Scale,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import {FinancialSupportTab} from './FinancialSupportTab';
import {LegalRightsTab} from './LegalRightsTab';
import type {UnlockedVaultSession} from './PrivateGateModal';
import {PrivateReportsTab, type DecryptedSurvivorReport} from './PrivateReportsTab';
import {SafeMapTab} from './SafeMapTab';
import {TrustedContactsTab, type TrustedContactItem} from './TrustedContactsTab';
import {UssdAccessTab} from './UssdAccessTab';
import {VoiceGuideBar} from './VoiceGuideBar';

type PrivateTabId = 'reports' | 'map' | 'contacts' | 'legal' | 'money' | 'ussd';

interface PrivateDashboardViewProps {
  session: UnlockedVaultSession | null;
  onRequestUnlockGate: () => void;
  reports: DecryptedSurvivorReport[];
  setReports: React.Dispatch<React.SetStateAction<DecryptedSurvivorReport[]>>;
  contacts: TrustedContactItem[];
  setContacts: React.Dispatch<React.SetStateAction<TrustedContactItem[]>>;
  secondsLeft: number;
  safetyAccepted: boolean;
  onAcceptSafety: () => void;
  onLockNow: () => void;
}

export const PrivateDashboardView: React.FC<PrivateDashboardViewProps> = ({
  session,
  onRequestUnlockGate,
  reports,
  setReports,
  contacts,
  setContacts,
  secondsLeft,
  safetyAccepted,
  onAcceptSafety,
  onLockNow,
}) => {
  const {t} = useI18n();
  const [activeTab, setActiveTab] = useState<PrivateTabId>('reports');
  const [lastCoords, setLastCoords] = useState<{lat: number; lng: number} | null>(null);
  const [tabLogoError, setTabLogoError] = useState(false);

  const tabs: Array<{id: PrivateTabId; labelKey: TranslationKey; icon: React.ReactNode}> = [
    {id: 'reports', labelKey: 'private.tabReports', icon: <FileLock2 className="h-4 w-4" />},
    {id: 'map', labelKey: 'private.tabMap', icon: <MapPin className="h-4 w-4" />},
    {id: 'contacts', labelKey: 'private.tabContacts', icon: <Users className="h-4 w-4" />},
    {id: 'legal', labelKey: 'private.tabLegal', icon: <Scale className="h-4 w-4" />},
    {
      id: 'money',
      labelKey: 'private.tabMoney',
      icon: !tabLogoError ? (
        <img
          src="https://asset.brandfetch.io/idhjVj0E9N/idQo7pEjOo.jpeg?updated=1716462546199"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setTabLogoError(true)}
          className="h-5 w-5 rounded object-cover bg-white"
        />
      ) : (
        <Landmark className="h-4 w-4" />
      ),
    },
    {id: 'ussd', labelKey: 'private.tabUssd', icon: <Hash className="h-4 w-4" />},
  ];

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  // Mandatory first-time safety notice inside the Safe Place
  if (!safetyAccepted) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#6F5899]/25 bg-white p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F9E8EC] text-[#C85A77]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#2B2629]">
            {t('private.safetyTitle')}
          </h1>
        </div>

        <ul className="space-y-3 text-sm leading-relaxed text-[#2B2629]">
          <li className="rounded-2xl bg-[#FCF8F5] p-3.5">{t('private.safetyBody1')}</li>
          <li className="rounded-2xl bg-[#FCF8F5] p-3.5">{t('private.safetyBody2')}</li>
          <li className="rounded-2xl bg-[#FCF8F5] p-3.5">{t('private.safetyBody3')}</li>
        </ul>

        <button
          type="button"
          onClick={onAcceptSafety}
          className="w-full min-h-[48px] rounded-2xl bg-[#3D6B52] px-6 py-3 text-sm font-semibold text-white hover:bg-[#315843]"
        >
          {t('private.safetyAccept')}
        </button>
      </div>
    );
  }

  const renderEncryptionGateCard = () => (
    <section className="mx-auto max-w-xl rounded-3xl border border-[#6F5899]/25 bg-white p-6 sm:p-8 text-center shadow-sm space-y-4">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAE3F5] text-[#6F5899]">
        <KeyRound className="h-7 w-7" />
      </div>
      <h2 className="text-xl font-semibold text-[#2B2629]">
        {t('private.encryptToAccessTitle')}
      </h2>
      <p className="text-sm leading-relaxed text-[#6A6066]">
        {t('private.encryptToAccessBody')}
      </p>
      <button
        type="button"
        onClick={onRequestUnlockGate}
        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#6F5899] px-6 py-3 text-sm font-semibold text-white hover:bg-[#5E4886]"
      >
        <Lock className="h-4 w-4" />
        <span>{t('private.encryptToAccessBtn')}</span>
      </button>
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Safe Place Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#6F5899]/20 bg-[#F0EBF8] px-4 py-3">
        <p className="text-xs sm:text-sm font-medium text-[#2B2629] tabular-nums">
          {t('private.autoLockTimer')}: {mins}:{secs}
        </p>
        <button
          type="button"
          onClick={onLockNow}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#2B2629] shadow-sm hover:bg-[#FCF8F5] whitespace-nowrap"
        >
          <Lock className="h-4 w-4 text-[#6F5899]" />
          <span>{t('private.lockNow')}</span>
        </button>
      </div>

      <VoiceGuideBar textToRead={t('private.voiceSummary')} />

      {/* Accessible 6-Tab Bar (Icons + Short Labels) */}
      <nav
        aria-label="Private sections"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-xs sm:text-sm font-medium transition ${
                active
                  ? 'border-[#6F5899] bg-[#6F5899] text-white shadow-sm'
                  : 'border-[#2B2629]/10 bg-white text-[#2B2629] hover:bg-[#FCF8F5]'
              }`}
            >
              {tab.icon}
              <span className="truncate">{t(tab.labelKey)}</span>
            </button>
          );
        })}
      </nav>

      {/* Active Tab Content — Prompt encryption code when accessing protected support data */}
      {activeTab === 'reports' &&
        (session ? (
          <PrivateReportsTab
            session={session}
            reports={reports}
            setReports={setReports}
            onVaultWiped={onLockNow}
          />
        ) : (
          renderEncryptionGateCard()
        ))}

      {activeTab === 'map' && <SafeMapTab onLocationUpdated={setLastCoords} />}

      {activeTab === 'contacts' &&
        (session ? (
          <TrustedContactsTab
            session={session}
            contacts={contacts}
            setContacts={setContacts}
            lastCoords={lastCoords}
          />
        ) : (
          renderEncryptionGateCard()
        ))}

      {activeTab === 'legal' && <LegalRightsTab />}

      {activeTab === 'money' &&
        (session ? (
          <FinancialSupportTab session={session} />
        ) : (
          renderEncryptionGateCard()
        ))}

      {activeTab === 'ussd' && (
        <UssdAccessTab session={session} onRequestUnlockGate={onRequestUnlockGate} />
      )}
    </div>
  );
};
