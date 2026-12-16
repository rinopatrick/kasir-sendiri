# Lane 10 — Perbaikan Race Condition Concurrency Pasca-Migrasi

Kamu adalah lane implementasi `post-migration-10-concurrency-race-fixes` untuk repo `kasir-sendiri`. Tugasmu adalah memperbaiki race condition yang sudah diaudit di `docs/reviews/concurrency-race-audit-2026-12.md` dan dibuktikan executable oleh `tests/concurrency-race-audit-2026-12.test.ts`. Ini lane implementasi penuh, tetapi tetap dalam kontrak post-migration: reversible, terukur, dan tidak boleh melemahkan invariant exact-money, approval, audit, immutable journal/movement, ataupun backup/restore.

Grounding prompt ini diverifikasi pada HEAD baseline `cda1bab7543972058387e7589a914d3402a0e0d8`. Nomor baris dapat bergeser setelah lane lain merge; gunakan isi fungsi sebagai anchor utama dan verifikasi ulang `file:line` sebelum implementasi.

## 1. Precondition keras — jangan mulai sebelum semua benar

1. Migrasi exact-money produksi sudah final: schema `905`, EM-9 active, EM-10 retired, dan startup operational lulus `verifySchemaCoherence` pada mode operasional.
2. Lane post-migration `01` sampai `08` sudah selesai atau secara eksplisit dinyatakan owner tidak saling overlap. Jika `09-input-validation` sudah ada saat lane ini mulai, baca dan hormati parser/boundary input yang diperkenalkan di sana.
3. Lane `06-schema-migration-compat-prune` adalah authority untuk cara menambah schema pasca-905. Jangan mengedit migration historis `901`–`905`, artifact migration, hash lock, atau runbook exact-money yang sudah sealed.
4. Tidak ada perubahan paralel di modul `src/payments.ts`, `src/sales-returns/`, `src/identity/approvals.ts`, `src/server/http.ts`, `src/db/schema.ts`, `src/runtime/schema-contract.ts`, atau `src/db/backup-lane-schema.ts`. Implementasi serial.
5. Owner decision gate khusus lane ini harus sudah tertulis sebelum coding: (a) persetujuan breaking API `checkoutId` required sebagai logical sale identity; (b) supersession eksplisit terhadap ADR `0012` keputusan 10 yang untuk V1 menerima preflight marker overwrite fail-closed; (c) persetujuan schema evolution additive `905 -> 906` untuk durable checkout identity dan validation markers setelah keputusan replayability lane `06`. Dispatch resmi lane ini boleh menjadi bukti persetujuan hanya bila teks dispatch/owner note menyebut keputusan-keputusan itu; bila tidak, berhenti di gate dan minta keputusan owner. Jangan diam-diam mengubah semantic security yang sudah accepted.
6. Baca minimal sebelum coding:
   - `docs/reviews/concurrency-race-audit-2026-12.md`
   - `docs/reviews/concurrency-race-2026-12.md` (probe lama; jangan menduplikasi auditnya)
   - `docs/decisions/0012-accounting-access-owner-decisions.md` terutama keputusan 8 dan 10
   - `docs/security/identity-access-verification.md` bagian concurrent approval consume/preflight overwrite
   - `tests/concurrency-race-audit-2026-12.test.ts`
   - `src/posting.ts` (`transacted`, `executePosting`, `classifyPostingRequest`)
   - `src/payments.ts` (`postSaleDocument`, `consumeIdempotencyKey`, drawer close)
   - `src/sales-returns/service.ts` dan `src/sales-returns/reversal.ts`
   - `src/identity/approvals.ts` bagian validation marker/consume/cancel
   - `src/runtime/schema-contract.ts`, `src/db/backup-lane-schema.ts`, dan output lane `06`
7. Selalu gunakan TDD: tulis/ubah test merah dulu, implementasi, refactor. Jangan mengubah repro audit menjadi green tanpa fix nyata.
8. Jalankan `npm run verify` sebelum selesai. Commit di branch lane; jangan push tanpa instruksi eksplisit owner.

## 2. Ownership dan batas perubahan

Lane ini boleh menyentuh:

- `src/payments.ts`, `src/sales-returns/service.ts`, `src/sales-returns/reversal.ts`, `src/sales-returns/types.ts`
- `src/identity/approvals.ts` dan type approval terkait
- `src/server/http.ts` untuk `/api/sales`, plus `src/server/` type/parsing helper yang relevan
- `src/client/screens/kasir-model.ts`, `src/client/screens/kasir-draft.ts`, `src/client/screens/KasirScreen.tsx`
- `src/db/` hanya untuk migration/schema awareness post-905 yang additive dan sesuai keputusan lane `06`
- `src/runtime/schema-contract.ts`, `src/runtime/environment.ts`, `src/db/backup-lane-schema.ts` seperlunya untuk mengenali schema operasional baru
- `tests/`, test helper, `docs/security/identity-access-verification.md`, `docs/architecture.md`, docs operasional/API yang benar-benar terdampak, dan satu addendum owner decision baru bila dispatch memerlukan supersession ADR 0012#10

Dilarang:

