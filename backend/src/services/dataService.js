import { env } from "../config/env.js";
import { createUserScopedSupabase, supabaseAdmin } from "../config/supabase.js";
import { predictDutyCycle } from "./mlService.js";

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
      "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, created_at",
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

function buildStatus(voltage) {
  const error = env.targetVoltage - voltage;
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
    100 - Math.abs((error / env.targetVoltage) * 100),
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
    .select("id, device_name, last_heartbeat_at, hardware_status, target_voltage")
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
    .select("id, device_name, target_voltage, last_heartbeat_at, hardware_status")
    .eq("id", userId)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function ingestReadingHandler(req, res, next) {
  try {
    const voltage = parseVoltage(req.body?.voltage);

    if (voltage === null) {
      return res.status(400).json({ error: "A numeric voltage value is required." });
    }

    const userId = req.auth.user.id;
    const hardwareProfile = await getUserHardwareProfile(userId, req.auth.token);
    const targetVoltage = hardwareProfile?.target_voltage ?? env.targetVoltage;

    await updateHeartbeat(
      userId,
      parseOptionalString(req.body?.device_name, "ESP32 Boost Converter"),
    );
    const history = await getRecentReadingsForUser(userId);
    const { dutyCycle, aiStatus, diagnostics } = predictDutyCycle(
      history,
      voltage,
      {
        targetVoltage,
        defaultDutyCycle: env.defaultDutyCycle,
        minDutyCycle: env.minDutyCycle,
        maxDutyCycle: env.maxDutyCycle,
      },
    );
    const pwmValue = dutyCycleToPwmValue(dutyCycle);
    const { status, systemStability, stabilityScore } = buildStatus(voltage);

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
          status,
        })
        .select(
          "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, created_at",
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
          status,
        })
        .select(
          "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, created_at",
        )
        .single();
    }

    if (insertResult.error) {
      throw new Error(insertResult.error.message);
    }

    res.status(201).json({
      duty_cycle: dutyCycle,
      pwm_value: pwmValue,
      status,
      ai_status: aiStatus,
      system_stability: systemStability,
      target_voltage: targetVoltage,
      stability_score: stabilityScore,
      reading: insertResult.data,
      model: {
        selectedModel: "Linear Regression",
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
    const heartbeat = getHeartbeatStatus(profile.last_heartbeat_at);

    res.json({
      ok: true,
      hardware: {
        deviceName: profile.device_name,
        targetVoltage: profile.target_voltage,
        ...heartbeat,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getUserReadingsHandler(req, res, next) {
  try {
    const supabase = createUserScopedSupabase(req.auth.token);
    const { data, error } = await supabase
      .from("readings")
      .select(
        "id, user_id, voltage, duty_cycle, pwm_value, target_voltage, ai_status, stability_score, status, created_at",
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
      }));

    res.json({
      latest,
      readings: data || [],
      chartData,
      analytics: summarizeReadings(data || []),
      device: {
        targetVoltage: hardwareProfile?.target_voltage ?? env.targetVoltage,
        pwmResolutionBits: env.pwmResolutionBits,
        pwmMaxValue: 2 ** env.pwmResolutionBits - 1,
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
