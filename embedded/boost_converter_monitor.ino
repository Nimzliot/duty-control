#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* BACKEND_URL = "http://192.168.1.100:5000/api/data";
const char* HEARTBEAT_URL = "http://192.168.1.100:5000/api/data/heartbeat";
const char* DEVICE_NAME = "ESP32 Boost Converter";
const char* DEVICE_USER_ID = "";

const int PWM_PIN = 25;
const int PWM_FREQUENCY_HZ = 20000;
const int PWM_RESOLUTION_BITS = 8;
const int PWM_MAX_VALUE = (1 << PWM_RESOLUTION_BITS) - 1;

const int SENSOR_PIN = 34;
const int ADC_RESOLUTION = 4095;
const float VOLTAGE_DIVIDER_RATIO = 11.0f;
const float VOLTAGE_CALIBRATION_FACTOR = 1.0f;
const int ADC_SATURATION_THRESHOLD = 4090;

const float MIN_DUTY = 10.0f;
const float MAX_DUTY = 85.0f;
const float START_DUTY = 35.0f;
const float DUTY_STEP_LIMIT = 4.0f;
const float FILTER_ALPHA = 0.7f;
const float MAX_SAFE_VOLTAGE = 28.0f;

const unsigned long CONTROL_INTERVAL_MS = 1000;
const unsigned long HEARTBEAT_INTERVAL_MS = 5000;

float currentDuty = START_DUTY;
float filteredVoltage = 0.0f;
bool hasFilteredVoltage = false;
int latestAdc = 0;
float latestPinVoltage = 0.0f;
bool latestAdcSaturated = false;
unsigned long lastControlTime = 0;
unsigned long lastHeartbeatTime = 0;

