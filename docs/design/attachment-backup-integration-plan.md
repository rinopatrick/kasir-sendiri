# Attachment Backup Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `executing-plans` (or `subagent-driven-development` when Patrick explicitly authorizes it) task-by-task. Steps use checkbox syntax. This document is a plan only; it does not implement or activate anything.

**Goal:** membuat byte dan manifest attachment menjadi bagian terverifikasi dari protected backup artifact sebelum activation produksi attachment, tanpa mengklaim readiness produksi atau menyelesaikan gate non-backup.

**Architecture:** SQLite snapshot tetap membawa metadata/evidence relational. Byte attachment eksternal dibawa sebagai artifact set `attachment-external-bytes` dalam package backup yang sama, dengan canonical index hash, copy verification, restore-drill scratch validation, dan custody/retention yang tidak terpisah dari parent package. Karena interface backup masih lane-local, attachment bergantung pada contract provider/copier/verifier (dependency inversion), bukan pada implementasi task4 yang belum final.

**Tech Stack:** Node.js/TypeScript, `node:sqlite`, `node:test`, filesystem lokal atomic-write helpers yang sudah ada.

## Global Constraints

- Jangan mengaktifkan attachment produksi dan jangan mengerjakan gate ATT non-backup (termasuk ATT-G6); keduanya explicitly out of scope.
- Jangan mengklaim malware safety. Backup/restore memindahkan byte sebagai opaque evidence; hash/size/path validation bukan malware scan.
- Fail closed: malformed metadata, missing byte, hash/size mismatch, unknown state, atau incomplete copy tidak boleh menjadi backup “pass”.
- Jangan menghapus/purge attachment source sebagai bagian dari backup retention.
- TDD red-green-refactor untuk setiap task; verification minimum task adalah focused test + `npm run typecheck`, verification integration akhir `npm run verify`.
- Jangan menyalin secret/credential, absolute path sensitif, atau private key ke artifact manifest.

## 1. Inventory fakta attachment saat ini

1. Modul berada di `src/attachments`, bukan `src/attachment`.
2. Metadata blob yang dipakai storage adalah `{storageKey, sha256, byteSize}` (`src/attachments/storage.ts:17-21`). Format object key dibatasi `objects/<2hex>/<2hex>/<64hex>` (`src/attachments/storage.ts:30`) dan key dibuat dari SHA-256 byte (`src/attachments/storage.ts:172-176`).
3. Root storage lokal dibagi menjadi `objects`, `quarantine`, `orphans`, dan `incoming` (`src/attachments/storage.ts:60-65`); remote path, non-absolute path, traversal, dan symlink/reparse escape ditolak (`src/attachments/storage.ts:44-58`).
4. `readVerifiedBlob` membuka canonical object path lalu menolak `size_mismatch` dan `hash_mismatch` (`src/attachments/storage.ts:106-112`).
5. Penulisan object bersifat content-addressed dan atomic-ish: write temp exclusive, hard-link no-overwrite, verifikasi ulang, reuse byte identical, dan cleanup temp gagal ke orphans (`src/attachments/storage.ts:172-209`).
6. Upload saat ini dibatasi 2 MiB (`src/attachments/file-type.ts:3`, `src/attachments/file-type.ts:13`) dan hanya JPEG/PNG/WebP signature yang diterima (`src/attachments/file-type.ts:18-24`). Ini input validation, bukan klaim malware scanning.
7. Default quota physical store adalah 5 GiB (`src/attachments/storage.ts:31`) dan quota menghitung `objects + quarantine + orphans` (`src/attachments/storage.ts:162-168`).
8. Schema memisahkan `attachment_blobs(state active|quarantined)` dari `attachments(status active|quarantined|tombstoned)` (`src/db/attachment-migration.ts:4-17`, `src/db/attachment-migration.ts:36-61`). Blob/attachment/link/event immutable terhadap delete/update tertentu (`src/db/attachment-migration.ts:19-34`, `src/db/attachment-migration.ts:65-84`, `src/db/attachment-migration.ts:100-105`).
9. `createAttachment` menulis byte ke storage sebelum transaksi database (`src/attachments/service.ts:189-195`); bila commit gagal dan blob tidak reused, byte dipindahkan ke orphans (`src/attachments/service.ts:249-252`). Orphans karena itu bukan evidence referenced dan tidak boleh masuk backup evidence set.
10. Byte read menolak attachment/blob quarantined sebelum membaca (`src/attachments/service.ts:325-330`). Tombstoned evidence tidak visible untuk pemilik biasa tetapi masih dapat dibaca actor sensitive/owner sesuai access logic (`src/attachments/service.ts:331-338`).
11. Quarantine mengubah DB dalam transaksi, lalu setelah itu memindahkan byte dengan `moveToQuarantine`; error move hanya diaudit, tidak membatalkan status DB (`src/attachments/service.ts:405-424`). Destination quarantine random `quarantine/yyyy/mm/<uuid>` (`src/attachments/storage.ts:236-245`), dan return key tidak dipersist oleh pemanggil (`src/attachments/service.ts:419-421`). Konsekuensi desain: backup tidak boleh berasumsi quarantined byte dapat ditemukan dari `storage_key`; ia harus mencari berdasarkan content hash di lokasi canonical object maupun quarantine tree.
12. Lifecycle review/tombstone/quarantine menulis event dan audit, tetapi tidak menghapus row/byte (`src/attachments/service.ts:365-424`).

