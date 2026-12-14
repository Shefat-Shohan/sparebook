/** Money is whole poisha (1 taka = 100 poisha), stored as integers. Never floats. */
export type Poisha = number;

export const takaToPoisha = (taka: number): Poisha => Math.round(taka * 100);

/** Sum of integer poisha amounts. Throws on non-integers so float bugs surface early. */
export function sum(values: Poisha[]): Poisha {
  return values.reduce((a, v) => {
    if (!Number.isSafeInteger(v)) throw new Error(`Not integer poisha: ${v}`);
    return a + v;
  }, 0);
}

/** Line amount: qty has up to 3 decimals (given in thousandths), rate in poisha. Rounds half up. */
export function lineAmount(qtyMilli: number, ratePoisha: Poisha): Poisha {
  return Math.floor((qtyMilli * ratePoisha + 500) / 1000);
}

/** Indian/Bangladeshi digit grouping: 1,00,000. Amount in poisha; whole taka unless showPoisha. */
export function formatTaka(poisha: Poisha, opts: { bnDigits?: boolean; showPoisha?: boolean } = {}): string {
  const neg = poisha < 0;
  const abs = Math.abs(poisha);
  const taka = Math.floor(abs / 100);
  const paisa = abs % 100;
  const s = String(taka);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  let out = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  if (opts.showPoisha) out += '.' + String(paisa).padStart(2, '0');
  if (opts.bnDigits) out = out.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!);
  return `${neg ? '−' : ''}৳${out}`;
}
