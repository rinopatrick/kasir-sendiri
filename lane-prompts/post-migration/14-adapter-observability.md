# Lane 14 — Observability Adapter Drill/Migration Pasca-Migrasi

Kamu lane implementasi `post-migration-14-adapter-observability` untuk repo `kasir-sendiri`. Tugasmu memperbaiki propagasi error drill/migration adapter, structured diagnostic reporting, dan pesan operator yang actionable. Dokumen ini adalah desain berbasis bukti; implementasi harus tetap sempit, TDD, dan tidak mengubah semantik fail-closed migrasi.

## PRECONDITION KERAS

1. Lane ini berjalan setelah lane migrasi produksi exact-money selesai dan freeze implementation lane migrasi sudah dibuka secara eksplisit oleh Patrick. Jika freeze masih aktif, berhenti; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Baca minimal dokumen berikut sebelum menulis kode:
   - `docs/reviews/migration-runbook-dryrun-2026-12.md`
   - `docs/reviews/migration-runbook-dryrun-r3-2026-12.md`
   - `docs/reviews/backup-restore-negative-2026-12.md`
   - `docs/reviews/restore-drill-validation-2026-12.md`
   - `docs/reviews/backup-restore-e2e-audit-2026-12.md`
   - `docs/ops/exact-money-production-migration-runbook.md`
3. Bangun di atas audit yang sudah ada. Jangan menduplikat dry-run migrasi penuh, audit backup/restore penuh, atau audit concurrency/crash hanya untuk membuktikan ulang temuan yang sudah didokumentasikan.
4. Implementation tetap serial. Tidak ada parallel write subagent. Verifikasi dengan `npm run verify` sebelum commit akhir.
5. Semua perubahan perilaku operator-facing harus owner-reviewable. Jangan mengubah arti pass/fail, precondition migration, trust anchor, artifact binding, atau urutan chain EM-6..EM-10.
6. Adapter resmi mempunyai kontrak operasional byte-copy: file `scripts/exact-money-drill-command-adapter.mjs` disalin byte-identical oleh runbook ke ops root. Setiap perubahan file itu wajib menyinkronkan Appendix A runbook dan seluruh fixture/test yang meng-copy adapter, tanpa menulis ulang evidence historis seolah-olah dry-run lama memakai adapter baru.
7. Jangan menambah dependency baru. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.

## BASIS EVIDENCE HEAD

Desain ini diground pada commit basis `748586d6c42868c5ba478ea02358ccbc11a1ce26` (`origin/main` saat lane prompt ini ditulis). Saat implementasi mulai, re-check `git rev-parse HEAD` dan perbarui nomor baris bila upstream bergerak. Jangan menyalin status defect lama tanpa verifikasi HEAD aktual.

## Pertanyaan operator yang harus bisa dijawab

Telemetry/desain error baru hanya justified bila menjawab pertanyaan operator berikut tanpa membaca source code:

1. Drill mana yang gagal: `restore`, `power-loss`, `continuity`, atau `rollback`?
2. Apakah kegagalan terjadi di drill itu sendiri, runner artifact contract, adapter, spawn/timeout, atau validasi evidence bundle?
3. Di mana artifact evidence, diagnostic report, dan work directory yang aman diperiksa?
4. Apa penyebab teknis paling dekat — misalnya `VACUUM INTO`, write scratch, hash/manifest mismatch, artifact hilang/invalid?
5. Apa next action yang aman: stop, periksa artifact, pendekkan scratch root, kosongkan disk, atau regenerate evidence dalam window baru?

Pertanyaan agregat metrics/tracing distribusi bukan scope lane ini: permukaan ini CLI lokal serial, bukan service fleet. Signal yang tepat adalah structured diagnostic event/artifact plus satu pesan stderr/operator-facing yang ringkas.

## Sasaran end-state

1. Tidak ada path nonzero drill adapter/operator entrypoint yang menghasilkan pesan berakhir kosong seperti `drill artifact command failed:`.
2. Setiap kegagalan membawa kategori stabil, drill name, artifact path bila ada, diagnostic report path bila ada, work/output root, ringkasan root cause, dan operator next-action.
3. Adapter membaca artifact drill walaupun runner exit nonzero, memvalidasi artifact missing/unreadable/invalid secara eksplisit, dan menulis failure report machine-readable.
4. Runner menulis error artifact untuk startup failure bila memungkinkan, tetapi tetap memberi stderr nonempty dan diagnostic terpisah bila artifact write sendiri gagal.
5. Timeout adapter dan timeout operator entrypoint koheren; outer timeout tidak boleh membunuh adapter sebelum adapter sempat menulis/mengembalikan diagnostik inner-timeout.
6. Low-level snapshot/scratch errors diperkaya konteks operasi, path, path length, filesystem/SQLite code bila tersedia, dan cleanup/next-action aman.
7. Evidence validation errors mempertahankan detail drill error yang sudah ada di artifact, bukan menyempitkan semuanya menjadi “status error rather than pass”.
8. Semantik fail-closed tetap: tidak ada success fabrication, tidak ada auto-continue setelah drill gagal, dan tidak ada perubahan precondition migrasi.

## Permukaan implementation yang boleh disentuh

