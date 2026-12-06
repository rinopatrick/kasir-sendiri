# Spec — Generic Transaction Attachment & Evidence — V1

Status: draft untuk owner gate 2026-12-06. Dokumentasi-only. **Tidak ada implementasi yang boleh dimulai dari spec ini sebelum owner menyetujui gerbang modul dan gate eksplisit di section 17.**

Baseline konten: current `main` lokal `75a5337` (`Merge branch 'feat/backup-operator-surface'`) plus dokumen payment, threat model, anti-fraud implementation spec, exact-money migration plan, identity/access, accounting core, backup/restore readiness, dan backup operator implementation yang ada pada baseline itu. Spec ini adalah follow-up langsung dari `docs/specs/2026-12-02-kasir-pembayaran-sesi-laci.md` section “Rekomendasi scope — attachment bukti bayar”; attachment memang sengaja tidak termasuk payment slice implemented.

## 1. Objective

Bangun satu sistem attachment/evidence generik, local-first, immutable-link, dan auditabel untuk transaksi KasirSendiri, dimulai dari bukti klaim pembayaran non-tunai tetapi tidak hardcoded untuk QRIS.

Masalah operasional yang digantikan: kasir saat ini memfoto bukti QRIS lalu mengirimnya ke WhatsApp toko. WhatsApp berfungsi sebagai evidence plus monitoring remote owner, tetapi berada di luar ledger, tidak terikat immutable ke sale/payment allocation, tidak punya permission model toko, dan tidak masuk backup/audit KasirSendiri.

Success berarti:

1. Kasir dapat mengunggah foto bukti QRIS/transfer dari flow kasir tanpa meninggalkan aplikasi.
2. Owner dapat melihat evidence itu dari remote visibility yang sah, dengan permission dan audit, tanpa menjadikan evidence sebagai bukti settlement bank.
3. Setiap attachment terikat immutable ke sale/payment allocation atau dokumen transaksi lain yang terdaftar.
4. File tidak dapat diganti diam-diam: bytes di-hash SHA-256, disimpan content-addressed, dibaca dengan permission, dan penghapusan operasional hanya tombstone berpermission.
5. Restore drill dapat membuktikan apakah referensi database ↔ blob file utuh, tetapi scope backup final tetap menunggu owner gate backup G13/ATT-G8.
6. Sistem tidak pernah mengubah status pembayaran QRIS/transfer menjadi “verified/settled” hanya karena attachment ada atau direview.

Non-goals V1: integrasi payment gateway, OCR, validasi nomor referensi bank, rekonsiliasi bank otomatis, malware scanner enterprise, sync multi-master antar toko, dan hard delete/retention purge.

## 2. Command, structure, dan implementation boundaries

Commands repo yang berlaku untuk implementasi masa depan:

```sh
npm run typecheck
npm test
npm run verify
npm run dev:api
npm run dev:client
npm run build
```

Struktur relevan saat ini:

- `src/payments.ts` — sale document, payment allocation, drawer session.
- `src/db/schema.ts` + `src/db/*migration.ts` — SQLite schema/migration runner; current `SCHEMA_VERSION = 12`.
- `src/server/http.ts` + `src/server/router.ts` — default-deny routes, authz, CSRF, JSON transport gates.
- `src/identity/permission-registry.ts` + `src/identity/authorization.ts` — permission registry, seed roles, location scoping.
- `src/identity/audit.ts` — append-only audit writer dan sensitive-key redaction.
- `src/accounting/custody.ts` — settlement evidence/accounting clearing, terpisah dari attachment evidence.
- `src/backup/service.ts` — backup SQLite `VACUUM INTO`, manifest hash, verification/drill primitives.
- `tests/*.test.ts` — node:test integration/unit tests.

Boundaries untuk implementasi nanti:

- Always: TDD red-green-refactor, `npm run verify`, server-side authorization, audit setiap create/read bytes/review/tombstone/quarantine, no silent schema rewrite.
- Ask first: dependency baru untuk image/PDF/malware processing, perubahan router transport global, schema migration version coordination, production activation sebelum owner gates.
- Never: menyimpan bytes di audit/audit export, memakai filename user sebagai path, menganggap MIME client sebagai kebenaran, auto-verify QRIS, hard delete evidence V1, membuka endpoint file statis generik, meng-copy implementasi Ketoko.

## 3. Capability map

| Module id | Responsibility | Depends on |
|---|---|---|
| `attachment-blob-store` | Local content-addressed file storage, SHA-256, atomic write, quarantine/orphan/missing detection | storage root gate ATT-G1 |
| `attachment-domain` | Logical attachment metadata, immutable links, dedupe semantics, events, review/tombstone state | `attachment-blob-store`, payment/sale registry |
| `attachment-api` | Authenticated HTTP surface, CSRF, route body limits, authz/location scope, safe byte responses | `attachment-domain`, identity router |
| `attachment-ux` | Kasir desktop + mobile capture/upload/pending failure UX, compression/normalization, replacement flow | `attachment-api` |
| `attachment-privacy-review` | Permission matrix, owner/admin review, privacy/redaction posture | `attachment-domain`, owner gates ATT-G4/G5 |
| `attachment-backup-restore` | Backup manifest/inventory/restore-drill integration for external blobs | `attachment-blob-store`, backup final G13 + ATT-G8 |
| `attachment-reporting` | Missing evidence, duplicate blob usage, unreviewed evidence, integrity exceptions | `attachment-domain`; AF-05/anti-fraud integration |

Build order yang direkomendasikan: `attachment-blob-store` → `attachment-domain` → `attachment-api` → `attachment-ux` → `attachment-reporting` → `attachment-backup-restore`. `attachment-backup-restore` boleh direkayasa paralel tetapi **tidak boleh production-activated** sebelum ATT-G8/final G13 owner-approved.

## 4. Current-main facts yang mengikat desain

1. `sale_documents` immutable; `payment_allocations` immutable melalui no-update/no-delete triggers. Allocation punya `id`, `sale_ref`, `channel_code`, `bank_id`, `amount`, `idempotency_key`.
2. Payment channel awal: `cash`, `qris`, `transfer_debit`; non-tunai wajib bank settlement. QRIS adalah pencatatan murni tanpa gateway.
3. Threat model AC-17: klaim non-tunai adalah unverified external claim sampai evidence/reconciliation ada. Attachment adalah kontrol penting tetapi tidak membuktikan mutasi bank.
4. Accounting punya `accounting.settlement.import` dan `accounting_settlement_evidence` untuk settlement/clearing. Itu terpisah dari bukti foto transaksi dan tidak boleh dicampur semantically.
5. Audit events append-only; permission enforcement server-side; route mutation saat ini wajib `application/json`, CSRF token untuk mutation authenticated, dan default JSON body limit 1 MiB.
6. Backup operator surface current-main sudah membuat SQLite `VACUUM INTO` snapshot plus manifest hash/bytes, backup inventory/copy/verification, dan non-production restore-file drill. Surface tetap `fail_closed_local_only`, network paths refused, production restore/off-device plaintext export non-active, dan open owner gates masih memuat G13/G18. Manifest format v1 hanya menjelaskan SQLite snapshot; tidak ada artifact manifest untuk file eksternal. Artifact scope non-SQLite/final G13 **belum owner-approved**.
7. Exact-money migration plan akan rebuild immutable operational evidence. Migration attachment masa depan harus memastikan `payment_allocations.id` dan `sale_documents.ref_id` tetap preserved oleh rebuild itu, atau attachment links ikut migration rehearsal.
8. Deployment target adalah local server per store + desktop/Electron kasir + overlay remote owner. POS harus tetap bekerja lokal/offline; internet hanya memengaruhi remote visibility.
9. `POST /api/sales` mengembalikan `paymentAllocationIds` dalam urutan yang sama dengan array `payments` request, sehingga client dapat memetakan allocation QRIS/transfer untuk prompt upload tanpa menebak dari nominal/channel.

