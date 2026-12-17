# Lane 15 — Rekonsiliasi dan Secure-Delete Orphan Plaintext Backup

Kamu lane implementasi `post-migration-15-backup-orphan-reconciliation` untuk repo `kasir-sendiri`. Tugasmu menutup deviasi `BACKUP-INTERRUPT-ORPHAN-PLAINTEXT-SNAPSHOT`: kill/power-crash di tengah `backup create` dapat meninggalkan snapshot plaintext `.sqlite` yang tidak tereferensikan inventory/catalog/custody. Dokumen ini adalah desain berbasis bukti. Implementasi harus sempit, TDD red-green-refactor, serial, dan tidak mengubah semantik backup protection, catalog chain, custody chain, ataupun restore.

## PRECONDITION KERAS

1. Lane ini berjalan setelah migrasi produksi exact-money final dan freeze implementation lane migrasi sudah dibuka eksplisit oleh Patrick. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Baca `AGENTS.md`. Invoke skill lifecycle yang berlaku: `tdd` untuk setiap implementasi/bugfix, `security-review` karena lane ini menghapus residue data sensitif, `code-review-and-quality` sebelum merge, dan `verification-before-completion` sebelum completion. Implementation serial; tidak ada parallel write subagent.
3. Baca sumber kebenaran dalam urutan ini sebelum menulis kode:
   - `docs/reviews/power-loss-validation-2026-12.md`, terutama skenario 4 dan deviasi `BACKUP-INTERRUPT-ORPHAN-PLAINTEXT-SNAPSHOT`;
   - `docs/ops/backup-operations-runbook.md`;
   - `docs/decisions/0028-backup-protected-retention-rotation.md` untuk pola owner-approved destructive lifecycle;
   - `src/backup/protected-service.ts`, `src/backup/service.ts`, `src/backup/cli.ts`, `src/backup/retention.ts`, `src/backup/custody.ts`, `src/backup/catalog.ts`, `src/backup/capability-matrix.ts`, `src/lib/local-paths.ts`, `src/server/index.ts`, `src/server/http.ts`;
   - `tests/backup-operator-cli.test.ts`, `tests/backup-operator-protected.test.ts`, `tests/backup-attachment-retention.test.ts`, `tests/backup-production-wiring.test.ts`;
   - harness kill-simulation di `ops/power-loss-validation-2026-12/`.
4. Grounding prompt ini diverifikasi pada HEAD `50faff0b00a796e7c5a18a57c123c1de3f7091f7`. Nomor baris adalah anchor investigasi, bukan kontrak immutable. Saat implementasi mulai, re-check `git rev-parse HEAD` dan perbarui anchor `file:line` bila upstream bergerak.
5. **Tidak ada schema migration baru untuk lane ini.** Jangan mengubah migration historis, `backup_inventory`, `backup_payload_protection`, `backup_catalog_anchors`, `backup_custody_events`, manifest v2, catalog JSONL, key custody, USB rotation, attachment source-store lifecycle, atau semantics `pre_update`/`pre_restore`/drill evidence. Evidence lane ini memakai `audit_events` append-only yang sudah ada. Jika menurutmu audit tidak cukup, stop dan minta keputusan Patrick; jangan menambah tabel diam-diam.
6. **Automatic detection boleh; automatic delete dilarang.** Tidak ada deletion saat startup, tidak ada background sweeper, tidak ada scheduler hook, dan tidak ada auto-delete sebelum backup berikutnya. Penghapusan hanya melalui CLI owner-facing eksplisit, dry-run by default, exact orphan id, dan owner decision reference.
7. Jangan "repair" catalog JSONL, custody chain, audit chain, manifest, signature, inventory, atau backup id. Orphan adalah filesystem residue, bukan backup valid yang boleh di-backfill menjadi inventory.
8. Commit di branch lane; **push dilarang**. Jalankan `npm run verify` sebelum completion.

## BATASAN SCOPE IMPLEMENTATION

Boleh diubah:

- create `src/backup/orphan-reconciliation.ts` sebagai satu modul boundary untuk scan, classification, secure-delete orchestration, dan audit payload;
- optionally create `src/backup/backup-root.ts` bila perlu menyatukan resolver default backup root yang saat ini duplikatif;
- modify `src/backup/protected-service.ts` hanya untuk pre-create orphan guard sebelum file baru ditulis;
- modify `src/backup/cli.ts` untuk command owner-facing baru dan output/exit contract;
- modify `src/server/index.ts` dan, bila benar-benar perlu, `src/server/http.ts` hanya untuk startup detection/warning dan shared backup-root resolution;
- tests backup/CLI/server/harness yang relevan;
- `ops/power-loss-validation-2026-12/` untuk menambah/extend validation harness dan evidence baru tanpa menulis ulang arti evidence historis;
- `docs/ops/backup-operations-runbook.md` dan satu ADR pendek/addendum bila contract CLI/deletion perlu keputusan abadi.

Dilarang:

