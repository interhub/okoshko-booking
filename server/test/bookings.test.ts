import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientBooking, PublicCalendar } from '../../shared/contract.ts';
import {
  bookAs,
  contactOf,
  type Cookies,
  countRows,
  ELEVEN,
  INDIVIDUAL,
  makeApp,
  registerOwner,
  saveWeek,
  sessionOf,
  TEN,
  type TestApp,
} from './helpers.ts';

let t: TestApp;

beforeEach(async () => {
  t = await makeApp();
});
afterEach(() => t.close());

async function slotAt(slug: string, startsAt: string, cookies?: Cookies) {
  const response = await t.app.inject({ url: `/api/public/${slug}`, ...(cookies ? { cookies } : {}) });
  return response
    .json<PublicCalendar>()
    .days.flatMap((day) => day.slots)
    .find((slot) => slot.startsAt === startsAt);
}

const cancelAs = (cookies: Cookies, id: string) => t.app.inject({ method: 'POST', url: `/api/my/bookings/${id}/cancel`, cookies });

const myList = async (cookies: Cookies) => (await t.app.inject({ url: '/api/my/bookings', cookies })).json<ClientBooking[]>();

describe('booking by link', () => {
  it('a stranger sees the calendar without a session, books with a code and the place is taken', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const page = await t.app.inject(`/api/public/${slug}`);
    expect(page.statusCode).toBe(200);
    expect(page.json<PublicCalendar>().days).toHaveLength(14);
    expect(await slotAt(slug, TEN)).toMatchObject({ free: 1, mine: false, time: '10:00' });
    const booked = await bookAs(t, slug, '9210000002');
    expect(booked.statusCode).toBe(201);
    expect(booked.json()).toMatchObject({ startsAt: TEN, status: 'active', canCancel: true, calendar: { slug } });
    expect(await slotAt(slug, TEN)).toMatchObject({ free: 0, mine: false });
    expect(await slotAt(slug, TEN, sessionOf(booked))).toMatchObject({ mine: true });
  });

  it('a signed-in client books without contact, and without a session contact is required', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const cookies = sessionOf(await bookAs(t, slug, '9210000002'));
    const url = `/api/public/${slug}/bookings`;
    const own = await t.app.inject({ method: 'POST', url, cookies, payload: { startsAt: ELEVEN } });
    expect(own.statusCode).toBe(201);
    const stranger = await t.app.inject({ method: 'POST', url, payload: { startsAt: ELEVEN } });
    expect(stranger.json()).toMatchObject({ error: { code: 'unauthorized' } });
  });

  it('a group of three takes three people and refuses the fourth', async () => {
    const { slug } = await registerOwner(t, '9210000001', { ...INDIVIDUAL, format: 'group', capacity: 3 });
    for (const phone of ['9210000002', '9210000003', '9210000004']) expect((await bookAs(t, slug, phone)).statusCode).toBe(201);
    const fourth = await bookAs(t, slug, '9210000005');
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json()).toMatchObject({ error: { code: 'slot_full' } });
  });

  it('an individual hour refuses the second person', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    await bookAs(t, slug, '9210000002');
    const second = await bookAs(t, slug, '9210000003');
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ error: { code: 'slot_full' } });
  });

  it('the same person cannot take the same hour twice', async () => {
    const { slug } = await registerOwner(t, '9210000001', { ...INDIVIDUAL, format: 'group', capacity: 3 });
    await bookAs(t, slug, '9210000002');
    const again = await bookAs(t, slug, '+7 (921) 000-00-02');
    expect(again.json()).toMatchObject({ error: { code: 'already_booked' } });
  });

  it('the client sees both owners, cancels one and another person takes the place; a foreign booking is 404', async () => {
    const first = await registerOwner(t, '9210000001');
    const second = await registerOwner(t, '9210000002');
    const booked = await bookAs(t, first.slug, '9210000003');
    const cookies = sessionOf(booked);
    await bookAs(t, second.slug, '9210000003', ELEVEN);
    expect((await myList(cookies)).map((item) => item.calendar.slug)).toEqual([first.slug, second.slug]);
    const { id } = booked.json<ClientBooking>();
    const stranger = sessionOf(await bookAs(t, first.slug, '9210000004', ELEVEN));
    expect((await cancelAs(stranger, id)).statusCode).toBe(404);
    expect((await cancelAs(cookies, id)).json()).toMatchObject({ status: 'cancelled', canCancel: false });
    expect(await slotAt(first.slug, TEN)).toMatchObject({ free: 1 });
    expect((await bookAs(t, first.slug, '9210000004')).statusCode).toBe(201);
  });

  it('cancelling twice gives the same answer and one event', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const booked = await bookAs(t, slug, '9210000002');
    const cookies = sessionOf(booked);
    const { id } = booked.json<ClientBooking>();
    const once = await cancelAs(cookies, id);
    const twice = await cancelAs(cookies, id);
    expect(twice.statusCode).toBe(200);
    expect(twice.json()).toEqual(once.json());
    expect(countRows(t, 'webhook_outbox')).toBe(2);
  });

  it('cancelling after the start is too late', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const booked = await bookAs(t, slug, '9210000002');
    t.clock.now = Date.parse(TEN);
    const response = await cancelAs(sessionOf(booked), booked.json<ClientBooking>().id);
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: { code: 'too_late' } });
  });

  it('upcoming bookings go first by time, then all the rest newest first', async () => {
    const { slug } = await registerOwner(t, '9210000001');
    const booked = await bookAs(t, slug, '9210000002', ELEVEN);
    const cookies = sessionOf(booked);
    await bookAs(t, slug, '9210000002', TEN);
    const insert = t.db.prepare(
      `INSERT INTO bookings (id, calendar_id, client_id, client_first_name, client_last_name, starts_at, seat_no, status, created_at)
       SELECT ?, calendar_id, client_id, client_first_name, client_last_name, ?, 1, 'cancelled', 0 FROM bookings LIMIT 1`,
    );
    for (let index = 0; index < 60; index += 1) insert.run(`old${index}`, Date.parse(TEN) + (index + 2) * 3_600_000);
    const list = await myList(cookies);
    expect(list).toHaveLength(62);
    expect(list.slice(0, 3).map((item) => item.id)).toEqual([expect.any(String), booked.json<ClientBooking>().id, 'old59']);
    expect(list[0]?.startsAt).toBe(TEN);
    expect(list.at(-1)?.id).toBe('old0');
  });

  it.each([
    ['a Saturday', '2027-01-16T07:00:00.000Z'],
    ['after the working day', '2027-01-11T16:00:00.000Z'],
    ['in the past', '2027-01-08T07:00:00.000Z'],
    ['beyond 14 days', '2027-01-25T07:00:00.000Z'],
    ['off by 30 minutes', '2027-01-11T07:30:00.000Z'],
  ])('an hour %s cannot be booked', async (_label, startsAt) => {
    const { slug } = await registerOwner(t, '9210000001');
    const response = await bookAs(t, slug, '9210000002', startsAt);
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ error: { code: 'slot_unavailable' } });
  });

  it('after a shift by half an hour the overlapping hour shows no place', async () => {
    const { cookies, slug } = await registerOwner(t, '9210000001');
    await bookAs(t, slug, '9210000002', ELEVEN);
    const workingDays = INDIVIDUAL.workingDays.map((day) => ({ ...day, startMinute: 630 }));
    await saveWeek(t, cookies, { ...INDIVIDUAL, workingDays });
    expect(await slotAt(slug, '2027-01-11T07:30:00.000Z')).toMatchObject({ free: 0 });
    expect(await slotAt(slug, '2027-01-11T08:30:00.000Z')).toMatchObject({ free: 0 });
    expect(await slotAt(slug, '2027-01-11T09:30:00.000Z')).toMatchObject({ free: 1 });
    const response = await bookAs(t, slug, '9210000003', '2027-01-11T07:30:00.000Z');
    expect(response.json()).toMatchObject({ error: { code: 'slot_full' } });
  });

  it('after a shift by half an hour the same person cannot take the overlapping hour of a group', async () => {
    const group = { ...INDIVIDUAL, format: 'group' as const, capacity: 3 };
    const { cookies, slug } = await registerOwner(t, '9210000001', group);
    const client = sessionOf(await bookAs(t, slug, '9210000002', ELEVEN));
    const workingDays = group.workingDays.map((day) => ({ ...day, startMinute: 630 }));
    await saveWeek(t, cookies, { ...group, workingDays });
    const again = await bookAs(t, slug, '9210000002', '2027-01-11T08:30:00.000Z');
    expect(again.json()).toMatchObject({ error: { code: 'already_booked' } });
    const page = await t.app.inject({ url: `/api/public/${slug}`, cookies: client });
    const mine = page.json<PublicCalendar>().days[0]?.slots.filter((slot) => slot.mine);
    expect(mine?.map((slot) => slot.time)).toEqual(['10:30', '11:30']);
  });

  it('an owner without a business name books elsewhere and the calendar keeps its title', async () => {
    const own = await registerOwner(t, '9210000001');
    const other = await registerOwner(t, '9210000002');
    const payload = { startsAt: TEN, contact: contactOf('9210000001', 'Оля') };
    const booked = await t.app.inject({ method: 'POST', url: `/api/public/${other.slug}/bookings`, payload });
    expect(booked.statusCode).toBe(201);
    const page = await t.app.inject({ url: `/api/public/${own.slug}` });
    expect(page.json<PublicCalendar>().title).toBe('Ольга Смирнова');
  });

  it.each([
    ['a wrong code', { code: '1111' }, 'wrong_code'],
    ['a full hour', {}, 'slot_full'],
    ['an empty name', { firstName: ' ' }, 'invalid_input'],
    ['a broken phone', { phone: '12' }, 'invalid_phone'],
  ])('a booking refused for %s leaves no person, session or event', async (_label, extra, code) => {
    const { slug } = await registerOwner(t, '9210000001');
    await bookAs(t, slug, '9210000002');
    const counts = () => (['people', 'sessions', 'webhook_outbox'] as const).map((table) => countRows(t, table));
    const before = counts();
    const payload = { startsAt: TEN, contact: { ...contactOf('9210000003'), ...extra } };
    const response = await t.app.inject({ method: 'POST', url: `/api/public/${slug}/bookings`, payload });
    expect(response.json()).toMatchObject({ error: { code } });
    expect(response.cookies).toEqual([]);
    expect(counts()).toEqual(before);
  });
});
