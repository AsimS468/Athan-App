// Gregorian-to-Hijri conversion for Athan. No network or native DLL needed.
// Month starts are factual date pairs verified against the bundled IslamicFinder
// Athan Basic 4.5 Hijri calendar HTML files, not the DLL's reconstructed code.
import legacy from './legacy-months.json' with { type: 'json' };

const DAY_MS = 86400000;
const MONTHS = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani',
  'Jumada al-Awwal', 'Jumada al-Thani', 'Rajab', "Sha'ban", 'Ramadan',
  'Shawwal', "Dhul Qi'dah", 'Dhul Hijjah'];
const starts = legacy.monthStarts.map(s => Date.parse(`${s}T00:00:00Z`) / DAY_MS);
export const HIJRI_METHODS = [
  { value: 'legacy', label: 'Original Athan (Makkah)' },
  { value: 'umalqura', label: 'Umm al-Qura' },
  { value: 'civil', label: 'Tabular (civil)' },
];
const civilFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-civil-nu-latn', {
  timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric'
});
const ummFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric'
});
const get = (parts, key) => Number(parts.find(p => p.type === key)?.value);

// Effects: returns the selected location's Gregorian calendar day, independent
// of the host computer's time zone. The input instant can be the Dev clock.
export function localGregorianDate(instant, timeZone) {
  const options = { year: 'numeric', month: 'numeric', day: 'numeric' };
  const formatter = new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', { ...options, timeZone: timeZone || 'UTC' });
  const parts = formatter.formatToParts(instant);
  return { year: get(parts, 'year'), month: get(parts, 'month'), day: get(parts, 'day') };
}

export function normalizeHijriOffset(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= -2 && n <= 2 ? n : 0;
}

// Requires: valid Gregorian date in the selected location (not a UTC instant).
// Effects: applies the saved day adjustment, finds the relevant lunar month,
// and returns the numeric date and provenance. Never changes the system clock.
export function hijriFromGregorian({year, month, day}, method = 'legacy', offset = 0) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new RangeError('Invalid Gregorian date');
  }
  const dayNumber = date.getTime() / DAY_MS + normalizeHijriOffset(offset);
  if (method === 'legacy' && dayNumber >= starts[0] && dayNumber < starts.at(-1)) {
    let low = 0, high = starts.length - 1;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (starts[mid] <= dayNumber) low = mid;
      else high = mid;
    }
    return { year: legacy.firstYear + Math.floor(low / 12), month: low % 12 + 1,
      day: dayNumber - starts[low] + 1, source: 'legacy' };
  }
  // ICU's Umm al-Qura data is limited to 1300–1600 AH; outside it,
  // explicitly label the civil fallback rather than mislabeling the result.
  const useCivil = method === 'civil' || ummFormatter.resolvedOptions().calendar !== 'islamic-umalqura'
    || dayNumber < Date.parse('1882-11-12T00:00:00Z') / DAY_MS
    || dayNumber > Date.parse('2174-11-25T00:00:00Z') / DAY_MS;
  const formatter = useCivil ? civilFormatter : ummFormatter;
  const parts = formatter.formatToParts(new Date(dayNumber * DAY_MS));
  return { year: get(parts, 'year'), month: get(parts, 'month'), day: get(parts, 'day'),
    source: useCivil ? 'civil' : 'umalqura' };
}

export function hijriAt(instant, timeZone, method, offset) {
  return hijriFromGregorian(localGregorianDate(instant, timeZone), method, offset);
}
export function formatHijri(date) {
  return `${date.day} ${MONTHS[date.month - 1]} ${date.year} AH`;
}
export function hijriSourceLabel(source) {
  return { legacy: 'Original Athan calendar (Makkah)', umalqura: 'Umm al-Qura calendar', civil: 'Tabular Hijri calendar' }[source] || 'Estimated Hijri calendar';
}
