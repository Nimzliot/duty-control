function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function blend(previousValue, nextValue, alpha) {
  return previousValue * alpha + nextValue * (1 - alpha);
}

function buildTrainingPairs(readings, windowSize) {
  return readings
    .slice(-windowSize)
    .map((reading) => ({
      x: Number(reading.voltage),
      y: Number(reading.duty_cycle),
    }))
    .filter((pair) => Number.isFinite(pair.x) && Number.isFinite(pair.y));
}

function calculateR2(actual, predicted) {
  if (actual.length < 2) {
    return 0;
  }

  const actualMean = mean(actual);
  const ssRes = actual.reduce(
    (sum, value, index) => sum + (value - predicted[index]) ** 2,
    0,
  );
  const ssTot = actual.reduce((sum, value) => sum + (value - actualMean) ** 2, 0);

  if (ssTot === 0) {
    return 1;
  }

  return 1 - ssRes / ssTot;
}

function fitLinearRegression(pairs) {
  const xs = pairs.map((pair) => pair.x);
  const ys = pairs.map((pair) => pair.y);
  const xMean = mean(xs);
  const yMean = mean(ys);

  let numerator = 0;
  let denominator = 0;

  for (let index = 0; index < pairs.length; index += 1) {
    numerator += (xs[index] - xMean) * (ys[index] - yMean);
    denominator += (xs[index] - xMean) ** 2;
  }

  const slope = denominator === 0 ? 0 : numerator / denominator;
  const intercept = yMean - slope * xMean;

  return {
    predict(input) {
      return intercept + slope * input;
    },
    diagnostics: {
      slope,
      intercept,
    },
  };
}

function estimateWarmupDutyCycle(currentVoltage, config, lastDutyCycle = null) {
  const errorRatio =
    config.targetVoltage > 0
      ? (config.targetVoltage - currentVoltage) / config.targetVoltage
      : 0;
  const baselineDuty =
    lastDutyCycle !== null && Number.isFinite(lastDutyCycle)
      ? lastDutyCycle
      : config.defaultDutyCycle;

  return clamp(
    baselineDuty + errorRatio * 18,
    config.minDutyCycle,
    config.maxDutyCycle,
  );
}

function summarizeHistory(readings, targetVoltage, integralLimit) {
  const recentReadings = readings.slice(-12);
  const errors = recentReadings.map((reading) => targetVoltage - Number(reading.voltage));
  const lastVoltage =
    recentReadings.length > 0 ? Number(recentReadings[recentReadings.length - 1].voltage) : null;
  const lastDutyCycle =
    recentReadings.length > 0
      ? Number(recentReadings[recentReadings.length - 1].duty_cycle)
      : null;
  const lastError = errors.length > 0 ? errors[errors.length - 1] : 0;
  const previousError = errors.length > 1 ? errors[errors.length - 2] : lastError;
  const integral = clamp(
    errors.reduce((sum, error) => sum + error, 0),
    -integralLimit,
    integralLimit,
  );

  return {
    lastVoltage,
    lastDutyCycle,
    lastError,
    previousError,
    integral,
  };
}

function applyDutyConstraints(candidateDutyCycle, config, previousDutyCycle) {
  const boundedDutyCycle = clamp(
    candidateDutyCycle,
    config.minDutyCycle,
    config.maxDutyCycle,
  );

  if (!Number.isFinite(previousDutyCycle)) {
    return boundedDutyCycle;
  }

  return clamp(
    boundedDutyCycle,
    previousDutyCycle - config.maxDutyStep,
    previousDutyCycle + config.maxDutyStep,
  );
}

function buildDropoutResponse(currentVoltage, config, previousDutyCycle) {
  const fallbackDutyCycle = applyDutyConstraints(
    Number.isFinite(previousDutyCycle) ? previousDutyCycle : config.defaultDutyCycle,
    config,
    previousDutyCycle,
  );

  return {
    dutyCycle: Number(fallbackDutyCycle.toFixed(2)),
    aiStatus: "Sensor Dropout Hold",
    diagnostics: {
      model: "Protected Hold",
      trainingSamples: 0,
      r2: 0,
      selectionReason:
        "Voltage sample was below the dropout threshold, so the last safe duty cycle was held",
    },
  };
}

function buildOvervoltageResponse(config) {
  return {
    dutyCycle: Number(config.minDutyCycle.toFixed(2)),
    aiStatus: "Overvoltage Protection",
    diagnostics: {
      model: "Protection Clamp",
      trainingSamples: 0,
      r2: 0,
      selectionReason:
        "Measured voltage exceeded the configured overvoltage cutoff, so duty cycle was clamped low",
    },
  };
}

