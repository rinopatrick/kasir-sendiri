# Evidence P1-3 — pagination dan SQL pushdown piutang

Tanggal: 2026-12-12. Branch: `perf/piutang-pagination`. Profil: 8.400 dokumen piutang, 2.640 alokasi payment, 3 lokasi, 30 iterasi endpoint setelah 3 warmup. Harness: `scripts/scale/benchmark-piutang-p1-3.ts`; JSON mentah: `artifacts/piutang-p1-3-*.json`.

## Perubahan

1. `GET /api/piutang/open-items` memakai keyset pagination `ORDER BY due_date, id`; cursor opaque berisi `(dueDate, invoiceId)`; `limit` default/maksimum 500; response memiliki `nextCursor` (`null` di halaman terakhir). Client lama tanpa cursor menerima halaman pertama plus cursor.
2. Reminder digest mendorong `location_id`, `outstanding_amount_minor > 0`, dan `status IN ('open','partial')` ke SQL. Detail rows tetap ada karena `PiutangScreen` memakai `digest.items` untuk tabel detail dan opsi invoice, jadi bucket-only aggregation belum aman tanpa perubahan contract UI.
3. Lookup follow-up memakai `(locationId, invoiceId)` di SQL. Revalidation outbox tetap membaca `paid`/`cancelled` agar semantics pre-send tidak berubah.
4. Amount tetap exact minor-unit bigint/string; tidak ada float money.

## Benchmark `/api/piutang/open-items?asOfDate=...`

| Versi | Payload bytes | Rows | p50 ms | p95 ms | mean ms |
|---|---:|---:|---:|---:|---:|
| before | 1,127,651 | 2400 | 149.631 | 344.983 | 165.342 |
| after | 238,763 | 500 | 29.233 | 52.988 | 31.453 |

Payload turun **78.8%** (1,127,651 -> 238,763 bytes); rows 2400 -> 500; p50 turun **80.5%** (149.631 -> 29.233 ms).

## Benchmark `/api/piutang/reminders/digest?locationId=1`

| Versi | Payload bytes | Rows/count | p50 ms | p95 ms | mean ms |
|---|---:|---:|---:|---:|---:|
| before | 482,918 | 1440 | 156.919 | 373.146 | 179.192 |
| after SQL pushdown | 482,918 | 1440 | 40.772 | 64.740 | 43.390 |

Payload tidak berubah karena detail rows masih contract UI. Latency p50 turun **74.0%** (156.919 -> 40.772 ms).

## EXPLAIN dan keputusan index

Reproduksi: `node scripts/scale/explain-piutang-p1-3.ts`; output mentah: `artifacts/piutang-p1-3-explain.txt`.

Sebelum index, query open-items memakai:

```text
SEARCH rd USING INDEX receivable_documents_origin_idx (origin_location_id=?)
...
USE TEMP B-TREE FOR ORDER BY
```

Setelah index eksperimental `receivable_documents_origin_due_id_idx` dibuat:

```text
SEARCH rd USING INDEX receivable_documents_origin_due_id_idx (origin_location_id=?)
```

`USE TEMP B-TREE FOR ORDER BY` hilang, jadi index memang dipakai planner. Tetapi bottleneck struktural tetap:

```text
MATERIALIZE allocation_totals
SCAN pa USING INDEX receivable_payment_allocations_receivable_idx
SEARCH at USING AUTOMATIC COVERING INDEX (receivable_id=?) LEFT-JOIN
```

Benchmark end-to-end eksperimental tidak membuktikan benefit:

| Versi | Endpoint | p50 ms | p95 ms | mean ms |
|---|---|---:|---:|---:|
| after tanpa index | open-items | 29.233 | 52.988 | 31.453 |
| after + index eksperimental | open-items | 44.834 | 136.244 | 54.372 |
| after tanpa index | digest | 40.772 | 64.740 | 43.390 |
| after + index eksperimental | digest | 79.275 | 191.202 | 99.453 |

Keputusan: **index tidak dibuat sebagai migration production**. Kriteria “buat hanya bila terbukti dipakai/beneficial” tidak terpenuhi penuh: dipakai planner, tetapi beneficial tidak terbukti karena aggregate allocation global masih dominan. Karena itu lane ini tidak mengambil migration v21 dan tidak menyentuh constraint v20/v21 lintas-lane.

## Projection `receivable_outstanding`

Projection penuh **belum diimplementasikan** dan menjadi follow-up eksplisit. Write path yang harus dijaga mencakup payment allocation, reversal, cancellation, backfill existing rows, exact-money invariant, immutable journal/payment linkage, idempotency, dan rollback transactionality. Implementasi yang benar membutuhkan migration/backfill rehearsal dan parity test terhadap view derived; memaksakannya di lane ini berisiko untuk money correctness.

Follow-up owner yang direkomendasikan:

1. Desain tabel `receivable_outstanding` exact minor-unit dengan invariant `initial - net allocation - cancellation = outstanding` dan status derived.
2. Backfill transactionally dari ledger existing plus verification parity terhadap `receivable_outstanding_derived`.
3. Maintain row dalam transaction yang sama pada allocation/reversal/cancellation; tambahkan rollback/idempotency adversarial tests.
4. Evaluasi ulang index due-date/keyset setelah aggregate view bukan bottleneck dominan.

## Contract correctness

`tests/receivables-open-items-pagination.test.ts` mendokumentasikan: backward compatibility tanpa cursor, traversal complete/non-duplikat/deterministic, malformed cursor/limit -> HTTP 400, dan cap limit 500. `tests/receivables-reminder-integration.test.ts` mendokumentasikan scoped/open-only read sambil mempertahankan visibilitas paid/cancelled untuk revalidation outbox.
