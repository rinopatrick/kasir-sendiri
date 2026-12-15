# EM-6 canonical-budget fix — 2026-12

Lane: `fix-em6-canonical-budget`  
Tanggal evidence: 2026-12-15 UTC  
Verdict: **BLOCKER #2 FIXED pada rehearsal realistic yang sama; positive chain control EM-6..EM-10 PASS end-to-end.**

Dokumen ini adalah resolution record untuk blocker #2 di `docs/reviews/em10-migration-rehearsal-2026-12.md`. Dokumen lama tetap menjadi evidence historis NO-GO dan tidak ditulis ulang.

## 1. Root cause dan keputusan

Root cause exact: builder semantic snapshot lama mematerialisasi seluruh rows tiap tabel lalu memberikannya sebagai satu array besar ke `canonicalJson`. Serializer itu memang benar untuk approval payload karena mempunyai anti-DoS budgets; ia bukan serializer database massal. Pada dataset 400 item / 3.000 sale / 16.293 journal lines, budget `object key bytes` dilampaui sebelum migration DDL apa pun dimulai.

Keputusan arsitektur dicatat di `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md`: snapshot formatVersion 2 membaca rows dengan `ORDER BY rowid` streaming, canonicalizes setiap row secara individual, hashes row digest fixed-length ke table-level SHA-256 chain dengan domain separation, lalu menyimpan hanya `{rowCount, checksum}` per tabel. Snapshot root tetap kecil dan tetap dicanonicalkan dengan `canonicalJson`; approval-payload budgets **tidak dinaikkan**.

Constraint preservation:

- tamper-evidence tetap cryptographic: mutation row, insertion, deletion, dan urutan row mengubah chain;
- semantic anchoring tetap satu artifact semantic snapshot per evidence slice;
- artifact hash exact-match tetap dipakai oleh migration validator;
- audit anchor tetap tepat satu per slice dan manifest artifact exact-match;
- `src/lib/canonical-json.ts` tidak berubah.

## 2. Benchmark before/after realistic

Dataset rehearsal yang sama pada scale harness: 400 items, 3.000 sale documents, 5.760 movements, 3.303 journal entries, 16.293 journal lines; total 33.068 rows pada semantic tables. `baseDatasetHash` scale harness identik before/after: `8816e67728d90c5956ec406ae48136e3831ca8b43d1d73ba9123bd73805b4d4d`.

| metrik | sebelum fix | sesudah fix |
|---|---:|---:|
| evidence EM-6 realistic end-to-end | 120.286,233 ms | 125.268,367 ms |
| exit | 1 | 0 |
| error | `canonical json object key bytes exceed maximum total` | none |
| migration EM-6 realistic | blocked before DDL | evidence precondition kini dapat dibuat; conversion scale tetap belum diukur |
| semantic snapshot direct median | tidak terukur karena failure | 646,713 ms untuk 33.068 rows |
| snapshot samples | — | min 621,102 ms / max 700,347 ms, 5 samples |
| semantic artifact size | tidak ada | 5.057 bytes |
| snapshot format | 1, whole-table canonical array | 2, streaming row hash-chain |

After evidence artifact:

- snapshot checksum: `b529b26418236271309a306ec25f8b56b78a3b732f6e9ac3f0b770c0cc11c3ba`
- capture method: `live_database_inside_operator_write_exclusion_epoch`
- stopped-process observation: 120 seconds measured monotonically
- rollback probe after fix: pass dalam 1.078,916 ms; `preMigrationChecksumRestored=true`, `semanticEquality=true`, `exactMinorValuesRestored=true`, no reverse SQL downgrade

Machine-readable evidence: `ops/em10-migration-rehearsal/evidence/realistic-rehearsal-streaming-snapshot-fix-2026-12.json`.

## 3. Maintenance-window interpretation

End-to-end evidence EM-6 sekarang selesai ±2,1 menit pada dataset realistic. Angka itu sedikit lebih besar dari failure before karena before berhenti segera setelah snapshot crash, sedangkan after melanjutkan backup, restore drill, writer rehearsal, artifact sealing, dan audit anchor. Dominant floor tetap observasi quiet-writer 120 detik yang memang disengaja; computation snapshot sendiri sekarang sub-detik pada 33.068 rows.

Ini berarti blocker “maintenance window mustahil karena evidence pertama tidak pernah selesai” sudah hilang untuk dataset rehearsal. Tetapi jangan mengekstrapolasi ini sebagai total production cutover:

