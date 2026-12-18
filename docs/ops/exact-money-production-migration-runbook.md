# Runbook Operator: Migrasi Produksi Exact-Money EM-6..EM-10

> **STATUS: superseded / pending-r2-program untuk migration produksi monolitik.** Evidence scaling baru di `docs/reviews/migration-scaling-curve-2026-12.md` membuktikan chain EM-6..EM-10 saat ini **tidak memiliki completion finite** pada skala produksi: EM-6 gagal deterministic `RangeError: Invalid string length` pada fixture 100k/250k sales dan heap-OOM/exit 134 pada 500k. Produksi owner sekitar 2,9 juta sales. Bahkan lower-bound evidence-only sekitar 81–84 menit sudah melampaui budget chain monolitik T+10→T+68 yang hanya 58 menit. Dokumen ini tidak boleh dipakai untuk menjadwalkan atau menjalankan window migration produksi monolitik. Konten dipertahankan sebagai evidence historis/referensi kontrol; keputusan arsitektur pengganti menunggu program-r2, dengan `docs/ops/archive-cutoff-migration-design-2026-12.md` sebagai desain kontingensi yang belum GO.

**Status dokumen: historical frozen-HEAD operator runbook; superseded / pending-r2-program untuk eksekusi produksi monolitik; BUKAN otorisasi otomatis. Lifecycle R1: `HISTORICAL-EVIDENCE` + `SUPERSEDED` untuk production monolitik.** Positive-chain packaged production CLI EM-6..EM-10 diverifikasi PASS end-to-end pada fixture/validation frozen HEAD `762dc179d635e6ecc0c2acaf81738f74b40e02c6`, tetapi evidence scaling terbaru membuktikan chain yang sama gagal deterministic pada 100k/250k sales dan fatal heap-OOM pada 500k sales. Verdict software historis pada fixture: **PASS**. Verdict production untuk chain monolitik ini: **NO-GO tanpa memandang owner gates** karena tidak ada completion finite pada skala produksi. Jangan menjalankan bagian 5–11 sebagai rencana migration produksi; gunakan hanya sebagai evidence historis, referensi invariant/gate, dan bahan desain program-r2.

## 1. Target commit dan batas validitas

Baseline implementasi yang diverifikasi untuk runbook ini:

```text
762dc179d635e6ecc0c2acaf81738f74b40e02c6
```

Commit dokumentasi anak yang memuat file ini **bukan** target implementasi kedua. Operator boleh membaca runbook dari commit implementasi tersebut atau dari commit dokumentasi anak, tetapi hanya jika implementation surface persis sama. Sumber kebenaran target tetap hash implementasi di atas; jangan mengganti hash ini dengan hash commit dokumentasi.

Dari root repo, operator memverifikasi checkout dengan:

<!-- migration-command-guard id="baseline-validation-v1" role="canonical" counterpart="docs/ops/owner-execution-playbook.md" -->
```powershell
$ImplementationBaseline = "762dc179d635e6ecc0c2acaf81738f74b40e02c6"
git merge-base --is-ancestor $ImplementationBaseline HEAD
if ($LASTEXITCODE -ne 0) { throw "checkout is not the documented baseline or its descendant" }
git diff --exit-code $ImplementationBaseline HEAD -- src scripts package.json package-lock.json
if ($LASTEXITCODE -ne 0) { throw "implementation surface differs; runbook invalid" }
```
<!-- end-migration-command-guard id="baseline-validation-v1" -->

> **Anti-drift guard migration commands.** Blok fenced PowerShell yang diberi marker `migration-command-guard` berperan canonical dan harus tetap byte-identical dengan `docs/ops/owner-execution-playbook.md`. Bila command berubah, update kedua file pada marker dengan id sama dalam commit yang sama; jangan memperbaiki hanya satu sisi.

Runbook valid hanya pada baseline di atas dan descendant dokumentasi yang tidak mengubah implementation surface (`src/`, `scripts/`, `package.json`, `package-lock.json`). Dengan demikian range validitas eksplisit adalah mulai commit `762dc179d635e6ecc0c2acaf81738f74b40e02c6` inklusif sampai tepat sebelum commit pertama yang mengubah implementation surface atau gate evidence; dokumen invalid segera pada commit itu. Yang wajib kosong adalah diff implementation surface terhadap baseline. Bila diff tidak kosong, checkout bukan descendant, atau command gagal, dokumen ini kedaluwarsa dan harus diregenerasi/diverifikasi ulang. Jangan menambal hash, mengedit artifact, menyalin output lama, atau memakai runbook ini pada implementation surface lain.

Catatan versioned test count: angka **1847 pass / 0 fail** di dokumen ini adalah evidence count pada frozen implementation baseline, bukan invariant exact untuk setiap descendant. Descendant documentation/test-only yang sah dapat menambah test sehingga total pass berubah. Gate operator pada checkout descendant adalah `npm run verify` exit `0`, typecheck/static guard pass, dan `fail 0`; jangan menganggap runbook invalid hanya karena jumlah pass lebih besar selama implementation-surface diff tetap kosong.

Tanggal verifikasi workspace: **2026-12-16 UTC** — re-verifikasi final frozen HEAD `762dc17`; positive-chain selesai `2026-12-16T04:00:04.051Z` dan verification JSON diregenerasi pada tanggal yang sama.

## 2. Gate status current — positive PASS, adversarial round15-final ter-disposition, owner/fisik tersisa

| Evidence/gate | Status akurat pada frozen HEAD |
|---|---|
| Positive-chain production | **PASS** pada frozen HEAD `762dc179d635e6ecc0c2acaf81738f74b40e02c6`: 12/12 langkah exit 0 sampai schema `905` dan EM-10 `retired`; report chain lengkap, artifact hash cocok audit anchor, integrity/FK clean; wall-clock total `663887.000ms`. Evidence machine-generated: `ops/exact-money-positive-chain/evidence/frozen-head-762dc17-summary.json`; index/hash/wall-clock: `ops/exact-money-positive-chain/evidence/frozen-head-762dc17-proof-index.json`. |
| Repo verification | **PASS** sesudah `npm ci` exact lockfile: `npm run verify` exit 0; `tsc --noEmit` pass; exact-money static guard `ok (249 files scanned, 66 baselined legacy debt entries)`; tests **1847 pass / 0 fail pada frozen-baseline evidence** (versioned count, bukan exact invariant descendant). Evidence probe command surface: `ops/exact-money-runbook-verification-762dc179d635e6ecc0c2acaf81738f74b40e02c6.json`. |
| Adversarial round15-final | Review asli `docs/reviews/adversarial-round15-final-2026-12.md` = **NO-GO, 15/20 CLOSED + 5 OPEN**. Pada frozen HEAD semua 20 attack cases **CLOSED/dispositioned untuk migration gate**: OPEN-1 aggregation collusion ditutup `0807aef8dc33f5d9b0f0f8da111623b3de927ac6`; OPEN-2+3 policy/review audit lineage ditutup `c3b8484064e562986bcb7272c88cdbf32c69093a`; OPEN-4 retention verify→prune TOCTOU ditutup `91fbd0fcca6daab37874f18fa829d315436088cf`; OPEN-5 POS draft hardening ditutup sebagai hardening/accepted-residual di `9996957f356bf4c4fca3e54757f625ff187df906`. Probe permanen `node --test tests/adversarial-round15-final.test.ts` pass **7/7** pada frozen HEAD. |
| Threat boundary wajib | Evidence anchor produksi disigning Ed25519 dan migration wajib menerima `--trusted-evidence-signing-key-fingerprint` dari custody owner eksternal. Ini menolak trigger-drop consistent forgery selama private key/fingerprint custody tidak dikuasai attacker. Boundary same-host tetap **tamper-evident, not tamper-proof**: SQLite trigger, hash, artifact manifest, dan audit anchor adalah coherence/tamper-evidence controls; attacker yang menguasai private signing key, sumber fingerprint, invocation operator, atau host cukup dalam untuk substitusi binary/custody evidence berada di luar klaim. Clone replay setelah consumption ditolak oleh database-file-instance single-use marker; clone byte-identical sebelum consumption tetap restore/rollback custody sah atau incident, bukan installation independen. |
| POS draft residual risk | OPEN-5 tidak dihapus dari threat model. Keputusan `docs/decisions/0023-pos-cart-draft-recovery-scoping.md`: payload v2 diminimalkan, base64url + scope-bound integrity menolak naive copy/edit dan tidak lagi plaintext JSON casual, tetapi **bukan encryption, bukan ACL, dan bukan defense terhadap same-origin JavaScript atau browser-profile access terampil**. Draft masih dapat dibaca/dihapus oleh attacker dengan akses browser profile/same-origin yang cukup. Owner harus menerima residual ini tertulis atau draft tidak boleh berisi data yang dianggap sensitif. |
| Syarat owner tersisa | accepted-risk tertulis untuk boundary same-host dan POS draft di atas, custody signing key/key rotation, maintenance window, USB copy custody, hardware/power drill fisik, dan smoke POS owner-approved. Tanpa owner acceptance eksplisit, production verdict tetap NO-GO. |

### BK-01 CLOSED — custody signing-key production executable end-to-end

BK-01 yang ditemukan saat regenerasi runbook `9996957` sudah ditutup pada implementation frozen HEAD ini oleh fix `34325dd` yang ter-merge sebagai `762dc17`. Lane custody sekarang sah, packaged, dan machine-verified; ia bukan lagi blocker software:

1. `src/backup/cli.ts` mengekspos packaged commands `provision-signing-key`, `export-signing-key`, `register-signing-key`, `rotate-signing-key`, dan `retire-signing-key` bersama recovery-key counterparts. Parser fail-closed tetap menolak secret material sebagai argument CLI.
2. `provision-signing-key` membuat active signing epoch owner-only dan menyimpan private material hanya sebagai OS-protected custody metadata; output/audit tidak memuat private key.
3. `export-signing-key` adalah lane yang memenuhi kebutuhan `--evidence-signing-key-file`: export plaintext Ed25519 private key hanya setelah explicit active public fingerprint confirmation, hanya ke path file baru pada drive lokal NTFS owner, dengan ACL current-user, sign/verify roundtrip, audit non-secret, dan cleanup fail-closed bila permission/readback/roundtrip/audit gagal.
4. `register-signing-key`, `rotate-signing-key`, dan `retire-signing-key` membuat lifecycle external owner-held key executable: registrasi public key Ed25519 saat tidak ada active epoch, rotasi atomic active→retired/active baru, serta retirement/compromise tanpa manual database mutation.
5. Prosedur operator executable sekarang ada di `docs/runbooks/backup-key-custody.md` sections 3–7. Dokumen itu adalah lane resmi untuk provision, export, registrasi external key, rotasi, retirement, dan compromise response; jangan memakai manual SQL, script ad hoc, atau wrapper baru.

Machine proof fresh pada frozen HEAD: `node --test tests/backup-signing-key-custody-e2e.test.ts tests/backup-production-wiring.test.ts` exit `0`, **13/13 pass / 0 fail**. Test end-to-end menjalankan real backup CLI child processes: provision active epoch, export owner-confirmed plaintext key file dengan ACL current-user dan sign/verify roundtrip, membuktikan signature yang dibaca dari file cocok public epoch, retirement provisioned epoch, registrasi external Ed25519 key, rotasi atomic, compromise retirement, dan preservasi public metadata historis. Evidence ringkas ada di `ops/exact-money-runbook-verification-762dc179d635e6ecc0c2acaf81738f74b40e02c6.json`.

