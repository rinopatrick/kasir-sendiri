# Draft Spec — `customer-credit-policy`: Master Pelanggan, Limit, dan Enforcement Kredit Production-Grade

Status: draft untuk owner gate; documentation-only. Spec ini menurunkan modul `customer-credit-policy` dari capability map setelah `identity-access` dan `accounting-core`. Tidak ada schema migration, implementation, atau merge yang diizinkan oleh dokumen ini.

## Evidence dan decision record yang mengikat

1. [Credit/receivables capability map](2026-12-02-credit-receivables-capability-map.md): `customer-credit-policy` memiliki master pelanggan, tipe/tier, `credit_enabled`, payment term/default due days, limit dimensions, enforcement matrix, manual hold, audit perubahan kredit, dan UI admin minimum.
2. [ADR 0011](../decisions/0011-credit-prerequisites-and-capability-map.md): tipe/tier configurable; institusi/contact person first-class; due date global default 10 hari configurable; limit dimensions dan enforcement owner-approved.
3. [Revised receivables target contract](2026-12-02-piutang-pelanggan-kredit.md): 25 owner decision points piutang, termasuk semantics limit, hard-stop `credit_enabled=false`, inline customer creation, manual hold, risk global across locations, dan policy snapshot.
4. [Identity-access target contract](2026-12-03-identity-access.md): actor bernama, permission server-side, approval object transaction-bound, audit penuh, dan doctrine “semua aturan bisnis configurable, tetapi tidak ada mode invisible”.
5. [Accounting-core target contract](2026-12-03-accounting-core.md): counterparty adalah dimension/subledger; AR control tidak membuat COA per pelanggan; journal membutuhkan counterparty eksplisit.
6. Ketoko behavioral evidence `docs/discovery/behavior/piutang-pelanggan-kredit.md`: master pelanggan memiliki limit hari, limit jumlah, max nominal kredit, default jatuh tempo; institusi/grup/contact data ada; verifikasi pelanggan ringkas ada; piutang per dokumen dan opening balance adalah jalur resmi.
7. Ketoko cashier evidence `docs/discovery/behavior/penjualan-kasir.md`: pelanggan dan jatuh tempo terlihat di permukaan kasir; throughput counter penting.
8. Ketoko migration evidence `docs/discovery/behavior/migrasi-ekspor-data.md`: template pelanggan dan saldo awal piutang memuat referensi customer/faktur/tanggal/jatuh tempo/sisa/tipe.
9. Owner practice evidence: pelanggan kredit dominan institusi, tempo berbeda per pelanggan, pembayaran sering dicatat belakangan, reminder proaktif diferensiasi, HOLD/block praktik nyata tetapi pelanggan tepat waktu tidak boleh diganggu.
10. ADR 0007/0008: visibilitas/audit di atas pembatasan buta; produk POS ritel generik; tidak ada policy atau jumlah dimensi hardcode satu toko.
11. Owner gate `customer-credit-policy` 2026-12-03: default customer/tier adalah `umum`; default credit disabled; manual hold block-only; contact person optional; duplicate warning + manual merge masuk V1; equality `>` disetujui; type berbeda dari tier/group komersial. Screenshot owner tentang grup pelanggan Ketoko dengan Potongan/Level Harga adalah behavioral reference saja, bukan requirement menyalin rows/nama persis.

## Objective

Setelah modul ini ada, admin/owner dapat mengelola pelanggan individu/institusi dan policy kreditnya secara configurable; kasir dapat membuat identitas pelanggan minimal tanpa mengambil alih kontrol kredit; `receivables-core` dapat mengevaluasi projected-state credit policy secara deterministic server-side; dan setiap perubahan/evaluasi/override penting dapat diaudit tanpa mode invisible.

## Assumptions untuk dikoreksi owner saat gate

