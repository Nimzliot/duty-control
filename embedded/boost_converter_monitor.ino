#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>

// Wi-Fi and backend configuration
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* BACKEND_URL = "http://192.168.1.100:5000/api/data";
const char* HEARTBEAT_URL = "http://192.168.1.100:5000/api/data/heartbeat";
const char* DEVICE_NAME = "ESP32 Boost Converter";

// PWM output configuration
const int PWM_PIN = 25;
const int PWM_FREQUENCY_HZ = 20000;
const int PWM_RESOLUTION_BITS = 8;
const int PWM_MAX_VALUE = (1 << PWM_RESOLUTION_BITS) - 1;
const float MIN_DUTY_CYCLE = 10.0f;
const float MAX_DUTY_CYCLE = 90.0f;
const float STARTUP_DUTY_CYCLE = 35.0f;
const float SAFE_FALLBACK_DUTY_CYCLE = 25.0f;
const float DUTY_SLEW_LIMIT = 4.0f;
const float DUTY_SMOOTHING_ALPHA = 0.65f;

// Voltage sensing configuration
const int SENSOR_PIN = 34;
const int ADC_RESOLUTION = 4095;
const float ADC_REFERENCE_VOLTAGE = 3.3f;
const float VOLTAGE_DIVIDER_RATIO = 5.0f;
const int SAMPLE_COUNT = 15;
const int TRIM_COUNT = 2;
const float VOLTAGE_FILTER_ALPHA = 0.7f;
const float SENSOR_DROPOUT_VOLTAGE = 0.20f;
const float MAX_SAMPLE_STEP_VOLTAGE = 4.0f;
const float MAX_SAFE_OUTPUT_VOLTAGE = 28.0f;

// Control loop timing
const unsigned long CONTROL_INTERVAL_MS = 1000;
const unsigned long HEARTBEAT_INTERVAL_MS = 5000;
const unsigned long WIFI_RECONNECT_TIMEOUT_MS = 10000;
const unsigned long HTTP_TIMEOUT_MS = 1500;
unsigned long lastControlTime = 0;
unsigned long lastHeartbeatTime = 0;

// Control state
float currentDutyCycle = STARTUP_DUTY_CYCLE;
int currentPwmValue = 0;
String currentStatus = "Initializing";
float filteredVoltage = 0.0f;
float lastValidVoltage = 0.0f;
bool hasFilteredVoltage = false;
int consecutiveInvalidReadings = 0;
int consecutiveBackendFailures = 0;

struct VoltageSample {
  int rawAdc;
  float pinVoltage;
  float outputVoltage;
  bool valid;
};

float clampFloat(float value, float minValue, float maxValue) {
  if (value < minValue) {
    return minValue;
  }

  if (value > maxValue) {
    return maxValue;
  }

  return value;
}

float blendFloat(float previousValue, float nextValue, float alpha) {
  return previousValue * alpha + nextValue * (1.0f - alpha);
}

int dutyCycleToPwmValue(float dutyCycle) {
  return static_cast<int>(roundf((dutyCycle / 100.0f) * PWM_MAX_VALUE));
}

void applyDutyCycle(float dutyCycle) {
  currentDutyCycle = clampFloat(dutyCycle, MIN_DUTY_CYCLE, MAX_DUTY_CYCLE);
  currentPwmValue = dutyCycleToPwmValue(currentDutyCycle);
  ledcWrite(PWM_PIN, currentPwmValue);
}

void applySmoothedDutyCycle(float requestedDutyCycle) {
  const float boundedRequest = clampFloat(requestedDutyCycle, MIN_DUTY_CYCLE, MAX_DUTY_CYCLE);
  const float blendedDutyCycle = blendFloat(
    currentDutyCycle,
    boundedRequest,
    DUTY_SMOOTHING_ALPHA,
  );
  const float limitedDutyCycle = clampFloat(
    blendedDutyCycle,
    currentDutyCycle - DUTY_SLEW_LIMIT,
    currentDutyCycle + DUTY_SLEW_LIMIT,
  );

  applyDutyCycle(limitedDutyCycle);
}

void connectToWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("Connecting to Wi-Fi");

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.print("Wi-Fi connected. IP: ");
  Serial.println(WiFi.localIP());
}

void ensureWiFiConnection() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  Serial.println("Wi-Fi disconnected. Reconnecting...");
  WiFi.disconnect();
  WiFi.reconnect();

  const unsigned long reconnectStart = millis();

  while (
    WiFi.status() != WL_CONNECTED &&
    millis() - reconnectStart < WIFI_RECONNECT_TIMEOUT_MS
  ) {
    delay(250);
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("Wi-Fi reconnected.");
  } else {
    Serial.println("Wi-Fi reconnect attempt timed out.");
  }
}

