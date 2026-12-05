// Complete Ethiopian Calendar (Ge'ez / Bahire Hasab) conversion and holiday/fasting engine

export interface EthiopianDate {
  year: number;
  month: number; // 1..13 (13 = Pagume)
  day: number; // 1..30 (1..5 or 6 for Pagume)
}

export interface CalendarEvent {
  id: string;
  titleKey: string;
  descKey: string;
  kind: 'holiday' | 'fasting';
}

const ETHIOPIAN_EPOCH_JDN = 1724220.5; // Meskerem 1, Year 1 EC in Julian Day

export function isEthiopianLeapYear(etYear: number): boolean {
  return ((etYear % 4) + 4) % 4 === 3;
}

export function getEthiopianMonthDays(etYear: number, etMonth: number): number {
  if (etMonth >= 1 && etMonth <= 12) return 30;
  if (etMonth === 13) return isEthiopianLeapYear(etYear) ? 6 : 5;
  return 30;
}

function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

function jdnToGregorian(jdn: number): {year: number; month: number; day: number} {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return {year, month, day};
}

export function gregorianToEthiopian(date: Date): EthiopianDate {
  const jdn = gregorianToJdn(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const r = (jdn - Math.ceil(ETHIOPIAN_EPOCH_JDN)) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - Math.ceil(ETHIOPIAN_EPOCH_JDN)) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460) +
    1;
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return {year, month, day};
}

export function ethiopianToGregorian(et: EthiopianDate): Date {
  const jdn =
    Math.ceil(ETHIOPIAN_EPOCH_JDN) +
    365 * (et.year - 1) +
    Math.floor(et.year / 4) +
    30 * (et.month - 1) +
    et.day -
    1;
  const g = jdnToGregorian(jdn);
  return new Date(g.year, g.month - 1, g.day);
}

export function getEthiopianWeekday(et: EthiopianDate): number {
  return ethiopianToGregorian(et).getDay(); // 0 = Sun .. 6 = Sat
}