- menghapus unknown files, menghapus attachment source-store bytes, menyentuh USB copy, atau menghapus file di luar `<backupRoot>/<installationId>`;
- memakai wildcard recursive delete terhadap backup root, installation directory, atau seluruh orphan group tanpa exact-name validation;
- membuka orphan `.sqlite` sebagai database, menjalankan query terhadap isinya, menyalin isinya, atau menampilkan data user; hashing streaming dan overwrite untuk deletion boleh, parsing/copying tidak;
- melakukan bulk execute untuk banyak orphan; execution wajib `--orphan-id` eksplisit;
- menjadikan absence of inventory row sebagai satu-satunya bukti aman tanpa classification catalog/unknown/symlink/race;
- mengubah encryption/signing scheme, catalog anchor format, custody event type, audit redaction, schema migration, permission model yang tidak perlu, atau production restore continuity;
- menambah dependency baru.

## EVIDENCE HEAD — MASALAH NYATA

### 1. Urutan write protected backup saat ini

`createProtectedBackup` menurunkan semua artifact dari satu UUID backup baru dan installation id:

- directory `<backupRoot>/<installationId>` dibuat/di-canonicalize di `src/backup/protected-service.ts:268-277`;
- nama artifact yang mungkin tertinggal adalah `<id>.sqlite`, `<id>.ksbrpkg`, `<id>.manifest.v2.json`, `<id>.sig`, dan `<id>.artifacts` di `src/backup/protected-service.ts:272-277`;
- plaintext snapshot dibuat dulu oleh `createSqliteSnapshotFile` di `src/backup/protected-service.ts:291`;
- snapshot file dibuat kosong exclusive mode `wx` mode `0o600`, diisi via `VACUUM INTO`, lalu dibaca untuk hash di `src/backup/service.ts:90-98`;
- encrypted package, manifest, dan signature ditulis sequential di `src/backup/protected-service.ts:348-350`;
- catalog manifest anchor ditulis **sebelum** inventory/evidence transaction di `src/backup/protected-service.ts:351-363`;
- inventory, payload protection, catalog mirror, custody genesis, dan audit success baru commit dalam satu transaction di `src/backup/protected-service.ts:364-444`;
- cleanup exception kooperatif menghapus `writtenPaths` dan artifact root di `src/backup/protected-service.ts:445-472`, tetapi process kill/power crash tidak menjalankan `catch` itu.

Konsekuensinya ada dua residue class yang berbeda:

1. **Early snapshot/write orphan** — `.sqlite` ada, tetapi package/manifest/signature/catalog/inventory belum commit. Ini yang sudah terbukti.
2. **Late-stage ambiguous residue** — sebagian artifact/catalog mungkin ada sementara inventory belum commit. Window ini belum terbukti oleh harness, tetapi tidak boleh di-delete sebagai orphan sederhana karena bisa menjadi evidence inconsistency yang harus diinvestigasi.

### 2. Bukti kill-simulation

Review mencatat fixture padding 134.217.728 byte dan watcher membunuh proses setelah generated `.sqlite` melewati 8 MiB (`docs/reviews/power-loss-validation-2026-12.md:170-180`). Setelah kill:

- plaintext snapshot orphan berukuran 136.114.176 byte tetap ada (`docs/reviews/power-loss-validation-2026-12.md:174-186`);
- `.ksbrpkg`, manifest, `.sig`, inventory, payload protection, catalog mirror, custody, dan audit create tidak ada (`docs/reviews/power-loss-validation-2026-12.md:180-200`);
- retry `backup create` saat ini exit 0 dan membuat backup baru, artinya implementation sekarang tidak memaksa rekonsiliasi (`docs/reviews/power-loss-validation-2026-12.md:202-207`);
- finding resmi: plaintext orphan tidak punya prosedur deteksi, keputusan, penanganan tanpa membuka/menyalin isi, atau pencatatan cleanup (`docs/reviews/power-loss-validation-2026-12.md:250-259`).

Harness nyata yang harus dipakai ulang:

- fixture backup disposable dan custody/catalog disiapkan di `ops/power-loss-validation-2026-12/run-validation.mjs:166-215`;
- command create di-spawn sebagai proses terpisah dan watcher menunggu trigger file di `ops/power-loss-validation-2026-12/run-validation.mjs:227-246`;
- kill eksternal memakai `taskkill /PID /T /F` atau `SIGKILL` di `ops/power-loss-validation-2026-12/run-validation.mjs:133-144`;
- control-plane counters/integrity dibaca di `ops/power-loss-validation-2026-12/run-validation.mjs:116-130`;
- scenario trigger `.sqlite > 8 MiB` dan `.sig` berada di `ops/power-loss-validation-2026-12/run-validation.mjs:388-401`;
- deviation lama ditulis ketika `plaintextSnapshotOrphans.length > 0` di `ops/power-loss-validation-2026-12/run-validation.mjs:417-422`.

### 3. Constraint evidence/custody yang sudah ada

`backup_custody_events.backup_id` wajib references `backup_inventory(id)` (`src/db/backup-substrate-migration.ts:166-181`), dan `appendBackupCustodyEvent` menolak backup yang tidak ada di inventory (`src/backup/custody.ts`, validation sekitar baris 140). Jadi custody chain backup **secara struktural tidak boleh dipakai** untuk orphan yang memang tidak pernah commit inventory. Jangan memalsukan inventory hanya untuk mendapatkan custody row.