1. Customer adalah counterparty party master. Supplier/employee/owner-counterparty dapat memakai konsep party yang lebih generic nanti, tetapi modul ini hanya mengimplementasikan customer/credit policy.
2. `customer_type` dan `customer_tier` adalah dua konsep berbeda:
   - type: klasifikasi identitas/bentuk pihak, seed `individual` dan `organization`;
   - tier/group: klasifikasi komersial/risiko untuk policy, misalnya grup pelanggan. Owner memutuskan seed/default category adalah `umum`; tier lain dapat dibuat admin. Evidence Ketoko menunjukkan grup komersial dapat berhubungan dengan Potongan/Level Harga, tetapi pricing/discount engine berada di luar scope modul ini.
3. Dimensi limit inti mengikuti evidence/owner decisions: nominal outstanding, jumlah dokumen open, dan overdue tolerance days. Struktur harus extensible, tetapi custom dimension engine penuh tidak perlu dibangun sebelum ada evidence kebutuhan.
4. Customer master bukan CRM lengkap, pricing engine, loyalty engine, tax filing, atau reminder engine.
5. Default due days global awal tetap 10 hari configurable sesuai owner decision sebelumnya.

## Prinsip non-negotiable

1. Tidak ada kredit tanpa counterparty eksplisit. Walk-in credit hanya boleh bila admin mengizinkan dan sistem tetap membuat/memakai counterparty record eksplisit.
2. `credit_enabled=false` adalah hard stop untuk kasir. Exception hanya lewat approval object transaction-bound dari `identity-access`; setelah transaksi exception selesai customer tetap `credit_enabled=false`.
3. Enforcement berlaku untuk kredit baru saja. Cash sale dan pembayaran piutang tetap boleh, kecuali ada keputusan owner baru yang sangat eksplisit.
4. Risk/outstanding customer dievaluasi global across locations. Origin location invoice immutable dan tidak dipindahkan oleh pembayaran/transfer stok.
5. Policy evaluation server-side, deterministic, projected-state, dan snapshot evidence disimpan pada dokumen yang memakainya.
6. Semua perubahan customer credit policy, manual hold, enforcement config, dan tier/type configuration berpermission dan audit old→new.
7. UI tidak boleh menyembunyikan status kredit/hold/limit yang memengaruhi transaksi di hover atau teknis jargon yang tidak dimengerti kasir.

## Model data konseptual

Nama tabel belum final, tetapi kontrak minimum harus dijaga.

### 1. Customer master

Customer minimum:

- internal id stabil immutable;
- kode customer human-readable unique per installation, generated atau input sesuai config;
- display name wajib;
- legal/organization name optional;
- customer type reference;
- customer tier reference nullable/inherit;
- status lifecycle (`active`, `inactive`, `archived` atau model setara); status change audited;
- phone/email/address/city/region optional;
- notes internal optional;
- identity/source: dibuat dari `admin`, `cashier_inline`, `migration_import`, atau sumber resmi lain;
- verification status (`unverified`, `verified`, atau model setara); default `unverified` informational/warning dan tidak auto-block;
- external reference/migration source reference nullable;
- created/updated actor/device/location/time metadata yang immutable sebagai audit, bukan overwrite history.

Data pajak Indonesia seperti NPWP/NIK/NITKU/alamat pajak adalah evidence penting Ketoko, tetapi perilaku pajak/e-faktur berada di luar scope. Schema dapat menyediakan fields/metadata optional tanpa mengaktifkan pajak dari modul ini.

### 2. Contact person first-class

Contact person bukan text bebas tunggal untuk institusi:

- customer reference;
- name wajib;
- role/title optional;
- phone/email optional;
- primary flag;
- active status;
- notes optional.

Satu institusi dapat memiliki banyak contact person. Reminder engine nanti boleh memilih contact/channel, tetapi delivery adapter bukan scope modul ini.

### 3. Customer type

Seed minimum:

- `individual`;
- `organization`.

Type configurable/extensible oleh admin berpermission. Type menggambarkan bentuk counterparty, bukan tiering bisnis. Type dapat memiliki metadata requirement optional, tetapi owner memutuskan contact person **tidak wajib secara default** untuk individual/organization/credit customer; credit enablement tidak bergantung pada minimal contact person kecuali admin sengaja mengkonfigurasi business rule masa depan.

### 4. Customer tier/group

Tier/group configurable master data:

