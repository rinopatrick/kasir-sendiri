# Rehearsal Migrasi Produksi EM-6→EM-10 r2 — 2026-12

Lane: `x/validate-em10-window-rehearsal-r2`  
Tanggal evidence: 2026-12-15 UTC  
Sifat: read-only terhadap kode produksi. Lane ini hanya mengubah/menambah harness, test, evidence, dan dokumentasi di `ops/em10-migration-rehearsal/`, `tests/`, dan `docs/reviews/`.

Dokumen ini adalah re-run r2 setelah fix streaming semantic snapshot formatVersion 2 dan perbaikan static-guard baseline di main. Dokumen r1 (`docs/reviews/em10-migration-rehearsal-2026-12.md`) tetap konteks historis, bukan sumber status current.

> **Supersession note 2026-12-17:** verdict `NO-GO` dan dua blocker canonical-budget di bawah adalah evidence historis yang valid untuk r2, tetapi **bukan status production-current**. Kedua blocker itu kemudian ditutup oleh `docs/reviews/em8-em10-canonical-budget-fix-2026-12.md` dan realistic full-chain r3 (`ops/em10-migration-rehearsal/evidence/realistic-full-chain-r3-2026-12.json`), yang PASS 12/12 sampai `em10-retire` pada dataset realistic tanpa pruning credit-policy. Dokumen ini tetap penting sebagai reproduksi defect r2; jangan mengutipnya sebagai blocker aktual tanpa membaca successor r3. Supersession ini tidak menghapus gate owner/fisik/window dan tidak membuat window 90 menit evidence-backed untuk target mendekati 100k sales.

## Verdict akhir

**NO-GO untuk window produksi.**

R2 membuktikan kemajuan nyata: semantic snapshot streaming kini bekerja pada database 400 item / 3.000 sale / 16.293 journal lines; EM-6, EM-7, EM-8, control DDL EM-9/EM-10, dan aktivasi EM-9 semuanya berhasil pada chain produksi CLI dengan zero rejected rows. Namun chain masih fail-closed sebelum `em10-retire` karena serializer approval-payload `canonicalJson` masih dipakai untuk artefak export berskala database.

Ada dua blocker production-current yang independen dan reproducible:

1. **EM-8 evidence export tidak scale-safe untuk customer credit policies.** Pada dataset realistis awal dengan 120 row `customer_credit_policies`, `evidence-em8` berjalan **125.290,854 ms** lalu exit `1` dengan error exact:
   `canonical json object key bytes exceed maximum total`.
   Probe exact menunjukkan export 15 row masih pass, tetapi 20 row dan 120 row fail. Batas hard-coded serializer adalah total key bytes **8.192**.
2. **EM-10 evidence archive tidak dapat menampung audit event yang dibuat oleh chain itu sendiri.** Setelah dataset dibatasi menjadi 12 credit-policy rows hanya untuk mengukur fase berikutnya, chain berhasil sampai `em10-control-ddl`, tetapi `evidence-em10` berjalan **127.766,683 ms** lalu exit `1` dengan error exact:
   `canonical json string exceeds maximum string length`.
   Di database hasil chain, `audit_events.id=6` untuk `exact-money.operator_evidence.generate` memiliki `after_json` sepanjang **2.083 karakter**, sedangkan budget serializer adalah **2.048 karakter per string**. Dengan demikian failure ini bukan sekadar soal jumlah row: audit event EM-8 evidence yang sah memang melampaui budget, sehingga arsip audit EM-10 fail-closed.

Karena failure kedua terjadi sebelum `em10-retire`, **tidak ada database realistis yang sah berstatus retired**. Oleh karena itu verifikasi bisnis pasca-retirement pada data realistis secara objektif belum dapat dilakukan di lane ini. Tidak ada bypass atau artifact forging yang dipakai untuk mengarang status retired.

## 1. Dataset rehearsal

Harness: `ops/em10-migration-rehearsal/build-realistic-dataset.ts`.

Profile seed utama:

| komponen | jumlah |
|---|---:|
| items | 400 |
| customers | 120 |
| cash sessions | 135 |
| sale documents | 3.000 |
| sale movements | 4.245 |
| total movements | 5.760 |
| payment allocations | 3.000 |
| receivable documents | 375 |
| receivable payments | 225 |
| journal entries awal | 3.303 |
| journal lines awal | 16.293 |
| stock opname sessions | 3 |
| stock opname lines | 75 |
| inventory adjustments | 75 |
| transfer pairs | 120 |
| hari histori | 45 |
| locations | 3 |

