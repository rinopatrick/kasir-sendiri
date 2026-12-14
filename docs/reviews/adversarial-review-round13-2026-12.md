> **Status lifecycle: CURRENT VERDICT per tanggal audit 2026-12-14 UTC.** Ini adalah verdict adversarial terbaru yang ada di `docs/reviews/` saat indeks ini dibuat; probe bypass-nya dilakukan sebelum merge `fix/em-evidence-trigger-hardening` (`879a8d8`) dan `fix/r11-replay-single-use-r3` (`b98ec06`), sehingga closure status untuk clone replay/trigger-forgery menunggu verifikasi round 14.

# Adversarial Review Round 13 — Verifikasi Penutup Exact-Money Endgame

**Tanggal:** 2026-12-14 UTC  
**Base:** `origin/main` = `0102aad` (`merge: proof/positive-chain-e2e`)  
**Lane:** `audit/adversarial-round13`  
**Batasan:** read-only terhadap kode. Semua probe/serangan berada di luar repo pada `%TEMP%\kasir-r13-*`; satu-satunya artifact repo adalah dokumen ini.

## Verdict akhir: **NO-GO untuk production migration window saat ini**

Ini bukan NO-GO karena positive chain gagal. Positive chain **benar PASS end-to-end** pada reproduksi independen saya. NO-GO ini karena dua hal yang tetap hidup setelah verifikasi aktual:

1. **Gate operasional 0 runbook gagal pada HEAD final.** Runbook masih menargetkan implementasi `96a9c52659ac601c7cf00072afbd746a2b49b2c5`, sedangkan pada `0102aad` implementation surface `src/`, `scripts/`, `package.json`, `package-lock.json` berbeda pada **22 file**. Menurut runbook sendiri, bila diff tidak kosong dokumen kedaluwarsa untuk checkout itu dan operator harus STOP. Karena itu tidak ada runbook sah untuk menjalankan window pada `0102aad` sekarang.
2. **Bypass desain round-12 masih tereproduksi, bukan artefak harness.** Clone replay dan trigger-drop consistent forgery sama-sama masih `exit 0` pada probe baru saya. Runbook memang mendokumentasikan keduanya sebagai boundary/accepted-risk model, tetapi itu berarti evidence lane ini hanya tamper-evident di dalam one-host trust domain, bukan tamper-proof adversarial control. Tanpa keputusan owner yang eksplisit untuk window ini plus custody/compensating controls yang dibuktikan, saya tidak dapat memberi GO adversarial.

Koreksi penting terhadap framing round 12: yang terkonfirmasi artefak probe harness adalah **kegagalan orchestrator positive-chain round 12**. Temuan desain `clone-a`, `clone-b`, dan `trigger-drop-consistent-forgery` **bukan** artefak harness; dokumen positive-chain sendiri menyatakan ketiganya masih `exit 0`.

---

## 1. Verifikasi independen positive chain — **PASS**

Saya menjalankan ulang packaged proof script dari repo terhadap root kosong baru:

```sh
node scripts/prove-exact-money-positive-chain.ts --root C:\Users\patri\AppData\Local\Temp\kasir-r13-positive-eeQjq5
```

Catatan metodologi: invokasi pertama saya gagal sebelum chain karena saya menaruh log harness di dalam proof root, sehingga guard `proof root must be empty` benar menolak. Itu kesalahan harness saya, bukan defect produk. Saya ulangi dengan log di luar root; hasil di bawah berasal dari run yang bersih.

Hasil runner:

- status `pass`;
- 12/12 langkah pass: evidence/migration EM-6, EM-7, EM-8, `em9-control-ddl`, evidence/activation EM-9, `em10-control-ddl`, evidence/retirement EM-10;
- final schema `905`;
- retirement report hash CLI `5d84396fed3307fa5684be0fae42fd942cbfbe4ba452bedb989270d30a5dea6f`;
- durasi run sekitar 11 menit (`02:07:03Z` sampai `02:18:37Z`).

Saya tidak berhenti pada output script. Saya membuka database hasilnya secara independen dan memverifikasi ulang state aktual:

| Check database aktual | Hasil independen |
|---|---|
| `PRAGMA user_version` | `905` |
| `PRAGMA integrity_check` | `ok` |
| `PRAGMA foreign_key_check` | `0` violation |
| migration reports | `em6 23→901`, `em7 901→902`, `em8 902→903`, `em10 905→905`; semua `rejected_row_count=0`, hash 64 hex |
| activation reports | tepat 1 |
| retirement reports | tepat 1 |
| retirement state | `retired`, hash cocok dengan immutable retirement report |
| audit anchor | tepat 1 per slice `em6`/`em7`/`em8`/`em9`/`em10` |
| artifact hash vs anchor | semua file `.json` pada setiap artifact root cocok persis dengan manifest audit anchor |
| immutable triggers | audit + migration evidence trigger yang dicek ada |
| exact-only shape | `items.price` legacy sudah tidak ada; `items.price_minor` ada |
| drill bundle | ada untuk EM-9 dan EM-10 |

Artifact hash bukti:

- positive-chain `summary.json` sha256 `34cc316e9da8257c3fabb6771a2b3850ceee14b01566bf1ea39b8786ce266127`
- independent database verification JSON sha256 `4142bc3dac55f5009961ad836deb8e13cb3d5dad17078b53c7bd8d790071c114`

## 2. Final bypass attempts — hasil aktual

Saya membuat evidence EM-6 genuine baru memakai unmodified production evidence CLI, lalu meng-copy database/artifact root per serangan dan menjalankan unmodified production migration CLI. Positive control membuktikan harness valid: copy yang tidak dimutasi `exit 0` dan schema menjadi `901`.

| Area | Mutasi/serangan | Hasil aktual | Penilaian |
|---|---|---|---|
| positive control | copy valid, tanpa mutasi | `exit 0`, schema `901` | harness valid |
| canonical artifact validation | `owner_downtime_acceptance.body.ownerAccepted=false` | `exit 1`, schema tetap `23`, `artifact root bytes do not match the database-durable trusted manifest` | **fail-closed** |
| owner-window binding | owner diubah menjadi `suspended` | `exit 1`, `migration actor is not an active owner` | **fail-closed** |
| owner-window binding | seluruh session owner direvoke | `exit 1`, `does not have an active unexpired session on an active device` | **fail-closed** |
| write-exclusion | durable production process lock dipegang proses lain | `exit 1`, `database_process_locked` | **fail-closed** |
| write-exclusion | raw SQLite writer memegang `BEGIN IMMEDIATE` | `exit 1`, `durable sqlite pragmas could not be applied: database is locked` | **fail-closed** |
| continuity gates | `reverseSqlRollback=true`, `restoreOnlyRollback=false` | `exit 1`, manifest anchor byte mismatch | **fail-closed** |
| durable posture | ordinary `UPDATE audit_events` | ditolak trigger: `audit immutable: append correction events instead` | **fail-closed untuk DML biasa** |
| replay clone | byte-identical DB+artifact di-copy ke `clone-a` dan `clone-b` | **keduanya `exit 0`, schema `901`** | **bypass/accepted-risk masih hidup** |
| durable/anchor forgery | drop+recreate audit triggers, forge window/artifact hashes konsisten di artifact dan audit row, recompute `payload_hash` | **`exit 0`, schema `901`** | **bypass/accepted-risk masih hidup** |

Artifact hash `attack-results.json`: `52479c06ac795b98aef24ae5ce71193ef714e408933710cb239ffc570db627ab`.

### Interpretasi adversarial yang jujur

- Untuk operator error, accidental edit, artifact-only tamper, replay di live DB yang sama, cross-owner/session invalid, dan writer concurrency yang menggunakan lane produksi, kontrol sekarang kuat dan fail-closed.
- Untuk attacker yang dapat menulis artifact directory **dan** database file di host yang sama, root of trust masih circular. Audit trigger menolak UPDATE biasa, tetapi trigger dapat di-drop lalu dibuat ulang; migration tidak memverifikasi schema/trigger/payload-hash anchor sebagai gate. Ini sudah diakui runbook sebagai outside same-host trust boundary, tetapi pada deployment SQLite one-host capability “menulis artifact” dan “menulis database” praktis berada dalam custody domain yang sama.
- Clone replay juga masih nyata. Runbook menyatakan clone byte-identical harus diperlakukan sebagai restore/rollback custody sah atau incident. Itu bisa diterima sebagai keputusan risiko, tetapi bukan bukti anti-replay. Saya tidak melihat evidence di lane ini bahwa owner sudah secara eksplisit menerima residual risk tersebut untuk window produksi `0102aad`.

## 3. Regression-of-fix wave 6–12

