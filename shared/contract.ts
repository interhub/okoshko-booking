import { z } from 'zod';

export const SLOT_MINUTES = 60;
export const MAX_GROUP = 100;
const MINUTES_IN_DAY = 24 * 60;
const HALF_HOUR = 30;

const name = z.string().trim().min(1).max(60);
const phone = z.string().trim().min(1).max(30);
const code = z.string().trim().min(1).max(10);
const minute = z.number().int().min(0).max(MINUTES_IN_DAY).multipleOf(HALF_HOUR);

export const requestCodeSchema = z.object({ phone });
export const loginSchema = z.object({ phone, code });

export const registerSchema = z.object({
  firstName: name,
  lastName: name,
  phone,
  code,
  businessName: z.string().trim().max(80).optional(),
  timezone: z.string().min(1).max(60),
});

export const workingDaySchema = z
  .object({ weekday: z.number().int().min(1).max(7), startMinute: minute, endMinute: minute })
  .refine((day) => day.endMinute - day.startMinute >= SLOT_MINUTES, { message: 'Рабочий день должен длиться не меньше часа' });

export const scheduleSchema = z
  .object({
    format: z.enum(['individual', 'group']),
    capacity: z.number().int().min(1).max(MAX_GROUP),
    workingDays: z.array(workingDaySchema).min(1, 'Выберите хотя бы один рабочий день').max(7),
  })
  .refine((schedule) => new Set(schedule.workingDays.map((day) => day.weekday)).size === schedule.workingDays.length, {
    message: 'День недели указан дважды',
  })
  .refine((schedule) => schedule.format === 'individual' || schedule.capacity >= 2, {
    message: 'В группе должно быть не меньше двух мест',
  });

/** A signed-in client sends only `startsAt`; a new client also sends the contact and the code. */
export const bookSchema = z.object({
  startsAt: z.iso.datetime(),
  contact: z.object({ firstName: name, lastName: name, phone, code }).optional(),
});

export type RequestCodeInput = z.infer<typeof requestCodeSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type WorkingDay = z.infer<typeof workingDaySchema>;
export type ScheduleInput = z.infer<typeof scheduleSchema>;
export type BookInput = z.infer<typeof bookSchema>;
export type BookingFormat = ScheduleInput['format'];

export interface Person {
  firstName: string;
  lastName: string;
  phone: string;
}

/** The calendar as its administrator sees it. `slug` appears after the first saved schedule. */
export interface OwnCalendar {
  slug: string | null;
  title: string;
  businessName: string | null;
  format: BookingFormat;
  capacity: number;
  timezone: string;
  workingDays: WorkingDay[];
}

export interface Me {
  person: Person | null;
  calendar: OwnCalendar | null;
}

export interface Slot {
  /** UTC moment, the id of the slot in requests. */
  startsAt: string;
  /** Local time of the calendar, HH:mm. */
  time: string;
  free: number;
  /** The signed-in client already has an active booking here. */
  mine: boolean;
}

export interface CalendarDay {
  /** Local date of the calendar, YYYY-MM-DD. */
  date: string;
  slots: Slot[];
}

export interface PublicCalendar {
  slug: string;
  title: string;
  ownerName: string;
  format: BookingFormat;
  capacity: number;
  timezone: string;
  days: CalendarDay[];
}

export interface ClientBooking {
  id: string;
  startsAt: string;
  date: string;
  time: string;
  timezone: string;
  status: 'active' | 'cancelled';
  /** False after the start of the hour. */
  canCancel: boolean;
  calendar: { slug: string; title: string; ownerName: string };
}

export interface AdminBooking {
  id: string;
  startsAt: string;
  date: string;
  time: string;
  client: Person;
}

export interface WebhookPayload {
  id: string;
  type: 'booking.created' | 'booking.cancelled';
  createdAt: string;
  data: {
    bookingId: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
    format: BookingFormat;
    calendar: { slug: string; title: string };
    client: Person;
  };
}

export interface WebhookDelivery {
  eventId: string;
  type: WebhookPayload['type'];
  createdAt: string;
  status: 'pending' | 'delivered' | 'failed';
  attempts: number;
  lastError: string | null;
  payload: WebhookPayload;
}

export type ErrorCode =
  | 'invalid_input'
  | 'invalid_phone'
  | 'wrong_code'
  | 'unknown_phone'
  | 'unauthorized'
  | 'not_found'
  | 'slot_unavailable'
  | 'slot_full'
  | 'already_booked'
  | 'too_late'
  | 'internal';

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}