Suplementasi business history:

| history | jumlah |
|---|---:|
| sales return documents | 1 |
| sales return lines | 1 |
| refund allocations | 1 |
| reminder deliveries | 1 |
| reminder outbox items | 1 |
| fraud scan runs | 1 |
| fraud findings | 1 |
| closed cash sessions direkonsiliasi harness | 132 |

Metadata measured run bounded:

- database awal: **11.730.944 bytes**
- waktu build dataset: **3.376,556 ms**
- schema awal: `24`
- integrity/FK awal: `ok` / `0`
- base scale-seed hash: `8816e67728d90c5956ec406ae48136e3831ca8b43d1d73ba9123bd73805b4d4d`
- final scale-harness hash setelah suplementasi/reconciliation: `e4bddea4b788b84973e22f70a97801b9911a29287d31241f4ce082a5c3566b3b`
- supplemental hash lane: `cda2753371d925b4a2ad463d48b61bfa469062f0edea0971c89173220860d479`

Catatan penting representativeness:

- Run pertama mempertahankan seluruh **120** row seeded `customer_credit_policies` dan adalah dataset realistis penuh untuk tujuan rehearsal. Run ini fail di EM-8 seperti di atas.
- Run kedua sengaja membatasi tabel itu menjadi **12** row agar fase EM-8..EM-10 dapat diukur lebih jauh. Semua volume transaksi utama tetap realistic-scale (400/3.000/16.293). Ini adalah **measurement variant**, bukan bukti bahwa production data dengan >12 row policy dapat dimigrasi.
- Reconciliation cash-session adalah harness/data-fixture correction, bukan patch produksi. Tanpa koreksi itu, EM-7 fail-closed dengan benar karena seed closed-session `expected_cash` tidak cocok dengan derivasi exact drawer.

## 2. Hasil chain produksi CLI yang terukur

Invocation memakai CLI produksi:
`src/db/exact-money-operator-entrypoint.ts` untuk evidence dan `src/db/exact-money-production-migration.ts` untuk migration/control/activation. Urutan lengkap yang direncanakan adalah 12 langkah `evidence-em6 → em6-migrate → … → evidence-em10 → em10-retire`; regression test mengunci urutan ini.

### 2.1 Run realistis awal — 120 credit policy rows

| langkah | durasi ms | schema | verdict |
|---|---:|---|---|
| evidence-em6 | 125.179,578 | 24→24 | pass |
| em6-migrate | 2.530,193 | 24→901 | pass |
| evidence-em7 | 125.343,513 | 901→901 | pass |
| em7-migrate | 2.508,958 | 901→902 | pass |
| evidence-em8 | **125.290,854** | 902→902 | **fail** |

Error exact:

```text
canonical json object key bytes exceed maximum total
```

### 2.2 Run bounded measurement — 12 credit policy rows

| langkah | durasi ms | schema | verdict | hash/status penting |
|---|---:|---|---|---|
| evidence-em6 | 125.163,536 | 24→24 | pass | backup `418fb505-b30b-464c-b7e6-266e2b537a60`, restore drill id `1`, semantic sha256 `1a938c048d722cde044359730ec29c30511e0c1874897a156c6473e81705246e` |
| em6-migrate | 2.536,730 | 24→901 | pass | report `3d061ebcb0598e5d6e39d42f38d945bee227392e9d91d6332f7599d77630a796`, rejected `0` |
| evidence-em7 | 125.405,312 | 901→901 | pass | backup `9dd6a2c0-95e3-46e5-beb6-aa0569045c1f`, restore drill id `2`, semantic sha256 `288b36081e5f986b387c46fe616b816164d6fd8711642013e4e4adc377c6081b` |
| em7-migrate | 2.471,874 | 901→902 | pass | report `8c70960520212d96fbc754ec461c84528bb6cd1dfb6921ae25272e93856b1907`, rejected `0` |
| evidence-em8 | 125.248,572 | 902→902 | pass | backup `a2d8baec-d81c-4db6-83ff-f63771cd7296`, restore drill id `3`, semantic sha256 `7e9e8b2d794d71f5a336b62484b5f8f4b3f686ba583e861bc11d59a90133f26d` |
| em8-migrate | 1.157,659 | 902→903 | pass | report `005071390df787f35b0e70d941d6a01e994b743bae45e981e980ba3095395c54`, rejected `0` |
| em9-control-ddl | 416,798 | 903→904 | pass | `em9-dormant-created` |
| evidence-em9 | 140.592,470 | 904→904 | pass | backup `e73ec0e1-d72b-4f78-8dd8-203d4ed65229`, restore drill id `4`, semantic sha256 `cf1bdb1c155d0d0553cb5259a157f35e053d78b635399e99d549c4945d79d827` |
| em9-activate | 976,059 | 904→904 | pass | activation report `73168a23043069db30931cb2a651582049693fa1c9e5d36aec258d30c9d3ea74` |
| em10-control-ddl | 401,568 | 904→905 | pass | `em10-dormant-created` |
| evidence-em10 | **127.766,683** | 905→905 | **fail** | `canonical json string exceeds maximum string length` |
| em10-retire | — | — | **blocked** | tidak pernah dimulai |

