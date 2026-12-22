export interface PairedBTDevice {
  name: string;
  address: string;
  paired?: boolean;
}

export interface BTStatusInfo {
  available: boolean;
  enabled: boolean;
  hasPermissions: boolean;
  connected: boolean;
  mode: 'native' | 'cordova' | 'none';
}

export interface BTStateEvent {
  state: 'connecting' | 'connected' | 'disconnected' | 'error';
  address?: string;
  name?: string;
  message?: string;
}

interface ListenerHandle {
  remove: () => void | Promise<void>;
}

interface NativeAPFCBluetoothPlugin {
  getStatus: () => Promise<{
    supported: boolean;
    enabled: boolean;
    hasPermissions: boolean;
    connected: boolean;
    address?: string;
    name?: string;
  }>;
  requestPermissions: () => Promise<{ granted: boolean }>;
  enableBluetooth: () => Promise<{ requested: boolean; enabled: boolean }>;
  openBluetoothSettings: () => Promise<void>;
  getPairedDevices: () => Promise<{ devices: PairedBTDevice[] }>;
  startScan: () => Promise<{ started: boolean }>;
  stopScan: () => Promise<void>;
  connect: (opts: { address: string }) => Promise<{ started: boolean }>;
  disconnect: () => Promise<void>;
  write: (opts: { data: string }) => Promise<void>;
  addListener: (
    eventName: 'btLine' | 'btState' | 'btDeviceFound' | 'btScanFinished' | 'btPermissionResult',
    listener: (data: Record<string, unknown>) => void
  ) => Promise<ListenerHandle>;
}

interface CordovaBluetoothSerialPlugin {
  isEnabled: (success: () => void, failure: () => void) => void;
  enable: (success: () => void, failure: () => void) => void;
  list: (
    success: (devices: PairedBTDevice[]) => void,
    failure: (err: unknown) => void
  ) => void;
  connect: (
    macAddress: string,
    success: () => void,
    failure: (err: unknown) => void
  ) => void;
  disconnect: (success?: () => void, failure?: (err: unknown) => void) => void;
  subscribe: (
    delimiter: string,
    success: (data: string) => void,
    failure?: (err: unknown) => void
  ) => void;
  unsubscribe: (success?: () => void, failure?: (err: unknown) => void) => void;
  write: (
    data: string,
    success?: () => void,
    failure?: (err: unknown) => void
  ) => void;
}

function getNativePlugin(): NativeAPFCBluetoothPlugin | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    Capacitor?: { Plugins?: { APFCBluetooth?: NativeAPFCBluetoothPlugin } };
  };
  return w.Capacitor?.Plugins?.APFCBluetooth ?? null;
}

function getCordovaPlugin(): CordovaBluetoothSerialPlugin | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { bluetoothSerial?: CordovaBluetoothSerialPlugin };
  return w.bluetoothSerial ?? null;
}

export function getClassicBluetoothMode(): 'native' | 'cordova' | 'none' {
  if (getNativePlugin()) return 'native';
  if (getCordovaPlugin()) return 'cordova';
  return 'none';
}

export function isClassicBluetoothAvailable(): boolean {
  return getClassicBluetoothMode() !== 'none';
}

export async function getBluetoothStatus(): Promise<BTStatusInfo> {
  const native = getNativePlugin();
  if (native) {
    try {
      const s = await native.getStatus();
      return {
        available: Boolean(s.supported),
        enabled: Boolean(s.enabled),
        hasPermissions: Boolean(s.hasPermissions),
        connected: Boolean(s.connected),
        mode: 'native',
      };
    } catch {
      return {
        available: true,
        enabled: false,
        hasPermissions: false,
        connected: false,
        mode: 'native',
      };
    }
  }

  const cordova = getCordovaPlugin();
  if (cordova) {
    const enabled = await ensureBluetoothEnabled();
    return {
      available: true,
      enabled,
      hasPermissions: true,
      connected: false,
      mode: 'cordova',
    };
  }

  return {
    available: false,
    enabled: false,
    hasPermissions: false,
    connected: false,
    mode: 'none',
  };
}

export async function requestBluetoothPermissions(): Promise<boolean> {
  const native = getNativePlugin();
  if (native) {
    try {
      const res = await native.requestPermissions();
      return Boolean(res.granted);
    } catch {
      return false;
    }
  }
  return getCordovaPlugin() !== null;
}

export async function ensureBluetoothEnabled(): Promise<boolean> {
  const native = getNativePlugin();
  if (native) {
    try {
      const status = await native.getStatus();
      if (status.enabled) return true;
      const res = await native.enableBluetooth();
      return Boolean(res.enabled);
    } catch {
      return false;
    }
  }

  const plugin = getCordovaPlugin();
  if (!plugin) return false;
  return new Promise((resolve) => {
    plugin.isEnabled(
      () => resolve(true),
      () => {
        plugin.enable(
          () => resolve(true),
          () => resolve(false)
        );
      }
    );
  });
}