struct VoltageSample {
  int adc;
  float pinVoltage;
  float outputVoltage;
  bool saturated;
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

int dutyToPwm(float duty) {
  return static_cast<int>(roundf((duty / 100.0f) * PWM_MAX_VALUE));
}

void applyDuty(float duty) {
  currentDuty = clampFloat(duty, MIN_DUTY, MAX_DUTY);
  ledcWrite(PWM_PIN, dutyToPwm(currentDuty));
}

void connectWiFi() {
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

VoltageSample readVoltage() {
  long adcTotal = 0;
  long milliVoltTotal = 0;
  const int sampleCount = 10;

  for (int index = 0; index < sampleCount; index++) {
    adcTotal += analogRead(SENSOR_PIN);
    milliVoltTotal += analogReadMilliVolts(SENSOR_PIN);
    delay(5);
  }

  const int adcAverage = static_cast<int>(roundf(adcTotal / static_cast<float>(sampleCount)));
  const float pinVoltage = (milliVoltTotal / static_cast<float>(sampleCount)) / 1000.0f;
  const float outputVoltage = pinVoltage * VOLTAGE_DIVIDER_RATIO * VOLTAGE_CALIBRATION_FACTOR;

  latestAdc = adcAverage;
  latestPinVoltage = pinVoltage;
  latestAdcSaturated = adcAverage >= ADC_SATURATION_THRESHOLD;

  return { adcAverage, pinVoltage, outputVoltage, latestAdcSaturated };
}

float filterVoltage(float voltage) {
  if (!hasFilteredVoltage) {
    filteredVoltage = voltage;
    hasFilteredVoltage = true;
  } else {
    filteredVoltage = FILTER_ALPHA * filteredVoltage + (1.0f - FILTER_ALPHA) * voltage;
  }

  return filteredVoltage;
}

float extractDutyCycle(const String& response, float fallbackDuty) {
  const String pattern = "\"duty_cycle\":";
  const int start = response.indexOf(pattern);

  if (start < 0) {
    return fallbackDuty;
  }

  return response.substring(start + pattern.length()).toFloat();
}

String extractStatus(const String& response, const String& fallbackStatus) {
  const String pattern = "\"status\":\"";
  const int start = response.indexOf(pattern);

  if (start < 0) {
    return fallbackStatus;
  }

  const int valueStart = start + pattern.length();
  const int valueEnd = response.indexOf("\"", valueStart);

  if (valueEnd < 0) {
    return fallbackStatus;
  }

  return response.substring(valueStart, valueEnd);
}

bool requestDuty(float voltage, float& backendDuty, String& status) {
  if (WiFi.status() != WL_CONNECTED) {
    status = "Offline";
    return false;
  }

  HTTPClient http;
  http.begin(BACKEND_URL);
  http.setTimeout(1500);
  http.addHeader("Content-Type", "application/json");

  String body =
    "{\"voltage\":" + String(voltage, 3) + ",\"device_name\":\"" + String(DEVICE_NAME) + "\"";

  if (String(DEVICE_USER_ID).length() > 0) {
    body += ",\"user_id\":\"" + String(DEVICE_USER_ID) + "\"";
  }

  body += "}";

  const int httpCode = http.POST(body);

  if (httpCode <= 0) {
    Serial.print("HTTP POST failed: ");
    Serial.println(http.errorToString(httpCode));
    http.end();
    status = "HTTP Error";
    return false;
  }

  const String response = http.getString();
  http.end();

  if (httpCode < 200 || httpCode >= 300) {
    Serial.print("Backend returned HTTP ");
    Serial.println(httpCode);
    Serial.println(response);
    status = "Backend Error";
    return false;
  }

  backendDuty = extractDutyCycle(response, currentDuty);
  status = extractStatus(response, "Stable");
  return true;
}

void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  http.begin(HEARTBEAT_URL);
  http.setTimeout(1500);
  http.addHeader("Content-Type", "application/json");

  String body = "{\"device_name\":\"" + String(DEVICE_NAME) + "\"";

  if (String(DEVICE_USER_ID).length() > 0) {
    body += ",\"user_id\":\"" + String(DEVICE_USER_ID) + "\"";
  }

  body += "}";
  http.POST(body);
  http.end();
}

void printState(float voltage, const String& status) {
  Serial.println("------------------------------------");
  Serial.print("Raw ADC          : ");
  Serial.println(latestAdc);

  Serial.print("GPIO34 Voltage   : ");
  Serial.print(latestPinVoltage, 3);
  Serial.println(" V");

  Serial.print("Measured Voltage : ");
  Serial.print(voltage, 3);
  Serial.println(" V");

  Serial.print("Duty Cycle       : ");
  Serial.print(currentDuty, 2);
  Serial.println(" %");

  Serial.print("PWM Value        : ");
  Serial.println(dutyToPwm(currentDuty));

  Serial.print("System Status    : ");
  Serial.println(status);

  if (latestAdcSaturated) {
    Serial.println("Warning          : ADC saturated, increase divider ratio or lower GPIO34 voltage.");
  }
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

  applyDuty(START_DUTY);

  Serial.println("====================================");
  Serial.println("ESP32 Boost Converter Controller");
  Serial.println("Simple Wi-Fi backend control");
  Serial.println("====================================");

  connectWiFi();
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

  const VoltageSample sample = readVoltage();
  const float stableVoltage = filterVoltage(sample.outputVoltage);

  if (sample.saturated) {
    applyDuty(MIN_DUTY);
    printState(stableVoltage, "Sensor Saturated");
    return;
  }

  if (stableVoltage >= MAX_SAFE_VOLTAGE) {
    applyDuty(MIN_DUTY);
    printState(stableVoltage, "Overvoltage Protection");
    return;
  }

  float backendDuty = currentDuty;
  String status = "Idle";

  if (requestDuty(stableVoltage, backendDuty, status)) {
    const float smoothedDuty = 0.7f * currentDuty + 0.3f * backendDuty;
    const float limitedDuty = clampFloat(
      smoothedDuty,
      currentDuty - DUTY_STEP_LIMIT,
      currentDuty + DUTY_STEP_LIMIT
    );
    applyDuty(limitedDuty);
  }

  printState(stableVoltage, status);
}
