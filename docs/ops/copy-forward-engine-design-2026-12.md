# Desain WS-03d — Copy-Forward Execution Engine

Tanggal: 2026-12-17; **Amendment R2/R3: 2026-12-18**
Status: **DESIGN ONLY — R3 implementation contract-pack authoritative; belum ada implementation authorization**
Lane sumber: `plan-copy-forward-engine` dari integration commit `3b30058`; amendemen lane `plan-copyforward-amendments-r2`
Scope: desain execution engine untuk menyalin subset hot/state/closure dari database legacy production ke shadow target pre-conversion. Dokumen ini bukan izin mengubah `src/`.

**Amendment authority:** section 20 adalah correctness contract R2; section 21 adalah authoritative R3 implementation contract-pack berdasarkan adversarial re-review R2. Bila prose lama di section 1–20 lebih longgar atau bertentangan, section 21 menang.

## 0A. Amendemen rekonsiliasi lintas-desain 2026-12

Subsection ini normatif dan menang atas prose lama section 1–21 yang lebih longgar, selama tidak mengubah contract-pack R3.

1. Semua bare `T0` di section 1–20 adalah alias historis untuk `E0`; semua bare `H` adalah koleksi typed boundary `{H_T}`, bukan scalar integer/timestamp. Reader/implementer wajib memakai `E0`, `P0`, dan `H_T` sesuai §21.1. Field/wire lama hanya boleh dibaca melalui translation explicit; tidak ada artifact baru yang menulis bare `T0`.
2. Semua referensi `baseline-artifact.v1` di section 1–20 dan lane prompt adalah shorthand historis. Schema reader authoritative adalah `copyforward-baseline-artifact.v1` sesuai §21.2/§21.5. Artifact dengan hanya final-highwater digest atau tanpa membership oracle rows bukan input valid.
3. `COPY_FORWARD_ACTIVITY`, `ARCHIVE_ONLY`, dan `QUARANTINED` bukan output migration partition. Mereka hanya label compatibility/read-model melalui `CF-BRIDGE-VISIBILITY-MAP-V1`. Authoritative crossing/federated-v2 memakai pass-through enum upstream `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED` plus exact-side `EXACT_NEW`.
4. Finalization WS-03d wajib memproduksi dua companion artifact yang sebelumnya hanya implicit downstream assumption: `copyforward-logical-lineage-companion.v1` dan signed `copyforward-movement-ordinal-manifest.v1`. Ordering proof semantic berasal dari WS-03c; WS-03d mem-finalize/publish mapping terhadap snapshot/copy set. Keduanya hash-bound satu-ke-satu dengan row partition manifest/key registry.
5. `_cf_session` dan export evidence-nya memakai binding canonical berikut: `control_schema_version`, `session_id`, `source_schema_descriptor_ref/source_schema_hash`, `target_migration_load_inventory_hash`, `expected_final_inventory_hash` (artinya final target schema inventory setelah trigger restore/cleanup; bukan digest economic baseline artifact), snapshot identity/content digest, boundary candidate/manifest refs, `E0/B0/businessTimezone/timezoneDbVersion/compilerVersion`, `P0` digest, `H` digest, classifier/partition registry version+content digest, selection matrix/closure plan/copy plan digests, baseline artifact ref+digest, owner approval refs, dan status/state digest. Field `baseline inventory` pada prose lama berarti schema inventory final target kecuali secara eksplisit disebut `baselineArtifactHash`.
6. Production-shaped seal memakai artifact production/rehearsal nyata yang content/signature-valid. Synthetic signed fixtures hanya membuktikan contract/oracle/fixture implementation dan tidak pernah menghasilkan production seal, production boundary signature, atau production GO.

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
- Cutoff analysis merekomendasikan cutoff awal 14 calendar days sebelum exact UTC `E0` plus full state/reference closure; 30 hari hanya ceiling negosiasi jika histogram dan rehearsal membuktikan aman.
- Oracle wajib R21: purchase `+10`, backdated sale `-4`, valid post-cutoff sale `-2` harus menghasilkan final quantity oracle `4`; regression ke double-count `0` atau gap `8` adalah failure.

---

## 3. Boundary, snapshot, dan ingestion highwater

### 3.1 Istilah

- `E0`: exact UTC cutoff boundary, bukan tanggal lokal toko.
- `H`: final ingestion boundary pada frozen final snapshot.
- `L`: lower boundary/starting snapshot untuk online pre-copy.
- `S_final`: frozen snapshot final yang menjadi satu-satunya authority untuk closeout classification.
- `partition`: salah satu dari `REJECT_QUARANTINED`, `REFERENCE_COPY`, `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `ARCHIVE_ONLY_DETAIL`.

Online pre-copy hanyalah optimisasi staging. Final closeout **wajib** menghitung ulang classification terhadap `S_final` dan final ingestion boundary. Tidak boleh mewarisi classification online tanpa recompute. Ingestion/membership completeness dan business-time classification adalah boundary orthogonal; contract parser/comparator/exactly-once yang authoritative ada di section 20.2.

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

- `_cf_session`: session binding, source schema hash, target migration-load inventory hash, expected final target schema inventory hash, control schema version, snapshot identity, cutoff, classifier version, owner approval reference, status. Hash target tidak boleh memakai satu nama “schema hash” yang ambigu karena triggers memang absent selama load dan direstore sebelum seal.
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
seed_hot_rows(E0, H)
seed_open_state(H)              -- open/partial receivable, open cash, active opname, pending/outbox state
seed_reference_tables()         -- masters/config/sequences
repeat
  expand_declared_lineage()     -- sale/payment/receivable/journal/return/opname/fraud/audit/attachments
  expand_mandatory_fk_parents() -- FK schema nyata, bukan hardcoded subset
until no new selected physical row
partition_exactly_once()
reject_unresolved_quarantine()
```

Rules ringkas berikut hanya baseline historis. Contract seleksi authoritative adalah atomic closure groups, polymorphic resolver, dan per-table canonical selection matrix pada section 20.3–20.4; tidak ada implementer discretion di luar matrix itu:

1. `sale_documents`: hot canonical `created_at>=E0` plus closure dari receivable, return/refund, payment, journal, attachments/audit lineage.
2. `movements`: hot window plus `ref_id` selected sale/return lineage plus reversal ancestry plus opname/inventory adjustment lineage plus mandatory item/location reference.
3. `payment_allocations`: selected sale atau refund lineage; bukan hanya date window.
4. `accounting_journal_entries`: hot canonical business `document_date>=E0`, dengan `posted_at` sebagai ingestion evidence, plus `source_type/source_id` lineage ke selected documents plus `reversal_of`/`correction_of` closure plus rows yang direferensikan dokumen lain.
5. `accounting_journal_lines`: semua lines untuk selected journal; tidak pernah partial per journal.
6. `receivable_documents`: hot/open/partial state plus selected sale/opening-balance lineage.
7. `receivable_payment_documents`: hot plus allocation/receivable lineage plus reversal chain.
8. `receivable_payment_allocations`: payment/receivable lineage; total allocation tidak boleh partial dalam satu payment document. Untuk receivable yang selected, seluruh allocation/cancellation lineage historis wajib ikut tanpa mempedulikan business-date window, karena outstanding saat ini adalah `initial_outstanding - net payment allocation - cancellation`. Men-copy receivable lama tanpa pre-cutoff allocation lineage akan meng-overstate outstanding. Pre-cutoff rows yang ikut dalam equation itu ber-partition `BASELINE_EFFECT`; post-`E0` rows tetap `EXACT_ACTIVITY_COPY`.
9. `cash_sessions`: open at `H`, overlap window, atau referenced by selected sale/payment/refund/journal line.
10. `stock_opname_sessions`: active/in window; semua lines/observations/interim untuk selected session.
11. `approvals`: pending/open state plus approval_id lineage dari selected rows.
12. `audit_events`: hot window plus audit references dari approvals/fraud/backup decision lineage yang ikut; old audit sisanya `ARCHIVE_ONLY_DETAIL`.
13. `attachments`: active review/quarantine plus links ke selected object; blob metadata/bytes untuk selected attachment; events/links closure.
14. `fraud_*`: policy/current config plus findings/reviews/evidence yang mereferensikan selected movement/payment/sale atau masih unresolved.
15. `receivable_reminder_*`: recipient/config/scope full; delivery/outbox/runs/snooze hot/pending/invoice-lineage; pairing code tidak ikut default.
16. Rows yang di-copy hanya untuk memenuhi FK dan tidak mempengaruhi opening state/economic equation diberi partition `REFERENCE_COPY`, bukan `EXACT_ACTIVITY_COPY`. Row pre-`E0` yang mempengaruhi opening state tetap `BASELINE_EFFECT` walau juga diperlukan untuk closure.
17. `REFERENCE_COPY` tidak boleh silently override klasifikasi `NO_COPY_ARCHIVE_EVIDENCE`, `NO_COPY_EPHEMERAL`, atau `BOUNDARY_CONFIG_REVIEW`. Bila copied child punya mandatory FK ke tabel/row kelas itu, engine fail-closed untuk owner decision; tidak ada override otomatis demi FK closure.

Malformed/postdated business dates (`not-a-date`, `1970`, `9999`, exact-`E0`, backdated/postdated rows) tetap harus masuk fixture classification oracle. Untuk rows tanpa tanggal valid, engine tidak boleh silent exclude; ia masuk quarantine atau lineage/physical identity class sesuai partition oracle.

### 5.4 Online pre-copy versus final closeout reconciliation

Pre-copy online boleh mengisi shadow target lebih awal, tetapi target itu **belum authoritative** dan masih migration workspace. Karena final closeout wajib recompute terhadap `S_final`, engine harus mendukung lima bentuk reconcile checkpointed sesuai contract detail section 20.5:

1. final selection recompute dari nol terhadap `S_final`;
2. append-only delta berdasarkan canonical PK/membership boundary;
3. **mutable selective row-content reconcile** untuk selective rows yang tetap selected tetapi lifecycle values berubah; immutable-field drift fail-closed;
4. mutable full-reference reconcile untuk master/current-state;
5. selection retraction child-before-parent dalam checkpointed batch atau clean rebuild. Keberadaan rows yang tidak lagi selected tidak boleh diam-diam dipertahankan sebagai “extra” karena akan merusak partition exactness.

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

Rationale: projections/checkpoints harus dibangun ulang secara deterministic. `stock_balance_projection` tidak boleh hanya menjumlah copied hot movements karena gerakan pre-cutoff sengaja tidak ikut; ia harus di-seed dari opening quantity baseline pada `E0` lalu menerapkan hot copied movements. `movement_highwater_id` harus highwater processing deterministic (maksimum movement source yang sudah direpresentasikan baseline/copy sesuai boundary), bukan `0` atau wall-clock-dependent value. `receivable_outstanding_projection` dibangun dari copied receivable facts/state closure, termasuk full allocation/cancellation lineage historis untuk receivable selected. `fraud_checkpoints` tidak copy mentah: highwater per input table di-clamp maksimum ke final ingestion boundary tanpa pernah memajukan checkpoint melewati evidence scan yang benar-benar ada; `last_successful_scan_run_id` direbind ke copied scan run atau `NULL` dengan evidence; `non_integer_checkpoint_json` direconcile terhadap membership boundary. Checkpoint tidak boleh dimajukan ke `H` hanya karena archive sengaja tidak di-copy.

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

Registry tidak menyimpan payload besar; `posting_requests.result_json` lama tetap archive-only bila tidak selected. Pembuatannya streaming/bounded-memory dan bytes-nya masuk workspace/evidence disk preflight. Registry/highwater contract yang executable — termasuk AUTOINCREMENT versus rowid non-AUTOINCREMENT, collation/composite/partial/NULL semantics, ownership handoff, dan final verification — adalah section 20.8.

Risiko reuse juga berlaku untuk **integer/rowid primary keys**, bukan hanya business idempotency keys. Selective copy dapat membuat `MAX(pk)` target lebih rendah daripada source karena rows archive-only berada di tail; SQLite/runtime kemudian dapat mengalokasikan ulang ID yang sudah dipakai archive. Engine wajib mengekspor `copyforward_key_highwater_manifest` untuk setiap tabel integer-monotonic: table/pk columns, source highwater pada `H`, copied max key, boundary digest, dan apakah tail archive-only ada. Manifest ini bagian dari generalized ingestion boundary dan runtime/final migration wajib membuktikan enforcement sebelum operational cutover (misalnya sequence/highwater control atau runtime allocator gate yang owner-approved). Tidak ada runtime write pada sealed pre-conversion target; artifact itu hanya input EM6. Jika enforcement highwater belum ada, copy-forward belum production GO.

---

## 11. Checkpoint/resume dan crash atomicity

### 11.1 Session binding

`_cf_session` mem-bind:

- source snapshot identity/content digest dan boundary identity;
- target migration-load inventory hash, expected final target schema inventory hash, control schema version, dan application/schema version;
- cutoff `E0`, timezone/UTC representation, selection algorithm version;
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

`SEALED` adalah status **artifact pair** `(shadow target sqlite + external evidence manifest)`, bukan hanya flag dalam sqlite. Karena `_cf_*` transient dibersihkan, file target tanpa evidence manifest tidak pernah eligible. Manifest harus menunjuk content hash target setelah cleanup/checkpoint/close dan seluruh gate results. Setelah hash final diambil, write/checkpoint apa pun pada file itu meng-invalidasi manifest dan memaksa re-verification/reseal. Jika final verification gagal, artifact pair `FAILED_CLOSED`; tidak boleh diperbaiki manual di tempat. Perbaikan dilakukan dengan mengubah selection/plan/correction artifact dan rerun deterministic. Sequence di atas tidak cukup sebagai crash contract; state machine, journal filesystem, exact crash windows, dan atomic manifest publication authoritative ada di section 20.9.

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

Equation authoritative ada di section 20.6. Ringkasannya:

1. Quantity conservation per `(item_id,location_id)`: `baseline_qty_at_E0 + effect(EXACT_ACTIVITY_COPY) + effect(LATE_BACKDATED_NOT_IN_T0_BASELINE) == source_qty_at_H`; rows `ALREADY_REPRESENTED_IN_T0_BASELINE` dan `REFERENCE_COPY` berkontribusi nol effect tambahan. Oracle `+10/-4/-2 => 4` wajib, dan negative double-count/gap wajib gagal.
2. Cost conservation memakai `copyforward-baseline-artifact.v1` moving-average representation yang versioned: costed qty/cost sum/numerator/denominator sesuai WS-01 pada cost grain yang disetujui; mismatch atau artifact absent/version mismatch fail-closed.
3. Journal conservation: debit/credit balance per selected journal dan dimension-aware baseline grain; tidak cukup company-wide aggregate.
4. Receivable conservation: initial outstanding, allocation/cancellation/payment reversal lineage, dan partition reason codes konsisten exactly-once per document. Tidak ada allocation yatim, payment partial, atau pre-cutoff payment yang diam-diam diperlakukan sebagai `REFERENCE_COPY` non-ekonomis.
5. Inventory/return/opname lineage: return lines menunjuk original/inventory movement closure yang benar; opname adjustments dan interim movement tidak double-count; active-opname highwater strategy section 20.3 terpenuhi.
6. Reference closure tidak boleh menjadi aktivitas ekonomi kedua. `REFERENCE_COPY` hanya referential, tidak dihitung ulang dalam baseline/hot aggregation.
7. Clearing continuity memakai unresolved lots signed per `(location,channel,bank)`; netting dilarang.
8. Crossing/full report equivalence adalah tanggung jawab federated bridge WS-03e; engine menjamin row-partition manifest/baseline evidence yang diperlukan bridge tersedia.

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

Memory metrics wajib per phase: selection, closure, per-table copy, rebuild, verification, hash, final seal. RSS/heap external/arrayBuffers dicatat. Daftar larangan ini bukan proof; complexity matrix, cursor/temp-store contract, adversarial closure inflation, dan measured proof model authoritative ada di section 20.12.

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

`target_peak_bytes` dan WAL diukur pada rehearsal; tidak boleh hanya estimasi fixture. Safety margin minimum engineering 25% dari subtotal, dengan hard minimum yang owner setujui setelah measuring production copy. Engine memonitor free space per batch dan fail-closed sebelum disk penuh. Formula ringkas ini dilengkapi model per-phase authoritative di section 20.12, termasuk SQLite temp b-trees, workspace WAL/index growth, attachment temp/rename peak, rollback retention, allocation granularity, sparse/compressed evidence, dan machine-readable failure reasons.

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
9. Attachment/path security mengikuti contract section 20.10: canonical storage key validation, containment, symlink/junction/reparse refusal, regular-file proof, quarantine resolver, hardlink/sparse behavior, temp rename/atomic replace, Unicode/case collision, deepest active/quarantine object, SQLite `-wal/-shm` sidecars, dan exact failure codes.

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
- costed quantity/cost sums at exact `E0`;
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
11. partition-aware consumer contract/version absent atau downstream masih full-scan tanpa manifest awareness; untuk production GO, boundary-aware EM6/EM7 acceptance juga wajib, tetapi itu downstream gate non-circular sesuai section 20.16;
12. owner approval/copy-handling authority tidak lengkap;
13. returnable-sale strategy belum diputuskan atau copy inflation melebihi owner threshold;
14. active opname `H0<E0` belum punya close/cancel/per-session-baseline/delta-copy decision;
15. cash session atomic group tidak lengkap atau stale/open session tidak punya approved disposition;
16. fraud scan coverage gate tidak punya `scannedThroughH=true` atau unscanned-tail owner quarantine;
17. baseline artifact absent/version mismatch/grain incomplete;
18. key highwater/idempotency handoff incomplete.

---

## 17. Test dan acceptance design

Minimum implementation test nanti:

1. Dependency graph derived dari schema HEAD; semua 111 tables terklasifikasi tepat satu kali.
2. Topological order acyclic lintas table; self-reference handling terbukti.
3. Selection closure fixtures: backdated sale, postdated rows, exact-`E0`, malformed `not-a-date`, `1970`, `9999`, open receivable, reversal chains, opname active, return/refund lineage.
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
14. Mutable selective rows berubah antara online pre-copy dan final freeze direconcile exact per section 20.5.
15. Atomic closure groups sale/return/receivable/cash/opname/journal/fraud tidak pernah partial.
16. Returnable-sale hard stop, active-opname highwater rule, cash atomicity, fraud scan coverage gate, dan baseline artifact mismatch semuanya fail-closed.
17. Signed row-partition manifest dan archive-only complement lulus independent verification; consumer contract tidak full-scan tanpa partition awareness.
18. Finalization crash matrix section 20.9 lulus exact-state assertions.
19. Attachment resolver/security/copy contract section 20.10 lulus missing/hash/quarantine/symlink/Unicode/path-length fixtures.
20. CFRVE-1 golden vectors lulus untuk SQLite storage classes, composite keys, collation, BigInt, REAL, TEXT, NULL, BLOB.

Acceptance design ini tidak berarti GO production. Itu hanya gate WS-03d.

---

## 18. Boundary tegas dengan workstream lain

- **WS-01/lane 11**: cost semantics dan owner-correction artifact. WS-03d tidak memperbaiki cost semantics.
- **WS-02/Lane 18**: streaming EM6, digest parity, chunked evidence archive, final migration transaction. WS-03d menghasilkan input legacy-shaped bounded plus row-partition consumer contract; bila EM6/EM7 masih full-table consumer, chain smoke adalah post-integration hard gate, bukan completion criterion circular Lane 21.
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
6. Remediation runtime untuk global idempotency registry dan rowid/highwater allocator bila existing runtime service tidak cukup.
7. Returnable-sale strategy: federated operational resolver, signed evidence capsule, copy closure dengan threshold, atau max-return-age policy.
8. Active-opname precondition: close/cancel, per-session baseline, atau delta copy.
9. Stale/open cash session disposition dan apakah per-session signed baseline pernah diizinkan.
10. Final fraud scan coverage versus unscanned-archive-tail quarantine acceptance.
11. Closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds dan freeze-time budget.
12. Future/postdated business-date entity policy dan archive-object attachment access strategy.

---

## 20. Amendment R2 — authoritative correctness contract

Tanggal amendment: 2026-12-18
Sumber normatif: `docs/reviews/copy-forward-design-adversarial-2026-12.md` dan `docs/ops/cross-cutoff-domain-closure-2026-12.md`
Status: **authoritative overlay**. Section ini adalah correctness contract implementable untuk WS-03d. Bila prose lama di section 1–19 lebih longgar atau bertentangan, section 20 yang menang. Section ini tetap bukan izin implementasi; owner gate di section 19 tetap berlaku.

Kata kunci **wajib**, **dilarang**, dan **fail-closed** bersifat normatif. Fail-closed berarti engine berhenti dengan reason machine-readable, tidak memakai heuristic, tidak silent skip, dan tidak memberi label pass manual.

### 20.1 Partition identity, precedence, dan exactly-once

Physical row identity adalah `(table_name, primary_key_canonical)` pada `S_final`; tidak ada identity berbasis timestamp atau positional scan. `primary_key_canonical` memakai encoding CFRVE-1 di section 20.11. Setiap row source pada tabel selective harus berada tepat satu partition berikut:

1. `EXACT_ACTIVITY_COPY`: row activity/fact dengan canonical business/effect time `>=E0` yang belum terwakili baseline `E0`.
2. `BASELINE_EFFECT`: row `<E0` atau late-backdated yang mempengaruhi opening/economic equation. Reason code wajib membedakan:
   - `ALREADY_REPRESENTED_IN_T0_BASELINE`: effect row sudah termasuk baseline artifact; row boleh physically copied untuk lineage tetapi effect-nya **tidak** dihitung lagi;
   - `LATE_BACKDATED_NOT_IN_T0_BASELINE`: row ada pada ingestion snapshot tetapi business/effect time `<E0` dan belum termasuk baseline `E0`; effect-nya harus dihitung tepat satu kali sebagai adjustment sesudah baseline.
3. `REFERENCE_COPY`: row yang dibutuhkan sebagai parent/FK/evidence/live-state anchor tetapi tidak memiliki economic effect langsung pada equation yang diverifikasi.
4. `ARCHIVE_ONLY_DETAIL`: row terminal/closed yang tidak dibutuhkan operational state, mutation lineage, atau live audit; tetap authoritative di archive/projection.
5. `REJECT_QUARANTINED`: row unknown/malformed/conflicting/unresolved. Jumlah partition ini pada final seal **harus nol**.

Partition precedence untuk row yang punya beberapa alasan adalah:

```text
REJECT_QUARANTINED
  > EXACT_ACTIVITY_COPY
  > BASELINE_EFFECT
  > REFERENCE_COPY
  > ARCHIVE_ONLY_DETAIL
```

Precedence tidak boleh menurunkan economic effect menjadi reference. Bila satu row memenuhi exact dan baseline sekaligus karena model waktu tabel itu ambiguous, row masuk `REJECT_QUARANTINED`, bukan ditebak. Reason codes additive disimpan terpisah dari partition tunggal.

Untuk setiap tabel selective, invariant completeness berikut wajib:

```text
count(EXACT_ACTIVITY_COPY)
+ count(BASELINE_EFFECT)
+ count(REFERENCE_COPY)
+ count(ARCHIVE_ONLY_DETAIL)
+ count(REJECT_QUARANTINED)
= count(source_rows_at_H)
```

`ARCHIVE_ONLY_DETAIL` tidak harus disimpan sebagai row manifest penuh bila volumenya besar, tetapi wajib mempunyai complement count, streaming canonical key digest, min/max/highwater bila applicable, dan exclusion rationale per tabel. Semua copied rows wajib row-level manifest.

### 20.2 Boundary canonicalization: ingestion versus business time

Ada dua boundary orthogonal yang tidak boleh dicampur:

1. **Ingestion/membership boundary `H`**: physical presence pada frozen `S_final`. Boundary ini menjawab “row apa yang ada pada snapshot” dan memakai highwater integer atau membership digest canonical key. Ia tidak memakai ordering timestamp dan tidak mengasumsikan PK monotonic.
2. **Business/effect boundary `E0`**: classification ekonomi. Ia menjawab “effect row termasuk opening baseline atau activity sesudah cutoff”. Ia memakai canonical business time per entity, bukan physical insertion order.

Canonical timestamp contract `CF-TIME-1`:

- Datetime operational harus ISO-8601 calendar datetime: `YYYY-MM-DD[T ]HH:MM:SS` dengan fractional seconds 0–6 digit opsional dan zona `Z` atau offset `±HH:MM`. Datetime tanpa zona tidak valid kecuali kolom memang didefinisikan date-only.
- Date-only fields (`document_date`, `due_date`, `business_date`, `cutover_date`, `promise_date`, `snoozed_until` bila date-only) adalah `YYYY-MM-DD` dan dibandingkan sebagai UTC calendar date ordinal, bukan midnight local toko.
- Canonical instant adalah integer microseconds since Unix epoch UTC. Original string selalu disimpan byte-identical; canonical instant hanya untuk classification/comparison.
- Offset dinormalisasi ke UTC. Unicode normalization, trimming, timezone inference, atau corrective parsing dilarang.
- Tahun di luar range SQLite/ISO yang dapat direpresentasikan implementation, format malformed, timezone hilang pada datetime, atau mixed grammar pada kolom yang sama masuk `REJECT_QUARANTINED` dengan reason `UNRESOLVED_MALFORMED_TIME`.
- Valid future/postdated value tidak dikoreksi. Bila entity semantics mengizinkan future date, classification mengikuti canonical instant dan reason `POSTDATED_ACCEPTED`; bila tidak, row masuk quarantine. Daftar entity yang mengizinkan future date adalah bagian matrix config/version, bukan heuristic runtime.

Canonical time minimum per entity:

| Entity/table | business/effect time | ingestion/membership evidence |
|---|---|---|
| `sale_documents`, `movements`, `payment_allocations` | `created_at` | physical key membership; `created_at` juga operational write time legacy |
| `sales_return_documents`, `sales_return_reversals`, `refund_allocations`, `refund_repayment_claims` | `created_at` plus verify/cancel fields untuk lifecycle | physical key membership |
| `receivable_documents` | `document_date` | `created_at` + membership |
| `receivable_payment_documents` | `received_at` | `recorded_at`/`created_at` + membership |
| `receivable_payment_allocations/tenders` | allocation/payment parent effect time | `created_at` bila ada + membership |
| `accounting_journal_entries` | `document_date` | `posted_at` + membership |
| `accounting_journal_lines` | parent journal `document_date` | parent journal `posted_at` + composite key membership |
| `accounting_settlement_evidence` | `settled_at` | `created_at` + membership |
| `cash_sessions` | interval mulai `opened_at` sampai `closed_at`, atau unbounded selama open; overlap dinilai terhadap `E0` dan state dinilai pada `H` | membership + state fields |
| `stock_opname_sessions/lines/observations` | session/line lifecycle timestamps; observation `counted_at` | membership + movement highwater fields |
| `approvals` | `requested_at` plus lifecycle transition times | membership |
| `audit_events` | `occurred_at` | integer highwater + membership digest |
| `attachments`/`attachment_events` | `uploaded_at`/`occurred_at` | membership + blob storage manifest |
| fraud findings/runs/reviews | `detected_at`, `started_at/completed_at`, `reviewed_at` | highwater fields + membership |
| reminder/followup rows | `business_date` bila ada, otherwise `created_at` | membership + status fields |

Exactly-once rules:

1. Row tepat `E0` adalah hot/exact candidate; tidak masuk opening baseline. Oracle exact-`E0` wajib pass.
2. Row valid `>=E0` yang economically active menjadi `EXACT_ACTIVITY_COPY`, walau ingestion key tidak time-ordered.
3. Row `<E0` yang physically copied untuk lineage tetapi sudah termasuk baseline menjadi `BASELINE_EFFECT` + `ALREADY_REPRESENTED_IN_T0_BASELINE`; consumer tidak menghitung effect-nya lagi.
4. Row late-backdated (`business<E0`, ingestion evidence menunjukkan write sesudah baseline cut) menjadi `BASELINE_EFFECT` + `LATE_BACKDATED_NOT_IN_T0_BASELINE`; consumer menghitungnya tepat satu kali sebagai post-baseline adjustment.
5. Row `<E0` yang hanya parent/evidence dan tidak mempengaruhi equation menjadi `REFERENCE_COPY`.
6. Bila ingestion timing tidak dapat dibuktikan untuk row economically material, engine tidak boleh menebak represented/unrepresented; row masuk quarantine dan final seal STOP.
7. Aggregate oracle saja tidak cukup. Verification wajib row-detail exact: negative fixture double-count `0` dan gap `8` harus gagal meskipun aggregate kebetulan benar pada skenario lain.

