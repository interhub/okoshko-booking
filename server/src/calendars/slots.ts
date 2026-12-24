import { DateTime } from 'luxon';
import { SLOT_MINUTES, type WorkingDay } from '../../../shared/contract.ts';
import { BOOKING_WINDOW_DAYS } from '../config.ts';

export const SLOT_MS = SLOT_MINUTES * 60_000;

export interface SlotTime {
  startsAt: number;
  time: string;
}

export interface DaySlots {
  date: string;
  slots: SlotTime[];
}

/** Hours of one local day. An hour skipped by the switch to summer time is left out. */
export function slotsOfDay(day: DateTime, workingDays: WorkingDay[]): SlotTime[] {
  const working = workingDays.find((item) => item.weekday === day.weekday);
  if (!working) return [];
  const slots: SlotTime[] = [];
  for (let minute = working.startMinute; minute + SLOT_MINUTES <= working.endMinute; minute += SLOT_MINUTES) {
    const wanted = { hour: Math.floor(minute / 60), minute: minute % 60 };
    const start = day.set({ ...wanted, second: 0, millisecond: 0 });
    if (start.hour !== wanted.hour || start.minute !== wanted.minute) continue;
    slots.push({ startsAt: start.toMillis(), time: start.toFormat('HH:mm') });
  }
  return slots;
}

/** Every day of the booking window, closed days included. Hours that have begun are left out. */
export function upcomingDays(workingDays: WorkingDay[], timezone: string, now: number): DaySlots[] {
  const today = DateTime.fromMillis(now, { zone: timezone }).startOf('day');
  return Array.from({ length: BOOKING_WINDOW_DAYS }, (_, index) => {
    const day = today.plus({ days: index });
    return { date: day.toFormat('yyyy-MM-dd'), slots: slotsOfDay(day, workingDays).filter((slot) => slot.startsAt > now) };
  });
}

export function isBookable(startsAt: number, workingDays: WorkingDay[], timezone: string, now: number): boolean {
  return upcomingDays(workingDays, timezone, now).some((day) => day.slots.some((slot) => slot.startsAt === startsAt));
}

export function localParts(startsAt: number, timezone: string): { date: string; time: string } {
  const local = DateTime.fromMillis(startsAt, { zone: timezone });
  return { date: local.toFormat('yyyy-MM-dd'), time: local.toFormat('HH:mm') };
}
