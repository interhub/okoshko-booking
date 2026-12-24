const SHORT_WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

/** A calendar date without a time zone: noon UTC never slips to the next day. */
function asDate(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' }).format(asDate(date));
}

export function shortWeekday(date: string): string {
  return SHORT_WEEKDAYS[asDate(date).getUTCDay()] ?? '';
}

export function dayOfMonth(date: string): string {
  return formatDate(date, { day: 'numeric' });
}

export function shortMonth(date: string): string {
  return formatDate(date, { month: 'short' }).replace('.', '').slice(0, 3);
}

/** «Четверг, 24 декабря» */
export function longDate(date: string): string {
  const text = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function plural(count: number, one: string, few: string, many: string): string {
  const rule = new Intl.PluralRules('ru-RU').select(count);
  const word = rule === 'one' ? one : rule === 'few' ? few : many;
  return `${count} ${word}`;
}

/** 630 -> «10:30» */
export function minutesToTime(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hours}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Browsers do not always know these names in Russian. */
const RUSSIAN_CITIES: Record<string, string> = {
  'Europe/Kaliningrad': 'Калининград',
  'Europe/Moscow': 'Москва',
  'Europe/Samara': 'Самара',
  'Asia/Yekaterinburg': 'Екатеринбург',
  'Asia/Omsk': 'Омск',
  'Asia/Novosibirsk': 'Новосибирск',
  'Asia/Krasnoyarsk': 'Красноярск',
  'Asia/Irkutsk': 'Иркутск',
  'Asia/Yakutsk': 'Якутск',
  'Asia/Vladivostok': 'Владивосток',
};

/** 'Europe/Moscow' -> «Москва», 'Europe/Madrid' -> «Испания» or the closest name the browser has. */
function timezoneName(timezone: string): string {
  const parts = new Intl.DateTimeFormat('ru-RU', { timeZone: timezone, timeZoneName: 'shortGeneric' }).formatToParts();
  return RUSSIAN_CITIES[timezone] ?? parts.find(({ type }) => type === 'timeZoneName')?.value ?? timezone;
}

/** The city of the time when the person is in another time zone, otherwise null. */
export function foreignTimezone(timezone: string): string | null {
  return Intl.DateTimeFormat().resolvedOptions().timeZone === timezone ? null : timezoneName(timezone);
}
