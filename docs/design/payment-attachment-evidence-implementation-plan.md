# `payment-attachment-evidence` Implementation Plan

> **For agentic workers:** dokumen ini adalah executable implementation plan, bukan izin implementasi. Gunakan `executing-plans` hanya setelah Patrick/owner eksplisit memberi izin execution dan owner gates yang ditandai blocking memiliki keputusan tertulis. Seluruh nomor migration di dokumen ini adalah **lane-local/provisional** dan wajib di-renumber serta di-lock oleh orchestrator saat integrasi.

**Goal:** membangun sistem attachment/evidence generik local-first yang immutable-link, content-addressed, auditable, permissioned, dan backup-aware untuk bukti klaim pembayaran non-tunai, tanpa pernah mengubah evidence foto menjadi bukti settlement bank/e-money.

**Architecture:** schema additive di atas schema v13, external local content-addressed blob store dengan SHA-256 server-side dan atomic write, domain service create+link atomically, authenticated JSON API dengan route-specific body cap, cashier/owner UI vertical slices, lalu integrasi reporting/backup/refund/receivables sebagai activation lanes terpisah. Attachment adalah evidence-of-claim; settlement/reconciliation tetap milik accounting lane.

**Tech stack:** Node.js TypeScript, SQLite `node:sqlite`, local filesystem object store, React/Vite client, `node:test`, Playwright-based browser QA harness existing.

**Source spec:** `docs/design/payment-attachment-evidence-spec.md`

## 1. Sumber otoritas, precedence, dan baseline

### 1.1 Sumber yang dipakai

| Dokumen/kode | Peran dalam plan ini |
|---|---|
| `docs/design/payment-attachment-evidence-spec.md` | Spec utama domain model, storage, API, privacy, UX, security, owner gates ATT-G1..G12, dan acceptance criteria. |
| `docs/design/backup-restore-operational-readiness.md` | Backup/restore threat model, artifact scope matrix, restore drill, continuity, G12/G13/G18, dan fakta bahwa external attachment bytes wajib manifest/hash bila diaktifkan. |
| `docs/design/backup-restore-v1-implementation-plan.md` | Current backup slice boundary: inventory/copy/verification/non-production drill SQLite-only; final G8/G13/G16/G18 tetap open. |
| `docs/design/backup-restore-v1-owner-blockers.md` | Owner blockers current backup operator surface, khususnya final G13 artifact scope dan G18 authenticity/provenance. |
| `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` | Sequencing/serialisasi, lane-local migration numbering, control floor refund/receivables, dan daftar hal yang tidak otomatis approved. |
| `docs/design/refund-return-implementation-spec.md` | Overlap refund external verification, damaged evidence, reserved attachment ids, RR-G7/G8/G13. |
| `docs/design/refund-opname-implementation-sequencing-plan.md` | Sequencing refund/opname terhadap shared schema dan implementation lanes. |
| `docs/design/receivables-core-implementation-spec.md` | Boundary `receivable_payment` future reserved dan settlement metadata `unverified`. |
| `docs/design/receivables-core-implementation-plan.md` | Current schema baseline v13, lane-local v14 collision risk, backoffice non-cash gate, serial/parallel constraints. |
| `src/db/schema.ts` + migration files v1-v13 | Current schema authority. Current `SCHEMA_VERSION` adalah **13**. |
| `src/identity/permission-registry.ts` | Permission registry, route coverage, PIN allowlist, location-required list, internal surfaces. |
| `src/identity/authorization.ts` | Role seed behavior, owner template top-up, PIN/location/remote enforcement. |
| `src/identity/audit.ts` | Append-only audit writer, redaction, payload bounds, action validation. |
| `src/server/router.ts` + `src/server/http.ts` | Default-deny route registry, CSRF, JSON-only mutation posture, current global 1 MiB JSON body cap. |
| `src/payments.ts` | Immutable `sale_documents`/`payment_allocations`; `POST /api/sales` returns `paymentAllocationIds` aligned with request payment order. |
| `src/backup/service.ts` | Current SQLite `VACUUM INTO`, manifest v1, local path containment, verification/copy/drill primitives. |
| `tests/browser-qa/run.ts` | Browser evidence convention and artifact location. |

### 1.2 Resolusi tension baseline

1. Spec attachment ditulis saat current schema disebut v12, tetapi current lane baseline adalah schema **v13** karena customer-credit migration sudah masuk. Karena itu migration attachment pertama memakai label **v14 lane-local**, bukan final.
2. `docs/design/receivables-core-implementation-plan.md` juga memakai v14 lane-local. Ini adalah collision nyata. Plan ini tidak mengklaim v14; orchestrator wajib memutuskan nomor final di integration branch setelah melihat lane mana yang masuk lebih dulu.
3. ADR 0014 menerima direction/control floor lintas domain, tetapi secara eksplisit **tidak** menyetujui upload attachment production atau external-byte backup requirement. Jangan membaca ADR 0014 sebagai penutup ATT-G1..G12, backup G13, atau G18.
4. Spec refund mengizinkan `attachmentId` pada verification hanya setelah registry attachment mengakui object type itu. Spec attachment V1 hanya mengaktifkan `payment_allocation` dan `sale_document`; tipe refund/retur tidak tercantum bahkan sebagai reserved object type. Ini conflict dokumentasi yang harus diselesaikan lewat delta registry/owner decision sebelum refund upload diaktifkan.
5. Receivables spec mencadangkan `receivable_payment` sebagai object type future. Receivables-core hanya menyimpan settlement reference/status; attachment lane tidak membangun attachment khusus piutang dan tidak mengaktifkan type itu dalam V1.
6. Backup operator current-main nyata, tetapi artifact scope masih SQLite-only. Attachment external bytes tidak otomatis tercakup oleh `VACUUM INTO` atau manifest v1. Sebelum ATT-G8/final G13 diputuskan dan diimplementasikan, attachment tidak boleh diklaim production-backed-up.

## 2. Global constraints

Setiap task mengikat constraints berikut walau tidak diulang verbatim:

- Tidak ada implementasi runtime/schema sebelum owner module approval dan blocking gates minimum ATT-G1, ATT-G2, ATT-G4, serta orchestrator schema lock. ATT-G3/ATT-G7/ATT-G8 wajib sebelum production activation sesuai §10.
- Attachment tidak pernah mengubah `payment_allocations`, `sale_documents`, journal, custody, settlement status, reconciliation state, refund claim status, atau receivable tender state.
- Vocabulary UI/API tetap `unreviewed`, `accepted_as_evidence`, `needs_replacement`, `rejected`; jangan memakai `verified` untuk review attachment.
- V1 upload memakai JSON base64 satu file per request. Tidak ada multipart parser baru, chunked upload, resumable upload, public/static file endpoint, delete endpoint, unlink endpoint, atau PATCH metadata.
- SHA-256 dan byte size dihitung server-side dari final received bytes. Client hash/MIME/filename hanya hint/metadata, bukan authority.
- Image-only V1: JPEG/PNG/WebP dengan magic-byte validation. SVG, PDF, executable/script/archive/container, HTML, dan polyglot/mismatch ditolak.
- Permission enforcement server-side. Hidden/disabled UI hanyalah affordance, bukan kontrol keamanan.
- Audit setiap create/dedupe/read metadata/read bytes/review/tombstone/quarantine/integrity exception. Bytes/base64/raw filename tidak boleh masuk audit, logs, audit export, atau error response.
- Link immutable; removal operasional hanya tombstone; blob/attachment/link/event tidak di-hard-delete pada V1.
- Migration additive kosong/no-backfill; tidak ada WhatsApp import dan tidak ada evidence historis yang dikarang.
- Implementation runtime/schema serial. Docs-only review/research boleh paralel. Bila owner nanti mengizinkan implementation subagents, hanya satu writing implementation subagent per task pada satu waktu.
- Verifikasi default `npm run verify`; UI/browser acceptance juga memakai `npm run test:browser` atau harness turunannya yang dicatat sebagai evidence.

## 3. Dependency graph dan vertical implementation slices

```text
Owner gate packet + orchestrator schema/storage lock
  │
  ▼
T1 schema foundation lane-local v14+
  │  creates: attachment_blobs, attachments, attachment_links,
  │  attachment_events, indexes, immutable triggers
  ▼
T2 local CAS blob storage/security boundary
  │  root containment, generated paths, atomic write, quota,
  │  orphan/quarantine primitives, integrity verification
  ▼
T3 upload/create+link/dedupe domain service
  │  object registry, target/location validation, idempotency,
  │  audit/events, exact duplicate semantics
  ├──────────────────────────────┐
  ▼                              ▼
T4 HTTP/API transport security   T9 backup/restore external artifact engineering
  │  route-specific cap, CSRF,   │  manifest v2 design/implementation behind ATT-G8/G13,
  │  error contract, routes      │  copy/verification/drill integration, activation blocked
  ▼                              │
T5 read bytes/review/tombstone/  │
  quarantine hardening           │
  │                              │
  ├──────────────┐               │
  ▼              ▼               ▼
T6 cashier     T7 owner/admin   T10/T11 conditional integration activation lanes
 upload UX     review/report UX   refund + receivables object registry adapters
  │              │               (post-V1, owner/delta-spec gated)
  └──────┬───────┘
         ▼
T8 accounting/AF-05 boundary regression
         │
         ▼
T12 final acceptance matrix, browser evidence, security diff review, verify hardening
```

