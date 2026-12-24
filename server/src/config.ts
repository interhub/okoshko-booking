import path from 'node:path';

export interface Config {
  port: number;
  host: string;
  databaseFile: string;
  testCode: string;
  webhookUrl: string;
  /** False when `WEBHOOK_URL` names a real external system instead of the built-in imitation. */
  isWebhookLocal: boolean;
  webhookSecret: string;
  seedDemo: boolean;
}

/** How far ahead clients can book. */
export const BOOKING_WINDOW_DAYS = 14;

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  return {
    port,
    host: env.HOST ?? '0.0.0.0',
    databaseFile: env.DATABASE_FILE ?? path.resolve('data', 'okoshko.db'),
    testCode: env.TEST_CODE ?? '0000',
    webhookUrl: env.WEBHOOK_URL || `http://127.0.0.1:${port}/external/webhook`,
    isWebhookLocal: !env.WEBHOOK_URL,
    webhookSecret: env.WEBHOOK_SECRET || 'local-webhook-secret',
    seedDemo: env.SEED_DEMO !== 'false',
  };
}
