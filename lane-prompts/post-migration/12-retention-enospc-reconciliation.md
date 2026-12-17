Kamu lane `post-migration-retention-enospc-reconciliation`. Repo kasir-sendiri, base `origin/main`. Baca `AGENTS.md`; TDD red-green-refactor, implementation serial, `npm run verify`; commit di branch, dilarang push. Lane ini menutup temuan audit `RETENTION-ENOSPC-NO-CLI-RECONCILIATION` dengan mengekspos recovery incomplete backup retention kepada owner melalui CLI resmi, plus preflight disk-space yang mencegah rotation baru dimulai saat evidence/metadata bahkan tidak bisa ditulis.

## PRECONDITION KERAS

1. Migrasi produksi exact-money sudah final, smoke pasca-migrasi hijau, dan lane post-migration 01-10 yang menjadi dependency runtime/catalog/backup sudah selesai atau secara eksplisit dinyatakan tidak menghalangi lane ini oleh Patrick. Lane `post-migration/11` sekarang ada dan merupakan hotfix pre-migration blocker yang harus selesai atau ter-disposition sebelum production migration final. Lane 12 tidak menduplikasi atau menutup lane 11; bila lane 11 masih open saat precondition migration final dicek, STOP dan minta sequencing/owner decision. Dependency lane 12 terhadap lane 11 bersifat indirect melalui precondition migration final, bukan reuse implementation.
2. Baca dan jadikan sumber kebenaran, dalam urutan ini:
   - `docs/reviews/backup-retention-validation-2026-12.md`, terutama skenario 5 dan temuan `RETENTION-ENOSPC-NO-CLI-RECONCILIATION`;
   - `docs/decisions/0028-backup-protected-retention-rotation.md`;
   - `docs/ops/backup-operations-runbook.md`;
   - `src/backup/retention.ts`, `src/backup/retention-policy.ts`, `src/backup/cli.ts`, `src/backup/custody.ts`, `src/backup/protected-service.ts`, `src/backup/capability-matrix.ts`;
   - `tests/backup-attachment-retention.test.ts`, `tests/backup-retention-policy.test.ts`, `tests/backup-operator-cli.test.ts`;
   - harness ENOSPC existing di `ops/backup-retention-validation-2026-12/`.
3. Grounding prompt ini diverifikasi pada HEAD `748586d6c42868c5ba478ea02358ccbc11a1ce26`. Nomor baris di bawah adalah anchor investigasi, bukan kontrak immutable; jika merge lain menggeser baris, pakai nama fungsi dan isi sebagai anchor lalu re-verify `file:line` sebelum implementasi.
4. Jangan mengubah schema migration historis, format custody chain, format manifest v2, format catalog anchor, key custody, USB rotation, attachment source-store lifecycle, atau semantics `pre_update`/`pre_restore`/drill evidence. Tidak ada schema migration baru untuk lane ini.
5. Jangan memperbaiki atau “membersihkan” catalog JSONL yang corrupt/partial. Lane ini hanya recovery retirement filesystem evidence. Catalog inconsistency adalah operator investigation terpisah.
6. Jangan menambahkan background reconciliation, scheduler hook, startup hook, atau auto-delete saat boot. Recovery harus owner-initiated dan explicit.
7. Owner decision yang harus dicatat dalam commit/PR lane implementasi: bentuk CLI di bawah adalah owner-facing recovery surface baru. Jika Patrick ingin nama command atau exit-code berbeda, hentikan dan minta keputusan; jangan mengubah contract diam-diam setelah review dimulai.

## BATASAN SCOPE

Boleh diubah:

- `src/backup/retention.ts` untuk read-only inspection/scan helpers dan orchestration recovery yang memakai primitive existing;
- `src/backup/retention-policy.ts` hanya untuk integrasi preflight execution rotation;
- `src/backup/cli.ts` untuk command/parser/output owner-facing;
- bila benar-benar perlu, satu helper internal kecil di `src/backup/` atau `src/lib/` untuk free-space probe; jangan mengubah semantic `scripts/ops/preflight-check.ts` migrasi;
- tests backup/CLI/retention/ops yang relevan;
- `ops/backup-retention-validation-2026-12/` hanya untuk memperluas harness fault-injection, bukan mengubah arti evidence lama;
- `docs/ops/backup-operations-runbook.md` dan satu ADR pendek/addendum hanya bila contract CLI/preflight baru memang perlu keputusan abadi.

Dilarang:

- menghapus unknown files, menghapus attachment source-store bytes, atau menyentuh USB copy;
- memakai string/path heuristic selain exact package member names yang diturunkan dari manifest;
- melakukan bulk execute reconciliation tanpa `--backup-id` eksplisit;
- menjadikan inventory `superseded` sebagai satu-satunya bukti boleh hapus; terminal custody `retirement_executed` dan chain valid tetap wajib;
- “repair” custody chain, audit chain, catalog anchor chain, manifest, signature, atau backup inventory secara manual;
- memperluas lane menjadi redesign attachment lifecycle, scheduler, restore drill, atau copy/export off-device.

## EVIDENCE HEAD — APA YANG TERJADI SAAT ENOSPC MID-OPERATION

