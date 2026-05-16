import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import shortenRouter from "./routes/shorten";
import linksRouter from "./routes/links";
import redirectRouter from "./routes/redirect";

const app = express();

// CORS — allow any localhost origin in dev (specifically localhost:5173 for Vite)
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, curl, etc.)
      if (!origin) {
        callback(null, true);
        return;
      }
      // Allow any localhost origin regardless of port
      if (/^https?:\/\/localhost(:\d+)?$/.test(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS: origin '${origin}' not allowed`));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  })
);

app.use(express.json());

// API routes MUST be registered before the catch-all /:code redirect route.
// If /:code were registered first, GET /api/links/aB3xK9z would match the
// redirect handler instead of the links handler.
app.use("/api/shorten", shortenRouter);
app.use("/api/links", linksRouter);

// Catch-all redirect — must come last
app.use("/", redirectRouter);

// Global error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({
    error: "internal",
    message: "An unexpected server error occurred.",
  });
});

export default app;
