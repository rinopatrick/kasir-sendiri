# Ops Readiness Branch Reconciliation — 2026-12

- **Lane:** `chore/ops-readiness-reconciliation`
- **Base:** `origin/main` = `6fd5a13bd1a332551349620b072db0982bc77d7b` (`6fd5a13`, 2026-12-14, `merge: perf/piutang-outstanding-projection`)
- **Tanggal evidence:** 2026-12-14
- **Sifat review:** read-only terhadap branch lama; tidak ada cherry-pick/merge branch lama ke lane ini.
- **Scope:** dokumentasi readiness backup/restore dan evidence code/docs yang diperlukan untuk membuktikan status dokumentasi. Tidak ada business logic yang diubah.

## 1. Verdict akhir

**Tidak ada kerja yang perlu di-port.**

- `docs/operations-readiness-final` adalah lineage reviewed-final historis untuk `docs/design/backup-restore-operational-readiness.md`, tetapi isi substantifnya sudah diintegrasikan ke `origin/main` oleh `e3bc806 docs: integrate backup restore readiness package` lalu diperbarui oleh `e1c4150 docs: align backup capability status`.
- Tiga commit branch (`25a16cb`, `c6fda39`, `dffff5b`) bukan ancestor `origin/main` dan tidak punya stable patch-id yang exact sama dengan commit integration. Itu bukan evidence kerja hilang: integration dilakukan sebagai rewrite/squash manual dari lineage paralel, bukan cherry-pick commit-per-commit.
- Bukti cumulative lebih kuat daripada patch-id per commit: blob akhir branch dibandingkan dengan hasil `e3bc806` berbeda **hanya satu baris authority/canonical**. Baris itu sengaja diubah saat integrasi dari “canonical di branch `docs/operations-readiness-final`” menjadi “canonical sejak integrasi adalah file ini di branch `main`”.
- Setelah `e1c4150`, file di `main` hanya berbeda dari branch pada lima baris status. Kelima perbedaan itu adalah **update forward di `main`**, bukan konten branch yang hilang. Branch masih mengklaim backup/restore hanya `reserved-future` dan belum ada route/service; `main` dan implementation current menunjukkan permission backup inti sudah active serta local operator surface sudah ada.
- Karena itu branch lama **fully superseded**. Melakukan port apa pun dari branch akan menurunkan akurasi dokumentasi current, terutama status capability backup/restore.

**Hasil port:** tidak ada. Satu-satunya file yang ditambahkan di lane ini adalah dokumen reconciliation ini.

## 2. Baseline dan cara reproduksi evidence

Command utama yang dipakai:

```bash
git fetch origin --prune
git rev-parse origin/main docs/operations-readiness-final origin/docs/operations-readiness-final
git merge-base origin/main docs/operations-readiness-final
git rev-list --left-right --count origin/main...docs/operations-readiness-final
git log --reverse --format='%h %H %ad %s' --date=iso-strict origin/main..docs/operations-readiness-final
git diff --name-status origin/main...docs/operations-readiness-final
git log --format='%h %H %ad %s' --date=iso-strict origin/main -- docs/design/backup-restore-operational-readiness.md
git rev-parse origin/main:docs/design/backup-restore-operational-readiness.md \
  docs/operations-readiness-final:docs/design/backup-restore-operational-readiness.md \
  e3bc806:docs/design/backup-restore-operational-readiness.md \
  e1c4150:docs/design/backup-restore-operational-readiness.md
git diff --numstat docs/operations-readiness-final e3bc806 -- docs/design/backup-restore-operational-readiness.md
git diff --numstat docs/operations-readiness-final e1c4150 -- docs/design/backup-restore-operational-readiness.md
git show --format= --no-ext-diff <commit> | git patch-id --stable
```

Catatan interpretasi:

- `origin/main...branch` (three-dot) menunjukkan file seolah “added” karena merge-base branch berada sebelum file readiness ada di kedua lineage. Itu tidak berarti file absent di `main`; path yang sama sekarang ada di `main` melalui lineage integrasi paralel.
- Branch ini adalah lineage paralel terhadap `a019614`: `944d2e2` adalah parent bersama, lalu `a019614 docs: add backup restore readiness decision package` berkembang di sisi `main`, sedangkan `25a16cb` memulai draft review di sisi branch.
- Karena integration dilakukan manual/squash, stable patch-id branch tidak exact-match dengan commit `main`. Penilaian dilakukan pada cumulative final blob, diff line-level, dan apakah substansi commit masih ada di file current.

## 3. Peta branch dan integration lineage

