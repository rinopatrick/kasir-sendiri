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
- [ ] Red: fixture snapshot berisi active, quarantined, dan tombstoned-reference blob; assert deterministic ordering/count/hash dan tidak ada absolute path/secret.
- [ ] Red negative: unknown state, invalid sha/storage key, negative/unsafe byte size, overflow total, atau table absent => typed failure, bukan empty coverage.
- [ ] Implement read-only extractor dari snapshot SQLite dengan aggregate join `attachment_blobs`/`attachments`.
- [ ] Verify: `node --test tests/backup-attachment-artifact-index.test.ts && npm run typecheck`; commit `feat: add attachment artifact index extraction`.
**Acceptance:** seluruh row blob tercakup deterministic; malformed input gagal.

### Task 2 — Source resolver + verified copier
**Files:** create `src/backup/attachment-artifact-copy.ts`, `tests/backup-attachment-artifact-copy.test.ts`; modify `src/attachments/storage.ts` hanya untuk read-only helper bila benar-benar perlu.
- [ ] Red positive: active object canonical dan quarantined file random-path ditemukan by content hash; artifact copied+verified.
- [ ] Red negative: missing, wrong size/hash, path escape, non-file/symlink, duplicate conflict, orphan/incoming input => fail tanpa verified claim.
- [ ] Implement resolution: canonical object path bila valid, fallback controlled scan `quarantine` dengan hashing opaque bytes; never scan `orphans`/`incoming`; write temp+fsync+no-overwrite, lalu reread artifact.
- [ ] Verify focused test + typecheck; commit `feat: copy attachment backup bytes verifiably`.
**Acceptance:** `copyStatus='verified'` hanya setelah semua artifact bytes reread-pass.

### Task 3 — Manifest/protected-backup integration
**Files:** final backup-chain files `src/backup/manifest.ts`, `src/backup/protected-service.ts`, `src/backup/attachment-artifact-provider.ts`; test `tests/backup-attachment-manifest.test.ts`.
- [ ] Red: protected backup berisi `artifactCoverage='database_plus_external_bytes'` hanya setelah Task 2 verified; absent provider => `database_only_no_external_bytes_claimed`; interface-only tidak dapat dipromosikan.
- [ ] Implement parent manifest embedding artifact index hash/count/totalBytes/copyStatus/posture; no raw absolute path. Tamper byte/index/manifest harus fail verification.
- [ ] Verify focused + typecheck; commit `feat: include attachment artifacts in protected backup manifest`.
**Acceptance:** manifest tidak false-claim coverage.

### Task 4 — Copy-package verification
**Files:** modify final copy orchestration (`src/backup/protected-service.ts` atau nama final), test `tests/backup-attachment-copy-package.test.ts`.
- [ ] Red: copy destination membawa database payload + artifact directory as one unit; missing/truncated/extra artifact file fail.
- [ ] Implement manifest-driven verification including unexpected-file detection and package size/count reconciliation.
- [ ] Verify focused + typecheck; commit `fix: verify attachment artifact bytes in backup copies`.
**Acceptance:** copy tidak bisa pass dari database payload saja.

### Task 5 — Restore-time scratch validation
**Files:** create `src/backup/attachment-artifact-restore.ts`, `tests/backup-attachment-restore-drill.test.ts`; modify final drill implementation.
- [ ] Red positive: scratch restore active bytes ke canonical object path, quarantined bytes ke quarantine area opaque, dan index cocok dengan rows dalam scratch SQLite.
- [ ] Red negative: missing/hash mismatch/count mismatch/blob absent/duplicate/index state invalid/path escape => drill fail; interface-only coverage tidak boleh `artifactScanResult='pass'`.
- [ ] Implement scratch-only restore; bersihkan scratch seperti pola drill existing (`src/backup/service.ts:319-321`).
- [ ] Verify focused + typecheck; commit `feat: validate attachment bytes in restore drills`.
**Acceptance:** drill pass berarti database+manifest+bytes konsisten; bukan production activation.

### Task 6 — Retention/custody/size accounting
**Files:** modify final retention/custody implementation, test `tests/backup-attachment-retention.test.ts`.
- [ ] Red: artifact directory tidak pernah dihapus selective saat parent manifest retained; hold/retained reference blocks deletion; artifact bytes counted in package size.
- [ ] Implement all-or-nothing package retention and custody evidence. Tidak ada purge source attachment store.
- [ ] Verify focused + typecheck; commit `fix: retain attachment artifacts with parent backup custody`.
**Acceptance:** retention backup tidak menjadi attachment lifecycle deletion.

### Task 7 — End-to-end evidence
**Files:** `tests/backup-attachment-integration.test.ts`.
- [ ] Positive: active+tombstoned+quarantined fixture -> protected backup -> copy -> scratch drill pass with audit/evidence rows.
- [ ] Negative: delete/corrupt artifact after backup => copy/drill fail; snapshot metadata mismatch => fail.
- [ ] Run `npm run verify`; commit `test: prove attachment backup integration end to end`.
**Acceptance:** byte+manifest backup scope proven; no production readiness claim.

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
