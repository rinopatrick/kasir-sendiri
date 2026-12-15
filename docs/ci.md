# Continuous Integration

Repo ini memakai workflow GitHub Actions [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) bernama **CI** sebagai gate verifikasi utama.

## Trigger

Workflow berjalan pada:

- setiap `push` ke branch `main`;
- setiap event `pull_request` default GitHub Actions (`opened`, `synchronize`, dan `reopened`), untuk PR yang menargetkan branch mana pun.

Workflow juga punya concurrency guard per ref/PR: ketika commit baru memicu run baru untuk ref yang sama, run lama yang masih berjalan dibatalkan. Status `cancelled` karena mekanisme ini berarti run sudah digantikan oleh run yang lebih baru, bukan otomatis berarti ada kegagalan produk.

## Runtime dan batas waktu

Setiap run menjalankan matrix job `verify` di `ubuntu-latest` dan `windows-latest`. Kedua job berjalan paralel dan masing-masing punya `timeout-minutes: 30`. Batas itu adalah ceiling keamanan, bukan target runtime.

Baseline lokal di worktree ini: `npm run verify` menyelesaikan 1.590 test dalam sekitar satu menit. Runtime end-to-end di GitHub Actions akan lebih lama karena mencakup checkout, setup Node, `npm ci`, verifikasi, audit dependency, cache cold/warm, dan kecepatan runner tiap OS. Bila job mendekati atau menyentuh 30 menit, investigasi test/performa yang menggantung; jangan hanya menaikkan timeout.

## Isi pipeline

Urutan step tiap job:

1. `actions/checkout` mengambil source pada commit yang sedang dicek.
2. `actions/setup-node` memasang Node.js `26.x` terbaru yang tersedia untuk major 26 di GitHub Actions. Ini memenuhi `engines.node` di `package.json` (`>=26.0.0 <27.0.0`) sambil tetap mengikuti patch/security release Node 26.
3. Cache npm diaktifkan dengan `package-lock.json` sebagai dependency path agar install ulang lebih cepat tetapi tetap deterministic.
4. `npm ci` memasang dependency persis dari lockfile.
5. `npm run verify` menjalankan gate repo:
   - `npm run typecheck` (`tsc --noEmit`);
   - `npm run check:exact-money-static`;
   - `npm test` (`node --test tests/*.test.ts`).
6. `npm audit --audit-level=high` memeriksa advisory dependency berlevel high/critical.

Setiap step yang keluar dengan exit code non-zero menggagalkan job dan workflow. Tidak ada `continue-on-error`.

## Job EM10 retired-state guard

Job `em10-retired-guard` berjalan di `ubuntu-latest` sebagai lapisan tambahan, paralel dengan matrix `verify`. Job ini menjalankan:

1. `npm run check:exact-money-static`, termasuk ratchet `no-em10-retired-column-reference` untuk SQL production di `src/opname`, `src/sales-returns`, `src/accounting`, `src/receivables`, `src/receivable-reminders`, serta `src/posting.ts`, `src/payments.ts`, dan `src/read-models.ts`;
2. `npm run test:em10-retired`, subset serial yang mencakup runtime EM10 exact-only, inventory invariants/probe IA-6, chain produksi dua CLI EM6→EM10, dan backup restore.

Rasionale dan bukti biaya didokumentasikan di `docs/decisions/0022-em10-retired-state-ci-guard.md`. Kegagalan job ini bukan noise baseline biasa: artinya runtime exact-only rusak, migration/backup evidence chain rusak, baseline ratchet berubah/stale, atau ada referensi baru ke kolom legacy yang sudah retired EM10.

## Cara membaca failure

1. Dari PR, buka check **CI** yang merah, lalu pilih job yang gagal: `verify (ubuntu-latest)`, `verify (windows-latest)`, `em10-retired-guard`, atau job lain yang dilaporkan check.
2. Lihat step pertama yang merah. Step setelahnya tidak berjalan, jadi jangan menafsirkan absennya output sebagai keberhasilan.
3. Artikan failure per step:
   - **Install dependencies**: lockfile tidak konsisten, registry/network runner bermasalah, atau dependency tidak bisa dipasang pada Node/OS tersebut.
   - **Verify / typecheck**: error TypeScript dari `tsc --noEmit`; perbaiki tipe di lokasi yang dilaporkan.
   - **Verify / exact-money static**: static guard menemukan pola uang non-exact baru atau baseline yang berubah; jangan menambah baseline untuk menyembunyikan debt baru.
   - **Verify / tests**: cari baris `✖` dari Node test runner beserta nama test dan assertion/stack pertama. Ringkasan `tests/pass/fail` di akhir hanya indikator, bukan diagnosis.
   - **Run EM10 retired-state regression subset**: runtime exact-only, inventory invariant/probe IA-6, chain migrasi produksi, atau backup/restore regression rusak; bandingkan dengan `npm run test:em10-retired` lokal.
   - **Audit dependencies**: ada advisory high/critical pada dependency tree. Evaluasi dan perbarui dependency atau mitigasi eksplisit; jangan menurunkan level audit agar hijau.
4. Jika failure hanya terjadi di satu OS, prioritaskan investigasi perbedaan platform (path, line ending, permission, SQLite locking, atau executable). Jika gagal di kedua OS, biasanya akar masalahnya ada di perubahan repo.
5. Reproduksi lokal dengan `npm ci` lalu `npm run verify` pada Node 26.x. Untuk meniru seluruh pipeline, jalankan juga `npm audit --audit-level=high`.

## Catatan batasan

`npm run test:browser` sengaja tidak menjadi bagian dari workflow ini karena harness browser QA memerlukan Chrome/Edge yang terpasang di mesin lokal dan tidak merupakan gate deterministik lintas-platform. Dokumentasinya tetap berada di README.
