import type { LightMyRequestResponse } from 'fastify';
import type { ScheduleInput } from '../../shared/contract.ts';
import { buildApp } from '../src/app.ts';
import { readConfig } from '../src/config.ts';
import { openDatabase } from '../src/db/open.ts';

process.env.LOG_LEVEL = 'silent';

/** Monday, 09:00 in Moscow. */
export const START = Date.parse('2027-01-11T06:00:00.000Z');
/** Monday, 10:00 in Moscow: the first hour of the default week. */
export const TEN = '2027-01-11T07:00:00.000Z';
export const ELEVEN = '2027-01-11T08:00:00.000Z';

const WEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1140 }));
export const INDIVIDUAL: ScheduleInput = { format: 'individual', capacity: 1, workingDays: WEEK };

export type TestApp = Awaited<ReturnType<typeof makeApp>>;
export type Cookies = ReturnType<typeof sessionOf>;

export async function makeApp() {
  const db = openDatabase(':memory:');
  const clock = { now: START };
  const app = await buildApp({ db, config: readConfig({}), now: () => clock.now });
  const close = async (): Promise<void> => {
    await app.close();
    db.close();
  };
  return { app, db, clock, close };
}

export function sessionOf(response: LightMyRequestResponse): { okoshko_session: string } {
  const cookie = response.cookies.find((item) => item.name === 'okoshko_session');
  if (!cookie) throw new Error(`No session cookie: ${response.statusCode} ${response.body}`);
  return { okoshko_session: cookie.value };
}

export function contactOf(phone: string, firstName = 'Анна') {
  return { firstName, lastName: 'Смирнова', phone, code: '0000' };
}

export function register(t: TestApp, phone: string, extra: Record<string, unknown> = {}) {
  const payload = { ...contactOf(phone, 'Ольга'), timezone: 'Europe/Moscow', ...extra };
  return t.app.inject({ method: 'POST', url: '/api/calendars', payload });
}

export function saveWeek(t: TestApp, cookies: Cookies, schedule: ScheduleInput) {
  return t.app.inject({ method: 'PUT', url: '/api/calendar/schedule', cookies, payload: schedule });
}

export async function registerOwner(t: TestApp, phone: string, schedule: ScheduleInput = INDIVIDUAL) {
  const cookies = sessionOf(await register(t, phone));
  const saved = await saveWeek(t, cookies, schedule);
  return { cookies, slug: saved.json<{ slug: string }>().slug };
}

export function bookAs(t: TestApp, slug: string, phone: string, startsAt: string = TEN) {
  const payload = { startsAt, contact: contactOf(phone) };
  return t.app.inject({ method: 'POST', url: `/api/public/${slug}/bookings`, payload });
}

export function countRows(t: TestApp, table: 'people' | 'sessions' | 'bookings' | 'webhook_outbox'): number {
  return t.db.prepare<[], { total: number }>(`SELECT COUNT(*) AS total FROM ${table}`).get()?.total ?? 0;
}
