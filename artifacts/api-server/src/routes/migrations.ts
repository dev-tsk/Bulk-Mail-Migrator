import { Router, type IRouter } from "express";

const router: IRouter = Router();

const NOT_IMPLEMENTED = { code: "NOT_IMPLEMENTED", message: "Not implemented — Phase 2" };

// ── Migration Runs ────────────────────────────────────────────────────────────
router.get("/migrations", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/migrations", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/migrations/:id", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/migrations/:id/pause", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/migrations/:id/resume", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/migrations/:id/cancel", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/migrations/:id/progress", (_req, res) => {
  // SSE endpoint — real implementation in Phase 2
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/migrations/:id/report", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

// ── Migration Jobs ────────────────────────────────────────────────────────────
router.get("/migrations/:id/jobs", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/migrations/:id/jobs/:jobId", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

// ── Folder Mappings ───────────────────────────────────────────────────────────
router.get("/migrations/:id/folder-mappings", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/migrations/:id/folder-mappings", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.put("/migrations/:id/folder-mappings/:mappingId", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.delete("/migrations/:id/folder-mappings/:mappingId", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

// ── Audit Logs ────────────────────────────────────────────────────────────────
router.get("/migrations/:id/audit-logs", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/migrations/:id/audit-logs/export", (_req, res) => {
  // CSV streaming — real implementation in Phase 2
  res.status(501).json(NOT_IMPLEMENTED);
});

// ── Verification Results ──────────────────────────────────────────────────────
router.get("/migrations/:id/verification", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

export default router;