## 2. Inventory fakta backup saat ini

1. `createLocalBackup` membuat SQLite snapshot dengan `VACUUM INTO`, lalu manifest v1 hanya berisi identity, kind, app/schema version, snapshot hash/bytes (`src/backup/service.ts:170-191`). Tidak ada artifact byte eksternal pada manifest runtime ini.
2. Verifikasi snapshot saat ini hanya membandingkan hash dan byte size snapshot (`src/backup/service.ts:216-227`). Copy/verify copy juga membandingkan manifest (`src/backup/service.ts:427-458`, `src/backup/service.ts:494-511`).
3. Restore-file drill memvalidasi manifest, compatibility, integrity/FK SQLite, installation identity, dan semantic count tabel database (`src/backup/service.ts:259-321`); semantic count tidak mencakup attachment artifact (`src/backup/service.ts:299-303`).
4. Capability `export_bytes` ada sebagai enum tetapi explicitly gagal sebagai reserved-future/not implemented (`src/backup/capability-matrix.ts:6-10`, `src/backup/capability-matrix.ts:95-97`).
5. Migration backup di worktree ini masih lane-local/non-final dan numbering-nya provisional (`src/db/backup-substrate-migration.ts:1-4`). Ia sudah menyediakan `artifact_coverage` dengan tiga nilai: database-only, interface-manifest-only, dan database-plus-external-bytes (`src/db/backup-substrate-migration.ts:55-59`), plus `artifact_scan_result` pada protected verification (`src/db/backup-substrate-migration.ts:74-80`).
6. Backup substrate plan Task 6 merencanakan interface `BackupArtifactSetManifest`/`BackupArtifactProvider` untuk `attachment-external-bytes`, dengan hash-of-index canonical dan `copyStatus` awal `interface_only_not_copied` (`docs/design/backup-restore-substrate-implementation-plan.md:1042-1086`). Plan yang sama melarang copy byte pada Task 6 dan menyerahkan byte replication/retention ke lane ini (`docs/design/backup-restore-substrate-implementation-plan.md:1088-1128`).
7. Operational readiness matrix sudah menyatakan attachment eksternal wajib masuk backup terpisah dengan manifest/hash dan diverifikasi referensi dokumen ↔ file setelah database restore (`docs/design/backup-restore-operational-readiness.md:114-131`). G13 menanyakan keputusan artifact scope attachment secara eksplisit (`docs/design/backup-restore-operational-readiness.md:650`).
8. Backup substrate plan explicitly out-of-scope untuk “Attachment byte copying/restoring/retention purge integration” (`docs/design/backup-restore-substrate-implementation-plan.md:1605-1612`), jadi dokumen ini adalah input contract untuk chain backup berikutnya.

## 3. Dependency-inverted contract yang dibutuhkan attachment

