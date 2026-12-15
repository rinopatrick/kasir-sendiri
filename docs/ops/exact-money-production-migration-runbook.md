# Runbook Operator: Migrasi Produksi Exact-Money EM-6..EM-10

**Status dokumen: FINAL OPERATOR RUNBOOK untuk HEAD `0102aad`; BUKAN otorisasi otomatis untuk memulai produksi.** Positive-chain production EM-6..EM-10 sudah PASS end-to-end. Adversarial review terbaru round 12 tetap `NO-GO` karena design-boundary `same-host trigger-drop consistent forgery` dan clone replay tidak berubah. Operator hanya boleh lanjut setelah owner memberi accepted-risk tertulis atas boundary itu **dan** semua gate owner/fisik/software di bagian 10 PASS; satu FAIL berarti STOP.

## 1. Target commit dan batas validitas

Baseline implementasi yang diverifikasi untuk runbook ini:

```text
0102aad798c757ad4e2af66ad632dfab8486cdc2
```

Commit dokumentasi anak yang memuat file ini **bukan** target implementasi kedua. Operator boleh membaca runbook dari commit implementasi tersebut atau dari commit dokumentasi anak, tetapi hanya jika implementation surface persis sama. Sumber kebenaran target tetap hash implementasi di atas; jangan mengganti hash ini dengan hash commit dokumentasi.

Dari root repo, operator memverifikasi checkout dengan:

```powershell
$ImplementationBaseline = "0102aad798c757ad4e2af66ad632dfab8486cdc2"
git merge-base --is-ancestor $ImplementationBaseline HEAD
if ($LASTEXITCODE -ne 0) { throw "checkout is not the documented baseline or its descendant" }
git diff --exit-code $ImplementationBaseline HEAD -- src scripts package.json package-lock.json
if ($LASTEXITCODE -ne 0) { throw "implementation surface differs; runbook invalid" }
```

Runbook valid hanya pada baseline di atas dan descendant dokumentasi yang tidak mengubah implementation surface (`src/`, `scripts/`, `package.json`, `package-lock.json`). Dengan demikian range validitas eksplisit adalah mulai commit `0102aad798c757ad4e2af66ad632dfab8486cdc2` inklusif sampai tepat sebelum commit pertama yang mengubah implementation surface atau gate evidence; dokumen invalid segera pada commit itu. Yang wajib kosong adalah diff implementation surface terhadap baseline. Bila diff tidak kosong, checkout bukan descendant, atau command gagal, dokumen ini kedaluwarsa dan harus diregenerasi/diverifikasi ulang. Jangan menambal hash, mengedit artifact, menyalin output lama, atau memakai runbook ini pada implementation surface lain.

Tanggal verifikasi workspace: **2026-12-13 UTC**.

## 2. Gate status current — positive PASS, adversarial NO-GO, owner/fisik tersisa

| Evidence/gate | Status akurat pada baseline |
|---|---|
| Positive-chain production | **PASS** di `docs/reviews/positive-chain-proof-2026-12.md`: 12/12 langkah exit 0 sampai schema `905` dan EM-10 `retired`; report chain lengkap, artifact hash cocok audit anchor, integrity/FK clean. |
| Adversarial terbaru | **round 12 = NO-GO** di `docs/reviews/adversarial-review-round12-2026-12.md`. Positive-chain blocker round itu sudah dijelaskan sebagai artefak probe/timeout dan kini PASS. Dua design findings tidak berubah: same-host attacker yang dapat menulis database+artifact dapat consistent-forgery setelah drop trigger; artifact/anchor dapat replay pada clone byte-identical. |
| Threat boundary wajib | Evidence anchor produksi disigning Ed25519 dan diverifikasi terhadap `--trusted-evidence-signing-key-fingerprint` dari custody owner; ini menolak trigger-drop consistent forgery selama private key/fingerprint custody tidak dikuasai attacker. Clone byte-identical adalah restore/rollback custody sah atau incident, bukan installation independen. |
| Syarat owner tersisa | accepted-risk tertulis untuk dua boundary di atas, maintenance window, USB/key-custody rotation, hardware/power drill fisik. Tanpa owner acceptance eksplisit, production verdict tetap NO-GO. |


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

