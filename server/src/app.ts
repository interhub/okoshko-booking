import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import type { ErrorBody, ErrorCode } from '../../shared/contract.ts';
import { registerAuthRoutes } from './auth/routes.ts';
import { registerBookingRoutes } from './bookings/routes.ts';
import { registerCalendarRoutes } from './calendars/routes.ts';
import type { Config } from './config.ts';
import type { Db } from './db/open.ts';
import { AppError } from './lib/errors.ts';
import { registerExternalSystem } from './webhooks/external-system.ts';

export interface AppContext {
  db: Db;
  config: Config;
  now: () => number;
}

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));
const SERVER_PATH = /^\/(api|external)(\/|\?|$)/;
const HASHED_ASSETS = `${path.sep}assets${path.sep}`;
const CYRILLIC = /[а-яё]/i;
const CHECK_FIELDS = 'Проверьте заполнение полей.';

function sendError(reply: FastifyReply, status: number, code: ErrorCode, message: string): FastifyReply {
  const body: ErrorBody = { error: { code, message } };
  return reply.code(status).send(body);
}

function handleError(error: FastifyError, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  if (error instanceof AppError) return sendError(reply, error.status, error.code, error.message);
  if (error instanceof ZodError) {
    const russian = error.issues.find((issue) => CYRILLIC.test(issue.message));
    return sendError(reply, 400, 'invalid_input', russian?.message ?? CHECK_FIELDS);
  }
  const status = error.statusCode ?? 500;
  if (status >= 400 && status < 500) return sendError(reply, status, 'invalid_input', CHECK_FIELDS);
  request.log.error(error);
  return sendError(reply, 500, 'internal', 'Что-то сломалось. Попробуйте ещё раз.');
}

/** Serves the built web app. Every unknown page address gets index.html, the router of the web app reads it. */
async function registerPages(app: FastifyInstance): Promise<void> {
  const hasWeb = existsSync(path.join(WEB_DIST, 'index.html'));
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: WEB_DIST,
      cacheControl: false,
      setHeaders: (reply, file) => {
        reply.header('cache-control', file.includes(HASHED_ASSETS) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  app.setNotFoundHandler((request, reply) => {
    const isPage = (request.method === 'GET' || request.method === 'HEAD') && !SERVER_PATH.test(request.url);
    if (hasWeb && isPage) return reply.sendFile('index.html');
    return sendError(reply, 404, 'not_found', 'Такого адреса нет.');
  });
}

export async function buildApp({ db, config, now = Date.now }: { db: Db; config: Config; now?: () => number }): Promise<FastifyInstance> {
  const app = Fastify({ trustProxy: true, logger: { level: process.env.LOG_LEVEL ?? 'info' } });
  const context: AppContext = { db, config, now };
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    reply.header('x-frame-options', 'DENY');
  });
  app.setErrorHandler(handleError);
  await app.register(fastifyCookie);
  registerAuthRoutes(app, context);
  registerCalendarRoutes(app, context);
  registerBookingRoutes(app, context);
  registerExternalSystem(app, context);
  app.get('/api/health', async () => ({ ok: true }));
  await registerPages(app);
  return app;
}