Contract ini bukan klaim implementasi existing. Backup chain boleh mengubah nama file internal, tetapi harus menyediakan semantik ini sebelum attachment byte coverage boleh bernilai `database_plus_external_bytes`.

```ts
export type AttachmentBackupBlobState = 'active' | 'quarantined';
export interface AttachmentBackupBlobRef {
  sha256: string; byteSize: number; state: AttachmentBackupBlobState;
  referencedAttachmentCount: number; tombstonedAttachmentCount: number;
}
export interface AttachmentArtifactIndex {
  artifactSetId:'attachment-external-bytes'; formatVersion:1; installationId:string;
  databaseSnapshotSha256:string; blobCount:number; totalBytes:number; blobIndexSha256:string;
  blobs:readonly AttachmentBackupBlobRef[];
  malwareScanPosture:'not_scanned_opaque_evidence_no_safety_claim';
}
export interface AttachmentArtifactProvider {
  collectIndexFromSnapshot(input:{snapshotPath:string;installationId:string;databaseSnapshotSha256:string}):AttachmentArtifactIndex;
  copyVerifiedBytes(input:{index:AttachmentArtifactIndex;sourceRoot:string;artifactDirectory:string}):{copyStatus:'verified';copiedBytes:number};
  verifyPackage(input:{index:AttachmentArtifactIndex;artifactDirectory:string}):{result:'pass'|'fail';reason:string|null};
  restoreToScratch(input:{index:AttachmentArtifactIndex;artifactDirectory:string;scratchAttachmentRoot:string}):{restoredActive:number;restoredQuarantined:number};
}
```

Contract wajib: index dibaca dari SQLite snapshot backup, bukan live DB; canonical-sort by `sha256`; `blobIndexSha256` adalah SHA-256 canonical JSON array blob refs; malformed/unknown/missing data fail closed. Layout package: `artifacts/attachment-external-bytes/index.json` plus `blobs/<2hex>/<sha256>`; state berada di index. Semua row `attachment_blobs` masuk termasuk quarantined dan blob yang hanya direferensikan attachment tombstoned; `orphans`/`incoming` tidak masuk.

## 4. Ordered executable tasks

### Task 1 — Snapshot index extractor
**Files:** create `src/backup/attachment-artifact-index.ts`, `tests/backup-attachment-artifact-index.test.ts`.
- [x] Red: fixture snapshot berisi active, quarantined, dan tombstoned-reference blob; assert deterministic ordering/count/hash dan tidak ada absolute path/secret. Evidence: `tests/backup-attachment-artifact-index.test.ts`.
- [x] Red negative: unknown state, invalid sha/storage key, negative/unsafe byte size, overflow total, attachment metadata mismatch, atau table absent => typed failure, bukan empty coverage. Evidence: `tests/backup-attachment-artifact-index.test.ts`.
- [x] Implement read-only extractor dari snapshot SQLite dengan aggregate join `attachment_blobs`/`attachments`, termasuk cross-validation `byte_size`/`mime_type` per attachment terhadap blob. Evidence: `src/backup/attachment-artifact-index.ts`.
- [x] Verify: focused index tests and typecheck pass. Evidence: `tests/backup-attachment-artifact-index.test.ts`.
**Acceptance:** seluruh row blob tercakup deterministic; malformed input gagal.

### Task 2 — Source resolver + verified copier
**Files:** create `src/backup/attachment-artifact-copy.ts`, `tests/backup-attachment-artifact-copy.test.ts`; modify `src/attachments/storage.ts` hanya untuk read-only helper bila benar-benar perlu.
- [x] Red positive: active object canonical dan quarantined file random-path ditemukan by content hash; artifact copied+verified. Evidence: `tests/backup-attachment-artifact-copy.test.ts`.
- [x] Red negative: missing, wrong size/hash, path escape, non-file/symlink, duplicate conflict, insufficient/unavailable free space, orphan/incoming input => fail tanpa verified claim. Evidence: `tests/backup-attachment-artifact-copy.test.ts`.
- [x] Implement resolution: canonical object path bila valid, fallback controlled scan `quarantine` dengan hashing opaque bytes; never scan `orphans`/`incoming`; write temp+fsync+no-overwrite, lalu reread artifact. Free-space preflight uses `statfsSync` where measurable and fails closed when unavailable/insufficient. Evidence: `src/backup/attachment-artifact-copy.ts`.
- [x] Verify focused copier tests + typecheck pass. Evidence: `tests/backup-attachment-artifact-copy.test.ts`.
**Acceptance:** `copyStatus='verified'` hanya setelah semua artifact bytes reread-pass.