Vertical slices yang harus tetap dapat diverifikasi independen:

1. **Schema slice:** migration additive, triggers, no-backfill, upgrade/failure atomicity.
2. **Storage slice:** hash/size/magic validation, path containment, atomic CAS write, dedupe byte storage, orphan/missing/corrupt/quarantine behavior.
3. **Domain write slice:** create+link atomically, target registry/location scope, idempotency, immutable events/audit.
4. **Read/verification slice:** metadata/bytes read permissioned, byte response hardening, integrity mismatch/missing fail-closed, review/tombstone state transitions.
5. **Cashier UX slice:** payment completion prompt, normalization, preview, retry/discard, success/failure copy.
6. **Owner review/reporting slice:** review queue, missing evidence, duplicate usage, duplicateAcrossTargets visibility, mobile/desktop evidence.
7. **Backup/restore slice:** artifact manifest/index/copy/verification/drill untuk blob store setelah owner gate; tidak production-active sebelum ATT-G8/final G13.
8. **Refund/receivables integration slice:** object registry activation adapters setelah V1 dan delta spec/owner decision; tidak bagian dari aktivasi V1.

Catatan dependency penting:

- T1 harus selesai sebelum domain/API apa pun karena service bergantung tables/triggers.
- T2 dapat direkayasa setelah T1 tetapi final create flow tidak dapat lulus acceptance sebelum T3.
- T4/T5 adalah trust boundary publik dan harus serial terhadap T3; jangan mengekspos route dari service yang belum finalize invariant.
- T6/T7 menunggu API nyata. Jangan membangun UI dari fixture khayalan yang tidak memakai backend.
- T9 boleh disiapkan read-only/design/prototype paralel, tetapi runtime integration yang mengubah backup surface tetap serial dan production activation blocked.
- T10/T11 bukan scope V1; mereka ada agar implementasi V1 tidak menutup integrasi refund/receivables dan agar overlap eksplisit terdokumentasi.
- T12 bukan feature baru; ia membuktikan acceptance criteria lintas slice.

## 4. Provisional migration numbering

> **WARNING — lane-local/non-final:** current schema adalah v13. Label `v14` di dokumen ini hanya berarti “migration pertama setelah v13 bila orchestrator memberi nomor itu ke lane attachment”. `receivables-core` plan juga memakai v14 lane-local, sehingga nomor ini **pasti berpotensi collision**. Orchestrator wajib renumber/lock centrally terhadap `main` saat implementation dimulai dan saat integration. Lane tidak boleh merge/push/deploy dengan asumsi v14 final.

| Lane-local label | Owner lane | Isi | Status |
|---|---|---|---|
| `v14-attachment-local` / numeric final dialokasikan orchestrator | payment-attachment-evidence | `MIGRATION_0014` atau nomor final hasil orchestrator lock: attachment tables/indexes/triggers additive, no backfill | Planned, non-final |
| `v15+-attachment-local` / numeric final dialokasikan orchestrator | orchestrator/integration-only | Hanya untuk fixup compatibility atau artifact-backup schema bila orchestrator memutuskan split. Tidak boleh diasumsikan task implementation. | Reserved, non-final |

### 4.1 Isi exact migration foundation yang direncanakan

`src/db/attachment-migration.ts` harus memuat satu migration atomic additive yang mengikuti spec §7.4 persis kecuali koreksi mechanical yang terdokumentasi:

1. `attachment_blobs` dengan `sha256` primary key 64 hex, `byte_size`, detected `mime_type`, generated unique `storage_key`, state `active|quarantined`, first-upload actor/session/device/location, quarantine metadata.
2. `attachments` dengan immutable upload facts: id, blob hash, original filename metadata, detected MIME/byte size, capture source, normalization JSON, status, review state, upload actor/session/device/location, upload idempotency key unique, review/tombstone metadata.
3. `attachment_links` immutable dengan unique `(attachment_id, object_type, object_id, purpose)`, link actor/session/device, link idempotency key unique.
4. `attachment_events` append-only dengan event types dari spec, actor/session/device/location, reason, bounded `payload_json`, optional event idempotency key.
5. Indexes minimum: blob lookup, status/review, object lookup, attachment event timeline.
6. Immutable triggers: no delete/update pada links/events; no delete blob/attachment; immutable upload/first-seen fields tidak dapat diubah. Review/tombstone/quarantine current-state fields boleh berubah hanya lewat service yang menulis event+audit dalam transaction sama.
7. Tidak ada object registry table baru kecuali implementasi menemukan kebutuhan invariant database-level; registry V1 adalah server-side typed module dengan allowlist `payment_allocation` dan `sale_document`. Future reserved values tidak aktif.
8. Tidak ada foreign key generik ke business object. Existence/location validation terjadi di service transaction berdasarkan object type.
9. Tidak ada backfill. Existing sale/payment allocation tetap tanpa attachment.
10. Migration berjalan dalam transaction runner existing, `PRAGMA foreign_key_check` bersih, dan failure tidak menaikkan `PRAGMA user_version`.

## 5. File structure dan tanggung jawab

| Path | Responsibility |
|---|---|
| `src/db/attachment-migration.ts` | Migration additive tables/index/triggers. |
| `src/db/schema.ts` | Import/apply migration pada nomor final hasil orchestrator lock; bump `SCHEMA_VERSION` hanya di implementation/integration lane. |
| `src/lib/local-paths.ts` | Shared local path containment/canonicalization/no-remote helpers diekstrak dari backup service tanpa mengubah backup semantics. |
| `src/attachments/types.ts` | Canonical types, constants, safe error taxonomy, type guards, request/response shapes. |
| `src/attachments/file-type.ts` | Base64 canonical validation, byte cap enforcement helper, JPEG/PNG/WebP magic detection, forbidden signature/extension-warning logic. |
| `src/attachments/object-registry.ts` | Server-side object type/purpose registry, canonical object id validation, target existence/location resolvers. |
| `src/attachments/storage.ts` | Attachment root resolution, generated storage keys, atomic write/rename/no-overwrite, read/verify bytes, quarantine/orphan placement, quota accounting. |
| `src/attachments/service.ts` | Domain create+link, dedupe/idempotency, metadata/detail, review/tombstone/quarantine, integrity exception writes. |
| `src/attachments/reporting.ts` | Missing payment evidence, duplicate blob usage, unreviewed evidence, integrity exceptions read models. |
| `src/attachments/backup-artifacts.ts` | Post-ATT-G8 blob inventory/index/copy/restore verification adapter; activation fail-closed before owner approval. |
| `src/server/attachment-routes.ts` | Route definitions for attachment API using router primitives. |
| `src/server/router.ts` | Route-specific body-limit extension and pre-allocation content-length/stream guard. |
| `src/server/http.ts` | Register attachment routes; no static file route. |
| `src/identity/permission-registry.ts` | Permission definitions, route permissions, PIN/location lists, internal surfaces. |
| `src/identity/authorization.ts` | Fresh-install role seed templates only after ATT-G4 exact decision; no silent clobbering. |
| `src/client/api.ts` / `src/client/types.ts` | Typed client API and attachment DTOs. |
| `src/client/screens/attachment-model.ts` | Pure client model for validation state, normalization decisions, retry/discard state, reviewer filtering. |
| `src/client/screens/AttachmentEvidencePanel.tsx` | Reusable upload/preview/review panel. |
| `src/client/screens/KasirScreen.tsx` | Payment completion evidence prompt integration. |
| `src/client/screens/admin/AttachmentsScreen.tsx` | Owner/admin review/reporting screen. |
| `src/client/App.tsx` / `src/client/auth.ts` | Route/nav visibility affordance only. |
| `tests/attachment-*.test.ts` | Focused node:test coverage per slice. |
| `tests/browser-qa/run.ts` | Browser scenario evidence desktop/mobile. |

## 6. Exact file/storage security boundary

### 6.1 Path containment and filesystem authority

1. User-controlled `fileName` never becomes a path. Active object path is generated as `<root>/objects/<sha256[0:2]>/<sha256[2:4]>/<sha256>` without extension.
2. Temporary upload path is `<root>/incoming/<uuid>.part`, opened with `wx` and mode `0600` where supported; final rename never overwrites an existing object.
3. Quarantine and orphan paths are generated under `<root>/quarantine/<yyyy>/<mm>/<uuid>` and `<root>/orphans/<yyyy>/<mm>/<uuid>`.
4. Root resolution uses canonical realpath plus containment checks. Symlink/junction/reparse escape attempts are fail-closed. Network URI/UNC syntax (`//`, `\\`, non-drive URL schemes) is refused. Existing backup helpers in `src/backup/service.ts` provide the local containment pattern; implementation should extract shared helpers into `src/lib/local-paths.ts` and regression-test both backup and attachment callers.
5. Windows mapped-network-drive detection is not reliable from path syntax alone. Implementation must not claim it can detect every mapped drive; ATT-G1 must record the exact production root/ACL decision and installer verification must prove the configured root is the approved local data root.
6. Storage directory mode target is `0700` and object mode `0600` where platform supports POSIX modes. Windows ACL exact behavior is installer/packaging verification, not a portable Node claim.
7. `storage_key` is a relative generated key inside root. Database never stores user path input; restore/copy code must re-resolve through canonical root containment.