export function predictLinearRegressionDutyCycle(readings, currentVoltage, config) {
  const pairs = buildTrainingPairs(readings, config.regressionWindowSize);
  const history = summarizeHistory(readings, config.targetVoltage, config.pidIntegralLimit);
  const latestDutyCycle = history.lastDutyCycle;

  if (currentVoltage <= config.sensorDropoutVoltage) {
    return buildDropoutResponse(currentVoltage, config, latestDutyCycle);
  }

  if (currentVoltage >= config.overvoltageCutoff) {
    return buildOvervoltageResponse(config);
  }

  if (pairs.length < config.minTrainingSamples) {
    const warmupDutyCycle = estimateWarmupDutyCycle(
      currentVoltage,
      config,
      latestDutyCycle,
    );
    const limitedDutyCycle = applyDutyConstraints(
      warmupDutyCycle,
      config,
      latestDutyCycle,
    );

    return {
      dutyCycle: Number(limitedDutyCycle.toFixed(2)),
      aiStatus: "Warmup",
      diagnostics: {
        model: "Linear Regression + Feedback",
        trainingSamples: pairs.length,
        r2: 0,
        slope: 0,
        intercept: limitedDutyCycle,
        selectionReason:
          "Using bounded warmup feedback until enough voltage and duty-cycle samples exist",
      },
    };
  }

  const regression = fitLinearRegression(pairs);
  const regressionDutyCycle = regression.predict(currentVoltage);
  const error = config.targetVoltage - currentVoltage;
  const derivative = error - history.lastError;
  const feedbackDutyCycle =
    regressionDutyCycle + config.feedbackKp * error - config.derivativeKd * derivative;
  const smoothedDutyCycle =
    latestDutyCycle !== null && Number.isFinite(latestDutyCycle)
      ? blend(latestDutyCycle, feedbackDutyCycle, config.smoothingBlend)
      : feedbackDutyCycle;
  const dutyCycle = applyDutyConstraints(
    smoothedDutyCycle,
    config,
    latestDutyCycle,
  );
  const actual = pairs.map((pair) => pair.y);
  const predicted = pairs.map((pair) => regression.predict(pair.x));
  const r2 = calculateR2(actual, predicted);

  return {
    dutyCycle: Number(dutyCycle.toFixed(2)),
    aiStatus: "Linear Regression",
    diagnostics: {
      model: "Linear Regression + Feedback",
      trainingSamples: pairs.length,
      r2: Number(r2.toFixed(4)),
      feedbackKp: config.feedbackKp,
      derivativeKd: config.derivativeKd,
      maxDutyStep: config.maxDutyStep,
      smoothingBlend: config.smoothingBlend,
      ...regression.diagnostics,
      selectionReason:
        "Linear regression provides a feed-forward estimate that is damped with bounded feedback correction",
    },
  };
}

export function predictPidDutyCycle(readings, currentVoltage, config) {
  const history = summarizeHistory(readings, config.targetVoltage, config.pidIntegralLimit);
  const latestDutyCycle =
    Number.isFinite(history.lastDutyCycle) ? history.lastDutyCycle : config.defaultDutyCycle;

  if (currentVoltage <= config.sensorDropoutVoltage) {
    return buildDropoutResponse(currentVoltage, config, latestDutyCycle);
  }

  if (currentVoltage >= config.overvoltageCutoff) {
    return buildOvervoltageResponse(config);
  }

  const currentError = config.targetVoltage - currentVoltage;
  const derivative = currentError - history.previousError;
  const correction =
    config.pidKp * currentError +
    config.pidKi * history.integral +
    config.pidKd * derivative;
  const candidateDutyCycle = latestDutyCycle + correction;
  const dampedDutyCycle = blend(latestDutyCycle, candidateDutyCycle, config.smoothingBlend);
  const dutyCycle = applyDutyConstraints(dampedDutyCycle, config, latestDutyCycle);

  return {
    dutyCycle: Number(dutyCycle.toFixed(2)),
    aiStatus: "PID Controller",
    diagnostics: {
      model: "PID",
      trainingSamples: readings.length,
      r2: null,
      kp: config.pidKp,
      ki: config.pidKi,
      kd: config.pidKd,
      maxDutyStep: config.maxDutyStep,
      smoothingBlend: config.smoothingBlend,
      integral: Number(history.integral.toFixed(4)),
      derivative: Number(derivative.toFixed(4)),
      lastError: Number(history.lastError.toFixed(4)),
      currentError: Number(currentError.toFixed(4)),
      selectionReason:
        "Duty cycle updated using bounded PID terms with damping and anti-windup behavior",
    },
  };
}

export function predictDutyCycle(readings, currentVoltage, config) {
  if (config.controllerMode === "PID") {
    return predictPidDutyCycle(readings, currentVoltage, config);
  }

  return predictLinearRegressionDutyCycle(readings, currentVoltage, config);
}
