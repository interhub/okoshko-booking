import { describe, expect, it } from 'vitest';
import type { OwnCalendar, WorkingDay } from '../../shared/contract.ts';
import { draftFrom, toInput, withCommonHours } from '../../web/src/components/scheduleDraft.ts';

const WEEK = [1, 2, 3, 4, 5];
const TEN_TO_SEVEN = { startMinute: 10 * 60, endMinute: 19 * 60 };
const NOON_TO_EIGHT = { startMinute: 12 * 60, endMinute: 20 * 60 };
const SHORT_FRIDAY = { startMinute: 12 * 60, endMinute: 16 * 60 };

function calendarWith(workingDays: WorkingDay[]): OwnCalendar {
  return { slug: 'studio', title: 'Студия', businessName: null, format: 'individual', capacity: 1, timezone: 'Europe/Moscow', workingDays };
}

describe('schedule draft', () => {
  it('keeps the new common time on Monday to Thursday when only Friday is changed per day', () => {
    const saved = draftFrom(calendarWith(WEEK.map((weekday) => ({ weekday, ...TEN_TO_SEVEN }))));
    const changed = { ...withCommonHours(saved, NOON_TO_EIGHT), isPerDay: true };
    const friday = { ...changed, byDay: { ...changed.byDay, 5: SHORT_FRIDAY } };

    expect(toInput(friday).workingDays).toEqual([
      ...[1, 2, 3, 4].map((weekday) => ({ weekday, ...NOON_TO_EIGHT })),
      { weekday: 5, ...SHORT_FRIDAY },
    ]);
  });

  it('opens a saved per-day schedule with its own hours', () => {
    const workingDays = [
      { weekday: 1, ...TEN_TO_SEVEN },
      { weekday: 5, ...SHORT_FRIDAY },
    ];
    const draft = draftFrom(calendarWith(workingDays));

    expect(draft.isPerDay).toBe(true);
    expect(toInput(draft).workingDays).toEqual(workingDays);
  });
});