Konsekuensi batas yang tetap berlaku: BK-01 CLOSED adalah closure software/custody lane, bukan bukti fisik bahwa owner sudah menyimpan key dengan benar. Positive-chain harness tetap memakai proof-only key fixture sehingga tidak boleh dijadikan custody production. Pada window produksi operator wajib memakai key owner nyata dari prosedur custody di atas, membaca fingerprint active dari custody/catalog independent, melepas media plaintext setelah window, dan membuktikan custody/signing evidence canonical melalui XG-25 pada worksheet R4 serta gate fisik bagian 10. Legacy OP-D3 hanya konteks/residue non-migration, bukan ratification migration.

### Positive-chain frozen HEAD — evidence hash dan wall-clock per fase

Harness yang dijalankan adalah `node scripts/prove-exact-money-positive-chain.ts --root C:/Users/patri/AppData/Local/Temp/pcp-frozen-762dc17-run1`; root berada di luar repo dan kosong sebelum run. Semua transition dieksekusi packaged production CLI. Wall-clock total `663887.000ms` (±11 menit 3.9 detik), final schema `905`, retirement report hash `95af5c0a565890a7e614d7a001b46124eaca19d0ba91773837f903c415adbc20`, summary SHA-256 `45fe2a8e7193fa1bd61367efdb4e33ad8e8c7df10a5361495d599db054da14c0`, proof-index SHA-256 `013fd8b14e1c963c920f13ae3e37e674c19567f34241e5f705fb437e2f2010a7`. Database fixture final SHA-256 `4565a7ea726395bfa6fa29a4f8dc43ecb0c9da6ce9b6442ffa07cbb19a053279`.

| Step | Schema | Exit | Verdict | Wall-clock | Report/activation hash |
|---|---:|---:|---|---:|---|
| `evidence-em6` | 25→25 | `0` | `pass` | `124535.000ms` | `—` |
| `em6-migrate` | 25→901 | `0` | `pass` | `443.000ms` | `51605fa7efaa796ddd45930217b4863d2ef0faff396c96ae89ca3a7af7f275c2` |
| `evidence-em7` | 901→901 | `0` | `pass` | `124477.000ms` | `—` |
| `em7-migrate` | 901→902 | `0` | `pass` | `429.000ms` | `91f42f237dd17fe25af7cb141f2cba29b3c1ec3167b8d610b4558c61924d33ea` |
| `evidence-em8` | 902→902 | `0` | `pass` | `124518.000ms` | `—` |
| `em8-migrate` | 902→903 | `0` | `pass` | `541.000ms` | `73a7e18b9802d56a937f741cdf62dd9989310d9096ec900d5c045e7922febf89` |
| `em9-control-ddl` | 903→904 | `0` | `pass` | `415.000ms` | `—` |
| `evidence-em9` | 904→904 | `0` | `pass` | `142800.000ms` | `—` |
| `em9-activate` | 904→904 | `0` | `pass` | `527.000ms` | `5430f6fc216a5b9a15dd09c3add12d857647db9d7b3e74ddf2c2d38f2a2595ed` |
| `em10-control-ddl` | 904→905 | `0` | `pass` | `473.000ms` | `—` |
| `evidence-em10` | 905→905 | `0` | `pass` | `143934.000ms` | `—` |
| `em10-retire` | 905→905 | `0` | `pass` | `534.000ms` | `95af5c0a565890a7e614d7a001b46124eaca19d0ba91773837f903c415adbc20` |

Artifact hash per file ada di `frozen-head-762dc17-summary.json` (`artifactHashes` per slice) dan exact-match dengan audit-anchor manifest; jangan menyalin hash artifact lama dari proof 2026-12-13 atau frozen HEAD sebelumnya.

### RB-01 — identity model yang benar: owner + installation + window

RB-01 lama disebabkan oleh equality process literal yang salah secara domain. Evidence generation dan migration execution memang dua invocation terpisah dengan peran berbeda; karena itu process name CLI tidak boleh menjadi ownership identity serial integration lock. Keputusan implementation pada `docs/decisions/0020-exact-money-serial-lock-owner-window-identity.md`:

- identity pemilik lock adalah owner actor + installation identity + execution window;
- artifact tetap harus schema/app/backup-bound, window exact, dan sealed setelah restore drill;
- `migrationActor` harus owner aktif dengan session aktif pada device aktif;
- `lockOwnerProcess` bukan ownership boundary; ia adalah provenance process yang mengakuisisi evidence lock;
- packaged migration gate mewajibkan provenance akuisisi itu persis `exact-money-operator-cli`;
- migration executor tetap mencatat process aktual `exact-money-production-migration-cli` pada report evidence.

Konsekuensi operasional:

1. Artifact genuine dari `node src/db/exact-money-operator-entrypoint.ts` dapat dikonsumsi `node src/db/exact-money-production-migration.ts` sebagai dua invocation dari owner yang sama pada installation/window yang sama.
2. Artifact yang dimarkah `exact-money-production-migration-cli` atau process lain ditolak sebelum DDL.
3. Artifact cross-owner, cross-installation, wrong-window, wrong backup/schema/app, wrong predecessor, atau artifact root yang bukan predecessor package committed tetap fail-closed.
4. Single-writer protection tidak dilemahkan: migration tetap memperoleh SQLite write exclusion, evidence tetap membuktikan quiet writer/rehearsal, dan dua migration CLI bersamaan terserialisasi menjadi tepat satu winner.
5. Evidence bersifat window-bound dan tidak reusable. Bila implementation diupgrade atau window berubah, generate ulang evidence melalui lane sah; jangan patch artifact.

**Larangan keras tetap berlaku:** jangan mengedit artifact JSON, hash, file serial lock, atau evidence index. Itu pemalsuan evidence. Jangan membuat wrapper/harness produksi baru untuk mengelilingi gate. Satu-satunya lane sah adalah dua packaged CLI yang didokumentasikan di sini.

**Keputusan operator:** GO hanya setelah semua gate di bagian 10 pass. Bila satu gate gagal, STOP dan ikuti troubleshooting/incident lane; jangan memulai atau melanjutkan mutation dengan patch manual.

## 3. Matriks capability machine-verified pada HEAD target

Matriks berikut diselaraskan dengan implementasi final pada `762dc179d635e6ecc0c2acaf81738f74b40e02c6`. Capability berikut diverifikasi pada frozen HEAD melalui command probes, positive-chain packaged-CLI harness, static guard, dan `npm run verify`; tabel ini menjelaskan kontrak source/runtime, bukan menggantikan test end-to-end.

| Capability | Fakta current |
|---|---|
| Evidence CLI entrypoint | `node src/db/exact-money-operator-entrypoint.ts` ada dan mem-parse slice `em6`, `em7`, `em8`, `em9`, `em10` |
| Schema evidence per slice | `em6=25`, `em7=901`, `em8=902`, `em9=904`, `em10=905` |
| Process evidence | evidence production ditandai `exact-money-operator-cli` |
| Production migration CLI | `node src/db/exact-money-production-migration.ts` ada |
| Production migration steps | `em6-migrate`, `em7-migrate`, `em8-migrate`, `em9-control-ddl`, `em9-activate`, `em10-control-ddl`, `em10-retire` |
| Process migration | migration production mengeksekusi sebagai `exact-money-production-migration-cli` |
| Artifact root per slice | evidence artifact files ditulis no-overwrite dengan nama canonical tetap dan byte hash-nya diaudit anchor; operator harus memakai `--artifact-root` berbeda untuk `em6`, `em7`, `em8`, `em9`, dan `em10` |
| Provenance gate | enforced oleh packaged migration entrypoint melalui `assertExactMoneyProductionEvidenceProvenance` sebelum cabang step mana pun |
| Control-DDL evidence boundary | `em9-control-ddl` dan `em10-control-ddl` menempuh provenance/artifact/window/backup/restore-drill/installation/schema/app/owner/session/device boundary sebelum DDL |
| Control-DDL artifact package | `--artifact-root` wajib; `em9-control-ddl` memakai package evidence EM-8 schema `902` yang committed pada EM-8 report, sedangkan `em10-control-ddl` memakai package evidence aktivasi EM-9 schema `904` yang committed pada EM-9 activation report |
| Control-DDL actor flag | `--actor-user-id` wajib dan harus sama dengan artifact-bound migration actor; actor harus owner aktif dengan session aktif pada device aktif |
| Rule identity serial lock | canonical validator mewajibkan owner actor + installation + execution window; process literal migration bukan ownership identity |
| Two-CLI production chain | evidence CLI `exact-money-operator-cli` dan migration CLI `exact-money-production-migration-cli` kompatibel; artifact yang mengaku diakuisisi migration CLI ditolak |
| Continuity replay proof | drill continuity wajib membuktikan structured proof `continuity_replay_merge_proof` v1, journal hash chain, semantic equality, double-count prevention, owner release, dan final primary integrity |
| Continuity release enforcement | activation release mem-parse ulang proof tersimpan dan memverifikasi journal/database current melalui `verifyContinuityReplayMerge`; attestation lama saja tidak cukup |
| Backup lane coherence | protected backup menolak `unsupported_schema`, `schema_number_only`, dan `not_lane_verified`; enforcement terjadi saat protected backup dibuat, bukan hanya saat reporting |
| Backup semantic validation | coherence mencakup arithmetic/count consistency, trigger immutable evidence yang benar-benar unconditional aborting, shape/report-chain/marker lane, serta rekalkulasi semantic EM-6 dari frozen dual-write state selama lane `901` memang dapat direkalkulasi |
| Lane verification shape | lane diverifikasi dari migration report chain, arithmetic/count coherence, immutable evidence triggers, schema lane-local, marker activation/retirement, dan exact projection; stamp angka 901..905 saja tidak cukup. Pada schema EM-6, report hash/count/source/target hash direkalkulasi; pada lane berikutnya report lama divalidasi sebagai durable chained evidence, bukan live recomputation penuh |
| Backup copy boundary | plaintext `copy` dan `verify-copy` retired/fail-closed; CLI operational status masih `productionRestoreActive: false` |
| Runtime final contract | hanya schema `905` dengan retirement marker `retired` dan shape exact-only yang diklasifikasikan `exact-money-final`; lane intermediate fail-closed untuk operational startup |
| Evidence signing key | production evidence CLI mewajibkan `--evidence-signing-key-file`; private key Ed25519 harus cocok active signing epoch dan tidak pernah masuk database/artifact/log |
| Trusted evidence fingerprint | production migration CLI mewajibkan `--trusted-evidence-signing-key-fingerprint` yang dibaca operator dari custody owner eksternal |
| Semantic snapshot format | snapshot canonical memakai streaming hash-chain `formatVersion 2`; export/archive EM-8/EM-10 memakai streaming row-digest ADR 0026 |
| Backup retention prune safety | execute retention memverifikasi successor+candidate immediately before prune dan revalidasi final inside retirement write epoch sebelum delete |

## 4. Verifikasi command surface yang benar-benar dijalankan

Probe aman berikut dijalankan ulang pada frozen HEAD sesudah `npm ci` exact lockfile; tidak ada production data yang disentuh. CLI ini memang tidak menyediakan help interaktif normal, jadi kegagalan parsing adalah bukti fail-closed, bukan perintah operasional. Hasil mentah/dirangkum mesin ada di `ops/exact-money-runbook-verification-762dc179d635e6ecc0c2acaf81738f74b40e02c6.json`.