Matriks berikut diselaraskan dengan implementasi final pada `0102aad798c757ad4e2af66ad632dfab8486cdc2`. Probe source Node one-off dijalankan pada checkout target dan semua capability berikut keluar `true`; probe ini membuktikan presence/order kontrak source, bukan menggantikan test end-to-end.

| Capability | Fakta current |
|---|---|
| Evidence CLI entrypoint | `node src/db/exact-money-operator-entrypoint.ts` ada dan mem-parse slice `em6`, `em7`, `em8`, `em9`, `em10` |
| Schema evidence per slice | `em6=23`, `em7=901`, `em8=902`, `em9=904`, `em10=905` |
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

## 4. Verifikasi command surface yang benar-benar dijalankan

Probe aman berikut dijalankan pada checkout target setelah `npm ci`; tidak ada production data yang disentuh. CLI ini memang tidak menyediakan help interaktif normal, jadi kegagalan parsing adalah bukti fail-closed, bukan perintah operasional.

| Command probe | Hasil teramati |
|---|---|
| `node src/db/exact-money-operator-entrypoint.ts --help` | exit `1`, error `--db is required` |
| `node src/db/exact-money-production-migration.ts --help` | exit `1`, usage menampilkan persis union `--step em6-migrate|em7-migrate|em8-migrate|em9-control-ddl|em9-activate|em10-control-ddl|em10-retire`, instruksi distinct `--artifact-root`, instruksi artifact predecessor untuk control-DDL, dan larangan bypass owner/installation/window/evidence-acquisition binding |
| `node scripts/drill/run-drills.ts --help` | exit `1`, `invalid argument near --help` |
| `node src/backup/cli.ts --help` | exit `2`, usage `create, list, verify, copy, verify-copy, or drill` |
| `node scripts/check-exact-money-static.ts` | exit `0`, `exact-money static guard: ok (230 files scanned, 35 baselined legacy debt entries)` |

Probe source matrix capability juga dijalankan dengan Node one-off dan semua row capability inti keluar `true`. Verifikasi repo penuh pada checkout target sebelum dokumen ini ditulis:

```text
npm run verify
# typecheck: pass
# exact-money static guard: pass
# tests: 1612 pass, 0 fail
```

Operator tidak boleh menjalankan `--help` di mesin produksi sebagai bagian migration; probe di atas hanya catatan verifikasi dokumentasi. `--help` tidak diimplementasikan sebagai help ramah-operator. Command migration/evidence produksi tidak memiliki dry-run aman end-to-end: evidence CLI sengaja melakukan observasi writer, backup, restore drill, dan audit writes; migration CLI sengaja bermutasi. Karena itu command produksi diverifikasi dari parser/usage, source contract, test suite, dan probe fail-closed, bukan dengan menjalankannya pada database produksi atau pseudo-produksi dari dokumen ini. Automated end-to-end test memakai source packaged CLI apa adanya, file SQLite nyata, artifact/hash/report nyata, dan child process migration nyata; hanya clock observasi 120 detik dikompresi melalui test preload agar suite tidak menunggu sepuluh menit. Produksi tetap memakai clock nyata dan command persis bagian 6.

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
- accepted-risk tertulis atas dua boundary adversarial round 12 (residual clone replay/custody boundary) bila owner memilih lanjut.

Command pada subbagian ini memakai variabel PowerShell yang didefinisikan persis di bagian 6.1; copy-paste blok variabel itu dulu, lalu kembali ke sini. Setelah adapter dan input EM-8 siap tetapi sebelum evidence pertama, jalankan preflight resmi dari root repo:

```powershell
scripts/ops/preflight-check.cmd --db $Db --ops-root $Ops --backup-root $BackupRoot --drill-adapter $DrillAdapter --policy-mapping-file $PolicyMappingFile --approval-transition-file $ApprovalTransitionFile --report (Join-Path $Ops "preflight-report.json")
```

