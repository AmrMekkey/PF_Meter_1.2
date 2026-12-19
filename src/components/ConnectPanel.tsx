import React, { useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  Cable,
  Cpu,
  Info,
  Play,
  RefreshCw,
  Send,
  Sliders,
  Square,
} from 'lucide-react';
import { ConnectionSource, Lang, SimulatorConfig } from '../types/apfc';
import { SIM_PRESETS } from '../utils/apfcSimulator';
import {
  isClassicBluetoothAvailable,
  PairedBTDevice,
} from '../services/classicBluetooth';

interface ConnectPanelProps {
  lang: Lang;
  source: ConnectionSource;
  hwConnected: boolean;
  hwStatusText: string;
  pairedDevices: PairedBTDevice[];
  loadingDevices: boolean;
  activeMac: string | null;
  simConfig: SimulatorConfig;
  onUpdateSim: (patch: Partial<SimulatorConfig>) => void;
  onSelectSource: (src: ConnectionSource) => void;
  onRefreshHC06: () => Promise<void>;
  onConnectHC06: (device: PairedBTDevice) => Promise<void>;
  onConnectSerial: () => Promise<void>;
  onConnectBLE: () => Promise<void>;
  onDisconnectHW: () => Promise<void>;
  onInjectManualLine: (line: string) => boolean;
}

