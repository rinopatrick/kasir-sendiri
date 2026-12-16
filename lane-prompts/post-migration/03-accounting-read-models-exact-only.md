Kamu lane `post-migration-accounting-read-models-exact-only`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; TDD, implementation serial, `npm run verify`; commit di branch, dilarang push.

PRECONDITION: produksi sudah final schema `905` retired, smoke/backup pass. Lane ini cleanup read/decision compatibility, bukan memperbaiki migration. Baca payoff plan dan `docs/reviews/em10-legacy-columns-wide-2026-12.md` terutama findings 1-3 serta bagian CLEAN agar tidak overcorrect.

CLUSTER/ENTRY BASELINE: 6 entries:
- `src/accounting/read-models.ts` 3 entries (2-4): inventory valuation reconciliation helpers atas `movements.qty`/`unit_cost`.
- `src/accounting/drawer-reconciliation.ts` 1 entry (1): drawer variance exceptions/snapshot atas `expected_cash`, `counted_cash`, `difference`.
- `src/read-models.ts` 2 entries (55-56): catalog/stock-card compatibility reads atas `items.price` dan legacy movement columns.

SCOPE:
- ketiga file di atas dan tests terkait: `tests/accounting-read-models.test.ts`, `tests/accounting-drawer-reconciliation.test.ts`, `tests/receivables-drawer-reconciliation.test.ts`, `tests/read-models.test.ts`, `tests/exact-money-em10-runtime.test.ts` bila perlu.
- baseline hanya lewat writer resmi.
JANGAN sentuh write path posting/payments/opname/retur atau schema migration.

PEKERJAAN:
1. Verifikasi cabang exact current untuk inventory valuation reconciliation, drawer snapshot/list/decision, item/stock-card reads. Audit lama menyatakan beberapa path sudah clean setelah fix lane; jangan mengulang bugfix buta.
2. Tambahkan/perkuat regression tests exact-only yang membuktikan nilai minor/scaled benar, termasuk drawer variance sign (`counted - expected`), inventory movement sign/location, transfer in/out, unit-cost exact minor, dan stock-card formatting boundary. Structural scoped red test boleh dipakai untuk memastikan legacy SQL tidak tersisa di file scope.
3. Hapus branch non-retired dan import/helper yang menjadi dead code hanya bila benar-benar tidak dipakai file lain. Jangan menghapus helper konversi yang masih dibutuhkan migration/backup legacy-restore.
4. Untuk `src/read-models.ts`, jangan mengubah `stock_balance_projection.qty`; itu controlled projection dan bukan object retired EM10.
5. Regenerate baseline resmi setelah entries cluster hilang; jalankan focused tests lalu `npm run verify`.

RISIKO: MEDIUM-HIGH. Read models bersifat financial decision support; error tidak hanya crash tetapi salah sign/scale. Risiko deletion lebih rendah karena exact path sudah aktif, tetapi drawer decision dapat mempengaruhi approval/exception workflow.

DEPENDENCY: idealnya setelah lane movement-posting agar helper/valuation final stabil; dapat dimulai setelah migrasi produksi bila orchestrator memilih risiko overlap kecil. Wajib selesai sebelum schema/migration compatibility prune.

OUTPUT: cleanup exact-only, tests, baseline regeneration, evidence verify hijau.