| Command probe | Hasil teramati pada frozen HEAD |
|---|---|
| `node src/db/exact-money-operator-entrypoint.ts --help` | exit `1`, error `--db is required` |
| `node src/db/exact-money-production-migration.ts --help` | exit `1`, usage menampilkan persis union `--step em6-migrate|em7-migrate|em8-migrate|em9-control-ddl|em9-activate|em10-control-ddl|em10-retire` dan mewajibkan `--trusted-evidence-signing-key-fingerprint HEX` |
| `node scripts/drill/run-drills.ts --help` | exit `1`, `invalid argument near --help` |
| `node src/backup/cli.ts --help` | exit `2`, usage memuat `create`, `list`, `verify`, `copy`, `verify-copy`, `drill`, `provision-signing-key`, `export-signing-key`, `register-signing-key`, `rotate-signing-key`, `retire-signing-key`, recovery-key commands, `configure-catalog`, dan `retention` |
| `node scripts/check-exact-money-static.ts` | exit `0`, `exact-money static guard: ok (249 files scanned, 66 baselined legacy debt entries)` |
| `node scripts/ops/preflight-check.ts --help` | exit `2`, fail-closed `argumen tidak valid dekat --help` |
| `node scripts/ops/post-migration-smoke.ts --help` | exit `2`, fail-closed `argumen tidak valid dekat --help` |
| `node scripts/ops/usb-rotate.ts --help` | exit `2`, fail-closed `argumen tidak valid dekat --help` |
| `node scripts/ops/power-loss-drill.ts --help` | exit `2`, fail-closed `argumen tidak valid dekat --help` |
| `node scripts/exact-money-drill-command-adapter.mjs --help` | exit `1`, fail-closed `--installation-id is required` |

File yang dirujuk operator (`scripts/ops/preflight-check.cmd`, `post-migration-smoke.cmd`, `usb-rotate.cmd`, `power-loss-drill.cmd`, adapter drill, evidence CLI, migration CLI, backup CLI) semuanya ada pada frozen HEAD. Empat inline Node script PowerShell di bagian 6.1 diekstrak dari dokumen ini dan `node --check` pass untuk keempatnya. Verifikasi repo penuh pada frozen HEAD:

```text
npm ci
# exit 0; 27 packages added; 0 vulnerabilities

npm run verify
# typecheck: pass
# exact-money static guard: pass (249 files scanned, 66 baselined legacy debt entries)
# tests: 1847 pass, 0 fail  # versioned frozen-baseline count; descendant test-only may be higher

node --test tests/adversarial-round15-final.test.ts
# 7 pass, 0 fail

node --test tests/backup-signing-key-custody-e2e.test.ts tests/backup-production-wiring.test.ts
# 13 pass, 0 fail
```

Operator tidak boleh menjalankan `--help` di mesin produksi sebagai bagian migration; probe di atas hanya catatan verifikasi dokumentasi. Command migration/evidence produksi tidak memiliki dry-run aman end-to-end: evidence CLI sengaja melakukan observasi writer, backup, restore drill, signing, dan audit writes; migration CLI sengaja bermutasi. Karena itu command produksi diverifikasi dari parser/usage, source contract, test suite, probe fail-closed, dan positive-chain harness pada database fixture nyata; jangan menjalankannya pada database produksi atau pseudo-produksi hanya untuk “mencoba”. Automated end-to-end proof memakai packaged CLI apa adanya, file SQLite nyata, artifact/hash/report nyata, signing key proof-only yang tidak dipakai produksi, dan child process migration nyata. Produksi tetap memakai clock nyata dan command persis bagian 6.

## 5. Persiapan fisik owner sebelum window apa pun

Semua item ini wajib diputuskan dan didokumentasikan sebelum evidence production dibuat. Tidak ada item yang boleh digantikan oleh centang software.

### 5.1 Maintenance-window decision

Owner harus menandatangani atau mencatat decision reference yang memuat:

- `windowId` unik;
- waktu mulai dan selesai dalam UTC ISO-8601, maksimum 24 jam karena evidence CLI menolak window lebih panjang;
- pernyataan freeze operasional: POS server, sinkronisasi, restore job, backup writer, dan semua SQLite writer lain berhenti;
- witness/approver (`--approved-by`) dan owner decision reference (`--owner-decision-ref`);
- acceptance downtime: toko tutup atau tidak menerima transaksi selama window;
- kriteria abort/rollback sebelum mulai, termasuk writer masih aktif, drill gagal, artifact mismatch, invariant violation, power/environment tidak stabil, atau waktu tidak cukup;
- aturan bahwa artifact evidence tidak reusable di luar window tersebut;
- accepted-risk tertulis atas boundary current: same-host tamper-evident-not-proof/custody, clone pre-consumption sebagai restore/incident custody, dan residual POS draft localStorage sesuai bagian 2.

Command pada subbagian ini memakai variabel PowerShell yang didefinisikan persis di bagian 6.1; copy-paste blok variabel itu dulu, lalu kembali ke sini. Setelah adapter dan input EM-8 siap tetapi sebelum evidence pertama, jalankan preflight resmi dari root repo:

<!-- migration-command-guard id="preflight-command-v1" role="canonical" counterpart="docs/ops/owner-execution-playbook.md" -->
```powershell
scripts/ops/preflight-check.cmd --db $Db --ops-root $Ops --backup-root $BackupRoot --drill-adapter $DrillAdapter --policy-mapping-file $PolicyMappingFile --approval-transition-file $ApprovalTransitionFile --report (Join-Path $Ops "preflight-report.json")
```
<!-- end-migration-command-guard id="preflight-command-v1" -->

Expected: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`. Abort bila ada `FAIL`, writer aktif, backup invalid/basi, disk kurang, artifact lama, adapter/input EM-8 invalid.

#### Migration-window measurement dari rehearsal r2/r3

> **Scaling boundary:** semua angka rehearsal r2/r3 di bawah adalah evidence historis fixture 3k/validasi, bukan envelope yang dapat dipakai untuk produksi. Scaling curve 100k–500k membuktikan hard failure EM-6; karena itu rekomendasi “window produksi harus lebih panjang” tidak lagi cukup dan superseded untuk chain monolitik.

Pengukuran window tidak boleh memakai intuisi atau run lama pra-streaming. Evidence canonical pada frozen HEAD adalah:

| Evidence | Hasil | Interpretasi operator |
|---|---|---|
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r2-2026-12.json` | `NO-GO`; 10 step pertama pass tetapi `evidence-em10` fail setelah ±127.767s pada lane canonical export lama | r2 adalah bukti blocker nyata, bukan baseline waktu yang valid. Ia menjelaskan mengapa streaming export/snapshot diperlukan. |
| `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json` | `pass`; total wall-clock `691,963.436ms` (±11 menit 32 detik), step total `682,890.457ms`, evidence `671,144.231ms`, migration/control/retire `11,746.226ms` pada dataset rehearsal 400 item / 3.000 sale / 16.293 journal lines | Ini baseline end-to-end rehearsal terbaik. Lima evidence slice membawa quiet-observation floor total `600,000ms`; variable measured work `82,890.457ms`. |
| `ops/em10-migration-rehearsal/evidence/realistic-rehearsal-streaming-snapshot-fix-2026-12.json` | streaming snapshot `formatVersion 2` pass; control positive chain wall duration `663,461ms`; EM-6 evidence ±125.268s, dengan ±120s adalah designed quiet-writer floor | Konfirmasi bottleneck canonical-json object-key lama sudah tertutup untuk dataset rehearsal. |

Window produksi harus lebih panjang dari baseline rehearsal plus margin owner untuk inventory writer, input EM-8, drill fisik, troubleshooting, backup final, dan smoke POS. Dataset produksi yang lebih besar dapat menambah waktu evidence/backup/restore; jangan mengklaim 11.5 menit sebagai SLA produksi. Bila window owner tidak cukup untuk floor observasi 10 menit plus margin operasional, STOP sebelum evidence pertama.

### 5.2 USB/key-custody rotation

`docs/runbooks/backup-key-custody.md` adalah prosedur custody executable current pada frozen HEAD. BK-01 CLOSED; gunakan sections 3–7 dokumen itu untuk provision/export/register/rotate/retire signing key sebelum evidence pertama. Ringkasan invariant operator:

- recovery key dan signing key berbeda; jangan mencampur epoch atau fingerprint;
- sediakan minimal dua copy recovery yang terpisah secara fisik, masing-masing dengan `storageClass`, custodian label non-secret, lokasi, dan owner decision reference;
- jangan menaruh private key, seed phrase, passphrase, foto key, atau secret material di artifact migration, chat, ticket, screenshot, atau runbook;
- rotasi harus atomic di control plane backup; tidak boleh ada durable zero-active-key gap atau two-active-key conflict;
- kehilangan satu copy adalah incident custody dan harus dipulihkan sebelum owner mengklaim margin recovery;
- plaintext `copy`/`verify-copy` backup CLI retired; jangan membuat copy database plaintext ke USB sebagai “jalan pintas”;
- exact-money evidence signing key adalah Ed25519 owner-held key yang berbeda dari recovery key; private key hanya boleh berada di media custody owner, dipasang sementara untuk evidence generation, lalu dilepas kembali;
- fingerprint yang diberikan ke migration CLI harus dibaca ulang dari custody/catalog write-protected/offsite owner, bukan dari artifact root, database, shell history, chat, atau runbook;
- bila private signing key/fingerprint custody tidak dapat dibuktikan, migration STOP; bila compromise dicurigai, ikuti rotation/compromise lane di `docs/runbooks/backup-key-custody.md` dan generate evidence baru di window baru.

Copy USB resmi dijalankan setelah backup protected terbaru valid:

```powershell
scripts/ops/usb-rotate.cmd --backup-root $BackupRoot --usb-root "E:\KasirProtectedBackup" --operator-label "OWNER-NAMA" --report (Join-Path $Ops "usb-rotation-report.json")
```

Expected: semua `PASS |`, termasuk `verifikasi ulang checksum USB | manifest=True payload=True signature=True`; exit `0`. Ganti `E:\KasirProtectedBackup` dengan mount USB nyata. Abort bila FAIL.

### 5.3 Hardware/power drill fisik

Drill software `power-loss` memuat manual owner checklist karena perilaku UPS/hardware tidak dapat difalsifikasi software. Owner harus menjalankan evidence fisik terpisah pada maintenance window terhadap mesin POS nyata dan media backup copy produksi:

1. gunakan mesin POS nyata dan media backup yang memang akan dipakai;
2. mulai write burst terkendali;
3. cabut listrik di input UPS secara fisik;
4. pulihkan listrik dan boot;
5. catat waktu, mesin, model UPS, umur baterai, saksi, hasil `integrity_check`, observasi WAL recovery, dan hasil smoke-test aplikasi;
6. lampirkan evidence owner yang ditandatangani ke record drill sebelum mengklaim readiness power-loss fisik.

Tanpa evidence fisik ini, software drill hanya membuktikan recovery SQLite/aplikasi pada fixture drill, bukan kesiapan UPS/hardware toko.

Command resmi memakai database drill terpisah, bukan database produksi:

```powershell
$PowerWork = Join-Path $Ops "power-loss-hardware-drill"
scripts/ops/power-loss-drill.cmd --command prepare --work-dir $PowerWork
```

Expected: `PASS | persiapan drill selesai` plus instruksi fisik. Ikuti instruksi persis, lalu setelah boot ulang:

```powershell
scripts/ops/power-loss-drill.cmd --command verify --work-dir $PowerWork --machine-label "POS-01" --ups-model "MODEL-UPS" --battery-age-months "12" --witness "NAMA-SAKSI" --power-pulled-at "2026-01-01T01:00:00.000Z" --power-restored-at "2026-01-01T01:08:00.000Z" --smoke-passed yes
```

Expected: semua `PASS |`, `HASIL AKHIR: PASS`, `power-loss-physical-evidence.json` dibuat, exit `0`. Abort bila integrity/atomicity/attestation FAIL.

## 6. Preconditions teknis current

Bagian ini adalah prosedur operator current. Ia hanya boleh dijalankan setelah Gate 0..5 di bagian 10 pass dan owner memberi approval tertulis. Bila implementation surface berubah, bagian ini kedaluwarsa dan harus diverifikasi/diregenerasi ulang.

### 6.1 Variabel operator PowerShell

Ganti nilai contoh sesuai approval owner. Semua path harus absolute dan tidak mengandung data production yang salah.

**Constraint path pendek Windows (wajib).** Seluruh ops/scratch root untuk lane migration harus sengaja dibuat pendek, bukan di bawah profile/temp deeply nested. Continuity drill membuat protected-backup snapshot di bawah `$ScratchRoot\drill-<uuid>\work-continuity\protected-backup\<installation-uuid>\<backup-uuid>.sqlite`; dry-run 2026-12 membuktikan path sekitar 260 karakter gagal pada `VACUUM INTO` SQLite Windows host, sedangkan short path pass. Karena itu bentuk yang direkomendasikan adalah `D:\KasirOps\exact-money\$env:COMPUTERNAME` atau `C:\KasirOps\exact-money\$env:COMPUTERNAME`, dengan database/data root juga sedangkalnya mungkin. Preflight manual operator: setelah blok variabel di-paste, wajib membaca output `continuity snapshot path probe length=...`; target maksimum adalah **di bawah 240 karakter**. Bila output `>=240`, STOP sebelum evidence pertama, pindahkan `$Ops`/`$ScratchRoot` ke root lebih pendek, lalu ulangi preflight. Jangan mencoba production window pada path yang gagal preflight ini.

```powershell
$Repo = "C:\path\ke\kasir-sendiri"
$Db = "D:\KasirSendiriData\kasir.sqlite"
$Ops = "D:\KasirOps\exact-money\$env:COMPUTERNAME"
$ArtifactRootEm6 = Join-Path $Ops "artifacts-em6"
$ArtifactRootEm7 = Join-Path $Ops "artifacts-em7"
$ArtifactRootEm8 = Join-Path $Ops "artifacts-em8"
$ArtifactRootEm9 = Join-Path $Ops "artifacts-em9"
$ArtifactRootEm10 = Join-Path $Ops "artifacts-em10"
$BackupRoot = Join-Path $Ops "backup"
$ScratchRoot = Join-Path $Ops "scratch"
$ActorUserId = "OWNER_USER_ID_DARI_DATABASE"
$ApprovedBy = "OWNER_USER_ID_APPROVER_DARI_DATABASE"
$OwnerDecisionRef = "DECISION-REF-OWNER"
$EvidenceSigningKeyFile = "E:\KasirOwnerKeys\exact-money-evidence-signing-key.pem"
$TrustedEvidenceSigningKeyFingerprint = "64_HEX_FINGERPRINT_DARI_CUSTODY_OWNER"
$BackupOperatorUsername = "OWNER_USERNAME_DARI_DATABASE"
$WindowId = "MW-YYYYMMDD-01"
$WindowStartedAt = "2026-01-01T00:00:00.000Z"
$WindowEndsAt = "2026-01-01T08:00:00.000Z"
$PolicyMappingFile = Join-Path $Ops "em8-policy-mappings.json"
$ApprovalTransitionFile = Join-Path $Ops "em8-approval-transitions.json"
$DrillAdapter = Join-Path $Ops "exact-money-drill-adapter.mjs"
# --drill-command mengharapkan path file adapter .mjs, bukan shell command.
$DrillCommand = $DrillAdapter
# Manual path-length preflight: continuity drill nests two UUID directories plus
# work/protected-backup segments under ScratchRoot. Keep the probe below 240 chars.
$UuidShape = "00000000-0000-0000-0000-000000000000"
$ContinuitySnapshotPathProbe = Join-Path (Join-Path (Join-Path (Join-Path (Join-Path $ScratchRoot ("drill-" + $UuidShape)) "work-continuity") "protected-backup") $UuidShape) ($UuidShape + ".sqlite")
if ($ContinuitySnapshotPathProbe.Length -ge 240) {
  throw "ops/scratch root too long: continuity snapshot path probe is $($ContinuitySnapshotPathProbe.Length) chars; use a short root such as D:\KasirOps or C:\KasirOps and stop before evidence"
}
Write-Output "continuity snapshot path probe length=$($ContinuitySnapshotPathProbe.Length) probe=$ContinuitySnapshotPathProbe"
$env:KASIR_REPO_ROOT = $Repo
Set-Location $Repo
```

Aturan waktu dan artifact root:

- evidence invocation harus benar-benar terjadi setelah `$WindowStartedAt` dan sebelum `$WindowEndsAt`;
- window maksimum 24 jam;
- jangan memakai timestamp masa lalu/masa depan untuk mengelabui validator;
- evidence generator melakukan observasi idle writer minimum 120 detik, jadi setiap evidence command dapat berjalan lebih dari dua menit;
- setiap slice harus memakai artifact root berbeda persis seperti variabel di atas; artifact file canonical memakai nama tetap dan ditulis no-overwrite, sehingga satu root tidak boleh dipakai ulang antar-slice; no-overwrite bukan OS immutability, tetapi perubahan pasca-sealing akan mismatch terhadap audit anchor;
- `$PolicyMappingFile` dan `$ApprovalTransitionFile` harus JSON array owner-approved untuk input EM-8; keduanya bukan artifact yang boleh ditambal setelah evidence dibuat;
- `$ApprovedBy` harus berupa `auth_users.id` owner aktif, bukan display name atau label witness arbitrary. `$BackupOperatorUsername` adalah `auth_users.username` untuk backup CLI, bukan user id. `$EvidenceSigningKeyFile` menunjuk private signing key Ed25519 owner pada media custody yang dipasang hanya selama evidence generation; file itu secret, tidak boleh disalin ke repo/artifact/backup root, dan path-nya tidak boleh berisi key cadangan yang tidak terkendali. `$TrustedEvidenceSigningKeyFingerprint` adalah public-key fingerprint non-secret yang wajib dibaca dari custody/catalog owner eksternal, bukan dari artifact root atau database yang sedang diverifikasi. Approver boleh actor yang sama atau owner aktif berbeda. Evidence CLI memvalidasi approver sebagai owner aktif, lalu menulis `migrationActor`, `approvedBy`, `ownerDecisionRef`, execution window, binding backup/restore-drill, dan hash seluruh artifact ke database-durable audit anchor. Migration CLI tidak menerima approver baru: ia membaca actor dari artifact, membuktikan actor owner aktif dengan session/device aktif, lalu membandingkan actor, window, backup/restore-drill, dan semua byte artifact dengan anchor tersebut. Karena itu approver/window tidak dapat direbind setelah evidence dibuat.

Untuk melihat `auth_users.id` owner aktif yang boleh dipakai sebagai `$ActorUserId`/`$ApprovedBy` sekaligus memastikan owner tersebut punya session unexpired pada device aktif (syarat migration actor), jalankan setelah variabel `$Db` diisi. Output pertama berisi id owner aktif; output kedua berisi session/device aktifnya. Bila owner yang dipilih tidak muncul pada output kedua, owner itu harus login dulu pada device aktif sebelum window:

```powershell
$env:KASIR_DB = $Db
@'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true });
const owners = db.prepare("SELECT DISTINCT u.id FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id WHERE u.status=? AND r.key=? AND r.active=1 ORDER BY u.id").all("active", "owner");
console.log("active owner ids:");
console.log(JSON.stringify(owners.map((row) => row.id), null, 2));
const now = new Date().toISOString();
const sessions = db.prepare("SELECT s.user_id AS userId, s.id AS sessionId, s.device_id AS deviceId, d.status AS deviceStatus, s.expires_at AS expiresAt, s.idle_expires_at AS idleExpiresAt FROM auth_users u JOIN auth_user_roles ur ON ur.user_id=u.id JOIN auth_roles r ON r.id=ur.role_id JOIN auth_sessions s ON s.user_id=u.id JOIN auth_devices d ON d.id=s.device_id WHERE u.status=? AND r.key=? AND r.active=1 AND d.status=? AND s.revoked_at IS NULL AND s.expires_at > ? AND s.idle_expires_at > ? ORDER BY s.user_id").all("active", "owner", "active", now, now);
console.log("active owner sessions on active devices (unexpired, unrevoked):");
console.log(JSON.stringify(sessions, null, 2));
db.close();
'@ | Set-Content -Encoding utf8 .owner-inventory.mjs
node .owner-inventory.mjs
```

#### Input EM-8: inventory, schema, dan contoh file

`em8-migrate` memerlukan dua file JSON array owner-approved. Inventory dulu semua rule/approval yang harus tercakup:

```powershell
$env:KASIR_DB = $Db
@'
import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true }); console.log(JSON.stringify(db.prepare("SELECT id,limit_value FROM auth_policy_rules WHERE metric=? AND active=1 ORDER BY id").all("amount_minor"), null, 2)); db.close();
'@ | Set-Content -Encoding utf8 .em8-policy-inventory.mjs
node .em8-policy-inventory.mjs
@'
import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(process.env.KASIR_DB, { readOnly: true }); console.log(JSON.stringify(db.prepare("SELECT id,action_type,status,payload_snapshot_json FROM approvals WHERE status IN (?,?) ORDER BY id").all("pending", "approved"), null, 2)); db.close();
'@ | Set-Content -Encoding utf8 .em8-approvals-inventory.mjs
node .em8-approvals-inventory.mjs
```

Schema `em8-policy-mappings.json` per entry:

| Field | Constraint executable |
|---|---|
| `ruleId` | string id row aktif `auth_policy_rules` dengan `metric='amount_minor'`; tidak boleh duplikat; **semua** row aktif semacam itu harus punya mapping atau migration fail-closed |
| `legacyText` | string persis sama dengan `auth_policy_rules.limit_value` live |
| `legacyInterpretation` | string non-kosong |
| `exactMinorValue` | string integer canonical non-negatif (`0` atau tanpa leading zero), harus masuk SQLite int64 |
| `actor` | string owner certifier; gunakan owner user id |
| `evidenceHash` | lowercase SHA-256 hex 64 karakter atas evidence owner approval |
| `approvalReference` | string non-kosong, biasanya `$OwnerDecisionRef` |

Contoh struktur valid yang harus diganti dengan rule/id/hash live:

```json
[
  {
    "ruleId": "RULE_ID_DARI_INVENTORY",
    "legacyText": "500000.00",
    "legacyInterpretation": "legacy limit_value dibaca sebagai rupiah scale-2 dan dikonversi owner-approved ke minor units",
    "exactMinorValue": "50000000",
    "actor": "OWNER_USER_ID_DARI_DATABASE",
    "evidenceHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "approvalReference": "DECISION-REF-OWNER"
  }
]
```

