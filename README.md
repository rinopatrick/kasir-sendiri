# KasirSendiri

POS/kasir milik toko: online-first, offline hanya untuk darurat, stok dihitung dari ledger `movements`, tanpa langganan.

## Prinsip

- Patrick memegang keputusan produk; AI membantu implementasi.
- Semua angka stok/laporan traceable ke baris movement.
- Pembatalan/koreksi adalah baris pembalik, bukan penghapusan.
- Node.js + TypeScript end-to-end (D6).

## Verifikasi

```bash
npm install
npm run verify
```

Butuh Node.js 26+ karena memakai `node:sqlite` dan type stripping TypeScript bawaan Node.

## Browser QA smoke harness

`npm run test:browser` menjalankan smoke test browser deterministic terhadap database fixture sementara. Harness mem-build client, menjalankan API loopback, membuat owner pertama lewat UI, lalu memeriksa shell autentikasi/login error, kasir, stok, akuntansi, piutang, backup, viewport desktop/mobile, console/page/network errors, focus visibility, overflow, overlap teks, dan kontras obvious.

Harness memakai `playwright-core` dengan Chrome/Edge yang sudah terinstall; tidak ada browser yang di-download otomatis. Bila executable tidak ditemukan, set `KASIR_QA_BROWSER` ke path lengkap executable. Artifacts ditulis ke `artifacts/browser-qa/latest/` (di-ignore git), termasuk `report.json`, `report.md`, log server/build, database fixture, dan screenshots. Script ini sengaja tidak masuk `npm run verify` karena membutuhkan system browser lokal.