Expected: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`. Abort bila ada `FAIL`, writer aktif, backup invalid/basi, disk kurang, artifact lama, adapter/input EM-8 invalid.

### 5.2 USB/key-custody rotation

Ikuti `docs/runbooks/backup-key-custody.md` sebagai otoritas custody. Ringkasan operator:

- recovery key dan signing key berbeda; jangan mencampur epoch atau fingerprint;
- sediakan minimal dua copy recovery yang terpisah secara fisik, masing-masing dengan `storageClass`, custodian label non-secret, lokasi, dan owner decision reference;
- jangan menaruh private key, seed phrase, passphrase, foto key, atau secret material di artifact migration, chat, ticket, screenshot, atau runbook;
- rotasi harus atomic di control plane backup; tidak boleh ada durable zero-active-key gap atau two-active-key conflict;
- kehilangan satu copy adalah incident custody dan harus dipulihkan sebelum owner mengklaim margin recovery;
- plaintext `copy`/`verify-copy` backup CLI retired; jangan membuat copy database plaintext ke USB sebagai “jalan pintas”.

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
$WindowId = "MW-YYYYMMDD-01"
$WindowStartedAt = "2026-01-01T00:00:00.000Z"
$WindowEndsAt = "2026-01-01T08:00:00.000Z"
$PolicyMappingFile = Join-Path $Ops "em8-policy-mappings.json"
$ApprovalTransitionFile = Join-Path $Ops "em8-approval-transitions.json"
$DrillAdapter = Join-Path $Ops "exact-money-drill-adapter.mjs"
# --drill-command mengharapkan path file adapter .mjs, bukan shell command.
$DrillCommand = $DrillAdapter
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
- `$ApprovedBy` harus berupa `auth_users.id` owner aktif, bukan display name atau label witness arbitrary. Approver boleh actor yang sama atau owner aktif berbeda. Evidence CLI memvalidasi approver sebagai owner aktif, lalu menulis `migrationActor`, `approvedBy`, `ownerDecisionRef`, execution window, binding backup/restore-drill, dan hash seluruh artifact ke database-durable audit anchor. Migration CLI tidak menerima approver baru: ia membaca actor dari artifact, membuktikan actor owner aktif dengan session/device aktif, lalu membandingkan actor, window, backup/restore-drill, dan semua byte artifact dengan anchor tersebut. Karena itu approver/window tidak dapat direbind setelah evidence dibuat.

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
    "--window-started-at", $WindowStartedAt, "--window-ends-at", $WindowEndsAt
  )
  if ($WithDrill) { $CliArgs += @("--drill-command", $DrillCommand) }
  $script:Out = node @CliArgs
  Assert-NativeSuccess "evidence $Slice"
  Save-CliOutput "evidence-$Slice" $script:Out
  return $script:Out
}
function Invoke-ExactMoneyMigration {
  param([string]$Step, [string]$ArtifactRoot, [string[]]$ExtraArgs)
  $CliArgs = @("src/db/exact-money-production-migration.ts", "--step", $Step, "--db", $Db, "--artifact-root", $ArtifactRoot) + $ExtraArgs
  $script:Out = node @CliArgs
  Assert-NativeSuccess $Step
  Save-CliOutput "migration-$Step" $script:Out
  return $script:Out
}
```

