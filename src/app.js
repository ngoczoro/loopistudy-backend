import "./config/loadEnv.js";
import express from "express";
import { initializeModels } from "./models/index.js";
import routes from "./routes/index.js";
import { corsMiddleware } from "./middlewares/corsMiddleware.js";
import {
  errorMiddleware,
  notFoundMiddleware,
} from "./middlewares/errorMiddleware.js";
import { generalLimiter } from "./middlewares/rateLimitMiddleware.js";
import { securityMonitorMiddleware } from "./middlewares/securityMonitorMiddleware.js";
import {
  FLASHCARD_IMAGE_DIR,
  PRONUNCIATION_DIR,
} from "./modules/flashcards/flashcard.paths.js";
import {
  createLivekitWebhookHandler,
  LIVEKIT_WEBHOOK_PATH,
} from "./modules/calls/index.js";

const app = express();

// Behind a reverse proxy (Caddy in production), trust its X-Forwarded-* headers so rate limits
// count each visitor's own IP and req.protocol is https. Unset (local dev) keeps Express's default.
if (process.env.TRUST_PROXY) {
  const hops = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isInteger(hops) ? hops : process.env.TRUST_PROXY);
}

app.use(corsMiddleware);
app.use("/media/flashcards", express.static(FLASHCARD_IMAGE_DIR, { maxAge: "7d" }));
app.use("/media/pronunciations", express.static(PRONUNCIATION_DIR, { maxAge: "30d" }));
// Needs the raw body to check LiveKit's signature, so it runs before express.json().
app.post(LIVEKIT_WEBHOOK_PATH, ...createLivekitWebhookHandler());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use(generalLimiter);
app.use(securityMonitorMiddleware);

try {
  initializeModels();
} catch (error) {
  console.error("Error initializing models:", error);
}

app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "Loopi Study Backend is running",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/v1", routes);

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Welcome to Loopi Study Backend API",
    version: "1.0.0",
    endpoints: {
      auth: "/api/v1/auth",
      subjects: "/api/v1/subjects",
      focusSessions: "/api/v1/focus-sessions",
      health: "/health",
    },
  });
});

app.use(notFoundMiddleware);
app.use(errorMiddleware);

export default app;
