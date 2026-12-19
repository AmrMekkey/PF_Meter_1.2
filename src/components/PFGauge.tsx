import React from 'react';
import { APFCTelemetry, ARDUINO_CONSTANTS, Lang } from '../types/apfc';

interface PFGaugeProps {
  telemetry: APFCTelemetry;
  lang: Lang;
  stateLabel: string;
}

export const PFGauge: React.FC<PFGaugeProps> = ({ telemetry, lang, stateLabel }) => {
  const { pf, pfValid, state, uncompPF, phiDeg } = telemetry;
  const clamped = pfValid ? Math.max(0, Math.min(1, Math.abs(pf))) : 0;

  const r = 74;
  const cx = 100;
  const cy = 94;
  const startAngle = Math.PI;
  const totalAngle = Math.PI;

  const arcPoint = (val: number) => {
    const a = startAngle - val * totalAngle;
    return {
      x: cx + r * Math.cos(a),
      y: cy - r * Math.sin(a),
    };
  };

  const trackEnd = arcPoint(1);
  const valEnd = arcPoint(clamped);
  const targetStart = arcPoint(ARDUINO_CONSTANTS.PF_LOW_THRESH);
  const largeArc = clamped > 0.5 ? 1 : 0;

  const strokeColor =
    state === 'unity'
      ? '#10B981'
      : state === 'lagging'
        ? clamped >= 0.9
          ? '#F59E0B'
          : '#F43F5E'
        : state === 'leading'
          ? '#06B6D4'
          : state === 'ct_reversed'
            ? '#F43F5E'
            : '#64748B';

  const textTone =
    state === 'unity'
      ? 'text-emerald-600 dark:text-emerald-400'
      : state === 'lagging'
        ? clamped >= 0.9
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-rose-600 dark:text-rose-400'
        : state === 'leading'
          ? 'text-cyan-600 dark:text-cyan-400'
          : state === 'ct_reversed'
            ? 'text-rose-600 dark:text-rose-400'
            : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="flex flex-col items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 h-full">
      <div className="w-full flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
          {lang === 'ar' ? 'معامل القدرة الحقيقي (PF)' : 'True Power Factor'}
        </span>
        <span className="telemetry-num">
          {lang === 'ar' ? 'الهدف' : 'Target'} {ARDUINO_CONSTANTS.TARGET_PF.toFixed(2)}
        </span>
      </div>

      <svg viewBox="0 0 200 112" className="w-full max-w-[230px] h-auto mt-1" aria-label="Power Factor Gauge">
        {/* Background track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${trackEnd.x} ${trackEnd.y}`}
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-800"
          strokeWidth={12}
          strokeLinecap="round"
        />

        {/* Target optimal zone 0.95 -> 1.00 */}
        <path
          d={`M ${targetStart.x} ${targetStart.y} A ${r} ${r} 0 0 1 ${trackEnd.x} ${trackEnd.y}`}
          fill="none"
          stroke="#10B981"
          strokeOpacity={0.35}
          strokeWidth={14}
          strokeLinecap="round"
        />

        {/* Active arc */}
        {pfValid && clamped > 0.01 && (
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 ${largeArc} 1 ${valEnd.x} ${valEnd.y}`}
            fill="none"
            stroke={strokeColor}
            strokeWidth={12}
            strokeLinecap="round"
          />
        )}

        {/* Value readout */}
        <text
          x={cx}
          y={cy - 18}
          textAnchor="middle"
          className="fill-slate-900 dark:fill-slate-50 font-mono text-[32px] font-bold"
          direction="ltr"
        >
          {pfValid ? pf.toFixed(3) : '---'}
        </text>

        <text
          x={cx}
          y={cy + 2}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 font-mono text-[11px]"
          direction="ltr"
        >
          φ = {pfValid ? `${phiDeg.toFixed(1)}°` : '--'}
        </text>

        {/* Scale labels */}
        <text x={cx - r} y={cy + 16} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
          0.0
        </text>
        <text x={cx} y={cy - r - 6} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
          0.5
        </text>
        <text x={cx + r} y={cy + 16} textAnchor="middle" className="fill-slate-400 text-[9px] font-mono">
          1.0
        </text>
      </svg>

      <div className="w-full pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between text-xs gap-2">
        <span className={`font-medium ${textTone}`}>{stateLabel}</span>
        {pfValid && telemetry.cap_uF > 0 && uncompPF > 0 && (
          <span className="text-slate-500 dark:text-slate-400 telemetry-num">
            {uncompPF.toFixed(2)} → {pf.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
};
