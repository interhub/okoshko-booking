import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AdminBooking, ClientBooking, WebhookPayload } from '../../shared/contract.ts';
import {
  contactOf,
  type Cookies,
  ELEVEN,
  makeApp,
  registerOwner,
  sessionOf,
  TEN,
  type TestApp,
} from './helpers.ts';

let t: TestApp;

beforeEach(async () => {
  t = await makeApp();
});
afterEach(() => t.close());

function bookNamed(slug: string, phone: string, firstName: string, startsAt: string = TEN) {
  const payload = { startsAt, contact: contactOf(phone, firstName) };
  return t.app.inject({ method: 'POST', url: `/api/public/${slug}/bookings`, payload });
}

async function namesIn(cookies: Cookies) {
  const response = await t.app.inject({ url: '/api/calendar/bookings', cookies });
  return response.json<AdminBooking[]>().map((booking) => booking.client.firstName);
}

function lastEventName(): string {
  const row = t.db.prepare<[], { payload: string }>('SELECT payload FROM webhook_outbox ORDER BY seq DESC LIMIT 1').get();
  if (!row) throw new Error('no event');
  return (JSON.parse(row.payload) as WebhookPayload).data.client.firstName;
}

describe('the name of the client', () => {
  it('each booking keeps the name it was made with, and so does its cancellation', async () => {
    const first = await registerOwner(t, '9210000001');
    const second = await registerOwner(t, '9210000002');
    const booked = await bookNamed(first.slug, '9210000003', 'Иван');
    await bookNamed(second.slug, '9210000003', 'Мария', ELEVEN);
    expect(await namesIn(first.cookies)).toEqual(['Иван']);
    expect(await namesIn(second.cookies)).toEqual(['Мария']);
    const url = `/api/my/bookings/${booked.json<ClientBooking>().id}/cancel`;
    expect((await t.app.inject({ method: 'POST', url, cookies: sessionOf(booked) })).statusCode).toBe(200);
    expect(lastEventName()).toBe('Иван');
  });

  it('an owner without a session is booked under the typed name and the own calendar is not renamed', async () => {
    const own = await registerOwner(t, '9210000001');
    const other = await registerOwner(t, '9210000002');
    await bookNamed(other.slug, '9210000001', 'Оля');
    expect(await namesIn(other.cookies)).toEqual(['Оля']);
    expect(lastEventName()).toBe('Оля');
    const page = await t.app.inject({ url: `/api/public/${own.slug}` });
    expect(page.json()).toMatchObject({ title: 'Ольга Смирнова' });
  });

  it('a signed-in client is booked under the stored name, which a later change does not rewrite', async () => {
    const first = await registerOwner(t, '9210000001');
    const second = await registerOwner(t, '9210000002');
    const cookies = sessionOf(await bookNamed(first.slug, '9210000003', 'Иван'));
    const url = `/api/public/${second.slug}/bookings`;
    await t.app.inject({ method: 'POST', url, cookies, payload: { startsAt: ELEVEN } });
    expect(lastEventName()).toBe('Иван');
    await bookNamed(first.slug, '9210000003', 'Мария', ELEVEN);
    expect(await namesIn(second.cookies)).toEqual(['Иван']);
  });
});
