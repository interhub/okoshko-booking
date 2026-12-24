import { describe, expect, it } from 'vitest';
import { findPersonByPhone, savePerson } from '../src/auth/people.ts';
import { book, cancel } from '../src/bookings/book.ts';
import { type Db, openDatabase } from '../src/db/open.ts';
import { seedDemo } from '../src/demo/seed.ts';

const TODAY = [4, 2, 6, 3];
const FROM_TOMORROW = [8, 7, 3, 5, 2, 6, 4, 1, 5];

// Monday noon in Moscow.
const NOW = Date.parse('2026-03-02T09:00:00Z');
const DAY = 24 * 3_600_000;
const TABLES = ['people', 'calendars', 'working_days', 'bookings', 'webhook_outbox'];
const ANNA = '+79000000010';

const dump = (db: Db) => TABLES.map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
const counts = (db: Db) => dump(db).map((rows) => rows.length);

function studioHours(db: Db, now: number) {
  return db
    .prepare<[string, number], { startsAt: number; people: number; anna: number }>(
      `SELECT b.starts_at AS startsAt, COUNT(*) AS people, SUM(p.phone = ?) AS anna
       FROM bookings b JOIN calendars c ON c.id = b.calendar_id JOIN people p ON p.id = b.client_id
       WHERE c.slug = 'polden-bachata' AND b.status = 'active' AND b.starts_at > ?
       GROUP BY b.starts_at ORDER BY b.starts_at`,
    )
    .all(ANNA, now);
}

function annaBooking(db: Db, slug: string) {
  return db
    .prepare<[string, string], { id: string; clientId: string; startsAt: number }>(
      `SELECT b.id, b.client_id AS clientId, b.starts_at AS startsAt
       FROM bookings b JOIN calendars c ON c.id = b.calendar_id JOIN people p ON p.id = b.client_id
       WHERE c.slug = ? AND p.phone = ? AND b.status = 'active'`,
    )
    .all(slug, ANNA);
}

function seeded(): Db {
  const db = openDatabase(':memory:');
  seedDemo(db, NOW, true);
  return db;
}