Schema `em8-approval-transitions.json` per entry:

| Field | Constraint executable |
|---|---|
| `approvalId` | string id approval live berstatus `pending` atau `approved`; semua row semacam itu harus tercakup, tidak boleh duplikat |
| `disposition` | persis `expire` atau `reissue` |
| `certificationHash` | lowercase SHA-256 hex 64 karakter atas evidence keputusan owner |
| `reissue.payload` | wajib hanya untuk `reissue`; object payload canonical untuk `action_type` yang sama dan tidak boleh mengubah action type |
| `reissue.summary` | opsional object summary |
| `reissue.reason` | wajib untuk `reissue`; string non-kosong |
| `reissue.expiresAt` | wajib untuk `reissue`; UTC canonical milliseconds `YYYY-MM-DDTHH:mm:ss.sssZ` |

Contoh struktur valid yang harus diganti dengan approval/id/hash live:

```json
[
  {
    "approvalId": "APPROVAL_ID_EXPIRE_DARI_INVENTORY",
    "disposition": "expire",
    "certificationHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  {
    "approvalId": "APPROVAL_ID_REISSUE_DARI_INVENTORY",
    "disposition": "reissue",
    "certificationHash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "reissue": {
      "payload": {
        "actionType": "ACTION_TYPE_YANG_SAMA_DENGAN_APPROVAL_LAMA"
      },
      "summary": {
        "ownerDecision": "reissue with exact-money canonical payload"
      },
      "reason": "Reissue approval using exact-money canonical payload.",
      "expiresAt": "2026-01-01T08:00:00.000Z"
    }
  }
]
```

Contoh `reissue.payload` hanya menunjukkan bentuk object; isi lengkapnya harus payload canonical yang valid untuk `action_type` approval live, biasanya dimulai dari `payload_snapshot_json` lama lalu diubah hanya sesuai approval owner. Setelah kedua file ditulis, validasi parse/array sebelum migration:

```powershell
$env:POLICY_MAPPING_FILE = $PolicyMappingFile
$env:APPROVAL_TRANSITION_FILE = $ApprovalTransitionFile
@'
import { readFileSync } from "node:fs"; for (const file of [process.env.POLICY_MAPPING_FILE, process.env.APPROVAL_TRANSITION_FILE]) { const value = JSON.parse(readFileSync(file, "utf8")); if (!Array.isArray(value)) throw new Error(file + " must be a JSON array"); console.log(file + ": JSON array entries=" + value.length); }
'@ | Set-Content -Encoding utf8 .em8-validate-inputs.mjs
node .em8-validate-inputs.mjs
```

### 6.2 Urutan literal evidence + migration

> **Jangan dieksekusi untuk produksi.** Urutan literal ini adalah chain monolitik yang sudah superseded / pending-r2-program pada skala produksi. Ia boleh dibaca untuk memahami invariant dan evidence binding historis, bukan sebagai instruksi window nyata.

**BK-01 custody gate (software lane CLOSED):** sebelum evidence pertama operator wajib menyiapkan signing key melalui prosedur executable `docs/runbooks/backup-key-custody.md`: provision atau register/rotate epoch active, export plaintext key owner-confirmed ke media owner NTFS untuk window, dan baca fingerprint active dari custody/catalog independent. Jangan membuat key dengan manual SQL, script ad hoc, atau wrapper baru hanya untuk memenuhi parameter.

Jangan menjalankan evidence sebagai satu blok terpisah dari migration: setiap evidence hanya valid pada schema lane-nya. Ikuti urutan literal berikut. Helper hanya mengurangi duplikasi; ia tetap memanggil dua packaged CLI asli tanpa wrapper produksi baru. Output CLI disimpan ke `$Ops`, dan hash predecessor diisi dari output step sebelumnya dalam run yang sama. Hentikan seluruh window pada error pertama.

```powershell
function Assert-NativeSuccess {
  param([string]$StepName)
  if ($LASTEXITCODE -ne 0) { throw "$StepName failed with exit code $LASTEXITCODE" }
}
function Save-CliOutput {
  param([string]$Name, [object[]]$Output)
  @($Output) | Set-Content -Encoding utf8 (Join-Path $Ops "$Name.cli-output.json")
}
function Read-CliJsonProperty {
  param([object[]]$Output, [string]$Name)
  return ((@($Output) | Out-String) | ConvertFrom-Json).$Name
}
function Require-ReportHash {
  param([string]$Hash, [string]$Name)
  if ($Hash -notmatch "^[a-f0-9]{64}$") { throw "$Name is missing or is not lowercase sha256 hex" }
}
function Invoke-ExactMoneyEvidence {
  param([string]$Slice, [string]$ArtifactRoot, [switch]$WithDrill)
  $CliArgs = @(
    "src/db/exact-money-operator-entrypoint.ts",
    "--db", $Db, "--slice", $Slice, "--artifact-root", $ArtifactRoot,
    "--backup-root", $BackupRoot, "--scratch-root", $ScratchRoot,
    "--actor-user-id", $ActorUserId, "--approved-by", $ApprovedBy,
    "--owner-decision-ref", $OwnerDecisionRef, "--window-id", $WindowId,
    "--window-started-at", $WindowStartedAt, "--window-ends-at", $WindowEndsAt,
    "--evidence-signing-key-file", $EvidenceSigningKeyFile
  )
  if ($WithDrill) { $CliArgs += @("--drill-command", $DrillCommand) }
  $script:Out = node @CliArgs
  Assert-NativeSuccess "evidence $Slice"
  Save-CliOutput "evidence-$Slice" $script:Out
  return $script:Out
}
function Invoke-ExactMoneyMigration {
  param([string]$Step, [string]$ArtifactRoot, [string[]]$ExtraArgs)
  $CliArgs = @("src/db/exact-money-production-migration.ts", "--step", $Step, "--db", $Db, "--artifact-root", $ArtifactRoot, "--trusted-evidence-signing-key-fingerprint", $TrustedEvidenceSigningKeyFingerprint) + $ExtraArgs
  $script:Out = node @CliArgs
  Assert-NativeSuccess $Step
  Save-CliOutput "migration-$Step" $script:Out
  return $script:Out
}
```

```powershell
# 1. EM-6 evidence pada schema 25, lalu migrate ke 901.
Invoke-ExactMoneyEvidence -Slice "em6" -ArtifactRoot $ArtifactRootEm6
$MigrationOut = Invoke-ExactMoneyMigration -Step "em6-migrate" -ArtifactRoot $ArtifactRootEm6 -ExtraArgs @()
$Em6ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em6ReportHash "EM-6 report hash"

# 2. EM-7 evidence pada schema 901, lalu migrate ke 902.
Invoke-ExactMoneyEvidence -Slice "em7" -ArtifactRoot $ArtifactRootEm7
$MigrationOut = Invoke-ExactMoneyMigration -Step "em7-migrate" -ArtifactRoot $ArtifactRootEm7 -ExtraArgs @("--predecessor-hash", $Em6ReportHash)
$Em7ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em7ReportHash "EM-7 report hash"

# 3. EM-8 evidence pada schema 902, lalu migrate ke 903.
# Kedua file EM-8 harus sudah dibuat dan parse-check pada bagian 6.1 pass.
Invoke-ExactMoneyEvidence -Slice "em8" -ArtifactRoot $ArtifactRootEm8
$MigrationOut = Invoke-ExactMoneyMigration -Step "em8-migrate" -ArtifactRoot $ArtifactRootEm8 -ExtraArgs @("--predecessor-hash", $Em7ReportHash, "--mapping-file", $PolicyMappingFile, "--transition-file", $ApprovalTransitionFile)
$Em8ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em8ReportHash "EM-8 report hash"

# 4. EM-9 control DDL ke 904 dormant. Artifact root sengaja EM-8 predecessor package.
Invoke-ExactMoneyMigration -Step "em9-control-ddl" -ArtifactRoot $ArtifactRootEm8 -ExtraArgs @("--predecessor-hash", $Em8ReportHash, "--actor-user-id", $ActorUserId)

# 5. EM-9 evidence pada schema 904 dormant dengan drill bundle asli, lalu activate authority.
# Adapter Appendix A harus sudah disimpan persis sebagai $DrillAdapter.
Invoke-ExactMoneyEvidence -Slice "em9" -ArtifactRoot $ArtifactRootEm9 -WithDrill
$MigrationOut = Invoke-ExactMoneyMigration -Step "em9-activate" -ArtifactRoot $ArtifactRootEm9 -ExtraArgs @("--predecessor-hash", $Em8ReportHash)
$Em9ActivationReportHash = Read-CliJsonProperty $MigrationOut "activationReportHash"
Require-ReportHash $Em9ActivationReportHash "EM-9 activation report hash"

# 6. EM-10 control DDL ke 905 dormant. Artifact root sengaja EM-9 activation evidence package.
Invoke-ExactMoneyMigration -Step "em10-control-ddl" -ArtifactRoot $ArtifactRootEm9 -ExtraArgs @("--predecessor-hash", $Em9ActivationReportHash, "--actor-user-id", $ActorUserId)

# 7. EM-10 evidence pada schema 905 dormant dengan drill bundle asli, lalu retire legacy compatibility.
Invoke-ExactMoneyEvidence -Slice "em10" -ArtifactRoot $ArtifactRootEm10 -WithDrill
$MigrationOut = Invoke-ExactMoneyMigration -Step "em10-retire" -ArtifactRoot $ArtifactRootEm10 -ExtraArgs @("--predecessor-hash", $Em9ActivationReportHash)
$Em10ReportHash = Read-CliJsonProperty $MigrationOut "reportHash"
Require-ReportHash $Em10ReportHash "EM-10 report hash"
```

`--artifact-root` wajib de facto untuk setiap migration step. Ringkasan binding: EM-6/7/8/activate/retire memakai artifact slice sendiri; `em9-control-ddl` memakai artifact EM-8; `em10-control-ddl` memakai artifact EM-9.

**Jangan menambahkan `--drill-restore`, `--drill-power-loss`, `--drill-continuity`, atau `--drill-rollback` sebagai boolean flags.** Keempat flag itu adalah mode artifact-path dan mutually exclusive dengan `--drill-command`; mode runbook ini adalah `--drill-command` dengan adapter Appendix A yang menjalankan keempat drill asli.

**Peringatan boundary:** process name berbeda antara evidence CLI dan migration CLI adalah normal. Yang dilarang adalah artifact process forgery, artifact edit, atau wrapper produksi di luar dua packaged CLI. Evidence-backed step tetap fail-closed bila owner/installation/window/provenance/predecessor/audit-anchor binding tidak cocok.

### 6.3 Cara owner memenuhi gate evidence-backed dengan evidence lengkap

Owner mengeksekusi lane evidence-backed secara sah hanya bila:

1. maintenance-window decision, witness, actor owner, session/device, USB custody, dan hardware drill fisik dari bagian 5 sudah lengkap;
2. evidence untuk setiap slice digenerate fresh di dalam window yang sama melalui `exact-money-operator-entrypoint.ts` pada schema lane yang benar, artifact root slice yang berbeda, dan `--evidence-signing-key-file` owner custody yang cocok active signing epoch;
3. tidak ada file artifact yang diedit, disalin antar-slice, atau dipakai ulang; hash artifact adalah hash file asli; fingerprint migration dibaca dari custody eksternal dan diteruskan sebagai `--trusted-evidence-signing-key-fingerprint`;
4. protected backup dan restore-file drill yang dirujuk semantic snapshot berada di dalam execution window dan schema/app/installation-bound;
5. EM-9/EM-10 memakai drill bundle asli dari adapter drill, termasuk continuity replay proof current;
6. setiap predecessor hash diambil dari output report/activation report durable step sebelumnya;
7. control-DDL memakai predecessor artifact package yang benar (`EM-8` untuk `em9-control-ddl`, `EM-9 activation evidence` untuk `em10-control-ddl`) dan `--actor-user-id` yang sama dengan artifact-bound owner actor;
8. bila satu gate gagal, operator berhenti dan mengenerate ulang evidence melalui lane sah pada window/approval yang benar; tidak ada patch manual.

