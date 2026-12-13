# KasirSendiri

[![CI](https://github.com/rinopatrick/kasir-sendiri/actions/workflows/ci.yml/badge.svg)](https://github.com/rinopatrick/kasir-sendiri/actions/workflows/ci.yml)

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

Butuh Node.js 26.x karena memakai `node:sqlite` dan type stripping TypeScript bawaan Node. Startup menolak major runtime lain secara fail-closed.

## Runtime data root

Aplikasi tidak lagi memakai fallback silent `<repo>/artifacts` untuk database production/dev server. Lokasi data eksplisit dapat ditetapkan dengan `KASIR_DATA_ROOT` (directory absolut; database berada di `<root>/kasir-sendiri.sqlite` dan attachment tetap di `<root>/attachments/`). `KASIR_DB` absolut masih diterima sebagai override operator legacy, tetapi tidak boleh digabung dengan `KASIR_DATA_ROOT`. Tanpa keduanya, startup memakai data root standard platform: `%LOCALAPPDATA%\KasirSendiri` di Windows (atau fallback `AppData\Local\KasirSendiri` di home), `~/Library/Application Support/KasirSendiri` di macOS, dan `${XDG_DATA_HOME:-~/.local/share}/kasirsendiri` di Linux. Startup melakukan writability probe, first-run sidecar safety check, schema-version coherence check, single-instance process lock, serta verifikasi WAL + `synchronous=FULL`; kegagalan menutup startup dengan pesan Bahasa Indonesia.

## Browser QA smoke harness

`npm run test:browser` menjalankan smoke test browser deterministic terhadap database fixture sementara. Harness mem-build client, menjalankan API loopback, membuat owner pertama lewat UI, lalu memeriksa shell autentikasi/login error serta matrix surface yang didefinisikan di `tests/browser-qa/smoke-plan.ts`: kasir, stok, transfer, piutang, pengguna, peran/matrix permission, kebijakan, perangkat, persetujuan, audit, akuntansi, dan backup termasuk pembuatan backup manual fixture. Setiap surface menunggu anchor teks yang membuktikan data/empty state fixture sudah render; tidak ada sinkronisasi memakai sleep arbitrer.

Smoke matrix memakai desktop untuk semua surface stabil dan mobile untuk surface representatif/kritis (kasir, pengguna, audit, akuntansi). Wide inventory table pada perangkat dan backup inventory saat ini hanya diasertikan desktop; itu batas coverage harness, bukan bukti bahwa layout mobile production sudah ideal. Semua capture discan untuk console/page/network error fatal, focus visibility pada subset interaktif, horizontal overflow, overlap teks, dan kontras obvious. Scan anti-slop memperhitungkan clipping scroll container serta menekan pair overlap yang melibatkan sticky/fixed overlay agar filter/overlay sah tidak menjadi false positive.

Harness memakai `playwright-core` dengan Chrome/Edge yang sudah terinstall; tidak ada browser yang di-download otomatis. Bila executable tidak ditemukan, set `KASIR_QA_BROWSER` ke path lengkap executable. Artifacts ditulis ke `artifacts/browser-qa/latest/` (di-ignore git), termasuk `report.json`, `report.md` dengan tabel coverage per surface/viewport, log server/build, database fixture, backup fixture, dan screenshots. Script ini sengaja tidak masuk `npm run verify` karena membutuhkan system browser lokal.
