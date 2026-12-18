# Artifact CAS/retention contract — self-review R1 — 2026-12

Tanggal: 2026-12
Lane: `plan-artifact-cas-retention-contract`
Base/anchor terverifikasi: `5c9cc5f7d8c181d621c17f584081702105c21aa3`
Status: **docs-only design lane review; implementation freeze tetap tertutup; bukan owner approval; bukan implementation-ready claim; bukan production GO**
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Hanya tiga file deliverable baru yang dibuat:

1. `docs/ops/artifact-cas-retention-contract-2026-12.md` — design contract XG-16/XG-17/XG-23 dengan opsi dan consequence exact;
2. `lane-prompts/post-migration/26-artifact-cas-retention.md` — dispatch implementation lane masa depan, gated pada owner decisions;
3. dokumen ini — self-review, traceability, adversarial self-check, dan verifikasi.

Tidak ada file lain yang dibuat/diubah. Dokumen owner (`owner-decision-worksheet-2026-12.md`, `owner-decision-packet-2026-12.md`) sengaja **tidak** diedit karena di luar scope lane; contract section 14 hanya menyediakan referensi entry yang harus ditambahkan lane dokumen owner-packet berikutnya.

## 0. Ringkasan verdict

- **Coverage tugas:** lengkap terhadap instruksi lane. Seluruh topik yang diminta — approved artifact root/path ceiling/filesystem behavior, content-addressed layout, replication quorum, degraded mode policy, retention/encryption/destruction, owner-chosen restore window, verification interval, restore/rebuild drills, chain-of-custody relocation, pemisahan EM6 sidecars vs signed boundary/copy artifacts vs federated projection artifacts, storage measurement, cleanup evidence, owner decision worksheet references — punya section eksplisit di contract dengan opsi + consequence exact.
- **Policy neutrality:** terjaga. Tidak ada opsi final yang dipilih; tidak ada angka owner-open yang diisi. Satu-satunya nilai yang dinyatakan sebagai floor adalah nilai yang sudah authoritative pada dokumen desain upstream (federated §11, copy-forward §13/§14/§15/§20, EM6 R3, governance), dan contract menamai mereka "design floor" dengan aturan bahwa pelemahan floor adalah amendment upstream, bukan opsi bebas.
- **Non-claims:** terjaga. Contract section 16 eksplisit: bukan keputusan owner, bukan implementation-ready, bukan production GO, tidak membuka freeze, tidak memutuskan owner gate lain.
- **Verdict lane:** design contract selesai sebagai dokumen opsi. XG-16/XG-17/XG-23 tetap terbuka sebagai keputusan owner; tidak ada bagian lane ini yang menutupnya.

## 1. Verifikasi repo/anchor/scope sebelum menulis

```text
worktree = C:\Users\patri\.t3\worktrees\kasir-sendiri\x-plan-artifact-cas-ret-da612bb249b313d1
HEAD = 5c9cc5f7d8c181d621c17f584081702105c21aa3
merge-base HEAD anchor = 5c9cc5f7d8c181d621c17f584081702105c21aa3 (identik — worktree tepat pada base)
branch = x/plan-artifact-cas-retention-contract
status awal = clean
```

Repo benar; anchor cocok exact; tidak ada mismatch.

## 2. Traceability sumber authoritative

Contract disusun setelah membaca penuh/targeted sumber berikut; tidak ada klaim yang diinventarisasi di luar sumber ini:

| Sumber | Bagian yang dipakai | Digunakan untuk contract section |
|---|---|---|
| `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` | §0 authority rules, §3 artifact producer/consumer matrix, §4 `_cf_session` binding, §5 sequencing, §6 register XG-16/17/23, §7 C-16/C-17/C-19, §8 residual risks | §0, §1, §15, §16 |
| `docs/ops/federated-reporting-bridge-design-2026-12.md` | §9 export publish authority + crash matrix, §11 artifact availability/CAS/backup exact (items 1–8), §19 acceptance gate | §2.2, §2.4, §4, §5, §6, §7, §8, §9 |
| `docs/reviews/federated-bridge-amendments-r3-2026-12.md` | OG-FB-07 exact wording (`restoreWindowMinutes` owner-chosen tanpa default desain; drill artifact contents), pola evidence owner gates | §8, §9, §14 |
| `docs/ops/copy-forward-engine-design-2026-12.md` | §13 disk/memory bounds, §14 path-length/environment preflight, §15 rollback/cleanup, §19 open owner decisions 1–12 (khususnya 3/4), §20.12 measurement model, §20.14 data-protection contract, §20.15 measurement-first numeric decisions, §20.17 evidence preservation | §2.3, §2.5, §3, §10, §12, §13 |
| `docs/ops/em6-streaming-redesign-2026-12.md` | R3-02 workspace retention, R3-04/§4 artifact layout/chunking constants/write order/crash reconciliation, §4.1.1 path portability contract, R3-09 relocation chain-of-custody, R3-10 failure evidence sealed, §2.2.3 canonical small-object labels, disk besar notes | §1, §2.1, §2.2, §4, §10, §11, §12, §13 |
| `docs/ops/production-copy-governance-2026-12.md` | §4 copy types/lifecycle/larangan, §5 path pendek Windows, §6 encryption decision owner, §7 inventory fields, §8 hash custody, §9 access logging, §10 privacy minimization, §11 retention/destruction exact | §2.3, §2.5, §3, §10, §13 |
| `docs/ops/backup-operations-runbook.md` | §7 rotasi USB-A/USB-B dua copy offsite terpisah, §8 drill cadence, §11 retention 7 daily + 4 weekly + 12 monthly dry-run/execute | §5, §7, §9, §13 |
| `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` | §9 trust bundle/custody/fingerprint external | §1, §2.1 |
| `docs/ops/exact-money-production-migration-runbook.md` | artifact root per slice `artifacts-em6..em10`, no-overwrite canonical names | §2.3, §3.2 |
| `docs/ops/owner-decision-worksheet-2026-12.md` | format keputusan owner (opsi+akibat+isian+checklist+paraf), entries existing berhenti di D6, ringkasan akhir | §14 |