- mengedit migration exact-money historis `901`–`905`, artifact/hash evidence, atau semantic runbook migrasi;
- melemahkan `BEGIN IMMEDIATE` di `transacted` (`src/posting.ts:208-230`);
- memindahkan validasi authoritative keluar dari transaction;
- memakai payload hash sale sebagai logical checkout identity tunggal;
- menghapus/menolak legitimate repeat purchase yang payload-identical tetapi punya `checkoutId` berbeda;
- menambah floating-point money/qty baru;
- mengubah semantic immutable `accounting_journal_entries`, `accounting_journal_lines`, atau `movements` menjadi mutable;
- mengabaikan error SQLite constraint sebagai “success” tanpa klasifikasi replay/conflict yang eksplisit;
- menambah trigger lifecycle mutable yang memvalidasi `closed_at`/`active` terhadap data historis. Alasannya: rebuild/copy schema dapat memuat row lama yang sah pada saat dibuat tetapi sekarang drawer/channel/bank sudah closed/inactive. Boundary lifecycle harus ditegakkan oleh transaction write, bukan timeless trigger yang salah untuk data historis.

## 3. Invariant yang harus tetap dijaga

- Satu logical checkout yang sama menghasilkan maksimum satu sale document, satu set stock movements, satu set payment allocations, dan satu journal, walaupun operation idempotency key dirotasi.
- Exact operation key retry tetap replay byte-for-byte/result-equivalent dan tidak mengevaluasi ulang one-time resources.
- Logical checkout berbeda tetap boleh memiliki payload ekonomi identik.
- Approval consumption tetap exactly-once; validation proof yang belum dipakai tidak boleh menghilang karena race preflight lain.
- Cash refund tidak pernah commit ke drawer yang sudah closed, tidak pernah melanggar cashier/device/location binding, dan tidak boleh mengeluarkan cash melebihi expected cash pada transaction snapshot.
- Refund external hanya memakai channel/bank valid pada transaction snapshot.
- Reversal return tidak boleh memakai stale drawer atau stale claim state.
- Semua drift setelah preflight harus fail-closed atau di-recheck authoritative, bukan dilanjutkan dengan state stale.
- Error operasional baru harus deterministic dan tidak membocorkan approval code atau secret material.

## 4. Baseline HEAD dan root cause terverifikasi

### Mekanisme transaksi/idempotency saat ini

- `transacted` memakai `BEGIN IMMEDIATE` untuk outermost transaction dan savepoint nested: `src/posting.ts:208-230`.
- `executePosting` menaruh read/write idempotency dalam transaction: `src/posting.ts:231-242`.
- `classifyPostingRequest` hanyalah advisory pre-transaction; komentar kontraknya benar bahwa replay committed outcome harus skip one-time validation: `src/posting.ts:247-266`.
- Input sale memakai `input.idempotencyKey` sebagai key `executePosting`: `src/payments.ts:826`.
- `sale_documents.idempotency_key` menyimpan key operasi caller: `src/payments.ts:944-952`; schema unik base ada di `src/db/schema.ts:188-199`.
- Child keys diturunkan dari sale key: movement line `src/payments.ts:956-966`, payment allocation `src/payments.ts:967-980`, receivable `src/payments.ts:927-940`.
- Payload canonical sale tidak punya logical checkout/cart identifier: `canonicalSaleIdempotencyInput` di `src/payments.ts:561-576`.

### CR-2026-12-01 — HIGH: logical checkout identity tidak dilindungi

Root cause:

1. Exactly-once server hanya scoped ke operation key di `posting_requests`: `src/posting.ts:231-242`.
2. Key yang sama dipakai sebagai identity sale document: `src/payments.ts:944-952`.
3. Semua child effect derive dari operation key: `src/payments.ts:956-980`.
4. Client memang punya `createCartIdempotencySession` (`src/client/screens/kasir-model.ts:82-102`) dan draft lokal berisi `idempotencyKey` (`src/client/screens/kasir-draft.ts:27-38`), tetapi itu bukan identity server-side dan tidak mengikat fresh key/direct API caller.
5. `/api/sales` saat ini menerima `idempotencyKey` tetapi tidak menerima `checkoutId`: accepted keys `src/server/http.ts:1598-1612`, pemetaan `common.idempotencyKey` di `src/server/http.ts:1836-1848`.
6. Repro executable: `tests/concurrency-race-audit-2026-12.test.ts:46-78`; dua key berbeda menghasilkan 2 sale document, 2 movement, 2 allocation, 2 journal.

Payload hash saja bukan solusi karena repeat purchase legitimate dapat byte-identical. Audit benar: identity bisnis harus eksplisit.

### CR-2026-12-02 — HIGH latent multi-writer / MEDIUM single-writer: check-transact window cash refund vs drawer close

Root cause pada `createSalesReturn`:

- existing idempotency lookup dan `prepareCreate` sebelum transaction: `src/sales-returns/service.ts:136-141`;
- channel/custody lookup sebelum transaction: `:142-145`;
- bank validation sebelum transaction: `:156-159`;
- drawer open/location/device/cashier/sufficiency validation sebelum transaction: `:160-168`;
- original allocation validation sebelum transaction: `:173-178`;
- transaction baru dimulai di `:180`; di dalamnya hanya `prepareCreate`/payload hash yang di-recheck `:181-182` sebelum posting `:196+`.