// Compute Orthodox Easter (Fasika) in Gregorian Date for the Gregorian year corresponding to EC month ~7-8
function getOrthodoxEasterGregorian(gregYear: number): Date {
  const a = gregYear % 4;
  const b = gregYear % 7;
  const c = gregYear % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31); // 3=Mar, 4=Apr (Julian)
  const day = ((d + e + 114) % 31) + 1;
  // Convert Julian calendar date to Gregorian (+13 days for 1900-2099)
  const julianAsUtc = new Date(Date.UTC(gregYear, month - 1, day));
  julianAsUtc.setUTCDate(julianAsUtc.getUTCDate() + 13);
  return new Date(
    julianAsUtc.getUTCFullYear(),
    julianAsUtc.getUTCMonth(),
    julianAsUtc.getUTCDate()
  );
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function sameEtDate(a: EthiopianDate, b: EthiopianDate): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function getEventsForEthiopianDate(et: EthiopianDate): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const {year, month, day} = et;

  // Fixed Ethiopian holidays
  if (month === 1 && day === 1) {
    events.push({id: 'enkutatash', titleKey: 'cal.holiday.enkutatash', descKey: 'cal.holiday.enkutatashDesc', kind: 'holiday'});
  }
  if (month === 1 && day === 17) {
    events.push({id: 'meskel', titleKey: 'cal.holiday.meskel', descKey: 'cal.holiday.meskelDesc', kind: 'holiday'});
  }
  // Genna falls on Tahsas 29 (or 28 when previous EC year was leap)
  const gennaDay = isEthiopianLeapYear(year - 1) ? 28 : 29;
  if (month === 4 && day === gennaDay) {
    events.push({id: 'genna', titleKey: 'cal.holiday.genna', descKey: 'cal.holiday.gennaDesc', kind: 'holiday'});
  }
  if (month === 5 && day === 11) {
    events.push({id: 'timket', titleKey: 'cal.holiday.timket', descKey: 'cal.holiday.timketDesc', kind: 'holiday'});
  }
  if (month === 6 && day === 23) {
    events.push({id: 'adwa', titleKey: 'cal.holiday.adwa', descKey: 'cal.holiday.adwaDesc', kind: 'holiday'});
  }
  if (month === 8 && day === 23) {
    events.push({id: 'labor', titleKey: 'cal.holiday.labor', descKey: 'cal.holiday.laborDesc', kind: 'holiday'});
  }
  if (month === 8 && day === 27) {
    events.push({id: 'patriots', titleKey: 'cal.holiday.patriots', descKey: 'cal.holiday.patriotsDesc', kind: 'holiday'});
  }
  if (month === 9 && day === 20) {
    events.push({id: 'ginbot20', titleKey: 'cal.holiday.ginbot20', descKey: 'cal.holiday.ginbot20Desc', kind: 'holiday'});
  }
  if (month === 13) {
    events.push({id: 'pagume', titleKey: 'cal.holiday.pagume', descKey: 'cal.holiday.pagumeDesc', kind: 'holiday'});
  }

  // Movable Bahire Hasab (Fasika, Siklet, Abiy Tsom, Nineveh)
  const easterGregYear = year + 8;
  const fasikaGreg = getOrthodoxEasterGregorian(easterGregYear);
  const fasikaEt = gregorianToEthiopian(fasikaGreg);
  const sikletEt = gregorianToEthiopian(addDays(fasikaGreg, -2));
  const abiyTsomStartGreg = addDays(fasikaGreg, -55);
  const ninevehStartGreg = addDays(fasikaGreg, -69);

  if (sameEtDate(et, fasikaEt)) {
    events.push({id: 'fasika', titleKey: 'cal.holiday.fasika', descKey: 'cal.holiday.fasikaDesc', kind: 'holiday'});
  } else if (sameEtDate(et, sikletEt)) {
    events.push({id: 'siklet', titleKey: 'cal.holiday.siklet', descKey: 'cal.holiday.sikletDesc', kind: 'holiday'});
  }

  const currentGreg = ethiopianToGregorian(et);
  const currentMs = currentGreg.getTime();

  // Abiy Tsom (55-day Lent fasting before Fasika)
  if (currentMs >= abiyTsomStartGreg.getTime() && currentMs < fasikaGreg.getTime()) {
    events.push({id: 'abiyTsom', titleKey: 'cal.fast.abiyTsom', descKey: 'cal.fast.abiyTsomDesc', kind: 'fasting'});
  }

  // Nineveh 3-day fast
  if (currentMs >= ninevehStartGreg.getTime() && currentMs <= addDays(ninevehStartGreg, 2).getTime()) {
    events.push({id: 'nineveh', titleKey: 'cal.fast.nineveh', descKey: 'cal.fast.ninevehDesc', kind: 'fasting'});
  }

  // Tsome Nebiyat (Hidar 15 to Genna Eve)
  if ((month === 3 && day >= 15) || (month === 4 && day < gennaDay)) {
    events.push({id: 'nebiyat', titleKey: 'cal.fast.nebiyat', descKey: 'cal.fast.nebiyatDesc', kind: 'fasting'});
  }

  // Tsome Filseta (Nehase 1 - Nehase 16)
  if (month === 12 && day >= 1 && day <= 15) {
    events.push({id: 'filseta', titleKey: 'cal.fast.filseta', descKey: 'cal.fast.filsetaDesc', kind: 'fasting'});
  }

  // Regular Wednesday & Friday fasting note (outside 50 days after Fasika)
  const weekday = currentGreg.getDay();
  const fiftyDaysAfterFasika = addDays(fasikaGreg, 49).getTime();
  const inEasterJoy = currentMs >= fasikaGreg.getTime() && currentMs <= fiftyDaysAfterFasika;
  if (!inEasterJoy && (weekday === 3 || weekday === 5) && events.every((e) => e.kind !== 'fasting')) {
    events.push({id: 'wedFri', titleKey: 'cal.fast.wedFri', descKey: 'cal.fast.wedFriDesc', kind: 'fasting'});
  }

  return events;
}

export function formatGregorianShort(date: Date, locale: string): string {
  const loc = locale === 'am' || locale === 'ti' ? 'en-US' : locale === 'so' ? 'so-SO' : 'en-US';
  try {
    return date.toLocaleDateString(loc, {month: 'short', day: 'numeric', year: 'numeric'});
  } catch {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
}