### 1. Urutan execution retention saat ini

`executeBackupRetentionRotation` di `src/backup/retention-policy.ts` sekitar 368-466 memproses kandidat satu per satu. Pada mode execute, bila CLI memasok `verifyBackup`, successor dan candidate diverifikasi fresh terlebih dahulu; kemudian `retireBackupPackage` dipanggil. Loop hanya menangani `backup_retention_blocked` dan `backup_already_retired` sebagai per-candidate result; error `backup_retirement_incomplete` dilempar ulang sekitar 452-455 dan menghentikan seluruh rotation.

`retireBackupPackage` di `src/backup/retention.ts` sekitar 609-720 melakukan urutan evidence-first:

1. owner/capability `retire_package`, reason bounded, eligibility, hold, successor safety, dan complete package measurement dievaluasi;
2. dalam satu `BEGIN IMMEDIATE` retention transaction sekitar 682-710:
   - append terminal custody event `retirement_executed`;
   - jalankan final pre-commit invariant bila disediakan test;
   - update `backup_inventory.status` menjadi `superseded`;
   - tulis audit success `backup.package_retired`;
   - commit;
3. hanya setelah commit itu, `removeRetiredPackageBytes` dipanggil di sekitar 711.

`removeRetiredPackageBytes` sekitar 502-535 memakai staging deterministic `<packageDirectory>/<backupId>.retirement-pending`, memindahkan exact package member names dari manifest:

- `<backupId>.sqlite`;
- `<backupId>.ksbrpkg`;
- `<backupId>.manifest.v2.json`;
- `<backupId>.sig`;
- `<backupId>.artifacts` hanya untuk coverage `database_plus_external_bytes`.

Ini rename/move metadata dalam directory yang sama, bukan copy payload. Unknown entries tidak pernah dihapus.

### 2. State yang tertinggal pada fault harness yang sudah divalidasi

Harness `ops/backup-retention-validation-2026-12/` menyetel `KASIR_ENOSPC_TARGET='.retirement-pending'` sehingga filesystem wrapper melempar ENOSPC saat implementation mencoba membuat staging directory. Pada skenario validated ini, terminal evidence sudah commit tetapi belum ada package byte yang dipindahkan.

State persis setelah failure:

- database:
  - `backup_inventory.status='superseded'` untuk candidate;
  - satu terminal custody event `retirement_executed` ada dan chain tetap valid;
  - audit success `backup.package_retired` ada;
  - row inventory, manifest JSON/hash, payload protection metadata, verification history, dan authenticity status tidak dihapus;
  - karena evidence DB transaction atomic, tidak ada “setengah custody” atau “inventory superseded tanpa terminal custody” yang dihasilkan oleh failure post-commit ini;
- filesystem backup package:
  - semua exact package members masih berada di live location;
  - `<backupId>.retirement-pending` tidak ada pada kasus mkdir gagal;
  - plaintext snapshot, encrypted payload, manifest, signature, dan artifact directory bila ada tetap utuh;
- manifest/signature/package bytes: tidak berubah; reconciliation tidak boleh mengubahnya;
- custody/audit: terminal evidence sengaja mendahului byte deletion dan tidak boleh dianggap corruption;
- CLI/operator observability:
  - karena `backup_retirement_incomplete` dilempar ulang, rotation result JSON normal tidak pernah ditulis;
  - top-level CLI catch saat ini mencetak error teknis dan memakai exit code `2`; tidak ada structured recovery next-action;
  - loop rotation berhenti, sehingga kandidat berikutnya tidak diproses;
  - error tidak memuat backup id secara machine-readable, walaupun terminal custody event di database memuat backup id.

Jika ENOSPC terjadi lebih lambat selama rename/remove, variasi residual yang legal adalah sebagian member masih live, sebagian member sudah di bawah staging, staging berisi exact members saja, atau staging sudah kosong tetapi belum terhapus. Semuanya tetap recoverable selama tidak ada unknown entry, staging path real-contained, tidak ada member yang simultan live+staged, dan custody chain valid.

### 3. ENOSPC windows lain yang harus dibedakan dan tidak boleh disamakan

1. **ENOSPC sebelum terminal custody transaction commit.** Tidak ada byte cleanup yang dimulai karena cleanup hanya dipanggil setelah commit. Logical DB state rollback bersih; package tetap live; tidak perlu reconciliation. Operator cukup membebaskan ruang lalu menjalankan retention lagi.
2. **ENOSPC selama fresh verification.** `finalizeVerification` di `src/backup/protected-service.ts` sekitar 1159-1175 menulis catalog verification anchor sebelum transaction evidence DB. `appendBackupCatalogAnchor` di `src/backup/catalog.ts` sekitar 274-281 append+fsync+reread. Jika append gagal, verification throw sebelum evidence DB transaction. Jika append berhasil tetapi write DB gagal, mungkin ada catalog anchor tanpa mirror DB. Ini bukan incomplete retirement, tidak ada terminal custody retirement, dan package bytes tidak boleh dihapus oleh lane ini. Jangan auto-repair; laporkan sebagai operator investigation terpisah.
3. **ENOSPC dalam terminal custody transaction.** Transaction atomic rollback; tidak ada terminal evidence, inventory tidak menjadi `superseded`, bytes tidak bergerak. Retry setelah ruang tersedia adalah recovery yang benar.
4. **ENOSPC setelah terminal custody commit.** Inilah scope lane: inventory `superseded`, terminal custody/audit durable, cleanup filesystem incomplete dan recoverable.