Batasi diff implementation pada:

- `scripts/exact-money-drill-command-adapter.mjs`
- `scripts/drill/run-drills.ts`
- `scripts/em5-restore-drill-lib.ts` dan `scripts/em5-rehearse-migration.ts` hanya untuk konteks error snapshot
- `src/db/exact-money-operator-entrypoint.ts` hanya untuk drill-command timeout/env/report composition dan shallow fail-fast artifact validation sebelum bundle indexing
- `src/drill/exact-money-evidence.ts` hanya untuk memperkaya pesan non-pass validation
- optional satu helper kecil `src/lib/drill-diagnostic.ts` untuk normalization/redaction/tail/classification bersama runner+entrypoint; adapter tetap self-contained dan diuji terhadap kontrak yang sama
- `src/backup/service.ts`, `src/backup/protected-service.ts`, `src/backup/restore-drill.ts` hanya untuk diagnostic/reason selection yang didaftarkan di AO-05..AO-07
- `scripts/ops/lib/preflight.ts` hanya untuk adapter byte-copy/hash validation
- tests dan dokumen ops/runbook yang relevan

Jangan mengubah migration DDL, semantic snapshot, trust anchor, precondition hash chain, backup encryption/signing scheme, artifact pass semantics, atau production activation logic. Jika perbaikan tampak memerlukan perubahan di luar daftar ini, stop dan minta keputusan Patrick.

## Inventory defect dan titik kode nyata

### AO-01 — Empty stderr pada continuity `VACUUM INTO` failure (OPEN, primary)

Bukti review:

- `docs/reviews/migration-runbook-dryrun-2026-12.md:79` mencatat evidence-em9 gagal dengan `exact-money operator entrypoint failed: drill artifact command failed:` dan stderr kosong setelah colon.
- `docs/reviews/migration-runbook-dryrun-2026-12.md:90` mencatat chain artifact berhenti karena adapter stop pada continuity nonzero exit.
- `docs/reviews/migration-runbook-dryrun-2026-12.md:96-102` membuktikan path shaped-chain sekitar 260 char gagal `unable to open database file`; probe `VACUUM INTO` pass <=250 char dan fail >=252 char pada Windows.
- `docs/reviews/migration-runbook-dryrun-2026-12.md:110-114` menetapkan tiga remediation: implementation path-safe snapshot, runbook/preflight path constraint actionable, dan adapter/runner harus menamai drill plus artifact/error path.
- `docs/reviews/migration-runbook-dryrun-r3-2026-12.md:111-116` mengonfirmasi mitigasi path sudah pass, tetapi empty stderr tetap residual implementation gap dan observability improvement masih open karena freeze.

Titik kode:

- `scripts/exact-money-drill-command-adapter.mjs:43-57` menjalankan drill satu per satu. Pada child nonzero adapter hanya menyalin stdout/stderr child mentah ke stderr lalu exit dengan status sama; adapter tidak membaca artifact drill, tidak menamai drill dalam pesan tambahan, dan tidak menambahkan root/action. Karena runner sendiri tidak menulis stderr saat exception, operator dapat menerima stderr kosong.
- `scripts/exact-money-drill-command-adapter.mjs:58-61` hanya memeriksa `existsSync(artifact)` lalu lanjut/exit 0; tidak memeriksa JSON parseable, schema shape, status, atau error evidence.
- `scripts/drill/run-drills.ts:953-971` runner memang menulis error artifact pada drill exception, termasuk `evidence.errorMessage` dan `errorStack`, tetapi runner tidak menulis stderr actionable dan adapter tidak memakai informasi artifact itu.
- `src/db/exact-money-operator-entrypoint.ts:255-266` hanya merangkai `drill artifact command failed: ${result.stderr ?? result.error?.message ?? ''}`, lalu membatasi sekitar 500 char tanpa struktur drill/artifact/action. stdout child bahkan tidak menjadi fallback di sini.
- Runbook troubleshooting `docs/ops/exact-money-production-migration-runbook.md:762` dan caveat adapter observability `:770-772` mendokumentasikan gap ini sebagai operational caveat, bukan perbaikan.

Chain nyata continuity failure yang sudah ditelusuri: `createSqliteSnapshotFile` (`src/backup/service.ts:90-98`) ← `createProtectedBackup` (`src/backup/protected-service.ts:291`) ← fixture/control drill (`scripts/drill/run-drills.ts:645`) ← `runContinuity` (`scripts/drill/run-drills.ts:680`) ← runner main (`scripts/drill/run-drills.ts:960`). Artifact failure nyata berisi `evidence.errorMessage`; operator tidak pernah melihatnya.

### AO-02 — Runner artifact-write/startup hole (OPEN)

`run-drills.ts` sudah lebih baik daripada adapter untuk unknown drill: test `tests/drill/drill-evidence.test.ts:367-383` menunjukkan artifact `status:'error'` dengan `evidence.errorMessage` `/unknown drill/` dapat ditulis. Tetapi:

- parsing argumen dan `mkdirSync` work dir terjadi sebelum dispatch drill pada `scripts/drill/run-drills.ts:953-956` dan tidak mempunyai diagnostic contract terpisah;
- `writeJson(options.artifact, artifact)` pada `scripts/drill/run-drills.ts:970` berada setelah catch utama tetapi tidak ada catch khusus bila write artifact itu sendiri gagal (disk penuh, permission, path invalid);
- runner tidak menulis stderr actionable ketika catch utama menangkap error, sehingga parent yang tidak membaca artifact hanya melihat exit code.

Perbaikan tidak boleh mengorbankan artifact error yang sudah ada; tambahkan lapisan fallback.

### AO-03 — Artifact contract failure tidak dibedakan (OPEN)

Saat exit code 0 tetapi artifact missing, adapter melempar `<drill> drill did not produce <artifact>` (`scripts/exact-money-drill-command-adapter.mjs:58`) tanpa kategori/outputRoot/next-action yang stabil. Saat artifact malformed/unreadable/status bukan pass, tidak ada klasifikasi eksplisit sama sekali. Ini membuat operator tidak dapat membedakan:

- drill execution failure,
- runner process failure,
- artifact missing,
- artifact unreadable,
- artifact invalid,
- adapter contract/configuration failure,
- timeout/spawn failure.

### AO-04 — Timeout budget kontradiktif (OPEN)

Adapter memberi timeout per drill 15 menit (`scripts/exact-money-drill-command-adapter.mjs:52`). Operator entrypoint memberi timeout total 10 menit untuk seluruh command (`src/db/exact-money-operator-entrypoint.ts:265`). Karena adapter menjalankan hingga empat drill serial, outer timeout dapat membunuh adapter sebelum inner timeout memproduksi diagnostik. Ini menciptakan failure mode yang lebih buruk daripada drill hang itu sendiri.

### AO-05 — Low-level snapshot error minim konteks (OPEN)

- `src/backup/service.ts:90-98` `createSqliteSnapshotFile` membuat file kosong lalu `VACUUM INTO`; exception SQLite/FS dilempar mentah tanpa operasi, snapshot path, path length, atau next action.
- `scripts/em5-restore-drill-lib.ts:42-55` `createExactMoneyRehearsalSnapshot` juga menjalankan `VACUUM INTO` dan melempar raw error.
- `scripts/em5-rehearse-migration.ts:31-40` menjalankan `VACUUM INTO` untuk rehearsal pre-copy dan juga melempar raw error.
- Pesan `unable to open database file` tidak menjelaskan path-length limit Windows, root scratch mana yang harus dipendekkan, atau bahwa evidence harus diregenerasi setelah stop.

Perbaikan path-safe internal snapshot (menghindari limit path dengan internal temp snapshot) adalah remediation dry-run tetapi **bukan scope lane ini**; lane ini hanya wajib membuat errornya diagnostik/actionable. Jika owner membuka lane terpisah untuk path-safe snapshot, jangan mendahuluinya di sini.

### AO-06 — Reason selection manifest/payload mismatch masih berpotensi misleading (OPEN, scoped secondary)

Review `docs/reviews/backup-restore-negative-2026-12.md:134-136` (N1) mencatat manifest mismatch bisa dilaporkan sebagai payload mismatch. HEAD sudah membaik tetapi belum benar-benar memprioritaskan authenticity/manifest failure:

- `src/backup/protected-service.ts:1060-1072` memilih reason dengan payload mismatch (`encrypted payload hash, byte size, or protection metadata mismatch`) sebelum manifest/canonical/signature mismatch.
- Jika payload dan manifest sama-sama mismatch, operator bisa salah mengarah ke payload padahal trust/manifest failure lebih penting untuk investigasi authenticity.

Ini masih masuk scope kecil lane karena reason ini naik ke drill artifact/operator diagnostic.

### AO-07 — ENOSPC/scratch write error tidak actionable (OPEN, scoped secondary)

- `src/backup/restore-drill.ts:195` menulis plaintext scratch snapshot; raw ENOSPC naik ke outer catch `:306-308` dan menjadi hanya message Error.
- Review `docs/reviews/backup-restore-negative-2026-12.md:130` dan `:142-144` (N3) menuntut next-action operator dan konteks cleanup.
- Pesan final harus menyebut operasi write scratch, path, free-space/permission remediation, cleanup best-effort/evidence, dan bahwa production data tidak tersentuh oleh drill.

### AO-08 — Evidence bundle validation membuang diagnostik artifact (OPEN)

`src/drill/exact-money-evidence.ts:205-238` memvalidasi drill evidence bundle. Pada `:234` validator hanya menyatakan status artifact bukan pass. Jika artifact berisi `evidence.errorMessage`/`failureReason`/diagnostic, pesan validasi tidak membawanya. Operator yang menemukan failure saat migration precondition validation kehilangan root cause walaupun artifact lengkap.

### Item review yang sudah closed atau sengaja out-of-scope

