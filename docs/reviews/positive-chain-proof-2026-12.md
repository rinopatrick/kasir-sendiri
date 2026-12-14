# Positive Chain Proof — Exact-Money EM-6..EM-10 (2026-12)

**Tanggal:** 2026-12-13  
**Lane/branch:** `proof/positive-chain-e2e`  
**Base assignment:** `cbe3d65` (`merge: adversarial review round 12`)  
**Proof commit:** `d8d32646cfa712875961592e5fd609a9e0466dde`  
**Verdict:** **PASS — positive chain produksi terbukti end-to-end sampai EM-10 `retired` tanpa melemahkan enforcement.**

## 1. Kesimpulan

- Semua 12 langkah dieksekusi dengan dua CLI produksi: `src/db/exact-money-operator-entrypoint.ts` untuk evidence dan `src/db/exact-money-production-migration.ts` untuk migration/control-DDL/activation/retirement.
- Tidak ada test helper yang menjalankan transisi chain. Helper fixture hanya membuat database input schema-23; helper itu berisi rows legacy bermakna (fractional stock, repeating discount, null cost, reversal, credit/approval/policy evidence).
- Final state: `PRAGMA user_version=905`, retirement state `retired`, satu activation report, satu retirement report, migration reports EM-6/7/8/10 lengkap, `integrity_check=ok`, `foreign_key_check=0`, trigger immutable audit/report ada, tepat satu audit anchor per evidence slice, dan artifact hash exact-match dengan anchor.
- Root cause round-12 adalah **artefak probe harness/runtime**, bukan defect produk yang terbukti.
- Negative mutation probes round-11/12 tetap fail-closed untuk semua mutation tampering yang diuji. Known design findings round-12 (clone replay dan same-host trigger-drop forgery) tidak berubah dan tetap di luar scope lane ini.

## 2. Root cause kegagalan round-12

Reproduksi lane ini pada root baru `%TEMP%\kasir-r12-repro-timeout-BT98ce` gagal di `evidence-em9` dengan `Cannot find module ...\exact-money-drill-adapter.mjs` karena `run-e2e-probe.mjs` menunjuk adapter tetapi tidak pernah membuat/copy file itu. Hash summary reproduksi: `d78003968ca837c337a92914787703d96d629a400f76e40c13bffc32675cab90`. Ini membuktikan harness lama tidak self-contained.

Forensic run round-12 asli:

| Bukti | Nilai |
|---|---|
| `em10-control-ddl` selesai | 2026-12-13T04:59:20.251Z, exit 0, schema 905 |
| lock EM-10 dibuat | 2026-12-13T04:59:20.865Z (`serial-integration-R12-MW-20261213045045.lock`) |
| artifact EM-10 ditulis | `serial_integration_lock.json` 05:01:25Z; `strict_static_guard_evidence.json` 05:01:27Z |
| `exact_money_drill_evidence_bundle.json` | tidak ada |
| lock transient `.lock` | masih ada |
| `summary.json` | hanya 10 step; tidak ada `status`, `error`, atau `finishedAt` |
| `console.exit` | `4`, ditulis 05:01:32Z |

Orchestrator lama menulis stdout/stderr dan row summary hanya setelah `spawnSync` kembali. Karena lock EM-10 dibuat segera setelah step 10 dan artifact EM-10 lanjut ditulis selama ±2 menit, `evidence-em10` **memang diluncurkan**; proses kemudian berhenti eksternal sebelum drill bundle/cleanup selesai. Empat evidence sebelumnya saja memakan ±512 detik karena observasi idle-writer 120 detik per slice, sehingga timeout luar ±10 menit tidak cukup untuk lima evidence slice plus migration/drill.

Hash forensic round-12 asli: `run-e2e-probe.mjs` `c9ba896ad6a5aa7a438e8b7cc10965bceb37dd3c0feefbd24f4f27be855cc746`; adapter lama `211859c2244efb1a994de8363213aa094ba0a829d3965ebe23e13cfa775cddda`; `summary.json` `97a89441ef4d6be418ab154444b265c16289e2665aa88abc372d209c4c74e52a`.

## 3. Probe yang dikoreksi