- code/name unique;
- description optional;
- active status;
- sort/order optional;
- policy override set per tier;
- audit perubahan.

Tier adalah level resolution policy antara global dan customer. Seed/default wajib minimal `umum`; customer baru masuk `umum` bila admin tidak mengatur lain. Nama/rows komersial seperti General/Bronze/Silver/Gold hanya contoh behavioral reference dan tidak boleh menjadi hard requirement atau hardcoded count. Tier dapat berkaitan dengan pricing/discount di produk lain/masa depan, tetapi implementation price-level/discount engine bukan scope `customer-credit-policy`.

### 5. Credit control customer

Per customer:

- `credit_enabled` boolean eksplisit wajib setelah record created; bukan null magic;
- default payment term/due days customer override;
- limit overrides per dimension;
- enforcement overrides per dimension;
- manual hold state;
- notes/reason credit internal;
- policy version/effective updated metadata.

Keputusan owner final: customer baru default masuk tier/category `umum`, dan default `credit_enabled` untuk customer/umum adalah **false**. Pelanggan umum tidak bisa kredit secara default. Ini tetap business policy configurable: admin/owner berpermission dapat mengubah default atau mengaktifkan kredit untuk kategori/customer tertentu, dengan audit penuh.

## Limit dimensions dan semantics exact

### Dimensi inti V1

1. `max_outstanding_amount` — maksimum total outstanding piutang customer global across locations setelah transaksi kredit baru diproyeksikan.
2. `max_open_document_count` — maksimum jumlah dokumen piutang open global setelah dokumen baru diproyeksikan.
3. `max_overdue_days` — maksimum hari lewat jatuh tempo pada dokumen open existing. Ini **bukan payment term**; ia adalah toleransi overdue sebelum enforcement.

### Nilai kosong, nol, dan inheritance

- Pada level global, null/kosong berarti dimension tidak dipakai/unlimited.
- Nol adalah nol literal sesuai dimensi, bukan kode untuk “tidak boleh kredit”.
- “Tidak boleh kredit” harus memakai `credit_enabled=false` atau enforcement eksplisit, bukan zero magic.
- Pada tier/customer, setiap field harus memiliki tiga state eksplisit:
  1. `inherit` — ikut level di bawahnya;
  2. `unlimited` — secara eksplisit meniadakan limit dimension itu;
  3. `value` — angka eksplisit.
- UI wajib membedakan “ikut global/tier” dan “tanpa limit”. Jangan memakai blank ambigu yang berarti dua hal berbeda.

## Payment term dan due date

- `default_due_days` adalah payment term/default jatuh tempo, berbeda dari `max_overdue_days`.
- Default global awal: 10 hari, configurable.
- Tier dapat override global; customer dapat override tier/global.
- Kasir/user dapat override due date per transaksi hanya bila permission policy mengizinkan; override transaksi berada di `receivables-core`, tercatat, dan tidak mengubah master customer.
- Resolution lineage harus terlihat: apakah due days berasal dari global, tier, customer, atau transaction override.

## Enforcement matrix

Untuk setiap dimension inti, ada action configurable:

- `allow` — tidak membatasi;
- `warn` — lanjut tetapi warning/evaluation evidence tercatat;
- `block` — kasir tidak dapat melanjutkan kredit baru tanpa approval object yang sah.

Matrix harus ada di tiga level:

1. global default;
2. tier override;
3. customer override.

### Exact resolution order global → tier → customer

Resolution dilakukan **per field**, bukan seluruh record sekali gus:

1. Mulai dari value/action global.
2. Jika tier customer memiliki override eksplisit untuk field itu, gunakan tier.
3. Jika customer memiliki override eksplisit untuk field itu, gunakan customer.
4. `inherit` berarti lanjut ke level sebelumnya; `unlimited` adalah override eksplisit; `value` adalah override eksplisit.
5. Jika customer tidak punya tier, resolution langsung global → customer.
6. Evaluation response harus menyimpan lineage per field: source `global`, `tier`, atau `customer`, plus id/version policy yang dipakai.

Contoh:

- global `max_outstanding_amount = 50.000.000`, action `warn`;
- tier `institution` override action `block` tetapi limit inherit;
- customer A override limit `unlimited` tetapi action inherit;
- effective customer A: limit unlimited, action block, lineage limit=`customer`, action=`tier`.

### Priority antar kondisi

1. `credit_enabled=false` selalu hard-stop kasir sebelum limit evaluation normal.
2. Manual hold dievaluasi setelah `credit_enabled` dan sebelum dimension limits.
3. Dimension limits dievaluasi pada projected state.
4. Block apa pun menghasilkan overall blocked walau dimension lain allow/warn.
5. Warn tanpa block menghasilkan overall warned tetapi boleh lanjut.
6. Approval override hanya dapat membuka block yang memang policy izinkan untuk override; ia tidak mengubah master policy customer.

## Manual hold

Manual hold adalah data policy customer, bukan komentar bebas:

- state active/inactive;
- mode `block` untuk V1 sesuai keputusan owner; warn-only hold tidak perlu untuk V1;
- reason wajib;
- created/changed actor, device/location, timestamp;
- optional valid-until;
- history append-only untuk set/unset/change.

Aturan:

- Manual hold block melarang kredit baru, bukan cash sale atau pembayaran piutang.
- Tidak ada auto-hold permanen hanya karena satu overdue. Overdue/limit adalah dynamic evaluation, bukan mutasi hold diam-diam.
- Manual hold perubahan berpermission dan teraudit.
- UI kasir harus menampilkan bahwa customer sedang hold dengan bahasa manusia, tanpa membocorkan catatan internal yang sensitif bila permission tidak cukup.

## Policy evaluation engine

`customer-credit-policy` menyediakan service yang dipanggil `receivables-core` sebelum credit sale diposting.

Input minimum:

- customer id/version;
- proposed financed amount;
- transaction date dan due date final;
- actor/device/location;
- source document payload/hash;
- existing open receivables projected read model global across locations;
- manual hold state;
- effective type/tier/customer policy.

Output minimum:

- decision `allowed`, `warned`, `blocked`, atau `override_required`;
- effective limit/action per dimension;
- lineage global/tier/customer per field;
- projected outstanding amount/count setelah transaksi;
- current max overdue days;
- blocking/warning reasons dalam bahasa user;
- whether approval can override;
- policy version/hash dan input hash.

Aturan evaluation:

1. Outstanding dan open count menggunakan global customer exposure across locations.
2. Projected nominal/count memasukkan transaksi baru; overdue days berasal dari dokumen existing karena dokumen baru belum overdue.
3. Limit equality final: enforcement terpicu saat projected value **melebihi** limit (`>`), sehingga limit adalah maksimum inklusif yang masih boleh. Test vector implementation wajib mengunci boundary equality ini.
4. `days_overdue` dihitung pada business date precision: `max(0, business_date - due_date)` dalam whole calendar days; contoh due 10 Januari dievaluasi 11 Januari berarti 1 hari overdue. Payment term/due date tidak dicampur dengan tolerance ini.
5. Evaluation dilakukan server-side dalam transaction/locking strategy yang mencegah dua sale concurrent sama-sama lolos projected limit. Exact concurrency mechanism adalah implementation decision, tetapi invariant race-free wajib.
6. Snapshot evaluation disimpan pada sale/receivable document. Snapshot tidak menggantikan audit event.

## Inline customer creation oleh kasir

Kasir boleh membuat identitas customer minimal untuk throughput bila permission mengizinkan.

Minimum inline fields:

- display name;
- type (`individual`/`organization` atau default yang admin konfigurasi);
- phone/contact person optional/informational bila user mengisi; tidak wajib secara default;
- notes/reference optional.

Boundary kontrol:

