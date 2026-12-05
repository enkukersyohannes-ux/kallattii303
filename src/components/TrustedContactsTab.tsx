import React, {useState} from 'react';
import {Check, Copy, MapPin, PhoneCall, Plus, Trash2, Users} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import {encryptWithKey} from '../lib/crypto';
import type {UnlockedVaultSession} from './PrivateGateModal';

export interface TrustedContactItem {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

interface TrustedContactsTabProps {
  session: UnlockedVaultSession;
  contacts: TrustedContactItem[];
  setContacts: React.Dispatch<React.SetStateAction<TrustedContactItem[]>>;
  lastCoords: {lat: number; lng: number} | null;
}

export const TrustedContactsTab: React.FC<TrustedContactsTabProps> = ({
  session,
  contacts,
  setContacts,
  lastCoords,
}) => {
  const {t} = useI18n();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');
  const [copied, setCopied] = useState(false);

  const persistEncryptedContacts = async (next: TrustedContactItem[]) => {
    if (!navigator.onLine) return;
    try {
      const enc = await encryptWithKey(session.aesKey, next);
      await fetch('/api/survivor-vault/contacts', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          vaultId: session.vaultId,
          authVerifier: session.authVerifier,
          encryptedContacts: enc,
        }),
      });
    } catch {
      // keep in memory if offline
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().slice(0, 60);
    const cleanPhone = phone.trim().replace(/[^0-9+*# -]/g, '').slice(0, 24);
    const cleanRelation = relation.trim().slice(0, 40);
    if (!cleanName || !cleanPhone) return;
    const next = [
      ...contacts,
      {id: crypto.randomUUID(), name: cleanName, phone: cleanPhone, relation: cleanRelation},
    ];
    setContacts(next);
    setName('');
    setPhone('');
    setRelation('');
    await persistEncryptedContacts(next);
  };

  const handleDelete = async (id: string) => {
    const next = contacts.filter((c) => c.id !== id);
    setContacts(next);
    await persistEncryptedContacts(next);
  };

  const shareMessage = lastCoords
    ? `${t('contacts.defaultShareMessage')} https://www.openstreetmap.org/?mlat=${lastCoords.lat.toFixed(5)}&mlon=${lastCoords.lng.toFixed(5)}`
    : t('contacts.defaultShareMessage');

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Location Share Helper */}
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2.5">
          <MapPin className="h-5 w-5 text-[#C85A77]" />
          <h2 className="text-lg font-semibold text-[#2B2629]">
            {t('contacts.shareLocationTitle')}
          </h2>
        </div>
        <p className="text-sm text-[#6A6066]">{t('contacts.shareLocationBody')}</p>
        <div className="rounded-2xl bg-[#FCF8F5] p-3.5 text-sm text-[#2B2629] break-all">
          {shareMessage}
        </div>
        <button
          type="button"
          onClick={handleCopyMessage}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3D6B52] px-4 py-2 text-sm font-medium text-white hover:bg-[#315843]"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? t('common.copied') : t('contacts.copyMessageBtn')}</span>
        </button>
      </section>

      {/* Encrypted Trusted Contacts List */}
      <section className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-[#6F5899]" />
          <div>
            <h2 className="text-xl font-semibold text-[#2B2629]">{t('contacts.title')}</h2>
            <p className="text-sm text-[#6A6066]">{t('contacts.subtitle')}</p>
          </div>
        </div>

        {contacts.length === 0 ? (
          <p className="text-sm text-[#6A6066]">{t('contacts.emptyList')}</p>
        ) : (
          <div className="space-y-2.5">
            {contacts.map((person) => (
              <div
                key={person.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2B2629]/10 bg-[#FCF8F5] p-3.5"
              >
                <div>
                  <p className="text-sm font-semibold text-[#2B2629]">
                    {person.name}
                    {person.relation ? ` · ${person.relation}` : ''}
                  </p>
                  <p className="text-sm font-medium text-[#3D6B52] tabular-nums">
                    {person.phone}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`tel:${person.phone}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#3D6B52] px-3.5 py-2 text-sm font-medium text-white"
                  >
                    <PhoneCall className="h-4 w-4" />
                    <span>{t('sos.callNow')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(person.id)}
                    aria-label={t('common.delete')}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#2B2629]/10 bg-white text-[#6A6066] hover:text-[#C85A77]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('contacts.nameLabel')}
            className="min-h-[44px] rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629]"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t('contacts.phoneLabel')}
            className="min-h-[44px] rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629] tabular-nums"
          />
          <input
            type="text"
            value={relation}
            onChange={(e) => setRelation(e.target.value)}
            placeholder={t('contacts.relationLabel')}
            className="min-h-[44px] rounded-xl border border-[#2B2629]/15 bg-[#FCF8F5] px-3.5 py-2 text-sm text-[#2B2629]"
          />
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#6F5899] px-4 py-2 text-sm font-medium text-white hover:bg-[#5E4886]"
          >
            <Plus className="h-4 w-4" />
            <span>{t('contacts.addBtn')}</span>
          </button>
        </form>
      </section>
    </div>
  );
};