- `scripts/prove-exact-money-positive-chain.ts` — merencanakan/mengeksekusi 12 langkah runbook, menolak proof root di dalam repo atau root tidak kosong, menulis `summary.json` sebelum setiap child diluncurkan, menyimpan stdout/stderr + hash, memvalidasi artifact root terhadap output evidence, dan memvalidasi final database/audit anchor.
- `scripts/exact-money-drill-command-adapter.mjs` — adapter drill repo-local yang meneruskan argumen evidence CLI ke runner drill dengan binding installation/schema/window/backup yang benar.
- `tests/exact-money-positive-chain-probe.test.ts` — dry-run urutan 12 langkah, penolakan root dalam repo, dan kontrak `em9-activate reportStatus=active`.

Selama lane ini probe sendiri sempat false-fail di `em9-activate` karena validator mengharapkan `reportStatus=pass`; CLI produksi yang benar mengembalikan `active` dengan exit 0. Itu diperbaiki sebagai bug probe melalui red-green test di commit `d8d3264`; production enforcement tidak disentuh. Final proof di bawah adalah rerun penuh dari root baru setelah commit itu.

Perintah reproduksi final dari repo root:

```sh
npm ci
ROOT=$(mktemp -d /c/Users/patri/AppData/Local/Temp/kasir-positive-chain-proof-XXXXXX)
node scripts/prove-exact-money-positive-chain.ts --root "$ROOT"
```

Jangan memberi timeout global di bawah ±15 menit; lima evidence slice masing-masing memiliki observasi idle-writer minimum 120 detik plus backup/restore drill.

## 4. Identitas run final

| Field | Nilai |
|---|---|
| proof root | C:\Users\patri\AppData\Local\Temp\kasir-positive-chain-proof-IujsHB |
| database | C:\Users\patri\AppData\Local\Temp\kasir-positive-chain-proof-IujsHB\production.sqlite |
| installation id | positive-chain-proof-installation |
| owner actor | em0-owner |
| window id | PCP-20261213140108-030aabdd |
| window start/end | 2026-12-13T13:56:08.668Z / 2026-12-13T20:01:08.668Z |
| node | v26.12.1 |
| initial schema | 23 |
| started/finished | 2026-12-13T14:01:08.873Z / 2026-12-13T14:12:16.630Z |
| summary sha256 | f1c41c318ce87630a339250e0827ecd5abe6085d40e84406c3540f7e3f38fc70 |
| final database sha256 | 39483c68eaf66504af501e9943623ccae0c5a24cf2e7c26f9c1bff85782f71a3 |
| summary path | C:\Users\patri\AppData\Local\Temp\kasir-positive-chain-proof-IujsHB\summary.json |

### Hash input operator

| Input | SHA-256 | Bytes |
|---|---|---|
| em8-policy-mappings.json | b77cb568e76d68de4612e1ac4a345792e907f807a7cb009bf7de6387891b31f8 | 673 |
| em8-approval-transitions.json | 2dba1210b62f953ea80b98d222a4a122ee576be2212cf280561f22e9963a3b6c | 175 |
| exact-money-drill-adapter.mjs | caa17e5895eae0edf8f99470642c407ce162ea57f51d896962e4270778c0f2c9 | 2206 |

## 5. Verdict per langkah

| Step | Kind | Schema | Exit | Verdict | Duration | Report/activation hash | stdout sha256 | stderr sha256 |
|---|---|---|---|---|---|---|---|---|
| evidence-em6 | evidence | 23→23 | 0 | pass | 124.842s | — | 75ed5fe3b7c3cdc28d794243241b029baadc335ce80fed37abca3eddfb46f147 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em6-migrate | migration | 23→901 | 0 | pass | 1.073s | b6bcd943b541086549c8096afb274582c98ad236fb45a0614d3d9d6acb5784b3 | aa11f3e50952b42456378cce01cccab16800549f995ca85a4404edbb326de279 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| evidence-em7 | evidence | 901→901 | 0 | pass | 125.014s | — | 7657802e656052bfd7cd7e804679ca58cfdacc97e09c9f82bfad34b707dae20e | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em7-migrate | migration | 901→902 | 0 | pass | 1.194s | 259a7682eefb3e1548a8cee600a3471b6df01fda87604f0bb2b1454df3f03f96 | 0695051052c6c79a04447bda240564721b90d86cfffec3a13f87564a46e4ddac | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| evidence-em8 | evidence | 902→902 | 0 | pass | 124.897s | — | 0c571aaafa4abcf6d546d4d81aa5fe8f5a6f310589054deaa92b88bdf8510a55 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em8-migrate | migration | 902→903 | 0 | pass | 0.437s | 8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07 | 2e17cb7f91d702054855a3652eaa7f57edab43795911241c480b97ca1e659988 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em9-control-ddl | migration | 903→904 | 0 | pass | 0.344s | — | 6ef933567ef04c7c948a4020ec9657e2473bf4dc3f066c83c29874cf008d8c9c | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| evidence-em9 | evidence | 904→904 | 0 | pass | 143.393s | — | 0c16631680c8788581f8db1f00d381e105fea50a55e82c5b28282ceb53c65aee | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em9-activate | migration | 904→904 | 0 | pass | 0.542s | 72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0 | b682f8b2f0ad3d726f79d1b372ef22dab755a802e609012c075b9db152440ce4 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em10-control-ddl | migration | 904→905 | 0 | pass | 0.501s | — | c71e232a38fe96096c0654cedb21d937ef036d5f4643b51d45ac435b3c68cc43 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| evidence-em10 | evidence | 905→905 | 0 | pass | 144.244s | — | b88bf1f000d2aee4cb07e895d820331c61a5d269b405643aed6fd58b631342c7 | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| em10-retire | migration | 905→905 | 0 | pass | 0.731s | 4f19af7002c38cded616e84ac7423dd890be1cbe5525cba84f496c7c25c09867 | 0d04ae21b8cba303a2bf1b0b27e9e92349b2260ef248023e5a23009b423dc69e | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |

## 6. Exact commands

Setiap command di bawah adalah argv aktual yang dicatat probe; working directory child adalah repo root.

<details><summary>Exact command map untuk 12 langkah</summary>

```json
{
  "evidence-em6": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --slice em6 --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6 --backup-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup --scratch-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch --actor-user-id em0-owner --approved-by em0-owner --owner-decision-ref owner-positive-chain-em6 --window-id PCP-20261213140108-030aabdd --window-started-at 2026-12-13T13:56:08.668Z --window-ends-at 2026-12-13T20:01:08.668Z",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--slice",
      "em6",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6",
      "--backup-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup",
      "--scratch-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch",
      "--actor-user-id",
      "em0-owner",
      "--approved-by",
      "em0-owner",
      "--owner-decision-ref",
      "owner-positive-chain-em6",
      "--window-id",
      "PCP-20261213140108-030aabdd",
      "--window-started-at",
      "2026-12-13T13:56:08.668Z",
      "--window-ends-at",
      "2026-12-13T20:01:08.668Z"
    ]
  },
  "em6-migrate": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em6-migrate --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em6-migrate",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6"
    ]
  },
  "evidence-em7": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --slice em7 --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7 --backup-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup --scratch-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch --actor-user-id em0-owner --approved-by em0-owner --owner-decision-ref owner-positive-chain-em7 --window-id PCP-20261213140108-030aabdd --window-started-at 2026-12-13T13:56:08.668Z --window-ends-at 2026-12-13T20:01:08.668Z",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--slice",
      "em7",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7",
      "--backup-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup",
      "--scratch-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch",
      "--actor-user-id",
      "em0-owner",
      "--approved-by",
      "em0-owner",
      "--owner-decision-ref",
      "owner-positive-chain-em7",
      "--window-id",
      "PCP-20261213140108-030aabdd",
      "--window-started-at",
      "2026-12-13T13:56:08.668Z",
      "--window-ends-at",
      "2026-12-13T20:01:08.668Z"
    ]
  },
  "em7-migrate": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em7-migrate --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7 --predecessor-hash b6bcd943b541086549c8096afb274582c98ad236fb45a0614d3d9d6acb5784b3",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em7-migrate",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7",
      "--predecessor-hash",
      "b6bcd943b541086549c8096afb274582c98ad236fb45a0614d3d9d6acb5784b3"
    ]
  },
  "evidence-em8": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --slice em8 --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8 --backup-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup --scratch-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch --actor-user-id em0-owner --approved-by em0-owner --owner-decision-ref owner-positive-chain-em8 --window-id PCP-20261213140108-030aabdd --window-started-at 2026-12-13T13:56:08.668Z --window-ends-at 2026-12-13T20:01:08.668Z",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--slice",
      "em8",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8",
      "--backup-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup",
      "--scratch-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch",
      "--actor-user-id",
      "em0-owner",
      "--approved-by",
      "em0-owner",
      "--owner-decision-ref",
      "owner-positive-chain-em8",
      "--window-id",
      "PCP-20261213140108-030aabdd",
      "--window-started-at",
      "2026-12-13T13:56:08.668Z",
      "--window-ends-at",
      "2026-12-13T20:01:08.668Z"
    ]
  },
  "em8-migrate": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em8-migrate --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8 --predecessor-hash 259a7682eefb3e1548a8cee600a3471b6df01fda87604f0bb2b1454df3f03f96 --mapping-file C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\em8-policy-mappings.json --transition-file C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\em8-approval-transitions.json",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em8-migrate",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8",
      "--predecessor-hash",
      "259a7682eefb3e1548a8cee600a3471b6df01fda87604f0bb2b1454df3f03f96",
      "--mapping-file",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\em8-policy-mappings.json",
      "--transition-file",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\em8-approval-transitions.json"
    ]
  },
  "em9-control-ddl": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em9-control-ddl --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8 --predecessor-hash 8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07 --actor-user-id em0-owner",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em9-control-ddl",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8",
      "--predecessor-hash",
      "8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07",
      "--actor-user-id",
      "em0-owner"
    ]
  },
  "evidence-em9": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --slice em9 --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9 --backup-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup --scratch-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch --actor-user-id em0-owner --approved-by em0-owner --owner-decision-ref owner-positive-chain-em9 --window-id PCP-20261213140108-030aabdd --window-started-at 2026-12-13T13:56:08.668Z --window-ends-at 2026-12-13T20:01:08.668Z --drill-command C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\exact-money-drill-adapter.mjs",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--slice",
      "em9",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9",
      "--backup-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup",
      "--scratch-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch",
      "--actor-user-id",
      "em0-owner",
      "--approved-by",
      "em0-owner",
      "--owner-decision-ref",
      "owner-positive-chain-em9",
      "--window-id",
      "PCP-20261213140108-030aabdd",
      "--window-started-at",
      "2026-12-13T13:56:08.668Z",
      "--window-ends-at",
      "2026-12-13T20:01:08.668Z",
      "--drill-command",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\exact-money-drill-adapter.mjs"
    ]
  },
  "em9-activate": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em9-activate --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9 --predecessor-hash 8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em9-activate",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9",
      "--predecessor-hash",
      "8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07"
    ]
  },
  "em10-control-ddl": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em10-control-ddl --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9 --predecessor-hash 72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0 --actor-user-id em0-owner",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em10-control-ddl",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9",
      "--predecessor-hash",
      "72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0",
      "--actor-user-id",
      "em0-owner"
    ]
  },
  "evidence-em10": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --slice em10 --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10 --backup-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup --scratch-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch --actor-user-id em0-owner --approved-by em0-owner --owner-decision-ref owner-positive-chain-em10 --window-id PCP-20261213140108-030aabdd --window-started-at 2026-12-13T13:56:08.668Z --window-ends-at 2026-12-13T20:01:08.668Z --drill-command C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\exact-money-drill-adapter.mjs",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-operator-entrypoint.ts",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--slice",
      "em10",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10",
      "--backup-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\backup",
      "--scratch-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\scratch",
      "--actor-user-id",
      "em0-owner",
      "--approved-by",
      "em0-owner",
      "--owner-decision-ref",
      "owner-positive-chain-em10",
      "--window-id",
      "PCP-20261213140108-030aabdd",
      "--window-started-at",
      "2026-12-13T13:56:08.668Z",
      "--window-ends-at",
      "2026-12-13T20:01:08.668Z",
      "--drill-command",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\exact-money-drill-adapter.mjs"
    ]
  },
  "em10-retire": {
    "commandText": "\"C:\\\\Program Files\\\\nodejs\\\\node.exe\" C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts --step em10-retire --db C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite --artifact-root C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10 --predecessor-hash 72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0",
    "argv": [
      "C:\\Program Files\\nodejs\\node.exe",
      "C:\\Users\\patri\\.t3\\worktrees\\kasir-sendiri\\proof-positive-chain-e2-dccae64b9cd879ef\\src\\db\\exact-money-production-migration.ts",
      "--step",
      "em10-retire",
      "--db",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\production.sqlite",
      "--artifact-root",
      "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10",
      "--predecessor-hash",
      "72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0"
    ]
  }
}
```

