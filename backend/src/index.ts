import { createApp } from "./app.js";
import { env } from "./lib/env.js";
import { prisma } from "./lib/prisma.js";
import { runAggregation } from "./jobs/aggregation.js";
import { runRetention } from "./jobs/retention.js";

if (env.sentryDsn) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
    const Sentry = require("@sentry/node") as any;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
    Sentry.init({ dsn: env.sentryDsn, environment: env.nodeEnv, tracesSampleRate: 0.1 });
  } catch { /* @sentry/node not installed */ }
}

const CRON_INTERVAL_MS = 5 * 60 * 1000;

const app = createApp();

app.listen(env.port, () => {
  console.log(`Backend running on port ${env.port}`);
});

setInterval(() => {
  runAggregation({ finalizeStale: true }).catch(console.error);
}, CRON_INTERVAL_MS);

// Retention: run once at startup and then daily
runRetention().catch(console.error);
setInterval(() => runRetention().catch(console.error), 24 * 60 * 60 * 1000);

process.on("SIGTERM", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
