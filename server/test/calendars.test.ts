import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Me, OwnCalendar, WebhookDelivery } from '../../shared/contract.ts';
import { bookAs, countRows, ELEVEN, INDIVIDUAL, makeApp, register, registerOwner, saveWeek, sessionOf, TEN, type TestApp } from './helpers.ts';

let t: TestApp;

beforeEach(async () => {
  t = await makeApp();
});
afterEach(() => t.close());

describe('the calendar of the owner', () => {
  it('the owner registers, saves the schedule and keeps the link after the second save', async () => {
    const created = await register(t, '9210000001', { businessName: 'Студия' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ calendar: { slug: null, title: 'Студия' } });
    const cookies = sessionOf(created);
    const first = (await saveWeek(t, cookies, INDIVIDUAL)).json<{ slug: string }>();
    expect(first.slug).toMatch(/^[a-z0-9]{8}$/);
    const second = await saveWeek(t, cookies, { ...INDIVIDUAL, format: 'group', capacity: 5 });
    expect(second.json()).toMatchObject({ slug: first.slug, format: 'group', capacity: 5 });
  });

  it('registering again renames the calendar only with a non-empty business name', async () => {
    const created = await register(t, '9210000001', { businessName: '   ' });
    expect(created.json()).toMatchObject({ calendar: { businessName: null, title: 'Ольга Смирнова' } });
    const saved = (await saveWeek(t, sessionOf(created), { ...INDIVIDUAL, format: 'group', capacity: 5 })).json<OwnCalendar>();
    const again = await register(t, '+7 921 000-00-01', { businessName: 'Другое', timezone: 'Asia/Tokyo' });
    expect(again.statusCode).toBe(201);
    expect(again.json<Me>().calendar).toEqual({ ...saved, businessName: 'Другое', title: 'Другое' });
    const empty = await register(t, '9210000001', { businessName: '' });
    expect(empty.json<Me>().calendar).toEqual({ ...saved, businessName: 'Другое', title: 'Другое' });
  });

  it.each([
    ['an empty name', { firstName: '  ' }, 'invalid_input'],
    ['an unknown timezone', { timezone: 'Mars/Olympus' }, 'invalid_input'],
    ['a broken phone', { phone: 'abc' }, 'invalid_phone'],
    ['a wrong code', { code: '9999' }, 'wrong_code'],
  ])('registration with %s saves nothing', async (_label, extra, code) => {
    const response = await register(t, '9210000001', extra);
    expect(response.json()).toMatchObject({ error: { code } });
    expect(countRows(t, 'people') + countRows(t, 'sessions')).toBe(0);
  });

  it('a schedule error is answered with the Russian message of the schema', async () => {
    const cookies = sessionOf(await register(t, '9210000001'));
    const response = await saveWeek(t, cookies, { ...INDIVIDUAL, workingDays: [] });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { message: 'Выберите хотя бы один рабочий день' } });
  });

  it('a person without a calendar is told to create one', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const cookies = sessionOf(await bookAs(t, slug, '9210000002'));
    const response = await t.app.inject({ url: '/api/calendar/bookings', cookies });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: { message: 'Сначала создайте календарь.' } });
  });

  it('the owner sees active bookings that have not ended, by time', async () => {
    const { cookies, slug } = await registerOwner(t, '9210000001');
    await bookAs(t, slug, '9210000002', ELEVEN);
    await bookAs(t, slug, '9210000003', TEN);
    const list = () => t.app.inject({ url: '/api/calendar/bookings', cookies });
    expect((await list()).json()).toMatchObject([
      { time: '10:00', date: '2027-01-11', client: { phone: '+79210000003' } },
      { time: '11:00', client: { phone: '+79210000002' } },
    ]);
    t.clock.now = Date.parse(ELEVEN) - 1;
    expect((await list()).json()).toHaveLength(2);
    t.clock.now = Date.parse(ELEVEN);
    expect((await list()).json()).toMatchObject([{ time: '11:00' }]);
  });

  it('the owner sees the last five webhooks', async () => {
    const { cookies, slug } = await registerOwner(t, '9210000001');
    for (let index = 0; index < 6; index += 1) {
      await bookAs(t, slug, `921000001${index}`, new Date(Date.parse(TEN) + index * 3_600_000).toISOString());
    }
    const response = await t.app.inject({ url: '/api/calendar/webhooks', cookies });
    expect(response.json()).toHaveLength(5);
  });

  it('a failed webhook stays first in the last five, however old it is', async () => {
    const { cookies, slug } = await registerOwner(t, '9210000001');
    for (let index = 0; index < 6; index += 1) {
      await bookAs(t, slug, `921000001${index}`, new Date(Date.parse(TEN) + index * 3_600_000).toISOString());
    }
    t.db.prepare(`UPDATE webhook_outbox SET status = 'failed' WHERE seq = (SELECT MIN(seq) FROM webhook_outbox)`).run();
    const list = (await t.app.inject({ url: '/api/calendar/webhooks', cookies })).json<WebhookDelivery[]>();
    expect(list.map((item) => [item.status, item.payload.data.client.phone.slice(-1)])).toEqual([
      ['failed', '0'],
      ['pending', '5'],
      ['pending', '4'],
      ['pending', '3'],
      ['pending', '2'],
    ]);
  });
});