### Task 3 — Manifest/protected-backup integration
**Files:** final backup-chain files `src/backup/manifest.ts`, `src/backup/protected-service.ts`, `src/backup/attachment-artifact-provider.ts`; test `tests/backup-attachment-manifest.test.ts`.
- [x] Red: protected backup berisi `artifactCoverage='database_plus_external_bytes'` hanya setelah Task 2 verified; absent provider => `database_only_no_external_bytes_claimed`; interface-only tidak dapat dipromosikan. Evidence: `tests/backup-attachment-manifest.test.ts`.
- [x] Implement parent manifest embedding artifact index hash/count/totalBytes/copyStatus/posture; no raw absolute path. Tamper byte/index/manifest fails verification. Posture is explicitly `plaintext_internal_protected_root_only`; raw plaintext artifact trees are not portable encrypted copy payloads. Evidence: `src/backup/manifest.ts`, `src/backup/protected-service.ts`.
- [x] Verify focused manifest/protected package tests + typecheck pass. Evidence: `tests/backup-attachment-manifest.test.ts`, `tests/backup-protected-package.test.ts`.
**Acceptance:** manifest tidak false-claim coverage.

### Task 4 — Copy-package verification
**Files:** modify final copy orchestration (`src/backup/protected-service.ts` atau nama final), test `tests/backup-attachment-copy-package.test.ts`.
- [x] Red: copy destination membawa database payload + artifact directory as one unit; missing/truncated/extra artifact file fail. Raw plaintext artifact trees are internally scanned but rejected as portable copy packages until an encrypted portable artifact format exists. Evidence: `tests/backup-attachment-copy-package.test.ts`.
- [x] Implement manifest-driven verification including unexpected-file detection and package size/count reconciliation, with explicit plaintext portable rejection. Evidence: `src/backup/protected-service.ts`.
- [x] Verify focused copy-package tests + typecheck pass. Evidence: `tests/backup-attachment-copy-package.test.ts`.
**Acceptance:** copy tidak bisa pass dari database payload saja.

### Task 5 — Restore-time scratch validation
**Files:** create `src/backup/attachment-artifact-restore.ts`, `tests/backup-attachment-restore-drill.test.ts`; modify final drill implementation.
- [x] Red positive: scratch restore active bytes ke canonical object path, quarantined bytes ke quarantine area opaque, dan index cocok dengan rows dalam scratch SQLite. Evidence: `tests/backup-attachment-restore-drill.test.ts`.
- [x] Red negative: missing/hash mismatch/count mismatch/blob absent/duplicate/index state invalid/path escape/attachment metadata mismatch => drill fail; interface-only coverage tidak boleh `artifactScanResult='pass'`. Evidence: `tests/backup-attachment-restore-drill.test.ts`.
- [x] Implement scratch-only restore; scratch cleanup follows existing drill pattern. Evidence: `src/backup/attachment-artifact-restore.ts`, `src/backup/restore-drill.ts`.
- [x] Verify focused restore-drill tests + typecheck pass. Evidence: `tests/backup-attachment-restore-drill.test.ts`.
**Acceptance:** drill pass berarti database+manifest+bytes konsisten; bukan production activation.

### Task 6 — Retention/custody/size accounting
**Files:** modify final retention/custody implementation, test `tests/backup-attachment-retention.test.ts`.
- [x] Red: artifact directory tidak pernah dihapus selective saat parent manifest retained; hold/retained reference blocks deletion; artifact bytes counted in package size. Evidence: `tests/backup-attachment-retention.test.ts`.
- [x] Implement all-or-nothing package retention and hash-chained custody evidence. Terminal evidence commits before byte deletion; deterministic staging reconciliation can finish cleanup or roll back pre-evidence residue. Retirement uses explicit local owner `retire_package`/`backup.retire` authorization. Tidak ada purge source attachment store. Evidence: `src/backup/retention.ts`, `src/backup/capability-matrix.ts`.
- [x] Verify focused retention tests + typecheck pass. Evidence: `tests/backup-attachment-retention.test.ts`.
**Acceptance:** retention backup tidak menjadi attachment lifecycle deletion.

