import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildPaymentReceipt, buildReceipt } from '@sparebook/receipt';
import { pageCss } from '../printing';
import { ReceiptSlip } from './ReceiptSlip';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('the web receipt slip', () => {
  it('draws a collection as money received with what is still owed, not as a sale', () => {
    const data = buildPaymentReceipt({
      shopName: 'দোকান', kind: 'in', series: 'R', number: 1, docDate: '2026-12-18', partyName: 'রহিম', amount: 30000, balanceAfter: 20000,
    });
    const out = text(renderToStaticMarkup(<ReceiptSlip data={data} />));
    expect(out).toContain('টাকা প্রাপ্তির রসিদ');
    expect(out).toContain('জমা পেয়েছি ৳৩০০');
    expect(out).toContain('এখনো বাকি ৳২০০');
    expect(out).not.toContain('মোট');
  });

  it('draws a supplier payment, and leaves out the remainder when nothing is owed', () => {
    const data = buildPaymentReceipt({
      shopName: 'দোকান', kind: 'out', series: 'S', number: 2, docDate: '2026-12-18', partyName: 'সরবরাহকারী', amount: 5000, balanceAfter: 0,
    });
    const out = text(renderToStaticMarkup(<ReceiptSlip data={data} />));
    expect(out).toContain('টাকা প্রদানের রসিদ');
    expect(out).toContain('পরিশোধ করেছি ৳৫০');
    expect(out).not.toContain('এখনো দিতে হবে');
  });

  it('still draws a sale with its lines, total, paid and due', () => {
    const data = buildReceipt({
      shopName: 'দোকান', series: 'A', number: 3, docDate: '2026-12-18', discount: 0, paid: 20000, partyName: 'রহিম',
      lines: [{ itemId: 'i', name: 'ক্লাচ প্লেট', qtyMilli: 2000, rate: 35000, discount: 0 }],
    });
    const out = text(renderToStaticMarkup(<ReceiptSlip data={data} />));
    expect(out).toContain('ক্লাচ প্লেট');
    expect(out).toContain('মোট ৳৭০০');
    expect(out).toContain('বাকি ৳৫০০');
    expect(out).not.toContain('টাকা প্রাপ্তির রসিদ');
    expect(out).toContain('স্পেয়ারবুক অ্যাপে তৈরি');
  });

  it('a party sale shows the earlier due and everything owed now', () => {
    const data = buildReceipt({
      shopName: 'দোকান', series: 'A', number: 4, docDate: '2026-12-18', discount: 0, paid: 20000, partyName: 'রহিম', previousDue: 15000,
      lines: [{ itemId: 'i', name: 'ক্লাচ প্লেট', qtyMilli: 2000, rate: 35000, discount: 0 }],
    });
    const out = text(renderToStaticMarkup(<ReceiptSlip data={data} />));
    expect(out).toContain('আগের বাকি ৳১৫০');
    expect(out).toContain('মোট বাকি ৳৬৫০');
  });

  it('carries every word of the Bangla test set through unchanged, zero-width joiner included', () => {
    const { words } = JSON.parse(
      readFileSync(new URL('../../../../packages/fixtures/bangla-hard-words.json', import.meta.url), 'utf8'),
    ) as { words: string[] };
    expect(words.find((w) => w.startsWith('র'))).toContain('‍');
    const data = buildReceipt({
      shopName: words.at(-1)!, series: 'A', number: 5, docDate: '2026-12-18', discount: 0, paid: words.length * 1000,
      lines: words.map((name, i) => ({ itemId: String(i), name, qtyMilli: 1000, rate: 1000, discount: 0 })),
    });
    const html = renderToStaticMarkup(<ReceiptSlip data={data} />);
    for (const w of words) expect(html).toContain(w);
  });
});

describe('paper sizes for browser printing', () => {
  it('prints thermal rolls at their printable width with no page margin', () => {
    expect(pageCss('58')).toContain('width:48mm');
    expect(pageCss('80')).toContain('width:72mm');
    expect(pageCss('80')).toContain('@page{margin:0}');
  });

  it('keeps normal page margins on ordinary paper', () => {
    expect(pageCss('page')).not.toContain('@page');
  });
});
