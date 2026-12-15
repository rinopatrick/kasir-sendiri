# Fix Canonical Budget EM-8/EM-10 dan Rehearsal Positif r3 — 2026-12-15

Lane: `x/fix-em8-em10-canonical-budget`  
Evidence chain: `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json`  
Keputusan arsitektur: `docs/decisions/0026-exact-money-evidence-export-streaming.md`

## Verdict

**PASS untuk chain rehearsal produksi EM-6..EM-10 pada dataset realistis tanpa pruning credit-policy.** Seluruh 12/12 production CLI steps pass, termasuk `em10-retire`; retirement state akhir adalah `retired` dengan report hash `f37b6fe6b08919c2343f1abe886e0d6d17c5f2e017a87addc57cb636eef90b37`. Tidak ada budget `canonicalJson` approval yang dinaikkan dan tidak ada tamper-evidence yang dikurangi.

## Reproduksi defect sebelum fix

Dengan harness `ops/em10-migration-rehearsal/build-realistic-dataset.ts` dan `customerCreditPolicyKeepCount:null`:

- `customer_credit_policies` berisi **120 rows** dan database realistic sekitar 11,7 MB.
- Serialisasi export lama via approval-payload `canonicalJson` gagal exact: `canonical json object key bytes exceed maximum total`.
- Untuk EM-10, audit event legitimate dengan `after_json` 2.056 karakter gagal exact: `canonical json string exceeds maximum string length`.

Ini cocok dengan rehearsal r2: EM-8 gagal pada key-byte budget mulai sekitar 20 credit-policy rows, dan EM-10 gagal pada audit event chain itu sendiri (`after_json` >2.048 karakter).

## Root cause

ADR 0025 sudah memindahkan **semantic snapshot** EM-6/EM-7 ke streaming row hash-chain. Namun EM-8/EM-10 masih memakai boundary berbeda:

- EM-8 memanggil `canonicalJson` atas array `auth_policy_rules`, `approvals` pending, dan `customer_credit_policies`.
- EM-10 memanggil `canonicalJson` atas seluruh `audit_events` dan `exact_money_migration_reports`.

`canonicalJson` memang benar untuk approval payload hostile-input-bound: breadth 500, string 2.048, serialized 64 KiB, node 10.000, total key bytes 8.192. Database bisnis legitimate bukan approval payload dan dapat melampaui budget itu. Menaikkan budget hanya memindahkan ledakan ke database yang lebih besar, jadi ditolak.

## Perbaikan

1. `checksumExactMoneyRows` dipakai sebagai primitive shared: row dibaca streaming `ORDER BY rowid`, setiap row dicanonicalkan exact (bigint SQLite tetap bigint, bukan coercion ke string), di-hash fixed-length, lalu dimasukkan order-sensitive SHA-256 chain dengan domain separation.
2. EM-8 export dan EM-10 archive kini menyimpan `rowHash` + `rowDigest` (`rowCount`, `checksum`, `canonicalBytes`, `maxRowBytes`, algorithm/ordering/valueEncoding) dengan `exportMode='streaming-row-digest'` dan `rowsMaterialized=false`.
3. Array `rows` tidak lagi disalin ke artefak. Ini tidak menghapus evidence isi data: backup pre-update yang verified + restore drill tetap wajib, sedangkan artefak export/archive menjadi commitment tamper-evident yang scale-safe.
4. Validator canonical precondition sekarang menolak artefak export/archive yang tidak memakai kontrak streaming-row-digest atau metadata checksum/counter yang tidak konsisten.
5. Harness realistic tidak lagi default-prune credit policies ke 12 rows; default r3 memakai 120 rows. Bounded variant masih dapat diminta eksplisit lewat `customerCreditPolicyKeepCount`.

## Bukti digest pada realistic chain r3

| artefak | rowCount | canonicalBytes | maxRowBytes | checksum |
|---|---:|---:|---:|---|
| customer credit export EM-8 | 120 | 89986 | 750 | `cead99e7e103b94bae4f0104ae2d338d20b5f8f1b149502d1a2ae82ee34d7249` |
| audit export archive EM-10 | 9 | 14957 | 2881 | `d57ba4859a9e7643ce29c5ad60b22c6c9cbbf0461548bd440e59774a84c2c22d` |
| migration report archive EM-10 | 3 | 1613 | 580 | `5cd20bed5e72601f75bcf2f94e833e86b11922d0fcd57b06e14a8c953528e52e` |

Database final mempunyai audit event dengan `after_json` 2.084 dan 2.274 karakter; artefak EM-10 tetap pass. `maxRowBytes` archive adalah 2.881 byte karena mencakup seluruh canonical row, bukan hanya kolom `after_json`.

