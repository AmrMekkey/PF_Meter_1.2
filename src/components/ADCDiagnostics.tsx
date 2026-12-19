import React from 'react';
import { APFCTelemetry, Lang } from '../types/apfc';

interface ADCDiagnosticsProps {
  telemetry: APFCTelemetry;
  lang: Lang;
}

export const ADCDiagnostics: React.FC<ADCDiagnosticsProps> = ({ telemetry, lang }) => {
  const { vmin, vmax, imin, imax, clipped } = telemetry;
  const hasData = vmin !== undefined && vmax !== undefined;

  const renderRange = (label: string, pin: string, minVal = 512, maxVal = 512, accent: string) => {
    const leftPct = Math.max(0, Math.min(100, (minVal / 1023) * 100));
    const widthPct = Math.max(1.5, Math.min(100 - leftPct, ((maxVal - minVal) / 1023) * 100));
    const isWarn = minVal <= 2 || maxVal >= 1021;
    const midEst = Math.round((minVal + maxVal) / 2);

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {label} <span className="text-slate-400 telemetry-num">({pin})</span>
          </span>
          <span className={`telemetry-num ${isWarn ? 'text-rose-500 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
            {minVal} → {maxVal} <span className="text-[11px] opacity-80">(mid {midEst})</span>
          </span>
        </div>
        <div className="relative h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          {/* 512 center bias tick */}
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-400/70 dark:bg-slate-500/70 z-10" />
          <div
            className={`absolute top-0 bottom-0 rounded-full ${isWarn ? 'bg-rose-500' : accent}`}
            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ar' ? 'تشخيص عينات الـ ADC الخام (0..1023)' : 'Raw ADC Bounds (0..1023)'}
        </h3>
        <span
          className={`text-xs font-medium ${
            clipped ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {clipped
            ? lang === 'ar'
              ? 'تشبّع (Clipping)'
              : 'Clipping Detected'
            : lang === 'ar'
              ? 'ضمن المدى السليم'
              : 'Within Safe Range'}
        </span>
      </div>

      {hasData ? (
        <div className="space-y-3">
          {renderRange(lang === 'ar' ? 'قناة الجهد' : 'Voltage Channel', 'A0', vmin, vmax, 'bg-amber-500')}
          {renderRange(lang === 'ar' ? 'قناة التيار' : 'Current Channel', 'A1', imin, imax, 'bg-cyan-500')}
          <div className="flex items-center justify-between text-[11px] text-slate-400 telemetry-num pt-1">
            <span>0 (Clip)</span>
            <span>512 (2.5V Bias)</span>
            <span>1023 (Clip)</span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'ar'
            ? 'استخدم الكود المحدّث (APFC frame) لعرض حدود قراءات الـ ADC الخام والتأكد من اتزان الـ 2.5V Bias.'
            : 'Use the updated APFC telemetry frame to view raw ADC min/max bounds and verify 2.5V bias centering.'}
        </p>
      )}
    </div>
  );
};
