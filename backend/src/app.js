import cors from "cors";
import express from "express";
import morgan from "morgan";
import { env } from "./config/env.js";
import { dataRouter } from "./routes/dataRoutes.js";

export const app = express();

app.use(
  cors({
    origin: env.frontendUrl,
    credentials: true,
  }),
);
app.use(express.json());
app.use(morgan("dev"));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", message: "Boost converter backend is running." });
});

app.use("/api/data", dataRouter);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.statusCode || 500).json({
    error: err.message || "Internal server error",
  });
});