`closeDrawerSession` menghitung dan commit snapshot close dalam transaction write sendiri (`src/payments.ts:1241-1285`). Karena refund tidak membaca ulang state drawer setelah `BEGIN IMMEDIATE`, fault injection deterministic dapat menutup drawer tepat sebelum transaction refund dimulai (`tests/concurrency-race-audit-2026-12.test.ts:80-150`). Refund kemudian commit ke drawer closed dan mengubah expected cash setelah snapshot close.

Temuan grounding tambahan yang wajib masuk scope hardening yang sama: `reverseSalesReturn` juga membaca allocation/claim/session sebelum transaction (`src/sales-returns/reversal.ts:68-89`) dan baru masuk transaction di `:99`; di dalam transaction hanya duplicate reversal yang di-recheck (`:100`). Cash-session check `:86-89` tidak diulang, dan status claim yang dibaca di `:84` dapat menjadi stale bila claim diverifikasi di window yang sama.

Temuan grounding tambahan kedua (availability idempotency, bukti source-level; tidak mengubah severity CR utama): exact same-key retry sales-return tidak authoritative di dalam transaction. `createSalesReturn` membaca existing key di `src/sales-returns/service.ts:136-140`, tetapi concurrent writer yang sama-sama miss akan membuat ref baru di `:183` sebelum journal idempotency lookup di `postBusinessDocument` (`src/accounting/journal-service.ts:282-288`); karena `sourceId` memakai ref baru, loser dapat menerima `idempotency key conflict` alih-alih replay committed result. `reverseSalesReturn` juga membaca replay key sebelum transaction (`src/sales-returns/reversal.ts:73-82`) lalu loser concurrent dapat jatuh ke `return already reversed` di `:100`. Ini bukan duplicate-effect karena constraint/transaction menahan corruption, tetapi multi-process exact-key retry semantics tidak robust. Masukkan fix kecil ini dalam Batch 4 karena refactor transaction yang sama sedang dilakukan.

### CR-2026-12-03 — MEDIUM: validation marker approval dapat ditimpa preflight lain

Root cause terverifikasi:

- Marker validation disimpan di kolom tunggal `approvals.consume_idempotency_key` selama `consumed_at` masih null; komentar lifecycle di `src/identity/approvals.ts:1514-1522`.
- `validateApprovalForConsumption` selalu membuat marker baru dan melakukan `UPDATE approvals SET consume_idempotency_key=?` tanpa membandingkan marker existing: `src/identity/approvals.ts:1536-1541`.
- Marker mengikat payload hash, consume idempotency key, actor user, actor session, expiry, dan nonce random: `src/identity/approvals.ts:1381-1409`.
- Consume inline mensyaratkan marker matching di row yang sama: `src/identity/approvals.ts:1487-1492`.
- Consume final hanya berhasil conditional bila kolom masih sama dengan marker yang dibaca: `src/identity/approvals.ts:1593-1605`.
- Karena satu kolom hanya dapat memuat satu marker, preflight B dengan consume key/actor/session berbeda dapat overwrite marker preflight A. Consume A kemudian gagal `approval consumption validation missing` walau input valid. Consumption tetap exactly-once, jadi failure ini fail-closed, tetapi hazard availability/ordering nyata dan menghukum writer pertama secara nondeterministik.

### CR-2026-12-04 — LOW/MEDIUM: stale channel/bank validation pada sales return

Root cause adalah boundary yang sama dengan CR-02: active channel dibaca sebelum transaction (`src/sales-returns/service.ts:142-145`), bank active/required dibaca sebelum transaction (`:156-159`), lalu tidak ada authoritative recheck di transaction. Update konfigurasi channel/bank yang commit sebelum refund `BEGIN IMMEDIATE` tidak terlihat oleh refund; insert/journal memakai snapshot stale.

## 5. Desain global yang disyaratkan

### 5.1 Prinsip transaction boundary

Aturan wajib untuk semua fix:

1. Preflight boleh tetap ada untuk error cepat, advisory classification, atau menghindari kerja berat, tetapi bukan authority.
2. Setiap fakta mutable yang mempengaruhi write harus dibaca ulang setelah `BEGIN IMMEDIATE` dalam transaction yang sama dengan write.
3. Karena SQLite serializes write transactions dan `transacted` memakai `BEGIN IMMEDIATE`, recheck di dalam transaction adalah locking/serialization boundary yang benar. Jangan membuat lock in-memory process-local sebagai pengganti; itu tidak menyelesaikan multi-process writer.
4. Jika preflight dan authoritative read berbeda, pilih salah satu:
   - lanjutkan dengan authoritative current state hanya bila semantic approval/idempotency tidak berubah dan perbedaan itu memang boleh;
   - atau throw drift error fail-closed bila approval/payload/custody semantic berubah.
   Untuk refund settlement, pilih fail-closed pada drift classification/custody yang material; operator retry setelah konfigurasi stabil.

### 5.2 Schema additive post-905