### 6.2 Upload body, MIME/sniffing, size, filename, and malware boundary

1. HTTP mutation remains `application/json`; multipart/form-data is not introduced.
2. Default router JSON body cap remains 1 MiB. `POST /api/attachments` gets route-specific maximum 4 MiB only.
3. Router rejects over-cap `Content-Length` before reading the body. For chunked/unknown length, stream counting aborts as soon as cap is exceeded without allocating the full payload.
4. Base64 is canonical: length mod 4 = 0, alphabet `A-Z a-z 0-9 + /`, maximum two terminal `=`, no whitespace, no URL-safe variant. Decoded bytes hard cap 2 MiB.
5. Magic whitelist exact:
   - JPEG: `FF D8 FF`
   - PNG: `89 50 4E 47 0D 0A 1A 0A`
   - WebP: `RIFF` at bytes 0-3 and `WEBP` at bytes 8-11
6. Declared MIME, when present, must match detected MIME. Extension is not authority. SVG is rejected despite being an image type; PDF/HEIC/video/audio/office/archive/executable/script/HTML are deferred or forbidden for V1.
7. Filename is display metadata only: trim, max 180 chars, and reject NUL/control characters. Implementation does not transform Unicode beyond trimming and does not use filename for filesystem paths, dedupe, authorization, or audit raw form. Double extensions may produce a UX warning but do not replace magic validation.
8. Server does not decode pixels in V1 and therefore does not claim decompression-bomb protection beyond byte/body caps and browser/client normalization. This limitation must be explicit in security review.
9. Byte response hardening: exact detected `Content-Type`, `X-Content-Type-Options: nosniff`, generated `Content-Disposition: inline; filename="attachment-<id>.<safe-ext>"`, `Cache-Control: private, no-store`, restrictive `Content-Security-Policy: sandbox` where compatible, full 200 response only.
10. No malware-safe claim. ATT-G9 decides whether Defender/ClamAV integration is required. V1 control floor is raster whitelist + no-execute/no-static-route + nosniff/sandbox + quarantine/integrity state.

### 6.3 Hashing, dedupe, immutable metadata, quota

1. SHA-256 is computed server-side after decode and before activation.
2. `byte_size` must equal decoded byte length. Mismatch is impossible in correct implementation because both derive from the same buffer; any persisted mismatch found later is integrity exception.
3. Same blob bytes are stored once. If object exists, verify size/hash; never overwrite.
4. Same `uploadIdempotencyKey` returns original attachment. Same bytes + same target + same purpose + existing active attachment returns existing attachment with `deduplicated: true`. Same bytes across targets creates valid logical attachment only when otherwise authorized, but response/report marks `duplicateAcrossTargets: true`.
5. Attachment active lifecycle requires exactly one initial link in create+link transaction. Multi-link batch semantics are deferred.
6. Quota accounting distinguishes `physicalStoreBytes` actual/allocated bytes across `objects/ + quarantine/ + orphans/` from `evidenceBytes` sum of distinct referenced blob bytes including tombstoned evidence. Conservative default proposal is 5 GiB total, warning at 80%, fail-closed at 100%; exact numbers remain ATT-G7.
7. Hard safety cap independent of owner business cap: maximum 20 active attachments per target/purpose. Owner-approved ATT-G7 default proposal is 5 active/target. Server enforces both.
8. Orphan/quarantine files are never auto-evicted in V1. Operator resolves exceptions manually under owner runbook.

## 7. Permission/audit matrix exact per action

### 7.1 Permission keys and registry placement

| Key | Status | remoteRestricted | PIN session | Location-required | Purpose |
|---|---|---:|---:|---:|---|
| `attachment.create` | active | false | yes | yes | Create+link evidence in authoritative target location. |
| `attachment.read_own` | active | false | yes | yes | Read metadata/bytes for attachment uploaded by actor or linked to sale actor. |
| `attachment.read` | active | true | no | yes | Read all visible attachment metadata/bytes in location/company scope; remote requires effective `remote.admin`. |
| `attachment.review` | active | true | no | yes | Set review state accepted/needs replacement/rejected. |
| `attachment.tombstone` | active | true | no | yes | Tombstone attachment with reason. |
| `attachment.quarantine` | active | true | no | yes | Quarantine suspect/corrupt evidence. |
| `attachment.purge` | reserved-future | true | no | yes | Future retention purge only; never used V1. |

Registry implementation must add:

- all keys to `PERMISSION_DEFINITIONS` with exact descriptions and remote flags;
- `attachment.create` and `attachment.read_own` to `PIN_SESSION_ALLOWED_KEYS` because capture is counter throughput work; these entries only permit the capability class in PIN sessions and never substitute for role/user grants;
- all operational keys except reserved-future purge behavior to `LOCATION_REQUIRED_PERMISSION_KEYS` because target location is authoritative;
- every route to `ROUTE_PERMISSIONS` or the route registry actually consumed by `tests/permission-coverage.test.ts`;
- internal domain/read-model surfaces to `INTERNAL_SURFACE_PERMISSIONS` so service-level conditional capabilities cannot become orphan trust boundaries.

### 7.2 Role seed baseline — recommendation only until ATT-G4

| Role | create | read_own | read | review | tombstone | quarantine |
|---|---:|---:|---:|---:|---:|---:|
| cashier | yes | yes | no | no | no | no |
| admin | yes | yes | yes, local scope | yes, local scope | no default | no default |
| owner | yes | yes | yes, including remote only with effective `remote.admin` | yes | yes | yes |

This matrix is not final merely because it is conservative. ATT-G4 must decide exact role/user grants, whether admin may review/tombstone, whether owner remote byte visibility is allowed, and whether self-review is permitted. Owner role template receives registry keys through existing additive top-up behavior; admin/cashier fresh seeds change only after ATT-G4. Existing installations must not have user-specific overrides silently rewritten.

### 7.3 Action matrix

| Action | Route/service | Route permission | Additional server-side enforcement | CSRF | Audit action(s) |
|---|---|---|---|---:|---|
| Create+link upload | `POST /api/attachments` → `createAttachment` | `attachment.create` | Actor without `attachment.read` may attach only to sale where `sale_documents.actor_id = actor.userId`; target existence/location resolved server-side; object type/purpose allowlist; caps/rate/quota/file validation. | yes | `attachment.create`; `attachment.deduplicated` when applicable; denial audit bounded |
| List metadata | `GET /api/attachments` | `attachment.read` or `attachment.read_own` as alternative | `read_own` filters uploaded-by/actor-own sales only; object target/location scope authoritative; no bytes. | no | `attachment.read_metadata` with count/filter hash, never filename/bytes |
| Read metadata detail | `GET /api/attachments/:id` | `attachment.read` or `attachment.read_own` | Same own-vs-all rule; tombstoned metadata visible only per ATT-G4 owner/admin posture; quarantined metadata limited to exception-capable roles. | no | `attachment.read_metadata` |
| Read bytes | `GET /api/attachments/:id/bytes` | `attachment.read` or `attachment.read_own` | Verify status, blob state, hash/size before serve; tombstoned bytes owner-only if ATT-G4 allows; quarantined bytes never served; missing/corrupt fail closed and record integrity. | no | `attachment.bytes_read`; `attachment.integrity_missing` or `attachment.integrity_mismatch` on exception |
| Review | `POST /api/attachments/:id/review` | `attachment.review` | No PIN; target/location scope; cannot review quarantined; reason required for needs replacement/rejected; self-review rule exact per ATT-G4; every change appends event+audit. | yes | `attachment.review` |
| Tombstone | `POST /api/attachments/:id/tombstone` | `attachment.tombstone` | No PIN; cannot tombstone quarantined; repeat same idempotency key is replay; different reason after tombstoned is conflict, not silent edit. | yes | `attachment.tombstone` |
| Quarantine | `POST /api/attachments/:id/quarantine` | `attachment.quarantine` | Owner/default exact matrix per ATT-G4; no unquarantine in V1; bytes unserved after quarantine. | yes | `attachment.quarantine` |
| Missing/duplicate/unreviewed report | `GET /api/attachment-reports/payment-evidence` → reporting read model | `attachment.read` | Owner/admin scoped; cashier never sees global exception report merely because UI hides it. | no | `attachment.read_metadata` summary count/filter hash |
| Backup artifact inventory/copy/verify/drill | existing backup service extension | existing `backup.create/read/verify/copy/drill` | Existing backup permission matrix remains authority; attachment keys do not weaken backup gates. Artifact operations never serve bytes to operator UI. | yes for mutations | existing backup actions plus attachment integrity exception summaries; no bytes |

