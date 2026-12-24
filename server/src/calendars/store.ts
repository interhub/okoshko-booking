import { randomInt, randomUUID } from 'node:crypto';
import type { BookingFormat, OwnCalendar, ScheduleInput, WorkingDay } from '../../../shared/contract.ts';
import { type Db, writeTransaction } from '../db/open.ts';

export interface Calendar {
  id: string;
  ownerId: string;
  ownerName: string;
  slug: string | null;
  businessName: string | null;
  format: BookingFormat;
  capacity: number;
  timezone: string;
  workingDays: WorkingDay[];
}

type CalendarRow = Omit<Calendar, 'workingDays'>;

const SELECT = `
  SELECT c.id, c.owner_id AS ownerId, p.first_name || ' ' || p.last_name AS ownerName, c.slug,
         c.business_name AS businessName, c.format, c.capacity, c.timezone
  FROM calendars c JOIN people p ON p.id = c.owner_id`;

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const SLUG_LENGTH = 8;

const DEFAULT_START = 10 * 60;
const DEFAULT_END = 19 * 60;
const DEFAULT_WEEKDAYS = [1, 2, 3, 4, 5];

function newSlug(): string {
  return Array.from({ length: SLUG_LENGTH }, () => SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)]).join('');
}

function withWorkingDays(db: Db, row: CalendarRow | undefined): Calendar | null {
  if (!row) return null;
  const workingDays = db
    .prepare<[string], WorkingDay>(
      `SELECT weekday, start_minute AS startMinute, end_minute AS endMinute
       FROM working_days WHERE calendar_id = ? ORDER BY weekday`,
    )
    .all(row.id);
  return { ...row, workingDays };
}

export function findCalendarBySlug(db: Db, slug: string): Calendar | null {
  return withWorkingDays(db, db.prepare<[string], CalendarRow>(`${SELECT} WHERE c.slug = ?`).get(slug));
}

export function findCalendarByOwner(db: Db, ownerId: string): Calendar | null {
  return withWorkingDays(db, db.prepare<[string], CalendarRow>(`${SELECT} WHERE c.owner_id = ?`).get(ownerId));
}

function writeWorkingDays(db: Db, calendarId: string, workingDays: WorkingDay[]): void {
  db.prepare('DELETE FROM working_days WHERE calendar_id = ?').run(calendarId);
  const insert = db.prepare('INSERT INTO working_days (calendar_id, weekday, start_minute, end_minute) VALUES (?, ?, ?, ?)');
  for (const day of workingDays) insert.run(calendarId, day.weekday, day.startMinute, day.endMinute);
}

/** A new calendar gets a usable draft schedule. The link appears after the owner saves it. */
export function createCalendar(db: Db, ownerId: string, businessName: string | null, timezone: string, now: number): void {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO calendars (id, owner_id, slug, business_name, format, capacity, timezone, created_at)
     VALUES (?, ?, NULL, ?, 'individual', 1, ?, ?)`,
  ).run(id, ownerId, businessName, timezone, now);
  const draft = DEFAULT_WEEKDAYS.map((weekday) => ({ weekday, startMinute: DEFAULT_START, endMinute: DEFAULT_END }));
  writeWorkingDays(db, id, draft);
}

export function renameCalendar(db: Db, calendarId: string, businessName: string): void {
  db.prepare('UPDATE calendars SET business_name = ? WHERE id = ?').run(businessName, calendarId);
}

/** Existing bookings stay as they are; the new rules apply to new bookings. */
export function saveSchedule(db: Db, calendar: Calendar, schedule: ScheduleInput, slug = newSlug()): void {
  const capacity = schedule.format === 'individual' ? 1 : schedule.capacity;
  writeTransaction(db, () => {
    db.prepare('UPDATE calendars SET format = ?, capacity = ?, slug = COALESCE(slug, ?) WHERE id = ?').run(
      schedule.format,
      capacity,
      slug,
      calendar.id,
    );
    writeWorkingDays(db, calendar.id, schedule.workingDays);
  });
}

export function titleOf(calendar: Calendar): string {
  return calendar.businessName ?? calendar.ownerName;
}

export function toOwnCalendar(calendar: Calendar): OwnCalendar {
  const { slug, businessName, format, capacity, timezone, workingDays } = calendar;
  return { slug, title: titleOf(calendar), businessName, format, capacity, timezone, workingDays };
}
