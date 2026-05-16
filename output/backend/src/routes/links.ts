import { Router, Request, Response } from "express";
import { get } from "../store";

const router = Router();

const CODE_REGEX = /^[a-zA-Z0-9]{7}$/;

router.get("/:code", (req: Request, res: Response): void => {
  const { code } = req.params;

  if (!CODE_REGEX.test(code)) {
    res.status(400).json({
      error: "invalid_code",
      message: `Code must match ^[a-zA-Z0-9]{7}$. Got '${code}'.`,
    });
    return;
  }

  const record = get(code);
  if (!record) {
    res.status(404).json({
      error: "not_found",
      message: `No link found for code '${code}'.`,
    });
    return;
  }

  res.status(200).json({
    code,
    originalUrl: record.originalUrl,
    createdAt: record.createdAt,
  });
});

export default router;