Hidden UI is never enforcement. Every negative test must call HTTP/service directly with actor fixtures lacking permission and prove denial is server-side plus audited where current denial-audit posture requires it.

### 7.4 Audit payload rules

1. `objectType='transaction_attachment'`, `objectId=attachmentId` for attachment-oriented actions. Blob-oriented integrity actions may include `blobSha256` in bounded `after` payload.
2. Never store bytes, base64, full raw filename, image content, or sensitive-looking filename text in audit/error/logs.
3. Audit payload may include `sha256`, `byteSize`, detected `mimeType`, target type/id, purpose, outcome, duplicate flags, safe reason enums/text within existing payload bounds.
4. Review/tombstone/quarantine reasons are evidence and auditable, subject to existing audit permission and redaction limits.
5. Metadata list/read audit stores count/filter hash rather than full list contents.

## 8. Backup/restore/retention implications dan evidence drill acceptance

### 8.1 Current-state truth

1. Current backup implementation creates SQLite snapshots using `VACUUM INTO` plus manifest v1 containing database snapshot hash/bytes and metadata.
2. Attachment external blob bytes are not inside that SQLite snapshot and are not represented in manifest v1.
3. Backup readiness says future external attachment files wajib masuk scope backup terpisah dengan manifest/hash dan diverifikasi setelah database restore, tetapi final G13 artifact scope and G18 authenticity/provenance remain open.
4. Therefore implementation must not state or imply “attachments are backed up” until ATT-G8/final G13 decision and the Task 9 implementation evidence exists.

### 8.2 Required post-ATT-G8 artifact design

Attachment backup manifest section must be an explicit extension/version bump from manifest v1 and must not be mixed into the existing SQLite snapshot compatibility fields. Minimum content:

- installation id;
- attachment store format version;
- non-secret root fingerprint or store identity sufficient to detect wrong-store restore;
- blob count and total bytes;
- per-blob entries `{ sha256, byteSize, state }` or a hash-of-index plus separately verifiable index when size makes full embedding impractical;
- manifest created-at and copy/custody metadata consistent with backup lane;
- encryption/authenticity/provenance posture according to final G13/G18.

### 8.3 Restore drill acceptance exact

A restore-file drill that claims attachment coverage passes only when it proves all of the following on scratch/non-production artifacts:

1. Database manifest/schema/app/installation compatibility passes existing backup guards before attachment checks.
2. Every active/tombstoned attachment row has exactly one blob metadata row.
3. Every active blob row has a file under the restored scratch object root.
4. Hash and byte size match for the drill policy scope. V1 implementation default is full scan unless owner approves sampled scanning with exact sample algorithm; no silent partial proof.
5. Links resolve to existing object rows for active registry types; mismatch count is reported exactly.
6. Missing files, hash mismatches, size mismatches, orphan files, and quarantine-state inconsistencies produce counts/ids in the exception report. They are not silently repaired, deleted, or reactivated.
7. Restored scratch root rejects network/untrusted paths until verification completes.
8. Tamper negative case passes: modifying one blob byte or one manifest/index entry causes drill failure.
9. No plaintext secrets or credential material appear in the attachment manifest/copy artifacts.
10. Failure result is written through backup verification/audit evidence; operator UI does not show green.

### 8.4 Retention/quota consequences

1. Tombstone does not free storage; bytes remain evidence until a future owner-approved purge lane.
2. No automatic retention purge in V1. ATT-G6 must decide duration, legal/tax stance, investigation hold, archive media, and exact purge authority before any retention claim.
3. Quota warning/hard-stop does not evict orphan/quarantine bytes automatically.
4. Backup retention rotation must account for content-addressed dedupe and must not delete a blob copy while any retained backup manifest references it.
5. Restore continuity must preserve audit/event chain references. Missing attachment bytes after restore are integrity exceptions, not license to fabricate replacement evidence.

## 9. Overlap/conflict analysis

### 9.1 Refund/return external verification

| Overlap/conflict | Required boundary in this plan |
|---|---|
| Refund manual verification methods are `owner_attestation`, `bank_mutation_reference`, `provider_export_reference`; photo/attachment alone is insufficient. | Attachment never auto-verifies refund claims. `attachmentId` is supporting reference only after registry activation. |
| Refund spec allows `attachmentId` future but payment attachment object registry does not list refund/return object types even as reserved. | Treat as documentation conflict. Do not implement refund upload in V1. Task 10 requires delta spec amending object registry and exact object types before activation. |
| Damaged return evidence may become photo-required after attachment lane and threshold owner decision. | No damaged-photo field or fake upload UI in attachment V1. RR-G8/owner threshold remains open. |
| Verified external claim blocks reversal. | Attachment review `accepted_as_evidence` must not influence claim status or reversal eligibility. |
| Backup SQLite-only does not cover external bytes. | If owner makes refund photo evidence operationally mandatory before ATT-G8, pilot continuity blocker must be explicit. |

Refund integration target after delta approval should include at minimum `sales_return_document` for damaged/return evidence and `refund_repayment_claim` for external verification support, but these names are **proposed delta-spec types**, not active V1 registry values.

### 9.2 Receivables settlement evidence

| Overlap/conflict | Required boundary in this plan |
|---|---|
| `receivable_payment` is future reserved in attachment spec but inactive in V1. | Do not activate until receivables-core exists and owner decides whether attachment evidence is optional/required for backoffice non-cash. |
| Receivables backoffice non-cash without bank evidence is still an open owner gate in its implementation plan. | Attachment presence cannot close that gate. At most it supplies supporting claim evidence while settlement status remains `unverified`. |
| Receivable tender rows immutable; settlement reconciliation uses separate evidence linkage. | Attachment service must not mutate tender rows or add columns to them. Future linkage uses attachment object registry/link or separate reconciliation lane table. |
| Settlement evidence/clearing in accounting is semantically different from transaction photo evidence. | Do not reuse `accounting.settlement.import` or `accounting_settlement_evidence` for attachment bytes. |

### 9.3 Backup operator surface

| Overlap/conflict | Required boundary in this plan |
|---|---|
| Current operator surface supports create/list/verify/copy/non-production drill for SQLite snapshot. | Attachment artifact integration extends inventory/verification semantics; it must not weaken `fail_closed_local_only` or add export/network/cloud behavior. |
| Manifest v1 compatibility is strict. | Attachment section requires explicit format version bump/compatibility handling. Do not silently repurpose existing fields. |
| Local path helpers already exist in backup service. | Extract shared helper carefully with regression tests; do not fork divergent containment logic. |
| Operator UI may expose exception counts/status. | Never expose/serve raw attachment bytes through backup surface. Evidence viewing remains attachment permissioned surface. |

### 9.4 Exact-money/payment identity stability

1. Attachment links use `payment_allocations.id` numeric decimal string and `sale_documents.ref_id` exact string.
2. Exact-money rebuild must preserve those identifiers or attachment migration/integration rehearsal fails.
3. Implementation lane must add a rehearsal assertion or cross-lane checklist item proving no planned exact-money migration rewrites ids without mapping.
4. Attachment create uses authoritative current sale/payment rows, not client snapshots, preventing stale object links.

## 10. Owner gates yang benar-benar masih open

ADR 0014 does not close these gates. “Conservative recommendation” below is only a proposed default for owner decision, not approval.

