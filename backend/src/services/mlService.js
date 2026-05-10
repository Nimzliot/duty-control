function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function buildTrainingPairs(readings) {
  return readings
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
    baselineDuty + errorRatio * 24,
    config.minDutyCycle,
    config.maxDutyCycle,
  );
}

export function predictDutyCycle(readings, currentVoltage, config) {
  const pairs = buildTrainingPairs(readings);
  const latestDutyCycle =
    readings.length > 0 ? Number(readings[readings.length - 1].duty_cycle) : null;

  if (pairs.length < 2) {
    const warmupDutyCycle = estimateWarmupDutyCycle(
      currentVoltage,
      config,
      latestDutyCycle,
    );

    return {
      dutyCycle: Number(warmupDutyCycle.toFixed(2)),
      aiStatus: "Warmup",
      diagnostics: {
        model: "Linear Regression",
        trainingSamples: pairs.length,
        r2: 0,
        slope: 0,
        intercept: warmupDutyCycle,
        selectionReason: "Using feedback warmup until enough voltage and duty-cycle samples exist",
      },
    };
  }

  const regression = fitLinearRegression(pairs);
  const rawPrediction = regression.predict(currentVoltage);
  const actual = pairs.map((pair) => pair.y);
  const predicted = pairs.map((pair) => regression.predict(pair.x));
  const r2 = calculateR2(actual, predicted);
  const dutyCycle = clamp(rawPrediction, config.minDutyCycle, config.maxDutyCycle);

  return {
    dutyCycle: Number(dutyCycle.toFixed(2)),
    aiStatus: "Linear Regression",
    diagnostics: {
      model: "Linear Regression",
      trainingSamples: pairs.length,
      r2: Number(r2.toFixed(4)),
      ...regression.diagnostics,
      selectionReason: "Duty cycle predicted from voltage feedback using linear regression",
    },
  };
}
