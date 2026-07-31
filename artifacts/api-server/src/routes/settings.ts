import { Router, type IRouter } from "express";
import { getSettings, updateSettings } from "../lib/settings";

const router: IRouter = Router();

router.get("/settings", (_req, res) => {
  res.json(getSettings());
});

router.put("/settings", (req, res) => {
  const {
    batchSize,
    concurrencyLimit,
    retryLimit,
    retryDelayMs,
    verificationSampleRate,
    imapTimeoutMs,
  } = req.body as Record<string, unknown>;

  const updated = updateSettings({
    ...(typeof batchSize === "number" && { batchSize }),
    ...(typeof concurrencyLimit === "number" && { concurrencyLimit }),
    ...(typeof retryLimit === "number" && { retryLimit }),
    ...(typeof retryDelayMs === "number" && { retryDelayMs }),
    ...(typeof verificationSampleRate === "number" && { verificationSampleRate }),
    ...(typeof imapTimeoutMs === "number" && { imapTimeoutMs }),
  });

  res.json(updated);
});

export default router;
