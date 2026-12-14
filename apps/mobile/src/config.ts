/**
 * The API address is not secret, so it comes from EXPO_PUBLIC_API_URL at build time.
 * In development it falls back to the Android emulator's address for the computer running `php artisan serve`.
 */
export const API_URL: string = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? 'http://10.0.2.2:8000' : '');

/** Shown on the server's device list so an owner can recognise this phone. */
export const DEVICE_NAME = 'Android phone';