Harness existing baru memvalidasi window 4 pada titik mkdir staging. Ia belum memvalidasi partial rename, partial `rmSync`, catalog-anchor write failure, atau DB-write ENOSPC. Jangan mengklaim windows lain sudah terbukti kecuali lane implementasi menambah harness/test dan evidence baru.

### 4. Primitive existing yang harus dipakai, bukan ditiru

`reconcileBackupPackageRetirement` di `src/backup/retention.ts` sekitar 544-594 sudah mengimplementasikan recovery inti:

- capability `retire_package` owner-only;
- custody chain harus valid;
- inventory `superseded` tanpa terminal `retirement_executed` ditolak;
- dengan terminal evidence: exact live members dipindah ke staging deterministic lalu cleanup diselesaikan, action `completed_cleanup` — primitive mengembalikan action ini bahkan bila exact bytes ternyata sudah bersih, sehingga idempotent no-op harus diputuskan oleh scan/orchestration sebelum memanggil primitive;
- tanpa terminal evidence: exact pre-evidence staged bytes dikembalikan ke live location bila aman, action `rolled_back_incomplete_staging`;
- tanpa terminal evidence dan tanpa staging: action `none`;
- unknown staging entries, unsafe staging path, ambiguous live+staged member, broken custody chain, atau package directory invalid => fail-closed; unknown files tidak pernah dihapus.

`tests/backup-attachment-retention.test.ts` sudah membuktikan cleanup post-evidence, rollback pre-evidence, unknown file preservation, dan broken custody fail-closed pada level primitive. Gap-nya bukan primitive, melainkan tidak ada CLI/runbook owner-facing. Jangan menulis ulang state machine ini di CLI.

## DESAIN CLI YANG DIPUTUSKAN

Tambahkan command baru:

```powershell
# scan seluruh inventory; dry-run default
node src/backup/cli.ts retention-reconcile --username owner --reason "post-ENOSPC recovery review"

# scan satu backup
node src/backup/cli.ts retention-reconcile --username owner --backup-id <uuid> --reason "post-ENOSPC recovery review"

# execute recovery untuk tepat satu backup; wajib explicit
node src/backup/cli.ts retention-reconcile --username owner --backup-id <uuid> --reason "owner approves completing retention cleanup" --execute
```

Contract wajib:

1. `retention-reconcile` masuk union `BackupCliCommand` dan parser existing; reuse `--backup-id`, `--reason`, dan `--execute`. Jangan menambah secret argument. `--reason` tetap required agar parser shape konsisten dengan retention dan setiap recovery punya owner reference bounded/non-secret.
2. Dry-run adalah default. Tanpa `--backup-id`, dry-run scan seluruh `backup_inventory` dan tidak memindahkan/menghapus filesystem byte. Dengan `--backup-id`, scan hanya backup itu.
3. `--execute` **wajib** disertai `--backup-id`. Tidak ada bulk execute pada v1, bahkan jika scan menemukan banyak residual. Operator harus memilih satu backup id secara sadar.
4. Authorization dipisah eksplisit: scan/inspection memerlukan capability `read_metadata` (`backup.read`) karena output dapat mengungkap storage paths dan recovery posture, sama seperti `listBackups`; execute memerlukan capability `retire_package` (`backup.retire`) yang tetap owner-only melalui primitive. Jangan melemahkan execute menjadi read role, dan jangan membuat scan lebih kuat daripada read-only inspection.
5. Command ini tidak memerlukan signer, catalog file, owner recovery private key, protected backup key-custody dependency, atau fresh protected verification. Ia tetap memakai login CLI existing: password operator dan device-secret authentication env wajib karena semua backup CLI command melakukan `loginWithPassword`/`resolveSession`. Karena backup key dependency tidak dipakai, `executeBackupCli` harus memperlakukan command ini seperti command yang tidak membutuhkan protected dependencies dan tidak menjalankan `loadProductionBackupOperatorDependencies` untuknya; jangan memunculkan warning key-custody-unavailable yang tidak relevan. Alasannya: terminal `retirement_executed` adalah lifecycle decision yang sudah commit; reconciliation hanya menuntaskan/rollback filesystem consequence. Ia tidak membuat decision retention baru.
6. Command tidak boleh menjalankan verification, restore drill, atau copy verification. Itu surface lain.
7. Output harus selalu structured JSON pada stdout untuk expected operational outcomes. Expected refused/blocked/fail-closed states tidak boleh berakhir sebagai stderr raw stack/error tanpa JSON. Unexpected programmer/system error boleh tetap memakai top-level exit `2`.
8. Exit code:
   - dry-run scan: `0` bila tidak ada incomplete/operator-investigation state; `1` bila ada state yang membutuhkan recovery/investigation;
   - execute: `0` hanya bila recovery selesai dan post-scan target `clean` dengan invariant sesuai action — `completed_cleanup` berarti exact package bytes/staging hilang, sedangkan `rolled_back_incomplete_staging` berarti staging hilang dan exact staged bytes kembali live; `none` berarti memang tidak ada residual sejak awal. Exit `1` untuk expected blocked/refused/fail-closed atau post-scan masih incomplete; `2` untuk parser/auth/unexpected system failure melalui top-level handler existing;
   - JSON tetap source of truth seperti runbook, tetapi nonzero dry-run penting agar operational automation tidak diam-diam melewatkan incomplete retirement.
