import { Buffer } from 'buffer';
import { PermissionsAndroid, Platform } from 'react-native';
import { chunkBytes } from '@sparebook/receipt';

export interface PairedPrinter {
  address: string;
  name: string;
}

export class PrinterUnavailable extends Error {}
export class PermissionDenied extends Error {}

interface BluetoothDevice {
  address: string;
  name?: string;
  write(data: Buffer): Promise<boolean>;
  disconnect(): Promise<boolean>;
}
interface BluetoothClassic {
  getBondedDevices(): Promise<{ address: string; name?: string }[]>;
  connectToDevice(address: string, options?: Record<string, unknown>): Promise<BluetoothDevice>;
}

/**
 * Loaded on first use. The module is native code, so it exists only in a development or release build,
 * not in Expo Go. Loading it lazily lets everything else in the app run without it.
 */
function bluetooth(): BluetoothClassic {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-bluetooth-classic') as { default: BluetoothClassic };
    return mod.default;
  } catch {
    throw new PrinterUnavailable('Bluetooth printing is not part of this build');
  }
}

async function ensurePermission(): Promise<void> {
  if (Platform.OS !== 'android') throw new PrinterUnavailable('Bluetooth printing is Android only for now');
  const needed =
    Platform.Version >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(needed);
  if (needed.some((p) => result[p] !== PermissionsAndroid.RESULTS.GRANTED)) throw new PermissionDenied('Bluetooth permission refused');
}

/** Printers already paired in the phone's Bluetooth settings. */
export async function listPairedPrinters(): Promise<PairedPrinter[]> {
  const client = bluetooth();
  await ensurePermission();
  const devices = await client.getBondedDevices();
  return devices.map((d) => ({ address: d.address, name: d.name ?? d.address }));
}

/** Connects, sends the bytes in small pieces, and always disconnects, so the printer is free for the next phone. */
export async function sendToPrinter(address: string, bytes: Uint8Array): Promise<void> {
  const client = bluetooth();
  await ensurePermission();
  const device = await client.connectToDevice(address, { delimiter: '', charset: 'binary' });
  try {
    for (const piece of chunkBytes(bytes, 512)) {
      await device.write(Buffer.from(piece));
    }
  } finally {
    await device.disconnect().catch(() => undefined);
  }
}