Sebaliknya `audit_events` sudah append-only/immutable melalui trigger (`src/db/schema.ts:380-408`) dan writer membatasi format action di `src/identity/audit.ts:239-243` serta menyimpan payload bounded/hash di `src/identity/audit.ts:311-350`. Ini adalah evidence lane yang sah untuk operational reconciliation orphan.

Capability destructive yang paling dekat sudah ada: `retire_package` adalah local-only owner-only capability. Matrix mendefinisikan capability di `src/backup/capability-matrix.ts:6-9`, memetakan ke `backup.retire` di `src/backup/capability-matrix.ts:35-45`, menandai local-only di `src/backup/capability-matrix.ts:47-53`, dan owner-only di `src/backup/capability-matrix.ts:111-114`. Gunakan capability ini; jangan menambah permission baru kecuali Patrick meminta.

## DESAIN YANG DIPILIH

Pilih desain **deteksi otomatis + rekonsiliasi CLI owner-approved**, bukan cleanup otomatis.

Alasan:

1. Orphan plaintext adalah residue sensitif, tetapi file backup-shaped tanpa inventory juga bisa menjadi satu-satunya evidence late-stage inconsistency. Automatic delete akan menghapus evidence dan melanggar posture fail-closed.
2. Backup availability tetap penting. Startup POS tidak boleh gagal hanya karena backup root tidak dapat dibaca; tetapi backup create berikutnya tidak boleh diam-diam menambah backup baru di atas plaintext residue yang belum direkonsiliasi.
3. Owner sudah mempunyai pola destructive review melalui retention dry-run/execute. CLI orphan reconciliation mengikuti pola itu tanpa menyamakan orphan dengan valid backup package.

End-state yang wajib:

1. Startup server mendeteksi dan memperingatkan orphan/scan failure tanpa menghapus dan tanpa menghentikan POS operational startup.
2. Setiap `createProtectedBackup` melakukan scan fail-closed sebelum plaintext snapshot baru dibuat. Backup create ditolak bila ada orphan candidate yang dapat direkonsiliasi, plaintext-looking unknown, scan unsafe/error, atau ambiguous catalog-evidence orphan.
3. Owner dapat menjalankan scan read-only melalui CLI dan melihat classification exact.
4. Owner dapat mengeksekusi deletion untuk **satu** orphan id yang jelas, dengan `--execute`, `--orphan-id`, dan `--owner-decision-ref`.
5. Deletion adalah exact-name, overwrite+fsync+unlink best effort, lalu verified post-scan. Tidak ada klaim forensic erasure absolut pada SSD/copy-on-write/journaled filesystem.
6. Semua decision/outcome tercatat di immutable audit tanpa path penuh, secret, atau isi database.

## MODUL BARU — `src/backup/orphan-reconciliation.ts`

Buat satu modul dengan interface eksplisit. Jangan menaruh logic filesystem besar di CLI/server.

### Type/interface minimum

```ts
export type BackupOrphanMemberKind =
  | 'sqlite_snapshot'
  | 'sqlite_wal'
  | 'sqlite_shm'
  | 'sqlite_journal'
  | 'encrypted_package'
  | 'manifest_v2'
  | 'manifest_legacy'
  | 'signature'
  | 'artifact_root';

export type BackupOrphanClassification =
  | 'orphan_interrupted_create_candidate'
  | 'referenced_inventory'
  | 'ambiguous_catalog_evidence'
  | 'malformed_backup_shaped_unknown'
  | 'unsafe_path_or_symlink'
  | 'plaintext_like_unknown'
  | 'unknown_nonblocking';

export interface BackupOrphanMember {
  kind: BackupOrphanMemberKind;
  name: string;
  bytes: number;
  sha256: string | null; // null during pure scan; execute may stream-hash exact deletion candidates
}

export interface BackupOrphanGroup {
  orphanId: string; // UUID-shaped artifact prefix; never a backup inventory claim
  classification: BackupOrphanClassification;
  members: BackupOrphanMember[];
  totalBytes: number;
  inventoryLinked: boolean;
  catalogEvidence: 'absent' | 'present' | 'unreadable' | 'not_checked';
  auditEvidence: 'none' | 'approved_not_completed' | 'completed' | 'failed_prior';
  blockingReasons: string[];
}

export interface BackupOrphanScanResult {
  backupRoot: string;
  installationDirectory: string | null;
  scanState: 'clean' | 'findings' | 'scan_failed';
  blockingFindingsCount: number;
  groups: BackupOrphanGroup[];
  unknownEntries: Array<{ name: string; classification: BackupOrphanClassification; bytes: number | null }>;
  scanErrors: string[];
}

export function scanBackupOrphans(db: DatabaseSync, options: {
  backupRoot: string;
  checkCatalog?: boolean;
  now?: Date;
}): BackupOrphanScanResult;

export function reconcileBackupOrphan(db: DatabaseSync, actor: ActorContext, options: {
  backupRoot: string;
  orphanId: string;
  execute: boolean;
  ownerDecisionRef?: string;
  beforeUnlinkForTest?: (path: string, bytes: Buffer) => void;
}): BackupOrphanReconciliationResult;
```