```powershell
# 1. EM-6 evidence pada schema 23, lalu migrate ke 901.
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
2. evidence untuk setiap slice digenerate fresh di dalam window yang sama melalui `exact-money-operator-entrypoint.ts` pada schema lane yang benar dan artifact root slice yang berbeda;
3. tidak ada file artifact yang diedit, disalin antar-slice, atau dipakai ulang; hash artifact adalah hash file asli;
4. protected backup dan restore-file drill yang dirujuk semantic snapshot berada di dalam execution window dan schema/app/installation-bound;
5. EM-9/EM-10 memakai drill bundle asli dari adapter drill, termasuk continuity replay proof current;
6. setiap predecessor hash diambil dari output report/activation report durable step sebelumnya;
7. control-DDL memakai predecessor artifact package yang benar (`EM-8` untuk `em9-control-ddl`, `EM-9 activation evidence` untuk `em10-control-ddl`) dan `--actor-user-id` yang sama dengan artifact-bound owner actor;
8. bila satu gate gagal, operator berhenti dan mengenerate ulang evidence melalui lane sah pada window/approval yang benar; tidak ada patch manual.

Bila evidence lengkap ditolak karena owner/installation/window/predecessor/process-acquisition binding, itu bukan permintaan untuk menambal evidence; STOP dan generate ulang melalui lane sah atau eskalasi maintainer.

## 7. Urutan migration yang benar secara arsitektur

Urutan wajib, tidak boleh diacak:

1. evidence EM-6 pada schema 23 ke `$ArtifactRootEm6`;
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

Evidence generator membuat artifact inti berikut untuk slice evidence-backed:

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

| Gate | GO hanya bila | STOP bila |
|---|---|---|
| Gate 0: implementation identity | verifikasi bagian 1 pass: diff implementation surface terhadap target commit kosong persis | diff surface tidak kosong, dependency/lockfile berubah, atau runbook belum diregenerasi |
| Gate 1: owner authorization | window decision, approved-by, decision ref, actor owner aktif, session/device aktif, downtime acceptance lengkap | owner belum memberi written approval atau identity tidak terbukti |
| Gate 2: environment | Node `>=26 <27`, dependencies `npm ci`, `npm run verify` pass, exact-money static guard pass | dependency/test/typecheck/static guard gagal |
| Gate 3: quiet window | semua writer inventory lengkap, writer stop terbukti, observasi idle >=120 detik, zero remaining writers | proses POS/backup/restore/CLI atau SQLite writer lain masih aktif |
| Gate 4: backup/restore | protected backup classification coherent, restore drill pass dalam window, byte hashes valid | backup `unsupported_schema`, `schema_number_only`, `not_lane_verified`, atau restore drill gagal |
| Gate 5: drill hardware/software | empat drill pass, continuity replay proof lengkap, hardware power evidence owner ada | drill artifact hilang, tidak pass, bundle tidak terikat migration, atau hardware evidence belum ada |
| Gate 6: artifact integrity | artifact provenance valid, hash cocok dengan database-durable audit anchor, owner/installation/window/evidence-acquisition/predecessor binding cocok, artifact root slice/control predecessor tepat | file hilang, hash mismatch terhadap anchor, artifact lama, artifact beda slice/schema/window/owner/installation/process akuisisi, root control bukan predecessor package committed, atau actor control tidak cocok |
| Gate 7: slice execution | step selesai atomic, report `pass`, FK clean, rejected rows zero, schema/report hash sesuai | error apa pun, report fail, invariant violation, rejected rows, atau schema tidak sesuai |
| Gate 8: final operational state | schema 905, retirement marker `retired`, exact-only shape, smoke test pass, final protected backup dibuat | boot fail-closed, marker dorman/missing, shape masih legacy/dual-write, atau smoke test gagal |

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

Smoke check resmi sebelum traffic POS dibuka:

```powershell
scripts/ops/post-migration-smoke.cmd --db $Db --report (Join-Path $Ops "post-migration-smoke-report.json")
```

Expected: semua item `PASS |`, `HASIL AKHIR: PASS`, exit `0`. Bila FAIL, STOP dan jangan buka traffic POS.

## 12. Troubleshooting fail-closed umum

| Gejala/error | Arti current | Tindakan sah |
|---|---|---|
| `exact-money evidence trust anchor failed` | artifact root tidak cocok dengan database-durable operator evidence anchor, window/actor tidak cocok dengan record database, atau anchor evidence tidak ada | STOP. Jangan patch artifact atau audit. Generate ulang evidence melalui lane sah pada window/approval yang benar. |
| `serial integration lock is not owned by this owner actor` | migration actor bukan owner actor yang terikat pada artifact/window | STOP. Generate ulang evidence sebagai owner yang benar atau loginkan owner tersebut pada device aktif. |
| `serial integration lock was not acquired through the operator evidence CLI` | artifact mengaku diakuisisi process selain evidence CLI produksi, misalnya migration CLI | STOP. Ini process provenance mismatch/forgery. Generate ulang artifact melalui `exact-money-operator-entrypoint.ts`; jangan wrapper atau patch process string. |
| `production generator provenance` | artifact hilang/tidak berasal dari generator produksi atau metadata provenance dihapus | STOP. Generate ulang dari lane sah pada window baru; jangan patch metadata. |
| `--artifact-root is required` pada migration/control step | boundary evidence production tidak dimuat; pasca R9-01 control-DDL juga tidak dapat berjalan tanpa artifact root | STOP. Gunakan artifact root slice/predecessor yang benar; jangan menjalankan DDL control tanpa evidence boundary. |
| `artifact root is not the predecessor evidence package committed by the predecessor report` | root control-DDL bukan package evidence yang hash-nya committed oleh report predecessor, atau file di dalamnya berubah | STOP. Jangan patch hash/file. Gunakan root immutable yang benar atau generate ulang lane melalui window sah. |
| `--actor-user-id does not match the artifact-bound migration actor` / `migration actor is not an active owner` | actor control tidak sama dengan artifact atau bukan owner aktif dengan session/device valid | STOP. Owner yang benar harus login pada device aktif dan evidence harus terikat pada actor tersebut. |
| `database schema ... does not match required` | evidence slice dipanggil pada schema yang salah | STOP; jangan skip atau reorder slice. |
| `serial integration lock already exists` | ada execution evidence lane yang belum selesai atau crash sebelumnya | STOP; pastikan tidak ada writer, owner review, lalu ikuti cleanup/incident lane sah. |
| `another SQLite writer is active` | quiet window belum benar | hentikan writer secara operasional dan ulangi inventory; jangan bypass. |
| `drill artifact command failed` | drill lane tidak pass atau adapter/runner error | STOP; baca stderr, perbaiki lingkungan drill, generate ulang evidence. |
| `exact_money_lane_incomplete` saat boot | schema masih intermediate/dormant | bukan bug boot; lanjutkan window yang sah atau rollback/continuity. |
| `schema_version_incoherent` | marker dan immutable evidence tidak cocok atau shape salah | STOP total; jangan manual SQL. |
| `plaintext backup copy path is retired` | copy/verify-copy plaintext memang dimatikan | jangan mencoba jalur plaintext; gunakan protected lane yang sah. |
| `database_process_locked` | instance/proses lain memegang database | tutup instance lain; jangan menjalankan dua writer. |

## Appendix A — Drill adapter operator yang masih diperlukan

`scripts/drill/run-drills.ts` menerima `--drill restore|power-loss|continuity|rollback`, `--work-dir`, `--artifact`, dan migration-binding arguments berbeda dari `--drill-command` evidence CLI. Karena itu adapter tetap diperlukan. Simpan sebagai `$Ops\exact-money-drill-adapter.mjs`. Adapter ini tidak memalsukan drill; ia hanya meneruskan binding dan gagal bila salah satu drill gagal. Pada baseline HEAD file yang sama tersedia sebagai `scripts/exact-money-drill-command-adapter.mjs`; operator boleh menyalin file repo itu persis ke `$DrillAdapter` dan wajib membiarkan isinya byte-identical.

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

- `EXPECTED_SCHEMA` current persis `{ em6: 23, em7: 901, em8: 902, em9: 904, em10: 905 }`.
- Packaged production migration entrypoint ada di `src/db/exact-money-production-migration.ts`; provenance/artifact/owner boundary dimuat sebelum semua step, termasuk control-DDL.
- Pasca R9-01, control-DDL memerlukan `--artifact-root`, `--predecessor-hash`, dan `--actor-user-id`; root yang sah adalah predecessor evidence package, bukan fresh same-schema evidence.
- Artifact root evidence harus berbeda per slice. EM-9/EM-10 dalam runbook ini memakai `--drill-command` adapter; empat `--drill-*` artifact-path flags tidak boleh ditulis sebagai boolean flags bersama `--drill-command`.
- Drill adapter masih diperlukan karena interface drill runner dan evidence CLI berbeda; adapter hanya mengadaptasi arguments dan tidak memalsukan drill.
- Continuity drill current memerlukan replay merge proof dan release revalidasi proof terhadap state current.
- Pasca R9-02, backup lane semantic validation enforced saat protected backup dibuat. Evidence report/column bersifat insert-only melalui trigger yang harus benar-benar unconditional aborting; count/hash coherence dicek; EM-6 direkalkulasi semantic selama state lane `901` dapat direkalkulasi. Trigger SQLite lokal dan report hash tetap bukan signature anti-forgery terhadap attacker yang menguasai file/host.
- Runtime boot final current menolak lane maintenance/incomplete/incoherent untuk operational startup.
- RB-01 process mismatch sudah ditutup: identity serial lock adalah owner actor + installation + execution window, sedangkan process evidence tetap provenance akuisisi `exact-money-operator-cli`. Positive-chain proof pada baseline final membuktikan packaged evidence CLI → packaged migration CLI menyelesaikan EM-6..EM-10 sampai retirement. Negative mutation baseline tetap fail-closed; boundary same-host/clone replay tetap harus diterima owner eksplisit dan tidak boleh dipresentasikan sebagai kontrol anti-forgery kuat.