Bila evidence lengkap ditolak karena owner/installation/window/predecessor/process-acquisition binding, itu bukan permintaan untuk menambal evidence; STOP dan generate ulang melalui lane sah atau eskalasi maintainer.

## 7. Urutan migration yang benar secara arsitektur

Urutan wajib, tidak boleh diacak:

1. evidence EM-6 pada schema 25 ke `$ArtifactRootEm6`;
2. `em6-migrate` dengan `$ArtifactRootEm6` -> schema 901;
3. evidence EM-7 pada schema 901 ke `$ArtifactRootEm7`;
4. `em7-migrate` dengan `$ArtifactRootEm7` dan hash report EM-6 -> schema 902;
5. evidence EM-8 pada schema 902 ke `$ArtifactRootEm8`;
6. `em8-migrate` dengan `$ArtifactRootEm8`, hash report EM-7, mapping file, dan transition file -> schema 903;
7. `em9-control-ddl` dengan hash report EM-8 dan **artifact root EM-8** -> schema 904 dormant;
8. evidence EM-9 pada schema 904 dormant ke `$ArtifactRootEm9`, termasuk drill bundle asli;
9. `em9-activate` dengan `$ArtifactRootEm9` dan hash report EM-8 -> authority active, schema tetap 904;
10. `em10-control-ddl` dengan hash activation report EM-9 dan **artifact root EM-9 activation evidence** -> schema 905 dormant;
11. evidence EM-10 pada schema 905 dormant ke `$ArtifactRootEm10`, termasuk drill bundle asli dan artifact ekstra EM-10;
12. `em10-retire` dengan `$ArtifactRootEm10` dan hash activation report EM-9 -> retirement marker `retired`, exact-only final.

Schema intermediate 901, 902, 903, 904 dormant, dan 905 dormant adalah maintenance states. Operational boot sengaja fail-closed untuk state tersebut. Hanya state akhir `905` retired exact-only atau state dual-write EM-9 active yang koheren yang diakui runtime menurut `src/runtime/schema-contract.ts`; tujuan migration ini adalah final `905` retired.

## 8. Semantics evidence dan provenance gate

### 8.1 Artifact canonical inti

Evidence generator membuat artifact inti berikut untuk slice evidence-backed. `semantic_snapshot.json` pada frozen HEAD memakai streaming canonical snapshot **formatVersion 2** sesuai `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md`: row dibaca sekali `ORDER BY rowid`, canonical row di-hash per-row, digest masuk domain-separated SHA-256 chain per table, dan root kecil berisi `formatVersion`, `schemaVersion`, `appVersion`, plus `{ rowCount, checksum }` per table. Format v1 tidak diemulasi dan artifact tetap terikat `appVersion`.

- `semantic_snapshot.json`
- `maintenance_window_attestation.json`
- `stopped_process_list.json`
- `two_process_writer_rehearsal.json`
- `continuity_procedure.json`
- `owner_downtime_acceptance.json`
- `serial_integration_lock.json`

EM-8 menambah `active_policy_rules_export.json`, `pending_approvals_export.json`, `customer_credit_export_review.json`, dan `customer_credit_digit_preservation_certification.json`. Export/archive berskala database memakai kontrak streaming row-digest ADR 0026 (`rowHash`/`rowDigest`, tanpa array `rows`); jangan memakai budget approval `canonicalJson` untuk export row. EM-9/EM-10 juga membutuhkan `exact_money_drill_evidence_bundle.json` dari drill lane asli. EM-10 menambah `owner_read_retirement_approval.json`, `no_supported_consumer_evidence.json`, `audit_export_archive.json`, `migration_report_archive.json`, dan `strict_static_guard_evidence.json` sesuai generator/validator EM-10. EM-6 dan EM-7 tidak memiliki artifact ekstra slice pada generator current.

### 8.2 Yang divalidasi canonical precondition

Canonical validator memeriksa, antara lain:

- invocation berada di dalam execution window;
- backup dan restore drill berada di dalam window yang sama;
- stopped-process evidence membuktikan observasi idle minimal 120 detik, inventory writer lengkap, zero remaining writers, dan writer stop mendahului backup;
- semantic snapshot persis cocok dengan database live pre-rebuild dan di-order setelah writer stop serta sebelum backup;
- two-process rehearsal pass dengan satu writer diizinkan dan writer kedua ditolak;
- continuity procedure menyatakan rollback restore-only, tidak ada reverse SQL rollback, dan continuity replay wajib;
- owner downtime acceptance affirmative, `acceptedBy` adalah owner aktif yang sama dengan maintenance-window approver, dan owner decision reference konsisten dengan maintenance attestation; approver boleh owner berbeda dari migration actor selama keduanya owner aktif;
- serial integration lock terikat pada actor owner, installation, execution window, dan provenance akuisisi evidence CLI;
- execution window artifact cocok persis dengan maintenance window yang direkam operator pada database-durable audit anchor;
- seluruh bytes artifact cocok persis dengan manifest hash durable yang ditulis evidence CLI sebelum migration;
- hash predecessor report/activation cocok dengan evidence durable yang benar.

### 8.3 Provenance gate production

`assertExactMoneyProductionEvidenceProvenance` mewajibkan setiap artifact reference ada dan setiap file artifact membawa metadata generator produksi. Threat model metadata ini terbatas:

- ia mencegah test helper, fixture, atau copy artifact tanpa provenance dipakai tidak sengaja;
- metadata generator tetap bukan signature; anti-forgery root adalah Ed25519 signature pada canonical audit-anchor payload plus fingerprint operator dari custody eksternal;
- trust integrity artifact berasal dari database-durable audit anchor yang dibuat evidence CLI sebelum migration: anchor mencatat execution window yang direkam operator, migration actor/owner approver, owner decision reference, backup/restore drill binding, dan hash setiap file artifact. Migration CLI membandingkan seluruh artifact root terhadap anchor itu dan menolak perbedaan satu byte pun;
- owner/window binding tidak lagi circular karena actor harus owner aktif pada registry database dan window artifact harus sama dengan window pada anchor database, bukan sekadar konsisten di dalam artifact root;
- boundary ini menangkap misuse, accidental edit, dan artifact forgery setelah sealing, tetapi menolak trigger-drop consistent forgery yang menulis artifact sekaligus database/audit selama attacker tidak menguasai owner-held signing private key, fingerprint custody, invocation operator, atau external catalog; offline binary substitution terhadap seluruh custody evidence tetap di luar klaim;
- anchor berada di dalam database installation itu sendiri, sehingga clone byte-identical database membawa anchor yang sama. Artifact evidence bukan replay protection global lintas clone; clone harus diperlakukan sebagai restore/rollback custody yang sah atau incident, bukan sebagai installation berbeda.

Karena itu mengedit artifact secara manual tetap pemalsuan evidence walau file masih dapat dibaca JSON; file hasil edit akan ditolak karena tidak cocok dengan manifest anchor durable.

Hal yang sama berlaku pada migration report database: immutable trigger mencegah update/delete melalui SQLite API dan validator menolak trigger yang hilang, inert, atau conditional, tetapi kontrol ini bukan bukti tamper-proof terhadap offline binary editing atau attacker yang dapat menulis ulang evidence secara konsisten. Report hash adalah attestation migration-time dan coherence checksum, bukan anti-forgery proof yang berdiri sendiri tanpa custody/backup artifact eksternal.

### 8.4 Backup lane coherence pasca R9-02

Semantic validation backup lane sekarang enforced pada pembuatan protected backup: `src/backup/protected-service.ts` memanggil `classifyBackupLaneSchema` dan menolak `unsupported_schema` sebagai `unsupported_backup_schema` serta `schema_number_only`/`not_lane_verified` sebagai `backup_lane_not_verified`. Ini berarti angka `PRAGMA user_version` 901..905, evidence yang dipotong, atau marker yang tampak masuk akal tidak cukup untuk menjadikan lane sebagai backup precondition.

Coherence yang divalidasi meliputi:

- chain migration report yang required untuk lane current lengkap, tanpa slice unexpected, dan schema transition tiap report cocok;
- `row_count`/`rejected_row_count` berupa non-negative integer, rejected rows untuk lane pass harus nol, dan tidak ada rejected-row evidence tambahan;
- setiap column-level evidence memenuhi arithmetic `scanned = converted + alreadyExact + nullPreserved + rejected + ownerCorrected`;
- source/target hash column evidence harus lowercase SHA-256 hex;
- scanned count antar-column dalam table yang sama harus konsisten dan report row count harus cocok dengan total evidence lane (`column-scan` untuk EM-6, rebuilt-table evidence untuk lane berikutnya);
- immutable evidence trigger untuk migration report/column report harus ada dan SQL-nya benar-benar `BEFORE UPDATE/DELETE ... SELECT RAISE(ABORT, ...)` tanpa kondisi;
- pada schema `901`, evidence EM-6 direkalkulasi semantic dari frozen dual-write state: source hash, target hash, count per column, staging coverage, FK cleanliness, dan report hash harus cocok;
- pada lane setelah EM-6, report lama divalidasi sebagai durable chained evidence karena source pre-rebuild tidak lagi dapat direkalkulasi penuh dari state current;
- lane-local schema shape, absence of future lane objects, activation/retirement marker, immutable activation/retirement report chain, dan exact projection/final shape harus cocok.

Boundary kejujuran tetap sama: trigger SQLite lokal dan report hash adalah coherence evidence/attestation migration-time, bukan signature anti-forgery terhadap attacker yang menguasai file/host atau melakukan offline binary editing secara konsisten. Karena itu backup artifact dan custody eksternal tetap wajib.

### 8.5 Backup retention control plane — revalidation sebelum prune

Retention protected backup memakai control plane `node src/backup/cli.ts retention`; plaintext copy lane tetap retired. Policy implementasi pada frozen HEAD adalah union count-based **7 daily + 4 weekly + 12 monthly** dengan coverage interval 48 jam sebagai floor operasional (`docs/decisions/0028-backup-protected-retention-rotation.md`). Control plane tidak pernah prune hanya karena row plan lama mengatakan eligible.

Urutan yang wajib dipahami operator:

1. jalankan dry-run dulu tanpa `--execute`; tidak ada byte/evidence yang dihapus;
2. execute hanya dengan owner decision reference dan actor owner yang punya capability `retire_package`;
3. untuk setiap candidate, control plane mengevaluasi `currentPruneSafety` current: candidate bukan newest verified, ada successor verified yang lebih baru, dan bytes successor consistent;
4. bila verification callback tersedia, successor diverifikasi fresh immediately before prune, lalu candidate juga diverifikasi fresh; kegagalan salah satu mem-block prune;
5. di dalam retirement write epoch, `preCommitInvariant` menjalankan final `currentPruneSafety` revalidation lagi sebelum delete; inilah penutup verify→prune TOCTOU dari OPEN-4;
6. bila successor corrupt/berubah di tengah window, hasil yang sah adalah `blocked`, bukan prune.