- UI/CLI drill result contract tampak **sudah fixed di HEAD**: `src/backup/cli.ts:364-373` mengembalikan exit 1 untuk drill non-pass, dan `src/client/screens/admin/backup-model.ts:52-56` membaca `verification.status ?? verification.result`. Verifikasi ulang dengan tests `tests/backup-operator-cli.test.ts:55` dan `tests/client-backup-ui.test.ts:76-87`; jangan membuka ulang sebagai defect kecuali HEAD berubah.
- N2/N4 interrupted-restore orphan/timeline memerlukan lifecycle forensic/reaper evidence dan schema operasional lebih luas. Bukan scope lane ini; catat sebagai lane hygiene/forensic terpisah.
- RTO per-phase wall-clock breakdown (`docs/reviews/restore-drill-validation-2026-12.md:227-235`) adalah enhancement measurement terpisah. Lane ini boleh mempertahankan duration fields yang sudah ada, tetapi jangan redesign RTO artifact.
- Crash-integrity posting metadata, retention reconciliation, dan capacity observability adalah peripheral; jangan masukkan ke lane ini.

## Desain arsitektur target

### 1. Lapisan dan alur diagnostik

Pertahankan arsitektur serial berikut:

```text
operator entrypoint
  -> spawn drill adapter
      -> spawn scripts/drill/run-drills.ts per drill
          -> drill implementation / backup service / rehearsal lib
          -> per-drill evidence artifact (pass/fail/error)
      -> exact_money_drill_command_failure.json pada setiap nonzero terminal yang dapat ditangani
  -> buildExactMoneyDrillEvidenceBundle hanya setelah semua pass
```

Prinsip:

- Drill artifact tetap source of truth untuk hasil drill.
- Failure report adapter adalah diagnostic transport, bukan bukti pass baru dan tidak boleh masuk semantic snapshot sebagai success evidence.
- Operator entrypoint tidak membaca pikiran adapter lewat parsing prose; ia membaca structured report bila ada, dengan fallback aman bila report tidak ada.
- Error artifact drill dan failure report boleh berisi absolute local paths untuk forensik, tetapi tidak boleh berisi environment dump, signing key material, secret, token, password, atau full request body.

### 2. Korelasi dan entry point

Ikuti prinsip observability: structured event, entry-point field, correlation ID yang menyeberangi boundary process.

Implementasi target:

1. Operator entrypoint membuat `drillCommandRunId = randomUUID()` per invocation drill command.
2. Entrypoint meneruskan ID itu ke adapter melalui environment `KASIR_DRILL_COMMAND_RUN_ID`; adapter meneruskan environment apa adanya ke runner.
3. Runner menyalin ID itu ke `evidence.diagnostic.commandRunId` pada failure artifact bila tersedia.
4. Adapter menyalin ID yang sama ke failure report.
5. Semua report mencantumkan `entryPoint` yang konkret: `exact-money-operator-cli`, `exact-money-drill-adapter`, atau `exact-money-drill-runner`.
6. Correlation binding wajib memakai data yang sudah ada: `installationId`, `schemaVersion`, `appVersion`, `backupId`, `executionWindowId`, plus `drill` dan `commandRunId`.

Jangan menambah metrics backend, tracing library, atau log service.

### 3. Taxonomy kategori stabil

Gunakan kategori machine-readable berikut sebagai kontrak. Jangan menggunakan raw error message sebagai kategori.

```text
drill_execution          runner exit nonzero dan artifact drill parseable berisi error/fail
drill_timeout            inner drill timeout atau operator timeout yang dapat diatribusikan ke drill command
process_spawn_error      adapter tidak dapat spawn runner, atau operator tidak dapat spawn adapter; field entryPoint membedakan boundary
adapter_configuration    required args hilang, runner canonical tidak ditemukan, artifact root invalid, atau konfigurasi adapter salah
runner_contract_error    runner exit nonzero tanpa artifact yang dapat menjelaskan failure
artifact_missing         runner exit zero tetapi expected artifact tidak ada
artifact_unreadable      artifact ada tetapi tidak dapat dibaca/di-parse JSON
artifact_invalid         artifact JSON parseable tetapi shape/status/schema tidak valid
artifact_write_failed    runner gagal menulis artifact evidence
snapshot_create_failed   VACUUM INTO/create snapshot gagal
scratch_write_failed     write plaintext/scratch restore gagal (ENOSPC/EACCES/dll.)
evidence_validation      drill evidence bundle/precondition validation gagal
migration_validation     production migration precondition/report validation gagal
unknown                  fallback terakhir, tetap dengan stderr nonempty
```

Kategori boleh bertambah hanya lewat owner-reviewed schema version/test. Pesan operator tidak boleh bergantung pada parsing stack trace.

### 4. Bentuk diagnostic drill artifact

Tambahkan objek additive di bawah `evidence` untuk failure/error artifact, tanpa merusak field lama `errorMessage` dan `errorStack`:

```json
{
  "diagnostic": {
    "schemaVersion": 1,
    "category": "snapshot_create_failed",
    "entryPoint": "exact-money-drill-runner",
    "commandRunId": "uuid",
    "operation": "create_sqlite_snapshot",
    "message": "unable to open database file",
    "code": "SQLITE_CANTOPEN",
    "path": "C:/.../protected-backup/...sqlite",
    "pathLength": 252,
    "artifactPath": "C:/.../continuity.evidence.json",
    "workDir": "C:/.../work-continuity",
    "operatorAction": "STOP. Use a shorter local scratch root, then regenerate drill evidence from the start.",
    "occurredAt": "iso-time"
  }
}
```