CR-01 dan CR-03 membutuhkan durable state baru. Buat schema migration additive berikutnya (target baseline: `906`) sesuai mekanisme yang diputuskan lane `06`. Jangan mengubah arti constant historis `EXACT_MONEY_EM10_SCHEMA_VERSION = 905`; tambahkan constant baru, misalnya `CONCURRENCY_HARDENING_SCHEMA_VERSION = 906` atau nama serupa.

Objek minimum:

```sql
CREATE TABLE sale_checkout_identities (
  checkout_id TEXT PRIMARY KEY,
  checkout_fingerprint_hash TEXT NOT NULL CHECK (length(checkout_fingerprint_hash) = 64),
  sale_ref TEXT NOT NULL REFERENCES sale_documents(ref_id),
  actor_user_id TEXT NOT NULL,
  actor_device_id TEXT NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX sale_checkout_identities_sale_idx ON sale_checkout_identities(sale_ref);

CREATE TABLE approval_consume_validation_markers (
  marker TEXT PRIMARY KEY,
  approval_id TEXT NOT NULL REFERENCES approvals(id),
  payload_hash TEXT NOT NULL,
  consume_key_hash TEXT NOT NULL,
  actor_user_hash TEXT NOT NULL,
  actor_session_hash TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL CHECK (expires_at_ms > 0),
  UNIQUE(approval_id, payload_hash, consume_key_hash, actor_user_hash, actor_session_hash),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (length(payload_hash) = 64),
  CHECK (length(consume_key_hash) = 64),
  CHECK (length(actor_user_hash) = 64),
  CHECK (length(actor_session_hash) = 64)
);
CREATE INDEX approval_consume_validation_markers_approval_idx
  ON approval_consume_validation_markers(approval_id, expires_at_ms);
```

Tambahkan trigger no-update/no-delete untuk `sale_checkout_identities` karena ia evidence insert-only. Jangan menambah trigger immutable pada marker table: marker memang harus dapat dihapus saat spent/expired/consume terminal.

Integrasi schema wajib:

- forward migration produksi `905 -> 906` additive;
- fresh-schema path mengikuti authority lane `06` dan menghasilkan objek yang sama;
- `src/runtime/schema-contract.ts` mengenali schema operasional 906 tanpa merusak klasifikasi/validasi historis 904/905;
- `src/db/backup-lane-schema.ts` mengenali 906 untuk backup, verify, restore drill, dan forward compatibility;
- backup/restore test membuktikan table baru ikut ter-backup dan constraint/triggers direstore;
- migration idempotent dalam arti tidak ada partial object bila gagal; migration berjalan dalam transaction `applyMigrations` yang ada.

## 6. Batch eksekusi wajib

### Batch 0 — ubah repro audit menjadi spesifikasi merah

1. Duplikasi logical checkout (`tests/concurrency-race-audit-2026-12.test.ts:46-78`) harus diubah: fresh operation key dengan `checkoutId` sama harus deep-equal result pertama; tetap hanya ada satu document/movement/allocation/journal.
2. Tambahkan negative test: `checkoutId` sama tetapi salah satu fakta ekonomi berbeda (`qty`, `unitPrice`, payment amount/channel/bank, customer/credit identity, atau note) harus `checkout identity conflict` dan tidak menambah effect.
3. Tambahkan positive test: dua cart legitimate payload-identical tetapi `checkoutId` berbeda harus tetap membuat dua sale.
4. Fault-injection refund (`:99-150`) harus diubah: refund harus throw drawer-closed error deterministic, tidak ada `refund_allocations`, tidak ada return document/journal/movement, dan expected drawer tetap sesuai snapshot close.
5. Tambahkan red tests CR-03/CR-04 sesuai desain di bawah sebelum implementasi.

Jangan menghapus komentar audit lama secara membabi buta; ubah nama/assertion menjadi regression-proof dan jelaskan bahwa repro sekarang membuktikan proteksi.

### Batch 1 — schema migration dan contract awareness

Implementasikan schema v906 seperti §5.2. Tulis test schema untuk:

- table/index/triggers ada pada migration forward;
- `sale_checkout_identities` tidak dapat diupdate/delete;
- backup/restore drill mengenali schema baru;
- runtime operational coherence pada schema baru lulus;
- database lama 904/905 tetap diklasifikasikan sesuai kontrak historis atau dimigrasikan melalui jalur resmi, bukan silent unknown.

Jika lane `06` memutuskan pemangkasan compatibility, ikuti bentuk final itu; yang tidak boleh hilang adalah invariant logical contract: forward migration 905→906 ada, fresh install/post-migration schema punya objek sama, dan backup/runtime schema aware.

### Batch 2 — CR-01: logical checkout identity server-side

#### API dan type contract

