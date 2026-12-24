import { DateTime } from 'luxon';
import type { Person, ScheduleInput } from '../../../shared/contract.ts';
import { findPersonById, findPersonByPhone, savePerson, type StoredPerson } from '../auth/people.ts';
import { book, takenPlaces } from '../bookings/book.ts';
import { SLOT_MS, upcomingDays } from '../calendars/slots.ts';
import { type Calendar, createCalendar, findCalendarByOwner, saveSchedule } from '../calendars/store.ts';
import { type Db, writeTransaction } from '../db/open.ts';
import { AppError } from '../lib/errors.ts';
import { dropEventsAfter, lastEventSeq } from '../webhooks/outbox.ts';

const TIMEZONE = 'Europe/Moscow';
const GROUP_PLACES = 8;
const ALMOST_FULL = GROUP_PLACES - 1;
/** People in the hours after the full and the almost full one. */
const OTHER_HOURS = [3, 5, 2, 6, 4, 1, 5];
/** People in the hours that are left today, so the first day on the page is not empty. */
const TODAY_HOURS = [4, 2, 6, 3];
const SKIPPED_REFUSALS = new Set(['slot_full', 'already_booked', 'slot_unavailable']);

interface DemoOwner {
  person: Person;
  businessName: string | null;
  slug: string;
  schedule: ScheduleInput;
}

function week(weekdays: number[], fromHour: number, toHour: number): ScheduleInput['workingDays'] {
  return weekdays.map((weekday) => ({ weekday, startMinute: fromHour * 60, endMinute: toHour * 60 }));
}

const STUDIO: DemoOwner = {
  person: { firstName: 'Марина', lastName: 'Лебедева', phone: '+79000000001' },
  businessName: 'Студия «Полдень»',
  slug: 'polden-bachata',
  schedule: { format: 'group', capacity: GROUP_PLACES, workingDays: [...week([1, 2, 3, 4, 5], 17, 21), ...week([6], 11, 15)] },
};

const TEACHERS: DemoOwner[] = [
  {
    person: { firstName: 'Олег', lastName: 'Дроздов', phone: '+79000000002' },
    businessName: 'Вокал с Олегом Дроздовым',
    slug: 'oleg-vokal',
    schedule: { format: 'individual', capacity: 1, workingDays: week([2, 3, 4, 5, 6], 12, 18) },
  },
  {
    person: { firstName: 'Рената', lastName: 'Ким', phone: '+79000000003' },
    businessName: null,
    slug: 'renata-kim',
    schedule: { format: 'individual', capacity: 1, workingDays: week([1, 3, 5], 10, 16) },
  },
];

const DEMO_CLIENT: Person = { firstName: 'Анна', lastName: 'Соколова', phone: '+79000000010' };

const OTHER_CLIENTS: Person[] = [
  ['Дмитрий', 'Орлов'],
  ['Екатерина', 'Белова'],
  ['Сергей', 'Никитин'],
  ['Ольга', 'Захарова'],
  ['Павел', 'Григорьев'],
  ['Мария', 'Кузнецова'],
  ['Илья', 'Фёдоров'],
  ['Наталья', 'Морозова'],
  ['Артём', 'Волков'],
  ['Юлия', 'Смирнова'],
].map(([firstName = '', lastName = ''], index) => ({ firstName, lastName, phone: `+790000000${11 + index}` }));

/** A person who is already saved keeps the name they have. */
function ensurePerson(db: Db, person: Person, now: number): string {
  return findPersonByPhone(db, person.phone)?.id ?? savePerson(db, person, now);
}

/** A calendar that its owner has already saved is left as it is. */
function ensureCalendar(db: Db, owner: DemoOwner, now: number): Calendar & { slug: string } {
  const ownerId = ensurePerson(db, owner.person, now);
  if (!findCalendarByOwner(db, ownerId)) createCalendar(db, ownerId, owner.businessName, TIMEZONE, now);
  const draft = findCalendarByOwner(db, ownerId);
  if (draft && !draft.slug) saveSchedule(db, draft, owner.schedule, owner.slug);
  const calendar = findCalendarByOwner(db, ownerId);
  if (!calendar?.slug) throw new Error(`Demo calendar ${owner.slug} was not saved`);
  return { ...calendar, slug: calendar.slug };
}