- positive chain control kecil EM-6..EM-10 berdurasi 663.461 ms (±11,06 menit) karena lima evidence slices masing-masing memiliki observation/backup/drill floor;
- realistic probe lane ini sengaja mengukur evidence slice pertama, bukan full conversion EM-6..EM-10 pada database realistic;
- production-scale conversion time, restore RTO, dan post-migration business verification masih harus diukur sebelum owner menjadwalkan window produksi.

## 4. Positive chain EM-6..EM-10

`node scripts/prove-exact-money-positive-chain.ts --root C:/Users/patri/AppData/Local/Temp/em10-positive-chain-final-v2` pass dengan 12/12 langkah pada wall-clock nyata:

| langkah | durasi ms | verdict |
|---|---:|---|
| evidence EM-6 | 124.466 | pass |
| EM-6 migrate | 481 | pass |
| evidence EM-7 | 124.641 | pass |
| EM-7 migrate | 446 | pass |
| evidence EM-8 | 124.496 | pass |
| EM-8 migrate | 608 | pass |
| EM-9 control DDL | 452 | pass |
| evidence EM-9 | 142.933 | pass |
| EM-9 activate | 470 | pass |
| EM-10 control DDL | 502 | pass |
| evidence EM-10 | 143.213 | pass |
| EM-10 retire | 488 | pass |

Final proof facts:

- final schema `905`; retirement state `retired`;
- retirement report hash `49692e9bd2a6eb171fef69a7fe40d24438b8641dd638dfcb10055672bc9c8a98`;
- migration rejected rows zero;
- integrity and foreign-key checks clean;
- immutable audit/report triggers present;
- exactly one audit anchor for each evidence slice EM-6..EM-10;
- artifact hashes exact-match audit anchors for every slice;
- proof summary sha256 `a887a4b89f6c63dbea7e2572d868afcd5371f3c2cd2a7eb1e6ab47ac3d5d7fa5`.

Scope note: positive chain ini control fixture kecil. Ia membuktikan production CLI chain, artifact/audit binding, activation, dan retirement. Ia bukan pengganti realistic-scale full migration rehearsal.

## 5. Clock robustness finding selama validasi

Satu false-fail validation ditemukan saat positive chain: artifact stopped-process sempat menghitung `idleObservationSeconds` dari wall-clock `Date.now()`. Pada host ini wall clock regressed selama sleep, sehingga artifact menunjukkan 114 detik walaupun lock observation 120 detik benar-benar diminta. Regression test baru men-drive wall-clock regression pada seam `generateExactMoneyOperatorEvidence`; implementasi sekarang mengukur interval idle dengan monotonic clock dan fail-closed bila interval monotonic 120 detik tidak terbukti. Wall timestamps tetap disimpan sebagai metadata audit/window binding.

Ini tidak mengubah maintenance-window contract dan tidak mempercepat observasi; automated compressed-time test hook tetap memajukan wall dan monotonic virtual clock bersama-sama.

## 6. Regression dan verification evidence

- TDD canonical: test realistic rehearsal yang sebelumnya menegaskan failure diubah menjadi positive contract; test streaming/long-business-text/tamper mutation ditulis red sebelum implementasi.
- Mutation review probe: menghapus sementara `hash.update(rowDigest)` membuat regression test gagal exact seperti diharapkan; file dipulihkan dan test hijau kembali.
- `node --test tests/exact-money-em0-rehearsal.test.ts`: 5/5 pass.
- `node --test tests/exact-money-operator-entrypoint.test.ts tests/exact-money-production-two-cli.test.ts`: 30/30 pass.
- `npm run typecheck -- --pretty false`: pass.
- `node scripts/check-exact-money-static.ts`: ok, 247 files scanned, 66 baselined legacy debt entries.
- `npm run verify`: 1.808 tests pass, 0 fail.

## 7. Remaining boundaries

1. Full realistic-scale migration EM-6..EM-10 tetap belum dijalankan; lane ini membuktikan blocker evidence pertama fixed dan chain control positive pass.
2. Restore drill realistic masih control-fixture mechanism, bukan restore RTO database 11,7 MB/production yang lebih besar.
3. Runbook production tetap harus diregenerasi terhadap commit final setelah lane ini digabung, sesuai blocker #1 dokumen rehearsal lama.
4. Static-ratchet baselined debt tetap debt owner; lane ini tidak menghapus atau memperpanjang debt itu.
