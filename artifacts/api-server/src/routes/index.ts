import { Router, type IRouter } from "express";
import healthRouter from "./health";
import sourceAccountsRouter from "./source-accounts";
import destinationRouter from "./destination";
import migrationsRouter from "./migrations";
import settingsRouter from "./settings";

const router: IRouter = Router();

router.use(healthRouter);
router.use(sourceAccountsRouter);
router.use(destinationRouter);
router.use(migrationsRouter);
router.use(settingsRouter);

export default router;
