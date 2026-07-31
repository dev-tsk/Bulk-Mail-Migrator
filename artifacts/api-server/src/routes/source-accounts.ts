import { Router, type IRouter } from "express";

const router: IRouter = Router();

const NOT_IMPLEMENTED = { code: "NOT_IMPLEMENTED", message: "Not implemented — Phase 2" };

router.get("/source-accounts", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts/import", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/source-accounts/:id", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.put("/source-accounts/:id", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.delete("/source-accounts/:id", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts/:id/enable", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts/:id/disable", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts/:id/test", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/source-accounts/:id/discover-folders", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

export default router;