### 20.3 Atomic closure groups, polymorphic resolver, dan domain hard stops

Closure unit bukan row tunggal. Bila satu anggota group selected karena hot/open/lineage, seluruh anggota group wajib selected sebelum fixpoint selesai. Group digest menjadi `closure_group_id` pada partition manifest. Partial group adalah failure, bukan warning.

Atomic closure groups wajib:

| Group | Isi minimum yang harus atomic |
|---|---|
| `sale` | sale document + semua movement sale lines + semua payment allocations + sale journal + journal lines + fraud sale line/payment evidence + attachments/links/events yang resolve ke sale/payment + approvals/audit yang direferensikan |
| `return` | return document + semua return lines + refund allocations + repayment claims + reversal documents + original sale/payment/movement/journal lineage + inventory movements + approvals/audit/attachments |
| `receivable_payment` | payment document + semua tenders + semua allocations + reversal chain + journal/lines + invoices touched + cancellation lineage + cash session linkage + approvals/audit/attachments |
| `cash_session` | cash session + seluruh sale/payment/refund/return-reversal operational rows yang menyebut session + journal cash lines + drawer variance decisions + approvals/audit lineage |
| `opname` | session + semua lines + observations + interim movements + inventory adjustments/reversals + journals/approvals/audit + movement evidence yang diperlukan highwater |
| `journal` | journal entry + semua lines + recursive `reversal_of`/`correction_of` chain + source document closure + opening/settlement/domain evidence yang menunjuk journal itu |
| `fraud_finding` | finding + semua sources + scan run + policy version/active linkage + full review chain recursive + audit events + quarantine review rows terkait |

Polymorphic resolver `CF-RESOLVER-1` wajib declarative/versioned. Minimal mapping awal:

| reference type | canonical target |
|---|---|
| `sale_document` | `sale_documents.ref_id` |
| `payment_allocation` | `payment_allocations.id` + parent `sale_ref` |
| `movement` | `movements.id` |
| `sales_return_document` | `sales_return_documents.id` |
| `cash_session` | `cash_sessions.id` |
| `audit_event` | `audit_events.id` |
| `journal` / `accounting_journal_entry` | `accounting_journal_entries.id` |
| `receivable_document` | `receivable_documents.id` |
| `receivable_payment_document` | `receivable_payment_documents.id` |
| `fraud_finding` | `fraud_findings.id` |
| `fraud_policy_version` | `fraud_policy_versions.id` |
| `customer` | `customers.id` |
| `attachment` | `attachments.id` |

Resolver berlaku untuk `attachment_links.object_type/object_id`, `audit_events.object_type/object_id`, `fraud_finding_sources.source_type/source_id`, journal `source_type/source_id`, reminder/followup `invoice_id`, approval payload reference bila payload schema menyatakan object id, dan logical references di `posting_requests.result_json` yang didefinisikan overlay. Unknown reference type atau known type tanpa resolver **fail-closed**. Resolver menghasilkan canonical object identity, reverse closure edge, existence status (`selected`, `archive_only`, `missing`, `ambiguous`), dan digest. Missing target untuk attachment active atau mandatory audit/fraud evidence adalah quarantine; archive-only target hanya boleh bila contract akses section 20.10 dipenuhi.
Hard stops domain:

1. **Returnable-sale hard stop.** Selector potential-returnable pre-`E0` di closure audit section 3.1 wajib diukur. Lane 21 STOP bila strategy belum owner-approved sebagai salah satu: federated operational resolver, signed returnable evidence capsule, copy closure dengan owner threshold, atau owner max-return-age policy. Tidak ada silent behavior change. Bila copy strategy dipilih dan inflasi melebihi threshold owner, STOP/NO-GO, bukan memperbesar window diam-diam.
2. **Cash atomicity hard stop.** Open/stale cash session yang tidak dapat ditutup/direconcile sebelum freeze hanya boleh lanjut bila full atomic rows tersedia atau owner-approved signed per-session baseline/decomposition ada. Selector partial dilarang.
3. **Active opname hard stop.** Active session dengan `initial_movement_highwater_id<E0` harus diselesaikan oleh salah satu: close/cancel sebelum freeze, per-session signed baseline pada highwater, atau delta copy terukur. Baseline inventory `E0` saja dilarang.
4. **Fraud scan coverage gate.** Final seal memerlukan either `scannedThroughH=true` dengan scan-run evidence lengkap atau `unscannedArchiveTail=quarantined` + owner acceptance. Checkpoint fraud tidak boleh maju ke `H` tanpa salah satu evidence itu.
5. **Baseline artifact hard stop.** Artifact WS-03c absent, version mismatch, unsigned/unverified, atau tidak memuat grain yang diminta section 20.6 => WS-03d STOP.
6. **Key highwater hard stop.** Manifest key highwater/idempotency yang incomplete atau final handoff verification gagal => no seal.

### 20.4 Per-table canonical selection matrix

Matrix ini adalah normative minimum untuk seluruh 30 `SELECT_FACT` dan 19 `SELECT_LINEAGE` tables. Implementation wajib meng-encode matrix ini sebagai `selection-matrix.v1` machine-readable yang divalidasi terhadap schema introspection: nama tabel, PK, kolom waktu, FK, composite key, partial index, dan self-edge harus ada; unknown/new table, unknown resolver, atau column drift membuat build fail-closed. Dokumen ini mendefinisikan semantics; implementation artifact menyimpan digest matrix dan schema proof.

Legend:

- `hot(col)` berarti row physically present di `S_final` dan canonical business time `col>=E0`; exact-`E0` inclusive.
- `state@H` berarti state pada frozen snapshot, tanpa batas umur.
- `NFK standard`: nullable FK yang `NULL` tidak menarik apa pun; nullable FK non-`NULL` wajib resolve selected/reference/archive sesuai contract. Non-null mandatory FK selalu menarik parent.
- `archive terminal` berarti row lama closed/terminal yang tidak live-linked, tidak unresolved, dan tidak dibutuhkan audit/operational lineage; complement digest tetap wajib.
- Partition assignment memakai precedence section 20.1. Semua group expansion tunduk atomic groups section 20.3.

Logical machine schema `selection-matrix.v1` wajib memuat field terpisah berikut per table, walau tabel dokumentasi di bawah mengompresnya menjadi prose: primary/composite key definition, mutability class, business time columns, ingestion evidence columns, boundary inclusivity (`E0` inclusive; membership `H` inclusive pada frozen snapshot), seed/state predicate AST, forward lineage edges, reverse closure edges, nullable FK policy, polymorphic resolver reference IDs, atomic group IDs, precedence overrides (kosong berarti global precedence section 20.1), archive-only rationale, positive fixture ID, dan negative fixture ID. Nilai default berlaku konservatif: non-null mandatory FK menarik parent; nullable FK `NULL` tidak menarik; nullable FK non-null yang missing/ambiguous adalah quarantine; unknown resolver/reference type fail-closed. Tidak ada implementer discretion untuk mengisi field yang kosong.