Aturan:

- Field lama `errorMessage` dan `errorStack` tetap diisi untuk kompatibilitas tests/evidence lama, tetapi keduanya wajib melewati redaction dan batas ukuran yang sama; jangan mempertahankan stack mentah sebagai celah bypass secret-leak.
- Semua tails dibatasi (misalnya 2.000 char) dan truncation deterministic dengan suffix marker seperti `...[truncated]`.
- `code` hanya diisi dari `error.code`/SQLite/FS code asli; jangan mengarang.
- `pathLength` dihitung dalam character count path target.
- `operatorAction` ditulis untuk operator, bukan developer.

### 5. Bentuk failure report adapter

Adapter menulis `<artifactRoot>/exact_money_drill_command_failure.json` atomically (temp file lalu rename) pada setiap nonzero terminal yang dapat ditangani. Shape minimum:

```json
{
  "schemaVersion": 1,
  "kind": "exact-money-drill-command-failure",
  "createdAt": "iso-time",
  "entryPoint": "exact-money-drill-adapter",
  "commandRunId": "uuid",
  "category": "drill_execution",
  "drill": "continuity",
  "artifactPath": "C:/.../continuity.evidence.json",
  "workDir": "C:/.../drill-<backup>/work-continuity",
  "correlation": {
    "installationId": "...",
    "schemaVersion": 904,
    "appVersion": "...",
    "backupId": "...",
    "executionWindowId": "..."
  },
  "process": {
    "exitCode": 1,
    "signal": null,
    "timedOut": false
  },
  "artifact": {
    "exists": true,
    "parseable": true,
    "status": "error",
    "errorMessage": "...",
    "diagnosticCategory": "snapshot_create_failed"
  },
  "rootCause": {
    "category": "snapshot_create_failed",
    "message": "unable to open database file",
    "code": "SQLITE_CANTOPEN",
    "operation": "create_sqlite_snapshot",
    "path": "C:/...",
    "pathLength": 252
  },
  "output": {
    "stdoutTail": "...",
    "stderrTail": "..."
  },
  "operatorAction": "STOP. Inspect the drill artifact and work directory, use a shorter local scratch root if the path length is at the Windows limit, then regenerate evidence in an approved window.",
  "redaction": {
    "applied": true,
    "tailMaxChars": 2000
  }
}
```

Aturan adapter:

- Bungkus argument validation, canonical runner discovery, `mkdir` artifact root, spawn loop, artifact inspection, dan report writing dalam error boundary adapter; jangan biarkan missing argument menghasilkan raw Node stack sebagai satu-satunya pesan.
- Baca artifact drill terlebih dahulu walaupun child exit nonzero.
- Terapkan precedence eksplisit: missing → `artifact_missing`/`runner_contract_error` sesuai exit code; unreadable → `artifact_unreadable`; parseable tetapi shape/name invalid → `artifact_invalid`; hanya artifact valid dengan `status` `fail`/`error` pada nonzero yang boleh menjadi `drill_execution`.
- Jika artifact valid parseable dan memiliki diagnostic/error, kategori transport adalah `drill_execution`, sedangkan `artifact.diagnosticCategory`/`rootCause` membawa penyebab teknis.
- Pada exit zero, lakukan shallow contract validation saja: JSON parseable, `schemaVersion === 1`, `drill` cocok, dan `status === 'pass'`. Deep semantic validation tetap milik `validateExactMoneyDrillEvidenceBundle`; jangan menduplikasinya di adapter.
- Exit zero dengan artifact non-pass, atau nonzero dengan artifact yang mengaku `pass`, adalah contract violation (`artifact_invalid`), bukan success/drill execution.
- Jika artifact missing/unreadable/invalid, kategori harus mencerminkan contract artifact tersebut.
- Jika spawn error, timeout, atau adapter configuration error, jangan mengada-ada artifact status.
- Jangan lagi mem-forward stdout/stderr child mentah tanpa batas ke stderr operator. Simpan hanya redacted bounded tail di report; stderr adapter berisi ringkasan stable dan path report/artifact.
- Jika failure report tidak dapat ditulis, stderr adapter tetap wajib nonempty dan memuat ringkasan minimal plus alasan write report gagal.
- Pada success path, output/exit contract lama tetap: exit 0 setelah seluruh artifact pass ada; jangan menulis failure report.

### 6. stderr/operator message grammar

Satu baris pertama stderr harus ringkas dan stable. Contoh target:

```text
drill artifact command failed [drill=continuity category=drill_execution rootCause=snapshot_create_failed artifact=<path> diagnostic=<path> workDir=<path> runId=<uuid>]: VACUUM INTO snapshot failed: unable to open database file (pathLength=252). STOP. Inspect the diagnostic report and drill artifact; use a shorter local scratch root, then regenerate evidence from the start.
```

Fallback bila tidak ada report/artifact:

```text
drill artifact command failed [category=runner_contract_error drill=continuity outputRoot=<path> exitCode=1 runId=<uuid>]: drill runner exited nonzero without a readable evidence artifact; stdout/stderr tails are empty. STOP. Inspect outputRoot and drill work directories before retrying.
```