Total wall-clock run bounded sampai failure: **655.668,015 ms** (**10 menit 55,668 detik**). Dari itu:

- total seluruh invocation evidence, termasuk evidence EM-10 yang gagal: **644.176,573 ms**
- total migration/control/activation yang berhasil: **7.960,688 ms**
- floor observasi quiet writer untuk lima invocation evidence: **600.000 ms** (5 × 120 detik)
- overhead evidence non-quiet terukur: **44.176,573 ms**

## 3. Root cause blocker current

`canonicalJson` di `src/lib/canonical-json.ts` memang benar untuk approval payload kecil/hostile-input-bound. Namun `src/db/exact-money-operator-entrypoint.ts` masih memakainya untuk artefak export database:

- EM-8: `activePolicyRulesExport`, `pendingApprovalsExport`, dan `customerCreditExportReview` memanggil `canonicalJson` atas array row.
- EM-10: `auditExportArchive` dan `migrationReportArchive` memanggil `canonicalJson` atas seluruh tabel.

Budget serializer:

- breadth maksimum 500
- string maksimum 2.048 karakter
- serialized bytes maksimum 64 KiB
- node maksimum 10.000
- total object-key bytes maksimum 8.192

Probe lane disimpan di `ops/em10-migration-rehearsal/evidence/canonical-export-probe-r2-2026-12.json`:

| export | row | hasil |
|---|---:|---|
| customer_credit_policies | 15 | pass |
| customer_credit_policies | 20 | fail — key-byte budget |
| customer_credit_policies | 120 | fail — key-byte budget |
| audit_events approximation | 20 | pass |
| audit_events approximation | 50 | fail — key-byte budget |

Untuk EM-10, kegagalan bahkan tidak membutuhkan 50 audit rows. Pada chain bounded terdapat hanya 9 audit rows, tetapi `audit_events.id=6` memiliki `after_json` **2.083 karakter**, di atas batas 2.048. Ini adalah artefak audit sah yang dibuat oleh evidence chain sendiri.

Kesimpulan root cause: fix streaming semantic snapshot formatVersion 2 menyelesaikan blocker snapshot EM-6, tetapi **belum** menyelesaikan canonical serialization untuk artefak export EM-8/EM-10. Production masih membutuhkan desain archive/export berskala, misalnya streaming row digest/chunked archive yang tidak memakai approval-payload byte/key/string budget.

## 4. Verifikasi pasca-migrasi yang berhasil dan batasnya

Database bounded measurement mencapai schema `905` dengan EM-10 authority masih `dormant`, bukan retired. Verifikasi structural akhir pada database itu:

- `PRAGMA user_version`: `905`
- `PRAGMA integrity_check`: `ok`
- `PRAGMA foreign_key_check`: `0` violations
- migration reports durable: `em6`, `em7`, `em8`; semua `rejected_row_count=0`
- EM-9 activation report durable: `73168a23043069db30931cb2a651582049693fa1c9e5d36aec258d30c9d3ea74`
- EM-10 retirement state: `status='dormant'`, `retired_at=NULL`, `retirement_report_hash=NULL`

Row counts sesudah chain partial:

| table | count |
|---|---:|
| items | 400 |
| movements | 5.760 |
| sale_documents | 3.000 |
| payment_allocations | 3.000 |
| cash_sessions | 135 |
| receivable_documents | 375 |
| sales_return_documents | 1 |
| sales_return_lines | 1 |
| refund_allocations | 1 |
| receivable_reminder_outbox_items | 1 |
| fraud_scan_runs | 1 |
| fraud_findings | 1 |
| accounting_journal_entries | 3.304 |
| accounting_journal_lines | 16.295 |

Yang **tidak** dapat diklaim:

- tidak ada realistic post-retirement checkout/sale;
- tidak ada realistic post-retirement sales return/refund;
- tidak ada realistic post-retirement receivable/payment/reminder flow;
- tidak ada realistic post-retirement stock opname/adjustment;
- tidak ada realistic post-retirement fraud scan/transfer/dashboard verification.

Alasannya bukan harness enggan menguji, melainkan chain produksi fail-closed sebelum retirement. Harness operational-sale pasca-905 memang sudah ditambahkan dan regression/probe exact-input-nya diperbaiki, tetapi tidak dipakai sebagai evidence produksi karena tidak ada database realistic retired yang legitimate.

## 5. Restore RTO dan rollback

Restore RTO diukur terhadap copy pre-window realistic yang sama (`pre-window-source.sqlite`, snapshot SQLite **11.288.576 bytes**). Angka ini independen dari migration failure dan merupakan measured lower-scale RTO pada hardware lane.

### 5.1 Plain SQLite copy restore — lower bound non-production

| fase | ms |
|---|---:|
| create SQLite snapshot backup | 101,456 |
| verify bytes/hash | 15,643 |
| copy restore | 7,743 |
| runtime startup | 38,464 |
| integrity/FK operational smoke | 139,044 |
| first operational sale write | 34,633 |
| **incident restore RTO** | **245,306** |

Hasil: `integrity_check=ok`, FK violations `0`, schema runtime `24`, sale `1/JL/UTM/1226`, total `263700` minor. Ini **bukan** production protected-backup path; gunakan hanya sebagai lower bound teknis copy file.

### 5.2 Protected backup restore — production-like path

| fase | ms |
|---|---:|
| create protected backup pre-window | 205,968 |
| verify protected backup pre-window | 40,538 |
| incident-time authenticity verification | 41,937 |
| decrypt package + write restored SQLite | 44,193 |
| runtime startup | 30,959 |
| integrity/FK operational smoke | 152,889 |
| first operational sale write | 21,081 |
| **incident restore RTO** | **306,767** |

Metadata exact:

- backup id: `a6d3b9e4-8717-4958-afe6-36b95606ad09`
- plaintext backup bytes: `11.288.576`
- encrypted package bytes: `11.289.575`
- plaintext SHA-256 match: `true`
- runtime schema: `24`
- integrity/FK: `ok` / `0`
- first operational sale: `1/JL/UTM/1226`, total `263700` minor

`restoreRtoMs` sengaja diukur dari awal incident verification, bukan dari backup creation pre-window. Backup creation dan pre-window verification dilaporkan terpisah karena seharusnya terjadi sebelum maintenance/incident.

### 5.3 Rollback probe

Rollback documented path tetap restore-only:

| metrik | hasil |
|---|---|
| control rollback drill duration | **1.113,881 ms** |
| exit/status | `0` / `pass` |
| pre-migration checksum restored | `true` |
| semantic equality | `true` |
| exact minor values restored | `true` |
| reverse SQL downgrade script present | `false` |
| policy | `restore a verified pre-slice backup, then apply continuity/replay analysis; no reverse SQL downgrade` |

Batas: drill rollback production adalah control fixture kecil. Angka protected restore realistic di atas lebih relevan untuk RTO file restore, tetapi belum mengukur continuity replay/merge bila counter tetap beroperasi selama window.

## 6. Window sizing untuk owner

Ini **bukan rekomendasi untuk menjadwalkan window sekarang** karena verdict NO-GO. Angka berikut adalah planning lower/conservative bound setelah blocker canonical export diperbaiki dan rehearsal r3 pass.

Basis measured bounded 3.000 sales:

- quiet-writer floor 5 evidence invocation: **600.000 ms** / **10 menit**
- overhead evidence non-quiet: **44.176,573 ms**
- migration/control/activation measured sampai EM-10 control: **7.960,688 ms**
- wall-clock sampai failure EM-10 evidence: **655.668,015 ms** / **10 menit 55,668 detik**