| Table | Mutability + canonical time | Seed predicate pada `S_final` | Closure expansion / reverse closure wajib | Archive-only negative rule |
|---|---|---|---|---|
| `accounting_drawer_variance_decisions` | limited lifecycle; `created_at` | `hot(created_at)` OR `cash_session_id` selected OR active decision for selected/open session | cash session group; journal; approval; self `supersedes_decision_id` recursive; NFK standard | old terminal decisions not linked to selected cash/journal |
| `accounting_journal_entries` | immutable; business `document_date`, ingestion `posted_at` | `hot(document_date)` OR source resolver target selected OR reversal/correction child selected OR referenced by selected domain row | journal group all lines; recursive `reversal_of`/`correction_of`; source polymorphic; approval; posting rule parent | old closed journals not live-linked and represented in baseline/archive |
| `accounting_journal_lines` | immutable; inherits parent journal | no independent hot seed; `journal_id` selected | all lines for selected journal, never partial; reverse closure to cash/session/item/location/channel/bank/account parents | lines whose journal archive-only |
| `accounting_opening_balance_batches` | limited status lifecycle; `created_at/updated_at` | batch referenced by selected receivable opening row OR `hot(created_at)` OR journal selected | all batch lines; journal; approval; posting idempotency registry | old batches without live receivable/accounting lineage |
| `accounting_opening_balance_lines` | immutable; inherits batch | `batch_id` selected | composite `(batch_id,line_no)` complete per batch; account parent; receivable opening reverse link | lines whose batch archive-only |
| `accounting_settlement_evidence` | immutable; business `settled_at`, ingestion `created_at` | `hot(settled_at)` OR journal selected OR evidence contributes to unresolved clearing lot baseline | journal group; channel/bank parents; clearing lot dimension reverse closure; NFK standard | settled old evidence not part of unresolved lots or live journal lineage |
| `approvals` | limited-transition mutable; `requested_at`, decision/consume/revoke times | pending/unconsumed/valid `state@H` OR id referenced by selected row OR `hot(requested_at)` | requester/approver auth parents; audit/correlation links; payload object refs through resolver when schema-declared | expired/consumed terminal approvals not referenced by selected facts |
| `cash_sessions` | one-way open→close mutable; interval `opened_at/closed_at` | open `state@H` any age OR `opened_at>=E0` OR `closed_at>=E0` OR referenced by selected sale/payment/refund/return/journal line | cash session atomic group; all financial rows naming session; drawer decisions; journal lines; reverse to location/device | closed old sessions not referenced and fully represented in baseline/archive |
| `inventory_adjustment_reversals` | immutable; `created_at` | `hot(created_at)` OR adjustment selected OR reversal movement/journal selected | parent adjustment; reversal movement; journal; approval; one-per-adjustment chain | old reversal chains not live-linked |
| `inventory_adjustments` | immutable evidence though journal_state transition can change; `created_at` | `hot(created_at)` OR opname line/session selected OR movement/journal selected OR reversal selected | opname group; movement; journal; approval; reversal child closure; item/location parents | old closed manual adjustments not live-linked |
| `movements` | immutable append-only; `created_at` | `hot(created_at)` OR `ref_id` sale/return selected OR reversal chain selected OR opname/inventory adjustment lineage selected | sale/return/opname groups; recursive `reversal_of`; item/location mandatory parents; fraud line evidence; attachment/audit reverse evidence | archive-only movements closed/terminal, not live-linked, represented in baseline |
| `payment_allocations` | immutable; `created_at` | `hot(created_at)` OR sale selected OR refund/original payment closure OR cash session group selected | sale group; channel/bank parents; fraud payment evidence; attachments resolving to allocation | old allocations not live-linked and represented in baseline |
| `posting_requests` | immutable result store; `created_at` | `hot(created_at)` OR idempotency/logical reference resolves to selected posting flow | logical-key overlay registry; payload/result object refs only via versioned resolver; no FK inference | archive-only detail allowed, but every key remains in idempotency registry/complement digest |
| `receivable_document_cancellations` | immutable; `created_at` | `hot(created_at)` OR receivable selected OR reversal source/journal selected | receivable group; journal; approval; cancellation lineage complete for selected receivable | old cancellations for archive-only receivables not live-linked |
| `receivable_documents` | immutable economic document; business `document_date`, ingestion `created_at` | `hot(document_date)` OR open/partial outstanding `state@H` any age OR sale/opening batch selected OR payment/cancellation/journal reverse link | sale/opening lineage; customer/location/journal/approval parents; full allocation/cancellation/payment history for selected invoice | closed/settled old receivables not live-linked |
| `receivable_payment_allocations` | immutable; inherits payment effect time plus `created_at` | payment document selected OR receivable selected; no independent partial selection | complete allocations per payment document and complete historical allocation chain per selected receivable; journal line linkage; origin location parent | allocations for archive-only payments/receivables not live-linked |
| `receivable_payment_documents` | immutable header with self reversal; business `received_at`, ingestion `recorded_at/created_at` | `hot(received_at)` OR ingestion-new backdated row in membership OR allocation/receivable selected OR reversal chain/cash session selected | receivable payment atomic group; all tenders/allocations; recursive `reversal_of_payment_id`; journal/cash/approval/customer parents | terminal old payments not linked to open receivable/cash/audit lineage |
| `receivable_payment_tenders` | immutable; inherits payment | `payment_document_id` selected | complete tender set per payment, never partial; channel/bank/settlement bank parents | tenders whose payment archive-only |
| `refund_allocations` | immutable; `created_at` | `hot(created_at)` OR return selected OR original payment/cash session/journal selected | return group; original payment allocation; cash session; journal; channel/bank parents | old refunds for archive-only returns not live-linked |
| `refund_repayment_claims` | limited-transition mutable; `created_at/updated_at`, verify/cancel timestamps | unverified `state@H` any age OR `hot(created_at)` OR refund allocation/return selected OR verification/cancellation journal selected | return group; refund allocation; verification/cancellation journals; actor auth evidence | verified/cancelled terminal claims not live-linked |
| `sale_documents` | immutable; `created_at` | `hot(created_at)` OR return/receivable/payment/journal/attachment/audit lineage OR owner-approved returnable strategy selects it | sale atomic group; cash session; customer/location parents; movements/allocations/journal/fraud/attachments reverse closure | non-returnable terminal old sales not live-linked and represented in archive/baseline |
| `sales_return_documents` | immutable; `created_at` | `hot(created_at)` OR reference sale selected OR reversal/refund/claim/journal selected | return atomic group; original sale; lines/refunds/reversals; journal/approval/cash/location parents | terminal old returns not live-linked |
| `sales_return_lines` | immutable; inherits return | `return_id` selected | complete lines per return; original movement and inventory movement recursive closure; item parent | lines whose return archive-only |
| `sales_return_reversals` | immutable; `created_at` | `hot(created_at)` OR return selected OR journal/cash session selected | return group; original return and sale closure; journal/approval/cash parents | old reversals not live-linked |
| `stock_opname_count_observations` | immutable observation evidence; `counted_at`, `created_at` | line/session selected OR `hot(counted_at)` for observation linked to active/hot session | opname group; parent line; movement highwater evidence; idempotency registry | observations for old terminal sessions not live-linked |
| `stock_opname_interim_movements` | immutable link rows; `detected_at` | line/session selected OR movement selected by opname group | composite `(line_id,movement_id,detection_phase)` complete; movement closure | rows for archive-only sessions not live-linked |
| `stock_opname_lines` | limited lifecycle mutable with `state/version/final_*`; `created_at/updated_at` | session selected OR adjustment/observation reverse link | opname group complete per session; item parent; final observation; adjustments reverse closure | lines for posted/cancelled old sessions not live-linked |
| `stock_opname_sessions` | limited lifecycle mutable; `created_at/posted_at/cancelled_at` | active status `state@H` any age OR any lifecycle timestamp hot OR adjustment/journal reverse link | opname atomic group; highwater strategy hard stop; location parent; lines/observations/interim/adjustments complete | terminal old sessions not live-linked; active pre-`E0` unresolved is stop not archive |
| `fraud_sale_line_evidence` | immutable conversion evidence; `created_at` | movement/sale selected OR finding source reverse link | sale group; movement and sale mandatory coherence; item parent; no copy without parent movement/sale | evidence for archive-only movement/sale not live-linked |
| `fraud_sale_payment_evidence` | immutable conversion evidence; `created_at` | allocation/sale selected OR finding source reverse link | sale/cash group; allocation and sale coherence; no copy without parent allocation/sale | evidence for archive-only allocation/sale not live-linked |
| `attachment_blobs` | limited state/quarantine mutable; `first_seen_at/quarantined_at` | blob referenced by selected attachment OR active/quarantined state `state@H` linked to live object | blob bytes/file manifest closure; attachments reverse; storage key uniqueness; no FK target assumption | blobs only linked to archive-only terminal attachments and not live evidence |
| `attachment_events` | immutable; `occurred_at` | `hot(occurred_at)` OR attachment selected OR audit/fraud/review lineage selected | parent attachment; actor/location evidence; event idempotency registry | events for archive-only attachments not live-linked |
| `attachment_links` | immutable link rows; `linked_at` | attachment selected OR `(object_type,object_id)` resolver target selected | polymorphic resolver; parent attachment; reverse object closure; composite uniqueness registry | links to archive-only objects only when access contract permits archive reference |
| `attachments` | limited review/tombstone mutable; `uploaded_at`, review/tombstone fields | active review/quarantine `state@H` OR link target selected OR `hot(uploaded_at)` | blob/links/events closure; polymorphic object resolver; location/actor parents; byte copy manifest | tombstoned/reviewed terminal attachments linked only to archive-only terminal objects |
| `audit_events` | immutable append-only; `occurred_at`, integer highwater | `hot(occurred_at)` OR object resolver target selected OR approval/correlation/fraud/policy/backup lineage selected | polymorphic resolver; approval link; correlation chain; reverse references from fraud reviews/policies | old terminal audit detail not live-linked; complement digest/archive federation retains evidence |
| `customer_credit_evaluations` | immutable evaluation evidence; `transaction_date/created_at` | `hot(created_at)` OR customer with open receivable/selected sale requires current exposure evidence OR input/source hash referenced | customer parent; policy hash linkage; auth/location parents; no economic reposting | old superseded evaluations not needed for live credit/hold/audit lineage |
| `customer_manual_hold_events` | immutable events deriving mutable hold state; `occurred_at` | latest state-effective event `state@H` for selected/open-receivable customer OR `hot(occurred_at)` | customer parent; auth/location parents; hold-state chain sufficient to reconstruct current state | old superseded hold events not needed for current state or audit lineage |
| `fraud_finding_reviews` | immutable chain rows; `reviewed_at` | finding selected OR `hot(reviewed_at)` for selected policy/scan scope | recursive `previous_review_id` full chain; finding parent; audit event mandatory; quarantine counterpart evidence | terminal review chains for archive-only reviewed findings not live-linked |
| `fraud_finding_reviews_quarantine` | immutable quarantine evidence; `reviewed_at/quarantined_at` | finding/review chain selected OR unresolved quarantine `state@H` | logical resolver to finding/review/audit despite no FK; owner-visible quarantine digest | none may remain unresolved at seal; otherwise archive-only only with owner-approved quarantine evidence |
| `fraud_finding_sources` | immutable; `created_at` | finding selected OR reverse lookup source object selected | polymorphic resolver; finding parent; composite key complete; pulls target object group when live/unresolved | sources connecting terminal archive-only findings to archive-only objects |
| `fraud_findings` | immutable finding header; `detected_at` | `hot(detected_at)` OR unreviewed `state@H` any age OR source object selected OR scan run selected | fraud finding atomic group; policy version; scan run; sources/reviews/audit closure | reviewed terminal findings not live-linked and not required for coverage proof |
| `fraud_policy_active` | current-state mutable singleton; `activated_at` | active row `state@H` always copied as live reference | active policy version; activation audit; lineage validation | superseded active rows impossible by cardinality; drift is quarantine |
| `fraud_policy_versions` | immutable version lineage; `effective_at/created_at` | active version OR version referenced by selected scan/finding/audit OR owner-approved continuity lineage | activation audit; findings/scans reverse; active linkage; rules hash registry | superseded versions unreferenced by selected evidence |
| `fraud_scan_runs` | limited running→complete/failed mutable; `started_at/completed_at` | final scan-to-`H` evidence OR run referenced by selected finding OR running/incomplete `state@H` | policy version; findings reverse; highwater/coverage gate evidence | old complete runs unreferenced and not needed for final coverage proof |
| `receivable_followups` | immutable followup events; `created_at` | `hot(created_at)` OR invoice/customer/open receivable selected | plain `invoice_id` resolver to receivable document; customer/location/auth parents | old followups for closed/archive receivables not live-linked |
| `receivable_reminder_deliveries` | mutable delivery status; business `business_date`, `created_at/sent_at/updated_at` | `hot(business_date)` OR pending/retry status `state@H` OR recipient/invoice selected | recipient parent; outbox items reverse; invoice resolver when present in payload/outbox; status reconcile required | terminal sent/suppressed deliveries not live-linked |
| `receivable_reminder_outbox_items` | mutable outbox status; business `business_date`, `created_at/updated_at` | pending/unsent `state@H` any age OR `hot(business_date)` OR invoice/location/recipient selected | delivery parent; recipient/location parents; invoice resolver; composite logical uniqueness | terminal sent/cancelled items not live-linked |
| `receivable_reminder_runs` | mutable run status; business `business_date`, `started_at/finished_at` | running `state@H` OR `hot(business_date)` OR child deliveries/outbox selected | actor parent; deliveries reverse closure; status reconcile required | terminal old runs not live-linked |
| `receivable_reminder_snoozes` | mutable revocation lifecycle; `created_at/revoked_at`, `snoozed_until` | active unrevoked snooze `state@H` OR `hot(created_at)` OR target invoice/customer/location selected | target resolver by `target_type`; location/auth parents; revocation reconcile required | expired/revoked terminal snoozes not live-linked |

Matrix oracle wajib punya minimal satu positive dan satu negative fixture per table, plus fixture unknown-table/unknown-reference fail-closed. Negative fixture membuktikan row yang seharusnya archive-only tidak ikut hanya karena tanggal/kebetulan, dan row lineage yang seharusnya ikut tidak hilang karena business date pre-cutoff.

### 20.5 Mutable selective reconcile contract

Online pre-copy hanya staging. Final closeout terhadap `S_final` wajib menjalankan lima reconcile forms dalam order berikut:

1. **Final selection recompute.** Hitung ulang selection, atomic group completeness, partition, dan closure digests dari nol terhadap `S_final`. Online classification hanya input cache, bukan authority.
2. **Append-only delta.** Rows immutable baru ditambah dengan anti-join canonical PK/membership boundary.
3. **Mutable selective row-content reconcile.** Untuk setiap row selective yang tetap selected dan termasuk mutability class `limited-transition`/`current-state`, compare canonical row hash/column values target terhadap `S_final` per PK. Perbedaan pada mutable lifecycle fields wajib di-update pre-seal dalam checkpointed batch. Perbedaan pada immutable identity/payload/economic fields adalah corruption/source-binding mismatch dan fail-closed, bukan overwrite. Bila update tidak diizinkan migration semantics untuk table tertentu, engine boleh delete+recopy child-safe hanya bila seluruh atomic group/dependents masuk transaction plan yang sama dan verifier membuktikan value equivalence.
4. **Mutable full-reference reconcile.** Master/current-state `FULL_REFERENCE` dibandingkan full key+value; insert/update/delete pre-seal dalam migration mode. Versioned immutable reference tidak di-update; perbedaan berarti row baru atau corruption.
5. **Selection retraction.** Rows yang tidak lagi selected dihapus pre-seal reverse-topological child-before-parent dalam checkpointed batches, atau target dibuat ulang clean. Retraction tidak boleh meninggalkan FK violation di luar transaction. Partial retraction resume harus membaca `_cf_batch`/journal dan melanjutkan key range exact.

Mutability matrix minimum:

- **immutable append-only:** movements, payment allocations, sale/return/receivable/payment/journal/settlement/opening/fraud/audit evidence kecuali lifecycle mutable yang disebut di bawah.
- **limited-transition mutable:** `cash_sessions` open→close; `approvals`; `stock_opname_sessions`; `stock_opname_lines`; `refund_repayment_claims`; `attachments`; `attachment_blobs` state/quarantine; `fraud_scan_runs`; `receivable_reminder_deliveries`; `receivable_reminder_outbox_items`; `receivable_reminder_runs`; `receivable_reminder_snoozes`; `accounting_opening_balance_batches` status lifecycle.
- **current-state mutable/reference:** `fraud_policy_active` dan seluruh `FULL_REFERENCE` yang memang mutable.

Fixture wajib mengubah minimal satu row per class antara online pre-copy dan final freeze: cash close, approval decision/consume/revoke, opname post/cancel/final line update, refund claim verify/cancel, attachment review/tombstone/quarantine, fraud scan completion/failure, reminder delivery/outbox/run status, snooze revoke, opening balance batch approve/post. Test juga membuktikan immutable-field drift fail-closed.

### 20.6 Baseline artifact schema dan economic equations

WS-03d mengkonsumsi `copyforward-baseline-artifact.v1` dari WS-03c sebagai input first-class. Artifact harus content-addressed/signature-verifiable dan memuat minimum:

```text
artifact_version, algorithm_version, artifact_id, source_snapshot_identity,
E0, ingestion_membership_digest_at_P0, source_highwaters_at_P0,
inventory_items[item_id,location_id,qty_scaled,costed_qty_scaled,
  cost_sum_minor,moving_average_representation,movement_highwater,
  row_aggregate_hash],
accounting_dimensions[account,debit_minor,credit_minor,balance_minor,
  counterparty_type,counterparty_id,location_id,origin_location_id,item_id,
  payment_channel_code,bank_id,cash_session_id,source_line_id,
  transfer_reference,tax_dimensions,journal_digest],
receivable_open_items[customer_id,origin_location_id,receivable_id,document_no,
  initial_outstanding,net_allocations,cancellation,last_payment_at,due_date,
  policy_snapshot_hash,journal_lineage_digest],
clearing_lots[location_id,payment_channel_code,bank_id,lot_date,
  remaining_minor,credit_excess_minor,lot_digest],
cash_session_baselines_optional[session_id,decomposition_by_source_type,digest],
opname_session_baselines_optional[session_id,line_id,movement_highwater,
  book_qty_scaled,valuation_basis,digest],
fraud_scan_coverage, returnable_sale_strategy, hash/signature evidence
```

Moving average representation harus eksplisit/versioned sesuai WS-01: numerator/denominator, costed quantity, unit cost basis, rounding/scale, depleted/zero-qty behavior, dan treatment transfer/reversal/opname/adjustment. Bila representation absent atau ambiguous, WS-03d STOP.

Partition complement exactly-once berlaku untuk semua source rows, termasuk `ARCHIVE_ONLY_DETAIL accounted_in_baseline`. Baseline bukan row transaksi tiruan. Rows physically copied yang sudah terwakili baseline adalah proof/lineage, bukan effect baru.

Formal invariant per grain, dengan `effect()` adalah fungsi signed domain-specific yang versioned:

```text
state_source(item,location,H)
= baseline_qty(item,location,E0)
+ sum effect_qty(EXACT_ACTIVITY_COPY rows at H)
+ sum effect_qty(BASELINE_EFFECT rows tagged LATE_BACKDATED_NOT_IN_T0_BASELINE)
+ zero effect_qty(rows tagged ALREADY_REPRESENTED_IN_T0_BASELINE)
+ zero effect_qty(REFERENCE_COPY)
```

Cost invariant equivalent untuk costed qty/cost sum/moving-average numerator denominator pada cost grain WS-01. Inventory invariant dievaluasi per `(item_id,location_id)`, bukan company-wide aggregate. Transfer satu row dihitung once dengan effect signed pada from/to locations; reversal/opname/manual adjustment harus eksplisit dalam `effect_qty/effect_cost` version.

Receivable invariant per open document:

```text
outstanding_at_H
= initial_outstanding
- allocations_effect(baseline/represented)
- allocations_effect(exact/unrepresented)
- cancellations_effect(...)
```

Journal/accounting invariant dievaluasi pada dimension grain section 20.6 artifact, bukan hanya total debit/credit. Clearing invariant memakai unresolved lots signed per `(location,channel,bank)`; netting dilarang. Cash-session invariant memakai decomposition equation expected cash per source type bila session baseline diizinkan; otherwise atomic rows harus ada.

### 20.7 Signed row-partition manifest dan downstream consumer contract

Artifact pair wajib memuat `copyforward-row-partition-manifest.v1` sebagai canonical JSONL uncompressed logical identity, content-addressed dan signed/witnessed sesuai boundary substrate. Satu line per copied row dengan canonical sorted keys:

```text
table_name
primary_key_canonical          -- CFRVE-1 typed tuple
partition
reason_codes[]
closure_group_id
closure_path_digest
baseline_equation_ref          -- artifact id + equation version, atau null untuk pure reference
source_row_hash
selection_matrix_version
selection_algorithm_version
```

Manifest juga memuat per-table summary: count per partition, canonical key digest per partition, source row count, archive-only complement digest/count/highwater, quarantine count, first/last key bila meaningful, dan completeness equation. Quarantine count harus nol untuk seal. Signature verification tidak cukup; verifier menghitung ulang digest/count independent dari source snapshot dan target.

Consumer contract normatif:

1. Tidak ada downstream consumer yang boleh full-table scan lalu menganggap semua copied rows sebagai activity. Setiap consumer wajib resolve row ke manifest melalui canonical key.
2. Exact-money conversion meng-copy/transform representation seluruh copied rows value-preservingly, tetapi economic rebuild/projection hanya menerapkan effect dari `EXACT_ACTIVITY_COPY` plus `BASELINE_EFFECT` yang ber-reason `LATE_BACKDATED_NOT_IN_T0_BASELINE`; rows `ALREADY_REPRESENTED_IN_T0_BASELINE` dan `REFERENCE_COPY` tidak di-apply ulang.
3. Runtime/derived projections di-seed dari baseline artifact lalu menerapkan effective rows sesuai equation ref. Source projection hanya oracle comparison.
4. Federated reporting WS-03e mendedupe exact/archive berdasarkan partition manifest. Rows pre-`E0` physically copied tidak boleh muncul dua kali dalam union report; archive-only complement tetap dibaca dari archive.
5. Audit/attachment/evidence consumers boleh membaca `REFERENCE_COPY`/`BASELINE_EFFECT` untuk lineage, tetapi harus mempertahankan label provenance.
6. Jika EM6/EM7 implementation masih full-table consumer tanpa partition awareness, sealed target **bukan input valid** untuk chain itu. Chain smoke menjadi post-integration acceptance setelah consumer boundary-aware owner-authorized, bukan completion criterion circular Lane 21.
7. Alternatif physical separation activity-only tables versus evidence namespace boleh dievaluasi lane arsitektur berikutnya, tetapi tidak boleh menyamar sebagai schema-identical tanpa manifest authoritative.

Manifest tidak boleh hilang saat `_cf_*` dibersihkan. `_cf_*` export hanya control evidence; row-partition manifest adalah artifact first-class yang survive cleanup dan menjadi input downstream.

### 20.8 Executable key/highwater/idempotency enforcement contract

Ada tiga key-risk tiers yang terpisah:

1. **SQLite rowid/AUTOINCREMENT.** WS-03d mengekspor `copyforward_key_highwater_manifest` untuk setiap integer/rowid PK table: table, pk columns, source highwater at `H`, copied max key, archive tail boolean, membership digest, AUTOINCREMENT flag, dan sqlite_sequence source state bila ada. Untuk tabel AUTOINCREMENT, final migration chain harus men-set `sqlite_sequence` sebelum write pertama atau membuktikan allocator equivalent. Untuk rowid non-AUTOINCREMENT, `sqlite_sequence` tidak cukup; final runtime/migration wajib memakai explicit highwater allocator gate atau owner-approved schema/runtime enforcement lain sebelum write pertama. WS-03d memverifikasi manifest lengkap dan handoff signature; enforcement proof berada di final migration/runtime lane dan merupakan hard production dependency.
2. **Business idempotency/unique keys.** Registry digenerate streaming dari seluruh `sqlite_master` UNIQUE constraints/indexes plus manual logical-key overlay versioned. Entry memuat table/index/key kind, column tuple, normalization/collation, composite encoding, partial-index predicate, SQLite NULL semantics, source partition, source row key/hash, collision semantics, dan archive-only presence. `COLLATE NOCASE`, partial unique indexes, composite keys, nullable unique columns, generated sequence state, dan keys dalam JSON/logical payload harus eksplisit. Unknown index baru fail-closed.
3. **Document numbering sequences.** `document_ref_sequences`, `inventory_document_sequences`, `accounting_journal_sequences` full-reference copied dan final verification membuktikan sequence state tidak reset. Runtime numbering gate tetap hard dependency bila sequence derivation tidak hanya tabel tersebut.

Final verification WS-03d wajib membuktikan: registry covers all source rows including archive-only, no duplicate canonical key within enforcement scope, highwater manifest complete, dan handoff package signed. Test executable downstream wajib membuktikan insert pertama pasca-cutover tidak reuse archive ID/key; test itu bukan completion criterion yang dapat diproduksi WS-03d sendirian.

### 20.9 Finalization crash state machine dan atomic manifest publication

Finalization memakai idempotent journal `copyforward-finalization-journal.v1.jsonl` di evidence directory, terpisah dari `_cf_*` SQLite. Setiap transition append canonical JSON line berisi monotonic sequence, state, timestamp evidence, target path identity, control export digest, target hash bila sudah defined, plan digest, operator/process identity, dan fsync evidence. File dan directory fsync ordering wajib dicatat. Journal tidak pernah ditulis ulang; correction adalah terminal state baru.

State machine normatif:

```text
INIT
→ SELECTION_READY
→ COPYING/RECONCILING
→ DERIVED_REBUILD_COMPLETE
→ STRUCTURAL_VERIFICATION_COMPLETE
→ ECONOMIC_VERIFICATION_COMPLETE
→ TRIGGERS_RESTORED_INVENTORY_VERIFIED
→ FINAL_GATE_WRITTEN
→ CONTROL_EXPORT_WRITTEN
→ CONTROL_EXPORT_VERIFIED
→ CF_DROP_POINT_OF_NO_RESUME_RECORDED
→ CF_OBJECTS_DROPPED
→ FINAL_SCHEMA_HASH_VERIFIED
→ TARGET_CHECKPOINTED_CLOSED_HASHED
→ MANIFEST_TEMP_WRITTEN_FSYNCED
→ SEALED_MANIFEST_RENAMED
```

`FAILED_CLOSED` dapat masuk dari state apa pun. `DISCARD_REQUIRED` adalah terminal bila authority tidak cukup untuk membuktikan target.

Crash matrix wajib:

| Crash window | Expected recovery |
|---|---|
| sebelum `CONTROL_EXPORT_WRITTEN` | resume normal dari `_cf_batch` target |
| setelah export written sebelum export verified | verify ulang export; bila invalid, lanjutkan dari `_cf_*` target dan tulis export baru |
| selama `_cf_*` drop sebelum all-dropped journal | rehydrate control objects dari verified export atau restart finalization dari pre-drop state; jangan seal dari target partial-control tanpa full proof |
| setelah `CF_OBJECTS_DROPPED` sebelum final schema hash | full reverify schema/FK/integrity/row/partition/economic gates; bila tidak bisa karena evidence/control incomplete => `DISCARD_REQUIRED` |
| setelah drop sebelum target close/hash | default discard atau full reverify/reseal; dilarang “resume” berdasar asumsi bahwa drop sudah benar |
| setelah target hash sebelum manifest temp | re-open read-only, re-hash; bila sama lanjut manifest, bila beda discard/reverify |
| setelah manifest temp sebelum rename | hapus/abaikan temp, verify target hash unchanged, tulis temp baru |
| setelah rename | artifact pair `SEALED`; write/checkpoint apa pun setelah hash menginvalidasi seal dan memaksa re-verification/reseal |

Manifest final harus unique temp file + fsync file + atomic rename + fsync directory. Pada Windows, rename/replace semantics diuji end-to-end; tidak boleh overwrite manifest sealed lama. Content hash target diambil setelah checkpoint/close final sesuai runbook. Kill matrix implementation harus assert exact state/recovery per window, bukan hanya proses tidak crash.

### 20.10 Attachment external consistency, resolver, dan security contract

Database snapshot tidak membekukan attachment files. Engine wajib memperlakukan attachment root sebagai external snapshot dependency:

1. Inventory awal seluruh generated attachment storage: canonical objects, quarantine area, orphans/temp shape, count/bytes/hash streaming manifest. Inventory ulang final. Active object yang hilang/berubah tanpa row/state reconcile pada `S_final` adalah failure.
2. `storage_key` harus canonical `objects/<sha2>/<sha4>/<sha>` untuk sha256 hex lowercase 64 chars. Reject traversal, absolute path, separator abnormal, Unicode/case ambiguity, symlink/reparse point, hardlink escape, non-regular file, atau containment escape. Prefix directories juga authoritative: corrupt/non-directory shape fail-closed, tidak fallback.
3. Canonical object path authoritative bila ada. Active missing canonical bytes fail-closed. Quarantined blob boleh resolve lewat controlled quarantine scan deterministic (`quarantine/YYYY/MM/<uuid>` shape sesuai storage HEAD) hanya bila tepat satu candidate, byte size dan SHA-256 cocok, dan resolution digest dicatat. Multiple/ambiguous candidates fail.
4. Copy file streaming chunked dengan max memory `stream_chunk_bytes × concurrent_streams`; hash read/write incremental, byte count cocok, temp file exclusive, fsync, atomic rename, final re-read/verify. `readFileSync` full file dilarang untuk production path.
5. Sparse files, hardlinks, ACL/encryption, case-insensitive collision, Unicode normalization, deepest path, `-wal/-shm` sidecars, temp rename, dan long-path probe masuk preflight machine-readable.
6. Archive-object reference contract: bila active attachment menunjuk sale/payment archive-only, salah satu harus dipilih explicit: target object ditarik sebagai `REFERENCE_COPY`, atau operational resolver/federated evidence bridge owner-approved menjadi hard dependency sebelum GO. Runtime access control tidak boleh throw/hilang diam-diam. Pilihan dicatat dalam boundary manifest.
7. Attachment lifecycle changes antara pre-copy dan final freeze masuk mutable selective reconcile; byte file state direconcile terhadap final DB metadata. Quarantine movement sesudah snapshot tetapi sebelum seal membuat inventory mismatch kecuali state change ada pada `S_final` dan resolver final konsisten.

### 20.11 Canonical database row value encoding dan key ordering

Canonical row/value encoding `CFRVE-1` wajib versioned dan golden-vector tested. Encoding hash memakai SQLite storage class yang dibaca type-safely, bukan representation JS yang ambigu:

```text
NULL    -> tag 0x00
INTEGER -> tag 0x01 + signed 64-bit two's-complement big-endian; read sebagai BigInt-safe
REAL    -> tag 0x02 + IEEE-754 64-bit big-endian bit pattern exact, termasuk signed zero;
           SQLite NaN behavior didokumentasikan dan golden-tested
TEXT    -> tag 0x03 + uint64 byte length + UTF-8 bytes exact, tanpa Unicode normalization
BLOB    -> tag 0x04 + uint64 byte length + raw bytes
```

Row encoding adalah ordered `(column_name canonical, column_declared_type/affinity, value encoding)` sesuai schema inventory. Composite primary key adalah tuple typed values, bukan concatenated string. Separator/length ambiguity dilarang.

Key ordering:

1. Ordering copy/materialization mengikuti declared SQLite collation dan schema version. Untuk `COLLATE NOCASE` atau collation lain yang dapat menghasilkan equality tanpa byte equality, tie-breaker canonical adalah raw CFRVE-1 key bytes lalu remaining PK components.
2. Keyset comparison composite memakai SQL tuple comparison atau materialized ordered key table; tidak ada lexical concatenation.
3. `ORDER BY` berada pada materialized key/read side dan tidak diasumsikan menentukan physical insertion order.
4. BigInt di luar JS safe integer tidak boleh dibulatkan. REAL legacy bit roundtrip dan TEXT invalid UTF-8 edge behavior harus masuk golden vectors.
5. Per-batch target re-read digest memakai encoding sama untuk fail-fast; full source/target verification tetap wajib.

### 20.12 Memory/disk complexity dan measurement model

Memory invariant: heap/RSS tidak linear terhadap total rows. Disk/workspace boleh linear. Complexity matrix minimum:

| Phase | Heap bound | Disk/temp bound | Measurement wajib |
|---|---|---|---|
| schema inventory/config load | O(object count), bukan row count | O(schema inventory) | heap/RSS, object counts, inventory hash |
| hot seed/key materialization | O(batch keys + page cache) | O(selected keys + indexes) | selected rows/bytes, workspace bytes, temp btree peak |
| closure fixpoint | O(SQL page cache + bounded frontier chunk); no Map/Set all rows | O(selected edges + closure keys + temp indexes) | iterations, frontier peak, temp store bytes, wall time |
| batched copy | O(batch rows/bytes actually capped) | target pages + WAL per wave | rows, bytes, batch count, RSS/heap/external |
| attachment copy | O(stream chunk × concurrency) | source bytes copied + temp rename peak | streams, throughput, RSS, file count/bytes/hash time |
| verification/hash | O(stream row/key + digest state) | verification temp indexes bila ada | rows/sec, bytes, RSS/heap, mismatch counts |
| evidence compression/write | O(compression block), no whole-file string | evidence logical + compressed bytes | compression ratio, peak RSS, fsync time |
| finalization | O(manifest line/stream state) | control export + final manifest + journal | fsync/rename/checkpoint duration |

Implementation wajib mendeklarasikan iteration API per query, cursor lifetime, SQLite page cache/temp store posture, max batch rows/bytes, stream concurrency, dan compression implementation. `--max-old-space-size=512` hanya initial budget; proof memakai adversarial closure inflation dan measured RSS/heap/external/arrayBuffers per phase.

Disk model per phase/filesystem:

```text
required_free =
  archive_or_snapshot_bytes
+ target_peak_bytes
+ target_wal_peak_per_wave
+ workspace_peak_bytes_including_indexes_and_wal
+ sqlite_temp_btree_peak
+ evidence_logical_bytes_peak
+ evidence_compressed_or_uncompressed_peak
+ attachment_copy_bytes
+ attachment_temp_rename_peak
+ rollback_retention_or_disposable_copy_bytes
+ filesystem_allocation_granularity_slack
+ safety_margin
```

