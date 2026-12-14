const BN = '০১২৩৪৫৬৭৮৯';

/** Replace ASCII digits with Bangla digits. Part numbers and phone numbers must never go through this. */
export function toBanglaDigits(text: string): string {
  return text.replace(/\d/g, (d) => BN[Number(d)]!);
}

/** Replace Bangla digits with ASCII digits (used before parsing or searching). */
export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
}