- Tambahkan `checkoutId` required pada `SaleDocumentInput`, body `/api/sales`, parser accepted keys (`src/server/http.ts:1598-1612` pada HEAD baseline), payload client, dan test helper sale.
- Validasi format deterministic: string UUID sesuai regex UUID canonical; normalisasi ke lowercase sebelum fingerprint/storage. Tolak missing, non-string, whitespace, atau non-UUID dengan 400/domain error yang jelas. First-party client tetap memakai `crypto.randomUUID()`.
- Masukkan normalized lowercase `checkoutId` ke `canonicalSaleIdempotencyInput`/payload operation idempotency. Ini wajib: reuse operation key yang sama dengan cart ekonomi sama tetapi checkout berbeda harus menjadi `idempotency key conflict`, bukan replay palsu.
- Ini breaking API change yang disengaja. Jangan fallback ke `idempotencyKey` sebagai logical identity untuk request baru; fallback seperti itu mengabadikan bug untuk fresh-key retry. Dokumentasikan bahwa integrasi lama harus mengirim `checkoutId` eksplisit.

#### Canonical checkout fingerprint

Buat helper internal, misalnya `saleCheckoutFingerprint(input)`, yang canonical-hash payload berikut:

- schema/version constant `sale-checkout-v1`;
- `locationId`;
- `actorUserId` dan `deviceId` sebagai ownership scope;
- `refId` caller-supplied bila ada, atau null;
- lines setelah normalisasi canonical qty/unit price/discount, dalam urutan request;
- payments setelah normalisasi exact minor/channel/bank, dalam urutan request;
- credit/customer identity dan due-date override/input yang mempengaruhi dokumen;
- `note` atau null.

Eksplisit **jangan** masukkan:

- operation `idempotencyKey`;
- approval id/code/approval payload;
- `actorContext.sessionId`/capabilities/network/audit context;
- `cashSessionId` operasional (drawer rotation tidak boleh mengubah identitas cart);
- policy object atau transport field.

Fingerprint bukan pengganti `checkoutId`; ia hanya membuktikan bahwa retry dengan checkout yang sama benar-benar payload-compatible.

#### Runtime algorithm

Di `postSaleDocument`:

1. Validasi `checkoutId` sebelum preflight apa pun.
2. Pertahankan ordering operation-key replay existing: bangun `idempotencyPayload`, panggil `classifyPostingRequest`, dan jika state `replay` maka skip semua preflight one-time resources seperti kontrak `src/payments.ts:793-819`. Setelah itu, sebelum approval validation/policy one-time work untuk non-replay, lakukan advisory lookup `sale_checkout_identities`:
   - jika row ada dan fingerprint/ownership cocok, return parsed `result_json` tanpa memvalidasi/mengonsumsi approval ulang dan tanpa mengevaluasi current policy;
   - jika row ada tetapi fingerprint/ownership tidak cocok, throw `checkout identity conflict`.
3. `executePosting` tetap memakai operation `idempotencyKey` seperti sekarang agar exact operation replay contract tidak berubah.
4. Di dalam write callback transaction, sebelum `prepareSaleCredit`, policy recheck, approval consume, movement, allocation, atau journal, lakukan authoritative lookup checkout lagi:
   - hit: cocokkan hash dan ownership lalu return stored result;
   - mismatch: throw conflict sehingga seluruh transaction rollback;
   - miss: lanjut posting normal.
5. Bangun result sale seperti sekarang. Sebelum return dari callback, insert row `sale_checkout_identities` dengan fingerprint, sale ref, ownership, dan `JSON.stringify(result)`. Jangan menyimpan operation key pertama di table ini: key caller dapat memuat material operasional sensitif dan sudah tersimpan di ledger operation yang ada; checkout table tidak membutuhkannya untuk replay. Insert harus berada dalam transaction yang sama sehingga checkout identity tidak pernah commit tanpa sale fact lengkap, dan sale tidak pernah commit tanpa checkout identity.
6. Karena transaction write SQLite serialized, dua writer concurrent tidak dapat sama-sama miss dan commit. Writer kedua menunggu write lock; bila masuk setelah commit pertama, authoritative lookup hit dan replay. Busy timeout hanya operational failure yang boleh di-retry mekanisme existing, bukan evidence duplicate atau conflict bisnis.
7. Jangan mencoba meresume partial sale dari child idempotency keys. Jika transaction rollback, tidak ada partial fact; retry bersih dari awal.

#### Client/draft migration

- Ganti/extend `CartIdempotencySession` (`src/client/screens/kasir-model.ts:82-102`) menjadi cart identity session yang menyimpan dua UUID berbeda: `checkoutId` logical dan operation `idempotencyKey`.
- `finishCart()` membersihkan keduanya. Retry normal memakai keduanya yang sama. Mekanisme masa depan boleh merotasi operation key setelah outcome benar-benar diketahui tidak committed, tetapi `checkoutId` tidak boleh berubah selama cart sama.
- `saleSubmissionPayload` (`src/client/screens/kasir-model.ts:110+`) harus mengirim `checkoutId` bersama `idempotencyKey`.
- Draft cart (`src/client/screens/kasir-draft.ts:27-38`) harus persist `checkoutId`. Naikkan draft version. Untuk draft version lama yang hanya punya `idempotencyKey` UUID, gunakan key itu sebagai `checkoutId` recovery agar in-flight cart tidak kehilangan logical identity; biarkan operation key tetap key lama.
- `KasirScreen.tsx` harus mengambil `checkoutId` dari session dan mengirimkannya pada `/api/sales` di jalur submit yang sama (`:308-315` pada HEAD baseline). Jangan mengubah semantic ambiguous-submit `:325-330`: ambiguous network tidak boleh otomatis membuat cart baru.
- Draft scope `user/device/location/cashSession` saat ini (`kasir-draft.ts:13-18`) bukan server control. Jangan memperluas scope client lane ini kecuali test membuktikan regression konkret; cukup pastikan checkoutId ikut tersimpan dalam scope yang sudah ada. Dokumentasikan bahwa draft yang sengaja dihapus user/scope berarti client kehilangan identity; server tidak dapat menginfernya secara aman.

