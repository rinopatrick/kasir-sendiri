Kamu lane `post-migration-sales-returns-exact-only`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; TDD red-green, implementation serial, `npm run verify`; commit di branch, dilarang push.

PRECONDITION: produksi schema `905` retired, smoke/backup final pass; lane payment-drawer dan movement-posting sudah merged/closed atau orchestrator secara eksplisit menyatakan dependency interface-nya stabil. Baca payoff plan serta audit legacy-wide finding 9 dan suspects sales-return.

CLUSTER/ENTRY BASELINE: 6 entries:
- `src/sales-returns/returnable.ts` 1 entry (61): payment allocation/sale total compatibility read.
- `src/sales-returns/reversal.ts` 2 entries (62-63): movement qty read dan reversal movement insert.
- `src/sales-returns/service.ts` 3 entries (64-66): original movement cost/qty reads dan return movement insert.

SCOPE:
- `src/sales-returns/returnable.ts`, `service.ts`, `reversal.ts`
- tests: `tests/sales-return-*.test.ts`, `tests/client-sales-return-*.test.ts`, route/API tests terkait, `tests/exact-money-em10-runtime.test.ts` bila perlu.
- baseline hanya lewat writer resmi.
JANGAN mengubah payments/posting core kecuali compile menuntut type-only adjustment kecil; perubahan behavioral core harus dikembalikan ke lane pemiliknya.

PEKERJAAN:
1. Trace end-to-end create return → returnable lookup → refund/payment evidence → movement reversal/service posting pada schema exact-only. Petakan semantic `total_tendered_minor + total_financed_minor` vs legacy `total_paid`; jangan membangkitkan semantic lama.
2. Tulis/perkuat regression tests untuk full return, partial return, reversal, refund allocation, movement quantity sign/location, cost exact minor, returnable sale dengan mixed payment channels, dan idempotency. Sertakan structural scoped assertion bahwa SQL/file scope tidak lagi membaca/menulis legacy movement/payment/sale columns.
3. Hapus branch non-retired dan compatibility insert columns. Authority final: `qty_scaled`, `unit_cost_minor`, `amount_minor`, `total_minor`, `change_minor`, `total_tendered_minor`, `total_financed_minor`.
4. Perhatikan boundary fraud/refund/dashboard yang disebut audit: jangan memperluas scope, tetapi dokumentasikan bila ditemukan consumer lain masih mengasumsikan legacy shape.
5. Regenerate baseline resmi, focused tests, lalu `npm run verify` penuh.

RISIKO: HIGH karena retur menyentuh uang pelanggan, inventory reversal, fraud/refund audit, dan idempotency. Banyak bug berpotensi silent (salah cost/qty sign) bukan exception. Mitigasi: fixture partial/mixed-payment wajib, jangan mengubah rounding policy, dan review journal/inventory side effects per test.

DEPENDENCY: payment-drawer exact-only dan movement-posting exact-only. Harus selesai sebelum schema/migration compatibility prune.

OUTPUT: cleanup exact-only + tests kuat + baseline resmi + evidence verify hijau.
