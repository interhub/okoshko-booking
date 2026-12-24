import { randomUUID } from 'node:crypto';
import type { BookingFormat, WebhookDelivery, WebhookPayload } from '../../../shared/contract.ts';
import { SLOT_MS } from '../calendars/slots.ts';
import { type Db, writeTransaction } from '../db/open.ts';

/** With the pauses below it is about 70 minutes of retries. */
export const MAX_ATTEMPTS = 12;
/** Another process may take the event again if this one dies while sending. */
const LEASE_MS = 30_000;
const FIRST_RETRY_MS = 2_000;

interface EventSource {
  calendarId: string;
  startsAt: number;
  timezone: string;
  format: BookingFormat;
  slug: string;
  title: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export interface DueEvent {
  eventId: string;
  payload: string;
  attempts: number;
}

const EVENT_SOURCE = `
  SELECT b.calendar_id AS calendarId, b.starts_at AS startsAt, c.timezone, c.format, c.slug,
         COALESCE(c.business_name, o.first_name || ' ' || o.last_name) AS title,
         b.client_first_name AS firstName, b.client_last_name AS lastName, p.phone
  FROM bookings b
  JOIN calendars c ON c.id = b.calendar_id
  JOIN people o ON o.id = c.owner_id
  JOIN people p ON p.id = b.client_id
  WHERE b.id = ?`;

/** An event waits while an earlier event of the same booking is being retried: a cancellation never overtakes the booking. */
const NEXT_DUE = `
  SELECT event_id AS eventId, payload, attempts FROM webhook_outbox AS event
  WHERE status = 'pending' AND next_attempt_at <= ?
    AND NOT EXISTS (
      SELECT 1 FROM webhook_outbox AS earlier
      WHERE earlier.booking_id = event.booking_id AND earlier.status = 'pending' AND earlier.seq < event.seq)
  ORDER BY seq LIMIT 1`;

/** Call inside the transaction of the booking: the booking and its event are saved together or not at all. */
export function enqueueBookingEvent(db: Db, type: WebhookPayload['type'], bookingId: string, now: number): void {
  const source = db.prepare<[string], EventSource>(EVENT_SOURCE).get(bookingId);
  if (!source) throw new Error(`Booking ${bookingId} is missing`);
  const { calendarId, startsAt, timezone, format, slug, title, firstName, lastName, phone } = source;
  const payload: WebhookPayload = {
    id: randomUUID(),
    type,
    createdAt: new Date(now).toISOString(),
    data: {
      bookingId,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(startsAt + SLOT_MS).toISOString(),
      timezone,
      format,
      calendar: { slug, title },
      client: { firstName, lastName, phone },
    },
  };
  db.prepare(
    `INSERT INTO webhook_outbox (event_id, calendar_id, booking_id, payload, next_attempt_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(payload.id, calendarId, bookingId, JSON.stringify(payload), now, now);
}

export function lastEventSeq(db: Db): number {
  return db.prepare<[], { seq: number }>('SELECT COALESCE(MAX(seq), 0) AS seq FROM webhook_outbox').get()?.seq ?? 0;
}

export function dropEventsAfter(db: Db, seq: number): void {
  db.prepare('DELETE FROM webhook_outbox WHERE seq > ?').run(seq);
}

/** Takes one due event and hides it from other processes for the time of sending. */
export function claimDueEvent(db: Db, now: number): DueEvent | null {
  return writeTransaction(db, () => {
    const event = db.prepare<[number], DueEvent>(NEXT_DUE).get(now);
    if (!event) return null;
    db.prepare('UPDATE webhook_outbox SET next_attempt_at = ?, attempts = attempts + 1 WHERE event_id = ?').run(
      now + LEASE_MS,
      event.eventId,
    );
    return { ...event, attempts: event.attempts + 1 };
  });
}

export function markDelivered(db: Db, eventId: string): void {
  db.prepare(`UPDATE webhook_outbox SET status = 'delivered', last_error = NULL WHERE event_id = ?`).run(eventId);
}

/** Pauses grow twice each time: 2, 4, 8 seconds and up to 34 minutes. After the last attempt the event stays as failed. */
export function markRefused(db: Db, event: DueEvent, reason: string, now: number): void {
  const status = event.attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
  const nextAttemptAt = now + FIRST_RETRY_MS * 2 ** (event.attempts - 1);
  db.prepare('UPDATE webhook_outbox SET status = ?, last_error = ?, next_attempt_at = ? WHERE event_id = ?').run(
    status,
    reason,
    nextAttemptAt,
    event.eventId,
  );
}

interface DeliveryRow {
  eventId: string;
  payload: string;
  status: WebhookDelivery['status'];
  attempts: number;
  lastError: string | null;
}

export function recentDeliveries(db: Db, calendarId: string, limit: number): WebhookDelivery[] {
  const rows = db
    .prepare<[string, number], DeliveryRow>(
      `SELECT event_id AS eventId, payload, status, attempts, last_error AS lastError
       FROM webhook_outbox WHERE calendar_id = ? ORDER BY status = 'failed' DESC, seq DESC LIMIT ?`,
    )
    .all(calendarId, limit);
  return rows.map((row) => {
    const payload = JSON.parse(row.payload) as WebhookPayload;
    return { ...row, payload, type: payload.type, createdAt: payload.createdAt };
  });
}