- Kasir tidak boleh mengatur `credit_enabled`, limit, enforcement override, tier policy, atau manual hold kecuali ia memang punya permission admin yang sama. UI kasir tidak boleh menampilkan permukaan itu sebagai bagian normal inline creation.
- Record inline harus jelas sumbernya (`cashier_inline`) dan audit actor/device/location.
- Duplicate warning wajib ada bila nama/phone mirip. Merge/resolution manual masuk V1 sesuai keputusan owner; tidak ada auto-merge.
- Customer inline dapat digunakan untuk cash sale. Apakah dapat langsung digunakan untuk credit tergantung effective `credit_enabled` default dan approval/exception flow.
- Verification status default `unverified`. Keputusan owner final: `unverified` tidak boleh auto-block; ia warning/informational saja kecuali admin/owner mengkonfigurasi business rule berbeda.

## Duplicate warning dan manual merge/resolution V1

Owner memutuskan duplicate handling V1 bukan warning-only. Kontrak minimum:

1. **Warning non-destructive.** Saat create/edit/inline creation, sistem memperingatkan kandidat duplikat berdasarkan nama/phone yang dinormalisasi dan/atau kemiripan deterministic yang implementation plan definisikan. Warning tidak memblokir otomatis dan tidak melakukan merge.
2. **Resolution manual eksplisit.** Merge hanya dapat dijalankan user berpermission. User memilih canonical/surviving customer dan satu atau lebih duplicate/merged-away customer secara eksplisit.
3. **Preview dampak sebelum commit.** UI/API harus menampilkan dampak pada open receivables, closed/historical documents, sales/payment history, contact persons, verification/credit status, holds, dan future references sebelum user confirm.
4. **Credit policy tidak silently naik.** Default canonical mempertahankan credit policy-nya. Jika duplicate memiliki `credit_enabled`, limit, due days, tier, atau hold berbeda, konflik harus terlihat; perubahan policy canonical hanya boleh bila user berpermission memilih eksplisit dan audit mencatat old→new. Merge tidak boleh diam-diam membuat customer menjadi credit-enabled.
5. **Tidak ada auto-merge/delete.** Duplicate customer tidak dihapus. Record merged-away diberi status terminal seperti `merged`, `merged_into` reference, timestamp/actor/reason, dan tidak dapat dipakai untuk dokumen baru.
6. **Immutability/lineage.** Posted sales/receivables/payments/journal lines tidak boleh direwrite untuk memalsukan history. Read model harus dapat menampilkan effective canonical customer sekaligus original customer/merge lineage. Referensi dokumen lama tetap dapat di-drill-down.
7. **Atomic dan idempotent.** Merge plan, policy conflict choices, status changes, dan audit event commit atomically. Retry dengan idempotency key/payload sama mengembalikan hasil awal; payload berbeda ditolak. Concurrent merge pada customer yang sama harus conflict, bukan double-merge.
8. **Audit penuh.** Audit mencatat canonical, merged-away ids, reason, actor/approver, waktu/device/location, impact counts, policy choices, dan merge plan/version.

Exact matching score, UI batching, dan apakah unmerge tooling tersedia adalah implementation-plan detail; tidak boleh mengorbankan invariant di atas.

## Admin UI minimum

UI customer+limit harus operasional, bukan schema tanpa permukaan admin.

### Customer list/detail

- search/filter by name, code, tier, status, hold, credit-enabled, verification;
- badges jelas untuk `credit_enabled`, manual hold, unverified, overdue/block state;
- detail identity, contact persons, type/tier, notes, external references;
- customer exposure summary global: outstanding amount, open document count, max overdue days.

### Credit policy editor

- edit `credit_enabled` dengan reason;
- edit default due days;
- edit limit/action per dimension dengan tri-state inherit/unlimited/value yang jelas;
- tampilkan effective resolution global→tier→customer sebelum disimpan;
- perubahan sensitif memerlukan permission dan dapat meminta re-auth/approval sesuai identity-access policy;
- audit history old→new visible berpermission.

### Tier/type/global policy admin

- manage types/tiers active status, names, descriptions;
- edit global defaults;
- edit tier override policy;
- tidak ada hardcoded tier count/names; seed/default `umum` jelas dan dapat digunakan tanpa konfigurasi tambahan.

### Duplicate resolution UI

- menampilkan kandidat duplikat dan alasan kemiripan;
- memilih canonical/surviving customer eksplisit;
- preview impact counts/konflik credit policy sebelum commit;
- confirm berpermission, teraudit, dan tidak ada auto-merge/delete.

