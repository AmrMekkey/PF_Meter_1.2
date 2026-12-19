import React, { useMemo, useState } from 'react';
import { APFCTelemetry, Lang } from '../types/apfc';

interface WaveformChartProps {
  title: string;
  unit: string;
  waveV?: number[];
  waveI?: number[];
  mode: 'voltage' | 'current' | 'combined';
  telemetry: APFCTelemetry;
  lang: Lang;
  height?: number;
  cycles?: number;
  isRealSamples?: boolean;
  caption?: string;
}

export const WaveformChart: React.FC<WaveformChartProps> = ({
  title,
  unit,
  waveV = [],
  waveI = [],
  mode,
  telemetry,
  lang,
  height = 190,
  cycles = 2,
  isRealSamples = false,
  caption,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 640;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const midY = padT + plotH / 2;

  const { pathV, pathI, peakV, peakI, sampleCount, totalMs } = useMemo(() => {
    const count = Math.max(waveV.length, waveI.length, 2);
    const freqSafe = telemetry.freq > 40 ? telemetry.freq : 50;
    const periodMs = 1000 / freqSafe;
    const msTotal = periodMs * cycles;

    const maxAbsV = Math.max(
      telemetry.vrms > 0 ? telemetry.vrms * Math.SQRT2 * 1.15 : 340,
      ...waveV.map((x) => Math.abs(x)),
      10
    );
    const maxAbsI = Math.max(
      telemetry.pfValid && telemetry.irms > 0 ? telemetry.irms * Math.SQRT2 * 1.2 : 0.4,
      ...waveI.map((x) => Math.abs(x)),
      0.1
    );

    const buildPath = (arr: number[], maxVal: number) => {
      if (!arr.length) return '';
      return arr
        .map((val, idx) => {
          const x = padL + (idx / Math.max(1, arr.length - 1)) * plotW;
          const y = midY - (val / maxVal) * (plotH * 0.46);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    };

    return {
      pathV: buildPath(waveV, maxAbsV),
      pathI: buildPath(waveI, maxAbsI),
      peakV: maxAbsV,
      peakI: maxAbsI,
      sampleCount: count,
      totalMs: msTotal,
    };
  }, [waveV, waveI, telemetry.vrms, telemetry.irms, telemetry.pfValid, telemetry.freq, cycles, plotW, plotH, midY]);

  const handlePointer = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? rect.left : e.clientX;
    const relX = ((clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(width - padR, relX));
    const ratio = (clamped - padL) / plotW;
    const idx = Math.round(ratio * Math.max(1, sampleCount - 1));
    setHoverIdx(idx);
  };

  const hoverX =
    hoverIdx !== null ? padL + (hoverIdx / Math.max(1, sampleCount - 1)) * plotW : null;
  const hoverV = hoverIdx !== null && waveV[hoverIdx] !== undefined ? waveV[hoverIdx] : null;
  const hoverI = hoverIdx !== null && waveI[hoverIdx] !== undefined ? waveI[hoverIdx] : null;
  const hoverMs =
    hoverIdx !== null ? (hoverIdx / Math.max(1, sampleCount - 1)) * totalMs : null;

  const primaryPeak = mode === 'current' ? peakI : peakV;
  const formatBound = (val: number) =>
    mode === 'current' ? val.toFixed(2) : val.toFixed(0);

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="min-w-0 flex items-center gap-2">
          <span
            className={`inline-block w-2.5 h-2.5 rounded-sm shrink-0 ${
              mode === 'voltage'
                ? 'bg-amber-500'
                : mode === 'current'
                  ? 'bg-cyan-500'
                  : 'bg-gradient-to-r from-amber-500 to-cyan-500'
            }`}
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {title}
          </h3>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 shrink-0 telemetry-num">
          {mode !== 'current' && (
            <span className="text-amber-600 dark:text-amber-400">
              {telemetry.vrms.toFixed(1)} Vrms
            </span>
          )}
          {mode === 'combined' && <span className="text-slate-400">·</span>}
          {mode !== 'voltage' && (
            <span className="text-cyan-600 dark:text-cyan-400">
              {telemetry.irms.toFixed(3)} Arms
            </span>
          )}
          {mode === 'combined' && (
            <>
              <span className="text-slate-400">·</span>
              <span>φ={telemetry.phiDeg.toFixed(1)}°</span>
            </>
          )}
        </div>
      </div>

      <div className="relative p-2 scope-grid-light dark:scope-grid-dark">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block cursor-crosshair select-none touch-none"
          onMouseMove={handlePointer}
          onMouseLeave={() => setHoverIdx(null)}
          onTouchMove={handlePointer}
          onTouchEnd={() => setHoverIdx(null)}
          role="img"
          aria-label={title}
        >
          {/* Horizontal grid & axis labels */}
          {[-1, -0.5, 0, 0.5, 1].map((frac) => {
            const y = midY - frac * (plotH * 0.46);
            const isZero = frac === 0;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={isZero ? 'currentColor' : 'currentColor'}
                  className={
                    isZero
                      ? 'text-slate-400/60 dark:text-slate-500/70'
                      : 'text-slate-300/60 dark:text-slate-700/50'
                  }
                  strokeWidth={isZero ? 1.2 : 0.75}
                  strokeDasharray={isZero ? undefined : '4 4'}
                />
                {(frac === 1 || frac === 0 || frac === -1) && (
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                    direction="ltr"
                  >
                    {frac === 0 ? '0' : `${frac > 0 ? '+' : '-'}${formatBound(primaryPeak * Math.abs(frac))}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Vertical time divisions */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const x = padL + frac * plotW;
            const ms = totalMs * frac;
            return (
              <g key={frac}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={height - padB}
                  stroke="currentColor"
                  className="text-slate-300/50 dark:text-slate-700/40"
                  strokeWidth={0.75}
                  strokeDasharray="3 4"
                />
                <text
                  x={x}
                  y={height - 8}
                  textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                  direction="ltr"
                >
                  {ms.toFixed(0)} ms
                </text>
              </g>
            );
          })}

          {/* Voltage Waveform */}
          {(mode === 'voltage' || mode === 'combined') && pathV && (
            <path
              d={pathV}
              fill="none"
              stroke="#F59E0B"
              strokeWidth={mode === 'voltage' ? 2.4 : 2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Current Waveform */}
          {(mode === 'current' || mode === 'combined') && pathI && (
            <path
              d={pathI}
              fill="none"
              stroke="#06B6D4"
              strokeWidth={mode === 'current' ? 2.4 : 2.1}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={mode === 'combined' ? undefined : undefined}
            />
          )}

          {/* Zero-phase clipping limit visual cue */}
          {telemetry.clipped && (
            <text
              x={width - padR - 4}
              y={padT + 12}
              textAnchor="end"
              className="fill-rose-500 text-[10px] font-mono font-semibold"
              direction="ltr"
            >
              CLIPPING
            </text>
          )}

          {/* Interactive Crosshair Probe */}
          {hoverX !== null && (
            <g>
              <line
                x1={hoverX}
                y1={padT}
                x2={hoverX}
                y2={height - padB}
                stroke="#94A3B8"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {hoverV !== null && (mode === 'voltage' || mode === 'combined') && (
                <circle
                  cx={hoverX}
                  cy={midY - (hoverV / peakV) * (plotH * 0.46)}
                  r={4}
                  fill="#F59E0B"
                  stroke="#070B12"
                  strokeWidth={1.5}
                />
              )}
              {hoverI !== null && (mode === 'current' || mode === 'combined') && (
                <circle
                  cx={hoverX}
                  cy={midY - (hoverI / peakI) * (plotH * 0.46)}
                  r={4}
                  fill="#06B6D4"
                  stroke="#070B12"
                  strokeWidth={1.5}
                />
              )}
            </g>
          )}
        </svg>

        {/* Crosshair floating readout */}
        {hoverIdx !== null && (
          <div
            className="absolute top-3 start-14 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-[11px] text-slate-800 dark:text-slate-100 telemetry-num pointer-events-none flex items-center gap-2.5"
            dir="ltr"
          >
            <span className="text-slate-500">t={hoverMs?.toFixed(1)}ms</span>
            {hoverV !== null && mode !== 'current' && (
              <span className="text-amber-600 dark:text-amber-400">
                v={hoverV.toFixed(1)}V
              </span>
            )}
            {hoverI !== null && mode !== 'voltage' && (
              <span className="text-cyan-600 dark:text-cyan-400">
                i={hoverI.toFixed(3)}A
              </span>
            )}
          </div>
        )}
      </div>

      {/* Subtle footer metadata line (unboxed, typographic separator) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-slate-200/70 dark:border-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {caption ??
            (isRealSamples
              ? lang === 'ar'
                ? 'عينات حقيقية من ذاكرة vb/ib'
                : 'Live ring-buffer samples'
              : lang === 'ar'
                ? 'إشارة أعيد بناؤها من Vrms / Irms / φ'
                : 'Reconstructed waveform')}
        </span>
        <span className="telemetry-num">
          {mode === 'combined'
            ? `Vpeak ${(telemetry.vrms * Math.SQRT2).toFixed(0)}V · Ipeak ${(telemetry.irms * Math.SQRT2).toFixed(3)}A`
            : `${unit} · ${telemetry.freq.toFixed(2)} Hz`}
        </span>
      </div>
    </div>
  );
};