Preflight harus measured worst-case closure inflation, index amplification, WAL peak per wave, temp artifact peak, sparse/compressed behavior, rollback retention, dan hard minimum owner. Peak diukur selama rehearsal, bukan final size saja. Failure menghasilkan machine-readable reason: exact path, phase, required/available bytes, filesystem type, dan missing measurement. Klaim “environment tidak mendukung” tanpa angka ini tidak valid.

### 20.13 Schema inventory dan migration-load proof

Initializer target wajib membuktikan reconstruction, bukan hanya “schema terlihat sama”:

1. Canonical object inventory dari `sqlite_master` untuk tables, indexes, views, triggers, plus `PRAGMA table_info`, `foreign_key_list`, `index_list/index_info`, `user_version`, object SQL normalized menurut `CF-SCHEMA-NORM-1`, dan sqlite library version. CHECK/default/collation/partial predicates tidak boleh hilang karena hanya embedded DDL.
2. Dua hash berbeda dicatat: `migration_load_inventory_hash` tanpa DML triggers selama copy dan `expected_final_inventory_hash` sesudah trigger restore/cleanup `_cf_*`. Tidak ada nama generik “schema hash” yang ambigu.
3. Target zero-row proof sebelum copy pertama: semua user tables count nol atau seed rows yang memang dikecualikan tercatat di scrub manifest. Scrub dilakukan reverse-topological, memuat rows/keys/hash, sequence effects, page/vacuum posture, dan justification. `INSERT OR REPLACE`/`INSERT OR IGNORE` terhadap seed rows dilarang.
4. Trigger recreation memakai DDL exact dari authoritative inventory. Test final membandingkan normalized SQL plus object name/type/table dependency. Tidak ada handwritten trigger copy yang dapat drift.
5. Migration-load fixture membuktikan historical `bundle_out` copyable karena runtime trigger absent, tetapi verifier counterpart tetap menilai invariant/evidence class. Trigger restore kemudian aktif untuk runtime semantics.
6. Unknown future table/index/trigger/view/column atau perubahan FK/collation/partial predicate membuat classification matrix fail-closed.

### 20.14 Read-only security, rollback, dan data-protection contract

Input acceptance copy engine harus membuktikan executable read-only boundary, bukan prose:

- snapshot/copy dibuka melalui dedicated read-only substrate path; tidak ada fallback ke durable writable opener;
- source file hash before/after read sama; tidak ada process-lock sidecar, WAL checkpoint, journal mode write, permission change, atau metadata mutation yang disebabkan engine;
- file permissions/encryption/copy handling sesuai owner policy;
- substrate proof artifact/version adalah precondition input. Absent proof => STOP.

Disposable-copy/data-protection inventory wajib memuat archive copy, workspace, shadow target, temp files, extracted attachment copies, evidence plaintext/encrypted forms, rehearsal copies, dan rollback copies. Untuk setiap item dicatat encryption-at-rest, ACL/owner, retention deadline, destruction method, secure-delete limitation pada SSD/copy-on-write filesystem, witness signature owner, dan final disposition evidence. Rollback drill membuktikan writes pasca-cutover masuk quarantine/replay procedure; tidak ada reverse merge otomatis.

### 20.15 Production measurement dan closure-inflation decision budget

Selain histogram lama, preflight production wajib menghasilkan signed/witnessed counts dan age histogram untuk tails berikut: open/partial receivable beserta pre-`E0` allocation/payment lineage, unverified refund claims, open cash sessions, active opname highwater gap, unresolved clearing lots per dimension, unreviewed fraud findings, potentially returnable pre-`E0` sales, attachment missing/quarantine/byte distribution, malformed/postdated/exact-boundary timestamps, dan closure inflation estimate per atomic group.

Output preflight harus memberi decision budget eksplisit:

- `GO_14D`: closure volume/memory/disk/freeze time berada di bawah threshold owner;
- `RENEGOTIATE_WINDOW`: hot seed dapat diubah tanpa mengorbankan state/lineage closure;
- `FALLBACK_CHUNKED_FULL_MIGRATION`: closure inflation membuat selective copy tidak lagi memberi benefit;
- `NO_GO`: correctness dependency absent atau tail tidak dapat diputuskan.

Threshold angka adalah owner decision dan tidak boleh dipilih agent. Measurement harus menyertakan confidence/method, bukan fixture mean. Bila salah satu tail menarik sebagian besar history, engine tidak boleh “tetap GO karena 14 hari”.

### 20.16 Dependency and acceptance contract non-circular

Lane 21 hanya boleh acceptance terhadap artefak yang dapat dibuktikan dalam boundary-nya. Matrix dependency berikut mengikat:

| Concern | WS-03d/Lane 21 proves itself | Required input artifact/decision | Downstream hard gate, outside Lane 21 completion |
|---|---|---|---|
| selection/closure/copy/crash/verification | executable engine, matrix oracle, fixtures, metrics, signed manifests | schema HEAD, owner implementation gate, read-only substrate proof | production rehearsal WS-04 |
| baseline economics | verifier equations and fail-closed artifact binding | signed `copyforward-baseline-artifact.v1` WS-03c with correct grain/version | WS-03c owner signoff; federated report equivalence WS-03e |
| row-partition consumption | manifest generation/verification | agreed consumer contract version | boundary-aware EM6/EM7 and WS-03e implementation; chain smoke post-integration |
| key/idempotency | registry/highwater manifest complete and handoff signed | logical-key overlay owner/domain decisions | runtime/final-migration allocator and first-write no-reuse proof |
| returnable sale | measurement/hard stop/copy according to selected strategy | owner strategy decision: resolver/capsule/copy threshold/max-age | operational resolver or capsule implementation if strategy requires it |
| fraud coverage | checkpoint rebind and gate verification | final scan evidence or unscanned-tail owner quarantine | fraud runtime/scanner integration |
| attachment external consistency | streaming copy/resolver/manifest tests | attachment root snapshot/access policy | archive-object operational bridge if reference policy requires it |

Tidak ada acceptance “chain smoke EM6” sebagai completion tunggal Lane 21 bila EM6 boundary-aware belum owner-authorized. Tidak ada acceptance “executable runtime enforcement” yang seolah diproduksi WS-03d padahal enforcement berada post-conversion. Tidak ada scale acceptance dengan escape hatch “bila environment mendukung”; setiap scale yang tidak dijalankan harus punya exact environmental failure: hardware, disk free, memory limit, timeout, error text, scale terakhir berhasil, dan metrics.


### 20.17 Nonfatal hardening invariants yang tetap wajib

Amendment nonfatal dari adversarial review tetap normatif:

1. **Graph proof.** Implementation evidence wajib memuat machine-readable dependency graph digest, topological levels, skipped no-copy nodes, intra-table self-edge ordering proof, dan cycle certificate/failure reason. Copy waves hanya operator grouping dan tidak pernah menjadi ordering proof.
2. **FK deferment/retraction exactness.** `PRAGMA defer_foreign_keys=ON` hanya transaction-scoped untuk parent/child yang commit bersama. Self-reference memakai row-level DAG proof. Retraction dilakukan reverse-topological per checkpointed batch atau satu deferred transaction yang mencakup seluruh dependent range; partial retraction resume harus exact dan tidak meninggalkan FK violation di luar transaction.
3. **Batch insert exactness.** Composite/collation/self-reference keys memakai materialized ordered key table atau SQL tuple comparison. `ORDER BY` berada di materialized read side, bukan asumsi physical insertion order. Snapshot binding harus membuat double-scan digest dan insert membaca row set identical; per-batch target re-read digest wajib fail-fast.
4. **Classification rationale.** Untuk seluruh 111 tables, implementation matrix/config wajib menyimpan rationale fields: mutability, sensitivity/security effect, economic effect, operational continuity need, archive reachability, owner decision dependency, dan archive-only justification. Khusus `auth_login_throttle`, versioned posting rule sets/lines, customer merge plans/members, backup config/key epochs, dan future unknown tables memerlukan owner/domain decision explicit atau fail-closed. Exhaustive classification tidak boleh disamakan dengan correct classification tanpa rationale ini.
5. **Closure inflation budget.** Production histogram harus menghasilkan closure-inflation estimate dengan method/confidence dan owner thresholds. Bila threshold absent atau estimate melebihi budget, output adalah renegotiate/fallback/NO-GO decision request, bukan silent GO.
6. **Evidence preservation.** Failure evidence lama tidak boleh ditimpa. Canonical logical identity memakai uncompressed bytes/document digest walau transport compressed; compressed artifacts adalah derived representation.

---

## 21. Amendment R3 — authoritative implementation contract pack

Tanggal amendment: 2026-12-18. Sumber normatif: `docs/reviews/copy-forward-adversarial-r2-2026-12.md`. Section ini adalah **authoritative overlay di atas section 20**; bila prose lama berbeda, section 21 menang. Ini tetap bukan izin implementasi dan tidak membuka owner gate. Sinkronisasi memakai dokumen WS-03c/archive boundary dan WS-03e/federated bridge yang tersedia pada HEAD base ini; lane ini tidak mengedit file mereka. Bila lane lain belum meratifikasi mapping/artifact contract yang sama, artifact mereka bukan input production-valid Lane 21.

### 21.1 `CF-LANG-1` — dual-clock vocabulary dan enum mapping

Bare `T0` dilarang dalam artifact/implementasi baru karena sudah berarti dua hal berbeda.

| Symbol | Meaning exact | Legacy alias mapping |
|---|---|---|
| `E0` | economic/business-effect cutoff instant UTC; date-only `B0` dievaluasi timezone compiler | copy-forward R2 `T0`; archive `T0Utc`; federated `E0` |
| `P0` | physical baseline-input membership cut: typed boundary vector per table pada input yang benar-benar menurunkan signed baseline artifact | tidak ada di R2; R2 mengaburkannya sebagai `T0`/digest |
| `H` | final freeze membership/ownership boundary: typed boundary vector per table pada `S_final`; `H.utc` hanya timestamp observasi freeze | copy-forward R2 `H`; federated bridge `T0` ingestion cutoff |

`H` bukan satu integer/timestamp bisnis. Untuk setiap table `T`, `H_T` memakai typed boundary union WS-03c (`INTEGER_HIGHWATER`, `MEMBERSHIP_DIGEST`, `TUPLE_MEMBERSHIP_DIGEST`, atau `MUTABLE_FULL_REFRESH`). `P0_T` memakai union sama tetapi menunjuk input baseline. Nilai `P0_T` dan `H_T` dapat kebetulan sama pada freeze quiet, tetapi role/label tidak boleh disamakan. Physical ownership tidak diputuskan dengan membandingkan business timestamp terhadap `H.utc`.

Partition migration authoritative tetap `CF-PARTITION-ENUM-V1`:

```text
EXACT_ACTIVITY_COPY | BASELINE_EFFECT | REFERENCE_COPY |
ARCHIVE_ONLY_DETAIL | REJECT_QUARANTINED
```

`COPY_FORWARD_ACTIVITY` dan `EXACT_NEW` bukan migration partition output Lane 21; keduanya visibility/origin class consumer. Translation normatif `CF-BRIDGE-VISIBILITY-MAP-V1`:

| migration partition / row origin | bridge visibility/provenance |
|---|---|
| `EXACT_ACTIVITY_COPY` physically copied dari archive/source pre-migration | `COPY_FORWARD_ACTIVITY` |
| row baru pertama kali ditulis runtime exact setelah cutover | `EXACT_NEW` |
| `BASELINE_EFFECT` | tetap `BASELINE_EFFECT`, `not_activity` walau physically copied |
| `REFERENCE_COPY` | tetap `REFERENCE_COPY`, `not_activity` walau physically copied |
| `ARCHIVE_ONLY_DETAIL` | `ARCHIVE_ONLY` pada visibility bridge |
| `REJECT_QUARANTINED` | `QUARANTINED` pada visibility bridge |

Row-partition manifest wajib memuat `partitionEnumVersion="CF-PARTITION-ENUM-V1"`; projection/bridge artifact yang menerjemahkannya wajib memuat `visibilityMapVersion="CF-BRIDGE-VISIBILITY-MAP-V1"`. Consumer yang memakai enum lain tanpa translation manifest fail-closed.

### 21.2 `CF-BMO-1` — baseline timing dan row-level membership oracle

`copyforward-baseline-artifact.v1` valid untuk Lane 21 hanya bila memuat `economicCutoff=E0`, timezone/compiler evidence, dan `baselineInputBoundary=P0` typed per table. Oracle wajib terdiri dari pair content-addressed:

- `baseline-membership-oracle-manifest.v1`: canonical JSON berisi schema/version, source snapshot identity, `P0`, per-table boundary kind/key columns/count/key digest/row digest, ordering proof, chunk count/bytes/digests, totals, inclusion count per grain, algorithm versions, signature envelope.
- `baseline-membership-oracle-rows.v1.jsonl`: canonical JSONL sorted lexicographically by `(tableName, primaryKey.tupleHex)`. Setiap row pada typed universe `P0` muncul tepat satu kali; digest-only aggregate tidak cukup.

Setiap oracle row memakai canonical sorted keys:

```text
artifactSchema="kasir-sendiri.copyforward-baseline-membership-row.v1"
tableName:string
primaryKey:CfKey
boundaryPosition:CfTypedValue|null
baselineMembership:"INCLUDED_IN_BASELINE"|"PRESENT_AT_P0_NO_BASELINE_EFFECT"
baselineGrainRefs:string[]
baselineRowDigests:hex-sha256[]
economicEffectRuleId:string
sourceRowDigest:hex-sha256
```

Manifest mereconcile stream count terhadap typed boundary `P0` per table. `PRESENT_AT_P0_NO_BASELINE_EFFECT` berarti row ada tetapi tidak mempunyai economic effect pada grain baseline; ia bukan late-backdated. Absence berarti tidak ada pada input baseline, bukan “sengaja excluded”.

Truth table exact:

| economically material? | effect vs `E0` | oracle membership | result |
|---|---|---|---|
| no | any | any | `REFERENCE_COPY`/`ARCHIVE_ONLY_DETAIL` sesuai closure |
| yes | `>=E0` | any | `EXACT_ACTIVITY_COPY`; apply effect once post-baseline |
| yes | `<E0` | `INCLUDED_IN_BASELINE` | `BASELINE_EFFECT` + represented |
| yes | `<E0` | absent / not present at `P0` | `BASELINE_EFFECT` + `LATE_BACKDATED_NOT_IN_T0_BASELINE`; apply once as post-baseline adjustment |
| yes | `<E0` | `PRESENT_AT_P0_NO_BASELINE_EFFECT` | contradiction; quarantine/STOP |
| unknown/malformed | any | any | quarantine/STOP |

Reason literal R2 `ALREADY_REPRESENTED_IN_T0_BASELINE`/`LATE_BACKDATED_NOT_IN_T0_BASELINE` dipertahankan untuk compatibility v1 tetapi semantik authoritative-nya adalah `E0/P0`. Minor additive version boleh menambah canonical names berbasis `P0` asal translation exact tersedia.

`effect()` harus machine-readable sebagai `effect-algebra.v1`. Minimum movement rules HEAD: `sale` qty negatif pada `from_loc` dengan cost evidence; `purchase` qty positif pada `to_loc`; `transfer` satu fact transfer negatif/positif pada dua lokasi dengan cost basis sama dan tanpa double-count; `adjust` signed qty satu location dengan valued/unvalued/source explicit; `bundle_out` qty negatif pada `from_loc` dengan cost exception explicit; reversal/adjustment/opname inverse/signed effect hanya melalui explicit linkage, bukan inferensi sign. Unknown movement/effect rule membuat engine STOP. Accounting, receivable, clearing, cash, dan opname algebra memakai grain WS-03c; Lane 21 memverifikasi input digest, oracle row digest, grain refs, dan algorithm versions, bukan menulis ulang economics.

### 21.3 `CF-MUT-1` — mutable selective matrix dan reconcile algebra

Final closeout mempunyai enam forms. Form baru mengisi hole mutable rows yang pertama kali masuk selection setelah online pre-copy:

1. final selection recompute dari `S_final`;
2. immutable append-only delta;
3. **inserted-mutable-row delta**: row mutable selective baru/pertama kali selected pada `S_final` dimasukkan bila PK belum ada di target dan atomic closure group lengkap. Row disalin pada state final, bukan state online cache; row-content verification tetap berjalan;
4. mutable selective row-content reconcile;
5. mutable full-reference reconcile;
6. selection retraction.

`selection-matrix.v1`/mutable artifact wajib per table memuat `primaryKey`, `initialStates[]`, `terminalStates[]`, `mutableColumns[]`, `immutableColumns[]`, `allowedTransitions[]=(fromState,toState,writableColumns,guardRuleId)`, `immutableAfterTerminal`, `insertedMutableRowBehavior`, `driftPolicy`. Kolom yang tidak ada dalam `mutableColumns` immutable by default; wildcard dilarang.

Whitelist normatif minimum HEAD:

| table | mutable columns / transition contract ringkas |
|---|---|
| `accounting_drawer_variance_decisions` | hanya `status`; `active→superseded` dengan successor valid `supersedes_decision_id`; semua economic/payload/journal/idempotency immutable. Wajib fixture. |
| `approvals` | `status`, approver/decision, `wrong_attempts`, consume, revoke fields. Legal: `pending→approved/rejected/expired/cancelled/revoked`; `approved→expired/revoked/consumed`; terminal immutable. Payload/requester/request/expires/code material immutable. |
| `cash_sessions` | close lifecycle `closed_at,expected_cash,counted_cash,difference,close_note,closed_by,close_idempotency_key`; open/unclosed→closed exactly once. Identity/opening/location/cashier/open idempotency immutable. |
| `stock_opname_sessions` | lifecycle `status,version,review_payload_hash,approved_by_user_id,approved_at,posted_at,posting_idempotency_key,cancelled_at,cancelled_by_user_id,cancel_reason,updated_at`; state machine domain only; posted/cancelled terminal. Identity/document/location/count_mode/highwater/creation immutable. |
| `stock_opname_lines` | `state,version,final_observation_id,final_variance_qty_scaled,final_unit_cost_minor,final_variance_amount_minor,reason_code,review_note,updated_at`; pending/counted/recount/accepted/excluded→posted sesuai session; posted immutable. `(session_id,item_id,line_no)`, unit snapshot, creation identity immutable. |
| `refund_repayment_claims` | `status`, verification, cancellation, `updated_at`; `unverified→verified/cancelled`; terminal immutable. Amount/refund/return identity immutable. |
| `attachments` | `status,review_state,reviewed_at,reviewed_by,review_reason,tombstoned_at,tombstoned_by,tombstone_reason`; review/tombstone/quarantine lifecycle only. Blob linkage/file metadata/uploader/upload/idempotency immutable. Tombstoned terminal; quarantined bukan license byte mutation. |
| `attachment_blobs` | `state,quarantined_at,quarantined_by,quarantine_reason`; `active→quarantined` only melalui controlled move. Hash/storage key/bytes/mime/first-seen immutable. |
| `fraud_scan_runs` | `status,completed_at,*_highwater*,coverage,error_summary`; `running→complete/failed` only. Trigger menjadikan non-running immutable. Identity/policy/rule/trigger/start/generation immutable. |
| `receivable_reminder_deliveries` | `status,error,retry_count,sent_at,updated_at`; delivery lifecycle only; recipient/channel/business date/message identity immutable. |
| `receivable_reminder_outbox_items` | `status,error,updated_at`; outbox lifecycle only; delivery/invoice/bucket/recipient/channel/amount identity immutable. |
| `receivable_reminder_runs` | `status,finished_at,error,documents_count,candidates_count,deliveries_created,sent_count`; run completion lifecycle only; trigger/business date/start/actor immutable. |
| `receivable_reminder_snoozes` | `revoked_at,revoked_by,revoke_reason`; active/unrevoked→revoked only; target/window/reason/creator immutable. |
| `accounting_opening_balance_batches` | `status,journal_id,approved_by,approval_id,posting_idempotency_key,updated_at`; `draft→approved→posted`; posted terminal. Canonical hash/evidence/source/cutover/creation/idempotency immutable. |
| `fraud_policy_active` | singleton current-state `policy_version_id,activated_at,activated_by_user_id,activation_audit_id`; replace/reconcile harus membuktikan activation audit lineage. |
| `inventory_adjustments` | immutable pada schema HEAD karena trigger melarang update/delete; `journal_state` tidak boleh overwrite. Legacy pre-trigger mismatch adalah evidence mismatch fail-closed. |

Immutable-field drift adalah `SOURCE_BINDING_MISMATCH`/`IMMUTABLE_FIELD_DRIFT` dan fail-closed; engine tidak overwrite. Update mutable fields hanya sah bila transition guard cocok dan final row hash equal source canonical row hash.

### 21.4 `CF-RES-2` — resolver inventory generated from HEAD

Resolver inventory adalah generated machine artifact, bukan prose. `copyforward-resolver-inventory.v1` dibuat dari static scan HEAD dan distinct values aktual snapshot fixture untuk audit object types, attachment link object types, fraud source types, journal source types, approval payload references, reminder `target_type`, dan posting payload identities. Entry wajib memuat reference type, storage surface, target kind (`ENTITY_ROW|DERIVED_OR_LOGICAL|NON_ENTITY_EVENT|EXTERNAL_ARTIFACT|UNKNOWN_FORBIDDEN`), canonical target/key bila entity, id type/collation/nullability, copy eligibility, reverse closure edge, non-entity behavior, evidence path, generation/version, resolver rule digest.

Minimum HEAD seed wajib ada atau validation fail:

- entity audit object types: `accounting_account`, `accounting_channel_custody`, `accounting_journal`, `accounting_opening_balance_batch`, `accounting_posting_rule_set`, `accounting_settlement_evidence`, `approval`, `auth_device`, `auth_device_enrollment`, `auth_role`, `auth_user`, `backup`, `backup_copy`, `backup_key_epoch`, `cash_session`, `fraud_finding`, `fraud_policy_version`, `fraud_scan_run`, `inventory_item`, `payment_bank`, `receivable_payment`, `receivable_reminder_recipient`, `refund_repayment_claim`, `restore_incarnation`, `sale_document`, `sales_return_document`, `sales_return_reversal`, `stock_opname_session`, `transaction_attachment`.
- logical/config/non-entity audit object types: `auth_config`, `auth_login`, `auth_session`, `backup_catalog_config`, `customer_merge`, `exact_money_operator_evidence`, `fraud_finding_list`, `fraud_scan`, `http_route`, `movement_ref`, `receivable_invoice`, `receivable_reminder_config`. Entry menyatakan apakah audit row cukup evidence copy, menarik logical entity dari payload canonical, atau keduanya. `object_id NULL` legal hanya bila `nullObjectIdPolicy="EVENT_SCOPE"`; selain itu NULL/missing quarantine.
- fraud source types minimum: `cash_session`, `sale_line`, `sale_document`, `movement`, `sales_return_document`, `refund_allocation`, `audit_event`, `sales_return_line`, `refund_repayment_claim`; generation current `unanchored-baseline`, tetapi inventory versioned untuk generation baru.
- attachment links: `sale_document→sale_documents.ref_id` exact TEXT; `payment_allocation→payment_allocations.id` canonical integer decimal. Audit object type `transaction_attachment→attachments.id`; jangan samakan dengan link target.
- journal/posting source types minimum: `sale`, `purchase`, `transfer`, `adjustment`, `inventory_reversal`, `sales_return`, `sales_return_refund_clearing`, `refund_repayment_claim`, `receivable_payment`, `receivable_payment_reversal`, `opening_balance`, `settlement`, `drawer_variance`. Setiap posting payload/action identity wajib schema ref.

Canonical object id rules: storage TEXT byte-exact; no trim/case-fold/Unicode normalization. Integer target memakai canonical decimal ASCII tanpa plus/leading zero dalam int64. Composite/logical id memakai `CfKey`. Numeric-looking TEXT untuk TEXT PK tetap TEXT. Ambiguity `"001"` vs `1` quarantine kecuali registry eksplisit legacy alias. Unknown type/generation/missing target/ambiguous target/
payload tanpa schema fail-closed. Resolver existence output exact: `SELECTED|ARCHIVE_ONLY|MISSING|AMBIGUOUS|NON_ENTITY|QUARANTINED`.

### 21.5 `CF-SCHEMA-SET-1` — machine artifact schemas dan canonical envelope

Canonical JSON copy-forward adalah `kasir-sendiri-canonical-json-sha256-v1` boundary suite: key sort UTF-16, no trailing newline, duplicate key reject, bigint decimal string, non-finite reject, strings byte-preserving tanpa Unicode normalization. JSONL adalah sequence canonical JSON values, satu `\n` terminator per line, digest streaming atas bytes exact. Federated wire/display JSON tidak boleh menggantikan envelope ini.

Common types:

```text
CfHex32      = 64 lowercase hex chars sha256 digest
CfTypedValue = {"t":"null"}
             | {"t":"integer","v":"decimal-int64"}
             | {"t":"real","bits":"16 lowercase hex IEEE754 bits"}
             | {"t":"text","hex":"lowercase hex UTF-8 bytes exact"}
             | {"t":"blob","hex":"lowercase hex raw bytes"}
CfKeyPart    = {"name":string,"value":CfTypedValue,"collation":string|null}
CfKey        = {"keyVersion":1,"parts":CfKeyPart[],"tupleHex":lowercase hex}
```

`tupleHex` adalah hex canonical tuple bytes boundary suite. TEXT invalid UTF-8 tidak boleh dibaca lewat replacement character. Implementation wajib byte-exact blob/hex reflection atau driver binary access; bila tidak mungkin, row quarantine `CFRVE_TEXT_BYTE_ACCESS_UNAVAILABLE`. `CFRVE-1` section 20.11 diamendemen menjadi profile boundary canonicalization suite: length prefix TEXT/BLOB memakai `u32be` sesuai WS-03c, bukan uint64 prose R2. Belum ada production artifact CFRVE R2, jadi tidak ada migration artifact lama; fixture eksperimental R2 invalid.

Signature envelope `copyforward-artifact-envelope.v1` memuat `artifactRole`, `artifactSchema`, `artifactVersion`, `artifactContentId`, `payloadBytes`, `payloadSha256`, `canonicalization`, `producer`, `sourceSnapshotIdentity`, `schemaDescriptorRef`, `boundaryManifestRef`, `signerKeyEpoch`, `signatureAlgorithm`, `signaturePayloadDomain`, `signature`, `witnessRefs[]`. Cryptography/trust chain persis memakai `archive-cutoff-trust-bundle.v1`; Lane 21 tidak memilih algoritma sendiri. Unknown critical field/version fail. Compatibility: major change wajib schema/version baru; minor additive hanya field non-critical dalam `extensions` namespaced dan tidak mengubah digest/semantics; consumer v1 boleh reject minor unknown.

Schema machine minimum wajib ada sebelum implementation dispatch:

