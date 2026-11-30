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