/** Open hours from the start of tomorrow in the time of the calendar. */
function hoursFromTomorrow(calendar: Calendar, now: number): number[] {
  const tomorrow = DateTime.fromMillis(now, { zone: calendar.timezone }).plus({ days: 1 }).startOf('day').toMillis();
  return upcomingDays(calendar.workingDays, calendar.timezone, now)
    .flatMap((day) => day.slots.map((slot) => slot.startsAt))
    .filter((startsAt) => startsAt >= tomorrow);
}

function storedPerson(db: Db, id: string): StoredPerson {
  const person = findPersonById(db, id);
  if (!person) throw new Error(`Person ${id} is missing`);
  return person;
}

/** A person cannot attend two calendars at once, so an hour that overlaps their booking anywhere is skipped. */
function tryToBook(db: Db, slug: string, startsAt: number, now: number, clientId: string): boolean {
  const busy = db
    .prepare(`SELECT 1 FROM bookings WHERE client_id = ? AND status = 'active' AND starts_at > ? AND starts_at < ?`)
    .get(clientId, startsAt - SLOT_MS, startsAt + SLOT_MS);
  if (busy) return false;
  try {
    book(db, slug, startsAt, now, () => storedPerson(db, clientId));
    return true;
  } catch (error) {
    if (error instanceof AppError && SKIPPED_REFUSALS.has(error.code)) return false;
    throw error;
  }
}

interface HourPlan {
  people: number;
  clients: string[];
}

function fillHours(db: Db, calendar: Calendar & { slug: string }, now: number, hours: number[], plan: HourPlan[]): void {
  plan.forEach(({ people, clients }, index) => {
    const startsAt = hours[index];
    if (startsAt === undefined) return;
    for (const clientId of clients) {
      if (takenPlaces(db, calendar.id, startsAt) >= people) return;
      tryToBook(db, calendar.slug, startsAt, now, clientId);
    }
  });
}

function hoursOfToday(calendar: Calendar, now: number): number[] {
  return upcomingDays(calendar.workingDays, calendar.timezone, now)[0]?.slots.map((slot) => slot.startsAt) ?? [];
}

function topUpStudio(db: Db, now: number, annaId: string, otherIds: string[]): void {
  const calendar = ensureCalendar(db, STUDIO, now);
  const today = hoursOfToday(calendar, now);
  fillHours(db, calendar, now, today, TODAY_HOURS.map((people) => ({ people, clients: otherIds })));
  const plan = [
    { people: GROUP_PLACES, clients: otherIds },
    { people: ALMOST_FULL, clients: [annaId, ...otherIds] },
    ...OTHER_HOURS.map((people) => ({ people, clients: otherIds })),
  ];
  fillHours(db, calendar, now, hoursFromTomorrow(calendar, now), plan);
}

/** One future booking of the client is enough. */
function topUpTeacher(db: Db, owner: DemoOwner, now: number, clientId: string): void {
  const calendar = ensureCalendar(db, owner, now);
  const booked = db
    .prepare(`SELECT 1 FROM bookings WHERE calendar_id = ? AND client_id = ? AND status = 'active' AND starts_at > ?`)
    .get(calendar.id, clientId, now);
  if (booked) return;
  hoursFromTomorrow(calendar, now).some((startsAt) => tryToBook(db, calendar.slug, startsAt, now, clientId));
}

/**
 * Safe to run at any time: it only adds what is missing in the future.
 * With `isAnnounced` false the invented bookings send no events, so a real external system hears only about real people.
 */
export function seedDemo(db: Db, now: number, isAnnounced: boolean): void {
  writeTransaction(db, () => {
    const lastSeq = lastEventSeq(db);
    const annaId = ensurePerson(db, DEMO_CLIENT, now);
    const otherIds = OTHER_CLIENTS.map((person) => ensurePerson(db, person, now));
    topUpStudio(db, now, annaId, otherIds);
    for (const teacher of TEACHERS) topUpTeacher(db, teacher, now, annaId);
    if (!isAnnounced) dropEventsAfter(db, lastSeq);
  });
}
