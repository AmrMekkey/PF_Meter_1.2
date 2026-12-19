import {
  APFCTelemetry,
  ARDUINO_CONSTANTS,
  CAP_TABLE,
  SimulatorConfig,
} from '../types/apfc';
import { deriveMetrics, findClosestCapStep } from './apfcParser';

export interface SimulatorState {
  currentStep: number;
  lastSwitchTime: number;
}

/**
 * Steps the APFC Bench Simulator using the EXACT updateAPFC logic from the user's Arduino sketch.
 * - TARGET_PF = 0.97
 * - PF_LOW_THRESH = 0.95
 * - PF_LEAD_THRESH = 0.94
 * - SWITCH_DELAY_MS = 1500
 */
export function stepSimulator(
  cfg: SimulatorConfig,
  simState: SimulatorState,
  nowMs: number,
  noiseSeed = Math.random()
): { telemetry: APFCTelemetry; nextState: SimulatorState; switched: boolean } {
  const jitterV = (noiseSeed - 0.5) * 0.6;
  const jitterF = (Math.sin(nowMs / 1700) * 0.06);

  const vrms = Math.max(0, cfg.loadVoltage + jitterV);
  const freq = Math.max(45, Math.min(65, cfg.frequency + jitterF));

  if (cfg.loadMode === 'off' || cfg.loadCurrent < ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS) {
    const switched = simState.currentStep !== 0;
    const nextState: SimulatorState = {
      currentStep: 0,
      lastSwitchTime: switched ? nowMs : simState.lastSwitchTime,
    };
    const vmin = Math.round(512 - (vrms * Math.SQRT2) / cfg.vScale);
    const vmax = Math.round(512 + (vrms * Math.SQRT2) / cfg.vScale);
    const telemetry = deriveMetrics({
      vrms,
      irms: 0,
      p: 0,
      s: 0,
      pf: 0,
      phiDeg: 0,
      freq,
      lagging: true,
      pfValid: false,
      step: 0,
      cap_uF: 0,
      mask: 0,
      clipped: cfg.injectClipping || vmin <= 2 || vmax >= 1021,
      vmin: Math.max(0, vmin),
      vmax: Math.min(1023, vmax),
      imin: 509,
      imax: 515,
      source: 'simulator',
    });
    return { telemetry, nextState, switched };
  }

  // Compute uncompensated load active & reactive power
  const basePF = Math.max(0.2, Math.min(1.0, cfg.loadPowerFactor));
  const basePhi = Math.acos(basePF);
  const pLoad = vrms * cfg.loadCurrent * basePF;
  const qLoad = vrms * cfg.loadCurrent * Math.sin(basePhi) * (cfg.loadMode === 'lagging' ? 1 : -1);

  // Active capacitor compensation
  const activeStep = cfg.autoCorrection ? simState.currentStep : 0;
  const activeCap_uF = CAP_TABLE[activeStep].cap_uF;
  const omegaV2 = 2 * Math.PI * freq * vrms * vrms;
  const qCap = (omegaV2 * activeCap_uF) / 1e6;

  // Net reactive power (capacitors subtract inductive VAR)
  const qNet = qLoad - qCap;
  const sNet = Math.hypot(pLoad, qNet);
  const pfNet = sNet > 0 ? Math.max(0, Math.min(1, pLoad / sNet)) : 0;
  const laggingNet = qNet >= 0;

  // Exact Arduino APFC switching logic
  let nextStep = activeStep;
  let switched = false;
  let lastSwitchTime = simState.lastSwitchTime;

  if (cfg.autoCorrection && nowMs - lastSwitchTime >= ARDUINO_CONSTANTS.SWITCH_DELAY_MS) {
    if (pLoad >= 5.0 && vrms >= 150.0 && pfNet > 0.05) {
      const tanTarget = Math.tan(Math.acos(ARDUINO_CONSTANTS.TARGET_PF));
      const tanCurrent = Math.tan(Math.acos(Math.max(0.05, Math.min(1.0, pfNet))));

      if (laggingNet && pfNet < ARDUINO_CONSTANTS.PF_LOW_THRESH) {
        const qNeeded = pLoad * (tanCurrent - tanTarget);
        const deltaC_uF = (qNeeded / omegaV2) * 1e6;
        const totalC_uF = CAP_TABLE[activeStep].cap_uF + deltaC_uF;
        const candidate = findClosestCapStep(totalC_uF);
        if (candidate !== activeStep) {
          nextStep = candidate;
          lastSwitchTime = nowMs;
          switched = true;
        }
      } else if (!laggingNet && pfNet < ARDUINO_CONSTANTS.PF_LEAD_THRESH && activeStep > 0) {
        const qExcess = pLoad * (tanCurrent + tanTarget);
        const deltaC_uF = (qExcess / omegaV2) * 1e6;
        const totalC_uF = Math.max(0, CAP_TABLE[activeStep].cap_uF - deltaC_uF);
        const candidate = findClosestCapStep(totalC_uF);
        if (candidate !== activeStep) {
          nextStep = candidate;
          lastSwitchTime = nowMs;
          switched = true;
        }
      }
    }
  } else if (!cfg.autoCorrection && simState.currentStep !== 0) {
    nextStep = 0;
    switched = true;
    lastSwitchTime = nowMs;
  }

  // Recompute steady-state reading at resulting net values
  const irmsNet = vrms > 0 ? sNet / vrms : 0;
  const vCountsPeak = (vrms * Math.SQRT2) / cfg.vScale;
  const iCountsPeak = (irmsNet * Math.SQRT2) / ARDUINO_CONSTANTS.I_SCALE;
  const vmin = Math.max(0, Math.round(512 - vCountsPeak));
  const vmax = Math.min(1023, Math.round(512 + vCountsPeak));
  const imin = Math.max(0, Math.round(512 - iCountsPeak));
  const imax = Math.min(1023, Math.round(512 + iCountsPeak));
  const clipped = cfg.injectClipping || vmin <= 2 || vmax >= 1021 || imin <= 2 || imax >= 1021;

  const telemetry = deriveMetrics({
    vrms,
    irms: irmsNet,
    p: pLoad,
    s: sNet,
    pf: pfNet,
    freq,
    lagging: laggingNet,
    pfValid: irmsNet >= ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS,
    step: nextStep,
    cap_uF: CAP_TABLE[nextStep].cap_uF,
    mask: CAP_TABLE[nextStep].mask,
    clipped,
    vmin: cfg.injectClipping ? 1 : vmin,
    vmax: cfg.injectClipping ? 1023 : vmax,
    imin,
    imax,
    source: 'simulator',
  });

  return {
    telemetry,
    nextState: { currentStep: nextStep, lastSwitchTime },
    switched,
  };
}

