Kamu lane audit/transaction-crash-integrity untuk repo kasir-sendiri, base origin/main. READ-ONLY terhadap kode produksi; output audit doc + probe scripts di %TEMP%. Baca AGENTS.md. Commit di branch lane. Jangan tanya owner.

TUGAS: POS produksi akan menghadapi listrik mati/crash di tengah transaksi — ini toko nyata. Exact-money drill sudah menguji migration power-loss, tapi BELUM ada audit crash integrity untuk transaksi operasional biasa: posting sale, payment, transfer stok, drawer close.

PROBE (semua di %TEMP%, file-backed databases):
1. Kill process di tengah posting sale (berbagai titik: setelah insert document, sebelum allocations, saat outbox write) — restart, verifikasi: tidak ada partial state yang terlihat sebagai committed, tidak ada double-post saat retry, invariant uang terjaga.
2. Kill saat drawer close/reconciliation.
3. Kill saat transfer stok instant.
4. WAL recovery behavior: apakah committed-tapi-belum-checkpoint data survive, dan apakah half-written transaction rollback bersih.
5. Idempotency keys: apakah retry setelah crash benar-benar dedup.

OUTPUT: docs/reviews/crash-integrity-audit-2026-12.md — per skenario: PASS/FAIL dengan evidence, invariant yang dilanggar bila ada, ranked remediation. FAIL di sini adalah temuan serius — laporkan apa adanya.