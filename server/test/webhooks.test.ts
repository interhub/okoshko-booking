import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { savePerson } from '../src/auth/people.ts';
import { book, cancel } from '../src/bookings/book.ts';
import { upcomingDays } from '../src/calendars/slots.ts';
import { createCalendar, findCalendarByOwner, saveSchedule } from '../src/calendars/store.ts';
import { readConfig } from '../src/config.ts';
import { type Db, openDatabase } from '../src/db/open.ts';
import { registerExternalSystem } from '../src/webhooks/external-system.ts';
import { claimDueEvent, MAX_ATTEMPTS, recentDeliveries } from '../src/webhooks/outbox.ts';
import { startWebhookSender } from '../src/webhooks/sender.ts';
import { isValidSignature, sign } from '../src/webhooks/signature.ts';

const START = Date.parse('2026-03-02T09:00:00Z');
const SECRET = 'test-secret';
const HOUR = 3_600_000;
const closers: (() => unknown)[] = [];

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close();
});

function setup() {
  const db = openDatabase(':memory:');
  const clock = { now: START };
  const ownerId = savePerson(db, { firstName: 'Марина', lastName: 'Лебедева', phone: '+79000000001' }, START);
  const anna = { firstName: 'Анна', lastName: 'Соколова', phone: '+79000000010' };
  const client = { ...anna, id: savePerson(db, anna, START) };
  createCalendar(db, ownerId, null, 'Europe/Moscow', START);
  const calendar = findCalendarByOwner(db, ownerId);
  if (!calendar) throw new Error('no calendar');
  saveSchedule(db, calendar, { format: 'individual', capacity: 1, workingDays: calendar.workingDays }, 'test');
  const slot = upcomingDays(calendar.workingDays, calendar.timezone, START)[1]?.slots[0];
  if (!slot) throw new Error('no slot');
  const bookingId = book(db, 'test', slot.startsAt, START, () => client);
  return { db, clock, client, clientId: client.id, startsAt: slot.startsAt, bookingId, calendarId: calendar.id };
}

interface Received {
  headers: IncomingHttpHeaders;
  body: string;
}