## 5. Scope V1 minimum

V1 minimum yang boleh diimplementasikan setelah owner gate:

1. Generic attachment tables/services dengan target awal `payment_allocation` dan `sale_document`.
2. Upload satu file per request melalui JSON base64, tanpa multipart parser baru.
3. Image-only V1: JPEG, PNG, WebP setelah normalisasi client. PDF dan format dokumen lain deferred.
4. SHA-256 content-addressed dedupe untuk byte storage; business duplicate detection dilaporkan, tidak disembunyikan.
5. Link immutable, tombstone-only removal, append-only attachment events, audit read/write.
6. Permission keys dan role seed konservatif sesuai section 8, tetap configurable oleh permission management existing.
7. Kasir payment flow: setelah sale tersimpan, prompt bukti non-tunai; upload, preview sendiri, retry/discard eksplisit. Tidak ada hard block sale pada V1 kecuali owner nanti memilih enforcement di ATT-G3.
8. Owner/admin review state yang jelas: `unreviewed`, `accepted_as_evidence`, `needs_replacement`, `rejected`. Ini bukan settlement verification.
9. Read bytes endpoint yang diaudit dan hardened.
10. Missing evidence/duplicate usage report minimum atau integrasi read-model yang cukup untuk owner melihat non-tunai tanpa attachment.
11. Migration additive kosong/no-backfill dan restore integrity checker design.

## 6. Out of Scope (Deferred)

- PDF, video, audio, HEIC/HEIF, TIFF, scan multi-page, dan dokumen office. Alasan: validation/sanitization lebih kompleks daripada bukti foto QRIS V1.
- OCR/QRIS payload parsing, nomor referensi bank, face/customer detection, duplicate perceptual hash.
- Automatic settlement matching atau reconciliation mutation. Itu milik accounting/reconciliation lane.
- Multipart/chunked/resumable upload. JSON base64 cukup untuk image <=2 MiB V1 dan menjaga CSRF/transport posture.
- Persistent offline evidence queue di IndexedDB/device storage. Ini menyangkut privacy data-at-rest; gate ATT-G10.
- Server-side image re-encode/thumbnail generation dengan dependency native. V1 memakai normalized upload client-side dan original response yang sama.
- Redaction editor/derivative redacted copy. Model future tercatat di section 8.4 tetapi tidak diimplementasikan V1.
- Retention purge/hard delete/legal hold automation. Tombstone only; exact retention gate ATT-G6.
- Malware scanner integration. Hardening realistis local app di section 13 tetap wajib.
- Attachment untuk supplier purchase, transfer stok, kas manual, opname, receivable payment, accounting settlement evidence, backup/restore incident. Schema object registry menyiapkan, tetapi object types selain payment allocation/sale document tidak aktif sampai modul masing-masing ada.

## 7. Domain model dan invariant

### 7.1 Istilah

- **Blob**: byte sequence immutable yang diidentifikasi SHA-256.
- **Attachment**: logical evidence record yang menunjuk satu blob plus metadata capture/upload.
- **Link**: relasi immutable attachment → business object.
- **Review**: penilaian manusia bahwa evidence dapat dipakai untuk investigasi/reconciliation workflow. Review bukan settlement verification.
- **Tombstone**: penanda removal operasional; bytes/metadata/audit tetap ada sesuai retention decision.

### 7.2 Object registry

V1 hanya mengizinkan object type berikut:

| object_type | object_id canonical | Existence/scope validator |
|---|---|---|
| `payment_allocation` | decimal string dari `payment_allocations.id` | row exists; join `sale_documents` untuk location/actor/session |
| `sale_document` | exact `sale_documents.ref_id` | row exists; location dari sale |

Future reserved, tidak aktif di V1: `supplier_purchase`, `inventory_transfer`, `cash_manual`, `stock_opname`, `receivable_payment`, `accounting_settlement_evidence`, `backup_restore_incident`.

Service harus memakai registry server-side. Client tidak dapat mengirim object type arbitrer. Tidak ada generic foreign key SQLite; validasi existence + location terjadi dalam transaksi service yang sama dengan insert link.

### 7.3 Purpose taxonomy

V1 purposes:

- `payment_evidence` — bukti klaim tender non-tunai pada payment allocation.
- `transaction_document` — dokumen/foto pada sale document secara umum.

Future: `supplier_invoice`, `transfer_proof`, `cash_count_photo`, `settlement_evidence`, `incident_evidence`, `redacted_derivative`.

Purpose memengaruhi UI/reporting, tidak membuktikan kebenaran isi file.

### 7.4 Schema proposal (design only)

Nama migration final harus memakai next available schema version saat implementasi dan dikoordinasikan dengan exact-money lane. Jangan hardcode v13 bila lane lain sudah memakainya.