| Gate | Status | Exact decision required | Blocking effect |
|---|---|---|---|
| ATT-G1 storage backend/root | **Open** | SQLite inline vs external local CAS filesystem; exact production root and ACL; network/mapped-drive posture. Conservative recommendation: external local `<data-root>/attachments`, generated paths only, no network primary store. | Blocks implementation activation and production root config. |
| ATT-G2 file classes/size | **Open** | JPEG/PNG/WebP only and max 2 MiB normalized? PDF/HEIC/video deferred? | Blocks API implementation. |
| ATT-G3 enforcement policy | **Open** | Optional vs required for all/threshold non-tunai; block sale vs exception-only. | Blocks production activation/copy; V1 implementation may build optional prompt only if owner accepts that interim posture. |
| ATT-G4 permission matrix | **Open** | Exact cashier/admin/owner matrix, remote byte visibility, self-review rule, tombstoned byte readability. | Blocks role seeding and authorization finalization. |
| ATT-G5 redaction/privacy | **Open for broader rollout/non-payment docs** | Whether redacted derivatives are required before customer/supplier docs; whether EXIF stripping + replacement/tombstone is sufficient for payment evidence. | Not necessarily blocking payment-only V1, but blocks object types beyond payment/sale. |
| ATT-G6 retention | **Open** | Retention duration, legal/tax stance, investigation hold, purge timing/authority. | Blocks production retention/purge claims. |
| ATT-G7 quota/count | **Open** | Per-file, per-target count, installation quota, warning/hard-stop exact numbers. Conservative proposal: 2 MiB/file, 5 active/target, 5 GiB total warning 80%, fail closed at cap. | Blocks production activation; hard safety cap 20 remains regardless. |
| ATT-G8 backup artifact scope | **Open hard blocker** | Whether blob bytes+manifest enter backup, copy media/custody, drill cadence. Align final backup G13/G18. | Hard blocker for production evidence system. |
| ATT-G9 malware scanning | **Open assurance decision** | Whitelist-only vs OS scanner integration. | Does not block implementation if owner accepts whitelist-only V1; blocks any malware-safe claim. |
| ATT-G10 offline persistent queue | **Open** | Whether IndexedDB/device persistent encrypted queue is required. Conservative V1: memory-only retry, no persistent queue. | Blocks mobile offline requirement only. |
| ATT-G11 historical WhatsApp import | **Open but non-blocking** | Import historical evidence or leave external. Conservative V1: no import/backfill. | Not required for V1. |
| ATT-G12 duplicate policy | **Open but reportable** | Warn-only vs block cross-target reuse. Conservative V1: warn/report. | Not blocking if owner accepts visible duplicate reporting. |
| Backup final G13/G18 | **Open** | Artifact scope/first trusted device and authenticity/provenance/chain-of-custody. | Blocks production restore/attachment backup claims. |
| Refund RR-G7 verification matrix | **Partially constrained, not fully closed for attachment** | ADR approves high-permission/approval-backed verification floor, but exact who may verify and how attachment references fit still needs implementation-time owner/spec alignment. Photo alone never sufficient. | Blocks refund attachment activation, not core attachment V1. |
| Refund RR-G8 damaged evidence threshold | **Open** | Whether/when photo is required for damaged lines. | Blocks damaged-photo integration requirement only. |
| Refund RR-G13 object types/retention/backup bytes | **Open** | Which refund object types enter registry and whether external byte backup is pilot blocker. | Blocks refund object activation. |
| Receivables backoffice non-cash evidence gate | **Open** | Whether backoffice non-cash may post as `unverified` or must block absent external settlement evidence. Attachment does not answer this. | Blocks receivables integration policy, not core attachment V1. |

Minimum written owner decisions before implementation starts: ATT-G1, ATT-G2, ATT-G4 plus explicit approval to implement the module. Minimum additional decisions before production activation: ATT-G3, ATT-G7, ATT-G8, and a documented position on ATT-G6/ATT-G9/ATT-G10/ATT-G12.

## 11. Serial versus parallel implementation constraints

### Wajib serial

1. Schema migration numbering, `src/db/schema.ts`, migration files, and permission registry growth.
2. Storage/path containment implementation and its regression tests.
3. Domain create/link/review/tombstone state machine and audit semantics.
4. HTTP route/body-cap/CSRF changes that alter transport trust boundary.
5. UI implementation that consumes the real API after backend contract stabilizes.
6. Backup/restore runtime integration once it touches backup service/schema/operator surface.
7. Final verification, browser evidence, security diff review, and acceptance mapping.
8. Any refund/receivables activation migration after core V1; these are separate integration slices.

### Boleh paralel sebagai read-only/non-runtime work

- Adversarial review of this plan, permission matrix review, file-security review, backup drill design review.
- Browser QA scenario draft and copy review that does not change production runtime/schema.
- Test-vector design for magic bytes/base64/path containment.
- Documentation alignment discussions with refund/receivables/backup lanes.
- T9 design/prototype in a throwaway branch that is not wired into production activation, provided no shared schema/runtime merge occurs.

### Tidak boleh paralel meskipun terlihat independen

- Attachment schema migration bersamaan dengan receivables/refund/stock-opname/exact-money migration tanpa orchestrator lock.
- Router body-limit changes bersamaan dengan unrelated API transport hardening lane.
- Backup artifact manifest format changes bersamaan dengan backup operator surface changes outside this lane.
- Refund attachment object activation bersamaan dengan refund implementation write-path changes tanpa integration owner.
- Receivables attachment activation bersamaan dengan receivables-core payment write implementation.
- Multiple writing implementation subagents on separate tasks. Even if tasks look independent, shared schema/router/permission files create merge and invariant risk.

## 12. Task breakdown

Setiap task menggunakan TDD red-green-refactor: tulis failing test focused dulu, implement minimal, refactor, jalankan focused test lalu `npm run verify`, commit kecil. Tidak ada task yang boleh dianggap selesai bila permission/audit/invariant acceptance dimock sedemikian rupa sehingga tidak membuktikan server-side truth.

### Task 0 — Execution precondition, owner decision packet, dan orchestrator lock

**Files:**
- No runtime files. Implementation lane records decisions in the owner-approved decision document/ADR/update designated by orchestrator.

**Dependencies:** Patrick/owner execution approval.

**Acceptance criteria:**
- [ ] Written decision exists for ATT-G1, ATT-G2, ATT-G4, and module implementation approval.
- [ ] Orchestrator states current `main` schema version and final numeric migration allocation.
- [ ] Cross-lane lock confirms no receivables/refund/stock-opname/exact-money migration is concurrently writing shared schema.
- [ ] Production activation gates ATT-G3/ATT-G7/ATT-G8 are explicitly either decided or recorded as still blocking production, with implementation limited accordingly.

**Verification:**
- [ ] Decision identifiers/links and migration lock are quoted in implementation kickoff note.
- [ ] No code is committed in this task.

**Steps:**
- [ ] Confirm owner decisions exact, not inferred from ADR 0014.
- [ ] Confirm migration number against current `main` and other lane plans.
- [ ] Confirm implementation branch/worktree isolation.
- [ ] Stop escalation if any required decision is missing.

### Task 1 — Schema foundation lane-local v14+

**Files:**
- Create: `src/db/attachment-migration.ts`
- Modify: `src/db/schema.ts`
- Test: `tests/attachment-schema.test.ts`

**Dependencies:** Task 0.

**Interfaces produced:**
- `MIGRATION_0014` or final-numbered export applying attachment schema objects from §4.1.
- Tables `attachment_blobs`, `attachments`, `attachment_links`, `attachment_events` available to domain services.

**Acceptance criteria:**
- [ ] Fresh database migrates from schema v13 to lane-local next version and `PRAGMA user_version` matches the orchestrator-allocated number.
- [ ] Existing sale/payment fixture rows remain untouched; migration performs no backfill.
- [ ] Tables/indexes/triggers match spec §7.4 and §4.1.
- [ ] Direct UPDATE/DELETE on links/events fails; direct delete and immutable-field update on blobs/attachments fails.
- [ ] Foreign key check passes after migration.
- [ ] Failure injection inside migration rolls back atomically and leaves user_version unchanged.

**Verification:**
- [ ] `node --test tests/attachment-schema.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing schema object/trigger/no-backfill tests.
- [ ] Write failing migration failure-atomicity test.
- [ ] Implement migration SQL and wire the orchestrator-allocated migration number.
- [ ] Run focused tests, fix defects, run full verify.
- [ ] Commit schema foundation only.

### Task 2 — Local content-addressed blob storage and path security

**Files:**
- Create: `src/lib/local-paths.ts`, `src/attachments/storage.ts`, `src/attachments/types.ts`
- Modify: `src/backup/service.ts` only to consume extracted shared helpers if regression-safe
- Test: `tests/attachment-storage.test.ts`, `tests/local-paths.test.ts`, `tests/backup-restore.test.ts`, `tests/backup-operator-api.test.ts`

**Dependencies:** Task 1.

**Interfaces produced:**
- `resolveAttachmentRoot(input: { configuredRoot?: string }): AttachmentStorageRoot`.
- `writeBlobAtomic(root, bytes): { storageKey, sha256, byteSize, reused }` that never overwrites.
- `readVerifiedBlob(root, metadata): Buffer` failing closed on missing/mismatch.
- `moveToOrphans(root, fileMetadata)` / quarantine placement primitives.

**Acceptance criteria:**
- [ ] Root canonicalization rejects UNC/URL/remote syntax, traversal, symlink/junction escape, NUL, and non-absolute configured production root.
- [ ] Generated paths remain below canonical root; user filename cannot influence path.
- [ ] Temp write uses exclusive create and final rename no-overwrite; existing object reuse verifies size/hash.
- [ ] Failure after temp write leaves no active evidence and janitor-visible orphan handling can move it under `orphans/`.
- [ ] Missing/corrupt object returns typed storage errors suitable for `attachment_blob_unavailable`.
- [ ] Quarantine path placement never makes bytes servable.
- [ ] Backup existing path behavior remains unchanged after helper extraction.

**Verification:**
- [ ] `node --test tests/local-paths.test.ts tests/attachment-storage.test.ts`
- [ ] `node --test tests/backup-restore.test.ts tests/backup-operator-api.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing path containment and Windows/UNC lexical tests.
- [ ] Write failing atomic write/no-overwrite/orphan/corruption tests.
- [ ] Extract shared local path helpers with backup regressions.
- [ ] Implement storage module minimally.
- [ ] Run verification and commit.

### Task 3 — File validation, object registry, create+link domain service