| Item | Evidence | Kesimpulan |
|---|---|---|
| `origin/main` | tip `6fd5a13bd1a332551349620b072db0982bc77d7b` | baseline reconciliation |
| branch lama | local `docs/operations-readiness-final` dan remote `origin/docs/operations-readiness-final` sama-sama tip `dffff5b1343a0892ba4f225cb93b5e12c46ae8f1` | tidak ada divergence local/remote |
| merge-base | `944d2e2ceed9ab752eec198985a21c150f02ca91` (`fix: keep approval audit tables usable at desktop width`, 2026-12-06T11:00:37+07:00) | titik divergensi paralel |
| count | `git rev-list --left-right --count origin/main...docs/operations-readiness-final` = `586 3` | 3 commit branch-only secara hash; `main` sudah jauh maju |
| file branch-only sejak merge-base | `A docs/design/backup-restore-operational-readiness.md` | satu-satunya file yang perlu direview |
| initial main-side package | `a019614bbb8b665c492aa3a3aee022d81f096f7d` (`docs: add backup restore readiness decision package`, 2026-12-06T12:44:56+07:00), parent `944d2e2` | sibling paralel dari draft branch, ancestor `origin/main` |
| integration commit | `e3bc80657a9c79f0002ccfe32f477ec06a7b3b0a` (`docs: integrate backup restore readiness package`, 2026-12-06T20:38:04+07:00) | mengintegrasikan reviewed-final package ke `main` |
| alignment commit | `e1c41507a436af4a7da48672ac9873634d36b5b6` (`docs: align backup capability status`, 2026-12-06T23:12:40+07:00) | memperbarui status capability sesuai implementation yang lebih baru |
| current file | `origin/main:docs/design/backup-restore-operational-readiness.md` blob `5c20ef7daeebada5cf8c785b94ca39975c533e18` | identical dengan blob hasil `e1c4150`; tidak berubah lagi setelah alignment |

Evidence blob/line-count:

| Ref | Blob file readiness | Lines | Arti |
|---|---|---:|---|
| `docs/operations-readiness-final` | `10d296a968359cd74b2f7aea79747e328fe19b8d` | 661 | final reviewed branch lama |
| `e3bc806` | `cc6e833bc77162a9fc07b66b774c03b7cc48c2f6` | 661 | hasil integrasi di `main`; hanya satu baris canonical berbeda dari branch final |
| `e1c4150` | `5c20ef7daeebada5cf8c785b94ca39975c533e18` | 661 | hasil alignment capability status |
| `origin/main` | `5c20ef7daeebada5cf8c785b94ca39975c533e18` | 661 | current baseline; exact sama dengan `e1c4150` |

Diff cumulative yang relevan:

| Perbandingan | Numstat file readiness | Interpretasi |
|---|---|---|
| `docs/operations-readiness-final` vs `e3bc806` | `1 1` | satu-satunya delta adalah baris authority/canonical yang memang harus berubah setelah integrasi |
| `docs/operations-readiness-final` vs `e1c4150`/`origin/main` | `5 5` | empat delta tambahan adalah update status capability backup/restore; semuanya forward update di `main` |
| `e1c4150` vs `origin/main` | no diff untuk file ini | tidak ada drift readiness setelah alignment |

## 4. Lima delta branch-vs-`main` dan kenapa semuanya superseded

Satu-satunya delta substantif branch final terhadap `origin/main` adalah lima baris berikut. Tidak ada section, gate, threat model, runbook outline, atau owner question branch yang hilang dari `main`.

| Area | Branch lama | `origin/main` current | Keputusan |
|---|---|---|---|
| canonical authority | branch menyebut canonical Lane D adalah file di `docs/operations-readiness-final` | `main` menyebut canonical sejak integrasi adalah file di branch `main`, dan branch lama hanya sumber reviewed-final historis (`docs/design/backup-restore-operational-readiness.md:47`) | **superseded intentionally**; port akan mengembalikan authority ke branch stale |
| permission registry status | branch menyebut hanya `backup.create`/`backup.restore` ada dan berstatus `reserved-future` | `main` menyebut `backup.create/read/verify/copy/drill/restore` active dan remote-restricted, sedangkan `backup.export` tetap reserved (`docs/design/backup-restore-operational-readiness.md:227`) | **superseded by implementation** |
| operator surface | branch menyebut belum ada route/service nyata | `main` menyebut API, CLI, inventory metadata, snapshot verification, tracked local copy, dan non-production restore-file drill sudah ada; production activation/restore dan beberapa automation masih belum ada (`docs/design/backup-restore-operational-readiness.md:265`) | **superseded by implementation** |
| capability matrix status | branch menyebut dua key reserved-future belum cukup | `main` menyebut keys create/read/verify/copy/drill/restore kini active, sedangkan export/retention/hold/scheduler masih belum implemented (`docs/design/backup-restore-operational-readiness.md:353`) | **superseded by implementation** |
| readiness posture | branch menyebut code state lebih lemah karena backup/restore masih reserved | `main` menyebut backup foundation dan local operator surface sudah ada untuk manual create/list/verify/copy/non-production drill, tetapi production restore/activation, integrity gap report, owner break-glass integration final, dan off-device audit copy/marker belum ada (`docs/design/backup-restore-operational-readiness.md:416`) | **superseded by implementation**; current lebih precise dan tetap tidak overclaim production readiness |

