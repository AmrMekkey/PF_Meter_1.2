import { Lang } from '../types/apfc';

export const copy: Record<
  Lang,
  {
    brand: string;
    tabs: {
      dashboard: string;
      waveforms: string;
      log: string;
      arduino: string;
      connect: string;
    };
    connectBtn: string;
    connected: string;
    simBadge: string;
    installApp: string;
    installIOS: string;
    voltageSignal: string;
    currentSignal: string;
    combinedOverlay: string;
    splitChannels: string;
    realWaveLabel: string;
    reconWaveLabel: string;
    pause: string;
    resume: string;
    powerTriangle: string;
    capacitorBank: string;
    noCapUsed: string;
    activeStep: string;
    activeRelays: string;
    activeCap: string;
    targetPF: string;
    uncompPF: string;
    qCapSupplied: string;
    qNeeded: string;
    adcDiagnostics: string;
    clippingAlert: string;
    ctReversedAlert: string;
    noVoltageAlert: string;
    loadOffLabel: string;
    saveSnapshot: string;
    exportCsv: string;
    clearLog: string;
    emptyLog: string;
    copyCode: string;
    copied: string;
    downloadIno: string;
    states: {
      unity: string;
      lagging: string;
      leading: string;
      ct_reversed: string;
      load_off: string;
      no_voltage: string;
    };
    powerLabels: {
      vrms: string;
      irms: string;
      pf: string;
      p: string;
      s: string;
      q: string;
      phi: string;
      freq: string;
    };
  }
> = {
  ar: {
    brand: 'APFC Monitor',
    tabs: {
      dashboard: 'اللوحة',
      waveforms: 'الإشارات',
      log: 'السجل',
      arduino: 'كود Arduino',
      connect: 'الاتصال',
    },
    connectBtn: 'ربط الجهاز',
    connected: 'متصل',
    simBadge: 'وضع المحاكاة',
    installApp: 'تثبيت التطبيق',
    installIOS: 'تثبيت على iOS',
    voltageSignal: 'إشارة الجهد (Voltage)',
    currentSignal: 'إشارة التيار (Current)',
    combinedOverlay: 'عرض متراكب (V + I)',
    splitChannels: 'قناتين منفصلتين',
    realWaveLabel: 'عينات حقيقية من الـ Arduino',
    reconWaveLabel: 'موجة أعيد بناؤها من Vrms / Irms / φ',
    pause: 'إيقاف مؤقت',
    resume: 'تشغيل',
    powerTriangle: 'مثلث القدرة (Power Triangle)',
    capacitorBank: 'بنك المكثفات والريليهات (Active LOW)',
    noCapUsed: 'لا يوجد مكثف متصل الآن (Step 0 — الكل مطفأ)',
    activeStep: 'المرحلة الحالية',
    activeRelays: 'عدد الريليهات النشطة',
    activeCap: 'السعة الكلية الفعالة',
    targetPF: 'الهدف (Target PF)',
    uncompPF: 'PF قبل التصحيح (تقديري)',
    qCapSupplied: 'تعويض المكثفات (Qc)',
    qNeeded: 'VAR مطلوب للوصول للهدف',
    adcDiagnostics: 'تشخيص قراءات الـ ADC الخام',
    clippingAlert: 'تحذير: تشبّع إشارة الـ ADC (Clipping) — راجع معايرة الحساس',
    ctReversedAlert: 'تحذير: معامل القدرة سالب — اعكس اتجاه حساس التيار (CT)',
    noVoltageAlert: 'لا توجد إشارة جهد صالحة على الطرف A0',
    loadOffLabel: 'الحمل مفصول (أقل من 15 mA)',
    saveSnapshot: 'حفظ لقطة',
    exportCsv: 'تصدير CSV',
    clearLog: 'مسح السجل',
    emptyLog: 'لا توجد أحداث مسجلة بعد. عند تغيّر مرحلة المكثفات أو حفظ لقطة ستظهر هنا.',
    copyCode: 'نسخ الكود',
    copied: 'تم النسخ',
    downloadIno: 'تحميل ملف .ino',
    states: {
      unity: 'مثالي (Unity)',
      lagging: 'متأخر / حثي (Lagging)',
      leading: 'متقدم / سعوي (Leading)',
      ct_reversed: 'معكوس (Flip CT)',
      load_off: 'بدون حمل (Load OFF)',
      no_voltage: 'لا يوجد جهد',
    },
    powerLabels: {
      vrms: 'الجهد الفعال',
      irms: 'التيار الفعال',
      pf: 'معامل القدرة',
      p: 'القدرة الفعالة',
      s: 'القدرة الظاهرية',
      q: 'القدرة التفاعلية',
      phi: 'زاوية الطور',
      freq: 'التردد',
    },
  },
  en: {
    brand: 'APFC Monitor',
    tabs: {
      dashboard: 'Dashboard',
      waveforms: 'Waveforms',
      log: 'Event Log',
      arduino: 'Arduino Code',
      connect: 'Connect',
    },
    connectBtn: 'Connect',
    connected: 'Connected',
    simBadge: 'Simulator',
    installApp: 'Install App',
    installIOS: 'Install on iOS',
    voltageSignal: 'Voltage Signal (A0)',
    currentSignal: 'Current Signal (A1)',
    combinedOverlay: 'Overlay (V + I)',
    splitChannels: 'Split Channels',
    realWaveLabel: 'Live Arduino Samples',
    reconWaveLabel: 'Reconstructed from Vrms / Irms / φ',
    pause: 'Pause',
    resume: 'Resume',
    powerTriangle: 'Power Triangle',
    capacitorBank: 'Capacitor Bank & Relays (Active LOW)',
    noCapUsed: 'No capacitors engaged (Step 0 — All OFF)',
    activeStep: 'Active Step',
    activeRelays: 'Active Relays',
    activeCap: 'Total Capacitance',
    targetPF: 'Target PF',
    uncompPF: 'Uncompensated PF (Est.)',
    qCapSupplied: 'Capacitor Compensation (Qc)',
    qNeeded: 'VAR Needed to Target',
    adcDiagnostics: 'Raw ADC Bounds Diagnostics',
    clippingAlert: 'Warning: ADC signal clipping detected — check sensor scaling',
    ctReversedAlert: 'Warning: Negative PF — flip CT sensor orientation',
    noVoltageAlert: 'No valid voltage signal detected on pin A0',
    loadOffLabel: 'Load OFF (below 15 mA cutoff)',
    saveSnapshot: 'Save Snapshot',
    exportCsv: 'Export CSV',
    clearLog: 'Clear Log',
    emptyLog: 'No logged events yet. Step switches, alerts, and saved snapshots will appear here.',
    copyCode: 'Copy Code',
    copied: 'Copied',
    downloadIno: 'Download .ino',
    states: {
      unity: 'Unity',
      lagging: 'Lagging (Inductive)',
      leading: 'Leading (Capacitive)',
      ct_reversed: 'Reversed (Flip CT)',
      load_off: 'Load OFF',
      no_voltage: 'No Voltage',
    },
    powerLabels: {
      vrms: 'RMS Voltage',
      irms: 'RMS Current',
      pf: 'Power Factor',
      p: 'Active Power',
      s: 'Apparent Power',
      q: 'Reactive Power',
      phi: 'Phase Angle',
      freq: 'Frequency',
    },
  },
};