#### Test wajib CR-01

- exact same operation key replay tetap replay;
- cart draft menyimpan/merestore `checkoutId`; ambiguous network retry mengirim checkout yang sama; `finishCart` merotate checkout dan operation key untuk cart berikutnya;
- same checkout + fresh operation key replay result sama dan counts tetap satu;
- same checkout + payload berbeda conflict dan counts tidak bertambah;
- same operation key + payload ekonomi sama tetapi checkout berbeda menghasilkan `idempotency key conflict`;
- different checkout + payload byte-identical posts dua sale legitimate;
- approval-backed sale: committed sale retry dengan fresh key tidak memerlukan/mengonsumsi approval ulang;
- rollback setelah approval consume (misalnya injected failure setelah consume tetapi sebelum commit) tidak meninggalkan checkout row dan exact retry masih dapat memakai approval valid sesuai lifecycle existing;
- multi-process test memperluas `tests/accounting-multiprocess-concurrency.test.ts` atau membuat test baru: dua proses memposting checkout sama dengan operation key berbeda; hanya satu economic effect dan kedua proses mendapat result yang sama tanpa duplicate effect. Jangan menerima `SQLITE_BUSY` atau conflict operasional sebagai outcome normal; busy retry/serialization yang benar harus membuat writer kedua membaca checkout committed lalu replay.
- HTTP integration: missing/invalid `checkoutId` 400; valid request/replay berperilaku sama seperti service-level.

### Batch 3 — CR-03: pisahkan validation markers dari kolom consume final

Batch ini hanya boleh dieksekusi setelah owner gate §1 butir 5(b) terpenuhi. Tambahkan addendum decision singkat yang menyatakan ADR 0012#10 dibatasi untuk V1 dan superseded untuk hardening post-migration karena multi-process sudah menjadi scope owner (ADR 0012#8) dan audit CR-2026-12-03 membuktikan liveness hazard. Update juga `docs/security/identity-access-verification.md` agar tidak lagi menggambarkan overwrite sebagai behavior yang diterima.

Desain ini menggantikan single-slot marker tanpa mengubah threat model approval:

1. `validateApprovalForConsumption` tetap harus di luar caller transaction (`src/identity/approvals.ts:1523-1526`) agar wrong-attempt counting/audit commit independent.
2. Setelah `evaluateConsumption(..., 'preflight')` sukses, buat marker random baru seperti sekarang, tetapi insert atau replace binding-row yang sama di `approval_consume_validation_markers`; jangan overwrite `approvals.consume_idempotency_key`. Unique tuple memastikan satu proof per exact `(approval,payload,consume key,actor user,actor session)`, sambil proof actor/key berbeda dapat coexist.
3. Simpan hash komponen binding (`payload_hash`, `sha256(consume idempotency key)`, `sha256(actor user)`, `sha256(actor session)`, expiry ms). Jangan simpan approval code. Karena marker existing saat ini sudah memakai hash key, desain ini tidak memperluas exposure; jangan menambah raw consume key baru ke table marker.
4. Preflight concurrent untuk approval yang sama kini dapat coexist. Tidak ada overwrite.
5. `evaluateConsumption(..., 'inline')` mencari marker table berdasarkan approval id + payload hash + consume key hash + actor user/session hash + expiry current. Tidak ditemukan => `approval consumption validation missing` seperti sekarang.
6. Consume final tetap conditional `UPDATE approvals ... WHERE status='approved' AND consumed_at IS NULL`; tidak perlu lagi predicate marker di kolom `consume_idempotency_key`. Setelah update success, hapus semua marker untuk approval itu dalam transaction yang sama karena approval terminal. Simpan final consume key di `approvals.consume_idempotency_key` seperti sekarang.
7. Failure setelah marker dipresentasikan tetap memanggil invalidation exact marker dalam transaction yang sama. Jika business transaction rollback, deletion ikut rollback sehingga exact retry valid — semantic yang sama seperti komentar existing `src/identity/approvals.ts:1368-1371`.
8. Cleanup opportunistic marker expired boleh dilakukan di preflight transaction yang sama; jangan mengubah expiry approval/code.
9. Migrasi harus tetap purely additive: jangan clear atau rewrite marker ephemeral lama di `approvals.consume_idempotency_key`. Marker lama memang tidak lagi authorize consume pada binary baru karena inline proof lookup pindah ke table; client cukup melakukan preflight ulang, yang merupakan fail-closed aman. Biarkan nilai lama apa adanya sebagai evidence/rollback compatibility sampai consume final menimpanya dalam workflow normal, dan jangan pernah menyentuh final consume key pada row consumed. Test migration harus membuktikan tidak ada row approval yang berubah.

