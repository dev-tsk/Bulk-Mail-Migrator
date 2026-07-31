import { Router, type IRouter } from "express";

const router: IRouter = Router();

const NOT_IMPLEMENTED = { code: "NOT_IMPLEMENTED", message: "Not implemented — Phase 2" };

router.get("/settings", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

router.put("/settings", (_req, res) => {
  res.status(501).json(NOT_IMPLEMENTED);
});

export default router;
