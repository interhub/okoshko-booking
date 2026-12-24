import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ClientBooking, ErrorBody, OwnCalendar, PublicCalendar } from '../../shared/contract.ts';
import { openDatabase } from '../src/db/open.ts';

const GROUP_SIZE = 5;
const RIVALS = 40;
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440 }));

const folder = mkdtempSync(path.join(tmpdir(), 'okoshko-race-'));
const databaseFile = path.join(folder, 'race.db');
const processes: ChildProcess[] = [];
let addresses: string[] = [];
let slug = '';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

async function startServer(): Promise<string> {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATABASE_FILE: databaseFile, SEED_DEMO: 'false' };
  processes.push(spawn(process.execPath, ['server/src/main.ts'], { env, stdio: 'ignore' }));
  const address = `http://127.0.0.1:${port}`;
  const isReady = async () => expect((await fetch(`${address}/api/health`)).status).toBe(200);
  await vi.waitFor(isReady, { timeout: 15_000, interval: 100 });
  return address;
}

function post(address: string, url: string, body: unknown, cookie = '', method = 'POST'): Promise<Response> {
  return fetch(address + url, { method, headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
}

const cookieOf = (response: Response): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

async function createGroup(address: string): Promise<string> {
  const owner = { firstName: 'Марина', lastName: 'Лебедева', phone: '+79210000000', code: '0000', timezone: 'Europe/Moscow' };
  const cookie = cookieOf(await post(address, '/api/calendars', owner));
  const schedule = { format: 'group', capacity: GROUP_SIZE, workingDays: EVERY_DAY };
  const saved = (await (await post(address, '/api/calendar/schedule', schedule, cookie, 'PUT')).json()) as OwnCalendar;
  return saved.slug ?? '';
}

/** Hours of tomorrow, so the test does not depend on the time of the run. */
async function hourOfTomorrow(index: number): Promise<{ startsAt: string; free: number }> {
  const response = await fetch(`${addresses[0]}/api/public/${slug}`);
  const slot = ((await response.json()) as PublicCalendar).days[1]?.slots[index];
  if (!slot) throw new Error('Tomorrow has no such hour');
  return slot;
}

function bookAs(client: number, startsAt: string): Promise<Response> {
  const phone = `+7921${String(1_000_000 + client)}`;
  const contact = { firstName: 'Клиент', lastName: `Номер ${client}`, phone, code: '0000' };
  return post(addresses[client % 2] ?? '', `/api/public/${slug}/bookings`, { startsAt, contact });
}

async function answers(responses: Response[]): Promise<string[]> {
  const read = async (response: Response) => (response.ok ? 'booked' : ((await response.json()) as ErrorBody).error.code);
  return Promise.all(responses.map((response) => read(response.clone())));
}

const count = (list: string[], value: string): number => list.filter((item) => item === value).length;

beforeAll(async () => {
  addresses = [await startServer(), await startServer()];
  slug = await createGroup(addresses[0] ?? '');
}, 40_000);

afterAll(async () => {
  await Promise.all(processes.map((child) => new Promise((resolve) => child.once('exit', resolve) && child.kill('SIGTERM'))));
  rmSync(folder, { recursive: true, force: true });
});

describe('a race for the last places through two server processes', () => {
  it(`${RIVALS} people want ${GROUP_SIZE} places: exactly ${GROUP_SIZE} get them, then a cancelled place goes to one person`, async () => {
    const { startsAt } = await hourOfTomorrow(10);
    const responses = await Promise.all(Array.from({ length: RIVALS }, (_, client) => bookAs(client, startsAt)));
    const results = await answers(responses);
    expect(count(results, 'booked')).toBe(GROUP_SIZE);
    expect(count(results, 'slot_full')).toBe(RIVALS - GROUP_SIZE);
    expect((await hourOfTomorrow(10)).free).toBe(0);

    const winner = responses[results.indexOf('booked')];
    if (!winner) throw new Error('Nobody got a place');
    const booking = (await winner.json()) as ClientBooking;
    const cancelled = await post(addresses[1] ?? '', `/api/my/bookings/${booking.id}/cancel`, {}, cookieOf(winner));
    expect(cancelled.status).toBe(200);

    const secondWave = Array.from({ length: RIVALS / 2 }, (_, client) => bookAs(RIVALS + client, startsAt));
    expect(count(await answers(await Promise.all(secondWave)), 'booked')).toBe(1);
  });

  it('ten simultaneous presses of one person make one booking', async () => {
    const { startsAt } = await hourOfTomorrow(12);
    const presses = Array.from({ length: 10 }, (_, press) => {
      const contact = { firstName: 'Анна', lastName: 'Соколова', phone: '+79217654321', code: '0000' };
      return post(addresses[press % 2] ?? '', `/api/public/${slug}/bookings`, { startsAt, contact });
    });
    const results = await answers(await Promise.all(presses));
    expect(count(results, 'booked')).toBe(1);
    expect(count(results, 'already_booked')).toBe(9);
  });

  it('the database agrees: no hour is over the limit and every change has its event', () => {
    const db = openDatabase(databaseFile);
    const worst = db
      .prepare<[], { people: number }>(
        `SELECT COUNT(*) AS people FROM bookings WHERE status = 'active' GROUP BY calendar_id, starts_at ORDER BY people DESC`,
      )
      .get();
    const events = db.prepare<[], { total: number }>('SELECT COUNT(*) AS total FROM webhook_outbox').get();
    db.close();
    expect(worst?.people).toBe(GROUP_SIZE);
    expect(events?.total).toBe(GROUP_SIZE + 1 + 1 + 1);
  });
});