```sql
CREATE TABLE attachment_blobs (
  sha256 TEXT PRIMARY KEY CHECK (length(sha256) = 64),
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  mime_type TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('active','quarantined')),
  first_seen_at TEXT NOT NULL,
  first_uploaded_by TEXT NOT NULL,
  first_uploaded_session_id TEXT,
  first_uploaded_device_id TEXT,
  first_uploaded_location_id INTEGER,
  quarantined_at TEXT,
  quarantined_by TEXT,
  quarantine_reason TEXT
);
CREATE TRIGGER attachment_blobs_no_delete BEFORE DELETE ON attachment_blobs BEGIN
  SELECT RAISE(ABORT, 'attachment blobs immutable: quarantine or retention purge requires a new approved spec');
END;
CREATE TRIGGER attachment_blobs_immutable_fields_no_update BEFORE UPDATE ON attachment_blobs
WHEN OLD.sha256 <> NEW.sha256
  OR OLD.byte_size <> NEW.byte_size
  OR OLD.mime_type <> NEW.mime_type
  OR OLD.storage_key <> NEW.storage_key
  OR OLD.first_seen_at <> NEW.first_seen_at
  OR OLD.first_uploaded_by <> NEW.first_uploaded_by
  OR IFNULL(OLD.first_uploaded_session_id, '') <> IFNULL(NEW.first_uploaded_session_id, '')
  OR IFNULL(OLD.first_uploaded_device_id, '') <> IFNULL(NEW.first_uploaded_device_id, '')
  OR IFNULL(OLD.first_uploaded_location_id, -1) <> IFNULL(NEW.first_uploaded_location_id, -1)
BEGIN
  SELECT RAISE(ABORT, 'attachment blob immutable fields cannot be edited');
END;

CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  blob_sha256 TEXT NOT NULL REFERENCES attachment_blobs(sha256),
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  capture_source TEXT NOT NULL CHECK (capture_source IN (
    'mobile_camera','desktop_camera','file_picker','unknown'
  )),
  normalization_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','quarantined','tombstoned')),
  review_state TEXT NOT NULL CHECK (review_state IN (
    'unreviewed','accepted_as_evidence','needs_replacement','rejected'
  )) DEFAULT 'unreviewed',
  uploaded_at TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  uploaded_session_id TEXT,
  uploaded_device_id TEXT,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  upload_idempotency_key TEXT NOT NULL UNIQUE,
  reviewed_at TEXT,
  reviewed_by TEXT,
  review_reason TEXT,
  tombstoned_at TEXT,
  tombstoned_by TEXT,
  tombstone_reason TEXT
);
CREATE INDEX attachments_blob_idx ON attachments(blob_sha256);
CREATE INDEX attachments_status_review_idx ON attachments(status, review_state);
CREATE TRIGGER attachments_no_delete BEFORE DELETE ON attachments BEGIN
  SELECT RAISE(ABORT, 'attachments immutable: tombstone instead of delete');
END;
CREATE TRIGGER attachments_immutable_fields_no_update BEFORE UPDATE ON attachments
WHEN OLD.id <> NEW.id
  OR OLD.blob_sha256 <> NEW.blob_sha256
  OR OLD.original_filename <> NEW.original_filename
  OR OLD.mime_type <> NEW.mime_type
  OR OLD.byte_size <> NEW.byte_size
  OR OLD.capture_source <> NEW.capture_source
  OR OLD.normalization_json <> NEW.normalization_json
  OR OLD.uploaded_at <> NEW.uploaded_at
  OR OLD.uploaded_by <> NEW.uploaded_by
  OR IFNULL(OLD.uploaded_session_id, '') <> IFNULL(NEW.uploaded_session_id, '')
  OR IFNULL(OLD.uploaded_device_id, '') <> IFNULL(NEW.uploaded_device_id, '')
  OR OLD.location_id <> NEW.location_id
  OR OLD.upload_idempotency_key <> NEW.upload_idempotency_key
BEGIN
  SELECT RAISE(ABORT, 'attachment immutable upload fields cannot be edited');
END;

CREATE TABLE attachment_links (
  id INTEGER PRIMARY KEY,
  attachment_id TEXT NOT NULL REFERENCES attachments(id),
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  linked_by TEXT NOT NULL,
  linked_session_id TEXT,
  linked_device_id TEXT,
  link_idempotency_key TEXT NOT NULL UNIQUE,
  UNIQUE (attachment_id, object_type, object_id, purpose)
);
CREATE INDEX attachment_links_object_idx ON attachment_links(object_type, object_id, purpose);
CREATE TRIGGER attachment_links_no_update BEFORE UPDATE ON attachment_links BEGIN
  SELECT RAISE(ABORT, 'attachment links immutable: create a corrective link/event instead');
END;
CREATE TRIGGER attachment_links_no_delete BEFORE DELETE ON attachment_links BEGIN
  SELECT RAISE(ABORT, 'attachment links immutable: tombstone attachment instead');
END;

CREATE TABLE attachment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  attachment_id TEXT NOT NULL REFERENCES attachments(id),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'created','linked','deduplicated','review_accepted','review_needs_replacement',
    'review_rejected','tombstoned','quarantined','bytes_read','integrity_missing','integrity_mismatch'
  )),
  actor_user_id TEXT,
  actor_session_id TEXT,
  actor_device_id TEXT,
  location_id INTEGER,
  reason TEXT,
  payload_json TEXT NOT NULL,
  event_idempotency_key TEXT UNIQUE
);
CREATE INDEX attachment_events_attachment_idx ON attachment_events(attachment_id, occurred_at);
CREATE TRIGGER attachment_events_no_update BEFORE UPDATE ON attachment_events BEGIN
  SELECT RAISE(ABORT, 'attachment events immutable');
END;
CREATE TRIGGER attachment_events_no_delete BEFORE DELETE ON attachment_events BEGIN
  SELECT RAISE(ABORT, 'attachment events immutable');
END;
```

Catatan desain:

1. `attachments.status`, review fields, tombstone fields adalah current-state projection untuk query; semua perubahan wajib menulis `attachment_events` dan `audit_events` dalam transaksi yang sama. Link sendiri immutable.
2. `normalization_json` menyimpan fakta transformasi client: misalnya `{ "reencoded": true, "maxDimensionPx": 1600, "quality": 0.82, "exifStripped": true }`. Tidak boleh berisi bytes atau payload penuh.
3. `original_filename` disimpan sebagai metadata saja, disanitasi untuk display, dan tidak pernah dipakai sebagai filesystem path.
4. `attachment_events` bukan pengganti `audit_events`; keduanya ada karena audit security dan domain history punya consumer berbeda.

### 7.5 Invariant wajib

1. Hash SHA-256 selalu dihitung server-side dari bytes final yang diterima, bukan hash client.
2. `byte_size` harus sama dengan jumlah bytes final. Mismatch → reject/quarantine.
3. Tidak ada update bytes untuk attachment yang sama. “Ganti bukti” = upload attachment baru + tombstone/review state pada attachment lama sesuai permission.
4. Tidak ada unlink/delete link. Removal operasional hanya `tombstoned`.
5. Tidak ada attachment aktif tanpa link pada akhir create flow V1. Upload endpoint V1 adalah create+link atomically dan V1 mengizinkan **tepat satu initial link per attachment**; multi-link dokumen batch adalah deferred karena mengubah location/privacy semantics.
6. Satu blob boleh dipakai oleh beberapa logical attachments, tetapi exact same blob pada target berbeda harus muncul sebagai duplicate signal.
7. Attachment tidak pernah mengubah payment allocation, sale total, journal, custody, atau reconciliation state.
8. Backfill migration bersifat no-op: semua existing sale/payment allocation tidak punya attachment; sistem tidak mengarang evidence historis dari WhatsApp.

## 8. Privacy, permission, redaction, remote visibility

### 8.1 Permission keys proposal

| Key | Status | remoteRestricted | Tujuan |
|---|---|---:|---|
| `attachment.create` | active | false | upload+link evidence dalam location scope |
| `attachment.read_own` | active | false | membaca attachment yang diupload actor atau terkait sale actor sendiri |
| `attachment.read` | active | true | membaca semua attachment dalam location/company scope yang sah; remote memerlukan `remote.admin` sesuai posture registry |
| `attachment.review` | active | true | menandai accepted/needs replacement/rejected sebagai evidence |
| `attachment.tombstone` | active | true | tombstone attachment dengan reason |
| `attachment.quarantine` | active | true | quarantine manual/integrity response bila UI operational dibuat |
| `attachment.purge` | reserved-future | true | future hard delete/retention purge; tidak dipakai V1 |

`attachment.create` dan `attachment.read_own` masuk `PIN_SESSION_ALLOWED_KEYS` bila PIN diaktifkan, karena capture bukti adalah bagian throughput counter. Review/tombstone/quarantine tidak boleh dari PIN session.