### Manual hold UI

- set/unset hold dengan reason;
- tampilkan siapa/waktu/mengapa;
- optional valid-until;
- jangan menyembunyikan hold aktif dari kasir saat transaksi kredit.

## Permission dan audit minimum

Permission keys exact dapat diturunkan di implementation plan, tetapi capability minimum:

- read customer data;
- create inline customer;
- manage customer identity;
- manage credit policy/customer overrides;
- manage tier/type/global enforcement;
- set/unset manual hold;
- read customer credit audit;
- merge/resolve duplicates secara manual dengan preview dampak dan audit penuh.

Audit append-only minimum:

- create/update/deactivate/archive customer;
- perubahan contact person;
- perubahan type/tier assignment;
- perubahan `credit_enabled`;
- perubahan due days/limit/action/global/tier/customer policy;
- manual hold set/unset/change;
- inline creation source and verification status change;
- duplicate merge plan/commit, canonical/merged-away mapping, policy conflict choices, dan impact counts;
- evaluation warn/block/approval override references;
- sensitive read/export sesuai identity-access policy.

Audit harus menjawab actor, approver bila ada, action, object, old→new, reason, time, device/location, dan correlation/idempotency reference.

## Hubungan dengan modul lain

### Dengan `identity-access`

- Semua permission/approval/audit memakai engine identity-access.
- Approval untuk block/`credit_enabled=false` transaction-bound; module ini menyediakan evaluation evidence dan reason, bukan sistem approval sendiri.

### Dengan `accounting-core`

- Customer adalah counterparty dimension/subledger untuk AR control.
- Module ini tidak menulis journal dan tidak memiliki accounting logic sendiri.
- Counterparty id/version yang dipakai dokumen piutang harus stabil agar journal/subledger konsisten.

### Dengan `receivables-core`

- Receivables memanggil evaluation service sebelum posting credit sale.
- Receivables menyimpan snapshot policy pada dokumen.
- Module ini tidak membuat invoice, cicilan, payment allocation, reminder, deposit, atau laporan aging lanjutan.

### Dengan migration/cutover

- Migration dapat membuat customer dari import resmi dengan source `migration_import`.
- Opening piutang harus mereferensikan customer eksplisit.
- Evidence customer lama yang tidak lengkap tidak boleh dikarang; masuk reconciliation/migration exception.

## Acceptance criteria draft

### Master customer/type/tier/contact

- Customer individu/institusi dapat dibuat dengan contact person first-class.
- Type/tier configurable, extensible, active/inactive, tidak hardcoded.
- Customer code unique, display name wajib, status lifecycle jelas.
- Contact person dapat banyak, primary jelas, dan perubahan teraudit.

### Credit fields dan resolution

- `credit_enabled` eksplisit, tidak null magic.
- Due days global default 10 configurable; tier/customer override bekerja.
- Resolution global→tier→customer per field terbukti dengan test matrix termasuk inherit/unlimited/value.
- Null/zero semantics terbukti: null global unlimited, zero literal, `credit_enabled=false` terpisah.
- Effective policy response menjelaskan lineage setiap field.

### Evaluation/enforcement

- Projected outstanding amount/count menggunakan global exposure across locations.
- `max_overdue_days` dihitung dari open docs existing dan tidak mencampur payment term.
- allow/warn/block per dimension bekerja; block dominan.
- `credit_enabled=false` hard-stop kasir dan hanya approval transaction-bound sah yang dapat membuka exception.
- Manual hold block hanya kredit baru; cash sale/payment tetap boleh.
- Concurrent credit-sale tests membuktikan projected-limit race tidak menghasilkan over-limit diam-diam.

### Inline/admin/audit

- Kasir berpermission dapat membuat customer minimal inline tanpa akses ke credit controls; default tier `umum` dan default credit disabled berlaku.
- Admin UI minimum dapat mengedit customer+limit dan melihat effective policy.
- Semua perubahan credit policy/hold/type/tier/global config audit old→new dan permissioned.
- Duplicate warning muncul; manual merge permissioned/atomic/idempotent, mempertahankan lineage, tidak auto-merge/delete, dan tidak silently menaikkan credit policy.
- Contact person optional terbukti tidak menghalangi creation/credit enablement default.
- `unverified` default warning/informational dan tidak auto-block kecuali policy diubah admin berpermission.
- Unauthorized negative tests membuktikan server-side enforcement, bukan UI-only.

