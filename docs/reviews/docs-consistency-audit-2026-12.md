# Audit konsistensi dokumentasi — 2026-12

**Lane:** `audit-docs-consistency`  
**Base operasional:** `origin/main` / `cda1bab7543972058387e7589a914d3402a0e0d8`, plus koreksi docs-only lane ini  
**Tanggal audit:** 2026-12  
**Sifat lane:** read-only terhadap implementation surface. `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah.

## 1. Ringkasan eksekutif

Verdict: **dokumentasi operasional jauh lebih konsisten daripada saat `docs/reviews/docs-drift-audit-2026-12.md`, tetapi belum aman dijadikan satu sumber kebenaran tanpa triase.** Runbook migrasi produksi current menargetkan frozen implementation baseline yang masih valid pada HEAD; schema, command backup, npm scripts, dan sebagian besar cross-reference executable cocok. Namun ada lima masalah material:

1. **Indeks adversarial review masih berhenti di round 14 dan menyatakan `CURRENT — NO-GO` untuk key-substitution**, padahal runbook migrasi current mendokumentasikan disposition round 15 dan ada round 16 yang sama sekali tidak terindeks.
2. **Runbook automasi owner menyamaratakan `--report` untuk semua script**, padahal power-loss drill tidak memakai `--report` dan menulis evidence tetap di `--work-dir`.
3. **Ada dua ADR bernomor 0023** untuk keputusan berbeda, sehingga shorthand `docs/decisions/0023` dan `keputusan 0023` menjadi ambigu tepat pada jalur migration/backup/POS draft.
4. **`docs/ops/conveyor-resume-brief.md` masih berada di direktori operasional tanpa banner arsip**, padahal state “terkini”-nya sudah jauh berbeda: schema, test count, wave kerja, dan versi Node semuanya salah untuk HEAD.
5. **Angka test count 1847 di dua runbook operasional tidak reproducible lagi pada descendant documentation/test-only yang menurut runbook masih valid** karena test suite HEAD sekarang 1870 pass. Ini bukan bukti regression, tetapi membuktikan absolute test count bukan invariant yang aman untuk gate dokumen.

Selain itu audit menemukan satu broken cross-reference serius di audit drift sebelumnya: file ADR `0018-backup-hardware-binding-owner-decision.md` yang dinyatakan `ACCURATE` tidak ada di HEAD maupun tree current; konten decision TPM/hardware-binding yang diringkas juga tidak ditemukan sebagai ADR current.

## 2. Scope dan metode

Scope sesuai tugas, diinventarisasi sebelum file audit ini dibuat:

- `docs/ops/*.md` — 9 file
- `docs/reviews/*.md` — 72 file pre-existing
- `docs/runbooks/*.md` — 4 file
- `docs/decisions/*.md` — 28 file

Total corpus scan awal: 113 dokumen. Audit membangun di atas `docs/reviews/docs-drift-audit-2026-12.md` dan tidak mengulang seluruh analisisnya. Pemeriksaan yang dilakukan:

1. Inventarisasi semua path target dan referensi markdown/inline `docs/`, `src/`, `scripts/`, `tests/`, `ops/` terhadap filesystem HEAD.
2. Lintas-periksa semua referensi `npm run ...` terhadap `package.json` scripts.
3. Lintas-periksa subcommand backup yang disebut dokumen terhadap union command aktual di `src/backup/cli.ts`.
4. Lintas-periksa schema/current implementation baseline terhadap `src/db/schema.ts` dan `src/db/exact-money-operator-entrypoint.ts`.
5. Membandingkan angka test count/static guard/schema/Node version/timing lintas dokumen.
6. Menghitung duplikasi exact-line dan 8-word shingles antar `docs/ops` dan `docs/runbooks`.
7. Memvalidasi implementation freeze: `git diff 762dc179d635e6ecc0c2acaf81738f74b40e02c6 HEAD -- src scripts package.json package-lock.json` menghasilkan **0 file**.
8. Menjalankan verifikasi subset dan `npm run verify` penuh; hasil ada di bagian 8.

Batasan: audit tidak menjalankan migration produksi, restore produksi, backup fisik/USB, atau browser QA. Klaim UI disampling pada runbook operasional current; review historis tidak dikoreksi in-place karena mereka evidence point-in-time.

## 3. Hasil scan otomatis yang tidak menjadi temuan

Hasil negative berikut penting agar scope tidak dibaca sebagai sampling kecil:

- **Markdown link internal:** 0 broken link pada 113 file target pre-existing.
- **Referensi npm script:** 163 referensi, 8 script unik (`verify`, `test:browser`, `typecheck`, `check:exact-money-static`, `test:em10-retired`, `backup:operator`, `piutang:reminder:daily`, `recovery:owner`); semuanya ada di `package.json:7-21`.
- **Subcommand backup yang dirujuk dokumen:** 0 subcommand invalid terhadap union command di `src/backup/cli.ts:19` dan `src/backup/cli.ts:47`.
- **Static guard current:** `exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries)`, cocok dengan angka current di `docs/ops/exact-money-production-migration-runbook.md:34` dan `:154`.
- **Schema current:** core `SCHEMA_VERSION = 25` di `src/db/schema.ts:21`; exact lane-local `901..905` dan `EXPECTED_SCHEMA em6:25` cocok dengan runbook/ADR current.
- **Implementation baseline runbook:** `762dc179d635e6ecc0c2acaf81738f74b40e02c6` adalah ancestor HEAD dan diff implementation surface terhadap HEAD kosong.
- **Artifact browser QA R6:** klaim “script committed” di `docs/reviews/browser-qa-r6-2026-12.md:27` valid; `artifacts/qa/r6-2026-12/targeted-probe.ts` tracked dan masih ada, bersama evidence yang disebut di `:34-40`.
- **Hash panjang yang tidak resolve sebagai commit** pada dua reconciliation doc bukan kesalahan: konteksnya memang blob hash file, misalnya `docs/reviews/identity-branch-reconciliation-2026-12.md:47-53` dan `docs/reviews/ops-readiness-reconciliation-2026-12.md:62-69`.
- **`docs/archive/README.md` di `docs/reviews/docs-drift-audit-2026-12.md:196`** adalah contoh proposal, bukan link operasional; tidak dihitung sebagai broken reference.

## 4. Temuan utama

### F-01 — P1: index adversarial review kontradiktif dengan gate documentation current dan belum memuat round 15/16

**Lokasi exact:**

- `docs/reviews/README.md:3` mengklaim file itu adalah “lifecycle map untuk seluruh adversarial review exact-money/integration batch”.
- `docs/reviews/README.md:5` menyatakan verdict production current tetap **NO-GO** sampai F1 key-substitution difix dan terverifikasi.
- `docs/reviews/README.md:23` menandai round 14 key-substitution sebagai **CURRENT — NO-GO**.
- `docs/ops/exact-money-production-migration-runbook.md:3` menyatakan round15-final awalnya NO-GO tetapi kelima OPEN kini CLOSED/dispositioned; verdict software transition PASS, sedangkan production tetap NO-GO karena owner/fisik/window.
- `docs/ops/exact-money-production-migration-runbook.md:35` memuat disposition per OPEN round15-final.
- `docs/reviews/adversarial-round16-2026-12.md:9` mendokumentasikan 9 probe baru dengan baseline implementation yang masih FAIL/MIXED untuk beberapa invariant; file ini tidak ada sama sekali di index.
- `docs/ops/README.md:8` justru mengarahkan operator bahwa `docs/reviews/README.md` “tetap menjadi lifecycle map adversarial review”.

**Kenapa ini masalah:** operator yang mengikuti hub resmi akan membaca round 14 sebagai gate current, sementara runbook migrasi memakai disposition round15-final. Sebaliknya, pembaca runbook dapat menganggap semua isu adversarial sudah selesai padahal round16 memuat FAIL/MIXED baru yang belum dimap status gate-nya. Ini bukan sekadar index tertinggal; dua dokumen active memberi jawaban berbeda tentang apa yang “current”.

**Rekomendasi:** regenerate `docs/reviews/README.md` sebagai lifecycle map lengkap: round14 superseded oleh verifikasi fix, round15-final historical NO-GO dengan pointer ke fix/disposition lanes, round16 characterization dengan kolom eksplisit “migration-gate relevant? yes/no/undetermined”. Jangan menyatakan software PASS tanpa qualifier selama FAIL/MIXED round16 belum didisposisi.

### F-02 — P1: pernyataan `--report` universal di runbook automasi owner tidak benar untuk power-loss drill

**Lokasi exact:**

- `docs/runbooks/owner-migration-automation.md:16-20` menyatakan semua script “dapat menulis evidence JSON bila diberi `--report`” dan operator harus **selalu pakai `--report`**.
- Contoh power-loss drill di dokumen yang sama justru tidak memakai `--report`: `docs/runbooks/owner-migration-automation.md:90-99`; evidence yang benar adalah `power-loss-physical-evidence.json` di workdir.
- Implementation actual menulis artifact fixed itu di `scripts/ops/power-loss-drill.ts:87-95`; tidak ada cabang `args.report` seperti preflight/post-smoke/USB rotation.
- `docs/ops/owner-execution-playbook.md:453` sudah mencatat drift ini, tetapi sumber runbooknya belum dikoreksi.

**Kenapa ini masalah:** operator yang mengikuti instruksi “selalu pakai `--report`” dapat mengira evidence power-loss tersimpan di path custom immutable yang sama seperti tiga script lain. Pada kenyataannya flag itu di-parse tetapi tidak dipakai oleh script power-loss, dan evidence tetap berada di workdir. Saat gate migration mengumpulkan bukti, operator dapat melampirkan file yang salah atau mengira evidence hilang.

**Rekomendasi:** pecah bullet menjadi dua kategori: preflight/USB/post-smoke memakai `--report`; power-loss drill menulis `power-loss-physical-evidence.json` di `--work-dir` dan tidak memakai `--report`. Jika perilaku immutable suffix juga berlaku untuk power-loss, dokumentasikan exact; jika tidak, jangan menyamaratakan.

### F-03 — P1: collision nomor ADR 0023 membuat referensi keputusan ambiguous

> **Disposition perbaikan 2026-12-16:** collision ini sudah diselesaikan dengan renumber ADR backup retention ke `docs/decisions/0028-backup-protected-retention-rotation.md`; ADR POS cart draft tetap canonical `0023`. Path `0023-backup-protected-retention-rotation.md` di bawah adalah evidence historis saat audit ditulis, bukan path current.

**Lokasi exact:**

- `docs/decisions/0023-backup-protected-retention-rotation.md:1` adalah ADR 0023 untuk retention backup.
- `docs/decisions/0023-pos-cart-draft-recovery-scoping.md:1` juga ADR 0023, untuk POS cart draft recovery.
- `docs/ops/owner-decision-packet-2026-12.md:65` merujuk hanya `docs/decisions/0023` tanpa suffix.
- `docs/decisions/0024-piutang-opname-draft-recovery-scoping.md:7` dan `:17` menyebut “keputusan 0023” tanpa path lengkap.
- `docs/ops/owner-execution-playbook.md:453` memilih interpretasi POS cart draft, tetapi tetap menyebut seolah hanya ada satu path lengkap; collision dengan ADR backup retention tidak disebut.

**Kenapa ini masalah:** kedua ADR sama-sama relevan dengan migration production: satu mengatur POS draft residual risk, satu mengatur retention protected backup. Referensi pendek yang dimaksudkan untuk POS draft dapat dibaca sebagai retention policy, sebaliknya citation audit tidak reproducible.

**Rekomendasi:** buat disambiguasi resmi. Karena ADR historis sebaiknya tidak diubah semena-mena, minimal tambahkan note canonical di kedua ADR dan perbarui referensi current menjadi path lengkap. Untuk ADR berikutnya, nomor harus unik; jangan memakai shorthand `0023` dalam dokumen operator.

### F-04 — P1: conveyor resume brief aktif tetapi “state terkini” salah besar untuk HEAD

**Lokasi exact:**

- `docs/ops/conveyor-resume-brief.md:5-9` menyebut state terkini `main b175aae+`, schema `v19+`, tests `1444/1444`, dan browser-quality signoff lama.
- `docs/ops/conveyor-resume-brief.md:21` menyebut wave berikutnya adversarial round 5 dan EM-8/9/10; pada HEAD adversarial round16 dan EM-10 retirement sudah ada.
- `docs/ops/conveyor-resume-brief.md:45` menyebut VPS Node 22+; package current mewajibkan Node `>=26.0.0 <27.0.0` di `package.json:23-25`.
- `src/db/schema.ts:21` current core schema adalah 25; verifikasi lane ini 1870 pass / 0 fail, bukan 1444.
- Audit drift sebelumnya sudah menandai dokumen ini **STALE-major** di `docs/reviews/docs-drift-audit-2026-12.md:101`, tetapi tidak ada banner/arsip di dokumen sumber.

**Kenapa ini masalah:** file berada di `docs/ops`, bukan arsip, dan judulnya menjanjikan prosedur resume untuk “sesi apapun”. Agent/operator baru dapat memakai Node salah, mengejar wave yang sudah selesai, atau salah membaca status main.

**Rekomendasi:** beri banner besar **HISTORICAL SNAPSHOT 2026-12-09 — DO NOT USE FOR CURRENT RESUME** atau pindahkan ke archive/index historis. Jika conveyor masih dipakai, buat resume brief baru berbasis HEAD.

### F-05 — P2: test-count absolute di runbook tidak reproducible pada descendant yang masih dianggap valid

**Lokasi exact:**

- `docs/ops/exact-money-production-migration-runbook.md:34` mencatat tests **1847 pass / 0 fail**.
- `docs/ops/exact-money-production-migration-runbook.md:152-155` mengulang `# tests: 1847 pass, 0 fail` sebagai verification repo penuh.
- `docs/ops/piutang-operations-runbook.md:496` juga mencatat test suite **1847 pass, 0 fail**.
- `docs/reviews/adversarial-round16-2026-12.md:122` kemudian mencatat **1864/1864**.
- Verifikasi fresh lane audit ini menghasilkan **1870 pass / 0 fail**.

**Konteks penting:** runbook migrasi secara eksplisit valid pada descendant dokumentasi yang tidak mengubah implementation surface (`docs/ops/exact-money-production-migration-runbook.md:25`). Tetapi lanes sesudahnya boleh menambah `tests/`; akibatnya absolute count berubah walaupun implementation surface sama dan validitas runbook tetap pass. Jadi angka 1847 benar sebagai evidence historis frozen runbook, tetapi **salah bila dibaca sebagai expected output current**.

**Rekomendasi:** pisahkan “evidence count pada saat freeze” dari “pass/fail invariant yang harus diverifikasi operator”. Operator cukup memerlukan exit 0 dan `fail 0`; bila count harus exact, test manifest juga harus ikut dibekukan atau runbook harus menyatakan count dapat berubah pada descendant documentation/test-only.

### F-06 — P1: audit drift sebelumnya memuat referensi ADR yang tidak ada dan meringkas decision yang tidak terbukti ada

> **Disposition perbaikan 2026-12-16:** row audit drift sudah dikoreksi untuk menunjuk ADR 0018 yang benar-benar ada (`0018-backup-restore-gate-consolidation-brief.md`) sebagai decision-prep, dengan ADR 0019 sebagai owner-decision constraint current. Path hardware-binding di bawah adalah evidence historis atas citation yang salah, bukan path current.

**Lokasi exact:**

- `docs/reviews/docs-drift-audit-2026-12.md:111` menyebut `docs/decisions/0018-backup-hardware-binding-owner-decision.md` dan menilai dokumen itu `ACCURATE`.
- File tersebut tidak ada di HEAD. Yang ada adalah `docs/decisions/0018-backup-restore-gate-consolidation-brief.md` dan `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md`.
- Search lintas `docs/`, `src/`, `scripts/`, `tests/` tidak menemukan decision TPM v1 / hardware-token binding seperti ringkasan pada baris itu; yang ada adalah keputusan envelope/asymmetric hybrid di `docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:13`.

**Kenapa ini masalah:** ini bukan hanya link mati. Audit sebelumnya memberi label `ACCURATE` pada decision record yang tidak dapat diverifikasi, sehingga pembaca dapat mengira ada owner decision hardware-binding yang binding. Ini mengurangi kepercayaan pada audit drift sebagai sumber triase.

**Rekomendasi:** tambahkan errata/disposition pada audit baru (dokumen ini) dan jangan mengutip baris itu. Bila memang ada decision hardware-binding di luar repo, harus dimasukkan sebagai ADR resmi atau dinyatakan bukan decision repo.

### F-07 — P2: duplikasi command migration/playbook saat ini konsisten tetapi tidak punya guard anti-drift

**Lokasi exact duplikasi literal:**

- Baseline validation: `docs/ops/exact-money-production-migration-runbook.md:18-22` vs `docs/ops/owner-execution-playbook.md:302-306`.
- Preflight command: `docs/ops/exact-money-production-migration-runbook.md:186` vs `docs/ops/owner-execution-playbook.md:351`.
- Post-migration smoke command: `docs/ops/exact-money-production-migration-runbook.md:702` vs `docs/ops/owner-execution-playbook.md:393`.

**Penilaian:** saat ini ketiganya identik dan playbook secara eksplisit menyatakan detail literal tetap ada di runbook induk (`docs/ops/owner-execution-playbook.md:325`). Ini bukan kontradiksi aktif. Namun scan duplikasi menemukan 34 shared 8-word shingles antara kedua dokumen, dan command operasional adalah jenis konten yang paling berbahaya bila nanti berubah hanya di satu tempat.

**Rekomendasi:** pertahankan duplication hanya bila ada generated include/checksum test dokumentasi, atau tambahkan komentar machine-checkable yang mengikat blok playbook ke section runbook induk.

### F-08 — P2: dua ambiguitas wording operasional dapat disalahbaca sebagai capability otomatis

1. `docs/ops/owner-decision-packet-2026-12.md:71` menyebut “Backup retention control plane sudah otomatis”. Ini benar untuk logika revalidation/prune ketika command retention dijalankan, tetapi `docs/ops/backup-operations-runbook.md:48` menegaskan tidak ada scheduler/daemon backup dan jadwal harian masih manual. Rekomendasi: ubah wording menjadi “retention control-plane logic sudah implemented; scheduling/backup creation belum otomatis”.
2. `docs/ops/owner-decision-packet-2026-12.md:73` menyebut lane `validate-owner-drills`; itu memang merge lane historis, bukan command. `docs/ops/owner-execution-playbook.md:453` sudah memperingatkan jangan memperlakukan nama itu sebagai command owner. Rekomendasi: tulis “lane merge `x/validate-owner-drills`” atau tautkan review validation yang dimaksud.

Keduanya bukan kontradiksi fatal, tetapi rawan dibaca owner non-teknis sebagai capability yang dapat dijalankan/berjalan otomatis.

## 5. Disposition temuan audit drift sebelumnya

Audit ini sengaja tidak menduplikasi `docs/reviews/docs-drift-audit-2026-12.md`; statusnya pada HEAD sekarang:

| Temuan lama | Status sekarang | Evidence |
|---|---|---|
| Exact-money runbook stale/gate salah arah (`docs/reviews/docs-drift-audit-2026-12.md:12`, `docs/reviews/docs-drift-audit-2026-12.md:71`, `docs/reviews/docs-drift-audit-2026-12.md:117-128`) | **CLOSED untuk klaim lama** | Runbook sudah diregenerasi pada baseline `762dc17`; positive PASS dan disposition round15 ada di `docs/ops/exact-money-production-migration-runbook.md:3`, `docs/ops/exact-money-production-migration-runbook.md:33-35`. Masalah tersisa adalah index review stale (F-01), bukan runbook lama yang sama. |
| Backup key custody tidak executable (`docs/reviews/docs-drift-audit-2026-12.md:91`, `docs/reviews/docs-drift-audit-2026-12.md:148-155`) | **CLOSED** | CLI kini mengekspos rotate/retire signing+recovery (`src/backup/cli.ts:19`, `src/backup/cli.ts:47`) dan runbook custody current memuat prosedur provision/export/register/rotate/retire mulai `docs/runbooks/backup-key-custody.md:34-150`. |
| Conveyor resume stale (`docs/reviews/docs-drift-audit-2026-12.md:101`) | **STILL OPEN / lebih stale** | Lihat F-04. |
| Rekomendasi archive/index historical (`docs/reviews/docs-drift-audit-2026-12.md:196`) | **OPEN systemic** | `docs/archive/README.md` masih belum ada; dokumen historical tetap bercampur dengan active ops/reviews. |
| Klaim `docs/decisions/0018-backup-hardware-binding-owner-decision.md` accurate (`docs/reviews/docs-drift-audit-2026-12.md:111`) | **NEW DEFECT di audit lama** | Lihat F-06. |

## 6. Koreksi langsung yang dilakukan lane ini

Satu koreksi docs-only diizinkan karena broken reference minor dan sudah di-commit terpisah:

- Commit `914cbb1` — `docs(ops): perbaiki referensi test piutang`
- `docs/ops/piutang-operations-runbook.md:461` sebelumnya memanggil `tests/receivable-reminders-integration.test.ts`; file itu tidak ada di HEAD maupun history tree current. Referensi dihapus karena enam file test lain sudah menghasilkan exactly 54 pass sesuai klaim.
- Verifikasi koreksi: `node --test tests/receivable-reminders-whatsapp.test.ts tests/receivable-reminders-cli.test.ts tests/receivable-reminders-engine.test.ts tests/receivable-reminders-service.test.ts tests/receivable-reminders-http.test.ts tests/client-piutang-reminder-model.test.ts` exit 0, **54 pass / 0 fail**.

Tidak ada koreksi lain yang dilakukan karena temuan sisanya substantive/status drift, bukan typo minor atau broken reference sederhana.

## 7. Rekomendasi prioritas

1. **P1 — regenerate review index** dan tambahkan lifecycle/disposition round15/16 sebelum operator memakai gate documentation.
2. **P1 — koreksi section evidence script di `owner-migration-automation.md`** agar power-loss drill tidak digeneralisasi `--report`.
3. **P1 — putuskan disambiguasi ADR 0023** dan perbarui referensi operator ke path lengkap.
4. **P1 — arsipkan/banner `conveyor-resume-brief.md`** atau buat brief current baru.
5. **P2 — beri errata pada audit drift lama** untuk referensi ADR 0018 hallucinated/nonexistent.
6. **P2 — berhenti memakai absolute test count sebagai expected invariant** pada dokumen yang valid di descendant test-only.
7. **P2 — buat archive index atau lifecycle banner lintas review non-adversarial**, bukan hanya round adversarial.

## 8. Verifikasi lane audit ini

Dependency worktree awalnya belum terpasang, jadi `npm run verify` pertama gagal sebelum test karena `tsc` tidak ditemukan. Sesuai dokumentasi repo, dependency dipasang dengan:

```powershell
npm ci --no-audit --no-fund
# exit 0; 27 packages added; 0 vulnerabilities
```

Kemudian verifikasi penuh dijalankan:

```powershell
npm run verify
# exit 0
# typecheck: pass
# exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries)
# tests: 1870 pass, 0 fail, duration_ms 74469.7428
```

Verifikasi penuh di atas adalah run fresh setelah dokumen audit ini ditulis.

Verifikasi tambahan:

```powershell
node --test tests/receivable-reminders-whatsapp.test.ts tests/receivable-reminders-cli.test.ts tests/receivable-reminders-engine.test.ts tests/receivable-reminders-service.test.ts tests/receivable-reminders-http.test.ts tests/client-piutang-reminder-model.test.ts
# exit 0; 54 pass / 0 fail
```

Implementation freeze tetap terjaga: diff `762dc179d635e6ecc0c2acaf81738f74b40e02c6..HEAD` untuk `src/`, `scripts/`, `package.json`, dan `package-lock.json` adalah 0 file. Satu-satunya perubahan lane sebelum dokumen ini adalah koreksi docs-only pada `docs/ops/piutang-operations-runbook.md`.
