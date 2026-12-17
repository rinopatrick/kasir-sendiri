# Desain WS-03d — Copy-Forward Execution Engine

Tanggal: 2026-12-17  
Status: **DESIGN ONLY — belum ada implementation authorization**  
Lane sumber: `plan-copy-forward-engine` dari integration commit `3b30058`  
Scope: desain execution engine untuk menyalin subset hot/state/closure dari database legacy production ke shadow target pre-conversion. Dokumen ini bukan izin mengubah `src/`.

---

## 1. Keputusan inti

WS-03d adalah **pre-conversion copy engine**:

```text
production legacy DB
  → read-only snapshot/copy
  → selection + closure workspace
  → shadow target berschema legacy/base yang sama
  → verification + copy-forward boundary evidence
  → EM6 streaming/EM7…EM10 pada shadow target (WS-02, lane terpisah)
  → final exact operational DB
```

Keputusan yang mengikat:

1. **Copy-forward tidak melakukan exact-money conversion.** Engine meng-copy nilai legacy apa adanya ke target ber-schema sama. EM6 streaming tetap tanggung jawab WS-02.
2. **Production target artifact tidak dibuat dengan CTAS polos.** CTAS harness lama hanya alat ukur/prototype. Production memakai target schema nyata dan batched `INSERT SELECT` eksplisit.
3. **Copy-forward tidak menggantikan kontrol R21.** Partition oracle, archive read-only substrate, baseline gate, federated bridge, dan signed boundary manifest milik WS-03b/c/e dan Lane 19. Engine mengkonsumsi boundary/classification output itu dan memproduksi measurement tambahan.
4. **14 hari bukan bukti safety.** 14 hari hanya sizing recommendation. GO tetap tergantung EM6 streaming, executable R21 controls, production histogram, rehearsal copy produksi, rollback drill, dan owner gate.
5. **Source production tidak pernah dimutasi.** Tidak ada tabel/index/pragma write di source production. Semua selection state ada di workspace sidecar; control checkpoint authoritative ada di shadow target.
6. **Tidak ada partial target yang eligible cutover.** Target memiliki status migration-only; hanya artifact pair `(target sqlite + external evidence manifest)` yang berstatus `SEALED` setelah seluruh verification boleh masuk EM6/chain berikutnya.

---

## 2. Evidence yang menjadi dasar

- Produksi sekitar 2,9 juta sales, 10 tahun, 800–4.000 transaksi/hari.
- EM6 monolitik gagal deterministic: `RangeError` pada 100k/250k dan heap OOM fatal pada 500k. Copy-forward tidak menghapus kebutuhan WS-02.
- Satu-satunya chain evidence realistis yang sukses berada sekitar 3k sales; 14 hari pada 800/hari sekitar 11.200 sale documents, sedangkan 30 hari pada 4.000/hari sekitar 120k sale documents dan masuk zona failure lama.
- Fixture ratio yang dipakai untuk sizing, bukan oracle produksi: ±1,73895 movements/sale, 1 payment allocation/sale, 1,05153 journal entries/sale, 5,23793 journal lines/sale, `CORE_ROWS_PER_SALE=10,02841`.
- Estimasi source production dari fixture: ±8,107 GiB, CI95 6,6249–9,5891 GiB. Ini linear projection; distribusi produksi belum terukur.
- Pada skenario fixture 14 hari:
  - 800/hari tanpa closure inflation: ±112.318 core rows, ±201.623 copied rows total;
  - 800/hari dengan closure mean fixture: ±451.974 selected core rows, ±811.340 copied rows total;
  - 4.000/hari dengan closure mean fixture: ±2.259.870 selected core rows, ±4.056.702 copied rows total.
- Angka di atas berasal dari harness CTAS/no-index dan tidak boleh diperlakukan sebagai wall-clock production commitment.
- Cutoff analysis merekomendasikan cutoff awal 14 calendar days sebelum exact UTC `T0` plus full state/reference closure; 30 hari hanya ceiling negosiasi jika histogram dan rehearsal membuktikan aman.
- Oracle wajib R21: purchase `+10`, backdated sale `-4`, valid post-cutoff sale `-2` harus menghasilkan final quantity oracle `4`; regression ke double-count `0` atau gap `8` adalah failure.

---

## 3. Boundary, snapshot, dan ingestion highwater

### 3.1 Istilah