**Files:**
- Create: `src/attachments/file-type.ts`, `src/attachments/object-registry.ts`, `src/attachments/service.ts`
- Test: `tests/attachment-file-type.test.ts`, `tests/attachment-domain.test.ts`

**Dependencies:** Tasks 1-2.

**Interfaces produced:**
- `detectAndValidateImage(bytes, declaredMime?): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; byteSize: number }`.
- `resolveAttachmentTarget(db, target): { objectType, objectId, locationId, saleActorId }` failing uniformly for nonexistent/inaccessible target at API layer.
- `createAttachment(db, actor, input, storage): CreateAttachmentResult` implementing atomic create+link.

**Acceptance criteria:**
- [ ] JPEG/PNG/WebP magic accepted; SVG/PDF/EXE/ZIP/HTML/polyglot/mismatched MIME rejected.
- [ ] Base64 canonical validation rejects whitespace/URL-safe/padding-invalid input before unbounded allocation; decoded cap 2 MiB enforced.
- [ ] Unknown fields, control-char filename, overlong filename, invalid capture source/purpose/target rejected.
- [ ] Registry accepts only `payment_allocation` and `sale_document`; future reserved types fail closed.
- [ ] Payment allocation location/actor resolve through immutable sale; sale document location resolves directly.
- [ ] Actor with only `attachment.create` cannot attach to another cashier's sale; actor with `attachment.read` may attach within authorized scope.
- [ ] DB transaction inserts/reuses blob, attachment, exactly one link, domain events, and audit atomically.
- [ ] Idempotency replay returns original attachment; same key different payload conflicts; same bytes same target dedupes; cross-target duplicate flagged.
- [ ] No attachment active without link; storage orphan is produced on rollback-safe failure path and not served.

**Verification:**
- [ ] `node --test tests/attachment-file-type.test.ts tests/attachment-domain.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing magic/base64/request-shape tests.
- [ ] Write failing registry/location/ownership tests.
- [ ] Write failing create/idempotency/dedupe/atomicity tests.
- [ ] Implement validation, registry, and service.
- [ ] Run verification and commit.

### Task 4 — Review, tombstone, quarantine, metadata read, integrity domain behavior

**Files:**
- Modify: `src/attachments/service.ts`, `src/attachments/types.ts`
- Test: `tests/attachment-lifecycle.test.ts`, `tests/attachment-integrity.test.ts`

**Dependencies:** Task 3.

**Interfaces produced:**
- `listAttachments(db, actor, filter)`, `readAttachmentDetail(db, actor, id)`.
- `readAttachmentBytes(db, actor, id, storage)` returning bytes only after permission/state/hash checks.
- `reviewAttachment(db, actor, id, input)`, `tombstoneAttachment(db, actor, id, input)`, `quarantineAttachment(db, actor, id, input)`.

**Acceptance criteria:**
- [ ] `read_own` sees only actor-uploaded or actor-sale-linked attachments; cross-cashier bytes/metadata are not visible.
- [ ] Review state transitions append immutable events+audit and latest state is queryable; accepted evidence never mutates payment/sale/journal/custody.
- [ ] Reason required for `needs_replacement`/`rejected`; review of quarantined rejected; self-review follows exact ATT-G4 decision.
- [ ] Tombstone is idempotent by key, preserves row/link/events, hides operational bytes/list as specified, and never deletes bytes.
- [ ] Quarantined bytes never served and unquarantine route/service is absent.
- [ ] Missing file returns typed unavailable result; first missing observation for a given attachment writes `integrity_missing` domain event+audit, later reads audit the denied read without duplicate domain events unless integrity state changes. Corrupted hash/size follows the same rule with `integrity_mismatch` and fails closed.
- [ ] Tombstoned byte readability matches ATT-G4 exactly; conservative default owner-only if owner approved that recommendation.

**Verification:**
- [ ] `node --test tests/attachment-lifecycle.test.ts tests/attachment-integrity.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing own-vs-all read tests.
- [ ] Write failing review/tombstone/quarantine transition tests.
- [ ] Write failing missing/corrupt integrity tests.
- [ ] Implement lifecycle/read service paths.
- [ ] Run verification and commit.

### Task 5 — HTTP/API routes, route-specific body cap, CSRF, error contract, permission registry

**Files:**
- Create: `src/server/attachment-routes.ts`
- Modify: `src/server/router.ts`, `src/server/http.ts`, `src/identity/permission-registry.ts`, `src/identity/authorization.ts`
- Test: `tests/attachment-api.test.ts`, `tests/attachment-security.test.ts`, `tests/permission-coverage.test.ts` updates as required

**Dependencies:** Tasks 3-4.

**Interfaces produced:**
- Routes from spec §12.1 registered in canonical permission registry.
- Router `RouteDefinition` supports optional route-specific JSON body cap without changing default cap.
- API error responses map exactly to spec §12.6.

**Acceptance criteria:**
- [ ] All mutation routes require authenticated session/device, JSON content type, CSRF token, and cross-site rejection posture unchanged.
- [ ] `POST /api/attachments` accepts up to 4 MiB route cap; all other routes retain 1 MiB default. Over-cap `Content-Length` rejected before read; streaming chunked over-cap aborts without full allocation.
- [ ] No multipart/form-data acceptance, no public/static file route, no DELETE/unlink/PATCH route.
- [ ] `invalid_attachment_target` is uniform for nonexistent/inaccessible target and cannot probe cross-location object ids.
- [ ] Error codes/statuses match spec table exactly: 400/404/409/410/413/415/429/507 plus existing authz codes.
- [ ] Create rate limit hard-coded 20 create/minute/actor; tests prove 21st fails with 429.
- [ ] PIN session may create/read_own only when the actor also has the corresponding grant; review/tombstone/quarantine are denied because they are outside the PIN allowlist. Remote restricted behavior verified with loopback/non-loopback actor contexts.
- [ ] Permission coverage test proves no orphan route/internal surface.
- [ ] Audit rows contain no bytes/base64/raw filename and denial audit follows bounded existing posture.

