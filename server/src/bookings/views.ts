import type { AdminBooking, ClientBooking, PublicCalendar } from '../../../shared/contract.ts';
import { localParts, SLOT_MS, upcomingDays } from '../calendars/slots.ts';
import { type Calendar, titleOf } from '../calendars/store.ts';
import type { Db } from '../db/open.ts';

const CLIENT_LIST_LIMIT = 50;

interface ClientRow {
  id: string;
  startsAt: number;
  status: ClientBooking['status'];
  slug: string;
  timezone: string;
  title: string;
  ownerName: string;
}

const CLIENT_BOOKINGS = `
  SELECT b.id, b.starts_at AS startsAt, b.status, c.slug, c.timezone,
         COALESCE(c.business_name, o.first_name || ' ' || o.last_name) AS title,
         o.first_name || ' ' || o.last_name AS ownerName
  FROM bookings b
  JOIN calendars c ON c.id = b.calendar_id
  JOIN people o ON o.id = c.owner_id
  WHERE b.client_id = ?`;

/** Upcoming active bookings first, nearest on top; then everything else, newest on top. */
const CLIENT_ORDER = `
  ORDER BY (b.status = 'active' AND b.starts_at > ?) DESC,
           CASE WHEN b.status = 'active' AND b.starts_at > ? THEN b.starts_at END,
           b.starts_at DESC
  LIMIT ?`;

function toClientBooking(row: ClientRow, now: number): ClientBooking {
  const { id, startsAt, status, slug, timezone, title, ownerName } = row;
  return {
    id,
    startsAt: new Date(startsAt).toISOString(),
    ...localParts(startsAt, timezone),
    timezone,
    status,
    canCancel: status === 'active' && startsAt > now,
    calendar: { slug, title, ownerName },
  };
}

export function listClientBookings(db: Db, clientId: string, now: number): ClientBooking[] {
  return db
    .prepare<[string, number, number, number], ClientRow>(`${CLIENT_BOOKINGS} ${CLIENT_ORDER}`)
    .all(clientId, now, now, CLIENT_LIST_LIMIT)
    .map((row) => toClientBooking(row, now));
}

/** Call with the id of a booking that is known to belong to this client. */
export function readClientBooking(db: Db, clientId: string, bookingId: string, now: number): ClientBooking {
  const row = db.prepare<[string, string], ClientRow>(`${CLIENT_BOOKINGS} AND b.id = ?`).get(clientId, bookingId);
  if (!row) throw new Error(`Booking ${bookingId} is missing`);
  return toClientBooking(row, now);
}

interface AdminRow {
  id: string;
  startsAt: number;
  firstName: string;
  lastName: string;
  phone: string;
}

export function listAdminBookings(db: Db, calendar: Calendar, now: number): AdminBooking[] {
  const rows = db
    .prepare<[string, number], AdminRow>(
      `SELECT b.id, b.starts_at AS startsAt, p.first_name AS firstName, p.last_name AS lastName, p.phone
       FROM bookings b JOIN people p ON p.id = b.client_id
       WHERE b.calendar_id = ? AND b.status = 'active' AND b.starts_at > ?
       ORDER BY b.starts_at, b.seat_no`,
    )
    .all(calendar.id, now - SLOT_MS);
  return rows.map(({ id, startsAt, ...client }) => ({
    id,
    startsAt: new Date(startsAt).toISOString(),
    ...localParts(startsAt, calendar.timezone),
    client,
  }));
}

interface TakenStart {
  startsAt: number;
  taken: number;
  mine: number;
}

/** One query for the whole window. A place is taken by every booking that overlaps the hour, as in `takenPlaces`. */
export function describePublicCalendar(db: Db, calendar: Calendar, slug: string, clientId: string | null, now: number): PublicCalendar {
  const days = upcomingDays(calendar.workingDays, calendar.timezone, now);
  const starts = days.flatMap((day) => day.slots.map((slot) => slot.startsAt));
  const booked = db
    .prepare<[string | null, string, number, number], TakenStart>(
      `SELECT starts_at AS startsAt, COUNT(*) AS taken, COUNT(CASE WHEN client_id = ? THEN 1 END) AS mine
       FROM bookings WHERE calendar_id = ? AND status = 'active' AND starts_at > ? AND starts_at < ?
       GROUP BY starts_at`,
    )
    .all(clientId, calendar.id, (starts[0] ?? now) - SLOT_MS, (starts.at(-1) ?? now) + SLOT_MS);
  const takenAt = (startsAt: number): number =>
    booked.filter((row) => Math.abs(row.startsAt - startsAt) < SLOT_MS).reduce((sum, row) => sum + row.taken, 0);
  const own = new Set(booked.filter((row) => row.mine > 0).map((row) => row.startsAt));
  return {
    slug,
    title: titleOf(calendar),
    ownerName: calendar.ownerName,
    format: calendar.format,
    capacity: calendar.capacity,
    timezone: calendar.timezone,
    days: days.map(({ date, slots }) => ({
      date,
      slots: slots.map(({ startsAt, time }) => ({
        startsAt: new Date(startsAt).toISOString(),
        time,
        free: Math.max(0, calendar.capacity - takenAt(startsAt)),
        mine: own.has(startsAt),
      })),
    })),
  };
}