- `T0`: exact UTC cutoff boundary, bukan tanggal lokal toko.
- `H`: final ingestion boundary pada frozen final snapshot.
- `L`: lower boundary/starting snapshot untuk online pre-copy.
- `S_final`: frozen snapshot final yang menjadi satu-satunya authority untuk closeout classification.
- `partition`: salah satu dari `REJECT_QUARANTINED`, `REFERENCE_COPY`, `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `ARCHIVE_ONLY_DETAIL`.

Online pre-copy hanyalah optimisasi staging. Final closeout **wajib** menghitung ulang classification terhadap `S_final` dan final ingestion boundary. Tidak boleh mewarisi classification online tanpa recompute.

### 3.2 Generalized ingestion boundary

Tidak semua tabel append-only memakai integer PK. Karena itu “highwater” tidak boleh hanya `MAX(id)`:

1. Untuk tabel integer/rowid monotonic (`movements`, `payment_allocations`, `audit_events`, cash/opname evidence integer), boundary berupa `(table_name, integer_highwater, count, digest)`.
2. Untuk TEXT primary key (`sale_documents`, journal entries, receivables, returns, approvals, attachments), boundary berupa **membership boundary**: count + canonical digest daftar primary key yang ada pada snapshot. Jika volume besar, digest dihitung streaming terurut PK; key-set tidak disimpan penuh di memory.
3. Untuk mutable current-state masters, boundary bukan append highwater. Final freeze melakukan full refresh/reconcile, bukan delta-only.
4. Boundary manifest mencatat bentuk boundary per table. Implementasi tidak boleh menganggap TEXT id monotonic walau terlihat seperti ULID/UUID waktu.

Delta immutable dilakukan dengan anti-join primary key pada snapshot, bukan asumsi timestamp/ID insertion order.

---

## 4. Arsitektur artifact

### 4.1 Artifact

1. **Archive copy**: byte copy/snapshot production yang disegel oleh substrate Lane 19. Engine hanya membaca; tidak membuatnya menjadi authority baru.
2. **Workspace sidecar SQLite**: selection keys, dependency closure, plan, scan manifests, verification staging, measurement. Bukan runtime overlay dan bukan production authority.
3. **Shadow target SQLite**: database kosong ber-schema sama seperti source base version; migration-only control tables `_cf_*` boleh ada sementara di dalamnya.
4. **Evidence directory**: JSON/JSONL/copy manifests/hash files/chunked measurements. Evidence content-addressed; path bukan identity.
5. **Opening baseline artifacts**: baseline inventory/cost/accounting/open-state yang dihitung sesuai WS-03c. Engine memakai/menyimpan measurement tetapi tidak mendefinisikan ulang ekonomi baseline.

### 4.2 Control plane authoritative

Checkpoint batch authoritative harus commit bersama row-copy batch. Karena itu control tables `_cf_*` berada di **shadow target**, bukan hanya workspace terpisah:

- `_cf_session`: session binding, source schema hash, target migration-load inventory hash, expected final baseline inventory hash, control schema version, snapshot identity, cutoff, classifier version, owner approval reference, status. Hash target tidak boleh memakai satu nama “schema hash” yang ambigu karena triggers memang absent selama load dan direstore sebelum seal.
- `_cf_copy_unit`: table/copy-unit order, selection digest, source count, target count, status.
- `_cf_batch`: unit, ordinal, key range, row count, bytes estimate, row hash, status, transaction token.
- `_cf_final_gate`: hasil FK/integrity/count/hash/economic verification dan status transient `INCOMPLETE|FAILED_CLOSED|GATES_PASSED`. Status `SEALED` bukan flag sqlite; ia hanya valid pada artifact pair setelah `_cf_*` dibersihkan dan manifest eksternal menunjuk content hash target final.

Workspace menyimpan mirror/progress untuk operator, tetapi resume authority adalah `_cf_batch` di target. Semua `_cf_*` wajib diekspor ke evidence lalu dibersihkan sebelum target masuk EM6.

---

## 5. Selection dependency graph

### 5.1 Prinsip graph

Ada dua graph yang berbeda:

1. **FK/copy graph**: parent harus tersedia sebelum child agar trigger dan FK validation masuk akal.
2. **Selection closure graph**: child/live state dapat menarik parent lama ke dalam copy set sebagai `REFERENCE_COPY`.

Selection closure bukan sekadar business-date filter. Membership selalu physical row identity; business date hanya seed. Backdated/out-of-order rows aman karena closure memakai primary key dan foreign key/lineage, bukan tanggal saja.

### 5.2 Graph ringkas

```text
locations/items/customers/payment_channels/banks/auth/accounting masters
  ├─> cash_sessions ─> sale_documents ─> payment_allocations
  │       │                 │                └─> refund_allocations ─> refund_repayment_claims
  │       │                 ├─> sales_return_documents ─> sales_return_lines/reversals
  │       │                 └─> receivable_documents ─> receivable_payment_allocations
  │       └─> receivable_payment_documents ─> receivable_payment_tenders/allocations
  ├─> movements ─> fraud_sale_line_evidence / sales_return_lines / opname interim / inventory adjustments
  ├─> accounting_journal_entries ─> accounting_journal_lines
  │       └─> settlement/opening/receivable/return/refund/cancellation evidence
  ├─> stock_opname_sessions ─> lines ─> observations/interim/adjustments
  ├─> approvals/audit_events ─> fraud policies/findings/reviews dan transactional approval lineage
  └─> attachment_blobs ─> attachments ─> links/events (object refs polymorphic)
```

Reverse/live-state closure yang wajib:

- open/partial receivable → receivable document + sale_ref + allocation/payment/journal lineage; pre-cutoff rows pada chain ini yang mempengaruhi outstanding opening state ber-partition `BASELINE_EFFECT`, bukan `REFERENCE_COPY`;
- payment document reversal → reversal target closure;
- return/refund/claim → original sale + original payment allocation + original/inventory movement;
- active/open cash session → sale/payment/refund rows yang menyebut session itu;
- active opname session → lines/observations/interim movements/adjustments;
- journal `reversal_of`/`correction_of` → target journal closure;
- movement `reversal_of` → original movement closure;
- mandatory FK parent apa pun → parent sebagai `REFERENCE_COPY` bila belum ada.

### 5.3 Selection rules kanonik

Engine harus mengimplementasikan fixpoint closure. Pseudo-model:

```text
seed_hot_rows(T0, H)
seed_open_state(H)              -- open/partial receivable, open cash, active opname, pending/outbox state
seed_reference_tables()         -- masters/config/sequences
repeat
  expand_declared_lineage()     -- sale/payment/receivable/journal/return/opname/fraud/audit/attachments
  expand_mandatory_fk_parents() -- FK schema nyata, bukan hardcoded subset
