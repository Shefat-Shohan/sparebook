import { toBanglaDigits } from './digits';

/** Bangladesh is UTC+6 with no daylight saving. */
export const BD_OFFSET_MS = 6 * 3600 * 1000;

/** Today's date in Bangladesh as YYYY-MM-DD, whatever the phone's own time zone says. */
export function bdToday(nowMs = Date.now()): string {
  return new Date(nowMs + BD_OFFSET_MS).toISOString().slice(0, 10);
}

/** Moves a YYYY-MM-DD date by whole days. Pure calendar arithmetic, so month ends and leap years just work. */
export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 2026-12-13 becomes "১৩/১২/২০২৬" (or "13/12/2026" without bnDigits). */
export function formatDate(isoDate: string, bnDigits = true): string {
  const [y, m, d] = isoDate.split('-');
  const text = `${d}/${m}/${y}`;
  return bnDigits ? toBanglaDigits(text) : text;
}
