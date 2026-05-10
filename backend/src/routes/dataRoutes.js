import { Router } from "express";
import {
  verifySupabaseToken,
  verifySupabaseTokenOrDevice,
} from "../middleware/authMiddleware.js";
import {
  getUserReadingsHandler,
  heartbeatHandler,
  ingestReadingHandler,
  updateControllerModeHandler,
} from "../services/dataService.js";

export const dataRouter = Router();

dataRouter.post("/", verifySupabaseTokenOrDevice, ingestReadingHandler);
dataRouter.post("/heartbeat", verifySupabaseTokenOrDevice, heartbeatHandler);
dataRouter.get("/", verifySupabaseToken, getUserReadingsHandler);
dataRouter.put("/controller", verifySupabaseToken, updateControllerModeHandler);