**Verification:**
- [ ] `node --test tests/attachment-api.test.ts tests/attachment-security.test.ts tests/permission-coverage.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing route permission/CSRF/content-type/body-cap tests.
- [ ] Write failing error taxonomy/rate-limit/oracle tests.
- [ ] Extend router minimally for per-route cap and early length rejection.
- [ ] Register permission keys/routes/seeds after ATT-G4 exact matrix.
- [ ] Implement route handlers/wiring, run verification, and commit.

### Task 6 — Cashier desktop/mobile capture-upload UX vertical slice

**Files:**
- Create: `src/client/screens/attachment-model.ts`, `src/client/screens/AttachmentEvidencePanel.tsx`
- Modify: `src/client/screens/KasirScreen.tsx`, `src/client/api.ts`, `src/client/types.ts`, `src/client/styles.css`
- Test: `tests/client-attachment-model.test.ts`, `tests/client-kasir-attachment-ui.test.ts`; browser evidence final in Task 12

**Dependencies:** Task 5.

**Interfaces produced:**
- Client API `createAttachment(input)`, `listAttachments(filter)`, `readAttachmentDetail(id)`, `reviewAttachment(id,input)`, and byte display URL builder `attachmentBytesUrl(id)`.
- Pure model normalization state transitions: `empty → selected → normalizing → ready → uploading → success|retryable-error|terminal-error`; discard requires explicit confirmation.

**Acceptance criteria:**
- [ ] After sale saved, non-cash allocation rows from real `paymentAllocationIds` show “Tambah bukti”; cash-only sale does not show prompt.
- [ ] File picker and mobile `<input type="file" accept="image/*" capture="environment">` path work without native dependency.
- [ ] Preview/re-take/confirm exists before upload. Full crop editor is absent as deferred scope.
- [ ] Client normalization re-encodes raster image, strips EXIF through re-encode, longest edge 1600 px, initial JPEG quality 0.82; retry 1280 px/0.75 when output >1.5 MiB; final >2 MiB rejected client-side with actionable message.
- [ ] Privacy warning copy exact intent: foto hanya area bukti pembayaran; hindari wajah/nomor HP yang tidak perlu.
- [ ] Success copy says evidence tersimpan and explicitly not settlement confirmation. Failure states distinguish network/interrupted, server rejected file, storage full, permission denied, duplicate detected.
- [ ] Retry uses same idempotency key for same logical upload and does not duplicate after flaky network. New user-initiated replacement uses a new key.
- [ ] Sale is never blocked/rolled back by attachment failure in V1 optional posture; missing evidence state remains visible.
- [ ] Memory-only pending draft warns on navigation/close; no IndexedDB/service-worker persistent byte queue.
- [ ] UI affordance hides/disables unauthorized actions, but direct API negative tests remain server-side proof.

**Verification:**
- [ ] `node --test tests/client-attachment-model.test.ts`
- [ ] relevant existing client tests, e.g. `node --test tests/kasir-model.test.ts tests/client-api.test.ts`
- [ ] `npm run verify`
- [ ] Browser smoke manually/automation during task; formal evidence in Task 12.

**Steps:**
- [ ] Write failing pure model tests for normalization/retry/discard/copy state.
- [ ] Write failing client/API serialization tests.
- [ ] Implement reusable panel and cashier integration using real allocation ids.
- [ ] Implement responsive/mobile styles and accessibility labels/focus states.
- [ ] Run focused/full verification and commit.

### Task 7 — Owner/admin review, byte viewing, missing evidence, duplicate report vertical slice

**Files:**
- Create: `src/attachments/reporting.ts`, `src/client/screens/admin/AttachmentsScreen.tsx`
- Modify: `src/server/attachment-routes.ts`, `src/client/App.tsx`, `src/client/auth.ts`, `src/client/api.ts`, `src/client/types.ts`, `src/client/styles.css`
- Test: `tests/attachment-reporting.test.ts`, `tests/attachment-reporting-api.test.ts`, `tests/client-attachment-admin-model.test.ts`; browser evidence final in Task 12

**Dependencies:** Tasks 5-6.

**Interfaces produced:**
- Reporting read model functions: `missingPaymentEvidence`, `duplicateBlobUsage`, `unreviewedEvidence`, `integrityExceptions`.
- Reporting route contract is exactly `GET /api/attachment-reports/payment-evidence` with `attachment.read`. This additive read route is required by spec §5 item 10 even though spec §12.1 does not enumerate it; implementation must register it in permission coverage and record the decision in the implementation report.

**Acceptance criteria:**
- [ ] Owner/admin can list missing non-cash allocations without active attachment without labeling them fraud or settlement failures.
- [ ] Unreviewed queue shows thumbnail/bytes through permissioned endpoint, actor/device/time/location, target sale/allocation, review state, duplicate warning.
- [ ] Duplicate blob usage across targets appears as a report and on reviewer detail.
- [ ] Review decision supports exact states and reason rules; UI copy never says verified/settled.
- [ ] Integrity exceptions visible to authorized owner/admin without exposing bytes.
- [ ] Cashier cannot access global report even if UI link hidden; direct API denied server-side.
- [ ] Mobile owner/admin layout usable for review queue; desktop layout supports side-by-side target/evidence detail.
- [ ] No raw filename or sensitive metadata leaks into unauthorized lists/audit summaries.

**Verification:**
- [ ] `node --test tests/attachment-reporting.test.ts tests/attachment-reporting-api.test.ts tests/client-attachment-admin-model.test.ts`
- [ ] `npm run verify`
- [ ] Browser smoke during task; formal evidence in Task 12.

**Steps:**
- [ ] Write failing reporting query/API permission tests.
- [ ] Implement reporting read model and route.
- [ ] Write failing admin client model tests.
- [ ] Implement owner/admin screen and navigation affordance.
- [ ] Run verification and commit.

### Task 8 — Accounting/anti-fraud boundary regression and operational reports

**Files:**
- Modify: `src/attachments/reporting.ts` if read-model labels need refinement; no accounting write-path files except tests
- Test: `tests/attachment-accounting-boundary.test.ts`, `tests/attachment-antifraud-boundary.test.ts`

**Dependencies:** Tasks 3-7.

**Interfaces produced:**
- Regression assertions that upload/review/tombstone do not mutate sale/payment/journal/custody/reconciliation rows.
- Missing evidence and duplicate usage report labels suitable for AF-05 investigation inputs.

**Acceptance criteria:**
- [ ] Sale/payment allocation/journal/custody row hashes/counts before and after upload/review/tombstone are unchanged.
- [ ] `accepted_as_evidence` does not alter `unverified_external_claim`/AF-05 semantics or accounting clearing state.
- [ ] Missing evidence report is operational exception only; copy/test fixtures never call it fraud verdict or settlement status.
- [ ] Duplicate blob usage is visible as investigation signal without auto-blocking valid batch documents.
- [ ] Attachment references can be consumed by future reconciliation lane only as supporting evidence reference, never as automatic settlement evidence import.

**Verification:**
- [ ] `node --test tests/attachment-accounting-boundary.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing financial immutability regression tests around attachment lifecycle.
- [ ] Implement any required label/report correction.
- [ ] Run accounting/payment focused regressions.
- [ ] Run full verify and commit.

### Task 9 — Backup/restore external artifact integration engineering, activation blocked until ATT-G8/final G13

**Files:**
- Create: `src/attachments/backup-artifacts.ts`
- Modify: `src/backup/service.ts`, backup operator UI/client only after design approval, `tests/browser-qa/run.ts` only for operator surface evidence
- Test: `tests/attachment-backup-artifacts.test.ts`, `tests/backup-restore.test.ts` extensions, `tests/backup-operator-api.test.ts` extensions

**Dependencies:** Tasks 1-2 for store layout; ATT-G8/final G13 written decision before production activation or any claim of coverage.

**Interfaces produced:**
- `buildAttachmentArtifactIndex(root): AttachmentArtifactIndex` with counts/bytes/per-blob metadata or hash-of-index.
- `verifyAttachmentArtifacts(databaseRows, scratchRoot, policy): AttachmentArtifactVerificationResult`.
- Manifest v2 extension writer/reader compatible with existing backup compatibility guards.

**Acceptance criteria:**
- [ ] Pre-ATT-G8 runtime posture explicitly reports attachments not covered by backup; UI/docs do not show false coverage.
- [ ] Manifest extension is explicit versioned artifact section and does not corrupt manifest v1 compatibility checks.
- [ ] Copy/verification includes content-addressed blobs without plaintext secrets and without weakening local-only/no-network posture.
- [ ] Restore drill implements §8.3 exact checks, including tamper negative case.
- [ ] Orphan/quarantine/missing/corrupt counts are surfaced as exceptions and never auto-repaired/deleted.
- [ ] Existing SQLite-only backup tests continue passing when attachment root absent/empty.
- [ ] Operator surface shows coverage status honestly: `sqlite_only`, `attachment_coverage_pending_gate`, or approved implemented state; no green claim before passing drill.

**Verification:**
- [ ] `node --test tests/attachment-backup-artifacts.test.ts tests/backup-restore.test.ts tests/backup-operator-api.test.ts`
- [ ] `npm run verify`

**Steps:**
- [ ] Write failing manifest/index/hash/count tests.
- [ ] Write failing scratch restore drill missing/corrupt/tamper tests.
- [ ] Implement artifact index/copy/verification adapter behind explicit gate.
- [ ] Extend backup operator status/reporting honestly.
- [ ] Run verification and commit without enabling production claims.

### Task 10 — Conditional refund/return integration activation readiness

**Status:** post-V1 conditional integration slice. Do not start as part of initial V1 merge.

**Files:**
- Modify: `src/attachments/object-registry.ts`, refund return service/routes only in the owning refund implementation lane
- Create: registry amendment record at the exact path designated by orchestrator before code execution
- Test: refund lane tests plus `tests/attachment-object-registry.test.ts` extension

**Dependencies:** Tasks 1-8 merged/stable; refund/return lane owner; written delta approval for object types, RR-G7/RR-G8/RR-G13 implications, and ATT-G5/G8 posture.

**Interfaces produced:**
- Proposed registry additions `sales_return_document` and `refund_repayment_claim` with existence/location validators, exact purposes, and lifecycle rules.
- Refund verification input may carry attachment id as supporting evidence reference only.

**Acceptance criteria:**
- [ ] Registry amendment explicitly resolves why refund types were absent from original spec future-reserved list.
- [ ] Attachment id validation rejects non-null values until object types are active; after activation it verifies target type/purpose/location/visibility atomically.
- [ ] Photo/attachment never satisfies verification alone; method/reference/reason/actor permission remain mandatory.
- [ ] Accepted evidence does not change claim status, reversal blocking, settlement state, or accounting entries.
- [ ] Damaged photo requirement, if owner chooses one, is threshold/config exact and does not fabricate upload UI in lanes where attachment is inactive.
- [ ] Backup coverage posture is explicit before photo evidence may become operationally mandatory.

**Verification:**
- [ ] Refund lane focused tests plus attachment registry tests.
- [ ] `npm run verify` in integration lane.

**Steps:**
- [ ] Write failing registry/inactive rejection tests.
- [ ] Write failing refund verification attachment-reference tests in refund lane.
- [ ] Implement registry delta and refund adapter serially.
- [ ] Verify no settlement semantic drift.
- [ ] Commit in the owning integration branch after orchestrator lock.

### Task 11 — Conditional receivables payment evidence integration activation readiness

**Status:** post-V1 conditional integration slice. Do not start as part of initial V1 merge.

**Files:**
- Modify: `src/attachments/object-registry.ts`, receivables payment service/routes only in the owning receivables lane
- Test: receivables lane tests plus attachment registry tests

**Dependencies:** Tasks 1-8 merged/stable; receivables-core implementation exists; owner decision on backoffice non-cash evidence posture and ATT-G8 backup coverage.