Evidence implementation current yang membenarkan update di `main`:

- permission registry current menandai `backup.create`, `backup.read`, `backup.verify`, `backup.copy`, `backup.drill`, `backup.restore`, dan `backup.retire` sebagai `active` serta `remoteRestricted`; `backup.retention_hold` dan `backup.export` tetap `reserved-future` (`src/identity/permission-registry.ts:117-126`).
- local backup creation ada sebagai `createLocalBackup` (`src/backup/service.ts:186`) dan protected signed/encrypted path sebagai `createProtectedBackup` (`src/backup/protected-service.ts:250`).
- metadata list/verification ada di `listBackups` dan `verifyBackupSnapshot` (`src/backup/service.ts:225`, `src/backup/service.ts:232`).
- restore preparation/continuity control ada di `prepareRestoreIncarnation` (`src/backup/service.ts:348`).
- tracked local copy dan verifikasinya ada di `copyBackupToLocalDirectory`/`verifyBackupCopy` (`src/backup/service.ts:472`, `src/backup/service.ts:540`).
- capability matrix dibuktikan test current, termasuk scheduler/verifier/owner boundaries dan export/copy surfaces yang tetap fail-closed bila belum implemented (`tests/backup-capability-matrix.test.ts:17`, `tests/backup-capability-matrix.test.ts:50`, `tests/backup-capability-matrix.test.ts:63`, `tests/backup-capability-matrix.test.ts:78`, `tests/backup-capability-matrix.test.ts:184`).
- protected operator path memakai signed encrypted v2 path (`tests/backup-operator-protected.test.ts:94`, `tests/backup-operator-protected.test.ts:101`).
- authenticity/provenance, catalog tampering, rollback, dan negative cases memiliki coverage current (`tests/backup-authenticity.test.ts:43`, `tests/backup-authenticity.test.ts:71`, `tests/backup-authenticity.test.ts:196`, `tests/backup-authenticity.test.ts:329`).
- attachment/external-byte restore drill memiliki negative/positive coverage current (`tests/backup-attachment-restore-drill.test.ts:554`, `tests/backup-attachment-restore-drill.test.ts:592`, `tests/backup-attachment-restore-drill.test.ts:645`, `tests/backup-attachment-restore-drill.test.ts:682`).

Evidence documentation current juga lebih lengkap daripada branch lama:

- owner decisions lama ada di `docs/decisions/0013-backup-restore-owner-decisions.md`.
- gate consolidation ada di `docs/decisions/0018-backup-restore-gate-consolidation-brief.md`.
- consolidated final owner answers ada di `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`.
- implementation/current planning surface ada di `docs/design/backup-restore-v1-implementation-plan.md`, `docs/design/backup-restore-v1-owner-blockers.md`, `docs/design/backup-restore-substrate-implementation-plan.md`, `docs/design/attachment-backup-integration-plan.md`, dan `docs/runbooks/backup-key-custody.md`.

## 5. Keputusan per commit — `docs/operations-readiness-final`

Semua baris di bawah adalah **SUPERSEDED — do not port**. Tidak satu pun commit merupakan candidate cherry-pick karena branch final cumulative sudah terintegrasi dan kemudian di-forward-update di `main`.

