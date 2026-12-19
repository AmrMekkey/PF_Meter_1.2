import React from 'react';
import { APFCTelemetry, Lang } from '../types/apfc';

interface PowerTriangleProps {
  telemetry: APFCTelemetry;
  lang: Lang;
}

export const PowerTriangle: React.FC<PowerTriangleProps> = ({ telemetry, lang }) => {
  const { p, q, s, qCapVAR, pf, phiDeg, pfValid, lagging } = telemetry;

  const width = 360;
  const height = 250;
  const originX = 48;
  const originY = lagging ? 202 : 95;

  const maxP = Math.max(p, 30);
  const qUncomp = q + qCapVAR;
  const maxQAbs = Math.max(Math.abs(q), Math.abs(qUncomp), 20);

  const availW = 248;
  const availH = lagging ? 156 : 112;

  const scale = Math.min(availW / maxP, availH / maxQAbs);
  const px = originX + (pfValid ? Math.max(0, p) * scale : 0);
  const qy = originY - (pfValid ? q * scale : 0);
  const qUncompY = originY - (pfValid ? qUncomp * scale : 0);

  // Arc for phase angle phi
  const arcR = 38;
  const phiRad = Math.atan2(originY - qy, px - originX);
  const arcEndX = originX + arcR * Math.cos(phiRad);
  const arcEndY = originY - arcR * Math.sin(phiRad);
  const showArc = pfValid && p > 1 && Math.abs(q) > 0.8;

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'مثلث القدرة (Power Triangle)' : 'Power Triangle'}
        </h3>
        <span className="text-xs text-slate-500 dark:text-slate-400 telemetry-num">
          φ = {phiDeg.toFixed(1)}°
        </span>
      </div>

      <div className="p-3 flex-1 flex flex-col justify-center">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Power Triangle Diagram">
          {/* Origin Axes */}
          <line
            x1={originX - 10}
            y1={originY}
            x2={width - 20}
            y2={originY}
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
            strokeWidth={1}
          />
          <line
            x1={originX}
            y1={20}
            x2={originX}
            y2={height - 16}
            stroke="currentColor"
            className="text-slate-300 dark:text-slate-700"
            strokeWidth={1}
          />

          {/* Uncompensated ghost triangle (if capacitor bank is active) */}
          {pfValid && qCapVAR > 0.5 && (
            <g opacity={0.6}>
              <line
                x1={originX}
                y1={originY}
                x2={px}
                y2={Math.max(22, Math.min(height - 20, qUncompY))}
                stroke="#94A3B8"
                strokeWidth={1.4}
                strokeDasharray="5 4"
              />
              <line
                x1={px}
                y1={qy}
                x2={px}
                y2={Math.max(22, Math.min(height - 20, qUncompY))}
                stroke="#06B6D4"
                strokeWidth={2}
                strokeDasharray="4 3"
              />
              <text
                x={Math.min(width - 6, px + 8)}
                y={(qy + Math.max(22, qUncompY)) / 2 + 3}
                className="fill-cyan-600 dark:fill-cyan-400 text-[10px] font-mono"
                direction="ltr"
              >
                -Qc {qCapVAR.toFixed(1)}
              </text>
            </g>
          )}

          {/* Main Active Triangle Fill */}
          {pfValid && (
            <polygon
              points={`${originX},${originY} ${px},${originY} ${px},${qy}`}
              className={lagging ? 'fill-rose-500/10' : 'fill-cyan-500/10'}
            />
          )}

          {/* Active Power P (horizontal) */}
          <line
            x1={originX}
            y1={originY}
            x2={px}
            y2={originY}
            stroke="#10B981"
            strokeWidth={3}
            strokeLinecap="round"
          />

          {/* Reactive Power Q (vertical) */}
          <line
            x1={px}
            y1={originY}
            x2={px}
            y2={qy}
            stroke={lagging ? '#F43F5E' : '#06B6D4'}
            strokeWidth={3}
            strokeLinecap="round"
          />

          {/* Apparent Power S (hypotenuse) */}
          <line
            x1={originX}
            y1={originY}
            x2={px}
            y2={qy}
            stroke={lagging ? '#F59E0B' : '#38BDF8'}
            strokeWidth={2.5}
            strokeLinecap="round"
          />

          {/* Angle Arc */}
          {showArc && (
            <path
              d={`M ${originX + arcR} ${originY} A ${arcR} ${arcR} 0 0 ${q >= 0 ? 0 : 1} ${arcEndX} ${arcEndY}`}
              fill="none"
              stroke="currentColor"
              className="text-slate-500 dark:text-slate-400"
              strokeWidth={1.3}
            />
          )}

          {/* Vertex Markers */}
          <circle cx={originX} cy={originY} r={3.5} className="fill-slate-600 dark:fill-slate-300" />
          {pfValid && (
            <>
              <circle cx={px} cy={qy} r={4} fill={lagging ? '#F59E0B' : '#06B6D4'} />
              <text
                x={(originX + px) / 2}
                y={originY + (lagging ? 18 : -10)}
                textAnchor="middle"
                className="fill-emerald-600 dark:fill-emerald-400 text-[11px] font-mono font-semibold"
                direction="ltr"
              >
                P = {p.toFixed(1)} W
              </text>
              <text
                x={Math.min(width - 6, px + 8)}
                y={(originY + qy) / 2 + 4}
                textAnchor="start"
                className={`text-[11px] font-mono font-semibold ${
                  lagging ? 'fill-rose-600 dark:fill-rose-400' : 'fill-cyan-600 dark:fill-cyan-400'
                }`}
                direction="ltr"
              >
                Q = {q.toFixed(1)}
              </text>
              <text
                x={(originX + px) / 2 - 8}
                y={(originY + qy) / 2 - 8}
                textAnchor="end"
                className="fill-amber-600 dark:fill-amber-400 text-[11px] font-mono font-semibold"
                direction="ltr"
              >
                S = {s.toFixed(1)} VA
              </text>
            </>
          )}

          {!pfValid && (
            <text
              x={width / 2}
              y={height / 2}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-xs"
            >
              {lang === 'ar' ? 'الحمل مفصول — لا توجد قدرة' : 'Load OFF — Zero Power Vector'}
            </text>
          )}
        </svg>

        <div className="mt-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 grid grid-cols-3 gap-2 text-center text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'فعالة P' : 'Active P'}
            </div>
            <div className="telemetry-num font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {p.toFixed(1)} W
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'تفاعلية Q' : 'Reactive Q'}
            </div>
            <div
              className={`telemetry-num font-semibold mt-0.5 ${
                lagging ? 'text-rose-600 dark:text-rose-400' : 'text-cyan-600 dark:text-cyan-400'
              }`}
            >
              {q.toFixed(1)} VAR
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'ظاهرية S' : 'Apparent S'}
            </div>
            <div className="telemetry-num font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
              {s.toFixed(1)} VA
            </div>
          </div>
        </div>

        {pfValid && (
          <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>cos(φ) = P / S</span>
            <span aria-hidden="true">·</span>
            <span className="telemetry-num text-slate-700 dark:text-slate-200 font-medium">
              {pf.toFixed(3)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
