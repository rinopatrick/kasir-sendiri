# 0014 — Exact-money dan conservative control-floor owner decision package

Status: accepted owner direction, 2026-12-07

## Konteks

Setelah browser QA harness dan customer-credit/receivables specification batch masuk `main`, owner menanyakan next step. Orchestrator merekomendasikan owner decision batch sebelum implementation besar berikutnya karena `receivables-core`, exact-money migration, stock opname, dan refund/return semuanya bergantung pada canonical numeric semantics dan approval/control matrix.

Owner bertanya apakah “conservative” berarti tidak production-grade, lalu menyetujui jalur exact-money foundation, receivables-core, refund/return/stock-opname, dan pekerjaan paralel yang aman. Owner juga menegaskan lanes harus memakai pi provider, bukan Devin ACP.

ADR ini mencatat apa yang boleh dianggap owner-approved. Ia tidak mengisi angka, role, atau threshold yang spec sendiri tidak dapat tetapkan secara exact.

## Prinsip production-grade

“Conservative” di sini adalah **control floor production-grade**, bukan feature ceiling dan bukan kualitas rendah. Production-grade berarti exact money/quantity semantics, immutable ledger, reversal-only correction, server-side permission enforcement, audit evidence, idempotency, fail-closed integration, dan browser/runtime verification. Default conservative boleh dilonggarkan hanya melalui owner decision eksplisit yang menyebut scope, actor, threshold, dan residual risk.

## Keputusan owner yang accepted

### 1. Canonical numeric semantics

1. Canonical IDR money minor scale adalah **scale 2 / sen** untuk semua nama dan kontrak `*Minor` baru.
2. Canonical quantity scale adalah **scale 6**.
3. Canonical percent/discount/rate fractional scale adalah **scale 6** kecuali field existing yang sudah memakai basis points dan didokumentasikan eksplisit.
4. Legacy approval/policy values yang berperilaku seperti scale-0/whole-rupiah harus dimigrasikan atau di-version secara eksplisit. Tidak boleh ada factor-100 conversion implisit atau menebak semantics lama.
5. Domain money memakai integer/bigint exact. API/canonical JSON memakai decimal string canonical. SQLite canonical money memakai integer representation yang direncanakan exact-money lane. Tidak boleh ada money `REAL` atau float arithmetic baru.
6. `qty`, percent/rate, dan money adalah semantic types berbeda; tidak boleh saling menggantikan hanya karena sama-sama numeric.

### 2. Receivables-core control floor

Owner menyetujui rekomendasi conservative berikut sebagai baseline implementation `receivables-core`:

- whole-payment reversal masuk V1;
- channel credit internal memakai code `customer_credit` dengan label manusia “Kredit/Piutang” dan bukan uang/drawer tender;
- PIN session tidak default boleh `piutang.payment.create`;
- AR payment/opening menstandarkan `originLocationId` sesuai spec;
- exact minor menjadi primary contract reminder; numeric legacy hanya transitional derived shim bila masih dibutuhkan;
- journal payment backdate hanya melalui narrow accounting guard untuk source receivable payment/reversal yang tervalidasi, bukan endpoint backdating bebas;
- `receivable_reminder_open_items` dimiliki receivables-core sebagai projection exact facts;
- sale cancellation penuh tetap deferred dan diblokir setelah payment; refund/potong piutang tidak diselundupkan ke V1.

### 3. Refund/return control floor

Owner menyetujui baseline conservative V1 berikut:

- scope V1 anchored-to-original-sale only;
- single refund allocation per return document;
- purchase return, deposit customer, potong piutang, dan write-off piutang deferred;
- akun `2300 Utang Refund Pelanggan` serta posting rule slots `sales_return` dan `sales_return_refund_clearing` boleh ditambahkan sesuai spec;
- cashier hanya create/read retur secara default; cash refund, reversal, external-refund verification, dan high-risk decision keys hanya owner/admin berpermission atau approval-backed;
- selama pilot semua cash refund, reversal, dan external claim verification memerlukan approval;
- retur tanpa struk tetap disabled;
- cross-location return dilarang V1;
- reversal retur hanya whole-document; verified external claim blocks reversal; cash reversal diblokir setelah session asal closed;
- generic inventory reversal harus guarded agar tidak memisahkan stok dari refund pada dokumen retur;
- attachment object types boleh direservasi, tetapi upload/aktivasi menunggu attachment lane.

### 4. Stock-opname control floor

Owner menyetujui baseline conservative V1 berikut:

- default count mode `blind`; visible count hanya actor berpermission yang juga punya `inventory.stock.read`;
- recount/second count untuk variance non-zero idealnya actor berbeda; exception staffing kecil harus owner-approved dan ditandai `same_actor_recount`;
- semua posting opname dan reversal adjustment memerlukan approval;
- negative manual adjustment universal approval; positive manual correction threshold zero sampai owner menetapkan angka lain;
- satu active session per location untuk V1;
- conflict movement policy mengikuti conservative spec: sale/purchase/transfer boleh berjalan, standalone adjust/reversal untuk item+location active diblokir, conflict lain fail-closed;
- valuation memakai `count_snapshot_cost`; positive opname tidak boleh explicit cost bebas V1;
- zero-value adjustment tidak membuat journal palsu dan boleh tercatat `not_required_zero_value`;
- cashier tanpa akses default; count/review/post password-session only; admin tidak default post approval/reversal/cost;
- count sheet canonical adalah explicit item list; helper full-location hanya boleh materialize explicit lines bila nanti ditambahkan.

### 5. Sequencing dan paralelisasi

1. Exact-money foundation menjadi prerequisite kontrak untuk receivables-core. Full global migration tidak harus selesai sebelum receivables dimulai, tetapi primitives, canonical contract, compatibility rules, dan scale migration path harus cukup stabil agar receivables tidak membuat representasi paralel.
2. Receivables-core adalah implementation feature besar berikutnya setelah exact-money foundation.
3. Refund/return dan stock opname boleh direncanakan paralel, tetapi implementation runtime/schema tetap serial terhadap receivables/exact-money karena shared SQLite schema dan financial invariants.
4. Browser QA/test harness expansion boleh paralel karena tidak mengubah schema production.
5. Docs-only planning, adversarial review, dan read-only research boleh paralel.
6. Semua lane implementation memakai pi provider dengan model `devin/swe-2.1` dan `thinking=max`; tidak boleh memakai Devin ACP.
7. Migration SQLite/shared schema tetap serial di orchestrator/integration branch; lane tidak boleh menganggap nomor migration lokalnya final.

## Yang tidak otomatis approved

ADR ini tidak membuka atau menyetujui:

- production restore/backup activation gates yang masih terbuka di ADR 0013/readiness final;
- purchase return/supplier payable implementation;
- deposit customer atau write-off piutang;
- retur tanpa struk;
- production migration import UI/cutover execution;
- upload attachment production atau external-byte backup requirement;
- automatic reconciliation provider/bank;
- remote restore atau cloud dependency;
- angka threshold rupiah baru yang tidak disebut eksplisit di spec;
- role grant baru di luar conservative floor di atas.

## Konsekuensi implementation

Implementation lane harus membaca spec sumber dan ADR ini. Bila spec membutuhkan keputusan yang lebih exact daripada baseline di atas, lane harus stop pada owner gate dan tidak mengarang nilai. Setiap migration lane yang dimulai dari main sesudah schema v13 harus memakai nomor berikutnya hanya sebagai lane-local dan orchestrator akan renumber saat integrasi bila ada migration lain yang masuk lebih dulu.
