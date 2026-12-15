import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWhatsAppDeepLink, normalizeIndonesianWhatsAppNumber, renderCustomerReminderMessage } from '../src/receivable-reminders/whatsapp.ts';

test('normalizeIndonesianWhatsAppNumber strips punctuation and converts local 08 numbers for wa.me', () => {
  assert.deepEqual(normalizeIndonesianWhatsAppNumber('0812 3456-7890'), {
    e164: '+6281234567890',
    waMeDigits: '6281234567890',
  });
  assert.deepEqual(normalizeIndonesianWhatsAppNumber('+62 (812) 3456 7890'), {
    e164: '+6281234567890',
    waMeDigits: '6281234567890',
  });
  assert.deepEqual(normalizeIndonesianWhatsAppNumber('6281234567890'), {
    e164: '+6281234567890',
    waMeDigits: '6281234567890',
  });
});

test('normalizeIndonesianWhatsAppNumber validates Indonesian mobile shape without mutating source data', () => {
  const source = '021 1234 5678';
  assert.equal(normalizeIndonesianWhatsAppNumber(source), null);
  assert.equal(source, '021 1234 5678');
  for (const invalid of ['', '   ', '0712 3456 7890', '0812', '081234567890123456', '62 21 123456']) {
    assert.equal(normalizeIndonesianWhatsAppNumber(invalid), null, invalid);
  }
  assert.equal(normalizeIndonesianWhatsAppNumber(null), null);
  assert.equal(normalizeIndonesianWhatsAppNumber(undefined), null);
});

test('buildWhatsAppDeepLink uses digits-only wa.me recipient and encoded message text', () => {
  assert.equal(
    buildWhatsAppDeepLink('6281234567890', 'Halo Bu Ani\nInvoice INV-1 Rp1.234,50'),
    'https://wa.me/6281234567890?text=Halo%20Bu%20Ani%0AInvoice%20INV-1%20Rp1.234%2C50',
  );
});

test('renderCustomerReminderMessage uses polite Indonesian copy per reminder bucket with exact money and due date', () => {
  const base = {
    customerName: 'PT Sumber Makmur',
    invoiceId: 'INV-2026-001',
    outstandingAmountMinor: '123456789',
    dueDate: '2026-01-10',
  } as const;
  assert.equal(renderCustomerReminderMessage({ ...base, bucket: 'h7' }), `Assalamu'alaikum Bapak/Ibu PT Sumber Makmur,\n\nKami ingin mengingatkan dengan hormat bahwa invoice INV-2026-001 sebesar Rp1.234.567,89 akan jatuh tempo pada 10/01/2026.\n\nMohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo. Terima kasih atas kerja samanya.`);
  assert.equal(renderCustomerReminderMessage({ ...base, bucket: 'h1' }), `Assalamu'alaikum Bapak/Ibu PT Sumber Makmur,\n\nKami ingin mengingatkan dengan hormat bahwa invoice INV-2026-001 sebesar Rp1.234.567,89 akan jatuh tempo besok, 10/01/2026.\n\nMohon konfirmasi atau pembayaran sebelum tanggal jatuh tempo. Terima kasih atas kerja samanya.`);
  assert.equal(renderCustomerReminderMessage({ ...base, bucket: 'due_today' }), `Assalamu'alaikum Bapak/Ibu PT Sumber Makmur,\n\nKami ingin mengingatkan dengan hormat bahwa invoice INV-2026-001 sebesar Rp1.234.567,89 jatuh tempo hari ini, 10/01/2026.\n\nMohon konfirmasi atau pembayaran hari ini. Terima kasih atas kerja samanya.`);
  assert.equal(renderCustomerReminderMessage({ ...base, bucket: 'overdue' }), `Assalamu'alaikum Bapak/Ibu PT Sumber Makmur,\n\nKami ingin mengingatkan dengan hormat bahwa invoice INV-2026-001 sebesar Rp1.234.567,89 telah melewati jatuh tempo pada 10/01/2026.\n\nMohon segera melakukan pembayaran atau menghubungi kami bila ada kendala. Terima kasih atas kerja samanya.`);
});
