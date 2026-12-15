# 0022 — EM10 retired-state CI guard

Tanggal: 2026-12-15

## Konteks

Audit inventory menemukan defect laten: path opname/retur masih memakai kolom kompatibilitas legacy yang dihilangkan oleh retirement EM10, sedangkan test baseline tetap hijau karena schema v24 masih memiliki kolom tersebut. Lane `fix-em10-inventory-paths` memperbaiki path yang diketahui, tetapi kelas regresi yang sama bisa kembali lolos bila CI hanya menjalankan database baseline.

## Keputusan

CI memakai dua lapisan yang saling melengkapi:

1. **Runtime retired-state subset** melalui `npm run test:em10-retired`. Subset ini menjalankan serial:
   - `tests/exact-money-em10-runtime.test.ts`, yang membangun database sampai EM9 aktif lalu benar-benar retire EM10 dan menjalankan purchase/transfer/sale/drawer/read-model pada schema exact-only;
   - `tests/inventory-invariants-audit.test.ts`, termasuk probe IA-6 yang membangun fixture chain EM10 yang sama;
   - `tests/exact-money-production-two-cli.test.ts`, termasuk chain file-backed EM6→EM10 lewat dua CLI produksi;
   - `tests/backup-restore.test.ts`, untuk menjaga evidence backup/restore yang menjadi precondition migrasi.
2. **Static ratchet** `no-em10-retired-column-reference` di `scripts/check-exact-money-static.ts`. Scanner membaca SQL string di `src/opname`, `src/sales-returns`, `src/accounting`, `src/receivables`, `src/receivable-reminders`, serta `src/posting.ts`, `src/payments.ts`, dan `src/read-models.ts`, lalu gagal bila ada referensi baru ke objek yang retired EM10 (`items.price`, `movements.qty/unit_cost/unit_price/discount_percent`, `sale_documents.total/total_paid/change_amount`, `payment_allocations.amount`, kolom cash legacy, `receivable_reminder_outbox_items.amount`, dan view `movement_stock`).

Scanner adalah guard lexical, bukan parser SQL penuh: ia sengaja mengabaikan alias backward-compat seperti `AS qty`/`AS amount` agar proyeksi exact transitional tidak otomatis gagal, dan tidak dapat membuktikan SQL yang dirakit secara dinamis di luar literal yang terlihat. Fingerprint memakai SQL ternormalisasi plus occurrence sehingga duplikasi statement tetap dihitung sebagai debt terpisah dan penambahan kolom retired pada statement yang sama mengubah fingerprint. Batas ini bagian dari kompromi dan harus direview owner.

Referensi transitional yang sudah ada dibekukan di `scripts/exact-money-static-baseline.json` dengan provenance owner dan expiry. Static ratchet tidak memberi izin permanen: entry yang berubah, stale, atau expired gagal closed. Baseline hanya mengakui dual-schema debt yang sudah terinventarisasi; referensi baru otomatis menjadi violation.

## Bukti biaya dan feasibility

Pengukuran lokal Windows pada 2026-12-15:

- `tests/exact-money-em10-runtime.test.ts`: 2 test pass dalam ±1,35 detik.
- `tests/inventory-invariants-audit.test.ts`: 8 test pass dalam ±1,9 detik.
- `tests/backup-restore.test.ts`: 24 test pass dalam ±4,5 detik.
- `tests/exact-money-production-two-cli.test.ts`: 15 test pass dalam ±28,8 detik.
- gabungan serial `npm run test:em10-retired`: 49 test pass, 0 fail, ±34,7 detik (`em10_status=0`).

Karena job ini berjalan paralel dengan `verify`, `performance-gate`, dan `browser-qa`, ±38 detik dianggap feasible. Jadi full EM10-mode CI **tidak terlalu mahal** untuk subset kunci. Static guard tetap dipertahankan sebagai kompromi terdokumentasi untuk coverage structural: runtime test hanya menangkap path yang benar-benar dieksekusi, sedangkan opname/retur sedang diperbaiki di lane sibling dan belum seluruhnya dapat dijadikan positive runtime assertion di branch ini.

## Konsekuensi

- Job `em10-retired-guard` di `.github/workflows/ci.yml` wajib hijau pada push/PR.
- Bila seseorang menambah SQL production di scope inventory/accounting yang menyebut kolom retired, `npm run check:exact-money-static` gagal meskipun path itu belum punya runtime test.
- Setelah `fix-em10-inventory-paths` merged, IA-6 dan runtime subset harus diubah dari probe incompatibility menjadi positive compatibility assertions; debt baseline terkait kemudian diburn-down, bukan diperpanjang tanpa keputusan owner.