`BackupOrphanReconciliationResult` harus memuat mode dry-run/execute, classification before/after, approval audit id, completion/error audit id, deleted file count/bytes, residual file count/bytes, dan blocking reasons. Jangan expose BigInt mentah ke JSON.

### Scanning rules

1. Resolve installation id dari row `installation_identity` id=1, sama dengan resolver existing di `src/backup/protected-service.ts:123-128` yang dipakai backup creation di `src/backup/protected-service.ts:268-277`. Edge case fresh install: bila row absent (belum pernah ada backup), scan adalah clean hanya bila backup root tidak ada atau tidak punya child entries; bila ada entries yang tidak bisa diatribusikan ke installation manapun, laporkan blocking findings karena artifact tidak dapat diklasifikasikan — jangan pernah menganggapnya clean. Di dalam `createProtectedBackup` sendiri row selalu sudah ada karena resolver dipanggil sebelum guard, jadi guard tidak pernah deadlock pada backup pertama yang legitimate.
2. Validate `backupRoot` memakai primitive local path existing: remote syntax ditolak di `src/lib/local-paths.ts:36-55`, containment/canonicalization di `src/lib/local-paths.ts:101-129`. Jangan mengikuti symlink/junction/reparse.
3. Scan hanya `<backupRoot>/<installationId>` satu level untuk package member names, plus controlled inspection `.artifacts` seperlunya untuk memastikan tidak ada symlink/unknown shape. Jangan pernah traverse ke path lain.
4. Exact recognized names per UUID lowercase:
   - `<uuid>.sqlite`;
   - `<uuid>.sqlite-wal`, `<uuid>.sqlite-shm`, `<uuid>.sqlite-journal`;
   - `<uuid>.ksbrpkg`;
   - `<uuid>.manifest.v2.json`;
   - `<uuid>.sig`;
   - `<uuid>.artifacts` directory;
   - `<uuid>.manifest.json` hanya recognized legacy shape, bukan indikasi boleh delete otomatis.
5. UUID wajib lowercase canonical shape yang sama dengan validasi backup id existing (`src/backup/protected-service.ts` memakai regex lowercase UUID untuk artifact derivation). Uppercase/malformed backup-shaped names masuk `malformed_backup_shaped_unknown` dan blocking bila plaintext-like.
6. Cross-reference inventory berdasarkan **id**, bukan path string. Jika `backup_inventory` punya row id itu, group adalah `referenced_inventory` dan lane ini tidak menyentuhnya; integrity/verify/retention existing yang memiliki lifecycle.
7. Bila tidak ada inventory row:
   - tidak ada catalog evidence dan semua member recognized exact => `orphan_interrupted_create_candidate`;
   - ada catalog anchor manifest/verification untuk id itu di active catalog => `ambiguous_catalog_evidence`, blocking, tidak boleh deletion lane ini;
   - catalog unreadable/malformed => treat as `ambiguous_catalog_evidence` dengan blocking reason, bukan candidate bersih;
   - ada symlink/reparse/non-regular member/unexpected nested entries => `unsafe_path_or_symlink`, blocking;
   - file `*.sqlite*` yang tidak cocok exact UUID atau bukan regular file => `plaintext_like_unknown`, blocking;
   - file non-sqlite yang jelas bukan backup shape, misalnya catatan operator, boleh `unknown_nonblocking` tetapi tetap dilaporkan. Jangan menghapus.
8. `.artifacts` hanya boleh menjadi bagian candidate bila seluruh tree mengikuti exact attachment artifact layout dan tidak mengandung symlink/unknown entry. Layout verified normal adalah `index.json` plus `blobs/<2hex>/<sha256>`; verifier existing memeriksa exact root entries dan prefix/file names di `src/backup/attachment-artifact-provider.ts:382-397`. Karena interrupted artifact copy dapat partial sebelum `index.json` commit, **jika manifest/index tidak cukup untuk membuktikan exact expected blob set, block deletion artifact directory**. Untuk lane ini aman dan sempit: orphan dengan `.artifacts` non-empty tanpa manifest valid yang parseable dan artifact index valid adalah `malformed_backup_shaped_unknown`, bukan deletable candidate. Owner investigator harus menangani lane terpisah bila kasus nyata muncul.
9. Scan tidak menghash plaintext besar dan tidak membuka database. Hash hanya dilakukan pada execute path untuk file yang memang akan dihapus.
10. Query audit evidence untuk orphan id dari `audit_events` action `backup.orphan_reconcile_approved` dan `backup.orphan_reconciled`, objectType `backup_orphan`, objectId orphan id. Ini read-only metadata, bukan parsing payload besar.

### Blocking policy untuk pre-create guard

Dalam `createProtectedBackup`, panggil scan setelah lane schema validation dan sebelum `createSqliteSnapshotFile` di titik sekitar `src/backup/protected-service.ts:287-291`. Scan harus read-only dan tidak menulis audit pada setiap backup create.

Fail dengan `BackupError` code `backup_orphan_reconciliation_required` bila salah satu ada:

- `orphan_interrupted_create_candidate`;
- `ambiguous_catalog_evidence`;
- `plaintext_like_unknown`;
- `unsafe_path_or_symlink`;
- scan error/backup root tidak bisa di-scan.