9. Audit:
   - scan menulis audit action `backup.retirement_reconciliation_scan` outcome `success` atau `error` dengan payload kecil bounded: mode, scoped backup id bila ada, scanned count, incomplete count;
   - execute menulis audit action `backup.retirement_reconciled` outcome `success` untuk action `completed_cleanup`/`rolled_back_incomplete_staging`/`none` yang valid, outcome `denied` untuk capability/owner refusal, outcome `error` untuk fail-closed filesystem/custody state;
   - payload audit tidak boleh memuat path penuh panjang, secret, atau daftar file besar; gunakan counts, action, state, backup id, custody chain result, dan bounded reason;
   - bila audit write sendiri gagal karena filesystem/DB penuh atau error expected lain, jangan menyembunyikan outcome filesystem yang sudah terjadi dan jangan mencoba rollback destruktif hanya untuk memaksa simetri audit. Kembalikan structured JSON error/outcome dengan indikator audit write gagal dan exit `1`; operator harus menyelidiki evidence gap. Untuk post-terminal cleanup ini aman secara lifecycle karena decision destructive sudah durable di terminal custody, tetapi tetap harus terlihat jujur;
   - jangan menambah custody event type baru dan jangan append `retirement_executed` kedua. Terminal custody tetap lifecycle evidence; audit recovery adalah evidence operasional.

### Output JSON minimum untuk `retention-reconcile`

Gunakan satu envelope stabil agar runbook/automation tidak meng-parse stderr:

```ts
{
  retirementReconciliation: {
    mode: 'scan' | 'execute';
    executeRequested: boolean;
    executed: boolean;
    scope: 'all' | 'backup';
    backupId: string | null;
    scannedCount: number;
    incompleteCount: number;
    operatorInvestigationCount: number;
    auditWriteStatus: 'written' | 'write_failed' | 'not_attempted';
    auditWriteError: string | null;
    results: BackupRetirementReconciliationInspection[];
    recovery: null | {
      backupId: string;
      action: 'none' | 'completed_cleanup' | 'rolled_back_incomplete_staging';
      terminalEvidence: boolean;
      preState: BackupRetirementReconciliationState;
      postState: BackupRetirementReconciliationState;
    };
    diskObservations: Array<{
      role: 'database' | 'package';
      backupId: string | null;
      path: string;
      availableBytes: string | null; // decimal string; BigInt tidak boleh bocor ke JSON.stringify
      status: 'measured' | 'unavailable' | 'not_applicable';
    }>;
    blockedReason: string | null;
    nextAction: string;
  };
  operationalStatus: unknown;
}
```

Expected `BackupError` dan `BackupCapabilityError` dari scan/orchestration/primitive harus dikonversi menjadi envelope ini dengan `executed:false`, `blockedReason` machine-readable, dan exit `1`. Yang boleh tetap exit `2` adalah parse/authentication failure, missing auth env, programmer error, atau error yang memang tidak dikenal sebagai backup operational error.

Definisi count harus stabil: `incompleteCount` menghitung union `cleanup_incomplete` + `rollback_incomplete`; `operatorInvestigationCount` menghitung `operator_investigation`, `path_missing`, `custody_broken`, dan `missing_terminal_evidence`. `clean` tidak masuk keduanya. `auditWriteStatus='not_attempted'` hanya untuk kegagalan sebelum scan/orchestration dimulai; bila scan/recovery berjalan tetapi audit insert gagal, status harus `write_failed` dan error dibatasi/non-secret.

### Result/scanning model yang harus diimplementasikan

Implementasikan inspection di `src/backup/retention.ts` atau helper internal yang berbagi exact package layout functions yang sama dengan `removeRetiredPackageBytes`. Jangan menduplikasi derivation nama file di CLI.

Bentuk konseptual result:

```ts
type BackupRetirementReconciliationState =
  | 'clean'
  | 'cleanup_incomplete'
  | 'rollback_incomplete'
  | 'operator_investigation'
  | 'path_missing'
  | 'custody_broken'
  | 'missing_terminal_evidence';

interface BackupRetirementReconciliationInspection {
  backupId: string;
  inventoryStatus: string;
  terminalEvidence: boolean;
  custodyChainResult: 'pass' | 'fail';
  state: BackupRetirementReconciliationState;
  recommendedAction:
    | 'none'
    | 'complete_cleanup'
    | 'rollback_staging'
    | 'operator_investigation';
  liveMemberCount: number;
  stagedMemberCount: number;
  unknownStagedEntryCount: number;
  packageFileCountExpected: number;
  reason: string;
}
```

