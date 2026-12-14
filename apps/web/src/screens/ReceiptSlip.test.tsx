import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildPaymentReceipt, buildReceipt } from '@sparebook/receipt';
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
  });
});
