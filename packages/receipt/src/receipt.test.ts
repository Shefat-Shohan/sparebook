import { encode } from 'fast-png';
import { describe, expect, it } from 'vitest';
import { buildMemoReceipt, buildPaymentReceipt, buildReceipt, type MemoForReceipt } from './data';
import { chunkBytes, encodeEscPos, packRaster } from './escpos';
import { decodePngToGray, scaleToWidth, type GrayImage } from './image';

const image = (width: number, height: number, fill: (x: number, y: number) => number): GrayImage => {
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[y * width + x] = fill(x, y);
  return { width, height, pixels };
};

describe('packRaster', () => {
  it('puts the leftmost dot in the top bit and pads rows to whole bytes', () => {
    // 10 dots wide: black at x = 0, 7, 8 and 9 on the first row; white on the second
    const img = image(10, 2, (x, y) => (y === 0 && [0, 7, 8, 9].includes(x) ? 0 : 255));
    const { bytesPerRow, data } = packRaster(img);
    expect(bytesPerRow).toBe(2);
    expect([...data]).toEqual([0b10000001, 0b11000000, 0, 0]);
  });

  it('prints only pixels darker than the threshold', () => {
    const img = image(8, 1, (x) => x * 32); // 0, 32, ... 224
    expect([...packRaster(img, 100).data]).toEqual([0b11110000]);
  });
});

describe('encodeEscPos', () => {
  it('starts with reset, sends the image in bands, and ends with a feed', () => {
    const img = image(16, 130, () => 0); // all black: 2 bytes per row, 130 rows
    const bytes = encodeEscPos(img, { bandRows: 64, feedLines: 3 });

    expect([...bytes.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    // first band header: GS v 0, normal density, width 2 bytes, 64 rows
    expect([...bytes.subarray(2, 10)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 64, 0]);
    // 3 bands (64 + 64 + 2 rows), each with an 8 byte header, then reset (2) and feed (3)
    expect(bytes.length).toBe(2 + 3 * 8 + 2 * 130 + 3);
    expect([...bytes.subarray(-3)]).toEqual([0x1b, 0x64, 3]);
    // the last band says it has 2 rows
    const lastHeader = 2 + 2 * (8 + 2 * 64);
    expect([...bytes.subarray(lastHeader, lastHeader + 8)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 2, 0]);
  });

  it('writes widths above 255 bytes as two bytes (80 mm paper is 72 bytes, a wide image is not)', () => {
    const img = image(2048, 1, () => 255); // 256 bytes per row
    const bytes = encodeEscPos(img);
    expect([...bytes.subarray(2, 10)]).toEqual([0x1d, 0x76, 0x30, 0, 0, 1, 1, 0]);
  });

  it('splits output for printers with small buffers', () => {
    const chunks = chunkBytes(new Uint8Array(1300), 512);
    expect(chunks.map((c) => c.length)).toEqual([512, 512, 276]);
  });
});

describe('image conversion', () => {
  it('reads a PNG, treating transparent pixels as white paper', () => {
    // 2x1 RGBA: opaque black, then fully transparent black
    const png = encode({ width: 2, height: 1, data: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 0]), channels: 4, depth: 8 });
    const gray = decodePngToGray(png);
    expect([...gray.pixels]).toEqual([0, 255]);
  });

  it('reads grayscale PNGs', () => {
    const png = encode({ width: 2, height: 1, data: new Uint8Array([10, 200]), channels: 1, depth: 8 });
    expect([...decodePngToGray(png).pixels]).toEqual([10, 200]);
  });

  it('scales to an exact width by averaging, keeping thin strokes visible as gray', () => {
    // 4 wide, one black column among white; halved to 2 wide
    const img = image(4, 2, (x) => (x === 1 ? 0 : 255));
    const out = scaleToWidth(img, 2);
    expect(out.width).toBe(2);
    expect(out.height).toBe(1);
    expect([...out.pixels]).toEqual([128, 255]);
  });

  it('returns the image untouched when the width already matches', () => {
    const img = image(384, 2, () => 255);
    expect(scaleToWidth(img, 384)).toBe(img);
  });

  it('upscales too', () => {
    const out = scaleToWidth(image(2, 1, (x) => (x === 0 ? 0 : 255)), 4);
    expect(out.height).toBe(2); // height scales with width, so the shape is kept
    expect([...out.pixels]).toEqual([0, 0, 255, 255, 0, 0, 255, 255]);
  });
});

describe('payment receipt', () => {
  const base = { shopName: 'দোকান', series: 'R', number: 3, docDate: '2026-12-18', partyName: 'রহিম', amount: 10000 };

  it('shows what was taken and what the customer still owes', () => {
    const r = buildPaymentReceipt({ ...base, kind: 'in', balanceAfter: 47500 }, { bnDigits: false });
    expect(r.memo).toBe('R-3');
    expect(r.lines).toEqual([]);
    expect(r.party).toBe('রহিম');
    expect(r.payment).toEqual({ kind: 'in', amount: '৳100', balance: '৳475' });
  });

  it('shows nothing owed once settled, or when the customer has credit', () => {
    expect(buildPaymentReceipt({ ...base, kind: 'in', balanceAfter: 0 }).payment!.balance).toBeNull();
    expect(buildPaymentReceipt({ ...base, kind: 'in', balanceAfter: -500 }).payment!.balance).toBeNull();
  });

  it('for a supplier, the remaining figure is what the shop still owes (negative balance)', () => {
    const r = buildPaymentReceipt({ ...base, kind: 'out', series: 'S', balanceAfter: -62500 }, { bnDigits: false });
    expect(r.payment).toEqual({ kind: 'out', amount: '৳100', balance: '৳625' });
    expect(buildPaymentReceipt({ ...base, kind: 'out', balanceAfter: 0 }).payment!.balance).toBeNull();
  });

  it('a sale receipt carries no payment block', () => {
    expect(buildReceipt({ shopName: 'x', series: 'A', number: 1, docDate: '2026-12-18', lines: [], discount: 0, paid: 0 }).payment).toBeNull();
  });
});