Classification minimal:

- custody chain fail => `custody_broken`, recommended `operator_investigation`;
- inventory `superseded` tetapi tidak ada terminal `retirement_executed` => `missing_terminal_evidence`, recommended `operator_investigation`; jangan pernah cleanup;
- terminal `retirement_executed` ada tetapi inventory status bukan `superseded` => `operator_investigation`; ini inconsistency evidence/inventory walaupun byte package masih ada, dan primitive tidak boleh dipanggil sampai owner investigation memutuskan lane terpisah;
- terminal evidence ada, inventory `superseded`, dan tidak ada exact live/staged members serta staging absent => `clean`;
- terminal evidence ada dan masih ada exact live/staged member atau staging exists => `cleanup_incomplete`, recommended `complete_cleanup`;
- terminal evidence tidak ada, staging exists, exact members staged dan tidak ambiguous => `rollback_incomplete`, recommended `rollback_staging`;
- terminal evidence tidak ada dan staging absent => `clean`/`none`;
- staging unsafe, staging berisi unknown entry, exact member simultan live+staged, package directory/manifest/id invalid, atau filesystem shape tidak dapat diinspeksi => `operator_investigation`;
- package directory hilang total => `path_missing`, recommended `operator_investigation`; jangan menganggap directory hilang sebagai bukti cleanup sah karena bisa berarti backup root dipindah/dihapus manual.

Inspection scan harus read-only terhadap filesystem package. Ia boleh membaca directory/manifest/custody/inventory, tidak boleh mkdir/rename/unlink/rm.

### Orchestration execute

Tambahkan orchestration internal, misalnya `executeBackupRetirementReconciliation(db, actor, backupId)`, dengan urutan:

1. authenticate/authorization terjadi lewat CLI existing; primitive tetap memvalidasi `retire_package` sendiri;
2. inspect target;
3. bila `recommendedAction='operator_investigation'` atau state fail-closed, jangan memanggil primitive; kembalikan structured blocked result;
4. bila target sudah `clean`/`none`, kembalikan idempotent success/no-op **tanpa memanggil primitive**. Ini penting: pada HEAD primitive selalu mengembalikan `completed_cleanup` untuk backup yang punya terminal evidence, bahkan ketika exact bytes memang sudah bersih; orchestration owner-facing harus menjadikan post-state bersih sebagai no-op yang jelas, bukan mengaburkan artinya;
5. bila actionable (`complete_cleanup` atau `rollback_staging`), panggil `reconcileBackupPackageRetirement(db, actor, backupId)` apa adanya;
6. inspect ulang target dan sertakan post-state;
7. tulis audit recovery sekali per invocation, termasuk error expected.

Do not bypass primitive fail-closed rules untuk “mempermudah” recovery.

## DESAIN PREFLIGHT DISK-SPACE UNTUK RETENTION EXECUTE

Tujuan preflight bukan memprediksi kapasitas backup jangka panjang dan bukan copy-size check. Tujuan sempitnya: jangan mulai destructive rotation baru bila filesystem bahkan tidak punya slack kecil untuk evidence/verification/audit/custody dan metadata rename/staging. Ini mencegah rotation menciptakan incomplete retirement baru.

### Keputusan desain

1. Preflight wajib untuk `backup retention --execute`; dry-run hanya melaporkan status/warning, tidak mem-block planning.
2. Jangan memakai default migrasi `--min-free-gb 5` dari `scripts/ops/preflight-check.ts`. Angka 5 GiB masuk akal untuk migration rehearsal/copy workflow, tetapi salah untuk retention: retention adalah mekanisme yang justru membebaskan ruang, dan cleanup exact package memakai rename/unlink metadata, bukan copy payload.
3. Ikuti pola fail-closed `src/backup/attachment-artifact-copy.ts` sekitar 563-605:
   - gunakan `statfsSync(path, { bigint: true })`;
   - free bytes = `bavail * bsize`;
   - probe gagal/tidak tersedia => fail closed, jangan menebak;
   - equality tidak cukup karena requirement adalah lower bound dan metadata filesystem tidak exact; gunakan strict `availableBytes > requiredBytes`.
4. Tetapkan constant production awal:

```ts
RETENTION_EXECUTE_METADATA_RESERVE_BYTES = 1024 * 1024; // 1 MiB per involved filesystem
```

Rationale: evidence terminal custody berisi aggregate counts/bytes, bukan daftar per-file besar; audit payload bounded dan audit measurement existing sekitar ratusan byte/row; catalog anchor JSONL kecil; verification rows kecil. Cleanup tidak menyalin payload. 1 MiB memberi margin besar untuk SQLite page/WAL/index amplification satu kandidat tanpa menciptakan circular block 5 GiB pada disk yang memang perlu direklamasi. Angka ini adalah policy safety margin, bukan measurement hardware; bila reviewer ingin angka lain, itu owner decision eksplisit. Jangan menyamarkan angka ini sebagai capacity planning.

