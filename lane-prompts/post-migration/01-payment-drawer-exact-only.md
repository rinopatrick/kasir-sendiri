Kamu lane `post-migration-payment-drawer-exact-only`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; lifecycle wajib: TDD red-green-refactor, implementation serial, `npm run verify` sebelum selesai. Commit deliverable di branch lane. DILARANG push.

PRECONDITION KERAS — jangan mulai implementasi sebelum semua benar:
1. Migrasi produksi exact-money sudah selesai pada database produksi: schema `905`, `exact_money_em10_retirement_state.status='retired'`, post-migration smoke pass, backup final protected dibuat/diverifikasi.
2. Lane ini hanya cleanup pasca-migrasi. Jangan menjalankan migrasi produksi, jangan memodifikasi data produksi, dan jangan membuka kembali compatibility pre-EM10.
3. Baca `docs/reviews/static-debt-payoff-plan-2026-12.md`, `docs/reviews/em10-legacy-columns-wide-2026-12.md`, dan `docs/ops/exact-money-production-migration-runbook.md` bagian post-migration.

CLUSTER/ENTRY BASELINE: 12 entries `no-em10-retired-column-reference` di `src/payments.ts` (entry 34-45 pada baseline 2026-12): open/close cash session, insert sale document, insert payment allocation, item price fallback, drawer expected/change queries.

SCOPE KEPEMILIKAN FILE:
- `src/payments.ts`
- tests payment/drawer/server terkait, terutama `tests/payments.test.ts`, `tests/receivables-payment*.test.ts`, `tests/exact-money-em10-runtime.test.ts`, `tests/exact-money-production-two-cli.test.ts` bila perlu.
- `scripts/exact-money-static-baseline.json` hanya lewat writer resmi `scripts/write-exact-money-static-baseline.ts` setelah implementation bersih.
JANGAN sentuh `src/posting.ts`, inventory/opname/retur, schema/migration files, atau modul accounting/read-model di luar kebutuhan compile minimal.

PEKERJAAN:
1. Inventarisasi ulang setiap `isExactMoneyEm10RetirementComplete(db)` dan SQL dual-mode di `src/payments.ts`. Buktikan cabang exact yang sekarang aktif di schema 905 retired sudah memiliki coverage behavioral.
2. Tulis/pastikan regression tests exact-only untuk: open drawer, item price lookup, sale document insert dengan split tendered/financed/change, payment allocation insert multi-channel, expected drawer cash, close drawer dengan counted/difference exact. Bila test structural diperlukan untuk memenuhi red-first, tambahkan assertion scoped bahwa `src/payments.ts` tidak lagi memuat SQL ke `items.price`, `sale_documents.total`, `total_paid`, `change_amount`, `payment_allocations.amount`, atau cash-session legacy REAL columns pada mode final.
3. Hapus cabang non-retired/legacy dari `src/payments.ts`; pertahankan satu authority exact-only. Jangan mengubah semantics uang: seluruh nilai tetap integer minor/exact decimal boundary yang sudah ada. Tidak boleh ada silent fallback, `Number()` unsafe baru, parseFloat, epsilon, atau faktor 100 implisit.
4. Perhatikan semantic split EM10: `total_paid` legacy tidak boleh dibangkitkan lagi; authority final adalah `total_tendered_minor + total_financed_minor`, dengan `change_minor` konsisten.
5. Update static baseline dengan writer resmi, bukan edit manual. Contoh bentuk command: `node scripts/write-exact-money-static-baseline.ts --owner Patrick --reason "post-migration exact-only cleanup payment drawer" --issue "post-migration-static-debt" --expires-on 2027-06-30`. Jika tanggal itu sudah lewat saat lane dieksekusi, gunakan tanggal future yang owner-approved dan catat di commit.
6. Jalankan focused tests dulu, kemudian `npm run verify` penuh. Static guard harus pass tanpa stale baseline entries.

RISIKO KHUSUS: HIGH karena ini write path POS/drawer/payment. Risiko implementasi sebagian besar deletion regression, bukan migration semantics baru; cabang exact sudah aktif di runtime EM10. Mitigasi: jangan refactor naming/interface publik, jangan batch dengan cluster inventory, dan commit bertahap.

DEPENDENCY: hanya precondition migrasi produksi. Harus selesai sebelum lane sales-returns dan schema/migration compatibility prune. Boleh dijadwalkan sebelum atau sesudah lane movement-posting, tetapi jangan paralel-write.

OUTPUT: commit berisi implementation cleanup, tests, baseline regeneration terbatas, dan ringkasan verification exact di body/akhir laporan lane.