### Task 7 — End-to-end evidence
**Files:** `tests/backup-attachment-integration.test.ts`.
- [x] Positive: active+tombstoned+quarantined fixture -> protected backup -> scratch drill pass with audit/evidence rows; raw staged copy remains explicitly rejected as plaintext non-portable evidence. Evidence: `tests/backup-attachment-integration.test.ts`.
- [x] Negative: delete/corrupt artifact after backup => copy/drill fail; snapshot/attachment metadata mismatch => fail before pass evidence. Evidence: `tests/backup-attachment-integration.test.ts`, `tests/backup-attachment-restore-drill.test.ts`.
- [x] Run `npm run verify`; final review-fix verification is recorded in the branch report/commit evidence.
**Acceptance:** byte+manifest backup scope proven; no production readiness claim.


### Final review-resolution notes (implementation evidence)

- `blobIndexSha256` now has one meaning for both interface-only and verified providers: SHA-256 over the canonical JSON array of extended refs `{sha256, byteSize, state, referencedAttachmentCount, tombstonedAttachmentCount}` sorted by `sha256`. There is no legacy bare-ref commitment in the current artifact format.
- `encryptionPosture: 'plaintext_internal_protected_root_only'` is intentionally honest: artifact bytes are plaintext only inside the protected backup root. The read-only staged copy-package verifier may scan their internal consistency but must reject them as portable copy packages until an encrypted portable artifact format is designed and implemented. This does not weaken the parent encrypted database payload and does not activate `write_approved_encrypted_copy`.
- Copy free-space preflight counts blob payload bytes, canonical index bytes, and a conservative filesystem metadata reserve. `statfsSync` availability is probed at runtime; unsupported or failing probes fail closed rather than guessing.
- Retirement is evidence-first: evaluation and complete package measurement happen first, terminal custody/inventory/audit evidence commits in one transaction, and only then exact package members move through deterministic `.retirement-pending` staging for deletion. `reconcileBackupPackageRetirement` completes post-commit cleanup or rolls back pre-evidence staging without touching unknown files or attachment source-store bytes.

## 5. Edge-case decisions

- Tombstoned bytes disertakan selama blob row ada; tombstone bukan legal purge. Akses byte tetap dikontrol service.
- Quarantined bytes disertakan opaque evidence. Karena quarantine key tidak dipersist, content-hash resolution wajib. Restore tidak membersihkan/membuat aman.
- Manifest-vs-bytes inconsistency selalu fail; interface-only tidak pernah byte coverage.
- Restore revalidation: parent authenticity/signature dulu, lalu artifact index+bytes, lalu scratch drill. Production activation tetap gate lain.
- Malware posture: `not_scanned_opaque_evidence_no_safety_claim`; signature validation upload (`src/attachments/file-type.ts:18-24`) bukan antivirus scan, dan backup/restore tidak execute/parse/render byte.
- Size: per-file input current max 2 MiB; total safe integer, quota/free space harus dihitung; perubahan limit masa depan harus explicit migration/versioning.
- Retention: backup retention hanya package lifecycle; immutable/no-delete source posture tidak berubah (`src/db/attachment-migration.ts:19-21`, `src/db/attachment-migration.ts:65-67`).

## 6. Explicitly out of scope

1. Production activation attachment, production database replacement/activation, dan startup/no-seed activation gate.
2. ATT-G6 serta semua non-backup attachment gate.
3. Legal purge/retention deletion terhadap attachment source bytes.
4. Malware scanning, sanitization, safe rendering, atau klaim byte aman.
5. Remote restore, arbitrary plaintext export, provider offsite transport, credential/key custody di luar kebutuhan artifact contract.