`referenced_inventory` dan `unknown_nonblocking` tidak memblokir create. Rationale: backup baru tetap penting walaupun package lama corrupt/incomplete; tetapi plaintext residue unreferenced atau ketidakpastian evidence harus diselesaikan dulu.

### Startup detection

Di `src/server/index.ts`, setelah runtime/control-plane siap dan sebelum `server.listen` (anchor startup saat ini `src/server/index.ts:9-15`, backup dependency load `src/server/index.ts:32-40`, server creation `src/server/index.ts:42-45`):

1. jalankan scan read-only terhadap backup root yang sama dengan endpoint backup. Saat ini resolver default duplikatif: server memakai `process.env.KASIR_BACKUP_ROOT ?? join(process.cwd(), 'artifacts', 'backups')` di `src/server/http.ts:472-473` dan CLI memakai fallback sama di `src/backup/cli.ts:309-311`. Buat helper shared bila perlu agar tidak drift;
2. bila scan clean, tidak ada output noise;
3. bila findings/scan failure, tulis satu `console.error` Bahasa Indonesia ringkas yang menyebut jumlah blocking findings dan command exact `node src/backup/cli.ts orphan-reconcile ...`; jangan mencetak daftar path sensitif panjang;
4. append satu audit `backup.orphan_detected` outcome `error` dengan actor `null` atau service/system representation yang valid, counts dan fingerprint scan bounded; kegagalan audit startup tidak boleh mematikan POS, tetapi harus log error. Startup detection bersifat advisory; pre-create guard tetap enforcement;
5. jangan scan dalam `prepareApplicationRuntime` karena runtime dipakai CLI/tests dan tidak tahu backup root operator. Integrasi milik server startup.

## CLI OWNER-FACING — `orphan-reconcile`

Tambahkan command tunggal, dry-run by default. Jangan membuat command terpisah yang membingungkan owner.

### Form command

Scan/dry-run:

```powershell
node src/backup/cli.ts orphan-reconcile --db $Db --username $BackupUser --backup-root $BackupRoot
```

Execute satu orphan yang jelas:

```powershell
node src/backup/cli.ts orphan-reconcile --db $Db --username $BackupUser --backup-root $BackupRoot --orphan-id <uuid> --owner-decision-ref "KEPUTUSAN-OWNER-ORPHAN-YYYYMMDD" --execute
```

Rules parser/authorization:

- extend `BackupCliCommand`, `COMMANDS`, usage error, dan parser di `src/backup/cli.ts:19-49` serta VALUE_OPTIONS dengan `--orphan-id`; `--owner-decision-ref` sudah ada di parser/values `src/backup/cli.ts:90-108`;
- `--orphan-id` dan `--owner-decision-ref` wajib hanya untuk `--execute`; dry-run boleh scan semua;
- `--execute` tanpa exact `--orphan-id` adalah usage error; tidak ada bulk execution;
- secret tetap hanya environment variable, mengikuti rejection di `src/backup/cli.ts:47-50` dan auth flow `src/backup/cli.ts:185-191`;
- gunakan `assertBackupCapability(..., 'retire_package')` sehingga owner-only/local-only destructive semantics existing berlaku;
- command ini tidak memerlukan signer atau recovery private key. Jangan memaksa key custody protected backup untuk scan/reconcile filesystem orphan; key custody tetap dibutuhkan create/verify/drill.

### Output JSON contract

Semua outcome owner-facing harus machine-readable dalam satu envelope stabil:

```ts
{
  orphanReconciliation: {
    mode: 'scan' | 'execute';
    executeRequested: boolean;
    executed: boolean;
    backupRoot: string;
    installationDirectory: string | null;
    scanState: 'clean' | 'findings' | 'scan_failed';
    blockingFindingsCount: number;
    groups: BackupOrphanGroup[];
    target: null | {
      orphanId: string;
      classification: BackupOrphanClassification;
      action: 'dry_run_would_delete' | 'deleted_and_verified' | 'completion_evidence_written' | 'blocked';
      approvalAuditId: number | null;
      completionAuditId: number | null;
      auditWriteStatus: 'written' | 'write_failed' | 'not_attempted';
      deletedFileCount: number;
      deletedBytes: number;
      overwrittenBytes: number;
      residualFileCount: number;
      residualBytes: number;
      blockingReasons: string[];
    };
    operatorNextAction: string;
  };
  operationalStatus: Record<string, unknown>;
}
```

Exit contract di `backupCliExitCode` (`src/backup/cli.ts:364-373` saat ini):

- scan clean atau execute `deleted_and_verified`/`completion_evidence_written` => `0`;
- scan menemukan blocking findings atau target blocked/residual => `1`;
- parser/auth/unexpected thrown error tetap mengikuti top-level catch menjadi `2` (`src/backup/cli.ts:420-427`).

Jangan mengubah exit semantics command lain.

## AUDIT STATE MACHINE TANPA SCHEMA BARU

Gunakan dua action append-only. Nama valid menurut pattern action di `src/identity/audit.ts:239-243`.

