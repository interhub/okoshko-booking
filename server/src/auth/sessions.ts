import { createHash, randomBytes } from 'node:crypto';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppContext } from '../app.ts';
import { AppError } from '../lib/errors.ts';
import { findPersonById, type StoredPerson } from './people.ts';

const COOKIE_NAME = 'okoshko_session';
const TOKEN_BYTES = 32;
const SESSION_SECONDS = 30 * 24 * 60 * 60;

function hashOf(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function cookieOptions(request: FastifyRequest): CookieSerializeOptions {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: request.protocol === 'https' };
}

export function openSession({ db, now }: AppContext, request: FastifyRequest, reply: FastifyReply, personId: string): void {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  db.prepare('INSERT INTO sessions (token_hash, person_id, expires_at) VALUES (?, ?, ?)').run(
    hashOf(token),
    personId,
    now() + SESSION_SECONDS * 1000,
  );
  reply.setCookie(COOKIE_NAME, token, { ...cookieOptions(request), maxAge: SESSION_SECONDS });
}

export function closeSession({ db }: AppContext, request: FastifyRequest, reply: FastifyReply): void {
  const token = request.cookies[COOKIE_NAME];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashOf(token));
  reply.clearCookie(COOKIE_NAME, cookieOptions(request));
}

export function currentPerson({ db, now }: AppContext, request: FastifyRequest): StoredPerson | null {
  const token = request.cookies[COOKIE_NAME];
  if (!token) return null;
  const session = db
    .prepare<[string, number], { personId: string }>(
      'SELECT person_id AS personId FROM sessions WHERE token_hash = ? AND expires_at > ?',
    )
    .get(hashOf(token), now());
  return session ? findPersonById(db, session.personId) : null;
}

export function requirePerson(context: AppContext, request: FastifyRequest): StoredPerson {
  const person = currentPerson(context, request);
  if (!person) throw new AppError('unauthorized', 'Войдите по номеру телефона.');
  return person;
}
