import { Router, Request, Response } from "express";
import { get } from "../store";

const router = Router();

const CODE_REGEX = /^[a-zA-Z0-9]{7}$/;

router.get("/:code", (req: Request, res: Response): void => {
  const { code } = req.params;

  // If code doesn't match the expected pattern, treat as 404
  if (!CODE_REGEX.test(code)) {
    res.status(404).send("Not Found");
    return;
  }

  const record = get(code);
  if (!record) {
    res.status(404).send("Not Found");
    return;
  }

  res.redirect(302, record.originalUrl);
});

export default router;