1. `copyforward-selection-matrix.v1`: matrix metadata/digest, schema binding, `E0/P0/H`, partition enum version, entries seluruh 111 tables plus selective entries 49 tables. Entry selective memuat key, mutation class, `CF-MUT-1` ref, temporal rule, seed predicate AST, forward/reverse edges, resolver refs, nullable FK policy, atomic group, precedence integer, archive rationale, positive/negative fixture ids. Predicate AST closed-set `AND|OR|NOT|COMPARE_TIME|STATE_AT|IN_STATE|RESOLVES_TO|FK_EXISTS|GROUP_MEMBER|MEMBERSHIP_PRESENT|LITERAL|COLUMN_REF`; free-form SQL/JavaScript dilarang.
2. `copyforward-baseline-artifact.v1` reader contract: fields R2 plus `economicCutoffE0`, `baselineInputBoundaryP0`, `membershipOracleManifestRef`, `membershipOracleRowsRef`, `effectAlgebraRef`, per-grain input/output/count/digest refs, exception rows, source boundary refs. Artifact WS-03c yang hanya final-highwater digest tanpa oracle bukan input valid.
3. `copyforward-row-partition-manifest.v1.jsonl`: one row per copied row dengan `tableName`, `primaryKey:CfKey`, `partition`, `partitionEnumVersion`, `reasonCodes[]`, `closureGroupId`, `closurePathDigest`, `baselineEquationRef|null`, `baselineMembershipRef|null`, `sourceRowDigest`, `selectionMatrixDigest`, `selectionAlgorithmVersion`, `lineageOrigin`, `artifactSchema`.
4. `copyforward-archive-only-complement.v1`: canonical entries per `(table,partition)` berisi source row count, canonical key digest, row digest bila required, first/last key bila meaningful, typed boundary ref, exclusion rationale, complement stream refs bila key-level proof diperlukan. Completeness equation direcompute.
5. `copyforward-key-highwater-manifest.v1` + idempotency registry: JSONL entries typed, key columns/types/collation, boundary kind, highwater/sequence typed values, archive tail presence, key membership digest, row count, unique/partial predicate representation, sqlite_sequence evidence, enforcement handoff digest. Composite keys memakai `CfKey`; concatenation dilarang.
6. `copyforward-finalization-journal.v1.jsonl`: schema 21.6.
7. `copyforward-schema-inventory.v1`/schema signature artifact: canonical schema descriptor 21.9, migration-load hash, expected final hash, object SQL digests, trigger omission/restoration proof, zero-row/scrub refs, sqlite library version.
8. `copyforward-attachment-manifest.v1`: scan/copy entries dan freeze proof refs 21.7.
9. `copyforward-scale-profile.v1`: fixture profile input/output 21.8.
10. `copyforward-logical-lineage-companion.v1`: one canonical row per copied logical fact dengan `logicalFactIdentity`, `originalSourceIdentity`, `physicalCopyIdentity`, `lineageParentIdentity|null`, upstream partition class, reason codes, baseline equation ref/null, closure group/path digest, source row digest, row partition manifest binding, dan artifact content digest. Row count/digest harus reconcile exact dengan `copyforward-row-partition-manifest.v1.jsonl`; missing/extra/mismatched lineage fail-closed.
11. `copyforward-movement-ordinal-manifest.v1`: algorithm/order proof version, source snapshot identity, canonical movement key→dense ordinal `1..N`, count/highwater `N`, per-table digest, total digest, WS-03c movement-ordering-proof ref, key/highwater registry binding, signature/witness refs. Manifest ini consumer contract untuk inventory valuation/kartu stok/opname dan allocator proof `N+1` pasca-cutover.

Semua schema wajib punya golden positive/negative vectors: missing critical field, unknown version, duplicate key JSON, wrong typed value representation, key tuple mismatch, signature/domain mismatch, digest mismatch, compatibility rejection.

### 21.6 `CF-FIN-REC-1` — finalization hash-chain dan recovery rename window

Journal line canonical fields:

```text
artifactSchema="kasir-sendiri.copyforward-finalization-journal-line.v1"
sequence:int decimal string monotonic +1
state:string
timestampUtc:string canonical instant
targetPathIdentity:string
targetSha256:CfHex32|null
manifestTempPathIdentity:string|null
manifestFinalPathIdentity:string|null
manifestPayloadSha256:CfHex32|null
planDigest:CfHex32
controlExportDigest:CfHex32|null
processIdentity:string
fsyncEvidence:{fileFsynced:boolean,directoryFsynced:boolean}
recoveryAction:string|null
prevLineSha256:CfHex32   -- genesis 64 zeros
lineSha256:CfHex32       -- sha256 canonical JSON line without this field
```

Ordering publication final manifest wajib: tulis unique temp + fsync file; append+fsync intent `MANIFEST_RENAME_INTENT`; atomic rename no-overwrite; fsync directory; append+fsync completion `SEALED_MANIFEST_RENAMED`.

Recovery reconcile exact:

| observed state | action |
|---|---|
| final exists, hash/signature/sidecar valid, target hash unchanged | adopt as sealed; append missing completion idempotently |
| final exists tetapi hash/signature/sidecar mismatch atau target hash changed | `FAILED_CLOSED`/`DISCARD_REQUIRED`; jangan overwrite/delete/rename final; operator quarantine required |
| final absent, temp exists/hash equals intent, target unchanged | verify temp lalu retry atomic rename once; fsync directory/completion |
| final absent, temp missing/corrupt/intent absent | discard/ignore temp, re-open/re-hash target read-only, publish new unique temp from verified state |
| journal truncated, sequence gap, hash-chain mismatch, contradictory lines | STOP `JOURNAL_CORRUPT`; no adoption/rewrite/repair-by-deletion |
| rename result unknown karena crash syscall | probe final exactly as above; never assume success/failure |

`NO-OVERWRITE`/`NO-DELETE` absolute untuk final sealed artifact. Recovery boleh membuat artifact generation baru unique, tetapi tidak menghapus bukti corrupt/uncertain; disposition operator dicatat. Kill matrix wajib crash sebelum intent, sesudah intent sebelum rename, selama rename, sesudah rename sebelum directory fsync, dan sesudah directory fsync sebelum completion.

### 21.7 `CF-ATT-FREEZE-1` — attachment freeze/scan protocol

Database freeze tidak membekukan filesystem. Attachment root valid hanya dengan salah satu mode evidence:

1. `FS_SNAPSHOT`: filesystem snapshot/read-only frozen view dengan proof technology-specific; atau
2. `COPY_PLUS_ATTESTED_FREEZE`: streaming pre-copy + final rescan dengan signed write-fence attestation bahwa create/update/delete/rename/quarantine moves pada root dilarang sejak fence sampai final scan selesai. Attestation tanpa enforcement evidence hanya rehearsal input, bukan production GO.

Protocol wajib: pre-scan `A` deterministic lexicographic canonical relative paths regular files only; catat storage class (`object|quarantine|orphan|temp`), size, sha256 streaming, hardlink/sparse/reparse/ACL/case/unicode properties, root identity; mtime diagnostic only. Copy pass streaming chunked active/quarantined objects yang dibutuhkan metadata `S_final`: incremental read/write hash, byte count, temp exclusive, fsync, atomic rename, final re-read. Final scan `B` setelah `S_final` dan selama fence membandingkan scan manifests. Added object yang dibutuhkan rows final boleh delta-copy hanya bila tercakup scan `B` sebelum copy delta dan fence tetap aktif sampai verify selesai. Removed active object fail; changed object/hash/size fail; quarantine move valid hanya bila DB final metadata/state dan exactly-one controlled candidate cocok.

Zero-window proof: scan `B` harus selesai sebelum fence dibuka; manifest mencatat fence start/end, scan start/end, actor, root, enforcement evidence. Scan-to-scan tidak membuktikan temporary mutation; write fence/snapshot adalah precondition. Retry policy: target write/hash verification transient boleh retry tepat satu kali setelah temp dibersihkan; source hash mismatch, source size mutation, missing active object, containment/symlink violation, ambiguous quarantine, atau scan-manifest mismatch STOP tanpa retry. Retry kedua dilarang.

Canonical object id attachment mengikuti 21.4. Archive-object access contract `ArchiveAttachmentAccess.v1` bila owner memilih bridge/resolver harus menyediakan logical operation `resolveArchiveObject(objectType,canonicalObjectId)` yang mengembalikan `ARCHIVE_ONLY_RESOLVABLE` + owner/location/permission proof + byte availability class, atau fail-closed `ARCHIVE_OBJECT_UNAVAILABLE`; generic throw/404 tanpa provenance tidak valid. Contract version, evidence artifact, permission/redaction matrix harus owner-ratified sebelum production seal. Tanpa itu engine menarik target object sebagai `REFERENCE_COPY` atau STOP sesuai owner strategy.

### 21.8 `CF-SCALE-PROD-1` — production-shaped scale fixture contract

Scale acceptance memakai `adversarial-floor` deterministic minimum dan `production-shaped` generated dari signed production histogram/preflight. Production fixture harus cocok measured shape dalam tolerance owner atau deviation exact dicatat; uniform fixture tidak cukup.

Input profile wajib memuat scale sale count, rows per table, closure inflation per atomic group, lineage depth distribution, mutable churn pre-copy/freeze, audit volume, attachment count/bytes distribution, malformed/backdated/postdated rates, key types/composite ratio, archive-only tail ratio, hardware/OS/filesystem envelope, memory/disk budget inputs, random seed. Output harness wajib actual histograms, bukan hanya totals.

Adversarial-floor minimum pada setiap scale 100k/250k/500k/1M sale documents:

| dimension | floor shape |
|---|---|
| base ratios evidence current | movements/sale mean 1.73895; payment allocations/sale 1.0; journal entries/sale 1.05153; journal lines/sale 5.23793; core rows/sale 10.02841 |
| closure inflation | scenarios 1x, mean fixture ±4x hot rows, adversarial 8x pada 1% sale clusters; closure groups 1/10/100/1000-row fanout |
| lineage depth | reversal/correction chains depth 0 dominant plus depth 1,2,5,10,64; recursive fraud review chains depth ≥32 |
| mutable churn | ≥1% copied selective rows legal mutable changes antara pre-copy/freeze; 0.1% immutable drift negative; inserted-mutable rows ≥0.1% per mutable table class |
| audit/evidence | ≥3 audit events per sale-equivalent hot window plus 10-year archive tail; polymorphic non-entity events included |
| attachments | 50% 50–250 KiB, 40% 250KiB–2MiB, 9% 2–8MiB, 1% 8–32MiB; unicode/NFC-NFD lookalike, case-collision probe, deep near-240-char paths, quarantine candidates single/multiple/missing |
| boundary cases | exact-`E0`, one microsecond before/after, ingestion-new backdated rows, malformed/postdated dates, TEXT/composite/integer explicit-id holes |
| memory/disk | measure per phase RSS/heap/external/arrayBuffers, workspace bytes/index amplification, SQLite temp btree peak, WAL peak per wave, attachment temp peak, wall time/CPU, filesystem slack. `--max-old-space-size=512` initial input only |
| failure injection | kill/resume critical phases, rename/journal crash windows, attachment corruption, disk full/path too long, schema drift, resolver unknown, oracle missing/digest mismatch |

Production-shaped fixture wajib percentiles P50/P90/P99/max untuk closure group size, lineage depth, attachment bytes/count per object, audit rows per entity, mutable churn, open tails, closure inflation. Angka threshold owner tidak dipilih agent. Bila scale tidak dapat dijalankan, failure report machine-readable memuat exact OS/hardware/RAM/free disk per volume/filesystem, Node/SQLite versions, command, timeout, stderr/error text, highest completed scale, measured metrics, missing measurement, dan environmental-vs-correctness classification.

### 21.9 `CF-SCHEMA-NORM-1` — schema inventory normalization exact

`CF-SCHEMA-NORM-1` adalah structured canonical schema descriptor, bukan normalisasi whitespace ad hoc. Setiap schema artifact memuat:

```text
schemaDescriptorVersion="CF-SCHEMA-NORM-1"
sqliteVersion, userVersion, applicationSchemaVersion, migrationPathIdentity
tables[]: name exact, type, sqlSha256, sqlBytes, rootPage diagnostic,
  columns[] from PRAGMA table_xinfo {cid,name,declaredType,notNull,
    defaultValueExact,pkOrdinal,hidden/generatedKind,collation/affinity derived},
  foreignKeys[] ordered from PRAGMA foreign_key_list,
  checks/unique/generated constraints structured when available
indexes[]: name,table,origin,partial,unique,sqlSha256/sqlBytes,
  columns[] from PRAGMA index_xinfo {seqno,cid,name,descending,collseqno,key,expressionMarker}
triggers[]/views[]: name,table,type,sqlSha256,sqlBytes,dependencyNames
sqliteSequenceState optional evidence
```

Comparison authoritative memakai structured descriptor. Raw object SQL tetap required byte-exact evidence/recreate source. Karena migration-load target dikontrol penuh, target harus recreate DDL byte-identical untuk trigger/index/view objects yang dimaksud; whitespace-equivalent tetapi byte-berbeda adalah mismatch konservatif fail-closed. `PRAGMA index_xinfo` wajib, bukan hanya `index_info`, sehingga descending/collation/key-vs-auxiliary/expression marker tidak hilang. Untuk partial/expression indexes, `sqlBytes/sqlSha256` plus structured extraction harus cocok; extractor yang tidak mendukung grammar object fail-closed. Collation, CHECK, default exact expression, generated/hidden columns, FK actions/deferrability, partial predicates critical.

Migration-load fixture matrix minimum:

| fixture class | required proof |
|---|---|
| clean current schema target | zero-row/scrub evidence, migration-load inventory hash, final inventory hash after trigger restore |
| historical `bundle_out` evidence | copy accepted karena DML trigger absent during load; verifier validates evidence class; final trigger restored exact |
| EM7 intermediate objects `*_em7_new` | known-object classification or fail-closed; no accidental production copy |
| EM10 intermediate objects `*_em10_new` | same |
| `movements_v2`/rehearsal/staging artifacts | explicit no-copy/ephemeral/rehearsal classification; unknown production occurrence STOP |
| unknown future table/index/trigger/view/column/collation/partial predicate | build fail-closed and matrix regeneration required |

Golden vectors wajib mencakup collation `NOCASE`, descending index component, partial index, expression marker, generated/hidden column, composite FK, trigger whitespace byte sensitivity, sqlite_sequence presence/absence, schema version mismatch.

### 21.10 Ringkasan implementability R3

R2 membuat desain jauh lebih konkret, tetapi verdict adversarialnya benar: klaim lama bahwa correctness contract sudah implementable-as-specification terlalu kuat. Dengan amendment ini, Lane 21 mempunyai contract-pack machine-checkable untuk vocabulary, baseline membership oracle, mutable matrix, resolver inventory, artifact schemas, finalization recovery, attachment freeze/scan, scale fixture, dan schema normalization. Ini adalah **implementation-ready specification boundary**, bukan production readiness dan bukan owner GO.

Lane 21 boleh mulai implementasi hanya setelah owner gate section 19 dibuka, sequencing dependency disetujui, dan input artifact/negative fixtures yang diratifikasi tersedia. Bila artifact WS-03c/WS-03e belum mengimplementasikan oracle/translation contract ini, engine tetap dapat dibangun dan diuji terhadap signed synthetic fixtures, tetapi production seal harus fail-closed.
