import type { FastifyInstance } from 'fastify';
import { loginSchema, type Me, requestCodeSchema } from '../../../shared/contract.ts';
import type { AppContext } from '../app.ts';
import { findCalendarByOwner, toOwnCalendar } from '../calendars/store.ts';
import type { Db } from '../db/open.ts';
import { AppError } from '../lib/errors.ts';
import { normalizePhone } from '../lib/phone.ts';
import { assertCode, sendCode } from './codes.ts';
import { findPersonByPhone, type StoredPerson } from './people.ts';
import { closeSession, currentPerson, openSession } from './sessions.ts';

export function describeMe(db: Db, person: StoredPerson | null): Me {
  if (!person) return { person: null, calendar: null };
  const { id, firstName, lastName, phone } = person;
  const calendar = findCalendarByOwner(db, id);
  return { person: { firstName, lastName, phone }, calendar: calendar ? toOwnCalendar(calendar) : null };
}

export function registerAuthRoutes(app: FastifyInstance, context: AppContext): void {
  const { db, config } = context;

  app.post('/api/auth/code', async (request) => {
    const phone = normalizePhone(requestCodeSchema.parse(request.body).phone);
    sendCode(phone);
    return { phone };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const phone = normalizePhone(input.phone);
    assertCode(config, input.code);
    const person = findPersonByPhone(db, phone);
    if (!person) throw new AppError('unknown_phone', 'Этот номер ещё не зарегистрирован.');
    openSession(context, request, reply, person.id);
    return describeMe(db, person);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    closeSession(context, request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', async (request) => describeMe(db, currentPerson(context, request)));
}
