import { MAX_GROUP, type OwnCalendar, type ScheduleInput, SLOT_MINUTES, type WorkingDay } from '../../../shared/contract.ts';
import { minutesToTime, plural } from '../lib/format.ts';

export const MIN_GROUP = 2;
const DEFAULT_GROUP = 8;
const DEFAULT_HOURS = { startMinute: 10 * 60, endMinute: 19 * 60 };
export const WEEKDAYS = [
  { weekday: 1, short: 'пн', full: 'понедельник' },
  { weekday: 2, short: 'вт', full: 'вторник' },
  { weekday: 3, short: 'ср', full: 'среда' },
  { weekday: 4, short: 'чт', full: 'четверг' },
  { weekday: 5, short: 'пт', full: 'пятница' },
  { weekday: 6, short: 'сб', full: 'суббота' },
  { weekday: 7, short: 'вс', full: 'воскресенье' },
];

export type Hours = Pick<WorkingDay, 'startMinute' | 'endMinute'>;

export interface Draft {
  format: ScheduleInput['format'];
  /** The text of the number field, it may be empty or wrong. */
  capacity: string;
  weekdays: number[];
  common: Hours;
  isPerDay: boolean;
  byDay: Partial<Record<number, Hours>>;
}

export function draftFrom(calendar: OwnCalendar): Draft {
  const { format, capacity, workingDays } = calendar;
  const { startMinute, endMinute } = workingDays[0] ?? DEFAULT_HOURS;
  return {
    format,
    capacity: String(format === 'group' ? capacity : DEFAULT_GROUP),
    weekdays: workingDays.map((day) => day.weekday),
    common: { startMinute, endMinute },
    isPerDay: workingDays.some((day) => day.startMinute !== startMinute || day.endMinute !== endMinute),
    byDay: Object.fromEntries(workingDays.map((day) => [day.weekday, { startMinute: day.startMinute, endMinute: day.endMinute }])),
  };
}

export function hoursOf(draft: Draft, weekday: number): Hours {
  return (draft.isPerDay ? draft.byDay[weekday] : undefined) ?? draft.common;
}

/** A day that is switched on again starts with the common time. */
export function toggleDay(draft: Draft, weekday: number): Draft {
  if (draft.weekdays.includes(weekday)) return { ...draft, weekdays: draft.weekdays.filter((day) => day !== weekday) };
  const weekdays = [...draft.weekdays, weekday].sort((a, b) => a - b);
  return { ...draft, weekdays, byDay: { ...draft.byDay, [weekday]: undefined } };
}

/** Drops the hours of single days, so that per-day editing starts from the new common time. */
export function withCommonHours(draft: Draft, common: Hours): Draft {
  return { ...draft, common, byDay: {} };
}

function daysOf(draft: Draft): WorkingDay[] {
  return draft.weekdays.map((weekday) => ({ weekday, ...hoursOf(draft, weekday) }));
}

export function toInput(draft: Draft): ScheduleInput {
  const capacity = draft.format === 'group' ? Number(draft.capacity) : 1;
  return { format: draft.format, capacity, workingDays: daysOf(draft) };
}

function shortNames(days: WorkingDay[]): string {
  return days.map((day) => WEEKDAYS[day.weekday - 1]?.short).join(', ');
}

/** Why the schedule cannot be saved, or null. */
export function findProblem(draft: Draft): string | null {
  const { format, capacity } = toInput(draft);
  if (format === 'group' && !(Number.isInteger(capacity) && capacity >= MIN_GROUP && capacity <= MAX_GROUP)) {
    return `Укажите число мест от ${MIN_GROUP} до ${MAX_GROUP}.`;
  }
  const days = daysOf(draft);
  if (days.length === 0) return 'Выберите хотя бы один рабочий день.';
  const short = days.filter((day) => day.endMinute - day.startMinute < SLOT_MINUTES);
  if (short.length === 0) return null;
  const where = draft.isPerDay ? ` Исправьте: ${shortNames(short)}.` : '';
  return `Рабочий день должен длиться не меньше часа, а «до» быть позже «с».${where}`;
}

const slotCount = (day: Hours) => Math.floor((day.endMinute - day.startMinute) / SLOT_MINUTES);
const unusedMinutes = (day: Hours) => (day.endMinute - day.startMinute) % SLOT_MINUTES;

function describeSameHours(day: Hours): string {
  const count = slotCount(day);
  const first = `${minutesToTime(day.startMinute)}-${minutesToTime(day.startMinute + SLOT_MINUTES)}`;
  const last = count > 1 ? ` … последняя запись в ${minutesToTime(day.startMinute + (count - 1) * SLOT_MINUTES)}` : '';
  const unused = unusedMinutes(day);
  const rest = unused ? ` ${plural(unused, 'минута', 'минуты', 'минут')} в конце дня не используются.` : '';
  return `Будет по ${plural(count, 'часу', 'часа', 'часов')} в день: ${first}${last}.${rest}`;
}

/** Call only for a draft without a problem. */
export function describeHours(draft: Draft): string {
  const days = daysOf(draft);
  const [first] = days;
  if (!first) return '';
  if (days.every((day) => day.startMinute === first.startMinute && day.endMinute === first.endMinute)) return describeSameHours(first);
  const counts = days.map((day) => `${shortNames([day])} ${slotCount(day)}`).join(', ');
  const cut = days.filter((day) => unusedMinutes(day) > 0);
  const [cutDay] = cut;
  const rest = cutDay
    ? ` Не используются ${plural(unusedMinutes(cutDay), 'минута', 'минуты', 'минут')} в конце дня: ${shortNames(cut)}.`
    : '';
  return `Часов для записи по дням: ${counts}.${rest}`;
}
