Kamu lane `post-migration-receivable-reminders-exact-only`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; TDD, implementation serial, `npm run verify`; commit di branch, dilarang push.

PRECONDITION: produksi schema `905` retired, smoke/backup final pass. Baca payoff plan, audit legacy-wide findings 4-5 dan catatan insidental tentang `legacyOutboxRealAmount`.

CLUSTER/ENTRY BASELINE: 4 entries di `src/receivable-reminders/store.ts` (57-60): insert/update outbox item yang masih menulis legacy `amount` pada cabang compatibility.

SCOPE:
- `src/receivable-reminders/store.ts`
- tests: `tests/receivable-reminders-*.test.ts`, terutama EM10/service/engine/CLI/HTTP tests.
- baseline hanya lewat writer resmi.
JANGAN mengubah scheduler/server/client di luar kebutuhan compile atau test minimal.

PEKERJAAN:
1. Audit writer/read/retry outbox end-to-end. Yang harus final adalah `amount_minor` integer exact untuk `receivable_reminder_outbox_items` dan projection open-items exact (`original_amount_minor`, `outstanding_amount_minor`).
2. Tangani catatan audit: `legacyOutboxRealAmount` terlihat mengembalikan integer minor langsung sebagai `Number`, padahal legacy REAL semantically major-unit. Setelah migrasi final jangan mempertahankan helper misleading ini; hapus atau batasi hanya untuk legacy-restore/migration context yang jelas. Dokumentasikan bila ternyata masih dipakai consumer lain.
3. Tulis/perkuat tests untuk create delivery, insert outbox baru, retry existing item, retry yang membuat item baru, revalidation pending, skipped paid/cancelled, serta formatting display dari minor units. Tambahkan structural scoped assertion tidak ada SQL `amount` legacy di store final.
4. Hapus branch non-retired/legacy writes. Jangan mengubah scheduling, idempotency keys, atau delivery state machine.
5. Regenerate baseline resmi; jalankan focused tests kemudian `npm run verify`.

RISIKO: MEDIUM. Blast radius lebih kecil dari payment/inventory, tetapi salah amount pada reminder pelanggan adalah trust-impacting dan retry state machine dapat duplikat/lossy. Exact path read-side sudah relatif bersih; risiko utama writer/retry semantics.

DEPENDENCY: tidak bergantung pada cluster runtime lain selain precondition migrasi, tetapi harus selesai sebelum schema/migration compatibility prune.

OUTPUT: cleanup exact-only + tests writer/retry + baseline resmi + evidence verify hijau.