## Commands

```bash
npm run verify
```

Implementation nanti wajib menambah test customer/policy/evaluation/inline/admin permission ke verification path yang sama.

## Boundaries

### Always

- Counterparty eksplisit untuk kredit.
- Server-side policy evaluation dan permission enforcement.
- Configurable business rules; non-disableable audit/evidence invariant.
- Snapshot effective policy pada dokumen yang memakai.
- Strict separation: policy engine di sini, dokumen piutang di receivables, journal di accounting.

### Ask first

- Menambah pricing level/customer discount engine, loyalty points, wilayah/sales credit control, atau CRM lengkap.
- Mengaktifkan tax behavior/e-faktur dari customer tax fields.
- Auto-hold permanen berdasarkan overdue.
- Blocking cash sale atau pembayaran piutang karena credit hold.
- Merge customer destructive/irreversible.

### Never

- Kredit tanpa counterparty eksplisit.
- Menganggap `credit_enabled=false` sebagai warning biasa.
- Menggunakan nol/blank magic untuk menonaktifkan kredit.
- Mengubah policy master lewat approval transaksi sekali pakai.
- Menghapus jejak perubahan policy/hold/customer.
- Mengimplementasikan receivables/payment/journal di modul ini.

## Out of scope V1 / deferred

- Dokumen piutang, cicilan, allocation, open items; itu `receivables-core`.
- Reminder H-7/H-1/overdue, in-app digest, Telegram/email; itu `receivable-reminders`.
- Aging/reporting lanjutan/export; itu `receivable-reporting`.
- Deposit, retur, refund, write-off/potongan pelunasan; itu `deposits-returns-refunds` dan accounting/purchasing lanes terkait.
- Import UI/opening balance detail; itu `migration-cutover`.
- Loyalty points, customer pricing levels/discount types, sales/region collection controls.
- Tax calculation/e-faktur.
- Full CRM marketing/consent management.

## Keputusan owner final 2026-12-03

1. Customer baru default masuk tier/category `umum`; default `credit_enabled` untuk customer/umum adalah false, configurable oleh admin/owner berpermission dengan audit.
2. Manual hold V1 block-only; warn-only hold deferred.
3. Verification configurable; default `unverified` warning/informational dan tidak auto-block.
4. Contact person optional/informational; tidak menjadi hard requirement default untuk credit/organization.
5. Duplicate warning dan manual merge/resolution masuk V1; tidak ada auto-merge, canonical eksplisit, preview dampak wajib, lineage/audit lama tidak hilang.
6. Limit adalah maksimum inklusif yang masih boleh; enforcement terpicu saat projected value `>` limit.
7. `individual`/`organization` adalah customer type, bukan tier bisnis. Tier/group komersial configurable; seed/default `umum`; evidence Potongan/Level Harga Ketoko adalah behavioral reference, sedangkan pricing/discount engine di luar scope modul ini.

## Pertanyaan teknis untuk implementation plan, bukan decision produk yang masih terbuka

1. Exact duplicate normalization/scoring dan deterministic tie-breaker.
2. Exact merge plan schema, conflict UI, concurrency locking, dan apakah unmerge tooling dibutuhkan kemudian.
3. Exact permission keys dan apakah merge memerlukan approver berbeda untuk customer credit-enabled.
4. Exact verification status workflow ringan yang tidak merepotkan kasir.

## Gerbang owner berikutnya

Owner telah menyetujui kontrak target ini. Lane planning berikutnya adalah implementation planning `identity-access` sesuai build order yang disetujui, bukan implementation planning `customer-credit-policy`. Dokumen ini tetap specification-only. **Jangan merge PR, mengubah schema/src/tests, atau memulai implementasi tanpa instruksi owner eksplisit.**