| Commit branch | Subject | Stable patch-id branch | Isi utama commit | Status di `main` | Keputusan |
|---|---|---|---|---|---|
| `25a16cb468e94327b95f3bbf1fdc53c475e3c565` | `docs: add backup restore readiness decision draft` | `61270bc85fefb642b23622f13832749a363e43d5` | membuat draft readiness 539 lines: model operasional, taxonomy, artifact matrix, threat model G1-G13, runbook target, implementation gaps, owner questions | substansi yang survive sampai final sudah masuk file current melalui integrasi `e3bc806`; struktur dan gates masih ada di current (`docs/design/backup-restore-operational-readiness.md:290`, `docs/design/backup-restore-operational-readiness.md:659`) | superseded cumulative |
| `c6fda399d630e9887b4dfc078403d4fd151b5952` | `docs: harden backup restore continuity readiness` | `f1bc86279cae2c128b59d6b3867e57d6562b91a0` | menambah/mengeraskan clock trust/restore incarnation dan gates continuity/durability/compatibility G14-G17; menajamkan G9 | section current masih memuat `5.8`, `G9`, dan `G14`-`G17` (`docs/design/backup-restore-operational-readiness.md:209`, `docs/design/backup-restore-operational-readiness.md:410`, `docs/design/backup-restore-operational-readiness.md:475`, `docs/design/backup-restore-operational-readiness.md:488`, `docs/design/backup-restore-operational-readiness.md:501`, `docs/design/backup-restore-operational-readiness.md:514`) | superseded cumulative |
| `dffff5b1343a0892ba4f225cb93b5e12c46ae8f1` | `docs: close backup restore readiness review gaps` | `f08056dd171562a4b066f89f4e195e1d6767d7a0` | menutup review gaps dan menambah G18 authenticity/provenance/chain-of-custody | G18 ada di current (`docs/design/backup-restore-operational-readiness.md:528`); owner answer finalnya bahkan sudah consolidated di ADR 0019 | superseded cumulative |

### 5.1 `25a16cb` — draft awal readiness

Commit ini adalah sibling paralel dari `a019614`, bukan satu-satunya origin dokumentasi readiness. Commit menambahkan seluruh kerangka awal file readiness di branch lama. Karena commit berikutnya di branch menulis ulang/memperkeras draft tersebut, nilai portable-nya hanya bisa dinilai dari cumulative final blob, bukan dari patch awalnya secara terisolasi.

Evidence integration:

- branch final dan `e3bc806` sama-sama 661 lines;
- diff branch final vs `e3bc806` hanya `1 1` pada file readiness;
- hunk tersebut hanya mengganti kalimat authority/canonical;
- setelah integrasi, current `main` memang mendeklarasikan branch lama sebagai sumber reviewed-final historis (`docs/design/backup-restore-operational-readiness.md:47`).

Decision: **SUPERSEDED — do not port.**

### 5.2 `c6fda39` — continuity hardening

Commit ini menambahkan hardening continuity: clock trust/ordering/restore incarnation, activation/decommission/split-brain, replay continuity/anti-double-counting, durability/journal/sidecar lifecycle, schema/app compatibility/installer retention, dan timing audit tamper-evidence.

Semua topik itu ada di file current:

- `5.8 Clock trust, ordering, dan restore incarnation` (`docs/design/backup-restore-operational-readiness.md:209`)
- `G9 — Timing audit tamper-evidence` (`docs/design/backup-restore-operational-readiness.md:410`)
- `G14 — Activation/decommission dan split-brain control` (`docs/design/backup-restore-operational-readiness.md:475`)
- `G15 — Replay continuity dan anti-double-counting` (`docs/design/backup-restore-operational-readiness.md:488`)
- `G16 — Durability, journal mode, dan sidecar lifecycle` (`docs/design/backup-restore-operational-readiness.md:501`)
- `G17 — Schema/app compatibility dan installer retention` (`docs/design/backup-restore-operational-readiness.md:514`)

Tidak ada evidence bahwa versi branch memuat tambahan genuine yang absen dari `main`; diff final hanya lima baris stale di section 4.

Decision: **SUPERSEDED — do not port.**

### 5.3 `dffff5b` — review-gap closure dan G18

Commit ini menutup gap review terakhir dan menambahkan gate authenticity/provenance/chain-of-custody. Gate itu ada di current sebagai `G18 — Authenticity, provenance, dan chain-of-custody` (`docs/design/backup-restore-operational-readiness.md:528`).

Lebih penting lagi, `main` sekarang tidak hanya memuat pertanyaan/gate: ia sudah memuat consolidated owner answer untuk G18 di `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`, termasuk asymmetric signature keypair terpisah, signed manifest/verification hash yang dicopy ke owner-controlled write-protected/offsite catalog, production restore blocked bila authenticity tidak terverifikasi, dan tampered manifest/hash negative case wajib ditolak dalam drill. Implementation/test current juga sudah memiliki protected authenticity path dan negative cases seperti yang dirangkum di section 4.

