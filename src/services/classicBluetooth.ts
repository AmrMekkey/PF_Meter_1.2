export interface PairedBTDevice {
  name: string;
  address: string;
  id?: string;
  class?: number;
}

interface BluetoothSerialPlugin {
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
  isConnected: (success: () => void, failure: () => void) => void;
}

function getPlugin(): BluetoothSerialPlugin | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { bluetoothSerial?: BluetoothSerialPlugin };
  return w.bluetoothSerial ?? null;
}

export function isClassicBluetoothAvailable(): boolean {
  return getPlugin() !== null;
}

export async function ensureBluetoothEnabled(): Promise<boolean> {
  const plugin = getPlugin();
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

export async function listPairedClassicDevices(): Promise<PairedBTDevice[]> {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Classic Bluetooth plugin is only available inside the Android APK.');
  return new Promise((resolve, reject) => {
    plugin.list(
      (devices) => resolve(Array.isArray(devices) ? devices : []),
      (err) => reject(new Error(typeof err === 'string' ? err : 'Failed to list paired devices'))
    );
  });
}

export async function connectClassicDevice(
  address: string,
  onLine: (line: string) => void,
  onDisconnect: (reason?: string) => void
): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Classic Bluetooth plugin is only available inside the Android APK.');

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
          (err) => onDisconnect(typeof err === 'string' ? err : 'Subscription closed')
        );
        resolve();
      },
      (err) => {
        reject(new Error(typeof err === 'string' ? err : 'Connection failed — check HC-06 pairing'));
      }
    );
  });
}

export async function disconnectClassicDevice(): Promise<void> {
  const plugin = getPlugin();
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
  const plugin = getPlugin();
  if (!plugin) return;
  return new Promise((resolve, reject) => {
    plugin.write(
      data,
      () => resolve(),
      (err) => reject(new Error(typeof err === 'string' ? err : 'Failed to write to HC-06'))
    );
  });
}
