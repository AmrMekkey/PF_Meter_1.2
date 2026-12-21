/**
 * Exact user Arduino Uno APFC sketch with ONLY the Bluetooth HC-06 communication
 * layer added via SoftwareSerial (D10 RX, D11 TX). Zero changes to DSP / APFC math!
 */
export const ARDUINO_HC06_SKETCH = `/*
  Final Automatic Power Factor Correction (APFC) & True PF Meter
  + HC-06 Bluetooth Telemetry (NO changes to core DSP or APFC logic)

  Wiring for HC-06 Module:
    HC-06 VCC -> Arduino 5V
    HC-06 GND -> Arduino GND
    HC-06 TXD -> Arduino D10 (BT_RX)
    HC-06 RXD -> Arduino D11 (BT_TX)  *IMPORTANT: use voltage divider 1k/2k to 3.3V!

  - Current Channel (A1): 1:2000 CT + 100R Burden + LM358 (Gain = 11) + 2.5V Bias
  - Voltage Channel (A0): ZMPT101B AC Voltage Sensor
  - Capacitor Bank Relays (Active LOW):
      D2 -> R1 (0.5 uF)
      D3 -> R2 (1.0 uF)
      D4 -> R3 (1.5 uF)
      D5 -> R4 (2.2 uF)
*/

#include <SoftwareSerial.h>

// ================= BLUETOOTH HC-06 SETTINGS =================
const uint8_t BT_RX_PIN = 10; // Connect to HC-06 TXD
const uint8_t BT_TX_PIN = 11; // Connect to HC-06 RXD (via 1k/2k divider)
const unsigned long BT_BAUD = 9600;
const unsigned long BT_SEND_INTERVAL_MS = 250UL; // 4 updates/sec (smooth & stable)
const bool SEND_WAVEFORM = true;                 // Send 32 real V/I wave samples
const uint8_t WAVE_SAMPLES = 32;

SoftwareSerial btSerial(BT_RX_PIN, BT_TX_PIN);
unsigned long lastBtSend = 0;
bool apfcEnabled = true; // Toggled remotely from app via APFC:1 / APFC:0
char btCmdBuf[16];
uint8_t btCmdIdx = 0;

// ================= PIN & HARDWARE CONSTANTS =================
const uint8_t PIN_V = A0;
const uint8_t PIN_I = A1;

// Relay Pins (Active LOW modules: LOW = ON, HIGH = OFF)
const uint8_t RELAY_PINS[4] = {2, 3, 4, 5};
const uint8_t RELAY_ON  = LOW;
const uint8_t RELAY_OFF = HIGH;

const float V_REF   = 5.0;
const float ADC_RES = 1024.0;

// --- Current Circuit Constants ---
const float CT_RATIO    = 2000.0;
const float R_BURDEN    = 100.0;
const float OPAMP_GAIN  = 11.0;
const float SENSITIVITY = (R_BURDEN * OPAMP_GAIN) / CT_RATIO; // 0.55 V/A
const float I_SCALE     = (V_REF / ADC_RES) / SENSITIVITY;    // ~0.008878 A/count

// --- Voltage Sensor Calibration (CALIBRATE WITH MULTIMETER!) ---
float V_SCALE          = 2.85;  // Adjust so Vrms matches your multimeter reading
float PHASE_OFFSET_DEG = 0.0;   // Adjust only if needed using a pure resistive load

// --- Sampling & Threshold Settings ---
const uint8_t N_CYCLES         = 10;     // 10 cycles (~200 ms at 50 Hz)
const float   V_MIN_COUNTS     = 15.0;
const float   NOISE_FLOOR_AMPS = 0.015;  // 15 mA cutoff

const bool CSV_OUTPUT = false;
const bool SHOW_RAW   = false;

// --- TEST / SIMULATION MODE ---
const bool  SIMULATION_MODE  = false;    // Keep false for real hardware
const float SIM_V_RMS        = 230.0;
const float SIM_I_RMS        = 0.20;
const float SIM_PF_ANGLE_DEG = 60.0;     // PF = cos(60) = 0.50 lagging

// ================= APFC CAPACITOR BANK TABLE =================
struct CapStep {
  float   cap_uF;
  uint8_t mask; // Bit 0: D2(0.5uF), Bit 1: D3(1.0uF), Bit 2: D4(1.5uF), Bit 3: D5(2.2uF)
};

const uint8_t NUM_STEPS = 8;
const CapStep CAP_TABLE[NUM_STEPS] = {
  {0.0, 0b000}, // Step 0: All OFF (0.0 uF)
  {0.5, 0b001}, // Step 1: R1 (0.5 uF)
  {1.0, 0b010}, // Step 2: R2 (1.0 uF)
  {1.5, 0b100}, // Step 3: R3 (1.5 uF)
  {2.0, 0b101}, // Step 4: R1 + R3 (2.0 uF)
  {2.5, 0b110}, // Step 5: R2 + R3 (2.5 uF)
  {3.0, 0b111}, // Step 6: R1 + R2 + R3 (3.0 uF)
  {1.5, 0b011}  // Step 7: R1 + R2 (1.5 uF alternate)
};

const float         TARGET_PF        = 0.97f;
const float         PF_LOW_THRESH    = 0.95f;
const float         PF_LEAD_THRESH   = 0.94f;
const unsigned long STARTUP_DELAY_MS = 500UL;
const unsigned long SWITCH_DELAY_MS  = 1500UL;

uint8_t       currentStep    = 0;
unsigned long bootTime       = 0;
unsigned long lastSwitchTime = 0;

// ================= INTERNAL DSP & BUFFER ENGINE =================
const int           MIN_HYST   = 3;
const float         HYST_FRAC  = 0.05;
const uint16_t      MAX_SETS   = 400 * N_CYCLES;
const unsigned long TIMEOUT_MS = 500UL + 40UL * N_CYCLES;
const uint8_t       RB         = 128;
const float         MAX_SHIFT  = 40;

int16_t vb[RB], ib[RB];
uint8_t head         = 0;
float   midV         = 512.0, midI = 512.0;
float   setsPerCycle = 120.0;
float   ampV         = 20.0;

struct Result {
  float vC, iC, cov, cq, freq;
  int   vmin, vmax, imin, imax;
  bool  clipped;
};

void applyCapStep(uint8_t stepIdx) {
  if (stepIdx >= NUM_STEPS) stepIdx = 0;
  uint8_t mask = CAP_TABLE[stepIdx].mask;
  for (uint8_t i = 0; i < 4; i++) {
    bool active = (mask >> i) & 0x01;
    digitalWrite(RELAY_PINS[i], active ? RELAY_ON : RELAY_OFF);
  }
  currentStep    = stepIdx;
  lastSwitchTime = millis();
}

uint8_t findClosestStep(float targetCap_uF) {
  if (targetCap_uF <= 0.25f) return 0;
  uint8_t bestIdx = 0;
  float   minDiff = 9999.0f;
  for (uint8_t i = 0; i < NUM_STEPS; i++) {
    float diff = fabsf(CAP_TABLE[i].cap_uF - targetCap_uF);
    if (diff < minDiff) {
      minDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

void updateAPFC(float Vrms, float P, float pf, float freq, bool lagging) {
  unsigned long now = millis();
  if (now - bootTime < STARTUP_DELAY_MS) return;
  if (now - lastSwitchTime < SWITCH_DELAY_MS) return;
  if (P < 5.0f || Vrms < 150.0f || pf <= 0.05f) return;

  float f_meas     = (freq > 45.0f && freq < 65.0f) ? freq : 50.0f;
  float omega_V2   = 2.0f * PI * f_meas * Vrms * Vrms;
  float tanTarget  = tanf(acosf(TARGET_PF));
  float tanCurrent = tanf(acosf(constrain(pf, 0.05f, 1.0f)));

  if (lagging && pf < PF_LOW_THRESH) {
    float   Q_needed   = P * (tanCurrent - tanTarget);
    float   deltaC_uF  = (Q_needed / omega_V2) * 1.0e6f;
    float   totalC_uF  = CAP_TABLE[currentStep].cap_uF + deltaC_uF;
    uint8_t nextStep   = findClosestStep(totalC_uF);
    if (nextStep != currentStep) {
      applyCapStep(nextStep);
    }
  } else if (!lagging && pf < PF_LEAD_THRESH && currentStep > 0) {
    float   Q_excess   = P * (tanCurrent + tanTarget);
    float   deltaC_uF  = (Q_excess / omega_V2) * 1.0e6f;
    float   totalC_uF  = max(0.0f, CAP_TABLE[currentStep].cap_uF - deltaC_uF);
    uint8_t nextStep   = findClosestStep(totalC_uF);
    if (nextStep != currentStep) {
      applyCapStep(nextStep);
    }
  }
}

void readChannels(int &v0, int &i0, int &v1) {
  if (!SIMULATION_MODE) {
    v0 = analogRead(PIN_V);
    i0 = analogRead(PIN_I);
    v1 = analogRead(PIN_V);
  } else {
    float t             = micros() / 1000000.0;
    float w             = 2.0 * PI * 50.0;
    float phi           = SIM_PF_ANGLE_DEG * DEG_TO_RAD;
    float v_peak_counts = (SIM_V_RMS * 1.41421356) / V_SCALE;
    float i_peak_counts = (SIM_I_RMS * 1.41421356) / I_SCALE;
    int   v_sim         = constrain((int)(512.0 + v_peak_counts * sin(w * t)), 0, 1023);
    int   i_sim         = constrain((int)(512.0 + i_peak_counts * sin(w * t - phi)), 0, 1023);
    v0 = v1 = v_sim;
    i0 = i_sim;
    delayMicroseconds(60);
  }
}

float delayed(const int16_t *b, float d) {
  int     k = (int)d;
  float   f = d - k;
  int16_t a = b[(head - k) & (RB - 1)];
  int16_t c = b[(head - k - 1) & (RB - 1)];
  return a + (c - a) * f;
}

bool acquire(Result &r) {
  float         sV = 0, sI = 0, sVV = 0, sII = 0, sVI = 0, sQ = 0;
  uint16_t      n         = 0;
  bool          started   = false, vHigh = false;
  uint8_t       crossings = 0;
  unsigned long tStart    = 0, tEnd = 0;
  r.vmin = r.imin = 1023;
  r.vmax = r.imax = 0;

  int   hystV   = max(MIN_HYST, (int)(HYST_FRAC * ampV));
  float shift   = constrain(PHASE_OFFSET_DEG / 360.0f * setsPerCycle, -MAX_SHIFT, MAX_SHIFT);
  float dv      = (shift > 0) ? shift : 0;
  float di      = (shift < 0) ? -shift : 0;
  float quarter = constrain(setsPerCycle / 4.0f, 1.0f, RB - 4 - MAX_SHIFT);

  unsigned long t0 = millis();
  while (true) {
    if (millis() - t0 > TIMEOUT_MS || n > MAX_SETS) return false;

    int v0, i0, v1;
    readChannels(v0, i0, v1);
    unsigned long tNow = micros();
    int           v    = (v0 + v1 + 1) >> 1;

    if (v0 < r.vmin) r.vmin = v0;
    if (v1 < r.vmin) r.vmin = v1;
    if (v0 > r.vmax) r.vmax = v0;
    if (v1 > r.vmax) r.vmax = v1;
    if (i0 < r.imin) r.imin = i0;
    if (i0 > r.imax) r.imax = i0;

    int vc = v - (int)(midV + 0.5f);
    int ic = i0 - (int)(midI + 0.5f);

    head     = (head + 1) & (RB - 1);
    vb[head] = vc;
    ib[head] = ic;

    if (!vHigh && vc > hystV) {
      vHigh = true;
      if (started) {
        if (++crossings >= N_CYCLES) { tEnd = tNow; break; }
      } else {
        started = true;
        tStart  = tNow;
      }
    } else if (vHigh && vc < -hystV) {
      vHigh = false;
    }

    if (started) {
      float vd = (dv > 0) ? delayed(vb, dv) : (float)vc;
      float id = (di > 0) ? delayed(ib, di) : (float)ic;
      float vq = delayed(vb, dv + quarter);
      sV += vd;  sI += id;
      sVV += vd * vd;  sII += id * id;  sVI += vd * id;  sQ += vq * id;
      n++;
    }
  }

  if (n < 20) return false;

  float N    = n;
  float mV   = sV / N, mI = sI / N;
  float varV = sVV / N - mV * mV;
  float varI = sII / N - mI * mI;
  r.cov      = sVI / N - mV * mI;
  r.cq       = sQ / N - mV * mI;
  r.vC       = sqrtf(varV > 0 ? varV : 0);
  r.iC       = sqrtf(varI > 0 ? varI : 0);
  r.freq     = (tEnd > tStart) ? N_CYCLES * 1.0e6f / (float)(tEnd - tStart) : 0;
  r.clipped  = (r.vmin <= 2 || r.vmax >= 1021 || r.imin <= 2 || r.imax >= 1021);

  midV        += mV;
  midI        += mI;
  setsPerCycle = N / N_CYCLES;
  ampV         = (r.vmax - r.vmin) / 2.0f;
  return true;
}

// ================= BLUETOOTH TELEMETRY SENDER =================
// Sends structured frame to HC-06 AND USB Serial (identical format for the app):
// APFC,Vrms,Irms,P,S,Q,PF,phi,freq,step,cap_uF,mask,clipped,pfValid,lagging,vmin,vmax,imin,imax,apfcEnabled
void sendBluetoothTelemetry(
  Stream &out,
  float Vrms, float Irms, float P, float S, float Q,
  float pf, float phiDeg, float freq,
  bool pfValid, bool lagging, const Result &r
) {
  out.print(F("APFC,"));
  out.print(Vrms, 1);                      out.print(',');
  out.print(Irms, 3);                      out.print(',');
  out.print(P, 1);                         out.print(',');
  out.print(S, 1);                         out.print(',');
  out.print(Q, 1);                         out.print(',');
  if (pfValid) out.print(pf, 3); else out.print(F("nan"));
  out.print(',');
  out.print(phiDeg, 1);                    out.print(',');
  out.print(freq, 2);                      out.print(',');
  out.print(currentStep);                  out.print(',');
  out.print(CAP_TABLE[currentStep].cap_uF, 1); out.print(',');
  out.print(CAP_TABLE[currentStep].mask);  out.print(',');
  out.print(r.clipped ? 1 : 0);            out.print(',');
  out.print(pfValid ? 1 : 0);              out.print(',');
  out.print(lagging ? 1 : 0);              out.print(',');
  out.print(r.vmin);                       out.print(',');
  out.print(r.vmax);                       out.print(',');
  out.print(r.imin);                       out.print(',');
  out.print(r.imax);                       out.print(',');
  out.println(apfcEnabled ? 1 : 0);
}

void checkBluetoothCommands(Stream &in) {
  while (in.available() > 0) {
    char c = (char)in.read();
    if (c == '\\r') continue;
    if (c == '\\n') {
      btCmdBuf[btCmdIdx] = '\\0';
      if (strcmp(btCmdBuf, "APFC:1") == 0) {
        apfcEnabled = true;
      } else if (strcmp(btCmdBuf, "APFC:0") == 0) {
        apfcEnabled = false;
        if (currentStep != 0) applyCapStep(0);
      }
      btCmdIdx = 0;
    } else if (btCmdIdx < sizeof(btCmdBuf) - 1) {
      btCmdBuf[btCmdIdx++] = c;
    }
  }
}

// Optional real waveform burst sampled directly from vb[] / ib[] ring buffer
void sendWaveformBurst(Stream &out) {
  // Note: SoftwareSerial at 9600 bps sends ~960 bytes/sec, keep compact!
  uint8_t step = max((uint8_t)1, (uint8_t)(RB / WAVE_SAMPLES));
  out.print(F("WAVE,"));
  for (uint8_t k = 0; k < WAVE_SAMPLES; k++) {
    uint8_t idx = (head - (uint8_t)((WAVE_SAMPLES - 1 - k) * step)) & (RB - 1);
    float vVolt = vb[idx] * V_SCALE;
    out.print(vVolt, 0);
    if (k + 1 < WAVE_SAMPLES) out.print(':');
  }
  out.print(',');
  for (uint8_t k = 0; k < WAVE_SAMPLES; k++) {
    uint8_t idx = (head - (uint8_t)((WAVE_SAMPLES - 1 - k) * step)) & (RB - 1);
    float iAmp = ib[idx] * I_SCALE;
    out.print(iAmp, 3);
    if (k + 1 < WAVE_SAMPLES) out.print(':');
  }
  out.println();
}

void setup() {
  // Ensure all relays start OFF before setting pins as OUTPUT
  for (uint8_t i = 0; i < 4; i++) {
    digitalWrite(RELAY_PINS[i], RELAY_OFF);
    pinMode(RELAY_PINS[i], OUTPUT);
  }

  Serial.begin(9600);
  btSerial.begin(BT_BAUD);

  ADCSRA = (ADCSRA & 0xF8) | 0x05; // Fast ADC (~26 us per conversion)
  analogRead(PIN_V);
  analogRead(PIN_I);

  Result warmup;
  acquire(warmup);
  acquire(warmup);

  bootTime = millis();

  if (!CSV_OUTPUT) {
    Serial.println(F("APFC System Ready (All Capacitors OFF)"));
    btSerial.println(F("APFC System Ready (All Capacitors OFF)"));
  }
}

void loop() {
  checkBluetoothCommands(btSerial);
  checkBluetoothCommands(Serial);

  Result r;
  if (!acquire(r) || r.vC < V_MIN_COUNTS) {
    if (currentStep != 0) applyCapStep(0);
    Serial.println(F("No valid voltage signal on A0"));
    if (millis() - lastBtSend >= BT_SEND_INTERVAL_MS) {
      lastBtSend = millis();
      btSerial.println(F("No valid voltage signal on A0"));
    }
    delay(500);
    return;
  }

  float Vrms    = r.vC * V_SCALE;
  float Irms    = r.iC * I_SCALE;
  bool  pfValid = (Irms >= NOISE_FLOOR_AMPS);

  if (!pfValid) {
    Irms = 0.0;
    if (currentStep != 0) applyCapStep(0);
  }

  float P       = pfValid ? (r.cov * V_SCALE * I_SCALE) : 0.0;
  float S       = Vrms * Irms;
  float pf      = pfValid ? constrain(r.cov / (r.vC * r.iC), -1.0f, 1.0f) : 0.0;
  bool  lagging = (r.cq >= 0);

  // Derived Reactive Power Q (VAR) & signed phase angle phi (deg)
  float qMag    = pfValid ? sqrtf(max(0.0f, S * S - P * P)) : 0.0f;
  float Q       = lagging ? qMag : -qMag;
  float phiAbs  = pfValid ? (acosf(constrain(fabsf(pf), 0.0f, 1.0f)) * RAD_TO_DEG) : 0.0f;
  float phiDeg  = pfValid ? (lagging ? phiAbs : -phiAbs) : 0.0f;

  if (!apfcEnabled) {
    if (currentStep != 0) applyCapStep(0);
  } else if (pfValid && pf > 0) {
    updateAPFC(Vrms, P, pf, r.freq, lagging);
  }

  // Send compact Bluetooth telemetry frame to HC-06 at controlled interval
  unsigned long now = millis();
  if (now - lastBtSend >= BT_SEND_INTERVAL_MS) {
    lastBtSend = now;
    sendBluetoothTelemetry(btSerial, Vrms, Irms, P, S, Q, pf, phiDeg, r.freq, pfValid, lagging, r);
    if (SEND_WAVEFORM) {
      sendWaveformBurst(btSerial);
    }
  }

  // Keep original Serial Monitor behavior intact (plus optional USB reading by the app)
  if (CSV_OUTPUT) {
    sendBluetoothTelemetry(Serial, Vrms, Irms, P, S, Q, pf, phiDeg, r.freq, pfValid, lagging, r);
    return;
  }

  Serial.print(F("V="));       Serial.print(Vrms, 1);
  Serial.print(F(" V | I="));  Serial.print(Irms, 3);
  Serial.print(F(" A | P="));  Serial.print(P, 1);
  Serial.print(F(" W | S="));  Serial.print(S, 1);
  Serial.print(F(" VA | f=")); Serial.print(r.freq, 2);
  Serial.print(F(" Hz"));

  if (!pfValid) {
    Serial.println(F(" | Load OFF | Active C=0.0 uF"));
  } else {
    Serial.print(F(" | PF=")); Serial.print(pf, 3);
    if (pf < 0) Serial.print(F(" (negative: flip CT)"));
    else if (pf >= 0.98f) Serial.print(F(" ~unity"));
    else Serial.print(lagging ? F(" lagging") : F(" leading"));
    Serial.print(F(" (phi="));
    Serial.print(phiDeg, 1);
    Serial.print(F(" deg) | Step "));
    Serial.print(currentStep);
    Serial.print(F(" ("));
    Serial.print(CAP_TABLE[currentStep].cap_uF, 1);
    Serial.println(F(" uF)"));
  }

  if (r.clipped) {
    Serial.println(F("   [WARNING] Signal clipping detected!"));
  }
}
`;