Aturan:

- Jangan pernah mengembalikan string berakhir dengan colon kosong.
- Jangan memasukkan full stdout/stderr besar; gunakan tail terbatas dalam report, bukan pesan utama.
- Pesan operator tetap dalam grammar CLI Inggris yang sudah ada. Dokumentasi runbook boleh menjelaskan dalam Bahasa Indonesia.
- Pertahankan prefix `exact-money operator entrypoint failed:` di entrypoint agar tests dan operator runbook existing tidak rusak.

### 7. Timeout budget koheren

Buat konstanta timeout eksplisit dan derived, bukan magic numbers terpisah:

- `DRILL_TIMEOUT_MS` = budget per drill di canonical adapter.
- `DRILL_COMMAND_OVERHEAD_MS` = allowance startup/write report.
- `OPERATOR_DRILL_COMMAND_TIMEOUT_MS = numberOfDrills * DRILL_TIMEOUT_MS + DRILL_COMMAND_OVERHEAD_MS` untuk kontrak canonical adapter.

`--drill-command` secara teknis adalah path command bebas, tetapi runbook/preflight hanya mengizinkan canonical adapter byte-copy. Karena itu operator entrypoint tidak perlu introspect command custom; ia memakai timeout kontrak canonical sebagai catastrophic backstop. Dokumentasikan bahwa command pengganti di luar canonical adapter adalah pelanggaran runbook, bukan input yang harus dinegosiasikan. Hindari duplikasi magic number yang drift: bila adapter tetap self-contained, tambahkan contract test yang membaca/mengecek konstanta canonical adapter dan relasinya dengan timeout operator.

Tidak perlu memilih ulang angka pasti tanpa data; bila mempertahankan 15 menit per drill, timeout outer harus menjadi sekitar 61 menit untuk empat drill. Jangan membiarkan outer 10 menit. Test dapat menginjeksi nilai kecil lewat internal options/helper, bukan flag CLI production.

### 8. Enrichment low-level errors

Tambahkan helper error/diagnostic di `src/backup` atau `src/lib` yang membungkus error dengan context tanpa menghilangkan `cause` asli. Gunakan class/error field existing (`BackupError` atau error object biasa) sesuai style terdekat; jangan membangun framework besar.

Target minimum:

- `createSqliteSnapshotFile` (`src/backup/service.ts:90-98`) membungkus failure create empty file/open database/`VACUUM INTO`/hash/stat dengan `operation`, `snapshotPath`, `pathLength`, `platform`, dan cause asli.
- `createExactMoneyRehearsalSnapshot` (`scripts/em5-restore-drill-lib.ts:42-55`) dan `scripts/em5-rehearse-migration.ts:31-40` memberi konteks rehearsal snapshot serupa.
- `restore-drill.ts` scratch write failure memberi `operation='write_scratch_snapshot'`, path, FS code, next-action disk/permission, dan status cleanup best-effort. Karena `finish()` baru menjalankan cleanup pada `src/backup/restore-drill.ts:119-128` setelah kebanyakan `failureReason` diset, jangan mengklaim `cleanup pass` sebelum cleanup benar-benar terukur; gunakan wording “cleanup is best-effort and recorded in drill evidence” atau perbarui reason di dalam `finish()` setelah status cleanup diketahui.
- Untuk `unable to open database file` pada Windows dengan `pathLength >= 240`, operatorAction harus secara eksplisit menyebut shorter local scratch root. Ini adalah diagnostic mapping, bukan implementasi path-safe snapshot.

### 9. Evidence validation error mempertahankan detail

Operator entrypoint harus melakukan shallow fail-fast validation terhadap empat artifact sebelum menulis/index drill evidence bundle, baik artifact berasal dari `--drill-command` maupun `--drill-*` direct paths: file dapat dibaca, JSON parseable, `schemaVersion === 1`, drill name cocok, dan `status === 'pass'`. Ini menegakkan klaim boundary yang sudah ada bahwa entrypoint tidak mengindeks evidence non-pass sebagai paket lengkap. Deep semantic validation tetap dilakukan oleh `validateExactMoneyDrillEvidenceBundle` pada migration precondition; jangan menduplikasi seluruh semantic validator di entrypoint.

Saat shallow validation atau `validateExactMoneyDrillEvidenceBundle` menemukan artifact `status !== 'pass'`/invalid, pesan failure harus menyertakan, bila tersedia dan aman:

- drill name/field (`continuity`, `rollback`, dst.),
- artifact status,
- `evidence.diagnostic.category` atau `evidence.errorMessage`,
- artifact path,
- operator action singkat untuk memeriksa artifact/diagnostic report.

Tetap fail closed. Jangan mengubah validasi semantic pass, binding installation/schema/app/window, atau provenance.

### 10. Redaction dan batas ukuran

- Allowlist field diagnostic; jangan pernah menyalin `process.env` atau full command argv ke report.
- Redact PEM/private-key blocks, secret/token/password/passphrase/key assignment-like strings, dan credential-like bearer values dari stdout/stderr/error tails.
- Jangan meredact SHA-256 artifact hashes hanya karena panjang hex; hashes adalah evidence penting.
- Simpan tails max 2.000 chars. Total failure report harus tetap kecil (<64 KiB normal case).
- Tambahkan test fixture yang memasukkan dummy PEM/private key dan `signingKey=super-secret` ke child stderr lalu memastikan output diagnostic tidak memuat secret.

