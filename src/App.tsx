import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  ClipboardList,
  Code2,
  Gauge,
  Languages,
  Moon,
  Pause,
  Play,
  Sun,
  Waves,
  WifiOff,
} from 'lucide-react';
import {
  APFCTelemetry,
  AppTab,
  ConnectionSource,
  Lang,
  LogEntry,
  SimulatorConfig,
} from './types/apfc';
import {
  buildReconstructedWaves,
  deriveMetrics,
  parseArduinoLine,
  parseWaveformLine,
} from './utils/apfcParser';
import { SimulatorState, stepSimulator } from './utils/apfcSimulator';
import { copy } from './utils/i18n';
import { WaveformChart } from './components/WaveformChart';
import { PowerTriangle } from './components/PowerTriangle';
import { PFGauge } from './components/PFGauge';
import { CapacitorBankPanel } from './components/CapacitorBankPanel';
import { TrendSparkline } from './components/TrendSparkline';
import { ADCDiagnostics } from './components/ADCDiagnostics';
import { ConnectPanel } from './components/ConnectPanel';
import { ArduinoCodeView } from './components/ArduinoCodeView';
import { EventLogView } from './components/EventLogView';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  BTStatusInfo,
  connectClassicDevice,
  disconnectClassicDevice,
  ensureBluetoothEnabled,
  getBluetoothStatus,
  isClassicBluetoothAvailable,
  listPairedClassicDevices,
  openAndroidBluetoothSettings,
  PairedBTDevice,
  requestBluetoothPermissions,
  startClassicBluetoothScan,
  writeClassicDevice,
} from './services/classicBluetooth';

interface TrendPoint {
  t: number;
  vrms: number;
  irms: number;
  pf: number;
  cap_uF: number;
}

const LOG_STORAGE_KEY = 'apfc_monitor_logs_v1';
const THEME_STORAGE_KEY = 'apfc_monitor_theme_v1';
const LANG_STORAGE_KEY = 'apfc_monitor_lang_v1';

// Minimal TypeScript interfaces for Web Serial & Web Bluetooth APIs
interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable?: WritableStream<Uint8Array> | null;
}

interface BluetoothGATTCharLike {
  startNotifications: () => Promise<BluetoothGATTCharLike>;
  addEventListener: (name: string, fn: (ev: Event) => void) => void;
  writeValue?: (data: BufferSource) => Promise<void>;
  value?: DataView;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connect: () => Promise<{
      getPrimaryService: (uuid: string) => Promise<{
        getCharacteristic: (uuid: string) => Promise<BluetoothGATTCharLike>;
      }>;
    }>;
    disconnect: () => void;
  };
}