Semua key kecuali future global maintenance masuk `LOCATION_REQUIRED_PERMISSION_KEYS` bila target/attachment punya location. Service tetap authoritative: permission route hanya gerbang awal.

### 8.2 Role seed rekomendasi konservatif (gate ATT-G4)

| Role | create | read_own | read | review | tombstone | quarantine |
|---|---:|---:|---:|---:|---:|---:|
| cashier | ya | ya | tidak | tidak | tidak | tidak |
| admin | ya | ya | ya, local scope | ya, local scope | tidak default | tidak default |
| owner | ya | ya | ya termasuk remote bila `remote.admin` sah | ya | ya | ya |

Rekomendasi ini bukan keputusan final. Owner gate harus memutuskan apakah admin boleh review/tombstone, apakah owner remote read byte evidence diperbolehkan, dan apakah reviewer boleh me-review attachment yang dia upload sendiri. Rekomendasi conservative: cashier/admin tidak boleh self-review; owner boleh karena struktur toko kecil, tetapi audit tetap menunjukkan self-review.

Service rules yang tidak boleh dikendurkan client:

1. `attachment.create` tanpa `attachment.read` hanya boleh attach ke sale yang `actor_id`-nya sama dengan user session. Aktor dengan `attachment.read` boleh attach ke sale mana pun dalam location/company scope yang sah. Ini mencegah kasir menempelkan/menimpa evidence pada sale kasir lain sambil tetap memungkinkan admin/owner melengkapi dokumen.
2. `attachment.read_own` melihat attachment bila `uploaded_by = actor.userId` atau sale terkait punya `actor_id = actor.userId`. Selain itu perlu `attachment.read`.
3. `attachment.review` dan `attachment.tombstone` tidak dapat dilakukan terhadap attachment `quarantined`; tombstone attachment yang sudah tombstoned hanya boleh idempotent replay dengan key sama, bukan mengubah reason.

### 8.3 Privacy minimization

1. Attachment dapat memuat nomor HP, nama akun bank/e-money, wajah, QRIS payload, lokasi EXIF, atau data pribadi customer. UI upload harus memperingatkan: “Foto hanya area bukti pembayaran; hindari wajah/nomor HP yang tidak perlu.”
2. Client normalization mere-encode image sehingga EXIF/GPS metadata umum tidak ikut terkirim. Ini privacy improvement, bukan jaminan sanitasi malware.
3. Karena filename user dapat berisi PII, audit tidak menyimpan filename penuh. Audit hanya menyimpan hash metadata canonical dan ringkasan (`byteSize`, `mimeType`, `sha256`, target, outcome). Filename lengkap hanya ada di attachment metadata dengan akses permission.
4. Bytes read selalu diaudit. Metadata list/read boleh diaudit ringkas dengan count/filter, mengikuti anti-fraud implementation pattern.
5. Remote visibility adalah fitur, tetapi byte evidence adalah data sensitif. Karena itu `attachment.read` remoteRestricted; owner remote harus memakai overlay + session + `remote.admin` posture existing.

### 8.4 Redaction posture

V1: **tidak ada redaction editor dan tidak ada overwrite redaksi**. Jika salah capture/terlalu sensitif, alur konservatif adalah upload replacement lalu owner/admin berpermission tombstone evidence lama. Tombstone tidak menghapus bytes karena evidence/audit integrity.

Model future boleh menambah `attachment_derivatives` dengan `kind='redacted'`, `source_attachment_id`, `blob_sha256`, actor/reason. Original tidak pernah ditimpa; role tanpa `attachment.read` hanya melihat derivative. Ini deferred dan owner gate ATT-G5 menentukan apakah redaction wajib sebelum supplier/customer documents diaktifkan.

## 9. Verification semantics — evidence of claim, never proof of settlement

Aturan keras:

1. Payment allocation QRIS/transfer/debit tetap `unverified_external_claim` secara konsep sampai reconciliation lane memiliki settlement evidence/mutasi bank yang valid.
2. Upload attachment, dedupe, review `accepted_as_evidence`, dan tombstone tidak mengubah status settlement, payment allocation, sale journal, custody account, atau reconciliation.
3. Jangan memakai nama status `verified` pada attachment review V1. Gunakan vocabulary eksplisit:
   - `unreviewed` — belum dilihat reviewer.
   - `accepted_as_evidence` — reviewer menilai file layak sebagai evidence claim; bukan bukti uang masuk.
   - `needs_replacement` — reviewer meminta bukti lebih jelas/benar.
   - `rejected` — reviewer menolak file sebagai evidence claim.
4. UI harus menampilkan microcopy yang tidak ambigu: “Bukti foto ini adalah evidence klaim pembayaran, bukan konfirmasi settlement bank/e-money.”
5. Hanya accounting settlement evidence/mutation/import yang dapat menjadi input rekonsiliasi settlement. Attachment dapat direferensikan reviewer, tetapi tidak menjadi posting journal atau custody movement.
6. Alert/report “non-tunai tanpa attachment” adalah operational exception, bukan fraud verdict.

## 10. Local-first file storage design

### 10.1 Storage backend dan root — owner gate ATT-G1

Rekomendasi konservatif: external local filesystem content-addressed store, bukan SQLite blob inline. Alasan: SQLite backup `VACUUM INTO` tetap cepat/konsisten, blob tidak membengkakkan database, dan file dapat diverifikasi/incremental-copy per hash. Rekomendasi ini **bukan keputusan** karena final backup G13 menanyakan tepat apakah blob masuk SQLite atau file eksternal.

Jika owner menyetujui rekomendasi:

- Development default: `<repo>/artifacts/attachments/`.
- Production default: sibling data directory yang dipilih installer/packaging, misalnya `<data-root>/attachments/`; exact production root ditetapkan ATT-G1.
- Network paths (`//server/share`, UNC, mapped network drive bila terdeteksi) ditolak untuk primary store V1, konsisten dengan backup local-only posture.
- Tidak ada symlink/hardlink attack surface: root harus dibuat service dengan permission ketat; open memakai no-follow semantics bila platform mendukung; path final selalu generated.

Layout:

```text
<attachment-root>/
  objects/ab/cd/<sha256-64-hex>       # immutable active bytes
  incoming/<uuid>.part                # temporary atomic write
  quarantine/<yyyy>/<mm>/<uuid>       # isolated suspect/corrupt content
  orphans/<yyyy>/<mm>/<uuid>          # file tanpa DB row, evidence operasional, tidak auto-delete V1
```

Storage key adalah path relatif generated, bukan user input. Active object tidak memakai extension karena extension tidak authoritative.

### 10.2 Atomic write dan failure states

Pipeline server:

1. Decode base64 menjadi bytes dengan ukuran hard cap sebelum decode penuh.
2. Validasi MIME magic + ukuran + format whitelist.
3. Hitung SHA-256 server-side.
4. Tulis ke `incoming/<uuid>.part` dengan `wx`, mode `0600`; fsync file bila API platform tersedia.
5. Rename ke `objects/<aa>/<bb>/<sha256>`; bila target sudah ada, verifikasi size/hash lalu hapus temp. Tidak pernah overwrite object existing.
6. Dalam DB transaction: insert/reuse blob, insert attachment, validate target object/location, insert link, event, audit.
7. Bila DB transaction gagal setelah file ditulis, file menjadi orphan safe; startup janitor memindahkan orphan ke `orphans/` untuk investigasi. Orphan tidak diserve dan tidak dihitung evidence.
8. Bila validation gagal sebelum aktivasi, bytes ditolak; tidak diserve. Audit berisi hash/size/mime detection bila hash sudah dapat dihitung. Quarantine hanya untuk content yang perlu dipertahankan untuk investigasi atau corrupt pasca-aktivasi, bukan setiap upload invalid.

