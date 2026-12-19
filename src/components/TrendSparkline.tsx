import React from 'react';
import { Lang } from '../types/apfc';

interface TrendPoint {
  t: number;
  vrms: number;
  irms: number;
  pf: number;
  cap_uF: number;
}

interface TrendSparklineProps {
  history: TrendPoint[];
  lang: Lang;
}

export const TrendSparkline: React.FC<TrendSparklineProps> = ({ history, lang }) => {
  const width = 640;
  const height = 150;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const makeLine = (values: number[], minVal: number, maxVal: number) => {
    if (values.length < 2) return '';
    const range = Math.max(0.001, maxVal - minVal);
    return values
      .map((val, idx) => {
        const x = padL + (idx / (values.length - 1)) * plotW;
        const clamped = Math.max(minVal, Math.min(maxVal, val));
        const y = padT + plotH - ((clamped - minVal) / range) * plotH;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const pfLine = makeLine(history.map((h) => h.pf), 0, 1);
  const capLine = makeLine(history.map((h) => h.cap_uF), 0, 3.5);
  const targetY = padT + plotH - (0.97 / 1) * plotH;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ar'
            ? 'استجابة تصحيح معامل القدرة والمكثفات عبر الزمن'
            : 'Power Factor & Capacitance History'}
        </h3>
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-0.5 bg-emerald-500" />
            PF
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-0.5 bg-cyan-500" />
            C (µF)
          </span>
          <span className="telemetry-num">
            {history.length} {lang === 'ar' ? 'قراءة' : 'pts'}
          </span>
        </div>
      </div>

      <div className="p-2 scope-grid-light dark:scope-grid-dark">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="PF and Cap History">
          {[0, 0.5, 1].map((v) => {
            const y = padT + plotH - v * plotH;
            return (
              <g key={v}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-300/60 dark:text-slate-700/50"
                  strokeWidth={0.75}
                  strokeDasharray="3 4"
                />
                <text x={padL - 6} y={y + 3} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {v.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Target PF 0.97 reference line */}
          <line
            x1={padL}
            y1={targetY}
            x2={width - padR}
            y2={targetY}
            stroke="#10B981"
            strokeOpacity={0.45}
            strokeWidth={1}
            strokeDasharray="4 4"
          />

          {capLine && (
            <path d={capLine} fill="none" stroke="#06B6D4" strokeWidth={2} strokeLinejoin="round" />
          )}
          {pfLine && (
            <path d={pfLine} fill="none" stroke="#10B981" strokeWidth={2.4} strokeLinejoin="round" />
          )}
        </svg>
      </div>
    </div>
  );
};
