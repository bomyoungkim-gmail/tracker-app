import express, { type Express, type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { authRouter } from "./routes/auth.js";
import { eventsRouter } from "./routes/events.js";
import { clientsRouter } from "./routes/clients.js";
import { mattersRouter } from "./routes/matters.js";
import { orgRouter } from "./routes/org.js";
import { entriesRouter } from "./routes/entries.js";
import { submissionsRouter } from "./routes/submissions.js";
import { managerRouter } from "./routes/manager.js";
import { agentRouter } from "./routes/agent.js";
import { teamsRouter } from "./routes/teams.js";
import { accountRouter } from "./routes/account.js";

export function createApp(): Express {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors({ origin: process.env["CORS_ORIGIN"] ?? "http://localhost:5173", credentials: true }));
  app.use(express.json({ limit: "2mb" }));

  // Global rate limit: 300 req/min per IP (relaxed for agent batch uploads)
  app.use(rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false }));
  // Stricter limit on auth endpoints
  app.use("/auth", rateLimit({ windowMs: 15 * 60_000, max: 30, standardHeaders: true, legacyHeaders: false }));

  app.get("/health", (_req, res) => res.json({ ok: true }));

  app.use("/auth", authRouter);
  app.use("/events", eventsRouter);
  app.use("/clients", clientsRouter);
  app.use("/matters", mattersRouter);
  app.use("/org", orgRouter);
  app.use("/entries", entriesRouter);
  app.use("/submissions", submissionsRouter);
  app.use("/manager", managerRouter);
  app.use("/agent", agentRouter);
  app.use("/settings/teams", teamsRouter);
  app.use("/account", accountRouter);

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
      (require("@sentry/node") as any).captureException(err);
    } catch { /* @sentry/node not installed */ }
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
