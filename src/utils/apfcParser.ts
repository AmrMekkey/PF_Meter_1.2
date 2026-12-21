import {
  APFCTelemetry,
  ARDUINO_CONSTANTS,
  CAP_TABLE,
  ConnectionSource,
  PowerFactorState,
} from '../types/apfc';

export function countActiveRelays(mask: number): number {
  let c = 0;
  for (let i = 0; i < 4; i++) {
    if ((mask >> i) & 1) c++;
  }
  return c;
}

export function deriveMetrics(params: {
  vrms: number;
  irms: number;
  p: number;
  s: number;
  pf: number;
  phiDeg?: number;
  freq: number;
  lagging: boolean;
  pfValid: boolean;
  step: number;
  cap_uF: number;
  mask?: number;
  clipped?: boolean;
  vmin?: number;
  vmax?: number;
  imin?: number;
  imax?: number;
  waveV?: number[];
  waveI?: number[];
  waveIsReal?: boolean;
  source: ConnectionSource;
  apfcEnabled?: boolean;
  rawLine?: string;
}): APFCTelemetry {
  const safeFreq = params.freq > 45 && params.freq < 65 ? params.freq : 50;
  const safeV = Math.max(0, params.vrms);
  const safeI = params.pfValid ? Math.max(0, params.irms) : 0;
  const safeS = params.pfValid ? Math.max(params.s, safeV * safeI) : 0;
  const safeP = params.pfValid ? params.p : 0;
  const clampedPF = params.pfValid ? Math.max(-1, Math.min(1, params.pf)) : 0;

  // Signed Reactive Power Q (VAR): positive for inductive (lagging), negative for capacitive (leading)
  const qMag = Math.sqrt(Math.max(0, safeS * safeS - safeP * safeP));
  const q = params.pfValid ? (params.lagging ? qMag : -qMag) : 0;

  // Phase angle phi in degrees
  const phiAbs = params.pfValid
    ? (Math.acos(Math.max(0, Math.min(1, Math.abs(clampedPF)))) * 180) / Math.PI
    : 0;
  const phiDeg =
    params.phiDeg !== undefined
      ? params.phiDeg
      : params.pfValid
        ? params.lagging
          ? phiAbs
          : -phiAbs
        : 0;

  // Match step / mask
  const stepSpec = CAP_TABLE[params.step] ?? CAP_TABLE[0];
  const mask = params.mask !== undefined ? params.mask : stepSpec.mask;
  const cap_uF = params.cap_uF >= 0 ? params.cap_uF : stepSpec.cap_uF;

  // Reactive power supplied by the capacitor bank: Qc = 2 * pi * f * C * V^2
  const omegaV2 = 2 * Math.PI * safeFreq * safeV * safeV;
  const qCapVAR = (omegaV2 * cap_uF) / 1e6;

  // Target reactive power at TARGET_PF = 0.97
  const tanTarget = Math.tan(Math.acos(ARDUINO_CONSTANTS.TARGET_PF));
  const qTargetVAR = safeP > 0 ? safeP * tanTarget : 0;
  const qNeededVAR =
    params.pfValid && params.lagging && clampedPF > 0 && clampedPF < ARDUINO_CONSTANTS.PF_LOW_THRESH
      ? Math.max(0, q - qTargetVAR)
      : 0;

  // Estimated uncompensated PF (before adding active capacitance)
  const qUncomp = q + qCapVAR;
  const sUncomp = Math.hypot(Math.max(0, safeP), qUncomp);
  const uncompPF = params.pfValid && sUncomp > 0 ? Math.max(0, Math.min(1, safeP / sUncomp)) : 0;

  // Determine exact semantic state matching Arduino Serial print rules
  let state: PowerFactorState = 'unity';
  if (safeV < 20) {
    state = 'no_voltage';
  } else if (!params.pfValid || safeI < ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS) {
    state = 'load_off';
  } else if (clampedPF < 0) {
    state = 'ct_reversed';
  } else if (clampedPF >= 0.98) {
    state = 'unity';
  } else {
    state = params.lagging ? 'lagging' : 'leading';
  }

  return {
    timestamp: Date.now(),
    vrms: safeV,
    irms: safeI,
    p: safeP,
    s: safeS,
    q,
    pf: clampedPF,
    phiDeg,
    freq: safeFreq,
    lagging: params.lagging,
    pfValid: params.pfValid,
    step: params.step,
    cap_uF,
    mask,
    clipped: Boolean(params.clipped),
    state,
    vmin: params.vmin,
    vmax: params.vmax,
    imin: params.imin,
    imax: params.imax,
    qCapVAR,
    qTargetVAR,
    qNeededVAR,
    uncompPF,
    activeRelayCount: countActiveRelays(mask),
    waveV: params.waveV,
    waveI: params.waveI,
    waveIsReal: params.waveIsReal,
    source: params.source,
    apfcEnabled: params.apfcEnabled,
    rawLine: params.rawLine,
  };
}

