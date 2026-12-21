export type ConnectionSource = 'simulator' | 'hc06' | 'serial' | 'ble' | 'manual';

export type PowerFactorState =
  | 'unity'
  | 'lagging'
  | 'leading'
  | 'ct_reversed'
  | 'load_off'
  | 'no_voltage';

export interface CapStepSpec {
  step: number;
  cap_uF: number;
  mask: number; // Bit 0: D2(0.5uF), Bit 1: D3(1.0uF), Bit 2: D4(1.5uF), Bit 3: D5(2.2uF)
  label: string;
}

export const ARDUINO_CONSTANTS = {
  V_REF: 5.0,
  ADC_RES: 1024.0,
  CT_RATIO: 2000.0,
  R_BURDEN: 100.0,
  OPAMP_GAIN: 11.0,
  SENSITIVITY: (100.0 * 11.0) / 2000.0, // 0.55 V/A
  I_SCALE: (5.0 / 1024.0) / 0.55, // ~0.008878 A/count
  V_SCALE_DEFAULT: 2.85,
  N_CYCLES: 10,
  V_MIN_COUNTS: 15.0,
  NOISE_FLOOR_AMPS: 0.015,
  TARGET_PF: 0.97,
  PF_LOW_THRESH: 0.95,
  PF_LEAD_THRESH: 0.94,
  STARTUP_DELAY_MS: 500,
  SWITCH_DELAY_MS: 1500,
} as const;

export const RELAY_CAPS = [
  { index: 0, pin: 'D2', label: 'R1', cap_uF: 0.5 },
  { index: 1, pin: 'D3', label: 'R2', cap_uF: 1.0 },
  { index: 2, pin: 'D4', label: 'R3', cap_uF: 1.5 },
  { index: 3, pin: 'D5', label: 'R4', cap_uF: 2.2 },
] as const;

// Exact CAP_TABLE from the user's Arduino Uno sketch
export const CAP_TABLE: CapStepSpec[] = [
  { step: 0, cap_uF: 0.0, mask: 0b000, label: 'All OFF' },
  { step: 1, cap_uF: 0.5, mask: 0b001, label: 'R1' },
  { step: 2, cap_uF: 1.0, mask: 0b010, label: 'R2' },
  { step: 3, cap_uF: 1.5, mask: 0b100, label: 'R3' },
  { step: 4, cap_uF: 2.0, mask: 0b101, label: 'R1 + R3' },
  { step: 5, cap_uF: 2.5, mask: 0b110, label: 'R2 + R3' },
  { step: 6, cap_uF: 3.0, mask: 0b111, label: 'R1 + R2 + R3' },
  { step: 7, cap_uF: 1.5, mask: 0b011, label: 'R1 + R2 (Alt)' },
];

export interface APFCTelemetry {
  timestamp: number;
  vrms: number;          // Volts RMS
  irms: number;          // Amps RMS
  p: number;             // Active Power (W)
  s: number;             // Apparent Power (VA)
  q: number;             // Reactive Power (VAR), + inductive/lagging, - capacitive/leading
  pf: number;            // True Power Factor (-1..1)
  phiDeg: number;        // Phase angle (deg), + lagging, - leading
  freq: number;          // Line Frequency (Hz)
  lagging: boolean;
  pfValid: boolean;
  step: number;          // 0..7
  cap_uF: number;        // Active bank capacitance in uF
  mask: number;          // Relay bitmask (bit 0..3 -> D2..D5)
  clipped: boolean;      // ADC clipping warning
  state: PowerFactorState;
  // Raw ADC diagnostics (from Result struct)
  vmin?: number;
  vmax?: number;
  imin?: number;
  imax?: number;
  // Derived compensation metrics
  qCapVAR: number;       // Reactive power supplied by active capacitors (VAR)
  qTargetVAR: number;    // Reactive power target for PF = 0.97
  qNeededVAR: number;    // Extra inductive VAR needing correction
  uncompPF: number;      // Estimated PF without the active capacitor bank
  activeRelayCount: number;
  // Optional raw sampled waveforms from Arduino (normalized counts or V/A)
  waveV?: number[];
  waveI?: number[];
  waveIsReal?: boolean;
  source: ConnectionSource;
  apfcEnabled?: boolean;
  rawLine?: string;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  kind: 'step_change' | 'clipping' | 'ct_warning' | 'no_voltage' | 'snapshot' | 'connection';
  vrms: number;
  irms: number;
  p: number;
  q: number;
  s: number;
  pf: number;
  phiDeg: number;
  freq: number;
  step: number;
  cap_uF: number;
  note: string;
}

export interface SimulatorConfig {
  enabled: boolean;
  autoCorrection: boolean;
  loadVoltage: number;      // 180..250 V
  loadCurrent: number;      // 0..2.5 A
  loadPowerFactor: number;  // 0.35..1.00 (uncompensated load PF)
  loadMode: 'lagging' | 'leading' | 'off';
  frequency: number;        // 49..51 Hz
  injectHarmonics: boolean; // Slight realistic 3rd/5th distortion
  injectClipping: boolean;  // Simulate ADC saturation warning
  vScale: number;           // Display/calibration factor
}

export type AppTab = 'dashboard' | 'waveforms' | 'log' | 'arduino' | 'connect';
export type Lang = 'ar' | 'en';
