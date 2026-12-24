import { buildApp } from './app.ts';
import { readConfig } from './config.ts';
import { openDatabase } from './db/open.ts';
import { seedDemo } from './demo/seed.ts';
import { startWebhookSender } from './webhooks/sender.ts';

const SEED_PERIOD_MS = 24 * 60 * 60_000;

const config = readConfig();
const db = openDatabase(config.databaseFile);
if (config.seedDemo) seedDemo(db, Date.now(), config.isWebhookLocal);

const app = await buildApp({ db, config });

if (config.seedDemo) {
  setInterval(() => {
    try {
      seedDemo(db, Date.now(), config.isWebhookLocal);
    } catch (error) {
      app.log.error(error);
    }
  }, SEED_PERIOD_MS).unref();
}

await app.listen({ port: config.port, host: config.host });
const sender = startWebhookSender({ db, config, log: app.log });

async function shutDown(): Promise<void> {
  await sender.stop();
  await app.close();
  db.close();
}

let isStopping = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (isStopping) return;
    isStopping = true;
    shutDown().catch((error: unknown) => {
      app.log.error(error);
      process.exitCode = 1;
    });
  });
}
