import React from 'react';
import {Scale, ShieldCheck} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';

export const LegalRightsTab: React.FC = () => {
  const {t} = useI18n();

  const points: Array<{titleKey: TranslationKey; bodyKey: TranslationKey}> = [
    {titleKey: 'legal.point1Title', bodyKey: 'legal.point1Body'},
    {titleKey: 'legal.point2Title', bodyKey: 'legal.point2Body'},
    {titleKey: 'legal.point3Title', bodyKey: 'legal.point3Body'},
    {titleKey: 'legal.point4Title', bodyKey: 'legal.point4Body'},
  ];

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-3xl border border-[#2B2629]/10 bg-white shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3">
          <div className="sm:col-span-1 flex items-center justify-center bg-gradient-to-br from-[#F0EBF8] via-[#FCF8F5] to-[#F9E8EC] p-6">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white text-[#6F5899] shadow-sm">
              <Scale className="h-10 w-10" />
            </div>
          </div>
          <div className="sm:col-span-2 p-5 sm:p-6">
            <h2 className="text-2xl font-semibold text-[#2B2629]">{t('legal.title')}</h2>
            <p className="mt-1 text-sm text-[#6A6066]">{t('legal.subtitle')}</p>
            <div className="mt-4 rounded-2xl bg-[#E8F0E9]/80 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#2B4D3B]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{t('legal.helplineTitle')}</span>
              </div>
              <p className="mt-1 text-sm text-[#2B2629]">{t('legal.helplineBody')}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {points.map((pt) => (
          <article
            key={pt.titleKey}
            className="rounded-3xl border border-[#2B2629]/10 bg-white p-5 shadow-sm"
          >
            <h3 className="text-base font-semibold text-[#2B2629]">{t(pt.titleKey)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6A6066]">{t(pt.bodyKey)}</p>
          </article>
        ))}
      </div>
    </div>
  );
};