### 11. Sinkronisasi adapter byte-copy dan preflight

Karena adapter disalin byte-identical dalam runbook, adapter harus tetap self-contained `.mjs` tanpa import source TypeScript repo. Duplikasi kecil normalization/redaction di adapter adalah disengaja untuk deployment robustness; contract tests harus membandingkan kategori/field/redaction behavior dengan helper TS bersama.

Perubahan adapter harus:

1. mengupdate `scripts/exact-money-drill-command-adapter.mjs`;
2. mengupdate embedded adapter di `docs/ops/exact-money-production-migration-runbook.md` Appendix A secara byte-identical;
3. memperkuat check preflight `scripts/ops/lib/preflight.ts:232-244` yang saat ini hanya memeriksa keberadaan string `run-drills`/`continuity`/`rollback`, minimal memverifikasi hash copied adapter sama dengan canonical repo adapter bila repo root tersedia;
4. memperbarui troubleshooting row `drill artifact command failed` agar tidak lagi mengajarkan empty stderr sebagai kondisi normal.

Jangan mengubah evidence dry-run historis. Tambahkan catatan bahwa adapter baru berlaku untuk eksekusi berikutnya, bukan retroaktif.

## Rencana implementasi TDD

Ikuti red-green-refactor. Setiap task harus meninggalkan verify hijau atau didokumentasikan blocker-nya.

### Task 1 — Characterization red tests untuk empty stderr

Tambahkan/extend tests sebelum implementation:

1. Adapter test memakai fake repo root/fake runner yang exit 1 dengan stderr kosong tetapi menulis continuity error artifact. Assert adapter nonzero, stderr memuat drill, artifact path, root cause, action, dan tidak berakhir colon kosong. Pada HEAD sekarang test ini harus gagal.
2. Adapter test fake runner exit 1 tanpa artifact dan tanpa output. Assert stderr nonempty, kategori `runner_contract_error`, failure report ada. Tambahkan case exit 0 tanpa artifact untuk kategori `artifact_missing`.
3. Operator entrypoint test memakai drill command fake yang exit nonzero dengan stderr kosong. Assert error final memuat kategori/outputRoot/action dan tidak kosong setelah prefix.

Verifikasi awal: tests baru gagal karena alasan yang tepat.

### Task 2 — Runner failure diagnostics

Implementasi di `scripts/drill/run-drills.ts`:

- bungkus seluruh startup/dispatch/write artifact dalam error boundary, termasuk `parseArgs`, `mkdirSync`, dan `writeJson`; jangan biarkan raw stack menjadi satu-satunya output;
- normalisasi caught error menjadi `evidence.diagnostic`;
- pertahankan `errorMessage`/`errorStack`;
- tangani artifact write failure dengan stderr fallback nonempty dan exit nonzero;
- bila startup failure terjadi sebelum artifact dapat ditulis, stderr tetap menjelaskan operation/path.

Tests:

- unknown drill existing tetap pass dan kini memiliki diagnostic;
- induced artifact-write failure menghasilkan stderr actionable;
- redaction/tail unit tests.

### Task 3 — Adapter structured propagation

Implementasi di `scripts/exact-money-drill-command-adapter.mjs` tanpa dependency baru:

- inspect artifact even on nonzero;
- classify artifact missing/unreadable/invalid/status failure;
- write atomic `exact_money_drill_command_failure.json`;
- deterministic stderr one-liner;
- timeout classification;
- redacted bounded tails.

Tests memakai fake runner ts/js di temporary repo root:

- drill error artifact propagate;
- no artifact pada nonzero dan pada exit zero;
- malformed JSON;
- valid JSON wrong shape;
- exit zero dengan artifact `status !== 'pass'`;
- missing required argument/missing canonical runner menghasilkan `adapter_configuration` atau stderr actionable bila artifact root belum diketahui;
- child spawn error;
- timeout kecil;
- failure report write failure fallback;
- success path byte behavior existing tetap pass.

### Task 4 — Operator entrypoint composition

Implementasi di `src/db/exact-money-operator-entrypoint.ts`:

- buat/propagate `KASIR_DRILL_COMMAND_RUN_ID`;
- set timeout derived coherent;
- pada nonzero, baca failure report bila ada;
- jika tidak ada report, inspect expected artifact paths/status stdout/stderr availability;
- compose actionable error dalam prefix existing;
- pertahankan missing-artifact check setelah exit zero;
- shallow validate keempat artifact sebelum `writeExactMoneyDrillEvidenceBundle`, termasuk direct `--drill-*` paths.

Tests:

- fake command menulis failure report → exact fields muncul;
- fake command kosong total → fallback nonempty/actionable;
- missing artifact after zero → path/action jelas;
- direct `--drill-*` non-pass/invalid artifact gagal sebelum bundle ditulis dan pesan memuat artifact detail;
- timeout kecil terklasifikasi dan tidak menunggu real timeout;
- redaction tidak bocor;
- artifact valid pass path existing `tests/exact-money-operator-entrypoint.test.ts:571-604` tetap pass.

