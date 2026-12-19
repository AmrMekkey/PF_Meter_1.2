import React, { useState } from 'react';
import { Check, Copy, Download, AlertTriangle } from 'lucide-react';
import { Lang } from '../types/apfc';
import { ARDUINO_HC06_SKETCH } from '../utils/arduinoSketch';

interface ArduinoCodeViewProps {
  lang: Lang;
}

export const ArduinoCodeView: React.FC<ArduinoCodeViewProps> = ({ lang }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ARDUINO_HC06_SKETCH);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([ARDUINO_HC06_SKETCH], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'APFC_HC06_Final.ino';
    a.click();
    URL.revokeObjectURL(url);
  };

  const wiringRows = [
    { hc06: 'VCC', arduino: '5V', note: lang === 'ar' ? 'تغذية الموديول' : 'Module power' },
    { hc06: 'GND', arduino: 'GND', note: lang === 'ar' ? 'أرضي مشترك' : 'Common ground' },
    { hc06: 'TXD', arduino: 'D10 (BT_RX)', note: lang === 'ar' ? 'مباشرة بدون مقاومات' : 'Direct connection' },
    {
      hc06: 'RXD (3.3V)',
      arduino: 'D11 (BT_TX)',
      note: lang === 'ar' ? 'مقسّم جهد 1kΩ / 2kΩ ضروري لحماية HC-06' : 'Use 1kΩ / 2kΩ divider (5V → 3.3V)',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Wiring Table & Key Additions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            {lang === 'ar' ? 'توصيل موديول HC-06 مع Arduino Uno' : 'HC-06 Wiring to Arduino Uno'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 text-start font-medium">HC-06</th>
                  <th className="py-2 text-start font-medium">Arduino Uno</th>
                  <th className="py-2 text-start font-medium">{lang === 'ar' ? 'ملاحظة' : 'Note'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {wiringRows.map((row) => (
                  <tr key={row.hc06}>
                    <td className="py-2 font-mono font-semibold text-cyan-600 dark:text-cyan-400" dir="ltr">
                      {row.hc06}
                    </td>
                    <td className="py-2 font-mono text-slate-800 dark:text-slate-200" dir="ltr">
                      {row.arduino}
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-400">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 space-y-2.5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'إيه اللي اتضاف بدون تغيير الـ Logic؟' : 'What Was Added (Core Logic Untouched)'}
          </h3>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed list-disc list-inside">
            <li>
              {lang === 'ar'
                ? 'إضافة SoftwareSerial على D10 / D11 للتواصل مع HC-06 بسرعة 9600 bps.'
                : 'Added SoftwareSerial on D10/D11 for HC-06 at 9600 baud.'}
            </li>
            <li>
              {lang === 'ar'
                ? 'إرسال إطار APFC منظّم يضم: V, I, P, S, Q, PF, φ, Hz, Step, Cap_uF, Mask, Clipping, حدود ADC.'
                : 'Added structured APFC frame including Q, phi, mask, clipping, and raw ADC min/max bounds.'}
            </li>
            <li>
              {lang === 'ar'
                ? 'إرسال 32 عينة حقيقية من الـ Ring Buffer (vb/ib) لرسم الإشارة الفعلية (اختياري عبر SEND_WAVEFORM).'
                : 'Optional 32-point real ring-buffer waveform burst via SEND_WAVEFORM.'}
            </li>
          </ul>
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-start gap-2 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {lang === 'ar'
                ? 'ملحوظة في كودك الأصلي: التعليق يذكر R4 (2.2 µF على D5) و 14 مرحلة، بينما NUM_STEPS = 8 يستخدم 3 بتات فقط (D2–D4). سبنا الجدول زي ما هو بالضبط عشان منغيرش الـ logic.'
                : 'Note from your original sketch: comments mention 14 steps and D5 (2.2 µF), while NUM_STEPS = 8 uses 3 bits (D2–D4). Left untouched per your request.'}
            </span>
          </div>
        </div>
      </div>

      {/* Code Block */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <span className="font-mono text-xs text-slate-700 dark:text-slate-300" dir="ltr">
            APFC_HC06_Final.ino
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[36px]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied
                ? lang === 'ar'
                  ? 'تم النسخ'
                  : 'Copied'
                : lang === 'ar'
                  ? 'نسخ الكود'
                  : 'Copy Code'}
            </button>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'تحميل .ino' : 'Download .ino'}
            </button>
          </div>
        </div>

        <pre
          dir="ltr"
          className="p-4 text-[11px] sm:text-xs font-mono text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#070B12] overflow-x-auto max-h-[540px] overflow-y-auto leading-relaxed"
        >
          <code>{ARDUINO_HC06_SKETCH}</code>
        </pre>
      </div>
    </div>
  );
};
