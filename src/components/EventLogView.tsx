import React from 'react';
import { Camera, Download, Trash2 } from 'lucide-react';
import { Lang, LogEntry } from '../types/apfc';

interface EventLogViewProps {
  logs: LogEntry[];
  lang: Lang;
  onSaveSnapshot: () => void;
  onClearLog: () => void;
}

export const EventLogView: React.FC<EventLogViewProps> = ({
  logs,
  lang,
  onSaveSnapshot,
  onClearLog,
}) => {
  const handleExportCsv = () => {
    const header = 'Time,Event,Vrms,Irms,P_W,Q_VAR,S_VA,PF,Phi_deg,Freq_Hz,Step,Cap_uF,Note\n';
    const rows = logs
      .map((l) => {
        const iso = new Date(l.timestamp).toISOString();
        const safeNote = `"${l.note.replace(/"/g, '""')}"`;
        return `${iso},${l.kind},${l.vrms.toFixed(1)},${l.irms.toFixed(3)},${l.p.toFixed(1)},${l.q.toFixed(1)},${l.s.toFixed(1)},${l.pf.toFixed(3)},${l.phiDeg.toFixed(1)},${l.freq.toFixed(2)},${l.step},${l.cap_uF.toFixed(1)},${safeNote}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apfc-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kindLabel = (kind: LogEntry['kind']) => {
    const map: Record<LogEntry['kind'], { ar: string; en: string; cls: string }> = {
      step_change: { ar: 'تبديل مكثف', en: 'Step Change', cls: 'text-emerald-600 dark:text-emerald-400' },
      clipping: { ar: 'تحذير Clipping', en: 'Clipping', cls: 'text-rose-600 dark:text-rose-400' },
      ct_warning: { ar: 'اتجاه CT', en: 'CT Warning', cls: 'text-rose-600 dark:text-rose-400' },
      no_voltage: { ar: 'انقطاع الجهد', en: 'No Voltage', cls: 'text-amber-600 dark:text-amber-400' },
      snapshot: { ar: 'لقطة يدوية', en: 'Snapshot', cls: 'text-cyan-600 dark:text-cyan-400' },
      connection: { ar: 'اتصال', en: 'Connection', cls: 'text-slate-600 dark:text-slate-300' },
    };
    return map[kind];
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ar' ? 'سجل القياسات والأحداث' : 'Measurements & Event Log'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {lang === 'ar'
              ? 'يُسجل تلقائياً كل تغيير في مراحل المكثفات أو التحذيرات مع إمكانية التصدير إلى Excel (CSV).'
              : 'Logs every relay step switch, clipping alert, and snapshot with one-click CSV export.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onSaveSnapshot}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[38px]"
          >
            <Camera className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'حفظ لقطة' : 'Save Snapshot'}
          </button>
          <button
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}
          </button>
          <button
            onClick={onClearLog}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap min-h-[38px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'مسح' : 'Clear'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'لا توجد أحداث مسجلة بعد. اضغط "حفظ لقطة" أو انتظر تبديل مرحلة مكثف.'
              : 'No events logged yet. Save a snapshot or trigger a capacitor step change.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50 dark:bg-slate-900/50">
                  <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'الوقت' : 'Time'}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'الحدث' : 'Event'}</th>
                  <th className="py-2.5 px-3 text-start font-medium">Vrms</th>
                  <th className="py-2.5 px-3 text-start font-medium">Irms</th>
                  <th className="py-2.5 px-3 text-start font-medium">P / Q / S</th>
                  <th className="py-2.5 px-3 text-start font-medium">PF</th>
                  <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'المكثف' : 'Cap'}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{lang === 'ar' ? 'التفاصيل' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {logs.map((entry) => {
                  const k = kindLabel(entry.kind);
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 telemetry-num text-slate-500 whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${k.cls}`}>
                        {lang === 'ar' ? k.ar : k.en}
                      </td>
                      <td className="py-2.5 px-3 telemetry-num whitespace-nowrap">
                        {entry.vrms.toFixed(1)} V
                      </td>
                      <td className="py-2.5 px-3 telemetry-num whitespace-nowrap">
                        {entry.irms.toFixed(3)} A
                      </td>
                      <td className="py-2.5 px-3 telemetry-num whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {entry.p.toFixed(1)}W / {entry.q.toFixed(1)} / {entry.s.toFixed(1)}VA
                      </td>
                      <td className="py-2.5 px-3 telemetry-num font-semibold whitespace-nowrap">
                        {entry.pf.toFixed(3)}
                      </td>
                      <td className="py-2.5 px-3 telemetry-num whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                        S{entry.step} ({entry.cap_uF.toFixed(1)}µF)
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 max-w-[220px] truncate">
                        {entry.note}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