## 3. Adversarial self-check terhadap contract

Serangan yang dilakukan terhadap draft sendiri, dan hasilnya:

### A-01 "Contract secara tidak sengaja memilih policy"

**Serangan:** floor federated §11 (dua copy, 24 jam/restart) ditulis sebagai invariant — apakah ini diam-diam memutuskan XG-23?
**Pertahanan:** tidak. XG-23 adalah operational *acceptance* gate: owner menerima/menguatkan posture yang sudah menjadi design floor federated R3, atau menolaknya — yang berarti production availability claim tidak dapat dibuat. Contract section 0.4 menamai aturan ini eksplisit: pelemahan floor memerlukan amendment upstream, bukan opsi bebas. Register XG-23 sendiri berbunyi "CAS/backup operational acceptance", konsisten dengan framing ini. Opsi yang benar-benar owner-open (independence definition, replica count di atas dua, write blocking, degraded policy, interval tightening, restore window angka, drill cadence) semuanya disajikan tanpa pilihan.
**Residual:** bila owner membaca floor sebagai fait accompli dan tidak sadar ia dapat menolak acceptance, worksheet entry D9 harus memuat opsi "belum menerima — production availability claim tidak dibuat" secara eksplisit. Ini dicatat untuk lane owner-packet pada contract section 14.2.

### A-02 "Kontradiksi dengan EM6 evidence layout"

**Serangan:** O-CAS1/O-CAS2 (unified/per-family CAS store) bertentangan dengan EM6 manifest-centric self-contained packages.
**Pertahanan:** contract section 4.2 menamai exact bahwa O-CAS3 adalah posture authoritative EM6 saat ini dan memilih O-CAS1/2 untuk EM6 adalah amendment desain EM6 dengan versioning document + golden vectors — bukan keputusan storage biasa. Tidak ada silent override.
**Residual:** owner dapat membaca tiga opsi sebagai setara padahal cost amendment-nya berbeda; consequence column sudah menyatakan ini, dan worksheet lane harus mempertahankan perbedaan itu dalam bahasa sederhana.

### A-03 "USB backup gap disamarkan"

**Serangan:** opsi replication offsite dapat terbaca seolah rotasi USB backup yang ada sudah meng-cover artifact migration.
**Pertahanan:** contract section 5.2 memuat catatan interaction eksplisit: `database_plus_external_bytes` ditolak rotasi USB pada HEAD (governance §4.3.3), sehingga artifact migration **tidak** terlindungi oleh rotasi backup existing; menganggap sebaliknya adalah klaim palsu. Opsi O23-A2/A3 mensyaratkan mekanisme transport artifact sendiri dengan verify evidence.

### A-04 "Restore window tanpa data"

**Serangan:** owner dapat mengisi `restoreWindowMinutes` arbitrary.
**Pertahanan:** contract section 8 menolak angka tanpa drill evidence ("Angka tanpa drill bukti tidak memenuhi XG-23") dan section 12 menjadikan measurement precondition. Lane prompt 26 precondition 2 mengulang larangan menerima angka tanpa measurement ref.

### A-05 "Cleanup sweep terlalu berbahaya untuk ditawarkan"

**Serangan:** O-CLN2 automated sweep adalah destructive automation pada evidence.
**Pertahanan:** opsi disajikan dengan consequence exact (blast radius, negative tests wajib, scope awal kecil), dan precedented pada backup retention existing yang sudah memakai pola dry-run/owner-execute. Tidak dipilih; manual checklist tetap opsi setara.

### A-06 "Lane prompt 26 mendahului owner gate"

