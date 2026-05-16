import { Router, Request, Response } from "express";
import { z } from "zod";
import { generateCode } from "../code";
import { has, put } from "../store";

const router = Router();

const ShortenBodySchema = z.object({
  url: z.string().min(1, "url is required"),
});

router.post("/", (req: Request, res: Response): void => {
  // Parse body
  const parseResult = ShortenBodySchema.safeParse(req.body);
  if (!parseResult.success) {
    res.status(400).json({
      error: "invalid_url",
      message: "Missing or empty 'url' field.",
    });
    return;
  }

  const rawUrl = parseResult.data.url;

  // Validate URL is parseable
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({
      error: "invalid_url",
      message: `'${rawUrl}' is not a valid URL.`,
    });
    return;
  }

  // Require http or https protocol
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    res.status(400).json({
      error: "invalid_url",
      message: `Protocol must be 'http' or 'https'. Got '${parsed.protocol.replace(":", "")}'.`,
    });
    return;
  }

  // Generate code with collision retry
  const BASE_URL = process.env["BASE_URL"] ?? "http://localhost:3001";
  const MAX_RETRIES = 5;

  let code: string | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const candidate = generateCode();
    if (!has(candidate)) {
      code = candidate;
      break;
    }
  }

  if (code === null) {
    res.status(409).json({
      error: "code_collision",
      message: "Could not allocate a unique short code after 5 retries. Please try again.",
    });
    return;
  }

  const record = put(code, rawUrl);

  res.status(201).json({
    code,
    shortUrl: `${BASE_URL}/${code}`,
    originalUrl: record.originalUrl,
  });
});

export default router;
