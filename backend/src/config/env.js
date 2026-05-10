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
  targetVoltage: Number(process.env.TARGET_OUTPUT_VOLTAGE || 24),
  defaultDutyCycle: Number(process.env.DEFAULT_DUTY_CYCLE || 45),
  minDutyCycle: Number(process.env.MIN_DUTY_CYCLE || 10),
  maxDutyCycle: Number(process.env.MAX_DUTY_CYCLE || 90),
  stabilityTolerance: Number(process.env.STABILITY_TOLERANCE || 0.75),
  pwmResolutionBits: Number(process.env.PWM_RESOLUTION_BITS || 8),
  heartbeatTimeoutSeconds: Number(process.env.HEARTBEAT_TIMEOUT_SECONDS || 12),
  defaultControllerMode: process.env.DEFAULT_CONTROLLER_MODE || "LINEAR_REGRESSION",
  pidKp: Number(process.env.PID_KP || 2.4),
  pidKi: Number(process.env.PID_KI || 0.35),
  pidKd: Number(process.env.PID_KD || 0.8),
  pidIntegralLimit: Number(process.env.PID_INTEGRAL_LIMIT || 40),
  minTrainingSamples: Number(process.env.MIN_TRAINING_SAMPLES || 6),
  regressionWindowSize: Number(process.env.REGRESSION_WINDOW_SIZE || 30),
  feedbackKp: Number(process.env.FEEDBACK_KP || 1.2),
  derivativeKd: Number(process.env.DERIVATIVE_KD || 0.45),
  maxDutyStep: Number(process.env.MAX_DUTY_STEP || 5),
  smoothingBlend: Number(process.env.SMOOTHING_BLEND || 0.65),
  sensorDropoutVoltage: Number(process.env.SENSOR_DROPOUT_VOLTAGE || 0.35),
  overvoltageCutoff: Number(process.env.OVERVOLTAGE_CUTOFF || 28),
  demoMode: process.env.DEMO_MODE === "true",
  demoMinVoltage: Number(process.env.DEMO_MIN_VOLTAGE || 6),
  demoMaxVoltage: Number(process.env.DEMO_MAX_VOLTAGE || 8),
  demoTargetVoltage: Number(process.env.DEMO_TARGET_VOLTAGE || 7.2),
  demoUpdateIntervalMs: Number(process.env.DEMO_UPDATE_INTERVAL_MS || 2500),
  demoVoltageJitter: Number(process.env.DEMO_VOLTAGE_JITTER || 0.45),
};