Test wajib CR-03:

- dua preflight valid concurrent/serial dengan consume key berbeda sama-sama sukses; consume pertama commit, consume kedua gagal `approval already consumed` atau terminal-state error, bukan `validation missing` karena overwritten;
- reversal ordering: preflight A, preflight B, consume A commit; marker A hilang/terminal; approval tepat satu kali consumed;
- business rollback setelah consume failure tidak menghapus marker exact retry (preserve semantics);
- wrong code invalidates only presented marker, bukan marker independent valid lainnya;
- final consume idempotency key conflict tetap fail-closed;
- cancel/revoke/expiry membuat marker tersisa tidak dapat dipakai;
- audit denial/success tetap satu per outcome dan tidak membocorkan key/code-derived material baru.

### Batch 4 — CR-02/CR-04: authoritative settlement validation di sales return

Refactor `createSalesReturn` dengan helper tunggal, misalnya `resolveRefundSettlement(db, input, actor, refundTotalMinor)`, yang mengembalikan object lengkap:

- channel row;
- custody mapping/account snapshot;
- bank row/null;
- settlement classification cash/external;
- permission settlement kind;
- drawer session row bila cash;
- expected drawer cash bila cash.

Preflight boleh tetap memanggil helper untuk early error dan approval decision, tetapi transaction harus memanggil helper lagi setelah `BEGIN IMMEDIATE` dan memakai hasil authoritative itu untuk semua insert/journal.

Di dalam transaction (`src/sales-returns/service.ts:180+`):

1. Recheck `prepareCreate`/payload hash seperti existing.
2. Resolve ulang channel active, custody active, requires_bank, bank active, cash/external shape.
3. Bandingkan material settlement snapshot preflight vs authoritative: channel code, bank id, custody account, affects drawer flag, settlement kind. Jika berbeda, throw deterministic `settlement configuration drift`/`approval payload mismatch` yang sesuai; jangan posting memakai state stale.
4. Untuk cash refund, recheck dalam transaction:
   - session exists;
   - `closed_at IS NULL`;
   - `location_id` sama;
   - `device_id` sama dengan actor/device;
   - `cashier_id` sama dengan actor user;
   - `expectedDrawerCashMinor(db, sessionId) >= refundTotalMinor`.
5. Untuk external refund, recheck tidak ada `cashSessionId`, custody tidak cash drawer, channel/bank active/requirements valid.
6. Gunakan authoritative custody snapshot untuk `refund_allocations` dan `buildSalesReturnJournalLines`; jangan memakai variable preflight stale.
7. Original payment allocation validation boleh tetap preflight karena allocation immutable, tetapi tidak ada larangan memindahkannya ke transaction. Yang penting channel/bank/cash mutable authoritative.

Sebelum generate `refId`/ID baru di `createSalesReturn`, recheck `sales_return_documents.idempotency_key` di dalam transaction. Jika row ada, validasi actor/payload/approval sama seperti fast path dan return replay result tanpa membuat ref/journal/effect baru. Lakukan hal yang sama untuk `sales_return_reversals.idempotency_key` di `reverseSalesReturn` sebelum duplicate-state error; ini memperbaiki ADJ availability exact-key concurrent yang dicatat di §4 tanpa mengubah duplicate-effect protection.

Untuk `reverseSalesReturn`:

- Pindahkan/ulangi session-open check `src/sales-returns/reversal.ts:86-89` ke dalam transaction `:99+` sebelum posting reversal.
- Baca ulang claim status di dalam transaction; jangan memakai object `claim` pretransaction untuk menentukan boleh/tidak reversal atau cancel. Jika status bukan expected state, throw deterministic. Jika masih unverified, conditional `UPDATE ... WHERE status='unverified'` existing harus tetap menangkap drift.
- Reversal cash session tetap boleh merujuk original allocation, tetapi hanya bila session masih open dalam transaction snapshot.

Mengapa bukan trigger: `closed_at`, `active`, dan custody mutable adalah state-at-write. SQLite write serialization plus authoritative recheck adalah invariant yang benar. Trigger current-state akan salah untuk rebuild/copy data historis dan dilarang di §2.

Test wajib CR-02/CR-04:

- fault-injection close sebelum refund `BEGIN IMMEDIATE` kini throw sebelum effect; snapshot expected/counted close tidak berubah;
- race ordering sebaliknya: refund commit lebih dulu, lalu close sukses dan snapshot close memasukkan refund;
- insufficient drawer cash yang berubah sebelum transaction throw `insufficient_drawer_cash` tanpa effect;
- shared cashier/device/location mismatch yang baru terjadi sebelum transaction throw tanpa effect (gunakan perubahan fixture yang sah, bukan direct mutation yang mustahil);
- channel deactivated atau bank deactivated sebelum transaction throw tanpa effect;
- channel custody mapping berubah sebelum transaction throw drift fail-closed, tidak ada journal memakai custody stale;
- reversal return fault-injection close sebelum transaction throw tanpa effect;
- claim verification yang commit sebelum reversal transaction membuat reversal throw `verified claim blocks reversal` tanpa effect;
- concurrent exact same-key `createSalesReturn` menghasilkan tepat satu return effect dan kedua caller mendapat replay/result equivalent, bukan `idempotency key conflict` hanya karena loser menggenerate ref baru;
- concurrent exact same-key `reverseSalesReturn` menghasilkan tepat satu reversal effect dan loser replay/result equivalent, bukan `return already reversed` semata;
- semua happy path refund cash/external dan reversal existing tetap hijau.