until no new selected physical row
partition_exactly_once()
reject_unresolved_quarantine()
```

Rules minimal:

1. `sale_documents`: hot `created_at in [T0,H)` plus closure dari receivable, return/refund, payment, journal, attachments/audit lineage.
2. `movements`: hot window plus `ref_id` selected sale/return lineage plus reversal ancestry plus opname/inventory adjustment lineage plus mandatory item/location reference.
3. `payment_allocations`: selected sale atau refund lineage; bukan hanya date window.
4. `accounting_journal_entries`: hot `posted_at` plus `source_type/source_id` lineage ke selected documents plus `reversal_of`/`correction_of` closure plus rows yang direferensikan dokumen lain.
5. `accounting_journal_lines`: semua lines untuk selected journal; tidak pernah partial per journal.
6. `receivable_documents`: hot/open/partial state plus selected sale/opening-balance lineage.
7. `receivable_payment_documents`: hot plus allocation/receivable lineage plus reversal chain.
8. `receivable_payment_allocations`: payment/receivable lineage; total allocation tidak boleh partial dalam satu payment document. Untuk receivable yang selected, seluruh allocation/cancellation lineage historis wajib ikut tanpa mempedulikan business-date window, karena outstanding saat ini adalah `initial_outstanding - net payment allocation - cancellation`. Men-copy receivable lama tanpa pre-cutoff allocation lineage akan meng-overstate outstanding. Pre-cutoff rows yang ikut dalam equation itu ber-partition `BASELINE_EFFECT`; post-`T0` rows tetap `EXACT_ACTIVITY_COPY`.
9. `cash_sessions`: open at `H`, overlap window, atau referenced by selected sale/payment/refund/journal line.
10. `stock_opname_sessions`: active/in window; semua lines/observations/interim untuk selected session.
11. `approvals`: pending/open state plus approval_id lineage dari selected rows.
12. `audit_events`: hot window plus audit references dari approvals/fraud/backup decision lineage yang ikut; old audit sisanya `ARCHIVE_ONLY_DETAIL`.
13. `attachments`: active review/quarantine plus links ke selected object; blob metadata/bytes untuk selected attachment; events/links closure.
14. `fraud_*`: policy/current config plus findings/reviews/evidence yang mereferensikan selected movement/payment/sale atau masih unresolved.
15. `receivable_reminder_*`: recipient/config/scope full; delivery/outbox/runs/snooze hot/pending/invoice-lineage; pairing code tidak ikut default.
16. Rows yang di-copy hanya untuk memenuhi FK dan tidak mempengaruhi opening state/economic equation diberi partition `REFERENCE_COPY`, bukan `EXACT_ACTIVITY_COPY`. Row pre-`T0` yang mempengaruhi opening state tetap `BASELINE_EFFECT` walau juga diperlukan untuk closure.
17. `REFERENCE_COPY` tidak boleh silently override klasifikasi `NO_COPY_ARCHIVE_EVIDENCE`, `NO_COPY_EPHEMERAL`, atau `BOUNDARY_CONFIG_REVIEW`. Bila copied child punya mandatory FK ke tabel/row kelas itu, engine fail-closed untuk owner decision; tidak ada override otomatis demi FK closure.

Malformed/postdated business dates (`not-a-date`, `1970`, `9999`, exact-`T0`, backdated/postdated rows) tetap harus masuk fixture classification oracle. Untuk rows tanpa tanggal valid, engine tidak boleh silent exclude; ia masuk quarantine atau lineage/physical identity class sesuai partition oracle.

### 5.4 Online pre-copy versus final closeout reconciliation

Pre-copy online boleh mengisi shadow target lebih awal, tetapi target itu **belum authoritative** dan masih migration workspace. Karena final closeout wajib recompute terhadap `S_final`, engine harus mendukung tiga bentuk reconcile checkpointed:

1. **Append-only delta**: rows immutable baru pada `S_final` ditambah dengan anti-join primary key/membership boundary.
2. **Mutable full-reference reconcile**: untuk master/current-state yang memang mutable, key set dan column values target dibandingkan full terhadap `S_final`; update/delete/insert dilakukan dalam migration mode. Versioned/immutable reference tables tidak di-update; perbedaan berarti rows baru atau corruption dan fail-closed.
3. **Selection retraction**: rows fact/lineage yang sudah ter-copy online tetapi tidak lagi masuk final selection harus dihapus dari pre-seal target dalam batch checkpointed, atau target dibuat ulang dari clean shadow. Keberadaan rows itu tidak boleh diam-diam dipertahankan sebagai “extra” karena akan merusak partition exactness.

Delete/update ini tidak melanggar immutability production karena terjadi sebelum seal pada artifact migration-only dengan runtime triggers disuppress. Setelah seal, target menjadi input immutable chain dan tidak boleh diubah copy engine. Reconciliation units memakai `_cf_batch` sama seperti copy units; tidak ada bulk delete tanpa checkpoint. Insert/reconcile mengikuti topological parent-before-child, sedangkan retraction/delete mengikuti reverse topological child-before-parent atau satu deferred batch yang memuat seluruh dependent range.

---

## 6. Klasifikasi tabel lengkap

Kelas copy berikut exhaustive untuk 111 user tables pada HEAD.

### 6.1 `FULL_REFERENCE` — copy penuh dan freeze reconcile

`installation_identity`, `locations`, `items`, `customer_types`, `customer_tiers`, `customers`, `customer_contact_persons`, `customer_credit_global_policy`, `customer_credit_policies`, `customer_credit_tier_policies`, `customer_merge_plans`, `customer_merge_members`, `payment_channels`, `banks`, `accounting_accounts`, `accounting_counterparties`, `accounting_posting_rule_sets`, `accounting_posting_rule_lines`, `accounting_channel_custody_versions`, `auth_roles`, `auth_users`, `auth_devices`, `auth_user_roles`, `auth_role_permissions`, `auth_user_permission_overrides`, `auth_user_location_scopes`, `auth_config`, `auth_policy_rules`, `auth_device_enrollments`, `auth_login_throttle`, `receivable_reminder_configs`, `receivable_reminder_recipients`, `receivable_reminder_recipient_locations`, `document_ref_sequences`, `inventory_document_sequences`, `accounting_journal_sequences`.

Rationale: reference/current state kecil/menengah, wajib utuh agar master data, auth/config, credit policy, dan numbering tidak reuse. Final freeze melakukan reconcile full, bukan delta trust.

### 6.2 `BOUNDARY_CONFIG_REVIEW` — copy hanya setelah operator/owner review

`backup_copy_destinations`, `backup_catalog_configs`, `backup_scheduler_state`, `backup_key_epochs`.

Rationale: konfigurasi backup mungkin harus melanjutkan proteksi pasca-cutover, tetapi key reuse/custody decision bukan keputusan teknis default. Copy dibatasi rows active/non-retired yang ditandatangani operator; evidence historis tetap archive-only. Jika owner memilih rotasi key total, rows ini boleh tidak copy dan konfigurasi baru dibuat pasca-cutover.

### 6.3 `SELECT_FACT` — hot window + state/lineage closure

`accounting_drawer_variance_decisions`, `accounting_journal_entries`, `accounting_journal_lines`, `accounting_opening_balance_batches`, `accounting_opening_balance_lines`, `accounting_settlement_evidence`, `approvals`, `cash_sessions`, `inventory_adjustment_reversals`, `inventory_adjustments`, `movements`, `payment_allocations`, `posting_requests`, `receivable_document_cancellations`, `receivable_documents`, `receivable_payment_allocations`, `receivable_payment_documents`, `receivable_payment_tenders`, `refund_allocations`, `refund_repayment_claims`, `sale_documents`, `sales_return_documents`, `sales_return_lines`, `sales_return_reversals`, `stock_opname_count_observations`, `stock_opname_interim_movements`, `stock_opname_lines`, `stock_opname_sessions`, `fraud_sale_line_evidence`, `fraud_sale_payment_evidence`.

### 6.4 `SELECT_LINEAGE` — evidence operational/historis yang ikut hanya bila hot/unresolved/terhubung

`attachment_blobs`, `attachment_events`, `attachment_links`, `attachments`, `audit_events`, `customer_credit_evaluations`, `customer_manual_hold_events`, `fraud_finding_reviews`, `fraud_finding_reviews_quarantine`, `fraud_finding_sources`, `fraud_findings`, `fraud_policy_active`, `fraud_policy_versions`, `fraud_scan_runs`, `receivable_followups`, `receivable_reminder_deliveries`, `receivable_reminder_outbox_items`, `receivable_reminder_runs`, `receivable_reminder_snoozes`.

### 6.5 `DERIVED_REBUILD` — jangan copy sebagai authority

`stock_balance_projection`, `receivable_outstanding_projection`, `fraud_checkpoints`.

Rationale: projections/checkpoints harus dibangun ulang secara deterministic. `stock_balance_projection` tidak boleh hanya menjumlah copied hot movements karena gerakan pre-cutoff sengaja tidak ikut; ia harus di-seed dari opening quantity baseline pada `T0` lalu menerapkan hot copied movements. `movement_highwater_id` harus highwater processing deterministic (maksimum movement source yang sudah direpresentasikan baseline/copy sesuai boundary), bukan `0` atau wall-clock-dependent value. `receivable_outstanding_projection` dibangun dari copied receivable facts/state closure, termasuk full allocation/cancellation lineage historis untuk receivable selected. `fraud_checkpoints` tidak copy mentah: highwater per input table di-clamp maksimum ke final ingestion boundary tanpa pernah memajukan checkpoint melewati evidence scan yang benar-benar ada; `last_successful_scan_run_id` direbind ke copied scan run atau `NULL` dengan evidence; `non_integer_checkpoint_json` direconcile terhadap membership boundary. Checkpoint tidak boleh dimajukan ke `H` hanya karena archive sengaja tidak di-copy.

`updated_at` pada derived rows tidak boleh wall clock rebuild. Gunakan deterministic boundary timestamp `H` atau value canonical yang ditetapkan plan digest; wall clock aktual hanya masuk evidence metadata. Perbandingan dengan source projection memakai semantic fields (`qty`, highwater/equation, allocation/outstanding/status), bukan timestamp trigger yang memang nondeterministic. Source projection boleh dibandingkan sebagai oracle/evidence tetapi tidak menjadi row authority. Ini juga menghindari double-apply trigger projection.

### 6.6 `NO_COPY_ARCHIVE_EVIDENCE` — tetap archive-only

`backup_catalog_anchors`, `backup_copies`, `backup_copy_packages`, `backup_custody_events`, `backup_inventory`, `backup_key_custody_attestations`, `backup_payload_protection`, `backup_protected_verifications`, `backup_restore_drill_runs`, `backup_scheduler_runs`, `backup_staleness_events`, `backup_verifications`, `continuity_markers`, `first_trusted_device_ceremonies`, `restore_continuity_states`, `restore_incarnations`, `restore_security_evidence`.

Rationale: chain backup/restore lama adalah evidence, bukan state yang boleh menyamar sebagai chain baru. Target memulai backup genesis baru; terminal archive hash menghubungkan continuity.

### 6.7 `NO_COPY_EPHEMERAL` — tidak copy default

`auth_sessions`, `receivable_reminder_pairing_codes`.

Rationale: force re-auth adalah posture aman; pairing code one-time tidak boleh dipindah sebagai secret live. Bila owner meminta continuity sessions/pairing, itu exception eksplisit di luar desain ini dengan risk acceptance tertulis.

---

## 7. Topological copy order

### 7.1 Sumber order

Order tidak boleh hardcoded manual tanpa validasi schema. Implementation menghitung dependency graph dari `PRAGMA foreign_key_list` pada source/target, mengabaikan self-edge untuk sort level, lalu fail-closed bila menemukan cycle lintas tabel. Self-referencing tables wajib mendapatkan intra-table topological `copy_sequence` parent-before-child di workspace; bila self-edge membentuk cycle atau ordering tidak dapat dibuktikan, engine fail-closed. Controlled FK deferment hanya menutup ordering di dalam satu batch, bukan pengganti topological sequence lintas batch.

Skeleton topological level pada HEAD adalah:

```text
L0 roots:
accounting_accounts, accounting_counterparties, accounting_journal_sequences,
accounting_posting_rule_sets, attachment_blobs, audit_events, auth_login_throttle,
auth_roles, auth_users, backup_catalog_configs, backup_copy_destinations,
backup_inventory, backup_key_epochs, backup_scheduler_state, banks, customer_tiers,
customer_types, fraud_finding_reviews_quarantine, installation_identity, items,
locations, payment_channels, posting_requests

