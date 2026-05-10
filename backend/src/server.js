import { app } from "./app.js";
import { env } from "./config/env.js";

const host = "0.0.0.0";

app.listen(env.port, host, () => {
  console.log(`Backend server running on http://${host}:${env.port}`);
  console.log("Use your computer's local IP address for ESP32 BACKEND_URL and HEARTBEAT_URL.");
});