**Interfaces produced:**
- Registry activation for `receivable_payment` with canonical id/existence/location validator and purpose such as `payment_evidence` or a delta-approved receivables-specific purpose.
- Payment response/detail can reference attachment ids without changing immutable tender rows.

**Acceptance criteria:**
- [ ] Attachment evidence optional/required behavior exactly follows owner decision; it does not secretly close receivables backoffice non-cash gate.
- [ ] Tender settlement status remains `unverified` unless accounting settlement/reconciliation lane transitions it through its own documented evidence flow.
- [ ] Attachment upload failure never rolls back an already posted payment unless owner explicitly makes evidence a precondition before posting in the payment write transaction.
- [ ] If owner requires evidence before posting, failure is fail-closed before financial document creation; no partial payment+missing evidence state is created accidentally.
- [ ] Payment reversal does not tombstone/delete original evidence; reconciliation/exception visibility remains intact.
- [ ] Backup/restore evidence continuity covers receivables-linked attachments before they are mandatory operationally.

**Verification:**
- [ ] Receivables focused payment/permission/accounting tests plus attachment registry tests.
- [ ] `npm run verify` in integration lane.

**Steps:**
- [ ] Write failing inactive registry rejection tests.
- [ ] Write failing payment evidence policy/attachment-link tests in receivables lane.
- [ ] Implement registry activation and payment adapter serially.
- [ ] Verify settlement/backup semantics explicitly.
- [ ] Commit in owning integration branch after orchestrator lock.

### Task 12 — Final acceptance matrix, browser evidence, security diff review, verify hardening

**Files:**
- Modify: `tests/browser-qa/run.ts`; create browser fixture files under `tests/browser-qa/` only for attachment scenarios
- Create/Modify: browser fixtures/artifacts paths under existing browser QA evidence convention
- Test: all attachment-focused tests plus final regression suite

**Dependencies:** Tasks 1-8 for V1 completion; Tasks 9-11 only insofar as their activation scope is included in the release being accepted.

**Acceptance criteria:**
- [ ] Browser evidence desktop kasir: sale with QRIS/transfer prompt, file-picker injection using Playwright `setInputFiles` with generated valid image fixtures, normalization/preview state, upload success, retry/error state, copy “not settlement proof”.
- [ ] Browser evidence mobile capture/upload flow or closest mobile viewport evidence, including memory-only pending warning where automatable.
- [ ] Browser evidence owner/admin review desktop/mobile: unreviewed queue, bytes display, duplicate warning, accepted/needs replacement/rejected reason behavior.
- [ ] Browser evidence missing evidence report and integrity exception state without unsafe byte exposure.
- [ ] Browser evidence backup operator surface honestly reports attachment coverage state; if artifact backup included, tamper/failing drill is not green.
- [ ] Anti-slop/console/accessibility checks existing do not regress; keyboard/focus evidence for upload/review core actions is captured where the existing harness exposes focus assertions.
- [ ] Security diff review proves no static file route, no delete/unlink endpoint, no auto-verify settlement, no bytes/base64/raw filename in audit/log/error, no global body-cap increase.
- [ ] Full `npm run verify` green without skipped/mocked permission/audit/storage evidence in acceptance paths.
- [ ] Matrix §13 is complete in implementation report with artifact links per row.

**Verification:**
- [ ] `npm run test:browser`
- [ ] `npm run verify`
- [ ] `git diff --check` before final documentation/implementation merge.

**Steps:**
- [ ] Write browser scenarios/selectors/fixtures against real backend states; do not use empty screenshots as proof.
- [ ] Run browser harness and fix discovered defects through separate TDD fixes.
- [ ] Perform manual security diff review checklist.
- [ ] Run full verify and compile acceptance matrix.
- [ ] Commit browser harness/test evidence code; large artifacts follow repo convention and contain no secrets.

## 13. Mapping exhaustive acceptance criteria

| Source acceptance requirement | Tasks yang membangun | Verifikasi utama |
|---|---|---|
| Generic attachment tables/services target `payment_allocation`/`sale_document` | T1, T3 | `tests/attachment-schema.test.ts`, `tests/attachment-domain.test.ts` |
| JSON base64 upload one file/request, no multipart | T3, T5 | `tests/attachment-api.test.ts`, security route tests |
| Image-only JPEG/PNG/WebP after normalization | T3, T6 | `tests/attachment-file-type.test.ts`, client normalization tests |
| SHA-256 CAS dedupe, duplicate reporting | T2-T3, T7 | storage/domain/reporting tests |
| Immutable links, tombstone-only removal, append-only events/audit | T1, T4 | schema trigger/lifecycle/audit tests |
| Permission keys/role seed conservative and configurable | T5 | permission coverage/security tests |
| Cashier prompt/upload/preview/retry/discard | T6, T12 | client model tests + browser evidence |
| Owner/admin review states, not settlement verification | T4, T7, T8 | lifecycle/API/browser/accounting boundary tests |
| Read bytes endpoint audited/hardened | T4-T5, T12 | security tests, byte header tests, browser evidence |
| Missing evidence/duplicate usage report | T7-T8 | reporting API tests/browser evidence |
| Migration additive no-backfill/restore integrity checker design | T1, T9 | schema tests, backup artifact tests |
| Storage path traversal/network/symlink rejection | T2 | local path/storage tests |
| MIME/malware hardening and no malware-safe overclaim | T3, T5, T12 | file-type/security diff review |
| Backup manifest/hash/drill coverage post-gate | T9, T12 | artifact/tamper/restore drill tests |
| Attachment never alters financial facts/status | T8 | accounting boundary regression |
| Browser desktop/mobile evidence | T6-T7, T12 | `npm run test:browser` artifacts |
| Hidden UI not enforcement | T5-T7, T12 | direct API/service negative tests |
| Refund/receivables overlap does not drift settlement semantics | T8, T10-T11 | boundary tests + conditional integration tests |

## 14. Execution checkpoints

### Checkpoint A — foundation ready (after Tasks 1-2)

- [ ] Schema migration atomic and storage trust boundary proven.
- [ ] No routes/UI yet; no production activation claim.

### Checkpoint B — backend write/read lifecycle (after Tasks 3-5)

- [ ] Authenticated create+link/dedupe/read/review/tombstone/quarantine work with permission/audit evidence.
- [ ] Security negative tests prove server-side enforcement.
- [ ] No UI evidence yet; do not treat API-only as product complete.

### Checkpoint C — operational vertical slices (after Tasks 6-8)

- [ ] Cashier and owner/admin workflows use real backend states.
- [ ] Accounting/AF-05 boundary regression green.
- [ ] Missing/duplicate/integrity reports operational.

### Checkpoint D — backup/integration readiness (after Tasks 9-11 as applicable)

- [ ] Backup coverage status honest and aligned with ATT-G8/final G13.
- [ ] Refund/receivables activation either deferred explicitly or implemented under owning lanes with no semantic drift.

### Checkpoint E — complete (after Task 12)

- [ ] Browser evidence and security diff review complete.
- [ ] Full verify green.
- [ ] Implementation report maps every matrix row to test/browser artifact evidence.

## 15. Risks dan mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Migration number collision with receivables/refund/exact-money lanes | High | v14 label non-final; orchestrator central lock/renumber before implementation. |
| External bytes not covered by SQLite-only backup | High | ATT-G8 hard blocker; honest coverage status; artifact manifest/drill before production evidence claim. |
| Attachment mistaken for settlement verification | High | Vocabulary/copy constraints, accounting boundary tests, no status mutation, security diff review. |
| Privacy leakage through image bytes/filename/remote read | High | EXIF-stripping normalization, permissioned byte reads, audit minimization, remoteRestricted, owner gate matrix. |
| Path traversal/symlink/network root escape | High | canonical containment helper, generated paths, no user filename path use, lexical and filesystem tests. |
| Decompression/image decoder risk | Medium | byte/body caps, raster whitelist, browser/client normalization, explicit limitation; optional scanner gate. |
| Orphan/temp buildup | Medium | janitor moves to orphans, exception reporting, no silent delete, operator runbook. |
| Duplicate evidence fraud signal hidden | Medium | exact dedupe plus cross-target duplicate report; no auto-block unless owner changes policy. |
| Refund/receivables teams activate object types inconsistently | High | registry delta requirement, owning-lane integration tasks, orchestrator lock. |
| Browser QA shallow/happy-path only | Medium | Task 12 exact scenario matrix includes retry/error/review/report/mobile/desktop/backup honesty. |

## 16. Documentation/implementation handoff

Lane ini documentation-only. Verifikasi lane ini minimum `git diff --check` plus structural self-review terhadap required sections; tidak ada `npm run verify` yang diklaim karena tidak ada perubahan kode.

Implementation lane berikutnya wajib: owner gates tertulis dulu, orchestrator migration lock, TDD red-green-refactor, permission registry/route coverage, server-side negative tests, browser evidence, backup honesty, dan `npm run verify`. Sebelum merge UI, anti-slop/frontend review mengikuti `AGENTS.md`. Parity/status docs harus menyatakan attachment sebagai evidence-of-claim, bukan settlement verification.