void sortSamples(int* values, int count) {
  for (int index = 0; index < count - 1; index++) {
    for (int nextIndex = index + 1; nextIndex < count; nextIndex++) {
      if (values[nextIndex] < values[index]) {
        const int temp = values[index];
        values[index] = values[nextIndex];
        values[nextIndex] = temp;
      }
    }
  }
}

VoltageSample readVoltageSample() {
  int samples[SAMPLE_COUNT];

  for (int sample = 0; sample < SAMPLE_COUNT; sample++) {
    samples[sample] = analogRead(SENSOR_PIN);
    delay(4);
  }

  sortSamples(samples, SAMPLE_COUNT);

  long adcTotal = 0;
  int usedSamples = 0;

  for (int sample = TRIM_COUNT; sample < SAMPLE_COUNT - TRIM_COUNT; sample++) {
    adcTotal += samples[sample];
    usedSamples += 1;
  }

  const int adcAverage = static_cast<int>(roundf(adcTotal / static_cast<float>(usedSamples)));
  const float pinVoltage =
    (adcAverage / static_cast<float>(ADC_RESOLUTION)) * ADC_REFERENCE_VOLTAGE;
  const float outputVoltage = pinVoltage * VOLTAGE_DIVIDER_RATIO;
  const bool valid = pinVoltage >= 0.0f && pinVoltage <= ADC_REFERENCE_VOLTAGE + 0.05f;

  return {
    adcAverage,
    pinVoltage,
    outputVoltage,
    valid,
  };
}

bool updateFilteredVoltage(const VoltageSample& sample, float& stableVoltage) {
  if (!sample.valid) {
    consecutiveInvalidReadings += 1;
    stableVoltage = hasFilteredVoltage ? filteredVoltage : 0.0f;
    return false;
  }

  if (sample.outputVoltage <= SENSOR_DROPOUT_VOLTAGE && lastValidVoltage > 2.0f) {
    consecutiveInvalidReadings += 1;
    stableVoltage = filteredVoltage;
    return false;
  }

  if (
    hasFilteredVoltage &&
    fabsf(sample.outputVoltage - filteredVoltage) > MAX_SAMPLE_STEP_VOLTAGE &&
    sample.outputVoltage < filteredVoltage
  ) {
    consecutiveInvalidReadings += 1;
    stableVoltage = filteredVoltage;
    return false;
  }

  consecutiveInvalidReadings = 0;

  if (!hasFilteredVoltage) {
    filteredVoltage = sample.outputVoltage;
    hasFilteredVoltage = true;
  } else {
    filteredVoltage = blendFloat(filteredVoltage, sample.outputVoltage, VOLTAGE_FILTER_ALPHA);
  }

  lastValidVoltage = filteredVoltage;
  stableVoltage = filteredVoltage;
  return true;
}

float extractJsonNumber(const String& payload, const String& key, float fallbackValue) {
  const String pattern = "\"" + key + "\":";
  const int start = payload.indexOf(pattern);

  if (start < 0) {
    return fallbackValue;
  }

  int valueStart = start + pattern.length();

  while (valueStart < payload.length() && payload[valueStart] == ' ') {
    valueStart++;
  }

  int valueEnd = valueStart;

  while (valueEnd < payload.length()) {
    const char current = payload[valueEnd];

    if ((current < '0' || current > '9') && current != '.' && current != '-') {
      break;
    }

    valueEnd++;
  }

  return payload.substring(valueStart, valueEnd).toFloat();
}

String extractJsonString(const String& payload, const String& key, const String& fallbackValue) {
  const String pattern = "\"" + key + "\":\"";
  const int start = payload.indexOf(pattern);

  if (start < 0) {
    return fallbackValue;
  }

  const int valueStart = start + pattern.length();
  const int valueEnd = payload.indexOf("\"", valueStart);

  if (valueEnd < 0) {
    return fallbackValue;
  }

  return payload.substring(valueStart, valueEnd);
}

bool requestDutyCycle(float measuredVoltage, float& backendDutyCycle, String& status) {
  ensureWiFiConnection();

  if (WiFi.status() != WL_CONNECTED) {
    status = "Offline";
    return false;
  }

  HTTPClient http;
  http.begin(BACKEND_URL);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  const String requestBody =
    "{\"voltage\":" + String(measuredVoltage, 3) + ",\"device_name\":\"" + String(DEVICE_NAME) + "\"}";
  const int httpCode = http.POST(requestBody);

  if (httpCode <= 0) {
    Serial.print("HTTP POST failed: ");
    Serial.println(http.errorToString(httpCode));
    http.end();
    status = "HTTP Error";
    consecutiveBackendFailures += 1;
    return false;
  }

  const String responseBody = http.getString();
  http.end();

  if (httpCode < 200 || httpCode >= 300) {
    Serial.print("Backend returned HTTP ");
    Serial.println(httpCode);
    Serial.println(responseBody);
    status = "Backend Error";
    consecutiveBackendFailures += 1;
    return false;
  }

  backendDutyCycle = extractJsonNumber(responseBody, "duty_cycle", currentDutyCycle);
  status = extractJsonString(responseBody, "status", "Stable");
  consecutiveBackendFailures = 0;
  return true;
}