async function startReceiver(answer: (response: ServerResponse) => void, port = 0) {
  const received: Received[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      received.push({ headers: request.headers, body });
      answer(response);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const close = () => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  closers.push(close);
  const bound = (server.address() as AddressInfo).port;
  return { received, port: bound, url: `http://127.0.0.1:${bound}/hook`, close };
}

const reply = (status: number, headers: Record<string, string> = {}) => (response: ServerResponse) =>
  void response.writeHead(status, headers).end();

function startSender(db: Db, url: string, clock: { now: number }, extra: { pollMs?: number; now?: () => number } = {}) {
  const lines: unknown[] = [];
  const write = (...args: unknown[]) => void lines.push(args);
  const config = { ...readConfig({}), webhookUrl: url, webhookSecret: SECRET };
  const sender = startWebhookSender({
    db, config, log: { info: write, warn: write }, now: () => clock.now, pollMs: 60_000, timeoutMs: 200, ...extra,
  });
  closers.push(sender.stop);
  return { sender, lines };
}

const deliveries = (db: Db, calendarId: string) => recentDeliveries(db, calendarId, 10).reverse();

describe('signature', () => {
  it('accepts only the signature of the same secret, time and body', () => {
    const signature = sign(SECRET, '100', 'body');
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(isValidSignature(SECRET, '100', 'body', signature)).toBe(true);
    expect(isValidSignature('other', '100', 'body', signature)).toBe(false);
    expect(isValidSignature(SECRET, '101', 'body', signature)).toBe(false);
    expect(isValidSignature(SECRET, '100', 'body', signature.slice(2))).toBe(false);
  });
});

describe('sender', () => {
  it('2xx: the event is delivered with signed headers and no personal data in the log', async () => {
    const { db, clock, calendarId } = setup();
    const receiver = await startReceiver(reply(204));
    const { sender, lines } = startSender(db, receiver.url, clock);
    await sender.drain();
    const [event] = deliveries(db, calendarId);
    expect(event).toMatchObject({ status: 'delivered', attempts: 1, lastError: null });
    const [request] = receiver.received;
    const timestamp = String(START / 1000);
    expect(request?.headers).toMatchObject({
      'content-type': 'application/json',
      'x-okoshko-event-id': event?.eventId,
      'x-okoshko-timestamp': timestamp,
      'x-okoshko-signature': `sha256=${sign(SECRET, timestamp, request?.body ?? '')}`,
    });
    expect(JSON.stringify(lines)).toContain(event?.eventId);
    expect(JSON.stringify(lines)).not.toMatch(/Анна|Соколова|79000000010/);
  });

  it('closed port: the booking stays, retries wait longer each time and arrive when the receiver is up', async () => {
    const { db, clock, calendarId } = setup();
    const down = await startReceiver(reply(200));
    await down.close();
    const { sender } = startSender(db, down.url, clock);
    await sender.drain();
    expect(deliveries(db, calendarId)[0]).toMatchObject({ status: 'pending', attempts: 1, lastError: 'no connection' });
    expect(db.prepare('SELECT status FROM bookings').get()).toEqual({ status: 'active' });
    for (const [pause, attempts] of [[2000, 2], [4000, 3]] as const) {
      clock.now += pause - 1;
      await sender.drain();
      expect(deliveries(db, calendarId)[0]?.attempts).toBe(attempts - 1);
      clock.now += 1;
      await sender.drain();
      expect(deliveries(db, calendarId)[0]?.attempts).toBe(attempts);
    }
    const up = await startReceiver(reply(200), down.port);
    clock.now += 8000;
    await sender.drain();
    expect(up.received).toHaveLength(1);
    expect(deliveries(db, calendarId)[0]).toMatchObject({ status: 'delivered', attempts: 4 });
  });

  it('500: the event fails after the last attempt, and a new booking still succeeds', async () => {
    const { db, clock, calendarId, client, startsAt } = setup();
    const receiver = await startReceiver(reply(500));
    const { sender } = startSender(db, receiver.url, clock);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS + 2; attempt += 1) {
      await sender.drain();
      clock.now += HOUR;
    }
    expect(receiver.received).toHaveLength(MAX_ATTEMPTS);
    expect(deliveries(db, calendarId)[0]).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS, lastError: 'HTTP 500' });
    book(db, 'test', startsAt + HOUR, clock.now, () => client);
    expect(deliveries(db, calendarId)).toMatchObject([{ status: 'pending' }, { status: 'failed' }]);
  });

  it('302: a redirect is a refusal and is not followed', async () => {
    const { db, clock, calendarId } = setup();
    const target = await startReceiver(reply(200));
    const receiver = await startReceiver(reply(302, { location: target.url }));
    await startSender(db, receiver.url, clock).sender.drain();
    expect(target.received).toHaveLength(0);
    expect(deliveries(db, calendarId)[0]).toMatchObject({ status: 'pending', lastError: 'HTTP 302' });
  });

  it('hanging receiver: the attempt ends with a timeout', async () => {
    const { db, clock, calendarId } = setup();
    const receiver = await startReceiver(() => undefined);
    await startSender(db, receiver.url, clock).sender.drain();
    expect(deliveries(db, calendarId)[0]).toMatchObject({ status: 'pending', lastError: 'timeout' });
  });

  it('empty outbox: nothing is sent', async () => {
    const { db, clock } = setup();
    db.prepare('DELETE FROM webhook_outbox').run();
    const receiver = await startReceiver(reply(200));
    const { sender, lines } = startSender(db, receiver.url, clock);
    await sender.drain();
    expect(receiver.received).toHaveLength(0);
    expect(lines).toHaveLength(0);
  });

  it('an event taken by one process is hidden from the other until the lease ends', () => {
    const { db } = setup();
    const first = claimDueEvent(db, START);
    expect(first?.attempts).toBe(1);
    expect(claimDueEvent(db, START + 29_000)).toBeNull();
    expect(claimDueEvent(db, START + 30_000)).toMatchObject({ eventId: first?.eventId, attempts: 2 });
  });

  it('a cancellation is not sent before the creation is delivered', async () => {
    const { db, clock, clientId, bookingId, calendarId } = setup();
    cancel(db, bookingId, clientId, START);
    let status = 500;
    const receiver = await startReceiver((response) => reply(status)(response));
    const { sender } = startSender(db, receiver.url, clock);
    const types = () => receiver.received.map((item) => (JSON.parse(item.body) as { type: string }).type);
    await sender.drain();
    await sender.drain();
    expect(types()).toEqual(['booking.created']);
    status = 200;
    clock.now += 2000;
    await sender.drain();
    expect(types()).toEqual(['booking.created', 'booking.created', 'booking.cancelled']);
    expect(deliveries(db, calendarId).map((item) => item.status)).toEqual(['delivered', 'delivered']);
  });

  it('the timer sends by itself, never twice at once, and stop waits for the event in flight', async () => {
    const { db, clock, clientId, bookingId, calendarId } = setup();
    cancel(db, bookingId, clientId, START);
    const waiting: ServerResponse[] = [];
    const receiver = await startReceiver((response) => void waiting.push(response));
    const { sender } = startSender(db, receiver.url, clock, { pollMs: 5 });
    await expect.poll(() => receiver.received.length).toBe(1);
    const extraPass = sender.drain();
    const stopping = sender.stop().then(() => deliveries(db, calendarId).map((item) => item.status));
    waiting[0]?.writeHead(200).end();
    expect(await stopping).toEqual(['delivered', 'pending']);
    await extraPass;
    expect(receiver.received).toHaveLength(1);
  });

  it('an error in one pass is logged and the next pass still sends', async () => {
    const { db, clock, calendarId } = setup();
    const receiver = await startReceiver(reply(200));
    let broken = true;
    const now = () => {
      if (!broken) return clock.now;
      broken = false;
      throw new Error('clock failed');
    };
    const { lines } = startSender(db, receiver.url, clock, { pollMs: 5, now });
    await expect.poll(() => deliveries(db, calendarId)[0]?.status).toBe('delivered');
    expect(JSON.stringify(lines)).toContain('webhook pass failed');
  });
});