export async function openAndroidBluetoothSettings(): Promise<boolean> {
  const native = getNativePlugin();
  if (native) {
    try {
      await native.openBluetoothSettings();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function listPairedClassicDevices(): Promise<PairedBTDevice[]> {
  const native = getNativePlugin();
  if (native) {
    const res = await native.getPairedDevices();
    const list = Array.isArray(res?.devices) ? res.devices : [];
    return list.map((d) => ({
      name: d.name || 'Bluetooth Device',
      address: d.address,
      paired: true,
    }));
  }

  const plugin = getCordovaPlugin();
  if (!plugin) {
    throw new Error('Classic Bluetooth is only available inside the Android APK.');
  }
  return new Promise((resolve, reject) => {
    plugin.list(
      (devices) =>
        resolve(
          (Array.isArray(devices) ? devices : []).map((d) => ({
            ...d,
            paired: true,
          }))
        ),
      (err) => reject(new Error(typeof err === 'string' ? err : 'Failed to list paired devices'))
    );
  });
}

export async function startClassicBluetoothScan(
  onDeviceFound: (device: PairedBTDevice) => void,
  onScanFinished: () => void
): Promise<() => Promise<void>> {
  const native = getNativePlugin();
  if (!native) {
    onScanFinished();
    return async () => {};
  }

  const handles: ListenerHandle[] = [];
  handles.push(
    await native.addListener('btDeviceFound', (data) => {
      const address = typeof data.address === 'string' ? data.address : '';
      if (!address) return;
      onDeviceFound({
        name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Unknown Device',
        address,
        paired: Boolean(data.paired),
      });
    })
  );
  handles.push(
    await native.addListener('btScanFinished', () => {
      onScanFinished();
    })
  );

  await native.startScan();

  return async () => {
    try {
      await native.stopScan();
    } catch {
      // Ignore stop errors
    }
    for (const h of handles) {
      try {
        await h.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}

let activeNativeHandles: ListenerHandle[] = [];

async function clearNativeListeners() {
  for (const h of activeNativeHandles) {
    try {
      await h.remove();
    } catch {
      // Ignore cleanup errors
    }
  }
  activeNativeHandles = [];
}

export async function connectClassicDevice(
  address: string,
  onLine: (line: string) => void,
  onState: (ev: BTStateEvent) => void
): Promise<void> {
  const native = getNativePlugin();
  if (native) {
    await clearNativeListeners();

    return new Promise((resolve, reject) => {
      let settled = false;

      const setupAndConnect = async () => {
        try {
          const lineHandle = await native.addListener('btLine', (data) => {
            const clean = String(data?.line ?? '').trim();
            if (clean) onLine(clean);
          });

          const stateHandle = await native.addListener('btState', (data) => {
            const state = String(data?.state ?? 'error') as BTStateEvent['state'];
            const ev: BTStateEvent = {
              state,
              address: typeof data?.address === 'string' ? data.address : address,
              name: typeof data?.name === 'string' ? data.name : undefined,
              message: typeof data?.message === 'string' ? data.message : undefined,
            };
            onState(ev);

            if (!settled && state === 'connected') {
              settled = true;
              resolve();
            } else if (!settled && (state === 'error' || state === 'disconnected')) {
              settled = true;
              reject(new Error(ev.message || 'Connection failed — check HC-06 pairing'));
            }
          });

          activeNativeHandles = [lineHandle, stateHandle];
          await native.connect({ address });
        } catch (err) {
          if (!settled) {
            settled = true;
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        }
      };

      void setupAndConnect();
    });
  }

  const plugin = getCordovaPlugin();
  if (!plugin) {
    throw new Error('Classic Bluetooth is only available inside the Android APK.');
  }

  return new Promise((resolve, reject) => {
    plugin.connect(
      address,
      () => {
        plugin.subscribe(
          '\n',
          (data) => {
            const clean = String(data ?? '').trim();
            if (clean) onLine(clean);
          },
          (err) =>
            onState({
              state: 'disconnected',
              address,
              message: typeof err === 'string' ? err : 'Subscription closed',
            })
        );
        onState({ state: 'connected', address });
        resolve();
      },
      (err) => {
        const msg = typeof err === 'string' ? err : 'Connection failed — check HC-06 pairing';
        onState({ state: 'error', address, message: msg });
        reject(new Error(msg));
      }
    );
  });
}

export async function disconnectClassicDevice(): Promise<void> {
  const native = getNativePlugin();
  if (native) {
    try {
      await native.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    await clearNativeListeners();
    return;
  }

  const plugin = getCordovaPlugin();
  if (!plugin) return;
  return new Promise((resolve) => {
    plugin.unsubscribe(
      () => {
        plugin.disconnect(
          () => resolve(),
          () => resolve()
        );
      },
      () => {
        plugin.disconnect(
          () => resolve(),
          () => resolve()
        );
      }
    );
  });
}

export async function writeClassicDevice(data: string): Promise<void> {
  const native = getNativePlugin();
  if (native) {
    await native.write({ data });
    return;
  }

  const plugin = getCordovaPlugin();
  if (!plugin) return;
  return new Promise((resolve, reject) => {
    plugin.write(
      data,
      () => resolve(),
      (err) => reject(new Error(typeof err === 'string' ? err : 'Failed to write to HC-06'))
    );
  });
}
