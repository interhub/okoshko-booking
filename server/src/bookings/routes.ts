import type { FastifyInstance, FastifyRequest } from 'fastify';
import { type BookInput, bookSchema } from '../../../shared/contract.ts';
import type { AppContext } from '../app.ts';
import { assertCode } from '../auth/codes.ts';
import { saveClient } from '../auth/people.ts';
import { currentPerson, openSession, requirePerson } from '../auth/sessions.ts';
import { findCalendarBySlug } from '../calendars/store.ts';
import { AppError } from '../lib/errors.ts';
import { normalizePhone } from '../lib/phone.ts';
import { book, type BookingClient, cancel } from './book.ts';
import { describePublicCalendar, listClientBookings, readClientBooking } from './views.ts';

/** A new client is saved inside the booking transaction; a signed-in one is taken from the session. */
function clientResolver(context: AppContext, request: FastifyRequest, contact: BookInput['contact']): () => BookingClient {
  if (!contact) {
    const person = requirePerson(context, request);
    return () => person;
  }
  assertCode(context.config, contact.code);
  const { firstName, lastName } = contact;
  const phone = normalizePhone(contact.phone);
  return () => ({ id: saveClient(context.db, { firstName, lastName, phone }, context.now()), firstName, lastName });
}

export function registerBookingRoutes(app: FastifyInstance, context: AppContext): void {
  const { db, now } = context;

  app.get<{ Params: { slug: string } }>('/api/public/:slug', async (request) => {
    const { slug } = request.params;
    const calendar = findCalendarBySlug(db, slug);
    if (!calendar) throw new AppError('not_found', 'Такого календаря нет. Проверьте ссылку.');
    return describePublicCalendar(db, calendar, slug, currentPerson(context, request)?.id ?? null, now());
  });

  app.post<{ Params: { slug: string } }>('/api/public/:slug/bookings', async (request, reply) => {
    const { startsAt, contact } = bookSchema.parse(request.body);
    const resolveClient = clientResolver(context, request, contact);
    let clientId = '';
    const bookingId = book(db, request.params.slug, Date.parse(startsAt), now(), () => {
      const client = resolveClient();
      clientId = client.id;
      return client;
    });
    if (contact) openSession(context, request, reply, clientId);
    return reply.code(201).send(readClientBooking(db, clientId, bookingId, now()));
  });

  app.get('/api/my/bookings', async (request) => listClientBookings(db, requirePerson(context, request).id, now()));

  app.post<{ Params: { id: string } }>('/api/my/bookings/:id/cancel', async (request) => {
    const { id } = requirePerson(context, request);
    cancel(db, request.params.id, id, now());
    return readClientBooking(db, id, request.params.id, now());
  });
}