### Batch 5 — integrasi HTTP/client dan compatibility

- Update `/api/sales` parser/type/response error untuk `checkoutId` required.
- Update semua pemanggil internal `postSaleDocument` di tests/helpers/tools dengan checkout identity yang eksplisit.
- Pastikan ambiguous network handling UI tidak membuat checkout baru. Pesan pengguna harus tetap mengarahkan cek riwayat/duplicate prevention.
- Jika ada CLI/test utility/direct API docs yang menyebut sale request, update. Update `docs/architecture.md` bagian replay/idempotency dan schema/runtime version agar tidak stale.
- Tidak perlu mengubah drawer open/close idempotency keys; mereka operation-key scoped dan bukan logical checkout.

### Batch 6 — hardening regression end-to-end

- Perluas multi-process sale test agar skenario shared logical checkout benar-benar bermakna. Saat ini `tests/helpers/accounting-concurrency-child.ts` hanya memakai shared operation key `mp-sale-shared`; itu menguji operation idempotency lama, bukan fresh-key logical retry.
- Tambahkan/pertahankan ordering-balanced loop minimal 200 iterasi atau deterministic fault injection bila loop mahal, mengikuti gaya audit concurrency lama.
- Jalankan test existing approval consume-vs-revoke dan transfer/opname; jangan sampai regression.
- Jalankan browser/client test yang relevan bila tersedia; minimal typecheck dan unit draft/session test.

## 7. Risiko regression utama dan mitigasi

1. **Schema awareness 906 bisa membuat startup/backup fail-closed.** Mitigasi: batch schema dulu, test backup/runtime sebelum business logic.
2. **Logical replay dapat melewati current policy.** Ini intentional sama seperti operation-key replay: committed outcome tidak boleh berubah jadi failure karena policy tightened. Batasi hanya pada fingerprint/ownership exact; conflict tetap fail-closed.
3. **Approval lifecycle berubah halus.** Marker table mengubah storage, bukan semantic exactly-once. Uji wrong-attempt counting, rollback restore marker, revoke/cancel, consume conflict, dan audit redaction.
4. **Fingerprint terlalu sempit/longgar.** Terlalu sempit membuat legitimate retry conflict; terlalu longgar dapat menganggap dua carts berbeda sebagai replay. Ikuti daftar include/exclude §6 CR-01 persis dan uji field satu per satu.
5. **Cash session sengaja excluded dari fingerprint.** Ini memungkinkan cart sama diposting setelah drawer rotation, tetapi dokumen pertama tetap satu karena checkout replay. Itu lebih aman daripada duplicate sale; operator tetap tidak dapat memakai cart identity untuk sale kedua.
6. **Settlement drift dapat menurunkan availability.** Fail-closed lebih benar daripada refund ke custody/channel stale. Error harus cukup jelas agar operator retry setelah konfigurasi stabil.
7. **Migration marker lama.** Marker lama tidak dipakai oleh binary baru sehingga preflight ulang wajib; ini fail-closed dan sementara. Jangan “memperbaiki” dengan destructive cleanup. Uji bahwa approval approved masih dapat divalidasi ulang lalu consumed normal.
8. **SQLite busy semantics.** Jangan menutup race dengan menaikkan timeout saja. Test harus membuktikan tidak ada `SQLITE_BUSY` normal path yang sudah ada, sesuai multiprocess test baseline.
9. **API breaking change.** Dokumentasikan eksplisit; 400 untuk missing checkout lebih baik daripada silent fallback yang membuka duplicate.

## 8. Output akhir wajib lane implementasi

Laporan final lane implementasi harus memuat:

1. ringkasan per CR-01..CR-04 dan temuan reversal tambahan;
2. file yang diubah;
3. schema version final dan bentuk migration;
4. hasil `npm run verify` mentah/ringkas;
5. test baru/ubahan beserta assertion penting;
6. bukti multiprocess/fault-injection;
7. residual limitation eksplisit, terutama bahwa logical identity tetap membutuhkan client mengirim/preserve `checkoutId`;
8. commit hash.

## 9. Acceptance gate

Lane ini hanya boleh dianggap selesai bila semua benar:

- repro audit logical checkout tidak lagi duplicate dengan fresh operation key;
- repro audit refund-close sekarang fail tanpa effect;
- channel/bank/cash/claim state yang berubah dalam check-transact window tidak dipakai stale;
- validation marker preflight tidak dapat saling overwrite;
- exact operation idempotency dan legitimate repeat purchase tetap berfungsi;
- schema/backup/runtime coherence pasca-906 terbukti;
- tidak ada regression exact-money, immutable ledger, audit, approval lifecycle, atau existing concurrency suite;
- `npm run verify` pass.