</details>

## 7. Artifact hash per evidence slice

<details><summary>Artifact hash manifest exact-match audit anchor</summary>

```json
{
  "em6": {
    "continuity_procedure.json": {
      "sha256": "5b76847a9175b2521f12c6aab50873978a39ecf3f609be205717c3d75c45b6c7",
      "bytes": 2330,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\continuity_procedure.json"
    },
    "maintenance_window_attestation.json": {
      "sha256": "ba28c044101017e8515b4b6a6ff075acacc43e4f70b212057b9ba65669ca01f4",
      "bytes": 2416,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\maintenance_window_attestation.json"
    },
    "owner_downtime_acceptance.json": {
      "sha256": "05c97ff6469f75e2d974fffef5c4d1e5d1445025cdf8352a0fcebdee729fff2b",
      "bytes": 2386,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\owner_downtime_acceptance.json"
    },
    "semantic_snapshot.json": {
      "sha256": "eda3b7412804eea69cb154e09cec5dee4c35ece60149e4a1174a05fb5e5afcb1",
      "bytes": 5038,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\semantic_snapshot.json"
    },
    "serial_integration_lock.json": {
      "sha256": "35a26d4a5074787ae1022b719af4346a652dfb9b94c4f1e1f30a9bb63b96cc25",
      "bytes": 2442,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\serial_integration_lock.json"
    },
    "stopped_process_list.json": {
      "sha256": "239ce278768a4abf26568935fc9757391cf46dfe98d2a8a154c1499848ea050e",
      "bytes": 2590,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\stopped_process_list.json"
    },
    "two_process_writer_rehearsal.json": {
      "sha256": "070e4df920cb0e65a82c2274710e2cd9bda43d3a648c38723c4d745a25779f67",
      "bytes": 2283,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em6\\two_process_writer_rehearsal.json"
    }
  },
  "em7": {
    "continuity_procedure.json": {
      "sha256": "cfeaa5d9271f564e959088e5e24389aac72ef26c0e96a4c427b6e88258359cf1",
      "bytes": 2331,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\continuity_procedure.json"
    },
    "maintenance_window_attestation.json": {
      "sha256": "61e42d0094d810cf0545ebcf98a6933afc22620cef228cf1c4091e0bbf20813e",
      "bytes": 2417,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\maintenance_window_attestation.json"
    },
    "owner_downtime_acceptance.json": {
      "sha256": "1c530a54ccbb87d33a8bbe42ff5d52762fa5138c2766a62472cc837edc3f0cb0",
      "bytes": 2387,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\owner_downtime_acceptance.json"
    },
    "semantic_snapshot.json": {
      "sha256": "6775e6f9bf11858df15aaf1311a935555ed485e9d4a6ff6960c761d0543db938",
      "bytes": 5040,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\semantic_snapshot.json"
    },
    "serial_integration_lock.json": {
      "sha256": "338ef79fcc29757aec9dc0680ef238056f04e088db91fa6378f3eb8f53d8ab53",
      "bytes": 2443,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\serial_integration_lock.json"
    },
    "stopped_process_list.json": {
      "sha256": "daadafbe480e9cbffd071233ef6e75c40d8c4e00b7155bcd4c464344dc04d2b8",
      "bytes": 2588,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\stopped_process_list.json"
    },
    "two_process_writer_rehearsal.json": {
      "sha256": "bd4ebd27435cb7654d65b4cf6492ad4fa1303035a8d608b7a6df82db2edeb8e8",
      "bytes": 2284,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em7\\two_process_writer_rehearsal.json"
    }
  },
  "em8": {
    "active_policy_rules_export.json": {
      "sha256": "faef2056c08c8013881d23e303f6082a0cf85d716e1c210bffdb76afeb7cfacb",
      "bytes": 3225,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\active_policy_rules_export.json"
    },
    "continuity_procedure.json": {
      "sha256": "9557b5f9aae97fb40c2931eb09228244aca4f0a2049cc949987684ab97e7bdee",
      "bytes": 2331,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\continuity_procedure.json"
    },
    "customer_credit_digit_preservation_certification.json": {
      "sha256": "4aba9765a9a47861bb4e7f4a8ee2fbe082f0809a0b9e1226ea62fac0b719a549",
      "bytes": 2197,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\customer_credit_digit_preservation_certification.json"
    },
    "customer_credit_export_review.json": {
      "sha256": "c6afc2712efd352c9037797ba6a22bc1a8e8d4a63c1f8a3f38ed9729228fb5de",
      "bytes": 3196,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\customer_credit_export_review.json"
    },
    "maintenance_window_attestation.json": {
      "sha256": "3bb45e6af46596470116c29401c4e03865bb002608035e08592b2a0b5fab2d90",
      "bytes": 2417,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\maintenance_window_attestation.json"
    },
    "owner_downtime_acceptance.json": {
      "sha256": "2303ea6fbd4420fbc8b2f3bb411338d725b0c48284b5971ad84a883f33a2f3f9",
      "bytes": 2387,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\owner_downtime_acceptance.json"
    },
    "pending_approvals_export.json": {
      "sha256": "e57c15303367156ea323843498ac92eef4efcae52eb9733659a50326e285ffaf",
      "bytes": 3375,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\pending_approvals_export.json"
    },
    "semantic_snapshot.json": {
      "sha256": "3fa370584adcf07703a4c6023a8b9a384cbcdc7e1676176287ea0ae268391a9e",
      "bytes": 5040,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\semantic_snapshot.json"
    },
    "serial_integration_lock.json": {
      "sha256": "23f80dcbd55ac91206bd9305fba0c75b3b8dd4dfad4b6d9931e34b7c07cd324d",
      "bytes": 2443,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\serial_integration_lock.json"
    },
    "stopped_process_list.json": {
      "sha256": "456e62beb2ba680b46454e703ce6a112591e40ca7bdbabdb3d3384007316c811",
      "bytes": 2588,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\stopped_process_list.json"
    },
    "two_process_writer_rehearsal.json": {
      "sha256": "e6cc24966dca5945fc12a7439f7a04e7c02802515324fabe06c737e8259406e9",
      "bytes": 2284,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em8\\two_process_writer_rehearsal.json"
    }
  },
  "em9": {
    "continuity_procedure.json": {
      "sha256": "daf65b07427756be417e5fe74d4766ceda8bb82a942774e313d3adeca1bc1b1c",
      "bytes": 2331,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\continuity_procedure.json"
    },
    "exact_money_drill_evidence_bundle.json": {
      "sha256": "73028faa7f8882ccf32686ccdeabe43964fe628ba0189747332607e4dcbcbffb",
      "bytes": 3200,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\exact_money_drill_evidence_bundle.json"
    },
    "maintenance_window_attestation.json": {
      "sha256": "0bee55537a47df52418be718a15ecbe2c9026a509ba18c8159c10b8225f9cf4b",
      "bytes": 2417,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\maintenance_window_attestation.json"
    },
    "owner_downtime_acceptance.json": {
      "sha256": "71808e7d7cdbdbb6ee01121fa23f46fed6d50eb64da787df0cbf6616a3573742",
      "bytes": 2387,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\owner_downtime_acceptance.json"
    },
    "semantic_snapshot.json": {
      "sha256": "bca1ad06e16832fe63adef73ce7bb5da39428f8862a263dcf8a7c05fb5bbbbe3",
      "bytes": 5040,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\semantic_snapshot.json"
    },
    "serial_integration_lock.json": {
      "sha256": "717f4b4712d7a5490758247601d31676b260998f858fbc6446278cf568c7e84f",
      "bytes": 2443,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\serial_integration_lock.json"
    },
    "stopped_process_list.json": {
      "sha256": "abf4112b90f9a9f01eef6406507b5eee5ad05b426d334e74d90fbf1c2d18e4ad",
      "bytes": 2588,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\stopped_process_list.json"
    },
    "two_process_writer_rehearsal.json": {
      "sha256": "6a4f03118c8edceb4971dd4dcf665fece1d5eb544a81cbba04a3cbe4dd0c5199",
      "bytes": 2284,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em9\\two_process_writer_rehearsal.json"
    }
  },
  "em10": {
    "audit_export_archive.json": {
      "sha256": "fdcbbc6f5312fdf9b97ac1ec8dd0cb749be85039e257eb14ac32ccf049f6666f",
      "bytes": 2162,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\audit_export_archive.json"
    },
    "continuity_procedure.json": {
      "sha256": "a82f285fcf3fa18b6bfbd869d2303cd6d52885c7b7b7f36d1fb2247edce439f8",
      "bytes": 2331,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\continuity_procedure.json"
    },
    "exact_money_drill_evidence_bundle.json": {
      "sha256": "a968ae1cae7f3c9f7283310fa583b0e5f4b2579872093f703dd76e83b60c8b0e",
      "bytes": 3200,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\exact_money_drill_evidence_bundle.json"
    },
    "maintenance_window_attestation.json": {
      "sha256": "a63443a65a6b39a1905bb6d5537ea56c5fc57b50deda799a0e2a30b4a906ebd3",
      "bytes": 2418,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\maintenance_window_attestation.json"
    },
    "migration_report_archive.json": {
      "sha256": "391403be453ac74ab16b3ed116fa00f430b6862b8026d6055bb94c4edd393fb9",
      "bytes": 2166,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\migration_report_archive.json"
    },
    "no_supported_consumer_evidence.json": {
      "sha256": "469156ca31a98a72c5d9904c1be77539762325453edec390de1089434c2b1ce6",
      "bytes": 2415,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\no_supported_consumer_evidence.json"
    },
    "owner_downtime_acceptance.json": {
      "sha256": "c1140e79f325e6d43934f03df0b84f37014b14b3ece1a6dad0ca74b80f0409ec",
      "bytes": 2388,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\owner_downtime_acceptance.json"
    },
    "owner_read_retirement_approval.json": {
      "sha256": "023e7faf8722984747689c2361213ceeb109bc2048b36b3dda56be4639952539",
      "bytes": 2166,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\owner_read_retirement_approval.json"
    },
    "semantic_snapshot.json": {
      "sha256": "d120b9e36a6561e510b9880177834347f399ae7359e6cfc4509673d785e3111a",
      "bytes": 5040,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\semantic_snapshot.json"
    },
    "serial_integration_lock.json": {
      "sha256": "f18b4b094512e40897d0d249cd0fce11913db5b1625d856f58142b9e7e4ad1ce",
      "bytes": 2444,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\serial_integration_lock.json"
    },
    "stopped_process_list.json": {
      "sha256": "975ef25e6ad5c6be77761b835c88f15f83532d5bb00dd5f2e692a8ec86c10223",
      "bytes": 2588,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\stopped_process_list.json"
    },
    "strict_static_guard_evidence.json": {
      "sha256": "6fe74f1bc28510064de465c84f9001177de4aad6cb05046b5f587e9a662cd45d",
      "bytes": 3580,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\strict_static_guard_evidence.json"
    },
    "two_process_writer_rehearsal.json": {
      "sha256": "863878e700d2db2dbcbf168d85d64f6875657822ca7a9f1120b87c311ed27975",
      "bytes": 2284,
      "path": "C:\\Users\\patri\\AppData\\Local\\Temp\\kasir-positive-chain-proof-IujsHB\\ops\\artifacts-em10\\two_process_writer_rehearsal.json"
    }
  }
}
```