5. Paths yang dicek sebelum execute dimulai:
   - database file volume, karena verification/custody/inventory/audit menulis SQLite evidence;
   - trusted active catalog file volume, karena CLI execute melakukan fresh verification yang append catalog anchor;
   - package directory untuk setiap kandidat `recommend_retire`, karena staging directory, rename, dan rm terjadi di volume itu.
6. Jika tidak ada candidate `recommend_retire`, execute rotation adalah no-op; preflight harus berstatus persis `not_applicable` tanpa package checks dan tidak boleh mem-block. Bila ada candidate, tidak perlu mengalikan requirement dengan jumlah kandidat. Rotation serial dan setiap successful cleanup membebaskan bytes; preflight adalah gate awal konservatif, bukan proof allocation seluruh run. Jika satu volume tetap gagal, rotation tidak boleh dimulai sama sekali agar tidak kehilangan structured result akibat throw di tengah loop.
7. Dedupe paths lexically hanya untuk output; jangan menjumlah free bytes antar path. Satu filesystem yang sama boleh muncul lewat beberapa role; output boleh menggabungkan roles. Untuk dry-run, catalog check bersifat observational bila exactly-one trusted catalog tersedia; bila tidak ada/ambigu, catat `not_applicable` dan jangan mem-block dry-run. Untuk execute, exactly-one trusted catalog tetap precondition yang sudah ada karena fresh verification wajib.
8. Implementasi konkret pada CLI production:
   - `executeBackupCli` sudah memiliki `runtime.databasePath`; ikuti precedent `productionDataRoot` dengan mengisi field internal non-CLI `databasePath` sebelum memanggil `runBackupOperatorCli` — jangan menambah flag operator baru untuk ini;
   - implementasikan pure helper, misalnya `evaluateBackupRetentionDiskPreflight(db, plan, { databasePath, catalogPath, probe? })`, di `src/backup/retention-policy.ts` atau helper backup kecil. Helper harus query `backup_inventory.snapshot_path` untuk candidate `recommend_retire` karena public `RetentionRotationPlan` sengaja tidak membawa filesystem path;
   - CLI mengevaluasi helper ini sebelum membuat `verifyBackup`/memanggil `executeBackupRetentionRotation`. `probe?` adalah dependency-injection seam untuk tests, defaultnya memakai `statfsSync` nyata;
   - untuk file yang belum ada, probe nearest existing ancestor dengan pola `existingPathForStat` pada `scripts/ops/lib/preflight.ts`; jangan menganggap error `ENOENT` berarti free space nol, tetapi jangan menebak bila tidak ada ancestor measurable;
   - jika database adalah `:memory:` pada unit test, DB volume check boleh dinyatakan `not_applicable`; production runtime file-backed tetap wajib measurable. Jangan memakai loophole ini di CLI production.
9. Hasil preflight harus masuk JSON retention sebagai `diskPreflight` berisi `status`, `requiredBytes`, dan `checks` per path dengan bentuk minimum `{ roles: Array<'database'|'catalog'|'package'>, backupId: string|null, path, availableBytes: string|null, status, detail }`. `availableBytes` harus decimal string atau `null`, bukan BigInt mentah, karena `JSON.stringify` tidak dapat menserialisasi BigInt. Path lokal operator bukan secret, tetapi jangan echo secret/env values.
10. Jika preflight FAIL, CLI harus menulis structured output dan tidak memanggil verification/retirement sama sekali. Bentuk minimum:

```ts
{
  retentionPlan,
  diskPreflight,
  retentionRotation: {
    planId: retentionPlan.planId,
    executed: false,
    retiredCount: 0,
    blockedCount: 0,
    custodyEventIds: [],
    results: [],
  },
  retentionExecutionBlocked: true,
  blockedReason: 'backup_retention_insufficient_space' | 'backup_retention_free_space_unavailable',
  operationalStatus,
}
```

`backupCliExitCode` harus mengembalikan `1` bila `retentionExecutionBlocked===true`; jangan memalsukan blocked candidate result karena failure terjadi sebelum kandidat mana pun dieksekusi. Tidak ada audit success `backup.package_retired`; audit denial/error boleh ditulis bila DB masih writable, tetapi kegagalan audit tidak boleh menyembunyikan preflight output.

### Preflight dan reconciliation berbeda

`retention-reconcile --execute` **tidak** hard-block pada threshold 1 MiB. Reconciliation adalah recovery path yang justru membebaskan ruang; memblokirnya dapat menciptakan deadlock operasional. Sebagai gantinya:

- scan/execute reconciliation menyertakan disk observation terbaik untuk package directory dan database volume bila measurable;
- bila free-space probe unavailable, jangan fail-closed untuk scan; execute tetap boleh mencoba primitive karena primitive sendiri fail-closed recoverable;
- bila primitive gagal ENOSPC lagi, output JSON harus memberi next-action eksplisit: bebaskan ruang pada volume package/database, jangan menghapus manual `.retirement-pending`, lalu ulangi command dengan backup id yang sama.

## TEST PLAN WAJIB

Ikuti TDD ketat: tulis test gagal dulu, implementasi minimum, refactor, lalu verify. Jangan implementasi sebelum red test terlihat.