export const ConnectPanel: React.FC<ConnectPanelProps> = ({
  lang,
  source,
  hwConnected,
  hwStatusText,
  pairedDevices,
  loadingDevices,
  activeMac,
  simConfig,
  onUpdateSim,
  onSelectSource,
  onRefreshHC06,
  onConnectHC06,
  onConnectSerial,
  onConnectBLE,
  onDisconnectHW,
  onInjectManualLine,
}) => {
  const [manualText, setManualText] = useState(
    'APFC,229.4,0.214,26.8,49.1,41.1,0.546,56.9,50.02,0,0.0,0,0,1,1,398,626,478,546'
  );
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  const hc06Native = isClassicBluetoothAvailable();
  const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;
  const bleSupported = typeof navigator !== 'undefined' && 'bluetooth' in navigator;

  const handleInject = () => {
    const ok = onInjectManualLine(manualText);
    setManualFeedback(
      ok
        ? lang === 'ar'
          ? 'تم تحليل القراءة وتحديث اللوحة بنجاح.'
          : 'Packet parsed and dashboard updated.'
        : lang === 'ar'
          ? 'تعذر قراءة السطر — تأكد من تنسيق APFC أو CSV أو نص الـ Serial.'
          : 'Could not parse line — check APFC, CSV, or Serial format.'
    );
  };

  return (
    <div className="space-y-6">
      {/* Primary Card: HC-06 Classic Bluetooth (Active inside APK via Capacitor) */}
      <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#0D131F] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              {hwConnected && source === 'hc06' ? (
                <BluetoothConnected className="w-5 h-5 text-emerald-500 shrink-0" />
              ) : (
                <Bluetooth className="w-5 h-5 text-emerald-500 shrink-0" />
              )}
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ar'
                  ? 'بلوتوث HC-06 مباشر (Classic SPP — داخل الـ APK)'
                  : 'HC-06 Classic Bluetooth (SPP — Native APK)'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {hc06Native
                ? lang === 'ar'
                  ? 'اعمل Pair الأول مع HC-06 من إعدادات بلوتوث الموبايل (الرقم السري غالباً 1234 أو 0000)، وبعدها اضغط "تحديث القائمة" واضغط على HC-06.'
                  : 'Pair your HC-06 in Android Bluetooth settings first (PIN: 1234 or 0000), then refresh the list and tap HC-06.'
                : lang === 'ar'
                  ? 'القسم ده مبرمج وجاهز للعمل تلقائياً بمجرد تحويل المشروع إلى APK عبر GitHub Workflow المرفق (.github/workflows/build-apk.yml).'
                  : 'Pre-wired and ready — activates automatically inside the Android APK built by .github/workflows/build-apk.yml.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hwConnected && source === 'hc06' ? (
              <button
                onClick={onDisconnectHW}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Square className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'قطع الاتصال' : 'Disconnect'}
              </button>
            ) : (
              <button
                onClick={onRefreshHC06}
                disabled={!hc06Native || loadingDevices}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDevices ? 'animate-spin' : ''}`} />
                {lang === 'ar' ? 'عرض الأجهزة المقترنة' : 'List Paired Devices'}
              </button>
            )}
          </div>
        </div>

        {/* Paired Devices List (when running in APK) */}
        {hc06Native && pairedDevices.length > 0 && (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80 pt-2">
            {pairedDevices.map((dev) => {
              const isCurrent = hwConnected && source === 'hc06' && activeMac === dev.address;
              return (
                <div
                  key={dev.address}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {dev.name || 'Bluetooth Device'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                      {dev.address}
                    </div>
                  </div>
                  <button
                    onClick={() => (isCurrent ? onDisconnectHW() : onConnectHC06(dev))}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 min-h-[38px] transition-colors ${
                      isCurrent
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
                    }`}
                  >
                    {isCurrent
                      ? lang === 'ar'
                        ? 'فصل'
                        : 'Disconnect'
                      : lang === 'ar'
                        ? 'اتصال'
                        : 'Connect'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!hc06Native && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              {lang === 'ar'
                ? 'تم تجهيز capacitor.config.json و .github/workflows/build-apk.yml و arduino/APFC_HC06_Final.ino و APK_BUILD_GUIDE.md — ارفع المشروع على GitHub وهيبني لك ملف app-debug.apk جاهز تلقائياً.'
                : 'Ready to build: capacitor.config.json, .github/workflows/build-apk.yml, arduino/APFC_HC06_Final.ino, and APK_BUILD_GUIDE.md are all included in the repository.'}
            </span>
          </div>
        )}
      </div>

      {/* Browser / Alternative Hardware Connections */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Web Serial (USB / OTG) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Cable className="w-5 h-5 text-cyan-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? 'اتصال USB / OTG المباشر' : 'Direct USB / OTG (Web Serial)'}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">9600 bps</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'ar'
                ? 'اربط الـ Arduino Uno مباشرة بالكمبيوتر أو الموبايل (عبر وصلة OTG) في Chrome لقراءة القيم الحية وموجات الجهد والتيار فوراً.'
                : 'Connect Arduino Uno directly via USB or Android OTG in Chrome for live telemetry and waveform streaming.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hwConnected && source === 'serial' ? (
              <button
                onClick={onDisconnectHW}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Square className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'قطع الاتصال' : 'Disconnect'}
              </button>
            ) : (
              <button
                onClick={onConnectSerial}
                disabled={!serialSupported}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Cable className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'اختيار منفذ USB' : 'Select Serial Port'}
              </button>
            )}
            {!serialSupported && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                {lang === 'ar' ? 'مدعوم في Chrome / Edge' : 'Requires Chrome / Edge'}
              </span>
            )}
          </div>
        </div>

        {/* Web Bluetooth (BLE UART) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Bluetooth className="w-5 h-5 text-blue-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ar' ? 'بلوتوث BLE (للمتصفح)' : 'BLE UART (Browser)'}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">HM-10 / ESP32</span>
            </div>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'ar'
                ? 'خيار بديل من المتصفح لو استخدمت موديول BLE (مثل HM-10 أو AT-09 أو ESP32) بدلاً من HC-06.'
                : 'Browser alternative if using a BLE UART module (HM-10 / AT-09 / ESP32) instead of HC-06.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hwConnected && source === 'ble' ? (
              <button
                onClick={onDisconnectHW}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Square className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'فصل البلوتوث' : 'Disconnect BLE'}
              </button>
            ) : (
              <button
                onClick={onConnectBLE}
                disabled={!bleSupported}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'البحث عن جهاز BLE' : 'Scan BLE Device'}
              </button>
            )}
            {!bleSupported && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                {lang === 'ar' ? 'غير متاح بهذا المتصفح' : 'Not available here'}
              </span>
            )}
          </div>
        </div>
      </div>

      {hwStatusText && (
        <div className="text-xs text-slate-600 dark:text-slate-300 px-1 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-slate-400 shrink-0" />
          <span>{hwStatusText}</span>
        </div>
      )}

      {/* Manual Serial / HC-06 Terminal Packet Tester */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ar'
              ? 'لصق قراءة حقيقية من Serial Monitor / Bluetooth Terminal'
              : 'Paste Live Frame from Serial Monitor / Bluetooth Terminal'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'يدعم البرنامج تنسيق APFC الجديد، وصيغة CSV، ونص الـ Serial Monitor الأصلي (V=... | I=... | PF=...).'
              : 'Auto-parses the APFC frame, CSV output, JSON, and the original Arduino Serial Monitor text format.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            dir="ltr"
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            placeholder="APFC,230.0,0.200,23.0,46.0,39.8,0.500,60.0,50.00,0,0.0,0,0,1,1,400,624,480,544"
          />
          <button
            onClick={handleInject}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap min-h-[40px]"
          >
            <Send className="w-3.5 h-3.5" />
            {lang === 'ar' ? 'عرض القراءة' : 'Parse Line'}
          </button>
        </div>

        {manualFeedback && (
          <p className="text-xs text-cyan-600 dark:text-cyan-400">{manualFeedback}</p>
        )}
      </div>

      {/* APFC Bench Simulator Controls */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ar'
                ? 'محاكي التجربة (APFC Bench Simulator)'
                : 'APFC Bench Simulator'}
            </h3>
          </div>
          <button
            onClick={() => onSelectSource('simulator')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] ${
              source === 'simulator'
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Play className="w-3 h-3" />
            {source === 'simulator'
              ? lang === 'ar'
                ? 'يعمل الآن'
                : 'Active'
              : lang === 'ar'
                ? 'تشغيل المحاكي'
                : 'Use Simulator'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {SIM_PRESETS.map((preset) => (
            <button
              key={preset.id}
              onClick={() => {
                onSelectSource('simulator');
                onUpdateSim(preset.config);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:border-cyan-500/60 text-xs text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap min-h-[36px]"
            >
              {lang === 'ar' ? preset.labelAr : preset.labelEn}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'جهد المصدر (V)' : 'Source Vrms'}
              </span>
              <span className="telemetry-num font-semibold text-amber-500">
                {simConfig.loadVoltage.toFixed(0)} V
              </span>
            </div>
            <input
              type="range"
              min={170}
              max={250}
              step={1}
              value={simConfig.loadVoltage}
              onChange={(e) => onUpdateSim({ loadVoltage: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'تيار الحمل (A)' : 'Load Current'}
              </span>
              <span className="telemetry-num font-semibold text-cyan-500">
                {simConfig.loadCurrent.toFixed(2)} A
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.01}
              value={simConfig.loadCurrent}
              onChange={(e) =>
                onUpdateSim({
                  loadCurrent: Number(e.target.value),
                  loadMode:
                    Number(e.target.value) < 0.015
                      ? 'off'
                      : simConfig.loadMode === 'off'
                        ? 'lagging'
                        : simConfig.loadMode,
                })
              }
              className="w-full accent-cyan-500"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'PF الحمل الخام' : 'Raw Load PF'}
              </span>
              <span className="telemetry-num font-semibold text-emerald-500">
                {simConfig.loadPowerFactor.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.35}
              max={1.0}
              step={0.01}
              value={simConfig.loadPowerFactor}
              onChange={(e) => onUpdateSim({ loadPowerFactor: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-400">
                {lang === 'ar' ? 'التردد (Hz)' : 'Frequency'}
              </span>
              <span className="telemetry-num font-semibold text-slate-700 dark:text-slate-200">
                {simConfig.frequency.toFixed(1)} Hz
              </span>
            </div>
            <input
              type="range"
              min={48}
              max={62}
              step={0.5}
              value={simConfig.frequency}
              onChange={(e) => onUpdateSim({ frequency: Number(e.target.value) })}
              className="w-full accent-slate-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200/70 dark:border-slate-800/70 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={simConfig.autoCorrection}
              onChange={(e) => onUpdateSim({ autoCorrection: e.target.checked })}
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-700 dark:text-slate-300">
              {lang === 'ar' ? 'تفعيل تصحيح المكثفات التلقائي (APFC)' : 'Enable Auto APFC Switching'}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={simConfig.injectHarmonics}
              onChange={(e) => onUpdateSim({ injectHarmonics: e.target.checked })}
              className="accent-cyan-500 w-4 h-4"
            />
            <span className="text-slate-700 dark:text-slate-300">
              {lang === 'ar' ? 'إضافة توافقيات واقعية (3rd/5th)' : 'Add Realistic Harmonics'}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={simConfig.injectClipping}
              onChange={(e) => onUpdateSim({ injectClipping: e.target.checked })}
              className="accent-rose-500 w-4 h-4"
            />
            <span className="text-slate-700 dark:text-slate-300">
              {lang === 'ar' ? 'محاكاة تحذير Clipping' : 'Test Clipping Alert'}
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};
