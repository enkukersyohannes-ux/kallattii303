import React, {useMemo, useRef, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  NotebookPen,
  Sparkles,
} from 'lucide-react';
import {useI18n} from '../i18n/I18nContext';
import type {TranslationKey} from '../i18n/types';
import {
  ethiopianToGregorian,
  formatGregorianShort,
  getEthiopianMonthDays,
  getEthiopianWeekday,
  getEventsForEthiopianDate,
  gregorianToEthiopian,
  type EthiopianDate,
} from '../lib/ethiopianCalendar';

interface EthiopianCalendarViewProps {
  onOpenSafePlace: () => void;
  onOpenNotes: () => void;
}

export const EthiopianCalendarView: React.FC<EthiopianCalendarViewProps> = ({
  onOpenSafePlace,
  onOpenNotes,
}) => {
  const {language, isRtl, t} = useI18n();
  const todayEt = useMemo(() => gregorianToEthiopian(new Date()), []);

  const [viewYear, setViewYear] = useState<number>(todayEt.year);
  const [viewMonth, setViewMonth] = useState<number>(todayEt.month);
  const [selectedEt, setSelectedEt] = useState<EthiopianDate>(todayEt);

  // Track 3 consecutive taps on the same Ethiopian date within 1500ms for hidden entrance
  const tapTrackerRef = useRef<{key: string; count: number; lastTime: number} | null>(null);

  const daysInMonth = useMemo(
    () => getEthiopianMonthDays(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const firstWeekday = useMemo(
    () => getEthiopianWeekday({year: viewYear, month: viewMonth, day: 1}),
    [viewYear, viewMonth]
  );

  const cells = useMemo(() => {
    const items: Array<{day: number; greg: Date; hasHoliday: boolean; hasFast: boolean} | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      items.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const et: EthiopianDate = {year: viewYear, month: viewMonth, day: d};
      const greg = ethiopianToGregorian(et);
      const evs = getEventsForEthiopianDate(et);
      items.push({
        day: d,
        greg,
        hasHoliday: evs.some((e) => e.kind === 'holiday'),
        hasFast: evs.some((e) => e.kind === 'fasting'),
      });
    }
    return items;
  }, [daysInMonth, firstWeekday, viewMonth, viewYear]);

  const selectedEvents = useMemo(
    () => getEventsForEthiopianDate(selectedEt),
    [selectedEt]
  );
  const selectedGreg = useMemo(
    () => ethiopianToGregorian(selectedEt),
    [selectedEt]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(13);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 13) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(todayEt.year);
    setViewMonth(todayEt.month);
    setSelectedEt(todayEt);
  };

  const handleDateTap = (day: number) => {
    const tapped: EthiopianDate = {year: viewYear, month: viewMonth, day};
    const key = `${tapped.year}-${tapped.month}-${tapped.day}`;
    const now = Date.now();

    const prev = tapTrackerRef.current;
    if (prev && prev.key === key && now - prev.lastTime < 1500) {
      const nextCount = prev.count + 1;
      if (nextCount >= 3) {
        tapTrackerRef.current = null;
        onOpenSafePlace();
        return;
      }
      tapTrackerRef.current = {key, count: nextCount, lastTime: now};
    } else {
      tapTrackerRef.current = {key, count: 1, lastTime: now};
    }

    setSelectedEt(tapped);
  };

  const monthLabel = t(`cal.months.${viewMonth}` as TranslationKey);
  const selectedMonthLabel = t(`cal.months.${selectedEt.month}` as TranslationKey);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
      {/* Main Calendar Grid */}
      <section className="lg:col-span-7 flex flex-col justify-between rounded-3xl border border-[#2B2629]/10 bg-white p-5 sm:p-7 shadow-sm">
        <div>
          {/* Month Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2B2629]/8 pb-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-[#2B2629] tabular-nums">
                {monthLabel} {viewYear}
              </h1>
              <p className="mt-0.5 text-sm text-[#6A6066]">
                {t('app.subtitle')}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleJumpToday}
                className="min-h-[44px] rounded-xl bg-[#E8F0E9] px-4 py-2 text-sm font-medium text-[#2B4D3B] transition hover:bg-[#DAE7DC] whitespace-nowrap shrink-0"
              >
                {t('cal.today')}
              </button>
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label={t('cal.prevMonth')}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#2B2629]/10 bg-[#FCF8F5] text-[#2B2629] transition hover:bg-[#F9E8EC]"
              >
                {isRtl ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label={t('cal.nextMonth')}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#2B2629]/10 bg-[#FCF8F5] text-[#2B2629] transition hover:bg-[#F9E8EC]"
              >
                {isRtl ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Weekday Labels */}
          <div className="mt-4 grid grid-cols-7 gap-1.5 text-center">
            {[0, 1, 2, 3, 4, 5, 6].map((wd) => (
              <div
                key={wd}
                className="py-1.5 text-xs font-semibold text-[#6A6066] truncate"
              >
                {t(`cal.weekdays.${wd}` as TranslationKey)}
              </div>
            ))}
          </div>

          {/* Calendar Day Cells */}
          <div className="mt-2 grid grid-cols-7 gap-1.5 sm:gap-2">
            {cells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="min-h-[52px] sm:min-h-[60px]" />;
              }

              const isToday =
                todayEt.year === viewYear &&
                todayEt.month === viewMonth &&
                todayEt.day === cell.day;
              const isSelected =
                selectedEt.year === viewYear &&
                selectedEt.month === viewMonth &&
                selectedEt.day === cell.day;

              return (
                <button
                  key={cell.day}
                  type="button"
                  onClick={() => handleDateTap(cell.day)}
                  className={`relative flex min-h-[52px] sm:min-h-[60px] flex-col items-center justify-center rounded-2xl border transition-all duration-150 ${
                    isSelected
                      ? 'border-[#3D6B52] bg-[#3D6B52] text-white shadow-sm'
                      : isToday
                        ? 'border-[#C85A77] bg-[#F9E8EC] text-[#2B2629]'
                        : 'border-transparent bg-[#FCF8F5] text-[#2B2629] hover:border-[#C85A77]/40 hover:bg-[#F9E8EC]/55'
                  }`}
                >
                  <span className="text-base sm:text-lg font-semibold tabular-nums leading-none">
                    {cell.day}
                  </span>
                  <span
                    className={`mt-1 text-[10px] tabular-nums leading-none ${
                      isSelected ? 'text-white/80' : 'text-[#6A6066]'
                    }`}
                  >
                    {cell.greg.getDate()}/{cell.greg.getMonth() + 1}
                  </span>

                  {(cell.hasHoliday || cell.hasFast) && (
                    <span className="mt-1 flex items-center gap-1" aria-hidden="true">
                      {cell.hasHoliday && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? 'bg-[#F9E8EC]' : 'bg-[#C85A77]'
                          }`}
                        />
                      )}
                      {cell.hasFast && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? 'bg-[#EAE3F5]' : 'bg-[#6F5899]'
                          }`}
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend & Subtle Keyboard Access */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#2B2629]/8 pt-4 text-xs text-[#6A6066]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#C85A77]" aria-hidden="true" />
              <span>{t('cal.holidayBadge')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#6F5899]" aria-hidden="true" />
              <span>{t('cal.fastingBadge')}</span>
            </span>
            <span>{t('cal.tapTwiceHint')}</span>
          </div>

          <button
            type="button"
            onClick={onOpenSafePlace}
            className="min-h-[36px] rounded-lg px-2 py-1 text-xs text-[#6A6066] underline decoration-[#6A6066]/40 underline-offset-4 hover:text-[#2B2629] whitespace-nowrap shrink-0"
          >
            {t('cal.keyboardAccessBtn')}
          </button>
        </div>
      </section>

      {/* Right Column: Selected Day + Botanical Motif + Notes Door */}
      <aside className="lg:col-span-5 flex flex-col gap-5">
        <div className="overflow-hidden rounded-3xl border border-[#2B2629]/10 bg-white shadow-sm">
          {/* Calm Vector Header (No AI Images) */}
          <div className="relative flex h-36 items-center justify-between overflow-hidden bg-gradient-to-br from-[#F9E8EC] via-[#FCF8F5] to-[#E8F0E9] px-6">
            <div>
              <p className="text-xs font-medium text-[#6A6066]">{t('cal.ethiopianDate')}</p>
              <h2 className="mt-1 text-2xl font-semibold text-[#2B2629] tabular-nums">
                {selectedMonthLabel} {selectedEt.day}, {selectedEt.year}
              </h2>
              <p className="mt-1 text-xs font-medium text-[#3D6B52] tabular-nums">
                {t('cal.gregorianDate')}: {formatGregorianShort(selectedGreg, language)}
              </p>
            </div>
            <svg
              aria-hidden="true"
              viewBox="0 0 120 120"
              className="h-28 w-28 shrink-0 text-[#3D6B52]/25"
            >
              <circle cx="60" cy="60" r="46" fill="#FFFFFF" fillOpacity="0.65" />
              <path
                d="M60 24C48 38 44 54 60 76C76 54 72 38 60 24Z"
                fill="#C85A77"
                fillOpacity="0.28"
              />
              <path
                d="M36 52C44 68 54 76 60 88C66 76 76 68 84 52C70 58 64 62 60 68C56 62 50 58 36 52Z"
                fill="#3D6B52"
                fillOpacity="0.35"
              />
              <circle cx="60" cy="46" r="6" fill="#6F5899" fillOpacity="0.35" />
            </svg>
          </div>

          <div className="p-5 sm:p-6">
            {/* Holidays & Fasting Days for Selected Date */}
            <div>
              <h3 className="text-sm font-semibold text-[#2B2629]">
                {t('cal.eventsTitle')}
              </h3>
              {selectedEvents.length === 0 ? (
                <p className="mt-1.5 text-sm text-[#6A6066]">{t('cal.noEventsToday')}</p>
              ) : (
                <ul className="mt-2.5 space-y-2">
                  {selectedEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className={`rounded-2xl p-3 text-sm ${
                        ev.kind === 'holiday'
                          ? 'bg-[#F9E8EC] text-[#2B2629]'
                          : 'bg-[#F0EBF8] text-[#2B2629]'
                      }`}
                    >
                      <p className="font-semibold">{t(ev.titleKey as TranslationKey)}</p>
                      <p className="mt-0.5 text-xs text-[#6A6066]">
                        {t(ev.descKey as TranslationKey)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Daily Calm Note */}
            <div className="mt-4 rounded-2xl bg-[#E8F0E9]/70 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#2B4D3B]">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{t('cal.dailyCalmTitle')}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-[#2B2629]">
                {t('cal.dailyCalmBody')}
              </p>
            </div>
          </div>
        </div>

        {/* Public Door Action: Notes (No outside SOS button) */}
        <button
          type="button"
          onClick={onOpenNotes}
          className="flex min-h-[72px] w-full items-center gap-4 rounded-3xl border border-[#6F5899]/25 bg-gradient-to-br from-[#EAE3F5]/70 to-white p-4 sm:p-5 text-start shadow-sm transition hover:border-[#6F5899] hover:shadow"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#6F5899] text-white">
            <NotebookPen className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-[#2B2629] truncate">{t('nav.notes')}</p>
            <p className="mt-0.5 text-xs text-[#6A6066] truncate">
              <HeartHandshake className="inline h-3.5 w-3.5 me-1" />
              {t('notes.subtitle')}
            </p>
          </div>
        </button>
      </aside>
    </div>
  );
};