Extrapolasi conservative ke 100.000 sales memakai faktor `100000/3000 = 33,333333`. Metode sengaja konservatif: seluruh overhead evidence non-quiet diperlakukan scale-linear, walaupun sebagian adalah drill/process constant. Ini cenderung overestimate, bukan underestimate.

| komponen | extrapolasi ms | menit |
|---|---:|---:|
| quiet floor evidence | 600.000 | 10,000 |
| overhead evidence non-quiet ×33,333 | 1.472.552,433 | 24,543 |
| migration/control/activation ×33,333 | 265.356,267 | 4,423 |
| **subtotal sebelum final closeout** | **2.337.908,700** | **38,965** |
| dengan contingency 1,5× | **3.506.863,050** | **58,448** |

Rekomendasi owner setelah r3 GO: sediakan window maintenance **minimal 60 menit**, lebih prudent **90 menit**, untuk toko 100k sales pada hardware kelas lane. Jangan memotong di bawah 60 menit karena quiet-writer floor saja 10 menit, backup/verification/final protected backup/post-migration business smoke belum termasuk dalam subtotal di atas, dan restore contingency harus tetap tersedia.

Restore contingency sendiri kecil pada scale 11 MB: protected incident RTO terukur **306,767 ms**. Namun angka ini tidak boleh dipakai untuk janji RTO produksi 100k tanpa measurement ulang; database dapat ratusan MB dan waktu decrypt/write akan membesar. Walaupun demikian, dibandingkan window migration, restore file kemungkinan bukan bottleneck selama media recovery/key custody siap.

## 7. Regression fixtures dan evidence lane

File evidence committed:

- `ops/em10-migration-rehearsal/evidence/realistic-full-chain-r2-2026-12.json` — chain detail, hash, partial post-state, restore/RTO/rollback exact
- `ops/em10-migration-rehearsal/evidence/canonical-export-probe-r2-2026-12.json` — reproduksi threshold canonical export

Harness/test lane:

- `ops/em10-migration-rehearsal/build-realistic-dataset.ts` — realistic dataset + supplemental business history + cash-session reconciliation + bounded credit-policy measurement variant
- `ops/em10-migration-rehearsal/run-full-chain.ts` — positive-chain runner produksi CLI end-to-end
- `ops/em10-migration-rehearsal/probe-restore-rto.ts` — plaintext lower-bound restore RTO + post-migration operational sale verifier
- `ops/em10-migration-rehearsal/probe-protected-restore-rto.ts` — protected-backup restore RTO sampai sale committed
- `tests/em10-migration-rehearsal-ops.test.ts` — regression fixtures untuk dataset, restore-only rollback, plaintext RTO, protected RTO, canonical export budget pada dataset bounded, dan exact 12-step chain plan

Regression test lane: **5/5 pass** (`node --test tests/em10-migration-rehearsal-ops.test.ts`).

## 8. Rekomendasi sebelum r3

Urutan wajib:

1. Perbaiki production export/archive serialization untuk EM-8 dan EM-10 agar tidak memakai approval-payload `canonicalJson` budget pada row export berskala. Desain harus streaming/chunked/digest-incremental seperti semantic snapshot formatVersion 2, tetapi mencakup audit/migration-report archive dan credit-policy export.
2. Tambahkan production regression yang secara eksplisit menunjukkan:
   - 120 customer credit policy rows dapat di-export;
   - audit event dengan string >2.048 karakter dapat diarsipkan;
   - evidence EM-10 pass setelah beberapa evidence slices, bukan hanya pada fixture kosong.
3. Jalankan r3 realistic chain tanpa membatasi credit-policy rows. Acceptance minimal: 12/12 production CLI steps pass sampai `em10-retire`, retirement state `retired`, zero rejected rows.
4. Baru setelah realistic retired database ada, jalankan end-to-end business verification: checkout, retur/refund, piutang/payment/reminder, opname/adjustment, journal/readmodel reconciliation, drawer decision, fraud scan, transfer, dashboard/read models.
5. Ulangi protected-backup restore RTO pada pre-window backup realistic r3 dan extrapolasi/ukur pada dataset 100k bila owner window harus dikunci.
6. Regenerasi/verifikasi runbook pada commit final setelah fix; jangan memakai runbook baseline lama.

Sampai langkah 1–3 pass, owner tidak boleh menjadwalkan migration window produksi.