void sendHeartbeat() {
  ensureWiFiConnection();

  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  http.begin(HEARTBEAT_URL);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  const String requestBody = "{\"device_name\":\"" + String(DEVICE_NAME) + "\"}";
  const int httpCode = http.POST(requestBody);

  if (httpCode <= 0) {
    Serial.print("Heartbeat failed: ");
    Serial.println(http.errorToString(httpCode));
    http.end();
    return;
  }

  if (httpCode < 200 || httpCode >= 300) {
    Serial.print("Heartbeat HTTP ");
    Serial.println(httpCode);
    Serial.println(http.getString());
    http.end();
    return;
  }

  http.end();
}

void handleSafety(float voltage) {
  if (voltage >= MAX_SAFE_OUTPUT_VOLTAGE) {
    applyDutyCycle(MIN_DUTY_CYCLE);
    currentStatus = "Overvoltage Protection";
    return;
  }

  if (consecutiveInvalidReadings >= 3) {
    applyDutyCycle(SAFE_FALLBACK_DUTY_CYCLE);
    currentStatus = "Sensor Fault Hold";
    return;
  }

  if (consecutiveBackendFailures >= 4) {
    applyDutyCycle(SAFE_FALLBACK_DUTY_CYCLE);
    currentStatus = "Backend Timeout Hold";
  }
}

void printControlState(const VoltageSample& sample, float stableVoltage) {
  Serial.println("------------------------------------");
  Serial.print("Raw ADC          : ");
  Serial.println(sample.rawAdc);

  Serial.print("GPIO34 Voltage   : ");
  Serial.print(sample.pinVoltage, 3);
  Serial.println(" V");

  Serial.print("Measured Voltage : ");
  Serial.print(stableVoltage, 3);
  Serial.println(" V");

  Serial.print("Duty Cycle       : ");
  Serial.print(currentDutyCycle, 2);
  Serial.println(" %");

  Serial.print("PWM Value        : ");
  Serial.println(currentPwmValue);

  Serial.print("Invalid Samples  : ");
  Serial.println(consecutiveInvalidReadings);

  Serial.print("System Status    : ");
  Serial.println(currentStatus);
}

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  analogSetPinAttenuation(SENSOR_PIN, ADC_11db);

  const bool pwmAttached = ledcAttach(PWM_PIN, PWM_FREQUENCY_HZ, PWM_RESOLUTION_BITS);

  if (!pwmAttached) {
    Serial.println("Failed to attach PWM to GPIO25.");

    while (true) {
      delay(1000);
    }
  }

  applyDutyCycle(STARTUP_DUTY_CYCLE);
  delay(1000);

  Serial.println("====================================");
  Serial.println("ESP32 Boost Converter Controller");
  Serial.println("Mode: Closed-loop PWM duty control");
  Serial.println("PWM Pin: GPIO25 | Sensor Pin: GPIO34");
  Serial.println("Features: filtered sensing, slew-limited PWM, safety hold");
  Serial.println("====================================");

  connectToWiFi();
}

void loop() {
  const unsigned long currentTime = millis();

  if (currentTime - lastHeartbeatTime >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatTime = currentTime;
    sendHeartbeat();
  }

  if (currentTime - lastControlTime < CONTROL_INTERVAL_MS) {
    return;
  }

  lastControlTime = currentTime;

  const VoltageSample sample = readVoltageSample();
  float stableVoltage = hasFilteredVoltage ? filteredVoltage : 0.0f;
  const bool validSample = updateFilteredVoltage(sample, stableVoltage);

  if (!validSample) {
    handleSafety(stableVoltage);
    printControlState(sample, stableVoltage);
    return;
  }

  if (stableVoltage >= MAX_SAFE_OUTPUT_VOLTAGE) {
    handleSafety(stableVoltage);
    printControlState(sample, stableVoltage);
    return;
  }

  float backendDutyCycle = currentDutyCycle;
  String responseStatus = currentStatus;

  if (requestDutyCycle(stableVoltage, backendDutyCycle, responseStatus)) {
    applySmoothedDutyCycle(backendDutyCycle);
    currentStatus = responseStatus;
  } else {
    currentStatus = responseStatus;
    handleSafety(stableVoltage);
  }

  printControlState(sample, stableVoltage);
}