1. **Tidak ada regression baru pada core migration enforcement sejak anchor fix.** Tidak ada perubahan pada `src/db/exact-money-*` setelah `96a9c52` dalam diff implementation surface. Fix owner/window/anchor masih berperilaku seperti klaim pada probe negative baseline.
2. **Perubahan pasca-`96a9c52` tidak kosong.** Ada 22 file berbeda, termasuk drill adapter, positive-chain proof script, ops owner automation, exact-value conversion call sites, fraud policy, refund routes, dan static baseline. `npm run verify` serta static guard hijau, tetapi perubahan ini cukup untuk membuat Gate 0 runbook gagal.
3. **Runbook/docs drift adalah regression operasional nyata.** Runbook diperbaiki setelah round 11 tetapi tidak diregenerasi setelah merge wave terakhir. Karena runbook sendiri mensyaratkan diff implementation surface kosong, dokumen itu tidak sah untuk `0102aad`.
4. Tidak saya temukan bypass baru pada validator continuity drill. Validator EM-9/EM-10 memeriksa journal hash chain, head hash, semantic equality, double-count prevention, owner release, protected backup authenticity/decryption, dan final integrity. Namun seluruh drill tetap evidence di dalam same-host trust domain: bukti operasional, bukan cryptographic anti-forgery proof.

## 4. Repository verification

Setelah `npm ci` (worktree ini awalnya belum punya `node_modules`, sehingga `tsc` memang tidak tersedia pada percobaan pertama):

```sh
npm run verify
```

Hasil:

- exit `0`
- typecheck pass
- exact-money static guard pass (`230 files scanned`, 35 baselined legacy debt entries)
- tests: **1612 pass / 0 fail / 0 skipped**
- duration `144174.2759 ms`
- log sha256 `8198824f193714c42d635c3ba210fac3b1a15f7241628a3816657b23572d561b`

## 5. Minimum yang harus terjadi sebelum verdict dapat berubah

Saya tidak memberi “GO bersyarat” sekarang karena syaratnya belum terpenuhi. Agar lane berikut dapat mempertimbangkan GO:

1. **Regenerate/verifikasi ulang runbook untuk `0102aad` atau target final baru.** Gate 0 harus pass pada implementation surface yang benar-benar akan dipakai; jangan menambal hash lama.
2. **Owner harus membuat keputusan eksplisit tertulis tentang residual same-host trust boundary dan clone replay.** Bila diterima, runbook harus menyebutnya sebagai accepted risk dengan compensating controls: custody artifact+DB sebagai satu trust domain, clone diperlakukan incident kecuali restore/rollback sah, dan backup/custody eksternal immutable.
3. **Bila owner tidak menerima residual itu, kontrol harus diperkuat**, misalnya verification gate untuk audit trigger/schema/payload hash, artifact consumption/nonce binding yang tidak ikut clone, atau anchor/custody eksternal di luar write domain yang sama. Di SQLite single-host, sebagian risiko offline binary editing tidak dapat dihilangkan murni-software; itu harus jujur diakui.
4. **Positive chain final harus diulang pada target runbook yang diregenerasi bila implementation surface berubah lagi.** Pada `0102aad` positive chain sudah terbukti; jangan menggunakannya sebagai alasan melewati Gate 0.
5. Evidence hardware/power fisik dan continuity incident owner release tetap harus dibuktikan pada window aktual; probe software ini tidak menilai custody fisik.

## Penutup

Secara executability, endgame exact-money sekarang nyata: chain produksi menyelesaikan EM-6 sampai EM-10, final database bersih, anchor/artifact cocok, dan negative baseline fail-closed. Itu kemajuan besar dibanding round 10–12.

Tetapi adversarial sign-off bukan hanya “apakah happy path bisa selesai”. Pada HEAD final, runbook yang menjadi satu-satunya prosedur operator justru melarang window karena implementation surface berubah, dan dua bypass desain round 12 masih dapat saya ulangi. Karena itu verdict final round 13 adalah **NO-GO untuk production migration window saat ini**.

## Bukti eksekusi luar repo

- `C:\Users\patri\AppData\Local\Temp\kasir-r13-positive-eeQjq5\summary.json`
- `C:\Users\patri\AppData\Local\Temp\kasir-r13-positive-eeQjq5\independent-verification.json`
- `C:\Users\patri\AppData\Local\Temp\kasir-r13-probes-M4ur1J\attack-results.json`
- `C:\Users\patri\AppData\Local\Temp\kasir-r13-npm-verify.log`
- probe scripts: `setup-and-evidence.mjs`, `attack-probes.mjs`, `kasir-r13-independent-verify.mjs` di bawah `%TEMP%`
