import dotenv from "dotenv";

dotenv.config();

function requireEnv(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export const env = {
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  supabaseUrl: requireEnv("SUPABASE_URL"),
  supabaseAnonKey: requireEnv("SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  deviceApiKey: requireEnv("DEVICE_API_KEY"),
  targetVoltage: Number(process.env.TARGET_OUTPUT_VOLTAGE || 24),
  defaultDutyCycle: Number(process.env.DEFAULT_DUTY_CYCLE || 45),
  minDutyCycle: Number(process.env.MIN_DUTY_CYCLE || 10),
  maxDutyCycle: Number(process.env.MAX_DUTY_CYCLE || 90),
  stabilityTolerance: Number(process.env.STABILITY_TOLERANCE || 0.75),
  pwmResolutionBits: Number(process.env.PWM_RESOLUTION_BITS || 8),
  heartbeatTimeoutSeconds: Number(process.env.HEARTBEAT_TIMEOUT_SECONDS || 12),
};