Dry-run command:

```powershell
node src/backup/cli.ts retention --db $Db --username $BackupOperatorUsername --password-env KASIR_BACKUP_OPERATOR_PASSWORD --device-secret-env KASIR_BACKUP_DEVICE_SECRET --reason $OwnerDecisionRef
```

Execute command hanya setelah owner approval eksplisit dan dry-run dibaca:

```powershell
node src/backup/cli.ts retention --db $Db --username $BackupOperatorUsername --password-env KASIR_BACKUP_OPERATOR_PASSWORD --device-secret-env KASIR_BACKUP_DEVICE_SECRET --reason $OwnerDecisionRef --execute
```

Jangan menaruh password/device secret/recovery key/signing key sebagai command argument. Env var hanya ada di shell operator selama dibutuhkan. Exit `0` dengan `executed=false` pada dry-run bukan bukti deletion; baca `results[]`. Pada execute, satu `blocked` berarti STOP dan review evidence, bukan retry berulang buta.

## 9. Continuity dan rollback incident lane

### 9.1 Continuity replay proof yang wajib

Continuity drill bukan lagi attestation-only. Evidence yang sah harus membuktikan:

1. activation dari protected backup byte-verified;
2. startup tanpa mutation dan integrity/FK clean;
3. mode counter sale with continuity marker;
4. sale bertanda incarnation-bound diposting dengan idempotency key continuity;
5. sale unmarked dan sensitive admin diblok selama continuity;
6. premature owner release diblok;
7. journal hash chain valid;
8. structured proof `continuity_replay_merge_proof` v1 mengikat incarnation id, journal bytes/head hash, operation count, sale refs, per-operation intent/commit hashes, semantic hash continuity dan recovered primary;
9. replay menghasilkan semantic equality dan mencegah double-counting;
10. owner release terjadi hanya setelah proof diverifikasi ulang terhadap journal dan database current;
11. final primary integrity/FK clean.

### 9.2 Rollback policy

Rollback migration adalah **restore-only**:

- tidak ada reverse SQL rollback untuk EM-6..EM-10;
- jangan mengedit `PRAGMA user_version`, table, trigger, view, atau marker manually;
- bila failure terjadi sebelum final retirement, freeze writer dan gunakan protected backup/continuity lane yang sah;
- plaintext copy/verify-copy retired dan tidak boleh dipakai sebagai jalur recovery;
- incident continuity harus punya owner incident reference, proof replay current, dan owner release; bukan hanya file attestation lama;
- database lane intermediate yang ditinggalkan bukan state operasional; boot fail-closed adalah perilaku perlindungan yang benar.

## 10. Stop/go gates operator

Software gate yang dapat dibuktikan di frozen HEAD sudah PASS dan tidak boleh dihapus dari checklist hanya karena production window belum mulai. Owner/fisik/window gates tetap tanggung jawab owner dan harus dibuktikan fresh; tidak ada klaim software untuk hal yang hanya bisa dibuktikan fisik.

| Gate | Status/bukti frozen HEAD | GO hanya bila | STOP bila |
|---|---|---|---|
| Gate 0: implementation identity | **PASS** bila checkout diverifikasi persis sesuai bagian 1 terhadap baseline `762dc179d635e6ecc0c2acaf81738f74b40e02c6` | diff implementation surface kosong; runbook ini dibaca dari baseline atau descendant docs-only | diff surface tidak kosong, dependency/lockfile berubah, atau hash diganti tanpa regenerasi |
| Gate 1: owner authorization | owner responsibility; tidak software-verified | window decision, approved-by, decision ref, actor owner aktif, session/device aktif, downtime acceptance, dan accepted-risk same-host/POS draft lengkap | owner belum memberi written approval atau identity/custody tidak terbukti |
| Gate 2: environment/software | **PASS**: `npm ci` exit 0; `npm run verify` exit 0; typecheck pass; static guard pass; tests 1847/1847 pass pada frozen-baseline evidence; invariant descendant adalah exit 0 dan fail 0 | dependency/typecheck/test/static guard pass pada mesin migration yang sama | dependency/test/typecheck/static guard gagal atau Node bukan `>=26 <27` |
| Gate 3: adversarial disposition | **PASS**: round15-final probe 7/7; 15 original CLOSED + 5 fix lanes dispositioned | evidence fix lanes tetap pada implementation surface frozen dan owner menerima residual POS draft/same-host | probe adversarial gagal, implementation surface berubah, atau owner menolak residual |
| Gate 4: positive-chain software proof | **PASS**: harness frozen HEAD 12/12 exit 0; schema final 905; EM-10 retired; artifact/audit anchor exact; integrity/FK clean | evidence proof index/summary hash cocok dan tidak ada step fail | satu step bukan exit 0/pass, schema/retirement/report/audit mismatch |
| Gate 5: quiet window | runtime owner/operator gate; capability dibuktikan dalam positive-chain tetapi harus fresh di window | writer inventory lengkap, writer stop terbukti, observasi idle >=120 detik per evidence, zero remaining writers | POS/backup/restore/CLI atau SQLite writer lain masih aktif |
| Gate 6: backup/restore/drill | runtime gate; software capability PASS dalam proof, hardware tetap owner/fisik | protected backup coherent, restore drill pass dalam window, empat drill software pass, continuity proof lengkap, hardware power evidence owner ada | backup lane invalid, drill artifact hilang/fail, bundle tidak terikat migration, atau hardware evidence belum ada |
| Gate 7: artifact/signing integrity | **PASS untuk software/custody lane pada frozen HEAD**: cryptographic verification boundary implemented dan exercised dalam positive-chain; BK-01 CLOSED dengan custody CLI end-to-end 13/13 pass serta prosedur executable. Runtime artifact/signature proof tetap harus fresh di window | artifact provenance valid, signature Ed25519 verify terhadap owner custody fingerprint, hash cocok audit anchor, owner/installation/window/predecessor/process binding cocok, **dan** key production berasal dari lane custody packaged | key file missing/mismatch; fingerprint bukan dari custody eksternal; signature invalid; hash/file berubah; artifact beda slice/schema/window/owner/installation/process; key dibuat manual SQL/ad-hoc/wrapper |
| Gate 8: slice execution | runtime gate; exact ordering PASS dalam proof | step selesai atomic, report pass/active sesuai step, FK clean, rejected rows zero, schema/report hash sesuai | error apa pun, report fail, invariant violation, rejected rows, schema tidak sesuai |
| Gate 9: final operational state | runtime gate; final state PASS dalam proof | schema 905, retirement marker `retired`, exact-only shape, startup production berhasil, smoke POS pass, final protected backup dibuat/verified | boot fail-closed, marker dormant/missing, shape masih legacy/dual-write, smoke gagal, backup final gagal |
| Gate 10: physical custody/media | owner responsibility; tidak software-verified | USB/key custody rotation pass, dua recovery copies separated, signing-key custody witness lengkap, hardware/power drill fisik documented | private key tidak terkendali, fingerprint source tidak independent, copy plaintext dipakai, UPS/hardware evidence absent |

Keputusan operator: **software gates ALL PASS pada frozen HEAD**. Production tetap **NO-GO** sampai owner gates canonical yang applicable pada **`owner-decision-register-r1`** (core XG-01..XG-28 plus supplemental rows) diratifikasi tertulis pada `docs/reviews/owner-packet-r4-2026-12.md`, evidence rehearsal/cutover yang diminta gate itu ada, dan semua runtime owner/fisik/window gates di bagian ini PASS. `docs/ops/owner-decision-packet-2026-12.md` adalah packet penjelas dan pemetaan dua-layer legacy OP-D1–OP-D6, bukan izin memakai formulir OP-D1–OP-D6 sebagai ratification migration. GO hanya bila semua baris yang berlaku PASS dan owner secara terpisah memilih GO pada XG-28. Software PASS di frozen HEAD bukan izin melewati owner decision, window, fisik, atau owner evidence. Bila satu gate FAIL, STOP dan ikuti troubleshooting/incident lane; jangan memulai atau melanjutkan mutation dengan patch manual.

## 11. Post-migration verification yang harus ada

Jangan mengklaim sukses hanya karena command exit 0. Evidence minimal:

- output migration CLI per step disimpan immutable;
- schema final `905`;
- `exact_money_em10_retirement_state.status='retired'` dan report hash cocok dengan immutable report;
- shape items exact-only (`price_minor` ada, legacy `price` tidak ada);
- tidak ada staging EM-6, view/projection legacy REAL, atau mutable legacy columns yang seharusnya retired;
- `PRAGMA integrity_check` dan `PRAGMA foreign_key_check` clean;
- startup aplikasi production berhasil pada schema final;
- smoke test POS owner-approved pass;
- protected backup final dibuat dan diverifikasi;
- audit export dan migration report archive masuk custody artifact.

Sebelum smoke check resmi, protected backup final pasca-migration wajib dibuat dan diverifikasi melalui packaged backup CLI. Ini harus terjadi setelah EM-10 retirement sukses dan sebelum `post-migration-smoke.cmd`, karena smoke check ikut memeriksa backup final schema `905`. Pastikan `KASIR_BACKUP_OPERATOR_PASSWORD` dan `KASIR_BACKUP_DEVICE_SECRET` hanya ada sebagai environment variable shell operator sesuai `docs/ops/backup-operations-runbook.md`; jangan menaruh secret sebagai command argument, transcript, screenshot, chat, atau artifact.

```powershell
$FinalBackupCreateText = node src/backup/cli.ts create --db $Db --username $BackupOperatorUsername --backup-root $BackupRoot | Out-String
if ($LASTEXITCODE -ne 0) { throw "final protected backup create failed with exit code $LASTEXITCODE" }
$FinalBackupCreateText | Set-Content -Encoding utf8 (Join-Path $Ops "final-backup-create.json")
$FinalBackupCreate = $FinalBackupCreateText | ConvertFrom-Json
$FinalBackupId = [string]$FinalBackupCreate.backup.id
if ($FinalBackupId.Length -eq 0) { throw "final protected backup create output is missing backup.id" }
$FinalBackupVerifyText = node src/backup/cli.ts verify --db $Db --username $BackupOperatorUsername --backup-id $FinalBackupId | Out-String
if ($LASTEXITCODE -ne 0) { throw "final protected backup verify failed with exit code $LASTEXITCODE" }
$FinalBackupVerifyText | Set-Content -Encoding utf8 (Join-Path $Ops "final-backup-verify.json")
$FinalBackupVerify = $FinalBackupVerifyText | ConvertFrom-Json
if ($FinalBackupVerify.verification.result -ne "pass") { throw "final protected backup verification result is not pass: $($FinalBackupVerify.verification.reason)" }
Write-Host "final protected backup verified: $FinalBackupId"
```

Expected: create exit `0` dengan `backup.id` non-kosong, verify exit `0`, dan `verification.result = pass`. Bila create/verify gagal, STOP; traffic POS tetap tertutup dan ikuti troubleshooting/incident lane yang sah.

Smoke check resmi sebelum traffic POS dibuka:

<!-- migration-command-guard id="post-migration-smoke-command-v1" role="canonical" counterpart="docs/ops/owner-execution-playbook.md" -->
```powershell
scripts/ops/post-migration-smoke.cmd --db $Db --report (Join-Path $Ops "post-migration-smoke-report.json")
```
<!-- end-migration-command-guard id="post-migration-smoke-command-v1" -->