States:

- Blob `active` — readable by authorized attachment.
- Blob `quarantined` — bytes tidak diserve; metadata/audit tetap ada; hanya owner berpermission dapat memutuskan masa depan. Un-quarantine bukan V1.
- Attachment `active` — visible operational sesuai permission.
- Attachment `quarantined` — hidden/tidak readable operational; owner dapat melihat metadata exception.
- Attachment `tombstoned` — hidden dari operational list, tetapi metadata/bytes/history tetap untuk investigasi/backup sesuai retention.
- File missing/corrupt pada disk — derived integrity exception; read fails closed dengan error `attachment_blob_unavailable`, event/audit integrity dicatat oleh verification/read path. Tidak ada silent repair.

### 10.3 Dedupe exact

1. Blob dedupe mandatory: bytes yang sama disimpan sekali per installation.
2. Idempotency: same `uploadIdempotencyKey` mengembalikan attachment original tanpa duplikasi.
3. Same bytes + same target + same purpose + existing active attachment → return existing attachment dengan `deduplicated: true`; tidak membuat logical duplicate baru.
4. Same bytes pada target berbeda → buat logical attachment baru yang share blob bila upload memang valid, tetapi response/report menandai `duplicateAcrossTargets: true`. Jangan auto-reject V1 karena dokumen batch legitimate mungkin ada; untuk QRIS ini tetap sinyal investigasi kuat.
5. Dedupe hanya byte-exact. Perceptual similarity deferred.

## 11. Upload/capture UX

### 11.1 Flow kasir desktop

1. Setelah sale tersimpan, payment result menampilkan daftar allocation non-tunai (`QRIS`, `Transfer/Debit`) dengan tombol “Tambah bukti”.
2. Kasir dapat memilih file atau memakai camera bila browser/Electron menyediakan device. File picker tetap primary pada desktop.
3. Preview lokal muncul sebelum upload. Kasir dapat retake/crop sederhana/confirm. Crop editor penuh deferred; V1 cukup retake/preview.
4. Client normalizes image: orientasi benar, EXIF stripped by re-encode, longest edge maksimum 1600 px, JPEG quality awal 0.82. PNG/WebP input boleh menjadi JPEG output kecuali kebutuhan alpha jelas; evidence foto tidak memerlukan alpha.
5. Jika output >1.5 MiB, retry 1280 px quality 0.75. Jika tetap >2 MiB, upload ditolak client-side dengan pesan minta foto lebih dekat/ulang.
6. Upload in-progress terlihat per allocation. Success menampilkan thumbnail/status `unreviewed` dan copy “Bukti tersimpan — bukan konfirmasi settlement.”
7. Failure menampilkan exact actionable state: `network/interrupted`, `server rejected file`, `storage full`, `permission denied`, atau `duplicate detected`. User dapat retry atau discard dengan konfirmasi. Sale yang sudah posted tidak dibatalkan oleh attachment failure.
8. Jika attachment wajib menurut owner policy masa depan, sale completion copy harus menampilkan “wajib” sebelum posting; V1 default tidak hard-block sampai ATT-G3 diputuskan.

### 11.2 Flow mobile/remote owner

1. Mobile memakai `<input type="file" accept="image/*" capture="environment">` atau file picker; tidak ada native dependency.
2. Owner/admin yang mereview melihat list missing/unreviewed evidence, thumbnail aman, metadata actor/device/time, target sale/allocation, duplicate warning, dan tombol review.
3. Review decision wajib reason untuk `needs_replacement`/`rejected`; optional note untuk `accepted_as_evidence` tetapi audit actor tetap wajib.
4. Mobile remote read byte attachment hanya melalui backend POS yang sama; tidak ada cloud relay file. Internet/overlay down berarti remote evidence tidak tersedia, tetapi POS lokal tetap jalan.

### 11.3 Offline/local-first failure posture

V1 tidak menjanjikan offline queue persistent. Rationale: backend kasir adalah local server sehingga counter utama tidak bergantung internet; mobile capture persistent queue menyimpan evidence sensitif di device storage dan perlu owner gate ATT-G10.

Minimum V1:

- Draft file disimpan memory-only selama halaman tidak ditutup.
- Navigasi/close saat pending upload memunculkan warning browser/dalam app.
- Setelah retry window hilang, UI tidak mengklaim evidence ada; missing evidence report menangkap gap.
- Tidak ada background sync service worker untuk bytes.
- Tidak ada silent upload ulang setelah permission/status berubah; retry harus user-initiated atau explicit “Retry” dalam session yang sama.

## 12. API/client surface

### 12.1 Routes V1

Semua route authenticated; semua mutation CSRF=true; semua response error memakai shape existing `{ error: { code, message, details? } }`. Tidak ada public/static file route.

| Method/path | Permission | Body/response | Catatan |
|---|---|---|---|
| `POST /api/attachments` | `attachment.create` | create+link atomically | route-specific JSON body cap |
| `GET /api/attachments?objectType=...&objectId=...` | `attachment.read` atau `attachment.read_own` | metadata list | service enforces own-vs-all |
| `GET /api/attachments/:id` | `attachment.read` atau `attachment.read_own` | metadata + links + review summary | no bytes |
| `GET /api/attachments/:id/bytes` | `attachment.read` atau `attachment.read_own` | binary image | audited per read |
| `POST /api/attachments/:id/review` | `attachment.review` | review decision | CSRF, idempotent |
| `POST /api/attachments/:id/tombstone` | `attachment.tombstone` | reason | CSRF, idempotent |
| `POST /api/attachments/:id/quarantine` | `attachment.quarantine` | reason | boleh disediakan service-first; UI optional V1 |

Tidak ada `DELETE /api/attachments/:id`, tidak ada PATCH metadata, tidak ada unlink endpoint.

### 12.2 Create request exact

```json
{
  "idempotencyKey": "uuid-or-unique-client-key",
  "target": { "type": "payment_allocation", "id": "123" },
  "purpose": "payment_evidence",
  "fileName": "qris.jpg",
  "captureSource": "mobile_camera",
  "mimeType": "image/jpeg",
  "bytesBase64": "...",
  "normalization": {
    "reencoded": true,
    "exifStripped": true,
    "maxDimensionPx": 1600,
    "quality": 0.82
  }
}
```

Validation exact:

- key set tidak boleh berlebih; unknown fields rejected.
- `target.type` harus registry V1; `objectId` canonical non-empty <=128 chars.
- `purpose` harus taxonomy V1.
- `fileName` display metadata <=180 chars setelah trim; control chars rejected.
- declared `mimeType` optional as hint but must match detected whitelist when present.
- base64 canonical exact: length mod 4 = 0, hanya alphabet `A-Z a-z 0-9 + /` plus maksimum dua `=` terminal, whitespace/URL-safe variant rejected; decoded byte size >2 MiB rejected; total JSON body cap route <=4 MiB.
- Business attachment-per-target cap memakai angka owner-approved ATT-G7. Independen dari business cap, hard safety cap V1 adalah 20 active attachments per target/purpose dan tidak dapat dimatikan/dinaikkan tanpa delta spec. Semua limit ditegakkan server-side, bukan client-only.

Response success:

```json
{
  "attachmentId": "att_...",
  "sha256": "64hex",
  "byteSize": 742133,
  "mimeType": "image/jpeg",
  "status": "active",
  "reviewState": "unreviewed",
  "links": [{ "objectType": "payment_allocation", "objectId": "123", "purpose": "payment_evidence" }],
  "deduplicated": false,
  "duplicateAcrossTargets": false
}
```

### 12.3 Review request exact

```json
{
  "idempotencyKey": "uuid",
  "decision": "accepted_as_evidence",
  "reason": "opsional untuk accepted; wajib untuk needs_replacement/rejected"
}
```

Review idempotent pada same idempotency key. Repeated different decision creates new event? V1 conservative: latest review state dapat berubah oleh reviewer berpermission, tetapi setiap perubahan append event+audit. Itu bukan edit silent.

### 12.4 Byte response hardening

- `Content-Type` hanya detected whitelist (`image/jpeg`, `image/png`, `image/webp`).
- `X-Content-Type-Options: nosniff`.
- `Content-Disposition: inline; filename="attachment-<id>.<safe-ext>"` generated server-side; filename user tidak dipakai.
- `Cache-Control: private, no-store`.
- `Content-Security-Policy: sandbox` atau equivalent restrictive header bila kompatibel dengan client shell.
- Range request tidak diperlukan V1; boleh return 200 full bytes saja.
- Tombstoned/quarantined bytes tidak diserve ke operational roles; owner dengan `attachment.read` dapat melihat metadata, tetapi bytes tombstoned tetap readable hanya bila owner gate ATT-G4 mengizinkan. Rekomendasi konservatif: bytes tombstoned tetap readable owner-only untuk investigasi; quarantined tidak diserve sama sekali.

### 12.5 CSRF/authz/breadth hardening

1. Pertahankan invariant mutation `application/json` + `sec-fetch-site` cross-site rejection + `x-csrf-token`. Jangan menambah multipart/form-data untuk memenuhi upload.
2. Router perlu route-specific body limit: default tetap 1 MiB; `POST /api/attachments` maksimum 4 MiB. Jangan menaikkan global limit.
3. Read bytes tidak memakai CSRF karena GET, tetapi memerlukan session+device+permission dan diaudit.
4. Location scope diambil dari target authoritative. Untuk `payment_allocation`, join ke sale location; untuk `sale_document`, pakai sale location. Client selector bukan authority.
5. Abuse guard hard-coded V1: maksimum 20 create/minute/actor. Ini bukan business policy dan tidak configurable dalam V1; perubahan memerlukan delta spec. Karena body dibaca sebelum actor resolution, router juga wajib menolak `Content-Length` di atas cap sebelum membaca body dan memutus stream chunked yang melewati cap tanpa mengalokasikan payload penuh.
6. JSON parser breadth mengikuti canonical/body validation existing: reject arrays/object raksasa di luar field yang diharapkan; jangan pernah log bytes.

### 12.6 Error dan audit contract exact

Error codes yang harus dipakai implementasi:

| Kondisi | HTTP | code |
|---|---:|---|
| malformed JSON/unknown field/invalid canonical type | 400 | `invalid_request` |
| target type/object tidak ada atau tidak visible bagi actor | 400 | `invalid_attachment_target` |
| file whitelist/type magic mismatch | 400 | `unsupported_file_type` |
| attachment id tidak ada atau tidak visible untuk `read_own` | 404 | `attachment_not_found` |
| target/business/hard attachment count conflict | 409 | `attachment_limit_exceeded` |
| blob missing/corrupt saat read | 410 | `attachment_blob_unavailable` |
| body/file/base64 melebihi cap | 413 | `attachment_file_too_large` |
| content-type HTTP bukan JSON | 415 | `unsupported_media_type` |
| abuse guard create/minute | 429 | `attachment_rate_limited` |
| quota storage owner-approved penuh | 507 | `attachment_storage_quota_exceeded` |

`invalid_attachment_target` sengaja uniform untuk nonexistent versus inaccessible target agar endpoint create tidak menjadi oracle object-id lintas lokasi. Authentication/authorization failures tetap memakai `unauthenticated`, `forbidden`, `invalid_csrf`, dan `cross_site_request` posture existing.

Audit action minimum: `attachment.create`, `attachment.deduplicated`, `attachment.read_metadata`, `attachment.bytes_read`, `attachment.review`, `attachment.tombstone`, `attachment.quarantine`, `attachment.integrity_missing`, `attachment.integrity_mismatch`. `objectType='transaction_attachment'`, `objectId=attachmentId`; untuk dedupe/integrity yang berorientasi blob, `after` boleh memuat `blobSha256` tetapi tidak pernah bytes/base64/filename penuh. Review/tombstone reason memang bagian evidence audit dan hanya readable lewat audit permission existing.

Route implementations juga harus menambah entries eksplisit di permission route registries sehingga `tests/permission-coverage.test.ts` tetap membuktikan tidak ada route yatim.

## 13. Malware/file-type hardening realistis untuk local app

V1 tidak boleh mengklaim antivirus-grade protection. Yang realistis dan wajib:

1. Whitelist raster image only; magic bytes exact:
   - JPEG: `FF D8 FF`
   - PNG: `89 50 4E 47 0D 0A 1A 0A`
   - WebP: `RIFF` + `WEBP` pada offset yang benar
2. Reject executable/script/archive/container signatures dan extension misleading; extension bukan authority tetapi double-extension dapat menjadi warning UX.
3. Reject SVG walaupun image/svg+xml karena dapat memuat script/markup aktif.
4. PDF deferred karena struktur active content lebih kompleks.
5. Size cap 2 MiB post-normalization; body cap 4 MiB; dimension/pixel decode limit client-side. Server tanpa decoder tidak boleh mengklaim image dimension valid; itu dicatat sebagai limitation.
6. Serve with nosniff/sandbox/no-store, never shell-open path, never expose directory listing/static route.
7. Storage root/file mode 0700/0600 where supported. Windows ACL exact packaging harus diverifikasi pada implementasi installer.
8. Quarantine manual/integrity state; no automatic unquarantine.
9. Dependency scanner/decoder hanya boleh ditambahkan melalui owner-approved dependency decision dan threat review. ATT-G9 memutuskan apakah Defender/ClamAV integration wajib; rekomendasi conservative V1: tidak wajib karena whitelist raster + browser sandbox + local trust boundary, tetapi jangan klaim malware-safe.

## 14. Retention, quota, backup, restore implications

### 14.1 Retention/quota — gates, bukan asumsi

V1 tidak melakukan automatic purge. Tombstone tidak membebaskan storage karena evidence dapat dibutuhkan investigasi/restore. Exact retention duration, legal/tax requirement, archive media, dan kapan bytes boleh purged adalah ATT-G6.