1. `backup.orphan_reconcile_approved` — ditulis **sebelum** deletion dimulai, outcome `success`, objectType `backup_orphan`, objectId orphan id. Payload after berisi owner decision ref, classification, file count, total bytes, member kinds/counts, SHA-256 streaming untuk plaintext/member deletion candidates, group fingerprint canonical hash, dan deletion posture. Ini evidence keputusan, bukan klaim deletion selesai.
2. `backup.orphan_reconciled` — ditulis setelah deletion + post-scan, outcome `success` bila verified clean atau `error` bila deletion incomplete/gagal. Payload berisi deleted count/bytes, overwritten bytes, residual count/bytes, post classification, approval audit id, dan reason bounded bila error.

Payload constraints:

- audit normalization membatasi string/depth/breadth/serialized bytes di `src/identity/audit.ts:46-53` dan redaction sensitive keys di `src/identity/audit.ts:77-80`, jadi payload harus kecil;
- jangan simpan absolute path. Simpan orphan id, member kind/name suffix, counts, bytes, sha256 file, group fingerprint, decision ref;
- jangan simpan isi SQLite, page data, table names dari orphan, recovery/signing key material, password, device secret, atau catalog content;
- bila audit write gagal, jangan menyembunyikan kegagalan. Jika approval audit tidak dapat ditulis, jangan delete apapun. Jika completion audit gagal setelah deletion, kembalikan structured error/exit sesuai boundary dan log bahwa evidence completion gap memerlukan operator attention; jangan mencoba rollback destructive.

Crash/idempotency semantics:

- crash setelah approval tetapi sebelum/dalam deletion: orphan masih terdeteksi; scan menandai `auditEvidence='approved_not_completed'`; execute ulang boleh melanjutkan hanya bila fresh fingerprint sama persis dengan approval payload yang dipilih. Jika fingerprint berubah, block sebagai tamper/evidence changed dan minta approval baru/investigation;
- crash setelah semua bytes hilang tetapi sebelum completion audit: scan dapat melihat approved-not-completed walaupun group absent; execute ulang dengan orphan id yang sama menjadi `completion_evidence_written` setelah verify absence exact members. Ini menutup evidence tanpa mengarang deletion ulang;
- completion success lalu file dengan exact nama muncul lagi: scan harus classify tamper-like `plaintext_like_unknown`/blocking investigation, bukan delete otomatis, karena file baru bukan artifact yang sama;
- duplicate approval events boleh ada karena audit append-only; jangan update/delete audit lama.

## SECURE-DELETE ALGORITHM — BEST EFFORT YANG JUJUR

Implementasikan helper internal, misalnya `secureDeleteFileBestEffort(path)`:

1. `lstat` exact path; harus regular file, bukan symlink/reparse;
2. catat size; stream SHA-256 sekali untuk evidence sebelum overwrite tanpa membuka SQLite/parsing;
3. buka `r+` dan overwrite seluruh length tepat satu pass memakai chunk tetap (misalnya 1 MiB zero-filled buffer); jangan allocate seluruh file 136MB+ ke memory;
4. `fsync` file handle, close, `unlink` exact path, lalu best-effort fsync parent directory bila platform/API mengizinkan; failure directory fsync harus tercatat sebagai warning, bukan diam-diam;
5. untuk empty file, tetap unlink exact path;
6. sidecars `.sqlite-wal/.sqlite-shm/.sqlite-journal`, manifest/signature/package partial yang recognized di orphan group ikut dihapus exact. Untuk non-plaintext package parts overwrite tidak wajib karena encrypted/manifest/signature bukan plaintext database, tetapi exact unlink tetap dilakukan; overwrite wajib untuk `.sqlite` dan volatile sidecars karena dapat memuat plaintext pages;
7. `.artifacts` hanya dapat masuk deletion bila exact expected layout terbukti seperti di scanning rules; otherwise block seluruh execution agar tidak setengah membersihkan group yang ambiguous;
8. setelah semua target selesai, scan ulang exact group. Execution hanya success bila semua exact members absent dan tidak ada residual sidecar/temp file recognized;
9. jangan pernah `rmSync` recursive pada installation directory atau group root. Recursive removal hanya boleh untuk `.artifacts` yang sudah exact-validated, dan tetap setelah per-file secure deletion/validation. Unknown nested entry membuat execution blocked, bukan terhapus.

Label posture dalam output/runbook/audit harus jujur: `overwrite_zero_fsync_unlink_best_effort_not_forensic_guarantee`. Overwrite satu pass adalah mitigasi operasional, bukan janji forensic erasure pada SSD wear-leveling, copy-on-write filesystem, shadow copy, journal, atau backup image OS yang sudah dibuat sebelumnya.

## INTEGRASI PRE-CREATE GUARD

Ubah `createProtectedBackup` seminimal mungkin:

- setelah backup root/installation directory dan lane classification valid tetapi sebelum `writtenPaths`/snapshot write dimulai, panggil `scanBackupOrphans(db, { backupRoot: options.backupRoot, checkCatalog: true })`;
- throw `BackupError('backup_orphan_reconciliation_required', ...)` bila blocking policy di atas terpenuhi;
- error message boleh menyebut command remediation dan count, tetapi tidak menulis daftar semua path atau isi file;
- jangan scan dua kali dengan semantics berbeda di CLI create/server endpoint. Karena guard berada di service, CLI `create` (`src/backup/cli.ts:307-315`), endpoint HTTP (`src/server/http.ts:513-519`), dan drill/internal callers semuanya menerima invariant yang sama;
- jangan memblokir drill fixture yang memang intentionally menciptakan interrupted orphan jika drill harness membutuhkan exception. Harness validation dapat memakai explicit temp backup root dan kemudian mereconcile; implementation production service tidak boleh menyediakan bypass public.

## TEST PLAN WAJIB (TDD)

Ikuti red-green-refactor. Tulis failing test sebelum implementation untuk tiap task. Gunakan fixture existing; jangan menambah dependency.

### Task 1 — Scanner classification

Files:

- Test: `tests/backup-orphan-reconciliation.test.ts`
- Create: `src/backup/orphan-reconciliation.ts`

Test cases minimum:

1. valid protected backup yang ada di inventory diklasifikasi `referenced_inventory` dan tidak blocking;
2. `<uuid>.sqlite` tanpa inventory/catalog menjadi `orphan_interrupted_create_candidate` dan blocking;
3. sidecars `<uuid>.sqlite-wal/.shm/.journal` terikat ke group yang sama dan tidak menjadi unknown terpisah;
4. partial `.ksbrpkg/.manifest.v2.json/.sig` tanpa inventory tetap exact recognized members; deletion eligibility mengikuti catalog absence + no unknown;
5. `.sqlite` malformed/non-UUID atau `notes.sqlite` menjadi `plaintext_like_unknown` blocking dan tidak pernah delete;
6. file operator non-sqlite menjadi `unknown_nonblocking` dan tetap ada setelah execution;
7. symlink/junction/reparse atau non-regular member menjadi `unsafe_path_or_symlink` blocking; scan tidak follows;
8. catalog JSONL yang memuat anchor untuk id tanpa inventory menjadi `ambiguous_catalog_evidence`; malformed/unreadable catalog juga blocking;
9. audit approved-not-completed dan completed terbaca sebagai `auditEvidence` yang benar;
10. backup root missing berarti clean/no installation directory untuk scan manual, tetapi scan error pada existing root yang tidak bisa dibaca tetap blocking.

### Task 2 — Owner-approved reconcile + secure deletion

Files same plus audit helpers.

Test cases minimum:

1. dry-run tidak menghapus file dan tidak menulis approval/completion audit;
2. execution non-owner/denied throws permission denied sesuai pola capability existing dan tidak menghapus;
3. execution tanpa owner decision ref/invalid decision ref ditolak sebelum deletion;
4. execution candidate kecil menghapus exact `.sqlite` + sidecars + partial protected members, membuat approval dan completion audit, post-scan clean;
5. injected `beforeUnlinkForTest` membuktikan file berukuran 1 MiB+37 sudah overwritten zero sebelum unlink dan tidak ada whole-file allocation requirement;
6. unknown file di directory yang sama tetap ada byte-identical;
7. symlink/unknown nested artifact/ambiguous catalog evidence mem-block execution dan tidak ada file yang hilang;
8. fingerprint race: file berubah antara scan dan execute => blocked, tidak delete;
9. crash simulation setelah approval sebelum deletion: file masih ada, scan `approved_not_completed`, rerun dengan fingerprint sama berhasil;
10. crash simulation setelah unlink sebelum completion: group absent tetapi scan melaporkan approved-not-completed; rerun menjadi `completion_evidence_written` dan menulis completion audit tanpa mengklaim deletion baru;
11. completion audit write failure divisualisasikan sebagai evidence gap, tidak rollback destructive dan tidak silent success;
12. payload audit tidak memuat absolute path/secret/database content; cukup orphan id, counts, bytes, hashes, owner decision ref, posture.

### Task 3 — CLI parser/output/exit

Files:

- Modify `src/backup/cli.ts`
- Test: extend `tests/backup-operator-cli.test.ts`

Ikuti pola parser existing di `tests/backup-operator-cli.test.ts:42-52` dan authenticated owner flow di `tests/backup-operator-cli.test.ts:129-162`.

Test cases:

1. parser accepts `orphan-reconcile` scan defaults `execute=false`;
2. parser rejects `--execute` tanpa `--orphan-id` atau `--owner-decision-ref`;
3. parser tetap rejects secret args;
4. scan output envelope stable dan exit `0` clean / `1` findings;
5. execute output `deleted_and_verified`, exit `0`; blocked/residual exit `1`;
6. cashier/non-owner ditolak;
7. command tidak memerlukan signer dependency dan tidak memuat private key;
8. JSON serializable: tidak ada BigInt, circular object, atau Buffer mentah.

### Task 4 — Pre-create guard dan startup detection

Files:

- Modify `src/backup/protected-service.ts`
- Modify `src/server/index.ts` dan optional shared root helper
- Tests: extend `tests/backup-operator-protected.test.ts` dan `tests/backup-production-wiring.test.ts` atau buat focused test baru

Test cases:

1. `createProtectedBackup` dengan orphan candidate gagal `backup_orphan_reconciliation_required` sebelum snapshot baru dibuat; file orphan tetap ada;
2. setelah CLI/service reconcile, `createProtectedBackup` pass;
3. valid referenced backup/inventory artifact tidak memblokir create;
4. unknown non-sqlite nonblocking tidak memblokir create;
5. ambiguous catalog evidence memblokir create;
6. server startup dengan findings menulis warning tetapi tidak mencegah listen; tidak ada file deletion;
7. startup scan failure juga hanya warning/audit advisory, sedangkan backup create tetap fail-closed;
8. startup warning tidak mencetak absolute path list panjang atau secret.

### Task 5 — Kill-simulation harness evidence

Files:

- Extend `ops/power-loss-validation-2026-12/run-validation.mjs` atau tambahkan companion runner di directory yang sama yang reuse fixture/termination logic;
- tests/harness artifacts baru di `ops/power-loss-validation-2026-12/`; jangan mengubah arti evidence lama.

Skenario minimum:

1. Jalankan interrupted backup early snapshot seperti existing watcher `.sqlite > 8 MiB`.
2. Setelah kill, assert orphan plaintext terlihat dan control-plane counters tetap zero/integrity ok seperti assertions existing.
3. Jalankan `orphan-reconcile` scan: assert JSON classify `orphan_interrupted_create_candidate` dan exit findings.
4. Jalankan `backup create` sebelum reconcile: assert fail dengan `backup_orphan_reconciliation_required`; ini menggantikan ekspektasi lama bahwa retry langsung pass.
5. Jalankan `orphan-reconcile --execute` untuk exact orphan id dengan owner decision ref disposable. Assert exact orphan `.sqlite` dan sidecars hilang, audit approval/completion ada, unknown sentinel file tetap ada, dan tidak ada data secret di transcript/evidence.
6. Jalankan `backup create` lagi: assert exit 0 dan backup baru valid.
7. Tambahkan negative case unknown `.sqlite` malformed: scan melaporkan blocking tetapi execute exact orphan id tidak menghapus unknown file.
8. Race/crash unit-level evidence tidak perlu full OS kill; gunakan unit tests. Harness OS-level cukup membuktikan end-to-end owner recovery.
9. Evidence baru harus menjaga scrub rahasia seperti `scrub()` existing di `ops/power-loss-validation-2026-12/run-validation.mjs:60-64` dan disposable root cleanup di sekitar `:446-448`.

## DOKUMENTASI OPERATOR WAJIB

Update `docs/ops/backup-operations-runbook.md` setelah implementation stabil:

1. Tambahkan bagian baru dekat failure/retention procedures, bukan mengubah checklist harian menjadi rumit.
2. Jelaskan dalam bahasa owner non-teknis:
   - orphan plaintext adalah sisa file database backup yang tidak tercatat karena listrik/proses mati di tengah backup;
   - jangan membuka, copy, rename, atau menghapus manual lewat Explorer;
   - jalankan scan exact command;
   - bila scan mengatakan candidate jelas, owner dapat menjalankan execute exact id dengan decision ref tertulis;
   - bila output mengatakan catalog evidence/unknown/symlink/tamper, STOP dan eskalasi; jangan paksa;
   - deletion adalah best-effort overwrite+unlink, bukan janji forensic erasure terhadap SSD/shadow copy/image OS lama.
3. Tambahkan command scan/execute exact ke cheat sheet.
4. Update source technical references di bagian akhir runbook.
5. Bila owner decision diperlukan untuk contract exit/deletion, tulis ADR pendek atau addendum keputusan. Jangan mengedit decision lama seolah-olah keputusan sudah ada.

## URUTAN IMPLEMENTASI YANG HARUS DIIKUTI

1. **Scanner read-only** dengan tests classification. Commit.
2. **Secure deletion + audit state machine** dengan tests tempdir dan crash hooks. Commit.
3. **CLI command + output/exit** dengan tests parser/auth/integration. Commit.
4. **Pre-create guard + startup advisory** dengan integration tests. Commit.
5. **Harness power-loss extension + runbook/ADR** dengan evidence regenerated. Commit.
6. `npm run verify` full. Jika ada flake, dokumentasikan exact test, rerun isolated dan full run sesuai evidence; jangan menurunkan threshold atau menghapus test.

## ACCEPTANCE CRITERIA

- Orphan plaintext yang terbukti pada kill-simulation tidak lagi bisa bertahan tanpa detection owner-facing.
- `backup create` berikutnya fail-closed sampai orphan jelas direkonsiliasi atau masalah ditandai ambiguous/unknown untuk investigation.
- Owner dapat menghapus satu orphan jelas melalui CLI exact tanpa membuka/menyalin isi database.
- Deletion tidak menyentuh unknown files, valid inventory backups, USB copies, attachment source-store, atau path di luar containment.
- Audit append-only memuat approval dan outcome completion/error tanpa secret/absolute path/content.
- Startup memberi warning advisory tetapi tidak auto-delete dan tidak menghentikan POS.
- Harness existing membuktikan sequence kill -> scan -> create blocked -> owner reconcile -> orphan gone -> create pass.
- `npm run verify` pass.
- Tidak ada push.
