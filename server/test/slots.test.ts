import { describe, expect, it } from 'vitest';
import { upcomingDays } from '../src/calendars/slots.ts';

const EVERY_NIGHT = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 300 }));

function nightOf(date: string) {
  const now = Date.parse(date) - 36 * 3_600_000;
  const day = upcomingDays(EVERY_NIGHT, 'Europe/Madrid', now).find((item) => item.date === date);
  return (day?.slots ?? []).map(({ startsAt, time }) => [time, new Date(startsAt).toISOString()]);
}

describe('hours in a city that changes its clocks', () => {
  it('the hour skipped in spring is not offered', () => {
    expect(nightOf('2027-03-28')).toEqual([
      ['00:00', '2027-03-27T23:00:00.000Z'],
      ['01:00', '2027-03-28T00:00:00.000Z'],
      ['03:00', '2027-03-28T01:00:00.000Z'],
      ['04:00', '2027-03-28T02:00:00.000Z'],
    ]);
  });

  it('in autumn every offered hour is a different moment', () => {
    const night = nightOf('2027-10-31');
    expect(night.map(([time]) => time)).toEqual(['00:00', '01:00', '02:00', '03:00', '04:00']);
    expect(new Set(night.map(([, startsAt]) => startsAt)).size).toBe(5);
  });
});
