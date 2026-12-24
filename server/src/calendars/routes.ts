import type { FastifyInstance, FastifyRequest } from 'fastify';
import { IANAZone } from 'luxon';
import { type RegisterInput, registerSchema, scheduleSchema } from '../../../shared/contract.ts';
import type { AppContext } from '../app.ts';
import { assertCode } from '../auth/codes.ts';
import { findPersonById, savePerson } from '../auth/people.ts';
import { describeMe } from '../auth/routes.ts';
import { openSession, requirePerson } from '../auth/sessions.ts';
import { listAdminBookings } from '../bookings/views.ts';
import { writeTransaction } from '../db/open.ts';
import { AppError } from '../lib/errors.ts';
import { normalizePhone } from '../lib/phone.ts';
import { recentDeliveries } from '../webhooks/outbox.ts';
import { type Calendar, createCalendar, findCalendarByOwner, renameCalendar, saveSchedule, toOwnCalendar } from './store.ts';

const RECENT_WEBHOOKS = 5;

function register({ db, now }: AppContext, input: RegisterInput): string {
  const phone = normalizePhone(input.phone);
  const { firstName, lastName, timezone } = input;
  if (!IANAZone.isValidZone(timezone)) throw new AppError('invalid_input', 'Неизвестный часовой пояс.');
  return writeTransaction(db, () => {
    const personId = savePerson(db, { firstName, lastName, phone }, now());
    const calendar = findCalendarByOwner(db, personId);
    if (!calendar) createCalendar(db, personId, input.businessName || null, timezone, now());
    else if (input.businessName) renameCalendar(db, calendar.id, input.businessName);
    return personId;
  });
}

function requireCalendar(context: AppContext, request: FastifyRequest): Calendar {
  const calendar = findCalendarByOwner(context.db, requirePerson(context, request).id);
  if (!calendar) throw new AppError('not_found', 'Сначала создайте календарь.');
  return calendar;
}

export function registerCalendarRoutes(app: FastifyInstance, context: AppContext): void {
  const { db, config, now } = context;

  app.post('/api/calendars', async (request, reply) => {
    const input = registerSchema.parse(request.body);
    assertCode(config, input.code);
    const personId = register(context, input);
    openSession(context, request, reply, personId);
    return reply.code(201).send(describeMe(db, findPersonById(db, personId)));
  });

  app.put('/api/calendar/schedule', async (request) => {
    const calendar = requireCalendar(context, request);
    saveSchedule(db, calendar, scheduleSchema.parse(request.body));
    return toOwnCalendar(requireCalendar(context, request));
  });

  app.get('/api/calendar/bookings', async (request) => listAdminBookings(db, requireCalendar(context, request), now()));

  app.get('/api/calendar/webhooks', async (request) =>
    recentDeliveries(db, requireCalendar(context, request).id, RECENT_WEBHOOKS),
  );
}