**Serangan:** keberadaan lane prompt implementation dapat dibaca sebagai implementation-ready.
**Pertahanan:** precondition keras nomor 1 adalah STOP total bila owner gates belum tertulis; dokumen ditutup dengan kalimat dispatch-conditional yang sama seperti lane 19. Lane prompt adalah dispatch instruction, bukan semantic authority (reconciliation §0.4).

### A-07 "Worksheet references melebihi scope"

**Serangan:** contract mengusulkan entries D7–D9a padahal tidak boleh mengedit worksheet.
**Pertahanan:** section 14 eksplisit menyatakan worksheet tidak diedit lane ini dan hanya menyediakan referensi untuk lane owner-packet berikutnya. Tidak ada file owner yang berubah — diverifikasi `git status` (lihat section 6).

### A-08 "Retention floor governance vs owner-open duration tumpang tindih"

**Serangan:** tabel retention class di section 10.2 dapat dibaca membebaskan owner menurunkan floor governance §11.1.
**Pertahanan:** header tabel menyatakan "owner-open di atas floor governance (floor tidak boleh dikurangi)"; baris rehearsal copies ditutup dengan "tidak owner-open di luar extension tertulis yang sudah diatur".

## 4. Residual risks / open items yang tidak ditutup lane ini

1. Seluruh opsi tetap terbuka; tidak ada keputusan owner. Worksheet entries D7–D9a belum ada sebagai dokumen isian — memerlukan lane owner-packet/worksheet.
2. Tidak ada measurement production/rehearsal baru yang dihasilkan lane ini; numeric owner-open menunggu WS-04.
3. Implementation storage layer belum ada dan freeze tetap tertutup; lane 26 belum dispatchable.
4. Contract tidak menguji executable correctness invariant storage (tidak ada implementation untuk dites); invariant dirangkum dari desain authoritative sebagai contract reading.
5. Interaksi dengan XG-06 (EM6 workspace/evidence retention detail), XG-18 (freeze/time budget), XG-25 (signing custody) dicatat sebagai interaction, bukan diselesaikan — ownership gates itu tetap pada register aslinya.
6. Bila owner memilih opsi yang menyiratkan schema/versioning change pada EM6 atau family lain (O-CAS1/2 untuk EM6, O-REL1), amendment lane tersendiri dengan compatibility matrix + golden vectors wajib sebelum implementation.

## 5. Konsistensi lintas-dokumen yang dicek

| Cek | Hasil |
|---|---|
| Vocabulary partition/temporal tidak disentuh; tidak ada istilah baru yang collide dengan reconciliation §1/§2 | pass — contract tidak mendefinisikan ulang `E0`/`H_T`/partition enums |
| Trust model separation konsisten dengan C-17 dan matrix §3 | pass — contract section 1/2 menguatkan, bukan melemahkan |
| Tidak ada contradiction baru dengan register XG lain | pass — XG-06/XG-18/XG-25 hanya dirujuk sebagai interaction dengan ownership tetap |
| Lane prompt format mengikuti pola lane 19/20/21 (precondition keras, reading list, order, test plan, acceptance, out of scope, risks, outputs, dispatch-conditional) | pass |
| Tidak ada klaim line-number upstream tanpa verifikasi | pass — contract merujuk section/document, bukan line numbers |
| Tidak ada instruksi yang memerlukan perubahan file di luar tiga deliverable | pass |

## 6. Verifikasi lane docs-only

`npm run verify` pertama gagal environmental sebelum typecheck berjalan karena dependency belum terinstall pada worktree fresh:

```text
npm run verify
> tsc --noEmit
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Remediasi mengikuti preseden docs-only lanes (`ws03-cross-design-reconciliation-2026-12.md` §9): `npm ci --ignore-scripts`. Output: `added 27 packages, and audited 28 packages in 8s`; `found 0 vulnerabilities`. Perintah ini hanya membuat `node_modules/` lokal; `package.json` dan `package-lock.json` tidak berubah.

Run final setelah remediasi:

```text
npm run verify
npm run typecheck                 PASS (tsc --noEmit)
npm run check:exact-money-static  PASS (hanya baselined debt existing sesuai baseline repository)
npm test                          PASS
tests 1941
suites 0
pass 1941
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 101198.9749
exit 0
```

Static exact-money checker mencetak `baselined debt` existing (misalnya referensi kolom retired EM10 pada `src/accounting/*` dan REAL columns pada `src/db/exact-money-em7-migration.ts`) sesuai baseline repository; gate akhir exit 0.

`git status` akhir menunjukkan hanya tiga file deliverable baru sebagai untracked; tidak ada perubahan tracked pada `src/`, `scripts/`, `package.json`, `package-lock.json`, atau dokumen lain. `node_modules/` tidak masuk git (ter-ignore).

Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau pada worktree ini; ia **bukan** bukti implementation WS-01/WS-02/WS-03 mana pun, bukan bukti storage contract executable, dan bukan production readiness evidence.