</details>

## 8. Migration/activation/retirement report chain

| Slice | Schema before→after | Rows | Rejected | Report hash | Precondition evidence hash |
|---|---|---|---|---|---|
| em6 | 23→901 | 77 | 0 | b6bcd943b541086549c8096afb274582c98ad236fb45a0614d3d9d6acb5784b3 | 6521ac691a8c4402af04448fd06b3f06ed713931091f016adbda906569e2a39d |
| em7 | 901→902 | 21 | 0 | 259a7682eefb3e1548a8cee600a3471b6df01fda87604f0bb2b1454df3f03f96 | 15565db472d293b2924b366a76bfeef2ded4714822cc79e062a8cb602ebf5858 |
| em8 | 902→903 | 4 | 0 | 8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07 | 632dffd0c4b30ac99f95c6b540d143dd4159020dd6e2b20e4cea492deffdcecb |
| em10 | 905→905 | 30 | 0 | 4f19af7002c38cded616e84ac7423dd890be1cbe5525cba84f496c7c25c09867 | 074ffebc1dff366831b5f4c5f5abeb34824c6ab28ebc06bad3b448de7f0d3307 |

| Kind | Report hash | Predecessor report hash | Precondition evidence hash | Extra |
|---|---|---|---|---|
| em9 activation | 72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0 | 8b8c9e9471af6d5e576bbbeba66c2cc22a90e0117301f46d5b7d85f302ce7c07 | 0be7107550310bc1c4365eed55191f6743baba93ce1c1b2ee3facb7acfc76627 | — |
| em10 retirement | 4f19af7002c38cded616e84ac7423dd890be1cbe5525cba84f496c7c25c09867 | 72ecdf558c12b1a676527a6b2327f756dee382300782014bdf2fd9efa0c96dd0 | 074ffebc1dff366831b5f4c5f5abeb34824c6ab28ebc06bad3b448de7f0d3307 | retired object fc3c210bc1dad69837194bfdbcef217bf515e7a449546fa99d165ee22df1f280 |

