import { Router, type IRouter } from "express";

const router: IRouter = Router();

const NOT_IMPLEMENTED = { code: "NOT_IMPLEMENTED", message: "Not implemented — Phase 2" };

router.get("/destination", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.put("/destination", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.delete("/destination", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.post("/destination/test", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.get("/destination/folders", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

export default router;