L1:
accounting_channel_custody_versions, accounting_journal_entries,
accounting_posting_rule_lines, approvals, attachments, auth_config, auth_devices,
auth_policy_rules, auth_role_permissions, auth_user_location_scopes,
auth_user_permission_overrides, auth_user_roles, backup_catalog_anchors,
backup_copies, backup_copy_packages, backup_key_custody_attestations,
backup_payload_protection, backup_restore_drill_runs, backup_scheduler_runs,
cash_sessions, customer_credit_global_policy, customer_credit_tier_policies,
customers, document_ref_sequences, fraud_policy_versions,
inventory_document_sequences, movements, receivable_followups,
receivable_reminder_configs, receivable_reminder_recipients,
receivable_reminder_runs, receivable_reminder_snoozes, restore_incarnations,
stock_balance_projection, stock_opname_sessions

L2:
accounting_drawer_variance_decisions, accounting_journal_lines,
accounting_opening_balance_batches, accounting_settlement_evidence,
attachment_events, attachment_links, auth_device_enrollments, auth_sessions,
backup_custody_events, backup_protected_verifications, backup_staleness_events,
backup_verifications, continuity_markers, customer_contact_persons,
customer_credit_evaluations, customer_credit_policies, customer_manual_hold_events,
customer_merge_plans, fraud_policy_active, fraud_scan_runs,
receivable_payment_documents, receivable_reminder_deliveries,
receivable_reminder_pairing_codes, receivable_reminder_recipient_locations,
restore_continuity_states, restore_security_evidence, sale_documents,
stock_opname_lines

L3:
accounting_opening_balance_lines, customer_merge_members,
first_trusted_device_ceremonies, fraud_checkpoints, fraud_findings,
fraud_sale_line_evidence, inventory_adjustments, payment_allocations,
receivable_documents, receivable_payment_tenders,
receivable_reminder_outbox_items, sales_return_documents,
stock_opname_count_observations, stock_opname_interim_movements

L4:
fraud_finding_reviews, fraud_finding_sources, fraud_sale_payment_evidence,
inventory_adjustment_reversals, receivable_document_cancellations,
receivable_outstanding_projection, receivable_payment_allocations,
refund_allocations, sales_return_lines, sales_return_reversals

