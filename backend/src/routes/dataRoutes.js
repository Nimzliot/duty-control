import { Router } from "express";
import {
  verifySupabaseToken,
  verifySupabaseTokenOrDevice,
} from "../middleware/authMiddleware.js";
import {
  getUserReadingsHandler,
  heartbeatHandler,
  ingestReadingHandler,
} from "../services/dataService.js";

export const dataRouter = Router();

dataRouter.post("/", verifySupabaseTokenOrDevice, ingestReadingHandler);
dataRouter.post("/heartbeat", verifySupabaseTokenOrDevice, heartbeatHandler);
dataRouter.get("/", verifySupabaseToken, getUserReadingsHandler);
