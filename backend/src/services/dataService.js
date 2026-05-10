import { env } from "../config/env.js";
import { createUserScopedSupabase, supabaseAdmin } from "../config/supabase.js";
import { predictDutyCycle } from "./mlService.js";

const demoGenerationState = new Map();
const demoActivationState = new Map();

function parseVoltage(value) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 60) {
    return null;
  }

  return parsed;
}

function parseOptionalString(value, fallbackValue) {
  if (typeof value !== "string") {
    return fallbackValue;
  }

  const trimmedValue = value.trim();
  return trimmedValue || fallbackValue;
}

function parseControllerMode(value, fallbackValue = env.defaultControllerMode) {
  const normalizedValue = parseOptionalString(value, fallbackValue).toUpperCase();

  if (normalizedValue === "PID") {
    return "PID";
  }

  return "LINEAR_REGRESSION";
}

function resolveTargetVoltage(profileTargetVoltage) {
  if (env.demoMode) {
    return env.demoTargetVoltage;
  }

  return profileTargetVoltage ?? env.targetVoltage;
}

function roundTo(value, decimals) {
  return Number(value.toFixed(decimals));
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getHeartbeatStatus(lastHeartbeatAt) {
  if (!lastHeartbeatAt) {
    return {
      connected: false,
      label: "Disconnected",
      lastHeartbeatAt: null,
      ageSeconds: null,
    };
  }

  const ageSeconds = Math.max(
    0,
    Math.round((Date.now() - new Date(lastHeartbeatAt).getTime()) / 1000),
  );
  const connected = ageSeconds <= env.heartbeatTimeoutSeconds;

  return {
    connected,
    label: connected ? "Connected" : "Disconnected",
    lastHeartbeatAt,
    ageSeconds,
  };
}

async function getRecentReadingsForUser(userId, limit = 200) {
  const { data, error } = await supabaseAdmin
    .from("readings")
    .select(
      "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, controller_mode, created_at",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(error.message);
  }

  return [...(data || [])].reverse();
}

function dutyCycleToPwmValue(dutyCycle) {
  const pwmMaxValue = 2 ** env.pwmResolutionBits - 1;
  return Math.round((dutyCycle / 100) * pwmMaxValue);
}

function buildStatus(voltage, targetVoltage) {
  if (voltage <= env.sensorDropoutVoltage) {
    return {
      status: "Sensor Fault",
      systemStability: "Unsafe",
      stabilityScore: 0,
    };
  }

  if (voltage >= env.overvoltageCutoff) {
    return {
      status: "Overvoltage Protection",
      systemStability: "Unsafe",
      stabilityScore: 0,
    };
  }

  const error = targetVoltage - voltage;
  const stable = Math.abs(error) <= env.stabilityTolerance;

  if (stable) {
    return {
      status: "Stable",
      systemStability: "Stable",
      stabilityScore: 100,
    };
  }

  const stabilityScore = Math.max(
    0,
    100 - Math.abs((error / targetVoltage) * 100),
  );

  return {
    status: error > 0 ? "Increase Duty Cycle" : "Reduce Duty Cycle",
    systemStability: "Adjusting",
    stabilityScore: Number(stabilityScore.toFixed(2)),
  };
}

function summarizeReadings(readings) {
  if (!readings.length) {
    return {
      averageVoltage: 0,
      averageDutyCycle: 0,
      averagePwmValue: 0,
      stabilityRate: 0,
      minVoltage: 0,
      maxVoltage: 0,
    };
  }

  const totals = readings.reduce(
    (summary, reading) => ({
      voltage: summary.voltage + Number(reading.voltage),
      dutyCycle: summary.dutyCycle + Number(reading.duty_cycle),
      pwmValue: summary.pwmValue + Number(reading.pwm_value),
      stableCount: summary.stableCount + (reading.status === "Stable" ? 1 : 0),
    }),
    { voltage: 0, dutyCycle: 0, pwmValue: 0, stableCount: 0 },
  );

  const voltages = readings.map((reading) => Number(reading.voltage));

  return {
    averageVoltage: Number((totals.voltage / readings.length).toFixed(3)),
    averageDutyCycle: Number((totals.dutyCycle / readings.length).toFixed(2)),
    averagePwmValue: Math.round(totals.pwmValue / readings.length),
    stabilityRate: Number(((totals.stableCount / readings.length) * 100).toFixed(1)),
    minVoltage: Number(Math.min(...voltages).toFixed(3)),
    maxVoltage: Number(Math.max(...voltages).toFixed(3)),
  };
}

function summarizeControllerPerformance(readings, controllerMode) {
  const filteredReadings = readings.filter(
    (reading) => parseControllerMode(reading.controller_mode) === controllerMode,
  );

  if (!filteredReadings.length) {
    return null;
  }

  const totalVoltageError = filteredReadings.reduce(
    (sum, reading) => sum + Math.abs(Number(reading.target_voltage) - Number(reading.voltage)),
    0,
  );
  const totalDutyMovement = filteredReadings.reduce((sum, reading, index) => {
    if (index === 0) {
      return sum;
    }

    return sum + Math.abs(reading.duty_cycle - filteredReadings[index - 1].duty_cycle);
  }, 0);
  const summary = summarizeReadings(filteredReadings);

  return {
    controllerMode,
    samples: filteredReadings.length,
    averageVoltageError: Number((totalVoltageError / filteredReadings.length).toFixed(3)),
    averageDutyMovement: Number(
      (
        totalDutyMovement /
        Math.max(filteredReadings.length - 1, 1)
      ).toFixed(3),
    ),
    stabilityRate: summary.stabilityRate,
    averageVoltage: summary.averageVoltage,
    averageDutyCycle: summary.averageDutyCycle,
  };
}

function buildComparisonChartData(readings) {
  const controllers = {
    LINEAR_REGRESSION: readings.filter(
      (reading) => parseControllerMode(reading.controller_mode) === "LINEAR_REGRESSION",
    ),
    PID: readings.filter((reading) => parseControllerMode(reading.controller_mode) === "PID"),
  };
  const maxSamples = Math.max(controllers.LINEAR_REGRESSION.length, controllers.PID.length);

  return Array.from({ length: maxSamples }, (_, index) => {
    const linearReading = controllers.LINEAR_REGRESSION[index];
    const pidReading = controllers.PID[index];

    return {
      sample: index + 1,
      linearVoltageError: linearReading
        ? Number(Math.abs(linearReading.target_voltage - linearReading.voltage).toFixed(3))
        : null,
      pidVoltageError: pidReading
        ? Number(Math.abs(pidReading.target_voltage - pidReading.voltage).toFixed(3))
        : null,
      linearDutyCycle: linearReading ? Number(linearReading.duty_cycle.toFixed(2)) : null,
      pidDutyCycle: pidReading ? Number(pidReading.duty_cycle.toFixed(2)) : null,
    };
  });
}

function buildControllerComparison(readings) {
  const linearRegression = summarizeControllerPerformance(readings, "LINEAR_REGRESSION");
  const pid = summarizeControllerPerformance(readings, "PID");
  const comparisonReady = Boolean(linearRegression && pid);
  let preferredController = null;

  if (comparisonReady) {
    preferredController =
      pid.averageVoltageError < linearRegression.averageVoltageError
        ? "PID"
        : "LINEAR_REGRESSION";
  }

  return {
    comparisonReady,
    preferredController,
    linearRegression,
    pid,
    chartData: buildComparisonChartData(readings),
  };
}

async function updateHeartbeat(userId, deviceName = "ESP32 Boost Converter") {
  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .update({
      device_name: deviceName,
      last_heartbeat_at: new Date().toISOString(),
      hardware_status: "Connected",
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId)
    .select("id, device_name, last_heartbeat_at, hardware_status, target_voltage, controller_mode")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

async function getUserHardwareProfile(userId, token) {
  const client = token ? createUserScopedSupabase(token) : supabaseAdmin;
  const { data, error } = await client
    .from("user_profiles")
    .select("id, device_name, target_voltage, last_heartbeat_at, hardware_status, controller_mode")
    .eq("id", userId)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

function generateSyntheticVoltage() {
  const minVoltage = Math.min(env.demoMinVoltage, env.demoMaxVoltage);
  const maxVoltage = Math.max(env.demoMinVoltage, env.demoMaxVoltage);
  const targetVoltage = clamp(env.demoTargetVoltage, minVoltage, maxVoltage);
  const jitter = Math.max(env.demoVoltageJitter, 0.05);
  const randomOffset = (Math.random() * 2 - 1) * jitter;
  const boundaryNudge = (Math.random() * 2 - 1) * (maxVoltage - minVoltage) * 0.25;
  const randomVoltage = targetVoltage + randomOffset + boundaryNudge;

  return roundTo(clamp(randomVoltage, minVoltage, maxVoltage), 3);
}

function getNextSyntheticVoltage(historyLength) {
  return generateSyntheticVoltage();
}

async function insertReadingForUser(userId, targetVoltage, controllerMode, voltage, history) {
  const demoAwareConfig = env.demoMode
    ? {
        targetVoltage,
        defaultDutyCycle: env.defaultDutyCycle,
        minDutyCycle: env.minDutyCycle,
        maxDutyCycle: env.maxDutyCycle,
        controllerMode,
        pidKp: env.pidKp * 1.55,
        pidKi: env.pidKi * 1.35,
        pidKd: env.pidKd * 1.2,
        pidIntegralLimit: env.pidIntegralLimit,
        minTrainingSamples: Math.min(env.minTrainingSamples, 4),
        regressionWindowSize: env.regressionWindowSize,
        feedbackKp: env.feedbackKp * 1.8,
        derivativeKd: env.derivativeKd * 1.15,
        maxDutyStep: Math.max(env.maxDutyStep, 12),
        smoothingBlend: 0.35,
        sensorDropoutVoltage: env.sensorDropoutVoltage,
        overvoltageCutoff: env.overvoltageCutoff,
      }
    : {
        targetVoltage,
        defaultDutyCycle: env.defaultDutyCycle,
        minDutyCycle: env.minDutyCycle,
        maxDutyCycle: env.maxDutyCycle,
        controllerMode,
        pidKp: env.pidKp,
        pidKi: env.pidKi,
        pidKd: env.pidKd,
        pidIntegralLimit: env.pidIntegralLimit,
        minTrainingSamples: env.minTrainingSamples,
        regressionWindowSize: env.regressionWindowSize,
        feedbackKp: env.feedbackKp,
        derivativeKd: env.derivativeKd,
        maxDutyStep: env.maxDutyStep,
        smoothingBlend: env.smoothingBlend,
        sensorDropoutVoltage: env.sensorDropoutVoltage,
        overvoltageCutoff: env.overvoltageCutoff,
      };
  const { dutyCycle, aiStatus } = predictDutyCycle(history, voltage, demoAwareConfig);
  const pwmValue = dutyCycleToPwmValue(dutyCycle);
  const { status, stabilityScore } = buildStatus(voltage, targetVoltage);
  const insertResult = await supabaseAdmin
    .from("readings")
    .insert({
      user_id: userId,
      voltage,
      duty_cycle: dutyCycle,
      pwm_value: pwmValue,
      target_voltage: targetVoltage,
      ai_status: aiStatus,
      stability_score: stabilityScore,
      controller_mode: controllerMode,
      status,
    })
    .select(
      "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, controller_mode, created_at",
    )
    .single();

  if (insertResult.error) {
    throw new Error(insertResult.error.message);
  }

  return insertResult.data;
}

async function ensureDemoReadings(userId, token) {
  if (!env.demoMode) {
    return;
  }

  const now = Date.now();

  try {
    const hardwareProfile = await getUserHardwareProfile(userId, token);
    const heartbeat = getHeartbeatStatus(hardwareProfile?.last_heartbeat_at);
    const hasActivation = demoActivationState.get(userId) || heartbeat.connected;

    if (!hasActivation) {
      return;
    }

    if (!heartbeat.connected) {
      return;
    }

    const lastGeneratedAt = demoGenerationState.get(userId) || 0;

    if (now - lastGeneratedAt < env.demoUpdateIntervalMs) {
      return;
    }

    demoGenerationState.set(userId, now);

    const targetVoltage = resolveTargetVoltage(hardwareProfile?.target_voltage);
    const selectedControllerMode = parseControllerMode(hardwareProfile?.controller_mode);
    const history = await getRecentReadingsForUser(userId);
    const sampleBaseIndex = history.length;
    const controllerOrder =
      selectedControllerMode === "PID"
        ? ["LINEAR_REGRESSION", "PID"]
        : ["PID", "LINEAR_REGRESSION"];

    const nextHistory = [...history];

    for (const [offset, controllerMode] of controllerOrder.entries()) {
      const voltage = generateSyntheticVoltage();
      const insertedReading = await insertReadingForUser(
        userId,
        targetVoltage,
        controllerMode,
        voltage,
        nextHistory,
      );
      nextHistory.push(insertedReading);
    }
  } catch (error) {
    demoGenerationState.delete(userId);
    throw error;
  }
}

export async function ingestReadingHandler(req, res, next) {
  try {
    const requestedVoltage = parseVoltage(req.body?.voltage);

    if (!env.demoMode && requestedVoltage === null) {
      return res.status(400).json({ error: "A numeric voltage value is required." });
    }

    const userId = req.auth.user.id;
    const hardwareProfile = await getUserHardwareProfile(userId, req.auth.token);
    const targetVoltage = resolveTargetVoltage(hardwareProfile?.target_voltage);
    const controllerMode = parseControllerMode(hardwareProfile?.controller_mode);

    await updateHeartbeat(
      userId,
      parseOptionalString(req.body?.device_name, "ESP32 Boost Converter"),
    );
    const history = await getRecentReadingsForUser(userId);
    const voltage = env.demoMode ? getNextSyntheticVoltage(history.length) : requestedVoltage;
    const { dutyCycle, aiStatus, diagnostics } = predictDutyCycle(
      history,
      voltage,
      {
        targetVoltage,
        defaultDutyCycle: env.defaultDutyCycle,
        minDutyCycle: env.minDutyCycle,
        maxDutyCycle: env.maxDutyCycle,
        controllerMode,
        pidKp: env.pidKp,
        pidKi: env.pidKi,
        pidKd: env.pidKd,
        pidIntegralLimit: env.pidIntegralLimit,
        minTrainingSamples: env.minTrainingSamples,
        regressionWindowSize: env.regressionWindowSize,
        feedbackKp: env.feedbackKp,
        derivativeKd: env.derivativeKd,
        maxDutyStep: env.maxDutyStep,
        smoothingBlend: env.smoothingBlend,
        sensorDropoutVoltage: env.sensorDropoutVoltage,
        overvoltageCutoff: env.overvoltageCutoff,
      },
    );
    const pwmValue = dutyCycleToPwmValue(dutyCycle);
    const { status, systemStability, stabilityScore } = buildStatus(voltage, targetVoltage);

    let insertResult;

    if (req.auth.mode === "user") {
      const supabase = createUserScopedSupabase(req.auth.token);
      insertResult = await supabase
        .from("readings")
        .insert({
          user_id: userId,
          voltage,
          duty_cycle: dutyCycle,
          pwm_value: pwmValue,
          target_voltage: targetVoltage,
          ai_status: aiStatus,
          stability_score: stabilityScore,
          controller_mode: controllerMode,
          status,
        })
        .select(
          "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, controller_mode, created_at",
        )
        .single();
    } else {
      insertResult = await supabaseAdmin
        .from("readings")
        .insert({
          user_id: userId,
          voltage,
          duty_cycle: dutyCycle,
          pwm_value: pwmValue,
          target_voltage: targetVoltage,
          ai_status: aiStatus,
          stability_score: stabilityScore,
          controller_mode: controllerMode,
          status,
        })
        .select(
          "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, controller_mode, created_at",
        )
        .single();
    }

    if (insertResult.error) {
      throw new Error(insertResult.error.message);
    }

    res.status(201).json({
      duty_cycle: dutyCycle,
      pwm_value: pwmValue,
      voltage,
      status,
      ai_status: aiStatus,
      system_stability: systemStability,
      target_voltage: targetVoltage,
      stability_score: stabilityScore,
      reading: insertResult.data,
      model: {
        selectedModel: controllerMode === "PID" ? "PID" : "Linear Regression",
        controllerMode,
        ...diagnostics,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function heartbeatHandler(req, res, next) {
  try {
    const userId = req.auth.user.id;
    const deviceName = parseOptionalString(req.body?.device_name, "ESP32 Boost Converter");
    const profile = await updateHeartbeat(userId, deviceName);
    demoActivationState.set(userId, true);
    const heartbeat = getHeartbeatStatus(profile.last_heartbeat_at);

    res.json({
      ok: true,
      hardware: {
        deviceName: profile.device_name,
        targetVoltage: profile.target_voltage,
        controllerMode: parseControllerMode(profile.controller_mode),
        ...heartbeat,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getUserReadingsHandler(req, res, next) {
  try {
    await ensureDemoReadings(req.auth.user.id, req.auth.token);

    const supabase = createUserScopedSupabase(req.auth.token);
    const { data, error } = await supabase
      .from("readings")
      .select(
        "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, controller_mode, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      throw new Error(error.message);
    }

    const latest = data?.[0] || null;
    const hardwareProfile = await getUserHardwareProfile(req.auth.user.id, req.auth.token);
    const heartbeat = getHeartbeatStatus(hardwareProfile?.last_heartbeat_at);
    const chartData = [...(data || [])]
      .reverse()
      .map((reading) => ({
        time: reading.created_at,
        voltage: reading.voltage,
        dutyCycle: reading.duty_cycle,
        pwmValue: reading.pwm_value,
        stabilityScore: reading.stability_score,
        controllerMode: parseControllerMode(reading.controller_mode),
      }));
    const comparison = buildControllerComparison(data || []);

    res.json({
      latest,
      readings: data || [],
      chartData,
      analytics: summarizeReadings(data || []),
      comparison,
      device: {
        targetVoltage: resolveTargetVoltage(hardwareProfile?.target_voltage),
        pwmResolutionBits: env.pwmResolutionBits,
        pwmMaxValue: 2 ** env.pwmResolutionBits - 1,
        controllerMode: parseControllerMode(hardwareProfile?.controller_mode),
        simulationMode: env.demoMode,
        hardware: {
          deviceName: hardwareProfile?.device_name ?? "ESP32 Boost Converter",
          ...heartbeat,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateControllerModeHandler(req, res, next) {
  try {
    const controllerMode = parseControllerMode(req.body?.controller_mode);
    const supabase = createUserScopedSupabase(req.auth.token);
    const { data, error } = await supabase
      .from("user_profiles")
      .update({
        controller_mode: controllerMode,
        updated_at: new Date().toISOString(),
      })
      .eq("id", req.auth.user.id)
      .select("id, controller_mode, target_voltage")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    res.json({
      ok: true,
      controllerMode: parseControllerMode(data.controller_mode),
      targetVoltage: data.target_voltage,
    });
  } catch (error) {
    next(error);
  }
}