## Wall-clock r3 per fase

| langkah | durasi ms | schema | verdict |
|---|---:|---|---|
| evidence-em6 | 125.281,618 | 24→24 | pass |
| em6-migrate | 2.452,965 | 24→901 | pass |
| evidence-em7 | 126.335,949 | 901→901 | pass |
| em7-migrate | 3.460,499 | 901→902 | pass |
| evidence-em8 | 125.476,311 | 902→902 | pass |
| em8-migrate | 1.506,960 | 902→903 | pass |
| em9-control-ddl | 480,500 | 903→904 | pass |
| evidence-em9 | 144.617,274 | 904→904 | pass |
| em9-activate | 1.246,540 | 904→904 | pass |
| em10-control-ddl | 539,314 | 904→905 | pass |
| evidence-em10 | 149.433,079 | 905→905 | pass |
| em10-retire | 2.059,448 | 905→905 | pass |

Totals:

| metrik | ms |
|---|---:|
| wall-clock total harness | 691.963,436 |
| sum production CLI steps | 682.890,457 |
| evidence total | 671.144,231 |
| migration/control/activation total | 11.746,226 |
| quiet-observation floor, 5 × 120s | 600.000,000 |
| measured variable overhead di luar floor | 82.890,457 |

**Total window estimate:** chain produksi realistic saat ini sekitar **691.963,436 ms** (**11 menit 31,963 detik**) untuk 12 CLI steps. Estimasi floor yang tidak dapat dihilangkan tanpa perubahan security posture adalah **600 detik** quiet observation; pekerjaan migration/control/activation hanya **11.746,226 ms**, sedangkan overhead evidence non-quiet adalah sekitar **71.144,231 ms** termasuk backup/restore drill, drill evidence EM-9/EM-10, static guard, snapshot/digest, dan proses CLI.

## Investigasi fixed ±125 detik evidence wait

Durasi evidence memang dominan karena fixed wait yang disengaja: `acquireContinuousWriteExclusion` memanggil `clock.advance(120_000)` dan validator menolak bukti bila monotonic idle observation `<120_000` ms. Dengan demikian floor adalah 120 detik per evidence invocation, bukan pekerjaan digest. Lima evidence invocation menghasilkan floor 600 detik. EM-9/EM-10 lebih tinggi dari ±125 detik karena drill command/static guard dan backup/restore drill ekstra.

**Rekomendasi terpisah, tidak diimplementasikan di lane ini:** jangan sekadar memendekkan 120 detik. Setelah `BEGIN IMMEDIATE` dipegang, writer lain memang terblokir; nilai wait terutama membuktikan continuous lock retention/stability dalam window, bukan mengamati writer yang bebas. Bila owner ingin window lebih pendek, analisis yang aman harus memisahkan (a) observasi writer sebelum lock, (b) race acquisition lock, dan (c) post-lock stability evidence. Alternatif yang mungkin adalah adaptive pre-lock quiet window atau berbagi satu observation epoch lintas slice, tetapi keduanya mengubah threat model dan harus diputuskan eksplisit oleh owner dengan regression security test. Lane ini tidak mengurangi quiet-window security.

## State bisnis dan operational verification r3

- schema final `905`; integrity `ok`; FK violations `0`.
- migration reports `em6/em7/em8/em10` semua `rejected_row_count=0`.
- EM-9 activation report present; EM-10 retirement report present; status `retired`.
- post-retirement operational sale pass: `1/JL/UTM/1226`, total `263700` minor.
- post-migration smoke overall: `PASS`.
- final protected backup pass: `45fa6dda-c2ce-43b0-9bc9-59d5a7525a88`, snapshot `11169792` bytes.
- restore RTO plaintext probe: `285,651 ms`; protected restore RTO: `408,218 ms`; rollback probe pass.

## Regression tests yang diperbarui/ditambah

- Production operator evidence chain kini menguji 120 credit-policy rows, digest-only artifacts, dan audit archive dengan legitimate audit payload >2.048 karakter sampai EM-10 retirement.
- Chain integration menolak export evidence tanpa `rowDigest`.
- EM-0 regression menunjukkan streaming checksum survive long string serta sensitif terhadap perubahan bigint/string, urutan row, dan domain separation.
- Rehearsal ops regression membuktikan default dataset tidak lagi pruning credit-policy scale dan memakai streaming digest, bukan approval `canonicalJson`, untuk credit rows.

## Catatan verifikasi

`npm run verify` pass pada worktree final: TypeScript typecheck pass, `check:exact-money-static` ok dengan baseline debt yang tidak bertambah, dan **1822/1822 tests pass**.