/**
 * Generates clean reconstructed sine waves when only RMS/PF scalars are received
 * (e.g. original Arduino Serial or CSV format without waveform burst).
 */
export function buildReconstructedWaves(
  telemetry: Pick<APFCTelemetry, 'vrms' | 'irms' | 'phiDeg' | 'pfValid' | 'clipped'>,
  samples = 96,
  cycles = 2,
  phaseScrollRad = 0,
  injectHarmonics = false
): { waveV: number[]; waveI: number[] } {
  const vPeak = telemetry.vrms * Math.SQRT2;
  const iPeak = telemetry.pfValid ? telemetry.irms * Math.SQRT2 : 0;
  const phiRad = (telemetry.phiDeg * Math.PI) / 180;

  const waveV: number[] = [];
  const waveI: number[] = [];

  for (let k = 0; k < samples; k++) {
    const theta = (k / samples) * cycles * 2 * Math.PI + phaseScrollRad;
    let vVal = Math.sin(theta) * vPeak;
    let iVal = Math.sin(theta - phiRad) * iPeak;

    if (injectHarmonics && telemetry.pfValid) {
      vVal += Math.sin(3 * theta) * vPeak * 0.025;
      iVal += Math.sin(3 * (theta - phiRad)) * iPeak * 0.08 + Math.sin(5 * (theta - phiRad)) * iPeak * 0.04;
    }

    if (telemetry.clipped) {
      const vClip = vPeak * 0.82;
      vVal = Math.max(-vClip, Math.min(vClip, vVal));
      if (iPeak > 0) {
        const iClip = iPeak * 0.85;
        iVal = Math.max(-iClip, Math.min(iClip, iVal));
      }
    }

    waveV.push(vVal);
    waveI.push(iVal);
  }

  return { waveV, waveI };
}

/**
 * Universal parser supporting:
 * 1) New structured HC-06 telemetry packet:
 *    APFC,V,I,P,S,Q,PF,phi,freq,step,cap_uF,mask,clipped,pfValid,lagging,vmin,vmax,imin,imax
 * 2) Optional JSON packet:
 *    {"v":230.1,"i":0.214,...}
 * 3) Original Arduino CSV_OUTPUT format:
 *    Vrms,Irms,P,S,pf_or_nan,freq,cap_uF
 * 4) Original human-readable Serial Monitor output:
 *    V=230.0 V | I=0.200 A | P=23.0 W | S=46.0 VA | f=50.00 Hz | PF=0.500 lagging (phi=60.0 deg) | Step 0 (0.0 uF)
 * 5) Optional waveform packet:
 *    WAVE,v0:v1:v2...,i0:i1:i2...
 */
export function parseWaveformLine(raw: string): { waveV: number[]; waveI: number[] } | null {
  const line = raw.trim();
  if (!line.startsWith('WAVE,')) return null;
  const parts = line.split(',');
  if (parts.length < 3) return null;
  const waveV = parts[1]
    .split(':')
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const waveI = parts[2]
    .split(':')
    .map(Number)
    .filter((n) => Number.isFinite(n));
  if (waveV.length < 8 || waveI.length < 8) return null;
  return { waveV, waveI };
}