Mengambil versi branch akan mengembalikan dokumentasi ke state sebelum owner decisions consolidated dan sebelum implementation capability status berkembang.

Decision: **SUPERSEDED — do not port.**

## 6. Kenapa patch-id tidak exact tetapi tetap tidak ada kerja hilang

Stable patch-id tiga commit branch:

- `25a16cb` = `61270bc85fefb642b23622f13832749a363e43d5`
- `c6fda39` = `f1bc86279cae2c128b59d6b3867e57d6562b91a0`
- `dffff5b` = `f08056dd171562a4b066f89f4e195e1d6767d7a0`

Commit `main` yang relevan:

- `a019614` = `cafa64b60aea5117257916c836585478194de651`
- `e3bc806` = `916a7c95782d8ed2954aeef2560694227164a7b8`
- `e1c4150` = `35c7a05041717bae127efd660e35d3d26cc8de0a`

Tidak ada exact match. Ini expected karena:

1. `25a16cb` dan `a019614` adalah sibling paralel dari parent yang sama (`944d2e2`), bukan patch yang sama di baseline yang sama.
2. `e3bc806` adalah integration/rewrite manual dari reviewed-final package ke lineage `main`, bukan cherry-pick tiga commit branch.
3. `e1c4150` sengaja memperbarui status capability setelah implementation berubah.

Oleh karena itu patch-id mismatch tidak cukup untuk menyatakan ada kerja hilang. Evidence controlling adalah cumulative final content: semua section substantif branch final ada di `main`, dan satu-satunya delta adalah canonical/status lines yang sudah sengaja diganti.

## 7. Keputusan per file

| File | Status di branch lama | Status di `origin/main` | Action di lane ini |
|---|---|---|---|
| `docs/design/backup-restore-operational-readiness.md` | final branch blob `10d296a...`; memuat reviewed-final readiness tetapi masih stale pada authority dan capability status | current blob `5c20ef7...`; memuat integrasi reviewed-final plus alignment implementation status dan canonical authority di `main` | **tidak diubah dan tidak di-port** |
| docs readiness/decision lain | tidak diubah oleh branch lama | `main` sudah memuat ADR 0013/0018/0019, implementation plans, blockers, substrate plan, attachment backup integration plan, dan key-custody runbook | tidak diubah |
| `src/**`, `tests/**`, `scripts/**` | di luar scope branch lama; hanya dibaca sebagai evidence status current | implementation current lebih maju daripada klaim branch lama | tidak diubah |

Tidak ada TDD port cycle karena tidak ada behavior atau dokumentasi genuine yang layak di-port. Scope perubahan lane ini memang documentation-only dan tidak menyentuh business logic.

## 8. Rekomendasi penghapusan branch

| Branch | Rekomendasi | Syarat/keyakinan |
|---|---|---|
| `docs/operations-readiness-final` | **safe to delete** local + remote setelah owner/maintainer membaca dokumen ini | Tip local dan remote sama (`dffff5b1343a0892ba4f225cb93b5e12c46ae8f1`); cumulative content sudah terintegrasi di `main`; lima delta sisanya adalah stale canonical/status lines yang tidak boleh dikembalikan. |

Hash tip yang dapat disimpan untuk audit trail:

- `docs/operations-readiness-final` = `dffff5b1343a0892ba4f225cb93b5e12c46ae8f1`

## 9. Verification reconciliation ini

Perubahan lane ini documentation-only: menambahkan satu file review tanpa mengubah `src/`, `tests/`, scripts, package metadata, schema, atau runtime configuration.

Verifikasi yang dijalankan:

- evidence git/blob/diff direproduksi dengan command di section 2;
- scope patch diverifikasi hanya menyentuh `docs/reviews/ops-readiness-reconciliation-2026-12.md`;
- whitespace/error patch diverifikasi dengan `git diff --cached --check` sebelum commit;
- worktree ini awalnya belum memiliki `node_modules`, jadi `npm ci` dijalankan untuk memasang dependency locked; tidak ada perubahan `package.json`/`package-lock.json`;
- `npm run verify` final **pass**: typecheck, exact-money static check, dan seluruh test `1628 pass / 0 fail`.

Catatan transien: run full pertama sempat gagal satu test timing-sensitive `tests/exact-money-em7-migration.test.ts` (`writer exclusion ... busy` vs `ok`) pada saat suite penuh; isolated rerun file itu pass `17/17`, lalu full `npm run verify` berikutnya pass `1628/1628`. Tidak ada code change dari lane ini, sehingga kegagalan transien itu bukan regression dokumentasi/implementation yang direview.