Rekomendasi konservatif:

- no auto-delete/no auto-purge selama V1;
- hard purge hanya lewat future owner-approved `attachment.purge` dengan backup verified + investigation hold check + audit;
- quota awal 5 GiB per installation, warning 80%, hard stop uploads pada 100%; angka ini harus owner-approved di ATT-G7 sebelum production activation;
- saat quota penuh, upload gagal eksplisit; sale tetap valid, exception missing evidence naik, tidak ada silent eviction.

Exact quota semantics untuk implementasi:

1. `physicalStoreBytes` adalah byte disk actual/allocated size sejauh portable untuk `objects/ + quarantine/ + orphans/`, karena tujuan hard stop adalah mencegah disk penuh.
2. `evidenceBytes` adalah sum distinct `attachment_blobs.byte_size` yang direferensikan minimal satu attachment, termasuk tombstoned, dipakai untuk reporting budget bisnis.
3. Hard stop create terjadi bila `physicalStoreBytes + incomingByteSize > approvedQuotaBytes`; check ini terjadi sebelum write final dan lagi di critical section/rename path untuk mengurangi race. Duplicate blob yang sudah ada tidak menambah consumption.
4. Warning threshold adalah report-only dan tidak boleh menghapus/menolak diam-diam.
5. Orphan/quarantine tidak pernah auto-evicted untuk memenuhi quota V1; operator owner harus menyelesaikan exception sesuai runbook.

### 14.2 Backup inclusion — blocked by final G13/ATT-G8

Fakta ketegangan: backup operational readiness mengatakan attachment masa depan bila file eksternal “wajib masuk scope backup terpisah dengan manifest/hash”. Current backup operator implementation sudah nyata, tetapi snapshot-nya masih SQLite-only dan manifest v1 tidak memuat external artifact index; final G13 artifact scope juga tetap open. Karena itu spec ini **tidak memutuskan** bahwa existing backup otomatis mencakup attachment bytes. Faktanya pada current-main, attachment bytes eksternal memang **tidak** ikut `VACUUM INTO` dan tidak tercakup manifest v1.

Aturan aman:

1. Jangan production-activate attachment store sampai owner menjawab ATT-G8/final G13 untuk artifact scope.
2. Rekomendasi conservative: backup scope wajib mencakup database + attachment blob manifest + attachment object bytes atau copy content-addressed equivalent, lalu diintegrasikan ke backup inventory/copy/verification/drill existing. Bila owner menolak, fitur boleh pilot-only dengan warning besar, bukan production evidence system.
3. Backup manifest attachment section future harus menjadi extension/version bump eksplisit terhadap manifest v1 dan memuat installation id, store format version, root fingerprint non-secret, blob count, total bytes, per-blob `{sha256, byteSize, state}` atau hash-of-index bila size besar, created-at, dan encryption/copy custody sesuai backup lane. Jangan mencampur attachment metadata ke field SQLite snapshot yang sudah punya compatibility exact.
4. Content-addressed store memungkinkan incremental copy, tetapi copy orchestration USB/offsite tetap milik backup G1/G2/G10, tidak diinvent di sini. Semua copy/restore path tetap memakai local-path refusal dan containment posture backup existing.
5. Restore drill future wajib membuktikan: semua active/tombstoned attachment rows punya blob metadata; semua active blob rows punya file; hash+size match sample atau full-scan sesuai drill policy; links object existence valid; missing/corrupt masuk quarantine/exception report, bukan silent repair.
6. Restore tidak boleh mengaktifkan attachment bytes dari path network/untrusted tanpa verification. Hash match membuktikan integrity accidental/tamper sederhana, bukan authenticity penuh; final G18 tetap berlaku.

## 15. Migration/backfill posture

1. Migration hanya additive tables/index/triggers di atas; no backfill. Existing rows memang tidak punya attachment.
2. Migration harus berada dalam transaction runner existing, foreign key check, dan owner-approved implementation plan.
3. Seed permission keys baru ke registry. Role template owner menerima semua keys mengikuti existing top-up pattern; cashier/admin seed hanya sesuai gate ATT-G4. Jangan mengubah user-specific overrides existing diam-diam.
4. Jika migration berjalan di installation lama, tidak ada WhatsApp import. Bukti historis WhatsApp tetap di luar system of record kecuali owner nanti menyetujui migration/evidence-import delta spec.
5. Schema version sequencing harus dikoordinasikan dengan exact-money migration. Jangan mengasumsikan v13 kosong. Exact-money rebuild wajib mempertahankan `payment_allocations.id` dan `sale_documents.ref_id`; bila tidak, attachment migration/foreign evidence harus masuk rehearsal plan.
6. Rollback posture: schema additive tidak di-drop otomatis. Bila feature dimatikan, tables tetap ada kosong/terisi dan bytes tetap tunduk retention/backup gates. Tidak ada destructive rollback terhadap evidence.

## 16. Test plan untuk implementasi masa depan

Semua test masuk `tests/` dan `npm run verify` wajib hijau. Test list minimum:

### 16.1 Schema/domain integrity

- migration creates tables/index/triggers; no backfill rows on existing fixture sales.
- no-update/no-delete link triggers reject direct mutation.
- invalid object type/object id rejected; payment allocation location resolved via sale.
- idempotency upload/link/review/tombstone exactly-once.
- tombstone preserves row/link/events; replacement creates new attachment.
- review state transitions append events and audit.

### 16.2 Storage/hash/dedupe/quarantine

- SHA-256 and byte size match; tampered bytes fail verification/read.
- same bytes stored once; same target deduplicates logically; cross-target duplicate signal appears.
- no overwrite existing object; temp failure leaves no active evidence; orphan handling visible.
- missing file returns fail-closed error and creates integrity exception event/audit.
- quarantined bytes never served.
- storage root network/path traversal/symlink attempts rejected.

### 16.3 Security/authz/privacy

- cashier can create/read own but cannot read another cashier's attachment bytes, review, tombstone, or quarantine.
- admin/owner matrix exact per approved gate; remote restricted behavior verified with loopback/non-loopback contexts.
- invalid CSRF/content-type/cross-site mutation rejected; route body cap enforced without raising global cap.
- bytes not present in audit rows, audit export, error messages, or logs.
- filename/path control chars rejected; response headers use generated safe filename.
- authz denial is audited; object ids across locations cannot be probed/usefully exfiltrated.
- PIN session can create/read own only if that gate is approved; review/tombstone denied.

### 16.4 File-type/malware hardening

- JPEG/PNG/WebP magic accepted; SVG, PDF, EXE, ZIP, HTML, polyglot/mismatched MIME rejected.
- oversized body/base64 rejected before memory blowup within testable cap.
- nosniff/sandbox/no-store headers present.
- unknown extra request keys rejected.
- audit does not include raw fileName when it contains sensitive-looking control/secret tokens; metadata access remains permissioned.

### 16.5 UX/client

- payment completion for QRIS/transfer shows evidence prompt and correct “not settlement proof” copy.
- compression path strips metadata by re-encode and respects size/dimension budget; failure message actionable.
- retry idempotency does not duplicate attachment after flaky network.
- discard requires confirmation and leaves missing evidence state visible.
- duplicateAcrossTargets warning visible to reviewer.
- desktop/mobile responsive flows verified with browser evidence screenshots.