### 1. Unit inspection/scanning di `tests/backup-attachment-retention.test.ts` atau test retention baru

Tambahkan coverage matrix:

1. clean backup tanpa staging => state `clean`, action `none`;
2. terminal evidence + semua members live (shape ENOSPC mkdir) => `cleanup_incomplete`, `complete_cleanup`;
3. terminal evidence + sebagian member live/sebagian staged => `cleanup_incomplete`;
4. terminal evidence + staging exact tetapi live kosong => `cleanup_incomplete`;
5. terminal evidence + no residual => `clean`;
6. no terminal evidence + exact staged partial => `rollback_incomplete`;
7. inventory `superseded` tanpa terminal evidence => `missing_terminal_evidence`, never cleanup;
8. terminal evidence ada tetapi inventory bukan `superseded` => `operator_investigation`, never cleanup;
9. broken/tampered custody chain => `custody_broken`, never cleanup;
10. unknown file in staging => `operator_investigation`, file unknown tetap ada;
11. exact member live+staged => `operator_investigation`;
12. staging path symlink/file/non-directory => `operator_investigation`;
13. package directory missing => `path_missing`;
14. scan seluruh inventory menemukan hanya backup incomplete dan tidak mengubah backup unrelated;
15. inspection tidak membuat staging directory dan tidak mengubah mtime/name filesystem package.

### 2. CLI parser dan output di `tests/backup-operator-cli.test.ts`

1. `retention-reconcile` dikenali sebagai command valid;
2. unknown command/secret argument tetap ditolak;
3. `--reason` required; `--backup-id` value required bila flag ada;
4. `--execute` tanpa `--backup-id` parse/validation FAIL sebelum membuka/mutasi backup;
5. dry-run scan all mengembalikan structured JSON dan exit `0` pada clean fixture;
6. dry-run scan menemukan injected incomplete state dan exit `1`;
7. execute explicit one backup menyelesaikan cleanup dan exit `0`;
8. execute pada state unknown-file/custody-broken menghasilkan JSON blocked dan exit `1`, unknown file tetap ada;
9. cashier/non-owner execute ditolak owner-only/capability sesuai matrix, outcome audit `denied` bila audit dapat ditulis;
10. command tetap berjalan ketika protected backup key-custody dependency/signer tidak tersedia, karena recovery tidak memerlukannya; tidak ada warning key-custody-unavailable yang tidak relevan pada stderr untuk path normal;
11. actor tanpa `backup.read`/`read_metadata` tidak dapat scan dan output tidak mengungkap storage paths;
12. stdout JSON tidak memuat plaintext private key/device secret/password; stderr tidak bocor secret.

### 3. End-to-end CLI dengan real protected fixture

Pakai protected fixture/file-backed database, bukan hanya mock:

1. buat dua protected backups seperti `createTwoBackupRotationFixture`;
2. jalankan retention execute normal dengan fault injection yang memaksa `backup_retirement_incomplete`;
3. verifikasi inventory `superseded`, terminal custody exists, audit `backup.package_retired` exists, package bytes masih ada;
4. jalankan CLI `retention-reconcile` dry-run; assert JSON state/action dan exit `1`;
5. jalankan CLI `retention-reconcile --execute --backup-id <id>`; assert action `completed_cleanup`, exit `0`, exact package file count nol, successor masih utuh, audit recovery success ada, custody count terminal tidak bertambah;
6. rerun command yang sama; assert idempotent `none`/clean behavior sesuai contract dan tidak error destructive.

### 4. Perluas harness ENOSPC existing, bukan harness paralel baru

Gunakan `ops/backup-retention-validation-2026-12/enospc-loader.mjs`, `fs-enospc-wrapper.mjs`, dan child runner existing. Tambahkan mode yang deterministik:

1. **mkdir staging ENOSPC** existing: tetap valid; tambahkan pemanggilan CLI reconciliation, bukan hanya primitive direct import;
2. **rename first member ENOSPC** setelah staging dibuat: terminal evidence exists, staging directory exists kosong/partial sesuai ordering, semua member live; CLI recovery completes;
3. **rename later member ENOSPC**: sebagian exact members staged, sebagian live; CLI recovery completes;
4. **rmSync ENOSPC** setelah semua members staged: recovery removes exact staging;
5. **partial-write simulation** hanya jika wrapper memang dapat mensimulasikan rename/rm metadata secara deterministic; jangan pura-pura partial rename kalau filesystem semantic tidak memungkinkan;
6. unknown file control: file arbitrary di staging tetap ada, recovery blocked, evidence JSON menyatakan unknown count;
7. no-terminal rollback control: staged exact bytes dikembalikan live, tidak dihapus.

Harness harus tetap diberi label fault injection filesystem, bukan physical full-disk test. Update `backup-retention-validation-evidence.json` dan transcript hanya melalui runner harness; jangan edit evidence manually.

### 5. Preflight tests

Buat unit tests yang injectable tanpa benar-benar memenuhi disk:

1. `available = required` => fail strict;
2. `available = required + 1` => pass;
3. `available < required` => fail `backup_retention_insufficient_space`;
4. probe throw/unsupported => fail `backup_retention_free_space_unavailable`;
5. database `:memory:` => DB item `not_applicable` hanya pada unit helper;
6. multiple candidate paths dedupe/output roles benar;
7. CLI `retention --execute` dengan injected low free space berhenti sebelum verification/custody/audit retirement; package bytes tetap ada, inventory tidak superseded, tidak ada terminal custody, output structured exit `1`;
8. zero `recommend_retire` candidates tidak diblock oleh preflight dan rotation execute tetap no-op bersih;
9. CLI dry-run melaporkan preflight warning/status tetapi tidak block planning dan tidak menulis retirement evidence; bila catalog config absent/ambigu pada dry-run, catalog check `not_applicable` dan plan tetap keluar;
10. output JSON membuktikan `availableBytes` adalah decimal string/null dan tidak ada BigInt serialization failure;
11. file path yang belum ada memakai nearest existing ancestor; ancestor yang tidak measurable menghasilkan fail-closed untuk execute;
12. reconciliation execute tidak diblock oleh low-space threshold dan tetap memanggil primitive sesuai desain recovery.

### 6. Regression policy/semantics

1. policy 48h interval floor + 7 daily + 4 weekly + 12 monthly tidak berubah;
2. kind `pre_update`, `pre_restore`, `drill`, investigation hold, unverified/newest successor protections tetap retain;
3. USB rotation discovery (`selectLatestProtectedBackupPackage`) tetap sehat setelah cleanup;
4. restore drill successor tetap pass dalam regression yang sudah ada;
5. attachment artifact tree hanya dihapus sebagai exact `<backupId>.artifacts` package member setelah terminal evidence; source-store attachment tidak tersentuh.

## IMPLEMENTASI TERURUT YANG DITERIMA

1. **Red inspection tests.** Tambahkan scan/classification tests terlebih dahulu. Implementasi helper read-only di `src/backup/retention.ts` yang reuse `retirementStagingPath`, `expectedPackageMemberNames`, `stagingDirectoryState`, `assertExactStagingEntries` semantics. Jangan copy-paste layout logic ke CLI.
2. **Red CLI scan tests.** Tambahkan command `retention-reconcile` dry-run dan output JSON. Implementasi parser smallest-change. Scan audit ditambahkan setelah classification stabil.
3. **Red execute tests.** Tambahkan orchestration one-backup execute yang memanggil `reconcileBackupPackageRetirement`; handle expected `BackupError` ke structured JSON, audit outcome, post-scan.
4. **Red preflight tests.** Tambahkan helper free-space probe/required bytes dengan injection seam. Integrasikan ke `retention --execute` sebelum verification/rotation dimulai. Jangan mengubah migration preflight 5 GiB.
5. **Harness extension.** Perluas wrapper/child runner untuk fault points rename/rm dan endpoint CLI reconciliation. Jalankan harness sebagai evidence ops bila memungkinkan di lingkungan lane.
6. **Runbook update.** Tambahkan prosedur owner:
   - satu FAIL berarti stop;
   - jangan hapus manual `<backupId>.retirement-pending`;
   - jalankan scan dry-run, baca JSON;
   - execute per backup id;
   - jika state operator investigation/custody broken/catalog anomaly, stop dan eskalasi;
   - USB copy tidak dipakai sebagai justification untuk menghapus local evidence manually.
7. **Docs decision.** Bila contract CLI/exit code/preflight final sama dengan prompt ini, addendum runbook cukup. Bila ada perubahan semantic misalnya bulk execute, auto startup scan, atau audit/custody model berbeda, buat ADR dan minta owner decision dulu.

## ACCEPTANCE CRITERIA

1. Owner punya CLI resmi untuk scan dan recovery incomplete retirement; gap `RETENTION-ENOSPC-NO-CLI-RECONCILIATION` tertutup.
2. Post-terminal-evidence cleanup dapat diselesaikan lewat CLI tanpa menambah terminal custody duplicate dan tanpa fresh verification/catalog dependency.
3. Unknown files, broken custody, missing terminal evidence, unsafe staging, dan ambiguous live+staged shapes tetap fail-closed.
4. Retention execute memiliki disk-space preflight fail-closed yang sesuai metadata/evidence, bukan threshold migrasi 5 GiB.
5. Structured JSON tersedia untuk expected scan/recovery/preflight outcomes; exit codes sesuai contract.
6. ENOSPC harness existing diperluas dan menghasilkan evidence baru untuk CLI recovery, bukan hanya primitive direct call.
7. `npm run verify` hijau, plus focused test/harness commands dicatat dalam evidence lane.

## RISIKO

HIGH. Lane ini berada pada destructive backup retention boundary. Kesalahan dapat menghapus evidence yang masih diperlukan atau membuat operator mengira backup sudah aman padahal custody/catalog inconsistency belum terselesaikan. Prinsip utama: terminal custody memutuskan lifecycle; reconciliation hanya menyelesaikan consequence filesystem; unknown evidence selalu survive; bila ragu, operator investigation.

OUTPUT: implementasi CLI recovery + preflight, tests, harness evidence, runbook update, dan evidence `npm run verify` hijau.