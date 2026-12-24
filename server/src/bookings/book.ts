import { randomUUID } from 'node:crypto';
import { isBookable, SLOT_MS } from '../calendars/slots.ts';
import type { Calendar } from '../calendars/store.ts';
import { findCalendarBySlug } from '../calendars/store.ts';
import { type Db, writeTransaction } from '../db/open.ts';
import { AppError } from '../lib/errors.ts';
import { enqueueBookingEvent } from '../webhooks/outbox.ts';

export interface BookingClient {
  id: string;
  firstName: string;
  lastName: string;
}

/** Active bookings that share any minute with this hour. They differ from the hour itself after a schedule shift. */
const OVERLAPPING = `
  SELECT COUNT(*) AS taken FROM bookings
  WHERE calendar_id = ? AND status = 'active' AND starts_at > ? AND starts_at < ?`;

const ALREADY_BOOKED = `
  SELECT 1 FROM bookings
  WHERE calendar_id = ? AND client_id = ? AND status = 'active' AND starts_at > ? AND starts_at < ?`;

const TAKEN_SEATS = `
  SELECT seat_no AS seat FROM bookings
  WHERE calendar_id = ? AND starts_at = ? AND status = 'active' ORDER BY seat_no`;

export function takenPlaces(db: Db, calendarId: string, startsAt: number): number {
  const row = db.prepare<[string, number, number], { taken: number }>(OVERLAPPING).get(calendarId, startsAt - SLOT_MS, startsAt + SLOT_MS);
  return row?.taken ?? 0;
}

function lowestFreeSeat(db: Db, calendarId: string, startsAt: number): number {
  const seats = db.prepare<[string, number], { seat: number }>(TAKEN_SEATS).all(calendarId, startsAt);
  const gap = seats.findIndex((row, index) => row.seat !== index + 1);
  return gap === -1 ? seats.length + 1 : gap + 1;
}

function assertPlaceIsFree(db: Db, calendar: Calendar, clientId: string, startsAt: number, now: number): void {
  if (!isBookable(startsAt, calendar.workingDays, calendar.timezone, now)) {
    throw new AppError('slot_unavailable', 'Это время уже недоступно. Выберите другое.');
  }
  if (db.prepare(ALREADY_BOOKED).get(calendar.id, clientId, startsAt - SLOT_MS, startsAt + SLOT_MS)) {
    throw new AppError('already_booked', 'Вы уже записаны на это время.');
  }
  if (takenPlaces(db, calendar.id, startsAt) >= calendar.capacity) {
    throw new AppError('slot_full', 'Последнее место только что заняли. Выберите другое время.');
  }
}

/**
 * Checks and writes under one write lock, so parallel requests, even from different processes, go one by one.
 * `resolveClient` runs inside the same transaction: a refused booking leaves no new person behind.
 */
export function book(db: Db, slug: string, startsAt: number, now: number, resolveClient: () => BookingClient): string {
  return writeTransaction(db, () => {
    const calendar = findCalendarBySlug(db, slug);
    if (!calendar) throw new AppError('not_found', 'Такого календаря нет. Проверьте ссылку.');
    const client = resolveClient();
    assertPlaceIsFree(db, calendar, client.id, startsAt, now);
    const id = randomUUID();
    db.prepare(
      `INSERT INTO bookings (id, calendar_id, client_id, client_first_name, client_last_name, starts_at, seat_no, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    ).run(id, calendar.id, client.id, client.firstName, client.lastName, startsAt, lowestFreeSeat(db, calendar.id, startsAt), now);
    enqueueBookingEvent(db, 'booking.created', id, now);
    return id;
  });
}

interface OwnBooking {
  startsAt: number;
  status: 'active' | 'cancelled';
}

/** A repeated cancellation is not an error and sends no second event. */
export function cancel(db: Db, bookingId: string, clientId: string, now: number): void {
  writeTransaction(db, () => {
    const booking = db
      .prepare<[string, string], OwnBooking>('SELECT starts_at AS startsAt, status FROM bookings WHERE id = ? AND client_id = ?')
      .get(bookingId, clientId);
    if (!booking) throw new AppError('not_found', 'Такой записи нет.');
    if (booking.status === 'cancelled') return;
    if (booking.startsAt <= now) throw new AppError('too_late', 'Занятие уже началось, отменить запись нельзя.');
    db.prepare(`UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ?`).run(now, bookingId);
    enqueueBookingEvent(db, 'booking.cancelled', bookingId, now);
  });
}