L5:
refund_repayment_claims
```

Aturan pemakaian skeleton:

1. No-copy nodes di-skip, tetapi tidak boleh menurunkan level dependen.
2. `DERIVED_REBUILD` tidak copy pada level aslinya; rebuild terjadi setelah seluruh fact input selesai.
3. Dalam satu level, order default lexicographic kecuali dependency intra-level eksplisit mengharuskan order lain.
4. `accounting_accounts`, `customers`, `movements`, `accounting_journal_entries`, `receivable_payment_documents`, drawer decisions, dan fraud reviews memiliki self-reference. Engine wajib membangun `copy_sequence` parent-before-child; bila sequence tidak dapat dibuktikan acyclic/total untuk selected rows, engine fail-closed. Final `PRAGMA foreign_key_check` adalah gate tambahan, bukan pengganti ordering.
5. FK enforcement tetap `ON` selama copy. `PRAGMA defer_foreign_keys=ON` hanya boleh scoped dalam satu batch transaction untuk ordering valid yang parent/child-nya berada dalam transaction itu; ia tidak menyelesaikan parent yang datang di batch berikutnya. Jika SQLite/build tidak mendukung semantics itu untuk kasus nyata, lane implementation harus STOP dan meminta owner approval untuk mode FK-off terkontrol; tidak boleh diam-diam fallback.

### 7.2 Copy waves operasional

Topological levels dipetakan menjadi waves yang dapat diawasi:

1. **W0 init/binding**: preflight, target schema init, `_cf_*` init, snapshot attach.
2. **W1 reference/identity**: `FULL_REFERENCE`, config review, sequences.
3. **W2 selected roots**: approvals/audit/attachment roots dan cash/movement/opname roots.
4. **W3 sales/accounting facts**: journals/lines, sales, payment allocations, opening balances, settlement/drawer facts.
5. **W4 receivables/returns/refunds**: documents, tenders, allocations, cancellations, returns, refunds, claims.
6. **W5 inventory/opname**: adjustments/reversals, opname lines/observations/interim.
7. **W6 fraud/reminder/customer evidence lineage**.
8. **W7 attachments/audit lineage tail**.
9. **W8 derived rebuild**: stock/receivable projections, fraud checkpoints boundary-aware.
10. **W9 baseline + verification + seal**.

Waves hanya operator checkpointing; ordering authority tetap graph level.

---

## 8. Temporary indexes

### 8.1 Larangan mutation source

Engine tidak boleh `CREATE INDEX`, `CREATE TABLE`, `VACUUM`, `ANALYZE` write, atau DDL apa pun pada production source. Source dibuka read-only/immutable atau dari snapshot copy.

### 8.2 Workspace temp indexes wajib

Selection tables di workspace memakai `temp` schema dan index explicit, misalnya:

- `selected_objects(table_name, object_key)` unique;
- index `(table_name, object_key)` untuk anti-join;
- `selected_sales(ref_id)`;
- `selected_journal_entries(id)`;
- `selected_receivables(id)`;
- `selected_payment_documents(id)`;
- `selected_movements(id)`;
- `selected_attachments(id)`;
- FK-parent work queue `(child_table, child_key, parent_table, parent_key)`.

Index dibuat sebelum closure fixpoint besar dan dianalisis di workspace, bukan source. Query plans untuk hot tables wajib direkam dalam evidence.

### 8.3 Source indexes yang sudah ada

HEAD sudah memiliki index penting: `movements_created_at_idx`, `movements_ref_idx`, `payment_allocations_sale_idx`, `accounting_journal_posted_at_idx`, `accounting_journal_source_idx`, `sales_return_documents_created_idx`, `sales_return_documents_sale_idx`, berbagai receivable/customer indexes, attachment object index, audit object/actor/action indexes.

Tetapi `sale_documents.created_at` tidak punya index pada HEAD. Karena tidak boleh memutasi source, first hot scan boleh sequential sekali; hasilnya materialized ke `selected_sales` dan semua closure berikut memakai workspace index. Tidak boleh mengulang full scan untuk setiap dependency.

### 8.4 Target indexes

V1 tidak drop/recreate production indexes target. Alasan:

- target schema harus tetap schema-equivalent selama copy;
- drop/recreate menciptakan crash window dengan schema berbeda;
- kebutuhan belum terbukti oleh rehearsal index-real.

Jika rehearsal membuktikan index maintenance bottleneck, perubahan itu harus menjadi desain terpisah dengan schema-equivalence proof, owner gate, dan crash recovery. Bukan opsi implementation biasa.

---

## 9. CTAS versus batched `INSERT SELECT`

### 9.1 Keputusan

| Teknik | Status untuk production | Alasan |
|---|---|---|
| `CREATE TABLE out.x AS SELECT` | **hanya harness/prototype/scratch** | kehilangan PK, FK, UNIQUE, CHECK, defaults, triggers, index, dan kadang afinitas/schema exactness |
| Batched `INSERT INTO target (...) SELECT ... FROM source ...` | **wajib untuk production** | schema nyata, constraint aktif, batch bounded, checkpointable, deterministic |
| Row-by-row JS `.all()` + insert | **dilarang untuk large facts** | memory unbounded / overhead tinggi / melanggar batas heap |
| Export CSV/JSON intermediate untuk core copy | **dilarang** | menambah type-roundtrip dan disk tanpa kebutuhan |

Harness lama di `ops/archive-cutoff-rehearsal-2026-12` memakai CTAS dan bahkan meng-copy projections. Itu valid sebagai volume probe, bukan template artifact production.

### 9.2 Bentuk batch SQL

```sql
INSERT INTO target_table(col1, col2, ..., colN)
SELECT col1, col2, ..., colN
FROM source_selection_view
WHERE object_key > ?last_key
ORDER BY object_key
LIMIT ?batch_size;
```

Ketentuan:

1. Column list dibuat dari schema introspection dan dipin ke schema hash; tidak ada `SELECT *` production.
2. Batch keyset memakai primary key canonical untuk tabel tanpa self-reference. Composite keys memakai tuple comparison atau materialized ordered key table.
3. Untuk text IDs, ordering PK cukup untuk determinisme, bukan asumsi insertion order. Untuk self-referencing tables (`movements`, `accounting_journal_entries`, `receivable_payment_documents`, customers/accounts/drawer/fraud review self-links), workspace memberi `copy_sequence` topological intra-table parent-before-child; batching memakai sequence itu, bukan PK keyset mentah, agar FK parent tidak datang di batch berikutnya.
4. Batch size punya dua batas: row cap dan estimated byte cap. Nilai awal engineering: 5.000–25.000 rows atau 32–128 MiB SQL payload per batch, lalu dikalibrasi rehearsal. Nilai final wajib preflight evidence, bukan hardcoded dogma.
5. Satu batch = satu target transaction yang juga menulis `_cf_batch`.
6. Attachment file bytes berada di luar row SQLite bila `storage_key` menunjuk file; copy file memakai streaming filesystem chunks + SHA-256, bukan `readFileSync` penuh.

---

## 10. Trigger, projections, FK preservation/remapping

### 10.1 Trigger posture

Schema HEAD hasil introspeksi memiliki **124 DML triggers**: 57 update, 52 delete, dan 15 insert. Inventory implementation harus schema-derived, tetapi klasifikasi exact pada HEAD adalah:

1. **Update/delete enforcement triggers** — 109 triggers update/delete. Mayoritas immutable guards; subset juga lineage/transition enforcement seperti fraud policy/update guards. Insert-only copy tidak mengeksekusinya, tetapi final reconcile update/delete pre-seal akan terhalang atau divalidasi oleh runtime semantics yang tidak sesuai untuk migration bila triggers aktif.
2. **Projection after-insert triggers** — 4 triggers: `movements_stock_balance_projection_after_insert`, `receivable_documents_outstanding_projection_after_insert`, `receivable_allocations_outstanding_projection_after_insert`, `receivable_cancellations_outstanding_projection_after_insert`. Ini berbahaya karena hot copy bukan full movement history dan karena `updated_at` trigger memakai wall clock sehingga tidak deterministic.
3. **Projection consistency guards** — 2 triggers: `receivable_allocations_outstanding_projection_guard` dan `receivable_cancellations_outstanding_projection_guard`. Guard ini menolak insert bila projection tidak konsisten pada saat itu; ordering bulk copy historis tidak boleh bergantung pada projection transient.
4. **Runtime insert-validation/lineage triggers** — 9 triggers: `movements_bundle_out_transformation_required`, `sales_return_lines_anchor_validate`, `receivable_allocations_validate_insert`, `receivable_allocations_guard_amounts`, `receivable_payment_reversal_target_validate`, `receivable_tenders_validate_insert`, `receivable_cancellation_validate_insert`, `fraud_finding_reviews_lineage_insert`, dan `fraud_policy_active_lineage_insert`. Trigger-trigger ini menegakkan invariant untuk write runtime sekarang, bukan migration copy historis. Contoh konkret: trigger bundle_out saat ini selalu abort insertion baru; copy historis `bundle_out` akan gagal walau row itu valid sebagai evidence lama.

Karena SQLite tidak punya selective `DISABLE TRIGGER` yang portable dan aman, production design memakai **migration-load schema posture**:

1. target shadow dibuat dengan tables/indexes/views/constraints base yang sama tetapi **tanpa DML triggers** selama bulk copy/reconcile;
2. target harus benar-benar zero-row sebelum copy pertama. Migration chain HEAD mengandung seed/reference DML; initializer harus memakai schema-only DDL reconstruction atau men-scrub seed rows reverse-topological sebelum session binding. Scrub/exclusion manifest wajib masuk evidence. `INSERT OR REPLACE`, `INSERT OR IGNORE`, atau merge diam-diam terhadap seed rows dilarang karena merusak value-preservation proof;
3. copy/reconcile insert/update/delete pre-seal terjadi dalam migration mode;
4. historical rows di-copy apa adanya; engine tidak menjalankan current-runtime write validation sebagai syarat copy;
5. verifier menjalankan invariant historis/lineage secara eksplisit dan memisahkan valid legacy state dari corruption/quarantine;
6. derived projections dibangun deterministic setelah facts complete — stock projection di-seed opening baseline lalu hot movements, receivable projection dari copied receivable facts;
7. seluruh trigger DDL final dibuat ulang persis sesuai schema baseline sebelum seal;
8. trigger/index/schema inventory hash final harus identical dengan expected baseline. Menghapus/merename trigger secara ad hoc tanpa inventory hash tidak boleh.

Konsekuensi penting: copy executor tidak boleh bergantung pada side effect trigger untuk correctness. Semua derived state harus reproducible dari baseline+copied facts, dan semua validation yang disuppress selama load harus punya verifier counterpart atau quarantine.

### 10.2 FK preservation

V1 **tidak remap primary/foreign keys**. Semua IDs ditransfer byte/value-identical. Alasan:

- immutable evidence, journal/source references, attachment links, audit object refs, dan hash payload mengandung ID asli;
- remap akan merusak auditability dan memerlukan rewrite payload JSON/hash semantics;
- target awal kosong, sehingga collision tidak diharapkan.

Remapping hanya diperbolehkan untuk multi-source merge masa depan, bukan migration production ini. Jika collision/duplicate impossible assumption ternyata salah, engine fail-closed; tidak auto-remap.

### 10.3 FK validation

`PRAGMA foreign_key_check` final wajib zero violations untuk seluruh rows copied. Tidak ada “expected broken FK” pada schema-enforced references. Bila FK menunjuk archive row, closure oracle wajib menarik parent sebagai `REFERENCE_COPY`. Polymorphic references (`audit_events.object_*`, `attachment_links.object_*`, journal `source_type/source_id`) tidak divalidasi SQLite; engine memvalidasinya lewat explicit lineage manifest dan boleh membiarkannya archive-only dengan class yang benar.

### 10.4 Global uniqueness/idempotency

Selective copy menciptakan risiko besar: UNIQUE constraints target hanya melihat rows yang ikut, sehingga idempotency key/document number lama yang tidak ikut dapat dipakai ulang. Engine wajib membangun logical `copyforward_idempotency_registry` minimal berisi:

```text
table_name, key_kind, key_value, source_partition, source_row_key, source_row_hash
```

Registry mencakup seluruh source untuk unique operational keys, termasuk rows `ARCHIVE_ONLY_DETAIL`: idempotency keys sales/movements/payment/cash/journals/receivables/returns/opname/posting requests/attachments, document/journal/payment/ref numbers, attachment `storage_key`/link/event idempotency keys, SKU/barcode bila unique constraints/runtime menganggap unik, dan numbering sequences.

Placement harus tegas: registry dibangun streaming di **workspace/evidence artifact**, bukan application table baru di shadow target pre-conversion, agar final baseline schema hash tetap exact. Registry diekspor content-addressed dan menjadi input boundary untuk EM6/final migration/runtime integration. Jika final operational DB memerlukan tabel enforcement baru, pembuatan tabel itu adalah migration/runtime integration step yang owner-authorized di luar artifact pre-conversion WS-03d. Runtime pasca-cutover harus memeriksa registry sebelum menerima key baru. Jika integration runtime itu belum ada, copy-forward belum production GO.

Registry tidak menyimpan payload besar; `posting_requests.result_json` lama tetap archive-only bila tidak selected. Pembuatannya streaming/bounded-memory dan bytes-nya masuk workspace/evidence disk preflight.

Risiko reuse juga berlaku untuk **integer/rowid primary keys**, bukan hanya business idempotency keys. Selective copy dapat membuat `MAX(pk)` target lebih rendah daripada source karena rows archive-only berada di tail; SQLite/runtime kemudian dapat mengalokasikan ulang ID yang sudah dipakai archive. Engine wajib mengekspor `copyforward_key_highwater_manifest` untuk setiap tabel integer-monotonic: table/pk columns, source highwater pada `H`, copied max key, boundary digest, dan apakah tail archive-only ada. Manifest ini bagian dari generalized ingestion boundary dan runtime/final migration wajib membuktikan enforcement sebelum operational cutover (misalnya sequence/highwater control atau runtime allocator gate yang owner-approved). Tidak ada runtime write pada sealed pre-conversion target; artifact itu hanya input EM6. Jika enforcement highwater belum ada, copy-forward belum production GO.

---

## 11. Checkpoint/resume dan crash atomicity

### 11.1 Session binding

`_cf_session` mem-bind:

- source snapshot identity/content digest dan boundary identity;
- target migration-load inventory hash, expected final baseline inventory hash, control schema version, dan application/schema version;
- cutoff `T0`, timezone/UTC representation, selection algorithm version;
- partition oracle version/hash;
- copy plan digest, dependency graph digest, git commit/build hash;
- owner approval/copy-handling evidence reference.

Resume dengan mismatch apa pun fail-closed. Tidak ada auto-delete atau auto-continue setelah source mutation.

### 11.2 Batch atomicity

Setiap batch:

1. hitung key range deterministic dari snapshot/selection;
2. `BEGIN IMMEDIATE` pada target;
3. stream-scan rows source pada key range itu satu row at a time untuk count + canonical batch digest; ini double-scan kecil per batch, bukan `.all()` atau array batch di Node;
4. `INSERT SELECT` batch pada key range yang sama;
5. cocokkan `changes()`/count insert dengan scan count;
6. insert/update `_cf_batch` dalam transaction sama;
7. `COMMIT`.

Digest batch adalah digest source-canonical untuk rows yang seharusnya tercopy; full target/source comparison pada section 12 tetap wajib karena batch digest saja tidak membuktikan SQLite type/affinity roundtrip. Attachment bytes memakai streaming file hash terpisah. Bila double-scan cost terbukti terlalu besar, implementation boleh mengusulkan SQL-level digest extension, tetapi harus tetap membuktikan canonicalization type-stable dan bounded-memory; tidak boleh menurunkan verification menjadi count-only.

Crash sebelum commit menyebabkan rollback seluruh batch. Crash setelah commit sudah punya checkpoint. Resume mulai pada ordinal/key checkpoint terakhir; tidak scan/copy ulang dari nol.

Seluruh copy tidak dibungkus satu transaction raksasa karena WAL/disk explosion. Atomicity semantic diberikan oleh status migration-only: target default `INCOMPLETE` dan tidak eligible. Setelah verification pass, status `SEALED` diterbitkan sebagai artifact-pair manifest eksternal sesuai finalization sequence; tidak ada target partial yang dapat menjadi eligible hanya karena file SQLite ada.

### 11.3 Finalization atomicity

Finalization sequence:

1. semua copy/reconcile units complete;
2. derived rebuild baseline-aware complete;
3. verification queries full selesai;
4. trigger DDL final direstore dan inventory hash diverifikasi;
5. `_cf_final_gate` ditulis dalam transaction final sebagai transient control evidence;
6. checkpoint/WAL dimitigate sesuai runbook;
7. `_cf_*` control evidence diekspor dan diverifikasi;
8. `_cf_*` objects dibersihkan, lalu schema hash final dibuktikan;
9. evidence manifest final ditulis/di-hash/ditandatangani sesuai boundary substrate.

`SEALED` adalah status **artifact pair** `(shadow target sqlite + external evidence manifest)`, bukan hanya flag dalam sqlite. Karena `_cf_*` transient dibersihkan, file target tanpa evidence manifest tidak pernah eligible. Manifest harus menunjuk content hash target setelah cleanup/checkpoint/close dan seluruh gate results. Setelah hash final diambil, write/checkpoint apa pun pada file itu meng-invalidasi manifest dan memaksa re-verification/reseal. Jika final verification gagal, artifact pair `FAILED_CLOSED`; tidak boleh diperbaiki manual di tempat. Perbaikan dilakukan dengan mengubah selection/plan/correction artifact dan rerun deterministic.

### 11.4 Kill/resume matrix minimum

Implementation harus menguji kill pada:

- sebelum selection selesai;
- selama closure fixpoint;
- mid-batch sebelum commit;
- setelah batch commit sebelum checkpoint mirror workspace (target checkpoint harus sudah ada);
- selama derived rebuild;
- selama FK/integrity verification;
- sebelum/dalam/sesudah final seal;
- repeated resume dua kali berturut-turut.

---

## 12. Verification counts, hashes, dan economic invariants

Verification production wajib full untuk copied set; sampling hanya debugging tambahan, bukan gate utama.

### 12.1 Structural verification

1. Row counts per table per partition: `selected_source == copied_target == verification_scan`.
2. Canonical row hash per table, ordered primary key, membandingkan source-selected rows dengan target rows. Canonicalization harus type-stable untuk INTEGER/BigInt, REAL legacy, TEXT, NULL, BLOB.
3. `PRAGMA foreign_key_check` zero.
4. `PRAGMA integrity_check` zero/error-free.
5. Schema hash/trigger/index inventory sesuai expected target baseline setelah cleanup `_cf_*`.
6. Tidak ada duplicate/gap batch ordinal; batch hashes chain ke table hash.
7. Selection disjointness/completeness: setiap fact row source masuk tepat satu partition.

### 12.2 Economic/conservation verification

1. Quantity conservation: `BASELINE_EFFECT + hot EXACT_ACTIVITY_COPY` mereproduksi full quantity untuk item/location oracle. Oracle `+10/-4/-2 => 4` wajib.
2. Cost conservation: opening moving-average numerator/denominator + hot costed movements = full cost evidence, dengan mismatch fail-closed.
3. Journal conservation: debit/credit balance per selected journal; total debit/credit conservation untuk partition boundaries yang didefinisikan R21.
4. Receivable conservation: initial outstanding + allocation/cancellation transitions yang terklasifikasi `BASELINE_EFFECT`/`EXACT_ACTIVITY_COPY` konsisten exactly-once; tidak ada allocation yatim, payment partial, atau pre-cutoff payment yang diam-diam diperlakukan sebagai `REFERENCE_COPY` non-ekonomis.
5. Inventory/return/opname lineage: return lines menunjuk original/inventory movement closure yang benar; opname adjustments dan interim movement tidak double-count.
6. Reference closure tidak boleh menjadi aktivitas ekonomi kedua. `REFERENCE_COPY` hanya referential, tidak dihitung ulang dalam baseline/hot aggregation.
7. Crossing/full report equivalence adalah tanggung jawab federated bridge WS-03e; engine hanya menjamin row evidence yang diperlukan bridge tersedia.

### 12.3 Hash/evidence rules

- Hash artifact file tidak cukup; harus ada machine-checkable row/count/equation evidence.
- Boolean self-assertion tidak diterima. Verifier menghitung ulang independent sebelum signature verification.
- Hash canonical harus streaming. Tidak ada object/array besar di memory.
- Evidence manifest memakai content-addressed identities dan menyatakan copy-only/non-production-mutation label.

---

## 13. Disk dan memory bounds

### 13.1 Memory

Invariant utama: memory **tidak tumbuh linear dengan jumlah rows**. Batas implementation awal yang harus ditegakkan: `--max-old-space-size=512` atau lebih ketat, kecuali rehearsal evidence dan owner menetapkan budget lain. Yang dilarang:

- `.all()` tak terbatas pada fact tables;
- `Map`/`Set` seluruh rows/keys fact tables;
- canonical JSON string seukuran table/report;
- array batch besar di Node; batching harus terjadi di SQL engine;
- file attachment dibaca penuh ke memory.

Memory metrics wajib per phase: selection, closure, per-table copy, rebuild, verification, hash, final seal. RSS/heap external/arrayBuffers dicatat.

### 13.2 Disk

Preflight memakai formula:

```text
required_free =
  archive_or_snapshot_bytes
  + target_peak_bytes
  + target_wal_peak_bytes
  + workspace_bytes
  + evidence_bytes
  + attachment_copy_bytes
  + safety_margin