export function parseArduinoLine(
  raw: string,
  source: ConnectionSource
): APFCTelemetry | null {
  const line = raw.trim();
  if (!line) return null;

  // Handle "No valid voltage signal on A0"
  if (/no valid voltage/i.test(line)) {
    return deriveMetrics({
      vrms: 0,
      irms: 0,
      p: 0,
      s: 0,
      pf: 0,
      phiDeg: 0,
      freq: 0,
      lagging: true,
      pfValid: false,
      step: 0,
      cap_uF: 0,
      mask: 0,
      clipped: false,
      source,
      rawLine: line,
    });
  }

  // Format 1: Structured APFC frame from updated HC-06 firmware
  if (line.startsWith('APFC,')) {
    const p = line.split(',');
    if (p.length >= 13) {
      const vrms = Number(p[1]);
      const irms = Number(p[2]);
      const power = Number(p[3]);
      const s = Number(p[4]);
      // p[5] is Q
      const pf = p[6] === 'nan' ? 0 : Number(p[6]);
      const phiDeg = Number(p[7]);
      const freq = Number(p[8]);
      const step = Math.max(0, Math.min(CAP_TABLE.length - 1, Math.round(Number(p[9]) || 0)));
      const cap_uF = Number(p[10]);
      const mask = Math.round(Number(p[11]) || 0);
      const clipped = p[12] === '1' || p[12] === 'true';
      const pfValid = p.length >= 14 ? p[13] === '1' || p[13] === 'true' : irms >= ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS;
      const lagging = p.length >= 15 ? p[14] === '1' || p[14] === 'true' : phiDeg >= 0;
      const vmin = p.length >= 16 ? Number(p[15]) : undefined;
      const vmax = p.length >= 17 ? Number(p[16]) : undefined;
      const imin = p.length >= 18 ? Number(p[17]) : undefined;
      const imax = p.length >= 19 ? Number(p[18]) : undefined;
      const apfcEnabled =
        p.length >= 20 ? p[19] === '1' || p[19] === 'true' : undefined;

      if (Number.isFinite(vrms) && Number.isFinite(irms) && Number.isFinite(power)) {
        return deriveMetrics({
          vrms,
          irms,
          p: power,
          s: Number.isFinite(s) ? s : vrms * irms,
          pf: Number.isFinite(pf) ? pf : 0,
          phiDeg: Number.isFinite(phiDeg) ? phiDeg : undefined,
          freq: Number.isFinite(freq) ? freq : 50,
          lagging,
          pfValid,
          step,
          cap_uF: Number.isFinite(cap_uF) ? cap_uF : CAP_TABLE[step]?.cap_uF ?? 0,
          mask,
          clipped,
          vmin: Number.isFinite(vmin) ? vmin : undefined,
          vmax: Number.isFinite(vmax) ? vmax : undefined,
          imin: Number.isFinite(imin) ? imin : undefined,
          imax: Number.isFinite(imax) ? imax : undefined,
          apfcEnabled,
          source,
          rawLine: line,
        });
      }
    }
  }

  // Format 2: JSON payload
  if (line.startsWith('{') && line.endsWith('}')) {
    try {
      const obj = JSON.parse(line);
      const vrms = Number(obj.v ?? obj.V ?? obj.vrms);
      const irms = Number(obj.i ?? obj.I ?? obj.irms);
      if (Number.isFinite(vrms) && Number.isFinite(irms)) {
        const pfValid = irms >= ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS;
        const pf = Number(obj.pf ?? obj.PF ?? 0);
        const step = Math.max(0, Math.min(CAP_TABLE.length - 1, Number(obj.step ?? 0)));
        const lagging = obj.lag !== undefined ? Boolean(obj.lag) : Number(obj.phi ?? 0) >= 0;
        return deriveMetrics({
          vrms,
          irms,
          p: Number(obj.p ?? obj.P ?? vrms * irms * Math.max(0, pf)),
          s: Number(obj.s ?? obj.S ?? vrms * irms),
          pf: Number.isFinite(pf) ? pf : 0,
          phiDeg: Number.isFinite(Number(obj.phi)) ? Number(obj.phi) : undefined,
          freq: Number(obj.f ?? obj.freq ?? 50),
          lagging,
          pfValid,
          step,
          cap_uF: Number(obj.cap ?? obj.cap_uF ?? CAP_TABLE[step]?.cap_uF ?? 0),
          mask: obj.mask !== undefined ? Number(obj.mask) : CAP_TABLE[step]?.mask,
          clipped: Boolean(obj.clip ?? obj.clipped),
          vmin: Number.isFinite(Number(obj.vmin)) ? Number(obj.vmin) : undefined,
          vmax: Number.isFinite(Number(obj.vmax)) ? Number(obj.vmax) : undefined,
          imin: Number.isFinite(Number(obj.imin)) ? Number(obj.imin) : undefined,
          imax: Number.isFinite(Number(obj.imax)) ? Number(obj.imax) : undefined,
          source,
          rawLine: line,
        });
      }
    } catch {
      // Fall through to other formats
    }
  }

  // Format 3: Original Arduino CSV_OUTPUT (7 numeric columns)
  if (/^\d+(\.\d+)?,\d+(\.\d+)?,/.test(line)) {
    const parts = line.split(',');
    if (parts.length >= 7) {
      const vrms = Number(parts[0]);
      const irms = Number(parts[1]);
      const p = Number(parts[2]);
      const s = Number(parts[3]);
      const pfRaw = parts[4].trim().toLowerCase();
      const pfValid = pfRaw !== 'nan' && irms >= ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS;
      const pf = pfValid ? Number(pfRaw) : 0;
      const freq = Number(parts[5]);
      const cap_uF = Number(parts[6]);
      const matched = CAP_TABLE.find((c) => Math.abs(c.cap_uF - cap_uF) < 0.05) ?? CAP_TABLE[0];

      if (Number.isFinite(vrms) && Number.isFinite(irms)) {
        return deriveMetrics({
          vrms,
          irms,
          p: Number.isFinite(p) ? p : 0,
          s: Number.isFinite(s) ? s : vrms * irms,
          pf: Number.isFinite(pf) ? pf : 0,
          freq: Number.isFinite(freq) ? freq : 50,
          lagging: true,
          pfValid,
          step: matched.step,
          cap_uF: Number.isFinite(cap_uF) ? cap_uF : matched.cap_uF,
          mask: matched.mask,
          clipped: false,
          source,
          rawLine: line,
        });
      }
    }
  }

  // Format 4: Original human-readable Serial Monitor string
  // Example: V=230.0 V | I=0.200 A | P=23.0 W | S=46.0 VA | f=50.00 Hz | PF=0.500 lagging (phi=60.0 deg) | Step 0 (0.0 uF)
  const vMatch = line.match(/V\s*=\s*(-?\d+(?:\.\d+)?)/i);
  const iMatch = line.match(/I\s*=\s*(-?\d+(?:\.\d+)?)/i);
  if (vMatch && iMatch) {
    const vrms = Number(vMatch[1]);
    const irms = Number(iMatch[1]);
    const pMatch = line.match(/P\s*=\s*(-?\d+(?:\.\d+)?)/i);
    const sMatch = line.match(/S\s*=\s*(-?\d+(?:\.\d+)?)/i);
    const fMatch = line.match(/f\s*=\s*(-?\d+(?:\.\d+)?)/i);
    const pfMatch = line.match(/PF\s*=\s*(-?\d+(?:\.\d+)?)/i);
    const phiMatch = line.match(/phi\s*=\s*(-?\d+(?:\.\d+)?)/i);
    const stepMatch = line.match(/Step\s*(\d+)/i);
    const capMatch = line.match(/(\d+(?:\.\d+)?)\s*uF/i);
    const loadOff = /Load OFF/i.test(line);
    const leading = /leading/i.test(line);
    const clipped = /clipping/i.test(line);

    const step = stepMatch ? Math.max(0, Math.min(CAP_TABLE.length - 1, Number(stepMatch[1]))) : 0;
    const cap_uF = capMatch ? Number(capMatch[1]) : CAP_TABLE[step]?.cap_uF ?? 0;
    const pfValid = !loadOff && irms >= ARDUINO_CONSTANTS.NOISE_FLOOR_AMPS;
    const pf = pfMatch && pfValid ? Number(pfMatch[1]) : 0;
    const phiDeg = phiMatch ? Number(phiMatch[1]) : undefined;

    return deriveMetrics({
      vrms,
      irms,
      p: pMatch ? Number(pMatch[1]) : vrms * irms * Math.max(0, pf),
      s: sMatch ? Number(sMatch[1]) : vrms * irms,
      pf,
      phiDeg,
      freq: fMatch ? Number(fMatch[1]) : 50,
      lagging: phiDeg !== undefined ? phiDeg >= 0 : !leading,
      pfValid,
      step,
      cap_uF,
      mask: CAP_TABLE[step]?.mask ?? 0,
      clipped,
      source,
      rawLine: line,
    });
  }

  return null;
}

export function findClosestCapStep(targetCap_uF: number): number {
  if (targetCap_uF <= 0.25) return 0;
  let bestIdx = 0;
  let minDiff = 9999;
  for (let i = 0; i < CAP_TABLE.length; i++) {
    const diff = Math.abs(CAP_TABLE[i].cap_uF - targetCap_uF);
    if (diff < minDiff) {
      minDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}
