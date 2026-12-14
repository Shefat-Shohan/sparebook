import { toAsciiDigits } from './digits';

/**
 * Bangladeshi mobile numbers: accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX and Bangla digits,
 * checks the operator prefix (013 to 019) and returns +8801XXXXXXXXX, or null. Mirrors the PHP
 * PhoneNumber class; the shared cases live in packages/fixtures/phone.json.
 */
export function normalizePhone(input: string): string | null {
  let digits = toAsciiDigits(input.trim()).replace(/[\s\-()]/g, '').replace(/^\++/, '');
  if (digits.startsWith('880')) digits = `0${digits.slice(3)}`;
  return /^01[3-9]\d{8}$/.test(digits) ? `+88${digits}` : null;
}