export const SIM_PRESETS: Array<{
  id: string;
  labelAr: string;
  labelEn: string;
  config: Partial<SimulatorConfig>;
}> = [
  {
    id: 'inductive_motor',
    labelAr: 'موتور حثي (PF=0.60)',
    labelEn: 'Inductive Motor (PF=0.60)',
    config: { loadVoltage: 230, loadCurrent: 0.25, loadPowerFactor: 0.6, loadMode: 'lagging', autoCorrection: true, injectClipping: false },
  },
  {
    id: 'arduino_sim',
    labelAr: 'نفس SIM في الكود (0.50)',
    labelEn: 'Sketch SIM Default (0.50)',
    config: { loadVoltage: 230, loadCurrent: 0.2, loadPowerFactor: 0.5, loadMode: 'lagging', autoCorrection: true, injectClipping: false },
  },
  {
    id: 'heavy_lag',
    labelAr: 'حمل حثي ثقيل (PF=0.45)',
    labelEn: 'Heavy Lagging (PF=0.45)',
    config: { loadVoltage: 225, loadCurrent: 0.35, loadPowerFactor: 0.45, loadMode: 'lagging', autoCorrection: true, injectClipping: false },
  },
  {
    id: 'resistive',
    labelAr: 'حمل مقاوم نقي (PF=1.00)',
    labelEn: 'Pure Resistive (PF=1.00)',
    config: { loadVoltage: 228, loadCurrent: 0.4, loadPowerFactor: 0.99, loadMode: 'lagging', autoCorrection: true, injectClipping: false },
  },
  {
    id: 'leading_load',
    labelAr: 'حمل سعوي (Leading)',
    labelEn: 'Capacitive Leading',
    config: { loadVoltage: 232, loadCurrent: 0.22, loadPowerFactor: 0.82, loadMode: 'leading', autoCorrection: true, injectClipping: false },
  },
  {
    id: 'load_off',
    labelAr: 'بدون حمل (Load OFF)',
    labelEn: 'No Load (OFF)',
    config: { loadVoltage: 230, loadCurrent: 0.0, loadMode: 'off', injectClipping: false },
  },
];
