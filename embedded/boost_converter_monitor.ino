#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>

// =========================================================
// AI-Based Duty Cycle Control for a Boost Converter
// =========================================================
// Flow:
// 1. Read output voltage from the feedback divider on GPIO34
// 2. Send measured voltage to the backend every 2 seconds
// 3. Receive the predicted duty cycle from linear regression
// 4. Update ESP32 PWM output on GPIO25
// 5. Repeat continuously for closed-loop control
// =========================================================

// Wi-Fi and backend configuration
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* BACKEND_URL = "http://192.168.1.100:5000/api/data";
const char* HEARTBEAT_URL = "http://192.168.1.100:5000/api/data/heartbeat";
const char* DEVICE_API_KEY = "replace-with-device-api-key";
const char* DEVICE_NAME = "ESP32 Boost Converter";

// PWM output configuration
const int PWM_PIN = 25;
const int PWM_FREQUENCY_HZ = 20000;
const int PWM_RESOLUTION_BITS = 8;
const int PWM_MAX_VALUE = (1 << PWM_RESOLUTION_BITS) - 1;

// Voltage sensing configuration
const int SENSOR_PIN = 34;
const int ADC_RESOLUTION = 4095;
const float ADC_REFERENCE_VOLTAGE = 3.3f;
const float VOLTAGE_DIVIDER_RATIO = 5.0f;
const int SAMPLE_COUNT = 10;

// Control loop timing
const unsigned long CONTROL_INTERVAL_MS = 2000;
const unsigned long HEARTBEAT_INTERVAL_MS = 5000;
unsigned long lastControlTime = 0;
unsigned long lastHeartbeatTime = 0;

// Control state
float currentDutyCycle = 45.0f;
int currentPwmValue = 0;
String currentStatus = "Initializing";

float clampFloat(float value, float minValue, float maxValue) {
  if (value < minValue) {
    return minValue;
  }

  if (value > maxValue) {
    return maxValue;
  }

  return value;
}

int dutyCycleToPwmValue(float dutyCycle) {
  return static_cast<int>(roundf((dutyCycle / 100.0f) * PWM_MAX_VALUE));
}

void applyDutyCycle(float dutyCycle) {
  currentDutyCycle = clampFloat(dutyCycle, 0.0f, 100.0f);
  currentPwmValue = dutyCycleToPwmValue(currentDutyCycle);
  ledcWrite(PWM_PIN, currentPwmValue);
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

  unsigned long reconnectStart = millis();

  while (WiFi.status() != WL_CONNECTED && millis() - reconnectStart < 10000) {
    delay(250);
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("Wi-Fi reconnected.");
  } else {
    Serial.println("Wi-Fi reconnect attempt timed out.");
  }
}

float readVoltage() {
  long adcTotal = 0;

  for (int sample = 0; sample < SAMPLE_COUNT; sample++) {
    adcTotal += analogRead(SENSOR_PIN);
    delay(10);
  }

  const float adcAverage = adcTotal / static_cast<float>(SAMPLE_COUNT);
  const float sensedVoltage = (adcAverage / ADC_RESOLUTION) * ADC_REFERENCE_VOLTAGE;
  return sensedVoltage * VOLTAGE_DIVIDER_RATIO;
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

bool requestDutyCycle(float measuredVoltage, float& predictedDutyCycle, String& status) {
  ensureWiFiConnection();

  if (WiFi.status() != WL_CONNECTED) {
    status = "Offline";
    return false;
  }

  HTTPClient http;
  http.begin(BACKEND_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-api-key", DEVICE_API_KEY);

  const String requestBody =
    "{\"voltage\":" + String(measuredVoltage, 3) + ",\"device_name\":\"" + String(DEVICE_NAME) + "\"}";
  const int httpCode = http.POST(requestBody);

  if (httpCode <= 0) {
    Serial.print("HTTP POST failed: ");
    Serial.println(http.errorToString(httpCode));
    http.end();
    status = "HTTP Error";
    return false;
  }

  const String responseBody = http.getString();
  http.end();

  if (httpCode < 200 || httpCode >= 300) {
    Serial.print("Backend returned HTTP ");
    Serial.println(httpCode);
    Serial.println(responseBody);
    status = "Backend Error";
    return false;
  }

  predictedDutyCycle = extractJsonNumber(responseBody, "duty_cycle", currentDutyCycle);
  status = extractJsonString(responseBody, "status", "Stable");
  return true;
}

void sendHeartbeat() {
  ensureWiFiConnection();

  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  http.begin(HEARTBEAT_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-api-key", DEVICE_API_KEY);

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

void printControlState(float voltage) {
  Serial.println("------------------------------------");
  Serial.print("Measured Voltage : ");
  Serial.print(voltage, 3);
  Serial.println(" V");

  Serial.print("Duty Cycle       : ");
  Serial.print(currentDutyCycle, 2);
  Serial.println(" %");

  Serial.print("PWM Value        : ");
  Serial.println(currentPwmValue);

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

  applyDutyCycle(currentDutyCycle);

  delay(1000);

  Serial.println("====================================");
  Serial.println("ESP32 AI Boost Converter Controller");
  Serial.println("Mode: Closed-loop PWM duty control");
  Serial.println("PWM Pin: GPIO25 | Sensor Pin: GPIO34");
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

  const float measuredVoltage = readVoltage();
  float predictedDutyCycle = currentDutyCycle;
  String responseStatus = currentStatus;

  if (requestDutyCycle(measuredVoltage, predictedDutyCycle, responseStatus)) {
    applyDutyCycle(predictedDutyCycle);
    currentStatus = responseStatus;
  } else {
    currentStatus = responseStatus;
  }

  printControlState(measuredVoltage);
}