## 9. Audit anchor dan final database checks

| Evidence slice | Audit event id | Backup id | Artifact manifest exact-match |
|---|---|---|---|
| em6 | 1 | b376ddf7-d9a8-4c4f-bb39-43b2b88e4c86 | True |
| em7 | 2 | 20ca16b3-1d38-4ce8-9edb-6713c9df528e | True |
| em8 | 3 | cb9d2b4e-b114-4f75-84b2-4c537e32e094 | True |
| em9 | 4 | 534c4e2b-a3fc-4c51-b3e5-ea1760dda012 | True |
| em10 | 5 | 4fd5b86a-fa3b-418e-b0d8-ee5a5b59c987 | True |

| Check | Result |
|---|---|
| schemaIs905 | True |
| retirementStatusIsRetired | True |
| retirementReportHashMatchesCli | True |
| migrationReportSlicesCoherent | True |
| migrationRejectedRowsZero | True |
| activationReportCountOne | True |
| retirementReportCountOne | True |
| integrityClean | True |
| foreignKeyClean | True |
| auditImmutableTriggersPresent | True |
| migrationEvidenceTriggersPresent | True |
| exactlyOneAuditAnchorPerEvidenceSlice | True |
| artifactHashesMatchAuditAnchors | True |

Retirement row: status `retired`, retired_at `2026-12-13T14:12:16.538Z`, report hash `4f19af7002c38cded616e84ac7423dd890be1cbe5525cba84f496c7c25c09867`, actor `em0-owner`, process `exact-money-production-migration-cli`.

