import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { WebhookPayload } from '../../../shared/contract.ts';
import type { Config } from '../config.ts';
import type { Db } from '../db/open.ts';
import { AppError } from '../lib/errors.ts';
import { isValidSignature } from './signature.ts';

const MAX_AGE_MS = 5 * 60_000;
const SIGNATURE_PREFIX = 'sha256=';

const payloadSchema: z.ZodType<WebhookPayload> = z.object({
  id: z.uuid(),
  type: z.enum(['booking.created', 'booking.cancelled']),
  createdAt: z.iso.datetime(),
  data: z.object({
    bookingId: z.string().min(1),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    timezone: z.string().min(1),
    format: z.enum(['individual', 'group']),
    calendar: z.object({ slug: z.string().min(1), title: z.string().min(1) }),
    client: z.object({ firstName: z.string().min(1), lastName: z.string().min(1), phone: z.string().min(1) }),
  }),
});

const headersSchema = z.object({
  'x-okoshko-timestamp': z.string().regex(/^\d+$/),
  'x-okoshko-signature': z.string().startsWith(SIGNATURE_PREFIX),
});

function assertSigned(request: FastifyRequest, body: Buffer, secret: string, now: number): void {
  const headers = headersSchema.safeParse(request.headers);
  if (headers.success) {
    const timestamp = headers.data['x-okoshko-timestamp'];
    const signature = headers.data['x-okoshko-signature'].slice(SIGNATURE_PREFIX.length);
    const isFresh = Math.abs(now - Number(timestamp) * 1000) <= MAX_AGE_MS;
    if (isFresh && isValidSignature(secret, timestamp, body, signature)) return;
  }
  throw new AppError('unauthorized', 'Подпись запроса не принята.');
}

function parsePayload(text: string): WebhookPayload {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new AppError('invalid_input', 'Тело запроса не является JSON.');
  }
  const payload = payloadSchema.safeParse(value);
  if (!payload.success) throw new AppError('invalid_input', 'В событии не хватает данных.');
  return payload.data;
}

/** The imitation of the external system. It keeps every event once, however many times it arrives. */
export function registerExternalSystem(app: FastifyInstance, { db, config, now }: { db: Db; config: Config; now: () => number }): void {
  // A separate scope: the signature needs the raw bytes, other routes keep the usual JSON parser.
  app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));

    scope.post('/external/webhook', async (request) => {
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      assertSigned(request, body, config.webhookSecret, now());
      const text = body.toString('utf8');
      const { id } = parsePayload(text);
      const { changes } = db
        .prepare('INSERT INTO external_events (event_id, payload, received_at) VALUES (?, ?, ?) ON CONFLICT (event_id) DO NOTHING')
        .run(id, text, now());
      return { status: changes === 0 ? 'duplicate' : 'accepted' };
    });
  });
}