describe('reprinting a stored memo', () => {
  const memo: MemoForReceipt = {
    type: 'sale', status: 'posted', series: 'A', number: 7, docDate: '2026-12-18', party: 'Rahim', discount: 0, total: 87500, paid: 30000, partyBalance: 999,
  };
  const lines = [{ itemId: 'i1', name: 'Clutch plate', qtyMilli: 2500, rate: 35000, discount: 0 }];

  it('a sale shows what was paid and left due when it was made, not today\'s balance', () => {
    const r = buildMemoReceipt('Shop', memo, lines)!;
    expect(r).toMatchObject({ memo: 'A-৭', party: 'Rahim', total: '৳৮৭৫', paid: '৳৩০০', due: '৳৫৭৫' });
    expect(r.payment).toBeNull();
  });

  it('a payment shows the party\'s balance today', () => {
    const r = buildMemoReceipt('Shop', { ...memo, type: 'payment_in', series: 'R', total: 10000, paid: 10000, partyBalance: 47500 }, [])!;
    expect(r.payment).toEqual({ kind: 'in', amount: '৳১০০', balance: '৳৪৭৫' });
  });

  it('has no slip for cancelled memos, purchases, counts, or a sale whose lines have not loaded', () => {
    expect(buildMemoReceipt('Shop', { ...memo, status: 'reversed' }, lines)).toBeNull();
    expect(buildMemoReceipt('Shop', { ...memo, type: 'purchase' }, lines)).toBeNull();
    expect(buildMemoReceipt('Shop', { ...memo, type: 'stock_adjustment' }, lines)).toBeNull();
    expect(buildMemoReceipt('Shop', memo, [])).toBeNull();
  });
});

describe('buildReceipt', () => {
  const line = (itemId: string, name: string, qtyMilli: number, rate: number) => ({ itemId, name, qtyMilli, rate, discount: 0 });

  it('formats a cash sale in Bangla digits', () => {
    const r = buildReceipt({
      shopName: 'রহিম পার্টস', series: 'A', number: 12, docDate: '2026-12-13', time: '17:05',
      lines: [line('1', 'ক্লাচ প্লেট', 2500, 35000), line('2', 'স্পার্ক প্লাগ', 1000, 28000)],
      discount: 0, paid: 115500,
    });
    expect(r.memo).toBe('A-১২');
    expect(r.dateTime).toBe('১৩/১২/২০২৬ ১৭:০৫');
    expect(r.lines[0]).toEqual({ name: 'ক্লাচ প্লেট', qty: '২.৫', rate: '৳৩৫০', amount: '৳৮৭৫' });
    expect(r.total).toBe('৳১,১৫৫');
    expect(r.due).toBeNull();
    expect(r.discount).toBeNull();
  });

  it('shows discount and the amount still due', () => {
    const r = buildReceipt(
      { shopName: 'Shop', series: 'A', number: 3, docDate: '2026-12-13', lines: [line('1', 'Plug', 1000, 100000)], discount: 10000, paid: 50000, partyName: 'Rahim' },
      { bnDigits: false },
    );
    expect(r).toMatchObject({ subtotal: '৳1,000', discount: '৳100', total: '৳900', paid: '৳500', due: '৳400', party: 'Rahim', memo: 'A-3' });
  });

  it('a party sale shows the earlier due and everything owed now', () => {
    const base = { shopName: 'Shop', series: 'A', number: 4, docDate: '2026-12-14', lines: [line('1', 'Plug', 1000, 100000)], discount: 0, partyName: 'Rahim' };
    expect(buildReceipt({ ...base, paid: 60000, previousDue: 25000 }, { bnDigits: false }))
      .toMatchObject({ due: '৳400', previousDue: '৳250', totalDue: '৳650' });
    // paid in full: still shows the old due that remains
    expect(buildReceipt({ ...base, paid: 100000, previousDue: 25000 }, { bnDigits: false }))
      .toMatchObject({ due: null, previousDue: '৳250', totalDue: '৳250' });
  });

  it('shows no earlier due when there was none, the party has credit, or it is a cash sale', () => {
    const base = { shopName: 'Shop', series: 'A', number: 5, docDate: '2026-12-14', lines: [line('1', 'Plug', 1000, 100000)], discount: 0, paid: 100000 };
    for (const r of [
      buildReceipt({ ...base, partyName: 'Rahim', previousDue: 0 }),
      buildReceipt({ ...base, partyName: 'Rahim', previousDue: -5000 }),
      buildReceipt({ ...base, previousDue: 25000 }),
    ]) expect(r).toMatchObject({ previousDue: null, totalDue: null });
  });
});
