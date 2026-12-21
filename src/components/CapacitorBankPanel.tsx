import React from 'react';
import { APFCTelemetry, CAP_TABLE, Lang, RELAY_CAPS } from '../types/apfc';

interface CapacitorBankPanelProps {
  telemetry: APFCTelemetry;
  lang: Lang;
  apfcEnabled: boolean;
  onToggleAPFC: (next: boolean) => void;
}

export const CapacitorBankPanel: React.FC<CapacitorBankPanelProps> = ({
  telemetry,
  lang,
  apfcEnabled,
  onToggleAPFC,
}) => {
  const { step, cap_uF, mask, activeRelayCount, qCapVAR, qNeededVAR, uncompPF, pf, pfValid } = telemetry;
  const binaryStr = '0b' + (mask & 0b1111).toString(2).padStart(4, '0');
  const currentSpec = CAP_TABLE[step] ?? CAP_TABLE[0];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ar'
              ? 'بنك المكثفات والريليهات (Active LOW)'
              : 'Capacitor Bank & Relays (Active LOW)'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {!apfcEnabled
              ? lang === 'ar'
                ? 'التصحيح متوقف (وضع القياس فقط) — جميع المكثفات مفصولة'
                : 'Correction disabled (meter-only mode) — all capacitors OFF'
              : step === 0
                ? lang === 'ar'
                  ? 'لم يتم تشغيل أي مرحلة مكثفات حالياً (Step 0 — الكل OFF)'
                  : 'No capacitor stages active (Step 0 — All OFF)'
                : lang === 'ar'
                  ? `المرحلة النشطة: Step ${step} (${currentSpec.label}) · ${activeRelayCount} ريليه شغّال`
                  : `Active: Step ${step} (${currentSpec.label}) · ${activeRelayCount} relays ON`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-xs telemetry-num">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {cap_uF.toFixed(1)} µF
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400">{binaryStr}</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={apfcEnabled}
            onClick={() => onToggleAPFC(!apfcEnabled)}
            className="inline-flex items-center gap-2.5 min-h-[38px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 rounded-lg px-1"
          >
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {apfcEnabled
                ? lang === 'ar'
                  ? 'تصحيح PF مفعّل'
                  : 'APFC On'
                : lang === 'ar'
                  ? 'قياس فقط'
                  : 'APFC Off'}
            </span>
            <span
              dir="ltr"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                apfcEnabled
                  ? 'bg-emerald-600'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  apfcEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      <div className="p-4">
        {/* 4 Physical Relay Channels D2..D5 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {RELAY_CAPS.map((relay) => {
            const isOn = ((mask >> relay.index) & 1) === 1;
            const isReserved = relay.index === 3;
            return (
              <div
                key={relay.pin}
                className={`rounded-lg border p-3 transition-colors ${
                  isOn
                    ? 'border-emerald-500/70 bg-emerald-500/10'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="telemetry-num font-semibold text-slate-700 dark:text-slate-200">
                    {relay.label} · {relay.pin}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      isOn
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isOn ? 'ON (LOW)' : 'OFF'}
                  </span>
                </div>

                {/* Simple schematic capacitor symbol */}
                <div className="my-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1" aria-hidden="true">
                    <span className="block w-4 h-0.5 bg-slate-400 dark:bg-slate-500" />
                    <span
                      className={`block w-0.5 h-5 ${
                        isOn ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                    />
                    <span className="block w-1" />
                    <span
                      className={`block w-0.5 h-5 ${
                        isOn ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                    />
                    <span className="block w-4 h-0.5 bg-slate-400 dark:bg-slate-500" />
                  </div>
                  <span className="telemetry-num text-base font-bold text-slate-900 dark:text-slate-100">
                    {relay.cap_uF.toFixed(1)} <span className="text-xs font-normal text-slate-500">µF</span>
                  </span>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isReserved
                    ? lang === 'ar'
                      ? 'جاهز بالهاردوير (غير مدرج بجدول الـ 8)'
                      : 'Wired on D5 (not in 8-step table)'
                    : isOn
                      ? lang === 'ar'
                        ? 'مُدمج في الدائرة'
                        : 'Switched in circuit'
                      : lang === 'ar'
                        ? 'مفصول'
                        : 'Disconnected'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Step Matrix Strip (0..7) */}
        <div className="mt-4 pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span>
              {lang === 'ar'
                ? 'جدول المراحل (CAP_TABLE: 0 → 7)'
                : 'Step Table (CAP_TABLE: 0 → 7)'}
            </span>
            <span className="telemetry-num">
              {lang === 'ar' ? `المرحلة ${step} / 7` : `Step ${step} / 7`}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {CAP_TABLE.map((item) => {
              const active = item.step === step;
              return (
                <div
                  key={item.step}
                  className={`rounded-md py-1.5 px-1 text-center border text-[11px] telemetry-num transition-colors ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <div>S{item.step}</div>
                  <div className="text-[10px] opacity-85">{item.cap_uF.toFixed(1)}µF</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Compensation Summary Line */}
        <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'تعويض المكثفات (Qc)' : 'Bank Qc Supplied'}
            </div>
            <div className="telemetry-num font-semibold text-cyan-600 dark:text-cyan-400 mt-0.5">
              {qCapVAR.toFixed(1)} VAR
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'مطلوب للهدف 0.97' : 'Needed to 0.97'}
            </div>
            <div className="telemetry-num font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
              {qNeededVAR.toFixed(1)} VAR
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'PF قبل التصحيح (تقديري)' : 'Est. Uncomp PF'}
            </div>
            <div className="telemetry-num font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
              {pfValid ? uncompPF.toFixed(3) : '---'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">
              {lang === 'ar' ? 'PF بعد التصحيح' : 'Corrected PF'}
            </div>
            <div className="telemetry-num font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {pfValid ? pf.toFixed(3) : '---'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
