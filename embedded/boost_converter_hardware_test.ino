#include <Arduino.h>

const int PWM_PIN = 25;
const int PWM_FREQUENCY_HZ = 20000;
const int PWM_RESOLUTION_BITS = 8;
const int PWM_MAX_VALUE = (1 << PWM_RESOLUTION_BITS) - 1;

const int SENSOR_PIN = 34;
const int ADC_RESOLUTION = 4095;
const float VOLTAGE_DIVIDER_RATIO = 5.0f;
const float VOLTAGE_CALIBRATION_FACTOR = 1.0f;
const int ADC_SATURATION_THRESHOLD = 4090;
const int SAMPLE_COUNT = 20;

const float TEST_DUTY_CYCLE = 60.0f;
const unsigned long PRINT_INTERVAL_MS = 1000;

unsigned long lastPrintTime = 0;
float currentDutyCycle = TEST_DUTY_CYCLE;
int currentPwmValue = 0;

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

int readAverageAdc() {
  long adcTotal = 0;

  for (int sample = 0; sample < SAMPLE_COUNT; sample++) {
    adcTotal += analogRead(SENSOR_PIN);
    delay(5);
  }

  return static_cast<int>(roundf(adcTotal / static_cast<float>(SAMPLE_COUNT)));
}

float pinVoltageToOutputVoltage(float pinVoltage) {
  return pinVoltage * VOLTAGE_DIVIDER_RATIO;
}

void printInstructions() {
  Serial.println("====================================");
  Serial.println("ESP32 Boost Converter Hardware Test");
  Serial.println("Fixed PWM mode for sensor and power-stage debugging");
  Serial.println("Change TEST_DUTY_CYCLE to 30, 50, 70, 80 and compare output");
  Serial.println("Measure:");
  Serial.println("1. Real converter output with multimeter");
  Serial.println("2. GPIO34 divider voltage with multimeter");
  Serial.println("3. Serial ADC and calculated voltage below");
  Serial.println("====================================");
}

void printReading(int adcValue, float pinVoltage, float outputVoltage) {
  Serial.println("------------------------------------");
  Serial.print("Test Duty Cycle   : ");
  Serial.print(currentDutyCycle, 2);
  Serial.println(" %");

  Serial.print("PWM Value         : ");
  Serial.println(currentPwmValue);

  Serial.print("Raw ADC           : ");
  Serial.println(adcValue);

  Serial.print("GPIO34 Voltage    : ");
  Serial.print(pinVoltage, 3);
  Serial.println(" V");

  Serial.print("Estimated Output  : ");
  Serial.print(outputVoltage, 3);
  Serial.println(" V");

  if (adcValue >= ADC_SATURATION_THRESHOLD) {
    Serial.println("Warning           : ADC saturated, divider ratio is too low for this voltage.");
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

  applyDutyCycle(TEST_DUTY_CYCLE);
  delay(1000);
  printInstructions();
}

void loop() {
  const unsigned long currentTime = millis();

  if (currentTime - lastPrintTime < PRINT_INTERVAL_MS) {
    return;
  }

  lastPrintTime = currentTime;

  const int adcValue = readAverageAdc();
  long milliVoltTotal = 0;

  for (int sample = 0; sample < SAMPLE_COUNT; sample++) {
    milliVoltTotal += analogReadMilliVolts(SENSOR_PIN);
    delay(5);
  }

  const float pinVoltage = (milliVoltTotal / static_cast<float>(SAMPLE_COUNT)) / 1000.0f;
  const float outputVoltage =
    pinVoltageToOutputVoltage(pinVoltage) * VOLTAGE_CALIBRATION_FACTOR;

  printReading(adcValue, pinVoltage, outputVoltage);
}
