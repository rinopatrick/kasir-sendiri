Kamu lane `post-migration-movement-posting-exact-only`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib TDD, implementation serial, `npm run verify`. Commit di branch lane. DILARANG push.

PRECONDITION KERAS: migrasi produksi exact-money selesai, schema `905`, EM10 `retired`, smoke/backup final pass. Ini cleanup pasca-migrasi, bukan lane migrasi. Baca payoff plan, audit legacy-wide, dan runbook post-migration.

CLUSTER/ENTRY BASELINE: 11 entries:
- `src/posting.ts` 9 entries (baseline entry 46-54): movement insert/select/valuation, item price lookup, transfer/reversal dual branches.
- `src/accounting/sale-posting.ts` 1 entry (entry 5): movement unit-cost lookup.
- `src/opname/stock.ts` 1 entry (entry 33): opname stock movement write/read compatibility.

SCOPE KEPEMILIKAN FILE:
- `src/posting.ts`, `src/accounting/sale-posting.ts`, `src/opname/stock.ts`
- tests: `tests/posting.test.ts`, `tests/posting-invariants-fuzz.test.ts`, `tests/opname-*.test.ts`, `tests/stock-opname-*.test.ts`, `tests/accounting-posting-rules.test.ts`, `tests/exact-money-em10-runtime.test.ts` bila perlu.
- baseline hanya lewat writer resmi.
JANGAN sentuh sales-returns, payments, schema/migration DDL, atau stock balance projection redesign di lane ini.

PEKERJAAN:
1. Peta semua branch `isExactMoneyEm10RetirementComplete` pada tiga file scope. Bedakan read authority (`qty_scaled`, `unit_cost_minor`, `unit_price_minor`, `discount_percent_scaled`, `items.price_minor`) dari write shape movement.
2. Tulis/perkuat tests exact-only untuk purchase/sale/transfer/adjust/reversal movement posting, moving average cost, missing-cost detection, opname apply/valuation, dan immutability/reversal invariants. Tambahkan structural guard scoped bila dibutuhkan sebagai red test bahwa SQL di file scope tidak lagi menyebut legacy `movements.qty`, `unit_cost`, `unit_price`, `discount_percent`, atau `items.price`.
3. Hapus branch legacy/non-retired. Query final harus memakai exact columns saja; insert final harus menulis exact movement columns saja sesuai schema EM10 retired. Jangan mengubah invariant sign/lokasi atau interface posting publik.
4. Jangan “memperbaiki” `stock_balance_projection.qty` di sini. Itu controlled projection REAL yang disengaja dan diputuskan terpisah di lane schema/migration compatibility prune.
5. Regenerate baseline dengan writer resmi setelah semua scoped entries hilang. Jangan manual edit fingerprint.
6. Jalankan focused tests + invariant fuzz yang relevan, lalu `npm run verify` penuh.

RISIKO: HIGH. Inventory valuation dan movement immutability adalah correctness-critical; salah scale/sign menyebabkan silent financial drift. Mitigasi: perubahan deletion-only, tidak mengubah rounding/conversion helpers, pertahankan fuzz/property tests, dan review query secara manual per occurrence.

DEPENDENCY: precondition migrasi saja untuk mulai. Harus selesai sebelum sales-returns cleanup dan sebelum accounting/read-model closeout bila ada overlap valuation helpers. Wajib selesai sebelum schema/migration compatibility prune.

OUTPUT: implementation cleanup + tests + regenerated baseline + evidence `npm run verify` hijau.