### 16.6 Reporting/accounting boundaries

- sale/payment/journal/custody rows unchanged by upload/review/tombstone.
- missing attachment report lists non-cash allocations without active attachment without calling them settled/unsettled fraud.
- accepted_as_evidence does not alter AF-05 unverified claim semantics until reconciliation lane explicitly consumes it.
- duplicate blob usage appears in owner report.

### 16.7 Backup/restore

- SQLite-only current backup does not silently claim attachment coverage.
- future approved attachment backup manifest counts/hashes match store; tamper/missing blob fails drill.
- restore drill verifies references and reports exact missing/corrupt counts.
- schema/app incompatibility and installation mismatch remain fail-closed.
- attachment backup does not include plaintext secrets and does not weaken backup G13/G18 gates.

## 17. Exact owner decision gates

| Gate | Exact decision required | Conservative recommendation | Blocking? |
|---|---|---|---|
| ATT-G1 | Storage backend/root: SQLite inline blob vs external local content-addressed filesystem; exact production root and ACL | External local filesystem `<data-root>/attachments`, generated paths only, no network primary store | Yes, before implementation activation |
| ATT-G2 | File classes and max file size for V1 | JPEG/PNG/WebP images only, max 2 MiB normalized; PDF/HEIC/video deferred | Yes, before API implementation |
| ATT-G3 | Apakah attachment wajib semua non-tunai, threshold nominal, atau optional? Boleh block sale atau hanya exception? | Wajibkan semua non-tunai bila flow terbukti cepat; V1 launch tanpa hard-block sale tetapi visible missing evidence. Jangan pilih threshold tanpa data operasional | Yes, before production activation |
| ATT-G4 | Exact cashier/admin/owner matrix untuk create/read/review/tombstone/quarantine dan remote byte visibility | cashier create/read_own; admin local read/review; owner full; tombstone owner-only default; remote bytes owner-only via `remote.admin` | Yes, before role seeding |
| ATT-G5 | Redaction/privacy posture: apakah redacted derivative wajib, siapa melihat original, apakah EXIF stripping sufficient | V1 no redaction editor; normalized image + tombstone/replace; deferred derivative redaction before customer/supplier docs | Yes for non-payment docs; recommended before broader rollout |
| ATT-G6 | Retention exact: duration, legal/tax stance, investigation hold, kapan purge/hard delete boleh ada | No auto-purge V1; purge only future owner-approved after verified backup/legal decision | Yes, before production retention claim |
| ATT-G7 | Storage budget/quota exact: per-file, per-target count, total installation, warning/hard-stop behavior | 2 MiB/file, 5 active/target default, 5 GiB total warning 80%, upload fail closed at cap, no eviction | Yes, before production activation |
| ATT-G8 | Backup/restore artifact scope: apakah attachment bytes+manifest masuk backup, media/copy/custody bagaimana, drill cadence apa | Include blob store+manifest/hash in backup before production; align final G13/G18. If rejected, pilot-only not production evidence | Yes, hard blocker for production |
| ATT-G9 | Malware scanning requirement: whitelist-only vs OS scanner integration | Whitelist raster + nosniff/sandbox/no-execute sufficient for V1 local threat model; scanner optional future, no malware-safe claim | No for implementation; yes if owner demands stronger assurance |
| ATT-G10 | Offline persistent capture queue di device storage/IndexedDB | No persistent queue V1; memory-only retry + explicit missing evidence. Persistent queue needs encryption/privacy delta spec | Yes only for mobile offline requirement |
| ATT-G11 | Historical WhatsApp evidence import/migration | No import/backfill V1; treat as external historical evidence unless separate owner-approved migration | No for V1 |
| ATT-G12 | Duplicate evidence policy: warn-only vs block cross-target reuse | Warn/report V1; do not auto-block because legitimate batch documents may exist. Revisit after reconciliation workflow | No, but must be visible |

## 18. Documentation tensions carried forward

1. Payment spec menunda attachment agar payment correctness tidak berisiko; spec ini adalah slice berikutnya, bukan retroactive expansion of implemented payment scope.
2. Threat model D18 merekomendasikan attachment prioritas tepat setelah payment dan mungkin wajib di atas threshold, tetapi threshold/enforcement exact belum owner-approved. Spec ini memisahkan capability dari business enforcement.
3. Backup readiness menyatakan external attachment masa depan wajib masuk backup dengan manifest/hash, tetapi final G13 artifact scope belum approved. Karena itu backup inclusion adalah hard gate, bukan fakta implemented.
4. Backup operator surface current-main sudah memiliki inventory/copy/verification/drill, tetapi artifact yang di-backup tetap SQLite-only via `VACUUM INTO` dan manifest v1 tidak punya external artifact index; external CAS design tidak otomatis terbackup. Implementasi attachment tanpa ATT-G8 akan menciptakan evidence gap restore.
5. Router saat ini JSON-only dengan 1 MiB body cap. Upload foto memerlukan route-specific cap lebih besar, tetapi memperkenalkan multipart akan melemahkan/komplekskan CSRF posture; karena itu V1 tetap JSON base64.
6. Exact-money migration akan rebuild immutable `payment_allocations`; attachment links memakai allocation id. Lane integration harus memastikan id preserved atau migration rehearsal gagal.
7. Client-side re-encode meningkatkan privacy/ukuran tetapi berarti stored image adalah normalized derivative, bukan original camera bytes. Copy/evidence language tidak boleh mengklaim untouched original.
8. Owner remote visibility adalah pain utama, tetapi byte evidence dapat memuat PII/payment data. Membuka read remote terlalu luas mengulangi risiko WhatsApp di dalam aplikasi; karena itu remote read byte conservative.
9. Anti-fraud AF-05 saat ini sengaja melabeli semua non-tunai `unverified_external_claim` dan tidak punya missing attachment status. Attachment activation memerlukan update reporting lane, bukan reinterpretasi otomatis.
10. WhatsApp saat ini sekaligus monitoring remote owner. Menggantinya dengan local-only read akan menghilangkan benefit remote; spec menjawab lewat permissioned remote visibility, tetapi exact matrix tetap gate.

## 19. Acceptance criteria untuk implementation slice masa depan

Implementation slice hanya boleh dianggap selesai bila:

1. Semua V1 scope di section 5 terimplementasi tanpa memasukkan deferred scope.
2. Owner gates minimal ATT-G1, G2, G3, G4, G7, dan G8 memiliki keputusan tertulis; sisanya terdokumentasi deferred/open tanpa blocking palsu.
3. `npm run verify` hijau dengan test minimum section 16.
4. Evidence screenshot desktop kasir upload + owner/admin review tersedia.
5. Diff security review membuktikan tidak ada static file route, tidak ada delete/unlink endpoint, tidak ada auto-verify settlement, dan tidak ada bytes dalam audit/log.
6. Backup/restore dokumen runbook diperbarui hanya setelah ATT-G8; sebelum itu UI/dokumen tidak mengklaim attachment covered by backup.
7. Parity/status docs menyatakan attachment sebagai evidence-of-claim, bukan settlement verification.