const INITIAL_TELEMETRY: APFCTelemetry = deriveMetrics({
  vrms: 230.0,
  irms: 0.25,
  p: 34.5,
  s: 57.5,
  pf: 0.6,
  freq: 50.0,
  lagging: true,
  pfValid: true,
  step: 0,
  cap_uF: 0.0,
  mask: 0,
  clipped: false,
  vmin: 398,
  vmax: 626,
  imin: 472,
  imax: 552,
  source: 'simulator',
});

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [source, setSource] = useState<ConnectionSource>('simulator');
  const [paused, setPaused] = useState(false);
  const [waveView, setWaveView] = useState<'split' | 'combined'>('split');
  const [telemetry, setTelemetry] = useState<APFCTelemetry>(INITIAL_TELEMETRY);
  const [history, setHistory] = useState<TrendPoint[]>([]);
  const [phaseScroll, setPhaseScroll] = useState(0);
  const [sessionWh, setSessionWh] = useState(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [hwConnected, setHwConnected] = useState(false);
  const [hwStatusText, setHwStatusText] = useState('');
  const [pairedDevices, setPairedDevices] = useState<PairedBTDevice[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [scanningBT, setScanningBT] = useState(false);
  const [btStatus, setBtStatus] = useState<BTStatusInfo | null>(null);
  const [activeMac, setActiveMac] = useState<string | null>(null);
  const [connectingMac, setConnectingMac] = useState<string | null>(null);
  const [apfcEnabled, setApfcEnabled] = useState(true);
  const stopScanRef = useRef<(() => Promise<void>) | null>(null);

  const [simConfig, setSimConfig] = useState<SimulatorConfig>({
    enabled: true,
    autoCorrection: true,
    loadVoltage: 230,
    loadCurrent: 0.25,
    loadPowerFactor: 0.6,
    loadMode: 'lagging',
    frequency: 50.0,
    injectHarmonics: false,
    injectClipping: false,
    vScale: 2.85,
  });

  const [logs, setLogs] = useState<LogEntry[]>(() => {
    try {
      const raw = localStorage.getItem(LOG_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Mutable refs for streaming hardware & simulation loops
  const simStateRef = useRef<SimulatorState>({ currentStep: 0, lastSwitchTime: 0 });
  const lastStepRef = useRef<number>(0);
  const lastClipRef = useRef<boolean>(false);
  const lastWaveRef = useRef<{ waveV: number[]; waveI: number[]; ts: number } | null>(null);
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const bleDeviceRef = useRef<BluetoothDeviceLike | null>(null);
  const bleTxCharRef = useRef<BluetoothGATTCharLike | null>(null);
  const lastToggleSentRef = useRef<number>(0);
  const lineBufRef = useRef<string>('');
  const lastEnergyTsRef = useRef<number>(Date.now());

  const t = copy[lang];

  // Sync <html> class, dir, lang, and theme-color meta
  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    html.setAttribute('lang', lang);
    html.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070B12' : '#F8FAFC');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, lang]);

  // Persist logs in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(logs.slice(0, 120)));
    } catch {
      // Ignore storage errors
    }
  }, [logs]);

  // Online / Offline listener
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const appendLog = useCallback((entry: Omit<LogEntry, 'id' | 'timestamp'>) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
      },
      ...prev.slice(0, 119),
    ]);
  }, []);

  const ingestTelemetry = useCallback(
    (next: APFCTelemetry) => {
      // Track active energy (Wh)
      const now = Date.now();
      const dtHours = Math.max(0, Math.min(5, (now - lastEnergyTsRef.current) / 1000)) / 3600;
      lastEnergyTsRef.current = now;
      if (next.pfValid && next.p > 0) {
        setSessionWh((w) => w + next.p * dtHours);
      }

      // Attach recent real waveform burst if available (< 2s old)
      const attachedWave =
        lastWaveRef.current && now - lastWaveRef.current.ts < 2000
          ? {
              waveV: lastWaveRef.current.waveV,
              waveI: lastWaveRef.current.waveI,
              waveIsReal: true,
            }
          : {};

      const merged: APFCTelemetry = { ...next, ...attachedWave };
      setTelemetry(merged);

      // Sync UI toggle switch from real hardware telemetry (skip briefly right after user toggles)
      if (
        merged.source !== 'simulator' &&
        merged.apfcEnabled !== undefined &&
        now - lastToggleSentRef.current > 1200
      ) {
        setApfcEnabled(merged.apfcEnabled);
      }

      setHistory((prev) => [
        ...prev.slice(-59),
        {
          t: now,
          vrms: merged.vrms,
          irms: merged.irms,
          pf: merged.pfValid ? Math.max(0, Math.min(1, merged.pf)) : 0,
          cap_uF: merged.cap_uF,
        },
      ]);

      // Log step changes
      if (merged.step !== lastStepRef.current) {
        const prevStep = lastStepRef.current;
        lastStepRef.current = merged.step;
        appendLog({
          kind: 'step_change',
          vrms: merged.vrms,
          irms: merged.irms,
          p: merged.p,
          q: merged.q,
          s: merged.s,
          pf: merged.pf,
          phiDeg: merged.phiDeg,
          freq: merged.freq,
          step: merged.step,
          cap_uF: merged.cap_uF,
          note:
            lang === 'ar'
              ? `تغيّر من Step ${prevStep} إلى Step ${merged.step} (${merged.cap_uF.toFixed(1)} µF)`
              : `Switched Step ${prevStep} → Step ${merged.step} (${merged.cap_uF.toFixed(1)} µF)`,
        });
      }

      // Log clipping onset
      if (merged.clipped && !lastClipRef.current) {
        appendLog({
          kind: 'clipping',
          vrms: merged.vrms,
          irms: merged.irms,
          p: merged.p,
          q: merged.q,
          s: merged.s,
          pf: merged.pf,
          phiDeg: merged.phiDeg,
          freq: merged.freq,
          step: merged.step,
          cap_uF: merged.cap_uF,
          note: lang === 'ar' ? 'تم رصد تشبّع ADC' : 'ADC clipping onset',
        });
      }
      lastClipRef.current = merged.clipped;
    },
    [appendLog, lang]
  );

  // Parse any incoming serial/BLE line
  const handleIncomingLine = useCallback(
    (line: string, lineSource: ConnectionSource): boolean => {
      const wave = parseWaveformLine(line);
      if (wave) {
        lastWaveRef.current = { ...wave, ts: Date.now() };
        return true;
      }
      const parsed = parseArduinoLine(line, lineSource);
      if (parsed) {
        if (!paused) ingestTelemetry(parsed);
        return true;
      }
      return false;
    },
    [ingestTelemetry, paused]
  );

  // Process chunked stream bytes into newline-delimited lines
  const feedStreamChunk = useCallback(
    (text: string, lineSource: ConnectionSource) => {
      lineBufRef.current += text;
      const lines = lineBufRef.current.split(/\r?\n/);
      lineBufRef.current = lines.pop() ?? '';
      for (const line of lines) {
        const clean = line.trim();
        if (clean) handleIncomingLine(clean, lineSource);
      }
    },
    [handleIncomingLine]
  );

  // Simulator ticker (every 400ms, mirrors Arduino acquisition rhythm)
  useEffect(() => {
    if (source !== 'simulator' || paused) return;
    const id = window.setInterval(() => {
      const { telemetry: next, nextState } = stepSimulator(
        simConfig,
        simStateRef.current,
        Date.now()
      );
      simStateRef.current = nextState;
      ingestTelemetry(next);
    }, 400);
    return () => window.clearInterval(id);
  }, [source, paused, simConfig, ingestTelemetry]);

  // Smooth oscilloscope wave phase progression (respects pause & reduced motion)
  useEffect(() => {
    if (paused || telemetry.waveIsReal) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPhaseScroll((p) => (p + dt * 2.2) % (Math.PI * 2));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused, telemetry.waveIsReal]);

  // Disconnect hardware cleanly
  const disconnectHardware = useCallback(async () => {
    try {
      if (serialReaderRef.current) {
        await serialReaderRef.current.cancel();
        serialReaderRef.current = null;
      }
      if (serialPortRef.current) {
        await serialPortRef.current.close();
        serialPortRef.current = null;
      }
    } catch {
      // Safe cleanup
    }
    try {
      if (bleDeviceRef.current?.gatt) {
        bleDeviceRef.current.gatt.disconnect();
        bleDeviceRef.current = null;
      }
    } catch {
      // Safe cleanup
    }
    try {
      await disconnectClassicDevice();
    } catch {
      // Safe cleanup
    }
    bleTxCharRef.current = null;
    lastWaveRef.current = null;
    setActiveMac(null);
    setHwConnected(false);
    setHwStatusText(lang === 'ar' ? 'تم فصل الاتصال بالهاردوير.' : 'Hardware disconnected.');
    setSource('simulator');
  }, [lang]);

  // Send command string to active real hardware connection (HC-06 / USB Serial / BLE)
  const sendHardwareCommand = useCallback(
    async (cmd: string) => {
      const payload = cmd.endsWith('\n') ? cmd : `${cmd}\n`;
      try {
        if (source === 'hc06') {
          await writeClassicDevice(payload);
        } else if (source === 'serial' && serialPortRef.current?.writable) {
          const writer = serialPortRef.current.writable.getWriter();
          await writer.write(new TextEncoder().encode(payload));
          writer.releaseLock();
        } else if (source === 'ble' && bleTxCharRef.current?.writeValue) {
          await bleTxCharRef.current.writeValue(new TextEncoder().encode(payload));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setHwStatusText(
          lang === 'ar' ? `تعذر إرسال الأمر للأردوينو: ${msg}` : `Failed to send command: ${msg}`
        );
      }
    },
    [source, lang]
  );

  // Toggle Automatic Power Factor Correction ON / OFF (Simulator + Real Hardware)
  const handleToggleAPFC = useCallback(
    (nextEnabled: boolean) => {
      lastToggleSentRef.current = Date.now();
      setApfcEnabled(nextEnabled);
      setSimConfig((prev) => ({ ...prev, autoCorrection: nextEnabled }));

      if (hwConnected && (source === 'hc06' || source === 'serial' || source === 'ble')) {
        void sendHardwareCommand(nextEnabled ? 'APFC:1' : 'APFC:0');
      }

      appendLog({
        kind: 'connection',
        vrms: telemetry.vrms,
        irms: telemetry.irms,
        p: telemetry.p,
        q: telemetry.q,
        s: telemetry.s,
        pf: telemetry.pf,
        phiDeg: telemetry.phiDeg,
        freq: telemetry.freq,
        step: nextEnabled ? telemetry.step : 0,
        cap_uF: nextEnabled ? telemetry.cap_uF : 0,
        note:
          lang === 'ar'
            ? nextEnabled
              ? 'تم تفعيل تصحيح معامل القدرة (APFC ON)'
              : 'تم إيقاف التصحيح — وضع القياس فقط (APFC OFF)'
            : nextEnabled
              ? 'APFC correction enabled (ON)'
              : 'APFC correction disabled — meter only (OFF)',
      });
    },
    [hwConnected, source, sendHardwareCommand, appendLog, telemetry, lang]
  );

  const stopHC06Scan = useCallback(async () => {
    if (stopScanRef.current) {
      await stopScanRef.current();
      stopScanRef.current = null;
    }
    setScanningBT(false);
  }, []);

  const openBTSettings = useCallback(async () => {
    const opened = await openAndroidBluetoothSettings();
    if (!opened) {
      setHwStatusText(
        lang === 'ar'
          ? 'افتح إعدادات البلوتوث يدوياً من موبايلك واعمل Pair مع HC-06 (الرقم السري 1234 أو 0000).'
          : 'Open Android Bluetooth Settings manually and pair HC-06 (PIN: 1234 or 0000).'
      );
    }
  }, [lang]);

  // Native Classic Bluetooth (HC-06 SPP) — works inside Capacitor APK
  const refreshHC06Devices = useCallback(async () => {
    if (!isClassicBluetoothAvailable()) {
      setHwStatusText(
        lang === 'ar'
          ? 'البلوتوث المباشر لـ HC-06 يشتغل جوه الـ APK فقط (مش جوه المتصفح). نزّل الـ APK الجديد من GitHub Actions بعد رفع التعديلات.'
          : 'Direct HC-06 Classic Bluetooth works inside the Android APK (not inside a browser). Download the updated APK from GitHub Actions.'
      );
      return;
    }
    setLoadingDevices(true);
    try {
      let status = await getBluetoothStatus();
      setBtStatus(status);

      if (!status.hasPermissions) {
        const granted = await requestBluetoothPermissions();
        if (!granted) {
          setHwStatusText(
            lang === 'ar'
              ? 'اسمح بصلاحية "الأجهزة القريبة / Nearby Devices" اللي ظهرت لك، وبعدها اضغط "الأجهزة المقترنة" تاني.'
              : 'Please allow Nearby Devices / Bluetooth permission, then tap Paired Devices again.'
          );
          return;
        }
        status = await getBluetoothStatus();
        setBtStatus(status);
      }

      if (!status.enabled) {
        const enabled = await ensureBluetoothEnabled();
        status = await getBluetoothStatus();
        setBtStatus(status);
        if (!enabled && !status.enabled) {
          setHwStatusText(
            lang === 'ar'
              ? 'البلوتوث مقفول على الموبايل — شغّله واضغط "الأجهزة المقترنة" تاني.'
              : 'Bluetooth is turned OFF — turn it on and tap Paired Devices again.'
          );
          return;
        }
      }

      const list = await listPairedClassicDevices();
      setPairedDevices(list);
      setHwStatusText(
        list.length > 0
          ? lang === 'ar'
            ? `تم العثور على ${list.length} جهاز مقترن — اضغط "اتصال" جنب HC-06.`
            : `Found ${list.length} paired device(s) — tap Connect next to HC-06.`
          : lang === 'ar'
            ? 'لا توجد أجهزة مقترنة بعد. اضغط "بحث عن أجهزة قريبة" أو "إعدادات البلوتوث" واعمل Pair مع HC-06 (PIN: 1234).'
            : 'No paired devices yet. Tap "Scan Nearby" or "BT Settings" to pair HC-06 (PIN: 1234).'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHwStatusText(msg);
    } finally {
      setLoadingDevices(false);
    }
  }, [lang]);

  const scanHC06Devices = useCallback(async () => {
    if (!isClassicBluetoothAvailable()) {
      await refreshHC06Devices();
      return;
    }
    try {
      await stopHC06Scan();
      let status = await getBluetoothStatus();
      setBtStatus(status);
      if (!status.hasPermissions) {
        await requestBluetoothPermissions();
        setHwStatusText(
          lang === 'ar'
            ? 'اسمح بصلاحية الأجهزة القريبة / Bluetooth، وبعدها اضغط بحث مرة أخرى.'
            : 'Grant Bluetooth permission, then tap Scan again.'
        );
        return;
      }
      if (!status.enabled) {
        await ensureBluetoothEnabled();
        setHwStatusText(
          lang === 'ar' ? 'شغّل البلوتوث الأول ثم اضغط بحث.' : 'Turn on Bluetooth first, then scan.'
        );
        return;
      }

      setScanningBT(true);
      setHwStatusText(
        lang === 'ar'
          ? 'جارٍ البحث عن أجهزة البلوتوث القريبة (مثل HC-06)...'
          : 'Scanning for nearby Bluetooth devices (e.g. HC-06)...'
      );

      stopScanRef.current = await startClassicBluetoothScan(
        (found) => {
          setPairedDevices((prev) => {
            const exists = prev.some((d) => d.address === found.address);
            if (exists) return prev;
            return [...prev, found];
          });
        },
        () => {
          setScanningBT(false);
          stopScanRef.current = null;
        }
      );
    } catch (err) {
      setScanningBT(false);
      const msg = err instanceof Error ? err.message : String(err);
      setHwStatusText(
        lang === 'ar' ? `تعذر البحث: ${msg}` : `Scan failed: ${msg}`
      );
    }
  }, [lang, refreshHC06Devices, stopHC06Scan]);

  // Auto-load paired devices when entering Connect tab inside the APK
  useEffect(() => {
    if (activeTab === 'connect' && isClassicBluetoothAvailable() && !hwConnected) {
      void refreshHC06Devices();
    }
    if (activeTab !== 'connect') {
      void stopHC06Scan();
    }
  }, [activeTab, hwConnected, refreshHC06Devices, stopHC06Scan]);

  const connectHC06Device = useCallback(
    async (device: PairedBTDevice) => {
      try {
        await stopHC06Scan();
        await disconnectHardware();
        setConnectingMac(device.address);
        setHwStatusText(
          lang === 'ar'
            ? `جارٍ الاتصال بـ ${device.name || device.address}...`
            : `Connecting to ${device.name || device.address}...`
        );
        await connectClassicDevice(
          device.address,
          (line) => {
            handleIncomingLine(line, 'hc06');
          },
          (ev) => {
            if (ev.state === 'connected') {
              setConnectingMac(null);
              setHistory([]);
              setSessionWh(0);
              lastWaveRef.current = null;
              setSource('hc06');
              setActiveMac(device.address);
              setHwConnected(true);
              void writeClassicDevice(apfcEnabled ? 'APFC:1\n' : 'APFC:0\n').catch(() => {});
              setHwStatusText(
                lang === 'ar'
                  ? `متصل الآن بـ ${ev.name || device.name || 'HC-06'} (${device.address}) — بانتظار القراءات من Arduino`
                  : `Connected to ${ev.name || device.name || 'HC-06'} (${device.address}) — waiting for Arduino data`
              );
            } else if (ev.state === 'disconnected' || ev.state === 'error') {
              setConnectingMac(null);
              setHwConnected(false);
              setActiveMac(null);
              setSource('simulator');
              setHwStatusText(
                lang === 'ar'
                  ? `تعذر أو انقطع الاتصال بـ HC-06: ${ev.message || 'تأكد أن HC-06 مش متوصل بجهاز تاني وإن الـ Pair صحيح.'}`
                  : `HC-06 ${ev.state}: ${ev.message || 'Make sure HC-06 is powered and not connected to another phone.'}`
              );
            }
          }
        );
      } catch (err) {
        setConnectingMac(null);
        const msg = err instanceof Error ? err.message : String(err);
        setHwStatusText(
          lang === 'ar'
            ? `فشل الاتصال بـ HC-06: ${msg}`
            : `HC-06 connection failed: ${msg}`
        );
      }
    },
    [disconnectHardware, handleIncomingLine, stopHC06Scan, apfcEnabled, lang]
  );

  // Real Web Serial (USB/OTG) connect
  const connectSerial = useCallback(async () => {
    const nav = navigator as unknown as {
      serial?: { requestPort: () => Promise<SerialPortLike> };
    };
    if (!nav.serial) {
      setHwStatusText(
        lang === 'ar'
          ? 'المتصفح لا يدعم Web Serial — افتح في Chrome أو Edge.'
          : 'Web Serial is not supported in this browser — use Chrome or Edge.'
      );
      return;
    }
    try {
      await disconnectHardware();
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 9600 });
      serialPortRef.current = port;
      setHistory([]);
      setSessionWh(0);
      lastWaveRef.current = null;
      setSource('serial');
      setHwConnected(true);
      setHwStatusText(
        lang === 'ar'
          ? 'متصل بمنفذ USB Serial بسرعة 9600 bps — بانتظار قراءات Arduino.'
          : 'Connected via USB Serial (9600 bps) — listening for Arduino frames.'
      );

      if (port.readable) {
        const reader = port.readable.getReader();
        serialReaderRef.current = reader;
        const decoder = new TextDecoder();
        (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                feedStreamChunk(decoder.decode(value, { stream: true }), 'serial');
              }
            }
          } catch {
            // Stream closed or unplugged
          } finally {
            setHwConnected(false);
          }
        })();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHwStatusText(
        lang === 'ar' ? `لم يكتمل اتصال USB: ${msg}` : `USB connection cancelled: ${msg}`
      );
    }
  }, [disconnectHardware, feedStreamChunk, lang]);

  // Real Web Bluetooth (BLE UART) connect for HM-10 / AT-09 / ESP32
  const connectBLE = useCallback(async () => {
    const nav = navigator as unknown as {
      bluetooth?: {
        requestDevice: (opts: unknown) => Promise<BluetoothDeviceLike>;
      };
    };
    if (!nav.bluetooth) {
      setHwStatusText(
        lang === 'ar'
          ? 'المتصفح لا يدعم Web Bluetooth BLE.'
          : 'Web Bluetooth BLE is not supported in this browser.'
      );
      return;
    }
    try {
      await disconnectHardware();
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / AT-09 UART
          '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART (ESP32)
        ],
      });
      bleDeviceRef.current = device;
      const server = await device.gatt?.connect();
      if (!server) throw new Error('GATT connect failed');

      let char: BluetoothGATTCharLike | null = null;
      try {
        const svc = await server.getPrimaryService('0000ffe0-0000-1000-8000-00805f9b34fb');
        char = await svc.getCharacteristic('0000ffe1-0000-1000-8000-00805f9b34fb');
      } catch {
        const svc = await server.getPrimaryService('6e400001-b5a3-f393-e0a9-e50e24dcca9e');
        char = await svc.getCharacteristic('6e400003-b5a3-f393-e0a9-e50e24dcca9e');
      }

      bleTxCharRef.current = char;
      const decoder = new TextDecoder();
      await char.startNotifications();
      char.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const target = ev.target as unknown as BluetoothGATTCharLike;
        if (target?.value) {
          feedStreamChunk(decoder.decode(target.value), 'ble');
        }
      });

      setHistory([]);
      setSessionWh(0);
      lastWaveRef.current = null;
      setSource('ble');
      setHwConnected(true);
      setHwStatusText(
        lang === 'ar'
          ? `متصل عبر BLE بالجهاز ${device.name || 'UART Module'}`
          : `Connected via BLE to ${device.name || 'UART Module'}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setHwStatusText(
        lang === 'ar' ? `لم يكتمل اتصال BLE: ${msg}` : `BLE connection failed: ${msg}`
      );
    }
  }, [disconnectHardware, feedStreamChunk, lang]);

  // Manual line paste injection
  const handleInjectManual = useCallback(
    (line: string): boolean => {
      const parsed = parseArduinoLine(line, 'manual');
      if (!parsed) return false;
      setSource('manual');
      setHwConnected(false);
      ingestTelemetry(parsed);
      setHwStatusText(
        lang === 'ar'
          ? 'تم عرض القراءة المُلصقة يدوياً.'
          : 'Displaying manually parsed frame.'
      );
      return true;
    },
    [ingestTelemetry, lang]
  );

  // Waveform arrays (real Arduino samples if available, otherwise smooth reconstructed sine)
  const waves = useMemo(() => {
    if (telemetry.waveIsReal && telemetry.waveV?.length && telemetry.waveI?.length) {
      return { waveV: telemetry.waveV, waveI: telemetry.waveI, isReal: true };
    }
    const recon = buildReconstructedWaves(
      telemetry,
      100,
      2,
      phaseScroll,
      source === 'simulator' && simConfig.injectHarmonics
    );
    return { waveV: recon.waveV, waveI: recon.waveI, isReal: false };
  }, [telemetry, phaseScroll, source, simConfig.injectHarmonics]);

  const handleSaveSnapshot = useCallback(() => {
    appendLog({
      kind: 'snapshot',
      vrms: telemetry.vrms,
      irms: telemetry.irms,
      p: telemetry.p,
      q: telemetry.q,
      s: telemetry.s,
      pf: telemetry.pf,
      phiDeg: telemetry.phiDeg,
      freq: telemetry.freq,
      step: telemetry.step,
      cap_uF: telemetry.cap_uF,
      note:
        lang === 'ar'
          ? `لقطة يدوية (${source})`
          : `Manual snapshot (${source})`,
    });
  }, [appendLog, telemetry, lang, source]);

  const sourceLabel =
    source === 'hc06'
      ? 'HC-06 Bluetooth'
      : source === 'serial'
        ? 'USB Serial'
        : source === 'ble'
          ? 'BLE UART'
          : source === 'manual'
            ? lang === 'ar'
              ? 'قراءة يدوية'
              : 'Manual Frame'
            : lang === 'ar'
              ? 'وضع المحاكاة'
              : 'Simulator';

  const navItems: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t.tabs.dashboard, icon: <Gauge className="w-4 h-4" /> },
    { id: 'waveforms', label: t.tabs.waveforms, icon: <Waves className="w-4 h-4" /> },
    { id: 'log', label: t.tabs.log, icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'arduino', label: t.tabs.arduino, icon: <Code2 className="w-4 h-4" /> },
    { id: 'connect', label: t.tabs.connect, icon: <Bluetooth className="w-4 h-4" /> },
  ];

  const hasAlert =
    telemetry.clipped || telemetry.state === 'no_voltage' || telemetry.state === 'ct_reversed';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: [Brand wordmark] — [5 single-line nav links] — [1 primary action] */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#070B12]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            onClick={() => setActiveTab('dashboard')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {t.brand}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  activeTab === item.id
                    ? 'border-cyan-500 text-slate-900 dark:text-white'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            onClick={() => setActiveTab('connect')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[38px] ${
              hwConnected
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-cyan-600 hover:bg-cyan-700 text-white'
            }`}
          >
            {hwConnected ? t.connected : t.connectBtn}
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-24 md:pb-10 space-y-5">
        {/* Compact Workspace Toolbar (unboxed metadata + controls outside <header>) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">{sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="telemetry-num">{telemetry.freq.toFixed(2)} Hz</span>
            <span aria-hidden="true">·</span>
            <span>{t.states[telemetry.state]}</span>
            {!isOnline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                  <WifiOff className="w-3.5 h-3.5" />
                  {lang === 'ar' ? 'أوفلاين' : 'Offline'}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[36px]"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {paused ? t.resume : t.pause}
            </button>

            <button
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[36px]"
              aria-label="Toggle language"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'EN' : 'AR'}
            </button>

            <button
              onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <PWAInstallButton lang={lang} />
          </div>
        </div>

        {/* Active Hardware Alert Banner (only shown when warning is real) */}
        {hasAlert && activeTab === 'dashboard' && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {telemetry.state === 'no_voltage'
                ? t.noVoltageAlert
                : telemetry.state === 'ct_reversed'
                  ? t.ctReversedAlert
                  : t.clippingAlert}
            </span>
          </div>
        )}

        {/* ==================== TAB: DASHBOARD ==================== */}
        {activeTab === 'dashboard' && (
          <div className="space-y-5">
            {/* APFC Mode Toggle Bar */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ar'
                    ? 'تصحيح معامل القدرة التلقائي (APFC)'
                    : 'Automatic Power Factor Correction (APFC)'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {apfcEnabled
                    ? lang === 'ar'
                      ? 'الوضع الحالي: قياس + تشغيل مراحل المكثفات تلقائياً للوصول إلى PF 0.97'
                      : 'Active: Measuring + auto-switching capacitor stages toward PF 0.97'
                    : lang === 'ar'
                      ? 'الوضع الحالي: قياس فقط بدون تصحيح (جميع المكثفات مفصولة — Step 0)'
                      : 'Active: Meter-only mode without correction (all capacitors OFF)'}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={apfcEnabled}
                onClick={() => handleToggleAPFC(!apfcEnabled)}
                className="inline-flex items-center gap-3 min-h-[42px] px-2 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
              >
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    apfcEnabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {apfcEnabled
                    ? lang === 'ar'
                      ? 'مفعّل (ON)'
                      : 'ON'
                    : lang === 'ar'
                      ? 'متوقف (OFF)'
                      : 'OFF'}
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

            {/* 4-Column Primary KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* Vrms */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.powerLabels.vrms} (Vrms)
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="telemetry-num text-2xl sm:text-3xl font-bold text-amber-600 dark:text-amber-400">
                    {telemetry.vrms.toFixed(1)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">V</span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 telemetry-num">
                  Peak {(telemetry.vrms * Math.SQRT2).toFixed(0)} V · {telemetry.freq.toFixed(2)} Hz
                </div>
              </div>

              {/* Irms */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.powerLabels.irms} (Irms)
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="telemetry-num text-2xl sm:text-3xl font-bold text-cyan-600 dark:text-cyan-400">
                    {telemetry.irms.toFixed(3)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">A</span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 telemetry-num">
                  {telemetry.pfValid
                    ? `Peak ${(telemetry.irms * Math.SQRT2).toFixed(3)} A`
                    : lang === 'ar'
                      ? 'الحمل أقل من 15 mA'
                      : 'Below 15 mA cutoff'}
                </div>
              </div>

              {/* Power Factor */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.powerLabels.pf} (PF)
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`telemetry-num text-2xl sm:text-3xl font-bold ${
                      telemetry.state === 'unity'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : telemetry.state === 'lagging'
                          ? telemetry.pf >= 0.9
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                          : telemetry.state === 'leading'
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {telemetry.pfValid ? telemetry.pf.toFixed(3) : '---'}
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.states[telemetry.state]}
                  {telemetry.pfValid ? ` · φ=${telemetry.phiDeg.toFixed(1)}°` : ''}
                </div>
              </div>

              {/* Active Capacitor Step */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.activeCap}
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="telemetry-num text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                    {telemetry.cap_uF.toFixed(1)}
                  </span>
                  <span className="text-xs font-mono text-slate-500">µF</span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {telemetry.step === 0
                    ? lang === 'ar'
                      ? 'بدون مكثفات (Step 0)'
                      : 'No caps active (Step 0)'
                    : lang === 'ar'
                      ? `Step ${telemetry.step} · ${telemetry.activeRelayCount} ريليه`
                      : `Step ${telemetry.step} · ${telemetry.activeRelayCount} relays ON`}
                </div>
              </div>
            </div>

            {/* Waveform Toggle Header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Activity className="w-4 h-4 text-cyan-500" />
                <span>
                  {lang === 'ar' ? 'إشارات الجهد والتيار (Oscilloscope)' : 'Live Oscilloscope'}
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/80 dark:bg-slate-800/80">
                <button
                  onClick={() => setWaveView('split')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    waveView === 'split'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.splitChannels}
                </button>
                <button
                  onClick={() => setWaveView('combined')}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    waveView === 'combined'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.combinedOverlay}
                </button>
              </div>
            </div>

            {/* Dual Oscilloscope Area (Split Voltage & Current OR Combined Overlay) */}
            {waveView === 'split' ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <WaveformChart
                  title={t.voltageSignal}
                  unit="V"
                  waveV={waves.waveV}
                  mode="voltage"
                  telemetry={telemetry}
                  lang={lang}
                  isRealSamples={waves.isReal}
                />
                <WaveformChart
                  title={t.currentSignal}
                  unit="A"
                  waveI={waves.waveI}
                  mode="current"
                  telemetry={telemetry}
                  lang={lang}
                  isRealSamples={waves.isReal}
                />
              </div>
            ) : (
              <WaveformChart
                title={t.combinedOverlay}
                unit="V / A"
                waveV={waves.waveV}
                waveI={waves.waveI}
                mode="combined"
                telemetry={telemetry}
                lang={lang}
                height={240}
                isRealSamples={waves.isReal}
              />
            )}

            {/* Power Details (P, S, Q) + PF Gauge + Power Triangle */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
              {/* Power Breakdown Panel */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {lang === 'ar' ? 'تفاصيل القدرة الكهربائية' : 'Power Measurements'}
                  </h3>
                  <span className="text-xs telemetry-num text-slate-500">
                    {telemetry.freq.toFixed(2)} Hz
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/70 flex-1 flex flex-col justify-center">
                  <div className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {t.powerLabels.p} (P)
                      </div>
                      <div className="text-[11px] text-slate-500">Active Power</div>
                    </div>
                    <div className="telemetry-num text-xl font-bold text-emerald-600 dark:text-emerald-400">
                      {telemetry.p.toFixed(1)} <span className="text-xs font-normal text-slate-500">W</span>
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {t.powerLabels.s} (S)
                      </div>
                      <div className="text-[11px] text-slate-500">Apparent Power</div>
                    </div>
                    <div className="telemetry-num text-xl font-bold text-amber-600 dark:text-amber-400">
                      {telemetry.s.toFixed(1)} <span className="text-xs font-normal text-slate-500">VA</span>
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {t.powerLabels.q} (Q)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {telemetry.lagging
                          ? lang === 'ar'
                            ? 'حثي (Inductive +)'
                            : 'Inductive (+)'
                          : lang === 'ar'
                            ? 'سعوي (Capacitive -)'
                            : 'Capacitive (-)'}
                      </div>
                    </div>
                    <div
                      className={`telemetry-num text-xl font-bold ${
                        telemetry.lagging
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-cyan-600 dark:text-cyan-400'
                      }`}
                    >
                      {telemetry.q.toFixed(1)} <span className="text-xs font-normal text-slate-500">VAR</span>
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {lang === 'ar' ? 'طاقة الجلسة التراكمية' : 'Session Energy'}
                      </div>
                      <div className="text-[11px] text-slate-500">∫ P dt</div>
                    </div>
                    <div className="telemetry-num text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {sessionWh.toFixed(4)} Wh
                    </div>
                  </div>
                </div>
              </div>

              {/* PF Gauge */}
              <PFGauge
                telemetry={telemetry}
                lang={lang}
                stateLabel={t.states[telemetry.state]}
              />

              {/* Power Triangle */}
              <PowerTriangle telemetry={telemetry} lang={lang} />
            </div>

            {/* Capacitor Bank & Relays */}
            <CapacitorBankPanel
              telemetry={telemetry}
              lang={lang}
              apfcEnabled={apfcEnabled}
              onToggleAPFC={handleToggleAPFC}
            />

            {/* Raw ADC Diagnostics */}
            <ADCDiagnostics telemetry={telemetry} lang={lang} />
          </div>
        )}

        {/* ==================== TAB: WAVEFORMS ==================== */}
        {activeTab === 'waveforms' && (
          <div className="space-y-5">
            <WaveformChart
              title={t.combinedOverlay}
              unit="V / A"
              waveV={waves.waveV}
              waveI={waves.waveI}
              mode="combined"
              telemetry={telemetry}
              lang={lang}
              height={260}
              isRealSamples={waves.isReal}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <WaveformChart
                title={t.voltageSignal}
                unit="V"
                waveV={waves.waveV}
                mode="voltage"
                telemetry={telemetry}
                lang={lang}
                height={200}
                isRealSamples={waves.isReal}
              />
              <WaveformChart
                title={t.currentSignal}
                unit="A"
                waveI={waves.waveI}
                mode="current"
                telemetry={telemetry}
                lang={lang}
                height={200}
                isRealSamples={waves.isReal}
              />
            </div>
            <TrendSparkline history={history} lang={lang} />
            <ADCDiagnostics telemetry={telemetry} lang={lang} />
          </div>
        )}

        {/* ==================== TAB: LOG ==================== */}
        {activeTab === 'log' && (
          <EventLogView
            logs={logs}
            lang={lang}
            onSaveSnapshot={handleSaveSnapshot}
            onClearLog={() => setLogs([])}
          />
        )}

        {/* ==================== TAB: ARDUINO CODE ==================== */}
        {activeTab === 'arduino' && <ArduinoCodeView lang={lang} />}

        {/* ==================== TAB: CONNECT ==================== */}
        {activeTab === 'connect' && (
          <ConnectPanel
            lang={lang}
            source={source}
            hwConnected={hwConnected}
            hwStatusText={hwStatusText}
            btStatus={btStatus}
            pairedDevices={pairedDevices}
            loadingDevices={loadingDevices}
            scanningBT={scanningBT}
            activeMac={activeMac}
            connectingMac={connectingMac}
            simConfig={simConfig}
            onUpdateSim={(patch) => {
              if (patch.autoCorrection !== undefined) {
                handleToggleAPFC(patch.autoCorrection);
              }
              setSimConfig((prev) => ({ ...prev, ...patch }));
            }}
            onSelectSource={(src) => {
              if (src === 'simulator' && hwConnected) {
                void disconnectHardware();
              } else {
                setSource(src);
              }
            }}
            onRefreshHC06={refreshHC06Devices}
            onScanHC06={scanHC06Devices}
            onStopScanHC06={stopHC06Scan}
            onOpenBTSettings={openBTSettings}
            onConnectHC06={connectHC06Device}
            onConnectSerial={connectSerial}
            onConnectBLE={connectBLE}
            onDisconnectHW={disconnectHardware}
            onInjectManualLine={handleInjectManual}
          />
        )}
      </main>

      {/* Mobile Thumb-Zone Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#070B12]/95 backdrop-blur-md pb-safe">
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
                  active
                    ? 'text-cyan-600 dark:text-cyan-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium truncate max-w-[68px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