## 10. Negative mutation revalidation

Command aktual:

```sh
node C:\Users\patri\AppData\Local\Temp\kasir-r12-negative-probe.mjs C:\Users\patri\.t3\worktrees\kasir-sendiri\proof-positive-chain-e2-dccae64b9cd879ef C:\Users\patri\AppData\Local\Temp\kasir-r12-negative-rerun-20261213210424
```

| Check | Result |
|---|---|
| probe exit | 0 |
| rows | 22 |
| results.json sha256 | 78cecc002ca70c1516a589369db72313ba50e30072b573024476888d0823a717 |
| positive controls exit 0 | 2/2 |
| round-11 mutation attacks exit 1 | 10/10 |
| ordinary audit UPDATE blocked | yes (`audit immutable: append correction events instead`) |
| same-live-DB second migration rejected | yes |
| concurrent migration | exactly one success / one schema-902 rejection |

Known round-12 design findings yang **tidak** berubah dan tetap harus diputuskan owner di lane terkait: `clone-a`, `clone-b`, dan `trigger-drop-consistent-forgery` masih exit 0. Ini bukan regresi dari lane proof; tidak ada enforcement yang dikendurkan atau diperkuat di sini.

## 11. Repository verification

| Command | Exit | Output hash | Result |
|---|---|---|---|
| npm run verify | 0 | d890e7ce8d1523b9d5a76bf9f3148bb2142a9142d4ea9462f5300d021b77f3a4 | 1593 tests pass / 0 fail / 0 skipped; duration 77.801s |