### Task 5 — Enrichment snapshot/scratch errors

Implementasi enrichment di `src/backup/service.ts`, `scripts/em5-restore-drill-lib.ts`, `scripts/em5-rehearse-migration.ts`, dan `src/backup/restore-drill.ts` sesuai desain.

Tests:

- unit failure create snapshot memakai invalid/unwritable target yang deterministic;
- Windows-path-length mapping dapat diuji di formatter/unit level tanpa bergantung OS;
- ENOSPC child negative probe atau deterministic write-failure test memastikan failureReason menyebut scratch write/free-space/cleanup/production not touched;
- rehearsal snapshot/rollback drill error artifact membawa diagnostic category.

### Task 6 — N1/N3 closeout kecil dan validator evidence detail

1. Ubah prioritas reason selection di `src/backup/protected-service.ts:1060-1072` sehingga canonical hash/manifest/signature failure tidak tertutup payload mismatch.
2. Perkuat failure reason ENOSPC/scratch write.
3. Perkuat `validateExactMoneyDrillEvidenceBundle` agar non-pass artifact error membawa diagnostic/errorMessage/artifact path.

Tests:

- regression N1 existing negative test expectation diperbarui/ditambah untuk mismatch kombinasi;
- validator unit test non-pass artifact memuat root cause;
- pass artifact validation tetap byte/semantic unchanged.

### Task 7 — Docs/preflight/runbook synchronization

- Sinkronkan Appendix A adapter byte-copy.
- Update troubleshooting row dan caveat observability.
- Perkuat preflight adapter check/hash bila repo root tersedia.
- Tambahkan operator doc singkat cara membaca `exact_money_drill_command_failure.json` dalam runbook/ops docs existing. Jangan membuat dokumen audit duplicative baru kecuali diperlukan evidence closeout lane.

### Task 8 — Final regression dan evidence closeout

- Jalankan `npm run verify` penuh.
- Jalankan positive chain probe yang relevan bila feasible, minimal unit/integration drill adapter tests.
- Catat flaky Windows `database is locked` pada multiprocess/EM7 bila terjadi; jangan menyembunyikan kegagalan.
- Commit implementation di branch lane, tanpa push kecuali Patrick eksplisit meminta.

## Invariant yang harus tetap dijaga

1. Fail-closed: artifact missing/unreadable/invalid/non-pass tidak pernah boleh dianggap pass.
2. Adapter tetap stop pada drill gagal pertama; jangan melanjutkan chain dan jangan memfabrikasi artifact drill berikutnya.
3. Success path tidak berubah secara semantik: empat artifact pass dan bundle evidence valid.
4. Migration precondition binding installation/schema/app/window/backup/trust anchor tidak berubah.
5. Tidak ada secret/signing key/env dump dalam artifact/report/stderr.
6. Evidence historis dry-run tidak direwrite; dokumentasi baru harus membedakan adapter lama/baru.
7. Exact-money static guard (`npm run check:exact-money-static`) tetap pass.
8. Jangan mengubah package dependencies atau menambah service observability eksternal.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- repro adapter nonzero dengan stderr child kosong menghasilkan operator error nonempty berisi drill, category, artifact/report path, root cause/unknown yang jelas, dan next action;
- artifact missing/malformed/invalid/unreadable memiliki kategori berbeda yang dapat diuji;
- adapter configuration error tidak lagi muncul hanya sebagai raw Node stack;
- artifact write failure runner menghasilkan stderr actionable;
- timeout outer/inner coherent dan timeout test tidak memerlukan menunggu menit nyata;
- continuity-shaped `VACUUM INTO` failure membawa operation, path/pathLength, dan shorter-scratch-root action;
- ENOSPC scratch failure dan manifest/payload mismatch reason selection memenuhi N3/N1 scoped closeout;
- `validateExactMoneyDrillEvidenceBundle` tidak membuang error detail artifact non-pass;
- entrypoint menolak artifact non-pass/invalid sebelum menulis bundle, baik dari adapter maupun direct `--drill-*` paths;
- semua pass-path tests lama tetap hijau;
- Appendix A adapter dan canonical adapter byte-identical;
- `npm run verify` dilaporkan exact;
- commit final dibuat di branch lane tanpa push.

## Non-goals eksplisit

- Tidak mengimplementasikan path-safe internal snapshot/backup temp redesign; itu lane terpisah.
- Tidak membangun reaper/failure-evidence lifecycle untuk interrupted restore (N2/N4).
- Tidak redesign RTO measurement artifact atau menambah phase timing besar.
- Tidak menambah metrics/tracing backend.
- Tidak mengubah production migration execution owner gates atau menjalankan production migration.
- Tidak menduplikat dry-run end-to-end audit yang sudah ada.

## Deliverables

1. Implementation + tests untuk kontrak diagnostic di atas.
2. Sinkronisasi runbook/preflight yang relevan.
3. Laporan akhir berisi: root cause lama, perubahan kontrak, test matrix, hasil `npm run verify`, known residual gap/non-goals, dan commit hash lane.