```

`target_peak_bytes` dan WAL diukur pada rehearsal; tidak boleh hanya estimasi fixture. Safety margin minimum engineering 25% dari subtotal, dengan hard minimum yang owner setujui setelah measuring production copy. Engine memonitor free space per batch dan fail-closed sebelum disk penuh.

Estimasi awal source ±8,1 GiB bukan budget. Preflight harus mengukur aktual. Karena target hot dapat mencapai jutaan rows pada skenario closure buruk, index/WAL workspace bisa signifikan; tidak boleh menganggap target selalu kecil.

### 13.3 WAL/checkpoint

- Batch transactions kecil membatasi WAL per batch.
- Checkpoint target dilakukan pada wave boundary, bukan dalam batch hot loop.
- Long read transaction ke live source tidak boleh dipertahankan selama online copy karena dapat mem-pin WAL; gunakan snapshot/copy konsisten.
- Final checkpoint/truncate hanya pada shadow target sesuai runbook, tidak pada source production.

---

## 14. Production path-length dan environment preflight

Preflight wajib fail-closed bila salah satu gagal:

1. Repo/worktree/artifact root benar dan bukan path mismatch/office artifact.
2. Semua absolute path canonicalized; tidak ada symlink/junction ambiguity yang tidak terdokumentasi.
3. Uji create/write/read/rename/delete probe pada root runtime, target, workspace, evidence, dan attachment root.
4. Hitung worst-case full path untuk file SQLite, `-wal`, `-shm`, temp rename, evidence chunk, dan deepest attachment `storage_key`.
5. Pada Windows, full path probe harus `<240` karakter kecuali long-path mode terbukti aktif end-to-end untuk Node/sqlite/filesystem operations. Jangan mengandalkan `\\?\` tanpa test aktual.
6. Gunakan root pendek seperti `D:\ks-mig` untuk production rehearsal bila perlu. Historical dry-run hanya membuktikan probe 210 chars `<240` pada fixture, bukan production.
7. Uji filesystem case sensitivity/Unicode normalization bila storage keys mengandung nama file user.
8. Uji permission/ownership/encryption-at-rest/copy-handling sesuai owner decision.

Production data preflight juga wajib memuat:

- histogram sales per business date aktual;
- rolling volumes 7/14/30/62/90/395 hari;
- open/partial receivables by age/amount/customer/location;
- unresolved clearing lots;
- returnable/refundable sale references;
- open cash sessions;
- active opname sessions;
- reference-closure inflation estimate;
- inventory movement histogram per item/location;
- age/cost-affecting movement distribution;
- depleted-item behavior;
- costed quantity/cost sums at exact `T0`;
- payment channel/bank/cash session anomalies;
- attachment byte distribution dan missing/blob quarantine counts;
- malformed/postdated/exact-boundary date counts.

---

## 15. Rollback dan cleanup

### 15.1 Rollback sebelum cutover

Source production tidak ditulis. Rollback adalah stop engine, quarantine/hapus shadow target sesuai data-copy policy, dan lanjutkan operasi pada source. Archive/copy evidence tetap dipertahankan sesuai retention owner.

### 15.2 Rollback setelah cutover

Setelah exact target cutover, rollback **restore-only** ke terminal protected backup/archive sesuai WS-05. Tidak ada merge otomatis writes baru ke database lama. Writes pasca-cutover masuk quarantine/replay procedure yang owner-approved. Engine tidak boleh mengklaim reversible migration.

### 15.3 Cleanup

Sebelum target masuk EM6:

1. export `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate` ke evidence;
2. drop migration-only `_cf_*` objects dari target;
3. verify trigger/index/schema inventory final;
4. run final FK/integrity/schema hash;
5. checkpoint shadow target sesuai runbook;
6. bersihkan workspace/temp artifact yang tidak masuk retention;
7. copy produksi/disposable copies dienkripsi, access-list dicatat, destruction/retention evidence ditandatangani owner.

Archive read-only tidak pernah dihapus oleh cleanup.

---

## 16. Failure modes dan stop conditions

Engine harus STOP/fail-closed, bukan lanjut best-effort, bila:

1. partition oracle menghasilkan unresolved quarantine apa pun;
2. closure fixpoint tidak konvergen atau memakai fallback heuristic;
3. schema hash/source binding berubah;
4. FK parent mandatory tidak dapat di-copy;
5. unique/idempotency registry tidak lengkap;
6. batch hash/count mismatch;
7. disk/memory/path preflight gagal;
8. projection rebuild mismatch source/evidence;
9. conservation oracle gagal;
10. archive substrate/read-only verification belum executable;
11. EM6 streaming belum lulus acceptance WS-02;
12. owner approval/copy-handling authority tidak lengkap.

---

## 17. Test dan acceptance design

Minimum implementation test nanti:

1. Dependency graph derived dari schema HEAD; semua 111 tables terklasifikasi tepat satu kali.
2. Topological order acyclic lintas table; self-reference handling terbukti.
3. Selection closure fixtures: backdated sale, postdated rows, exact-`T0`, malformed `not-a-date`, `1970`, `9999`, open receivable, reversal chains, opname active, return/refund lineage.
4. Oracle inventory `+10/-4/-2 => 4`.
5. Partition disjointness/completeness/no-double-representation.
6. CTAS guard: production code path tidak memakai CTAS untuk target tables.
7. Batched copy deterministic repeat hash.
8. Kill/resume matrix pada section 11.4.
9. FK/integrity zero; lineage polymorphic manifest validated.
10. Memory bounded pada 100k/250k/500k/1M fixtures setelah integration dengan WS-02 fixtures.
11. Disk/WAL measurement dan path-length probe Windows.
12. Rollback/discard pre-cutover dan evidence cleanup.
13. Full production-copy rehearsal zero mismatch atau fail-closed explanation.

Acceptance design ini tidak berarti GO production. Itu hanya gate WS-03d.

---

## 18. Boundary tegas dengan workstream lain

- **WS-01/lane 11**: cost semantics dan owner-correction artifact. WS-03d tidak memperbaiki cost semantics.
- **WS-02/Lane 18**: streaming EM6, digest parity, chunked evidence archive, final migration transaction. WS-03d hanya menghasilkan input legacy-shaped bounded.
- **WS-03b/c/Lane 19**: partition oracle, archive read-only substrate, baseline forensic/economic gate, manifest signing/verifier. WS-03d tidak mengimplementasikan ulang; ia mengkonsumsi output dan gagal bila absent.
- **WS-03e**: federated reporting bridge. WS-03d menyediakan partitions/evidence, bukan report federation.
- **WS-04**: rehearsal produksi end-to-end dan measurement final.
- **WS-05**: runbook/rollback/owner packet final.

---

## 19. Open owner decisions

Keputusan ini tidak boleh diambil agent diam-diam:

1. Apakah active auth sessions tetap tidak copy (default desain: tidak copy/force re-auth).
2. Apakah backup key epochs/config reuse atau rotate total pasca-cutover.
3. Root artifact production dan path panjang yang owner-approved.
4. Retention/encryption/destruction policy untuk copy produksi.
5. Budget freeze/closeout dan margin waktu berdasarkan rehearsal aktual.
6. Remediation runtime untuk global idempotency registry bila existing runtime service tidak cukup.

---

## 20. Ringkasan implementability

Desain ini feasible karena:

- copy adalah value-preserving pre-conversion, bukan transformasi monolitik;
- batching `INSERT SELECT` menjaga memory bounded;
- checkpoint authoritative bersama batch membuat resume aman;
- closure graph schema-derived dan partition-exact menjaga correctness;
- projection rebuild menghindari trigger double-apply;
- verification full dan conservation oracle mencegah silent drift.

Tetapi desain ini **belum membuktikan production GO**. Ia harus diimplementasikan serial, diuji kill/resume dan scale fixtures, dikomposisikan dengan Lane 18/Lane 19, lalu dibuktikan pada copy produksi nyata di WS-04 sebelum owner dapat memutuskan GO/NO-GO.