`npm run verify` berarti `npm run typecheck && npm run check:exact-money-static && npm test`. Typecheck dan static exact-money guard ikut hijau dalam command yang sama.

## 12. Batasan dan pertanyaan yang disengaja tidak diselesaikan lane ini

- Proof ini berada di branch lane berbasis assignment `cbe3d65` plus dua commit probe (`971d364`, `d8d3264`). Selama lane berjalan, `origin/main` bergerak ke `dea8ba1`; saya tidak rebase karena instruksi lane mengunci base `cbe3d65` dan rebase akan menulis ulang history. Integrator perlu memutuskan apakah proof harus diulang setelah merge/rebase final.
- Fixture input synthetic, tetapi berisi data bermakna dan chain production lengkap. Bukti ini tidak menggantikan rehearsal pada backup produksi nyata bila owner menginginkan data sampel produksi.
- Proof root berada di `%TEMP%` sesuai instruksi dan dapat dibersihkan OS; hash di dokumen ini adalah evidence. Script repo-local membuat run baru yang reproducible.
- Item design round-12 3b/3c, threat model same-host, replay binding, dan sinkronisasi runbook tetap keputusan owner/lane lain. Lane ini hanya membuktikan blocker positive-chain dan memastikan negative mutation baseline tidak regresi.