describe('seedDemo', () => {
  it('fills tomorrow of the studio and books the demo client with every owner', () => {
    const db = seeded();
    const hours = studioHours(db, NOW);
    expect(hours.map((hour) => [hour.people, hour.anna])).toEqual(
      [...TODAY, ...FROM_TOMORROW].map((people) => [people, people === 7 ? 1 : 0]),
    );
    expect(hours[TODAY.length]?.startsAt).toBe(Date.parse('2026-03-03T14:00:00Z'));
    expect(annaBooking(db, 'oleg-vokal')).toHaveLength(1);
    expect(annaBooking(db, 'renata-kim')).toHaveLength(1);
    expect(counts(db).slice(0, 2)).toEqual([14, 3]);
    expect(db.prepare(`SELECT business_name AS name FROM calendars WHERE slug = 'polden-bachata'`).get()).toEqual({
      name: 'Студия «Полдень»',
    });
  });

  it('twice in a row changes nothing, seven days later adds new bookings', () => {
    const db = seeded();
    const first = dump(db);
    seedDemo(db, NOW, true);
    expect(dump(db)).toEqual(first);
    const later = NOW + 7 * DAY;
    seedDemo(db, later, true);
    expect(counts(db)[3]).toBeGreaterThan(first[3]?.length ?? 0);
    expect(studioHours(db, later).map((hour) => hour.people)).toEqual([...TODAY, ...FROM_TOMORROW]);
  });

  it('every day for two weeks keeps the nearest hour full without the demo client', () => {
    const db = seeded();
    for (let day = 1; day <= 14; day += 1) {
      const now = NOW + day * DAY;
      seedDemo(db, now, true);
      // 21:00 UTC of this date is the start of tomorrow in Moscow.
      const tomorrow = Math.floor(now / DAY) * DAY + 21 * 3_600_000;
      const nearest = studioHours(db, now).find((hour) => hour.startsAt >= tomorrow);
      expect([nearest?.people, nearest?.anna]).toEqual([8, 0]);
    }
  });

  it('survives a cancellation by the demo client and places taken by strangers', () => {
    const db = seeded();
    const [vocal] = annaBooking(db, 'oleg-vokal');
    if (!vocal) throw new Error('no booking');
    cancel(db, vocal.id, vocal.clientId, NOW);
    const stranger = savePerson(db, { firstName: 'Иван', lastName: 'Петров', phone: '+79215550000' }, NOW);
    book(db, 'oleg-vokal', vocal.startsAt, NOW, () => ({ id: stranger, firstName: 'Иван', lastName: 'Петров' }));
    seedDemo(db, NOW, true);
    const [moved] = annaBooking(db, 'oleg-vokal');
    expect(moved?.startsAt).toBeGreaterThan(vocal.startsAt);
  });

  it('sends nothing about invented people to a real external system', () => {
    const db = openDatabase(':memory:');
    seedDemo(db, NOW, false);
    expect(counts(db)[3]).toBeGreaterThan(0);
    expect(counts(db)[4]).toBe(0);
    const person = savePerson(db, { firstName: 'Иван', lastName: 'Петров', phone: '+79215550000' }, NOW);
    book(db, 'polden-bachata', Date.parse('2026-03-14T08:00:00Z'), NOW, () => ({ id: person, firstName: 'Иван', lastName: 'Петров' }));
    seedDemo(db, NOW, false);
    expect(counts(db)[4]).toBe(1);
  });

  it('never books the demo client into two calendars at the same time', () => {
    const db = openDatabase(':memory:');
    const overlaps = () =>
      db
        .prepare<[string, number], { total: number }>(
          `SELECT COUNT(*) AS total FROM bookings a
           JOIN bookings b ON b.client_id = a.client_id AND b.calendar_id > a.calendar_id
           JOIN people p ON p.id = a.client_id
           WHERE p.phone = ? AND a.status = 'active' AND b.status = 'active' AND ABS(a.starts_at - b.starts_at) < ?`,
        )
        .get(ANNA, 3_600_000);
    // Friday, 09:00 and 12:30 in Moscow, then Saturday 12:30.
    for (const moment of ['2026-12-25T06:00:00Z', '2026-12-25T09:30:00Z', '2026-12-26T09:30:00Z']) {
      seedDemo(db, Date.parse(moment), true);
      expect(overlaps()).toEqual({ total: 0 });
    }
    expect(annaBooking(db, 'oleg-vokal').length).toBeGreaterThan(0);
  });

  it('keeps the demo client out of a studio hour that overlaps her own booking', () => {
    const source = seeded();
    const [studio] = studioHours(source, NOW).filter((hour) => hour.anna === 1);
    const db = openDatabase(':memory:');
    seedDemo(db, NOW - 30 * DAY, true);
    const anna = findPersonByPhone(db, ANNA);
    if (!studio || !anna) throw new Error('no studio hour or client');
    book(db, 'oleg-vokal', studio.startsAt - DAY, studio.startsAt - 2 * DAY, () => anna);
    db.prepare(`UPDATE bookings SET starts_at = ? WHERE client_id = ? AND starts_at = ?`).run(
      studio.startsAt,
      anna.id,
      studio.startsAt - DAY,
    );
    seedDemo(db, NOW, true);
    expect(studioHours(db, NOW).find((hour) => hour.startsAt === studio.startsAt)).toMatchObject({ people: 7, anna: 0 });
  });

  it('names a demo booking after the stored person', () => {
    const db = openDatabase(':memory:');
    savePerson(db, { firstName: 'Анюта', lastName: 'Соколова', phone: ANNA }, NOW);
    seedDemo(db, NOW, true);
    const names = db
      .prepare(
        `SELECT DISTINCT b.client_first_name AS name FROM bookings b JOIN people p ON p.id = b.client_id WHERE p.phone = ?`,
      )
      .all(ANNA);
    expect(names).toEqual([{ name: 'Анюта' }]);
  });

  it('leaves real people, their bookings and a changed demo calendar as they are', () => {
    const db = seeded();
    savePerson(db, { firstName: 'Анюта', lastName: 'Соколова', phone: ANNA }, NOW);
    db.prepare(`UPDATE calendars SET capacity = 4 WHERE slug = 'polden-bachata'`).run();
    const later = NOW + 7 * DAY;
    seedDemo(db, later, true);
    expect(db.prepare('SELECT first_name AS name FROM people WHERE phone = ?').get(ANNA)).toEqual({ name: 'Анюта' });
    expect(db.prepare(`SELECT capacity FROM calendars WHERE slug = 'polden-bachata'`).get()).toEqual({ capacity: 4 });
    expect(studioHours(db, later).map((hour) => hour.people)).toEqual(
      [...TODAY, ...FROM_TOMORROW].map((people) => Math.min(people, 4)),
    );
  });
});
