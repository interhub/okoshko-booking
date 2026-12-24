import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config.ts';
import type { Db } from '../db/open.ts';
import { claimDueEvent, type DueEvent, markDelivered, markRefused } from './outbox.ts';
import { sign } from './signature.ts';

const SEND_TIMEOUT_MS = 5000;
const POLL_MS = 1000;

interface SenderOptions {
  db: Db;
  config: Config;
  log: Pick<FastifyBaseLogger, 'info' | 'warn'>;
  now?: () => number;
  pollMs?: number;
  timeoutMs?: number;
}

interface WebhookSender {
  stop(): Promise<void>;
  drain(): Promise<void>;
}

/** Returns why the receiver did not take the event, or null when it did. */
async function postEvent(config: Config, event: DueEvent, now: number, timeoutMs: number): Promise<string | null> {
  const timestamp = String(Math.floor(now / 1000));
  try {
    const response = await fetch(config.webhookUrl, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'content-type': 'application/json',
        'x-okoshko-event-id': event.eventId,
        'x-okoshko-timestamp': timestamp,
        'x-okoshko-signature': `sha256=${sign(config.webhookSecret, timestamp, event.payload)}`,
      },
      body: event.payload,
    });
    await response.body?.cancel();
    return response.ok ? null : `HTTP ${response.status}`;
  } catch (error) {
    return error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'no connection';
  }
}

export function startWebhookSender(options: SenderOptions): WebhookSender {
  const { db, config, log, now = Date.now, pollMs = POLL_MS, timeoutMs = SEND_TIMEOUT_MS } = options;
  let stopped = false;
  let current: Promise<void> | null = null;

  async function deliver(event: DueEvent): Promise<void> {
    const refusal = await postEvent(config, event, now(), timeoutMs);
    if (refusal === null) {
      markDelivered(db, event.eventId);
      log.info({ eventId: event.eventId }, 'webhook delivered');
    } else {
      markRefused(db, event, refusal, now());
      log.warn({ eventId: event.eventId, attempts: event.attempts, reason: refusal }, 'webhook refused');
    }
  }

  async function sendDueEvents(): Promise<void> {
    try {
      while (!stopped) {
        const event = claimDueEvent(db, now());
        if (!event) return;
        await deliver(event);
      }
    } catch (error) {
      log.warn({ err: error }, 'webhook pass failed');
    }
  }

  /** Passes are chained, so two of them never run at once. */
  function drain(): Promise<void> {
    const next = (current ?? Promise.resolve()).then(sendDueEvents);
    current = next;
    void next.then(() => {
      if (current === next) current = null;
    });
    return next;
  }

  const timer = setInterval(() => {
    if (!current) void drain();
  }, pollMs);
  timer.unref();

  async function stop(): Promise<void> {
    stopped = true;
    clearInterval(timer);
    await current;
  }

  return { stop, drain };
}