Expected: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`. Bila FAIL, STOP dan jangan buka traffic POS.

## 12. Troubleshooting fail-closed umum

| Gejala/error | Arti current | Tindakan sah |
|---|---|---|
| `exact-money evidence trust anchor failed` | artifact root tidak cocok dengan database-durable operator evidence anchor, window/actor tidak cocok dengan record database, atau anchor evidence tidak ada | STOP. Jangan patch artifact atau audit. Generate ulang evidence melalui lane sah pada window/approval yang benar. |
| `--evidence-signing-key-file is required` / private key tidak cocok active signing epoch | evidence production tidak dapat ditandatangani secara sah atau key custody salah | STOP. Pasang media custody owner yang benar; jangan generate key baru diam-diam atau menyalin key ke repo/artifact. Rotasi hanya lewat key-custody runbook. |
| `--trusted-evidence-signing-key-fingerprint` missing/malformed/untrusted/signature verification failure | migration tidak dapat membuktikan anchor evidence terhadap root-of-trust owner | STOP. Baca fingerprint dari custody/catalog owner eksternal; jangan copy dari artifact/database. Bila compromise dicurigai, buka incident dan rotasi epoch. |
| `serial integration lock is not owned by this owner actor` | migration actor bukan owner actor yang terikat pada artifact/window | STOP. Generate ulang evidence sebagai owner yang benar atau loginkan owner tersebut pada device aktif. |
| `serial integration lock was not acquired through the operator evidence CLI` | artifact mengaku diakuisisi process selain evidence CLI produksi, misalnya migration CLI | STOP. Ini process provenance mismatch/forgery. Generate ulang artifact melalui `exact-money-operator-entrypoint.ts`; jangan wrapper atau patch process string. |
| `production generator provenance` | artifact hilang/tidak berasal dari generator produksi atau metadata provenance dihapus | STOP. Generate ulang dari lane sah pada window baru; jangan patch metadata. |
| `--artifact-root is required` pada migration/control step | boundary evidence production tidak dimuat; pasca R9-01 control-DDL juga tidak dapat berjalan tanpa artifact root | STOP. Gunakan artifact root slice/predecessor yang benar; jangan menjalankan DDL control tanpa evidence boundary. |
| `artifact root is not the predecessor evidence package committed by the predecessor report` | root control-DDL bukan package evidence yang hash-nya committed oleh report predecessor, atau file di dalamnya berubah | STOP. Jangan patch hash/file. Gunakan root immutable yang benar atau generate ulang lane melalui window sah. |
| `--actor-user-id does not match the artifact-bound migration actor` / `migration actor is not an active owner` | actor control tidak sama dengan artifact atau bukan owner aktif dengan session/device valid | STOP. Owner yang benar harus login pada device aktif dan evidence harus terikat pada actor tersebut. |
| `database schema ... does not match required` | evidence slice dipanggil pada schema yang salah | STOP; jangan skip atau reorder slice. |
| `serial integration lock already exists` | ada execution evidence lane yang belum selesai atau crash sebelumnya | STOP; pastikan tidak ada writer, owner review, lalu ikuti cleanup/incident lane sah. |
| `another SQLite writer is active` | quiet window belum benar | hentikan writer secara operasional dan ulangi inventory; jangan bypass. |
| `drill artifact command failed` | drill lane tidak pass atau adapter/runner error | STOP. Pada baseline ini stderr adapter **dapat kosong**; dry-run 2026-12 EM-9 gagal persis dengan stderr kosong ketika continuity drill tidak menulis artifact. Stderr kosong bukan berarti tidak ada kegagalan dan bukan izin retry. Baca artifact drill yang ada di artifact root (`restore.evidence.json`, `power-loss.evidence.json`, `continuity.evidence.json`, `rollback.evidence.json`) dan/atau work-dir drill, perbaiki lingkungan drill/path, lalu generate ulang evidence dari lane sah. |
| `exact_money_lane_incomplete` saat boot | schema masih intermediate/dormant | bukan bug boot; lanjutkan window yang sah atau rollback/continuity. |
| `schema_version_incoherent` | marker dan immutable evidence tidak cocok atau shape salah | STOP total; jangan manual SQL. |
| `plaintext backup copy path is retired` | copy/verify-copy plaintext memang dimatikan | jangan mencoba jalur plaintext; gunakan protected lane yang sah. |
| `database_process_locked` | instance/proses lain memegang database | tutup instance lain; jangan menjalankan dua writer. |

## Appendix A — Drill adapter operator yang masih diperlukan

`scripts/drill/run-drills.ts` menerima `--drill restore|power-loss|continuity|rollback`, `--work-dir`, `--artifact`, dan migration-binding arguments berbeda dari `--drill-command` evidence CLI. Karena itu adapter tetap diperlukan. Simpan sebagai `$Ops\exact-money-drill-adapter.mjs`. Adapter ini tidak memalsukan drill; ia hanya meneruskan binding dan gagal bila salah satu drill gagal. Pada baseline HEAD file yang sama tersedia sebagai `scripts/exact-money-drill-command-adapter.mjs`; operator boleh menyalin file repo itu persis ke `$DrillAdapter` dan wajib membiarkan isinya byte-identical.

**Observability caveat yang belum diperbaiki pada baseline ini:** bila drill runner gagal sebelum menulis artifact/error detail ke output process, adapter dapat memunculkan `drill artifact command failed:` dengan stderr kosong. Temuan ini dibuktikan pada dry-run EM-9 path-length failure (`docs/reviews/migration-runbook-dryrun-2026-12.md`). Operator harus memperlakukan stderr kosong sebagai failure fail-closed, memeriksa artifact/work-dir drill dan constraint path pendek di bagian 6.1, lalu mengenerate ulang evidence; jangan menganggapnya sukses, jangan menambal artifact, dan jangan retry berulang pada root yang sama.

```javascript
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const value = (key) => {
  const index = args.indexOf(key);
  return index >= 0 ? args[index + 1] : undefined;
};
const required = [
  "--installation-id",
  "--schema-version",
  "--app-version",
  "--backup-id",
  "--window-id",
  "--window-started-at",
  "--window-ends-at",
  "--artifact-root",
];
for (const key of required) {
  const supplied = value(key);
  if (supplied === undefined || supplied.length === 0 || supplied.startsWith("--")) {
    throw new Error(`${key} is required`);
  }
}

const repoRoot = resolve(process.env.KASIR_REPO_ROOT ?? process.cwd());
const drillRunner = join(repoRoot, "scripts", "drill", "run-drills.ts");
if (!existsSync(drillRunner)) throw new Error(`missing drill runner: ${drillRunner}`);
const artifactRoot = resolve(value("--artifact-root"));
mkdirSync(artifactRoot, { recursive: true });

const bindingArgs = [
  "--migration-installation-id", value("--installation-id"),
  "--migration-schema-version", value("--schema-version"),
  "--migration-app-version", value("--app-version"),
  "--migration-backup-id", value("--backup-id"),
  "--execution-window-id", value("--window-id"),
  "--execution-window-started-at", value("--window-started-at"),
  "--execution-window-ended-at", value("--window-ends-at"),
];

for (const drill of ["restore", "power-loss", "continuity", "rollback"]) {
  const artifact = join(artifactRoot, `${drill}.evidence.json`);
  const workDir = join(artifactRoot, `work-${drill}`);
  const result = spawnSync(process.execPath, [
    drillRunner,
    "--drill", drill,
    "--work-dir", workDir,
    "--artifact", artifact,
    ...bindingArgs,
  ], { cwd: repoRoot, encoding: "utf8", timeout: 15 * 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(`${result.stdout ?? ""}${result.stderr ?? ""}`);
    process.exit(result.status ?? 1);
  }
  if (!existsSync(artifact)) throw new Error(`${drill} drill did not produce ${artifact}`);
}

console.log(JSON.stringify({ status: "pass", artifactRoot }, null, 2));
```

## Appendix B — Ringkasan audit docs-vs-code pada baseline HEAD

- `EXPECTED_SCHEMA` current persis `{ em6: 25, em7: 901, em8: 902, em9: 904, em10: 905 }`; schema v25 adalah baseline frozen karena fraud lineage fix ada di implementation surface.
- Packaged production evidence entrypoint `src/db/exact-money-operator-entrypoint.ts` mewajibkan `--evidence-signing-key-file`; private key harus cocok active signing epoch dan tidak pernah masuk database/artifact/log.
- Packaged production migration entrypoint `src/db/exact-money-production-migration.ts` mewajibkan `--trusted-evidence-signing-key-fingerprint`; provenance/artifact/owner/signature boundary dimuat sebelum semua step, termasuk control-DDL.
- Pasca R9-01, control-DDL memerlukan `--artifact-root`, `--predecessor-hash`, dan `--actor-user-id`; root yang sah adalah predecessor evidence package, bukan fresh same-schema evidence.
- Artifact root evidence harus berbeda per slice. EM-9/EM-10 dalam runbook ini memakai `--drill-command` adapter; empat `--drill-*` artifact-path flags tidak boleh ditulis sebagai boolean flags bersama `--drill-command`.
- Drill adapter repo-local adalah `scripts/exact-money-drill-command-adapter.mjs`; ia hanya mengadaptasi arguments ke `scripts/drill/run-drills.ts` dan tidak memalsukan drill.
- Continuity drill current memerlukan replay merge proof dan release revalidasi proof terhadap state current.
- Semantic snapshot current memakai streaming canonical `formatVersion 2`; export/archive evidence memakai streaming row-digest, sehingga rehearsal blocker canonical object-key lama tidak dipakai sebagai baseline valid.
- Backup lane semantic validation enforced saat protected backup dibuat. Trigger SQLite lokal dan report hash adalah coherence/tamper-evidence controls, bukan signature anti-forgery terhadap attacker yang menguasai file/host atau custody key/fingerprint.
- Backup retention execute current melakukan fresh verification successor/candidate sebelum prune dan final prune-safety revalidation inside retirement write epoch; OPEN-4 TOCTOU tidak lagi menjadi blocker software.
- Runtime boot final current menolak lane maintenance/incomplete/incoherent untuk operational startup.
- Fraud aggregation collusion, policy/review audit lineage, retention TOCTOU, dan POS draft hardening sudah masuk merge commits pada frozen HEAD; adversarial probe permanen pass 7/7.
- POS draft residual tetap deliberate scoping: envelope v2 integrity/base64url adalah hardening, bukan encryption/ACL; same-origin attacker atau browser-profile access masih residual owner-risk.
- RB-01 process mismatch sudah ditutup: identity serial lock adalah owner actor + installation + execution window, sedangkan process evidence tetap provenance akuisisi `exact-money-operator-cli`. Positive-chain proof frozen HEAD membuktikan packaged evidence CLI → packaged migration CLI menyelesaikan EM-6..EM-10 sampai retirement.
- BK-01 **CLOSED** pada frozen HEAD: `src/backup/cli.ts` menyediakan `provision-signing-key`, `export-signing-key`, `register-signing-key`, `rotate-signing-key`, dan `retire-signing-key`; prosedur executable ada di `docs/runbooks/backup-key-custody.md`; fresh proof `node --test tests/backup-signing-key-custody-e2e.test.ts tests/backup-production-wiring.test.ts` pass 13/13. Positive-chain tetap memakai proof-only key, sehingga production wajib memakai custody lane owner nyata.