describe('external system', () => {
  function setupExternal() {
    const context = setup();
    const app = Fastify();
    const config = { ...readConfig({}), webhookSecret: SECRET };
    registerExternalSystem(app, { db: context.db, config, now: () => context.clock.now });
    app.post('/other', async (request) => request.body);
    closers.push(() => app.close());
    const row = context.db.prepare<[], { payload: string }>('SELECT payload FROM webhook_outbox').get();
    const stored = () => context.db.prepare('SELECT COUNT(*) AS n FROM external_events').get();
    const post = (body: string, { at = START, signed = body, secret = SECRET } = {}) => {
      const timestamp = String(at / 1000);
      return app.inject({
        method: 'POST',
        url: '/external/webhook',
        headers: {
          'content-type': 'application/json',
          'x-okoshko-timestamp': timestamp,
          'x-okoshko-signature': `sha256=${sign(secret, timestamp, signed)}`,
        },
        payload: body,
      });
    };
    return { ...context, app, post, stored, payload: row?.payload ?? '' };
  }

  it('repeat: the same event delivered twice is stored once', async () => {
    const { post, stored, payload } = setupExternal();
    expect((await post(payload)).json()).toEqual({ status: 'accepted' });
    const second = await post(payload);
    expect([second.statusCode, second.json()]).toEqual([200, { status: 'duplicate' }]);
    expect(stored()).toEqual({ n: 1 });
  });

  it('a wrong signature, an old timestamp and a changed body are refused and not stored', async () => {
    const { app, post, stored, payload } = setupExternal();
    const refused = [
      await post(payload, { secret: 'wrong' }),
      await post(payload, { at: START - 301_000 }),
      await post(payload, { at: START + 301_000 }),
      await post(payload.replace('Анна', 'Инна'), { signed: payload }),
      await app.inject({ method: 'POST', url: '/external/webhook' }),
    ];
    expect(refused.map((response) => response.statusCode)).toEqual([401, 401, 401, 401, 401]);
    expect(stored()).toEqual({ n: 0 });
    expect((await post(payload, { at: START - 300_000 })).statusCode).toBe(200);
  });

  it('broken JSON with a right signature, or a wrong shape, is 400 and not stored', async () => {
    const { post, stored } = setupExternal();
    for (const body of ['{"id":', '{"id":"1"}', 'null', '']) expect((await post(body)).statusCode).toBe(400);
    expect(stored()).toEqual({ n: 0 });
  });

  it('leaves the JSON parser of other routes as it was', async () => {
    const { app } = setupExternal();
    const response = await app.inject({ method: 'POST', url: '/other', payload: { a: 1 } });
    expect(response.json()).toEqual({ a: 1 });
  });

  it('takes what the sender sends', async () => {
    const { app, db, clock, stored, calendarId } = setupExternal();
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    await startSender(db, `${address}/external/webhook`, clock).sender.drain();
    expect(deliveries(db, calendarId)[0]?.status).toBe('delivered');
    expect(stored()).toEqual({ n: 1 });
  });
});
