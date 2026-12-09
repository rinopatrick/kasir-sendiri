# Adversarial review round 4 — 2026-12-09

Lane: read-only adversarial review. Branch: `docs/adversarial-review-round4`.
Range reviewed: `409f2ba..HEAD` (18 commits), mencakup backup substrate task 4+5, QA re-audit gap fixes, production-scale rehearsal harness, dan EM-4 client exact-input cutover. Review ini statis dan adversarial terhadap kode/diff/dokumentasi; tidak ada perubahan produk dan tidak ada klaim bahwa suite penuh dijalankan ulang oleh lane ini.

## Ringkasan eksekutif

Batch ini berisi pekerjaan yang secara lokal sering rapi dan banyak negative test, tetapi posture end-to-end masih jauh lebih lemah daripada klaim permukaannya:

- **Backup task 4/5 belum meng-enforce apa pun pada jalur operasional.** Protected service hanya dipakai test; HTTP/CLI/scale harness masih membuat, membaca, menyalin, dan men-drill backup plaintext v1. Dengan demikian authenticity/signature/catalog anchor bersifat dormant capability, bukan kontrol produksi.
- **Continuity/provenance catalog belum menjadi chain-of-custody.** Anchor per-backup independen; verification tidak ditambatkan kembali ke catalog; rollback tail catalog dapat lolos saat backup lama diverifikasi. Posture owner-controlled/write-protected/offsite adalah self-attestation boolean, bukan properti yang dibuktikan sistem.
- **Scale harness berguna sebagai smoke/read-query regression harness, tetapi bukan rehearsal produksi yang membuktikan readiness.** Dataset direct-insert, write path operasional tidak diukur, backup yang diukur adalah plaintext legacy endpoint, threshold longgar, dan `datasetHash` bukan hash isi dataset.
- **QA gap fixes menutup beberapa evidence gap secara nyata, tetapi ada defect produksi baru/terbuka: historical fraud scan menerima rentang lalu mengabaikannya.** Ini membuat audit/evidence scan dapat berbohong tentang scope yang diminta operator.
- **EM-4 memajukan cashier/accounting ke minor string, tetapi decision 0016 belum konsisten.** Approval override masih menghitung dan menampilkan amount melalui `number`; lebih serius, nilai yang dinamai `amountMinor`/`discountMinor` dihitung dalam whole-rupiah legacy sehingga threshold policy bernama minor menjadi 100x terlalu longgar.

## Skala severity

- **High**: kontrol keamanan/kebenaran bisnis tidak bekerja pada jalur nyata, atau evidence dapat salah dalam kondisi yang masuk akal.
- **Medium**: pengukuran/evidence dapat memberi kepercayaan berlebih, atau invariant penting tidak tertutup meskipun ada mitigasi parsial.
- **Low**: gap lokal/robustness yang tidak mengubah verdict utama tetapi harus diketahui owner.

---

## 1. Backup task 4/5 mechanism

### Finding B1 — High — Protected backup adalah jalur dormant; semua operasional masih plaintext v1

**Bukti:**

- `src/server/http.ts:428-436` — `POST /api/backups` memanggil `createLocalBackup`, bukan `createProtectedBackup`.
- `src/server/http.ts:451-455` — verify operasional memanggil `verifyBackupSnapshot` legacy hash-only.
- `src/server/http.ts:490-497` — drill operasional memanggil `runRestoreFileDrill` legacy plaintext.
- `src/server/http.ts:2805-2810` — tidak ada route protected backup/authenticity.
- `src/backup/service.ts:184-203` — `createLocalBackup` menulis `.sqlite` plaintext plus manifest v1 hash.
- `src/backup/service.ts:228-247` — verify legacy hanya hash/byte-size plaintext snapshot.
- `src/backup/protected-service.ts:177` dan `src/backup/protected-service.ts:575` — protected create/verify exist, tetapi grep usage menunjukkan tidak ada consumer produksi di `src/` selain definisi mereka sendiri.
- `src/backup/capability-matrix.ts:122-127` — `write_approved_encrypted_copy` dan `retention_hold` selalu fail dengan `*_not_implemented` sebelum actor/capability evaluation, jadi capability rows untuk kedua kontrol itu tetap dekoratif.

**Repro reasoning:** owner/operator yang menekan “Buat backup manual” di UI atau memanggil `POST /api/backups` selalu mendapat backup v1 plaintext. Bahkan jika private/public key dan catalog telah dikonfigurasi, path tersebut tidak diminta, tidak dipakai, dan tidak mengubah posture backup. Attacker yang dapat menulis file backup dan inventory metadata tetap berada pada model hash-only lama untuk semua backup yang benar-benar dibuat lewat product surface.

**Rekomendasi:** pisahkan dengan eksplisit “protected substrate implemented but not activated” atau cut over produksi secara fail-closed: route create/verify/drill harus memakai protected package, menolak manifest v1 untuk backup baru, dan UI/CLI tidak boleh menyatakan atau menyiratkan signature/catalog protection sebelum benar-benar wired. Hapus atau tandai reserved-future capability yang memang belum memiliki consumer.

### Finding B2 — High — Catalog anchor bukan continuity chain; rollback tail dapat lolos untuk backup lama dan verification tidak di-anchor

**Bukti:**

- `src/backup/catalog.ts:261-284` — reader mengembalikan array independent anchors; tidak ada chain hash, sequence number, catalog head, atau ordering/monotonic validation.
- `src/backup/protected-service.ts:438-458` — verification hanya `.find()` satu anchor untuk backup yang sedang diverifikasi dan membandingkannya dengan row inventory.
- `src/backup/protected-service.ts:546-552` — hasil verification hanya mengubah status row DB; tidak ada `appendBackupCatalogAnchor(... anchorKind: 'verification' ...)`.
- Format catalog sudah menyediakan `anchorKind: 'verification'` (`src/backup/catalog.ts:22-30`), tetapi pemakaian produksi hanya `anchorKind: 'manifest'` saat create (`src/backup/protected-service.ts:258-267`).

**Repro reasoning:** buat backup A lalu backup B sehingga catalog berisi anchor A dan B. Attacker/operator rollback/truncate file catalog ke state setelah A. Verifikasi B memang gagal karena anchor B hilang, tetapi verifikasi A tetap pass karena anchor A masih cocok. Tidak ada catalog-head continuity atau monotonic backup sequence yang membuat “catalog pernah berisi B lalu kehilangan B” menjadi failure global. Selain itu, bukti verification A/B sendiri tidak pernah ditambatkan ke catalog, jadi chain-of-custody verification log tetap DB-local dan dapat direwrite bersama DB.

**Rekomendasi:** tambahkan monotonic backup sequence/catalog sequence, previous-anchor hash atau signed catalog head, dan verification anchors append-only. Verification harus gagal/blocked bila catalog head tidak membuktikan kontinuitas terhadap state inventory yang diketahui, bukan hanya bila anchor backup target hilang.

### Finding B3 — Medium — Owner-controlled/write-protected/offsite hanya self-attestation boolean

**Bukti:**

- `src/backup/catalog.ts:99-105` — validasi path hanya canonical/local/no indirection/parent exists.
- `src/backup/catalog.ts:153-160` — konfigurasi mensyaratkan caller mengirim literal `ownerControlled: true`, `writeProtected: true`, `offsiteOrSeparated: true`, `ownerApproval: true`; tidak ada pemeriksaan media, ACL/filesystem writability, mount/failure-domain separation, atau attestation eksternal.
- `src/backup/catalog.ts:181-200` — trust kemudian murni membaca boolean DB tersebut.
- `src/backup/catalog.ts:251-258` — append dilakukan dengan mode `'a'` biasa; “write-protected” tidak ditegakkan teknis.

**Repro reasoning:** owner atau proses dengan akses DB dapat mendaftarkan file lokal biasa yang writable di disk yang sama sebagai “owner-controlled/write-protected/offsite” hanya dengan mengirim boolean true. Sistem lalu memperlakukan path itu sebagai trust boundary. Ini mungkin acceptable sebagai owner-attestation seam, tetapi tidak boleh dipresentasikan sebagai enforcement mekanisme continuity.

**Rekomendasi:** rename/label posture sebagai owner-attested sampai ada verifier nyata; minimal uji writability/mount separation/device identity saat konfigurasi dan saat verify. Pisahkan trust root dari DB yang sama bila threat model ransomware/admin-local memang menjadi alasan catalog eksternal.

### Finding B4 — Medium — Artifact/catalog consistency tidak atomic lintas failure domain

**Bukti:**

- `src/backup/protected-service.ts:255-268` — package/manifest/signature ditulis lalu semua catalog anchors diappend sebelum transaction inventory DB dimulai di `src/backup/protected-service.ts:269`.
- `src/backup/protected-service.ts:327` — failure cleanup hanya menghapus file lokal `writtenPaths`; anchor yang sudah masuk catalog tidak dapat dan tidak dikompensasi.

**Repro reasoning:** dengan dua catalog configured, append pertama sukses dan append kedua gagal, atau insert DB gagal setelah append. Catalog pertama permanen berisi anchor untuk backup yang tidak pernah masuk inventory. Ini bukan pemalsuan langsung, tetapi mengotori continuity evidence dan membuat operator tidak dapat membedakan “anchor orphan akibat crash” dari backup valid yang inventory-nya hilang.

**Rekomendasi:** definisikan recovery/tombstone/compensation semantics untuk orphan anchors; minimal tulis pending/abort verification anchor atau reconciliation report saat startup berikutnya. Idealnya inventory state dan catalog commit memakai protocol dua fase yang diaudit.

### Verdict area backup

**Tidak accept sebagai enforcement.** Task 4/5 menambahkan primitive kripto/manifest yang lebih kuat dalam test, tetapi continuity/authenticity posture produksi masih dekoratif karena jalur nyata tetap plaintext v1 dan catalog trust bukan enforcement. Ini bukan berarti pekerjaan tidak berguna; berarti ia belum boleh dihitung sebagai kontrol operasional yang aktif.

---

## 2. Scale rehearsal harness

### Finding S1 — High — Harness mengukur backup legacy plaintext, bukan backup task 4/5

**Bukti:**

- `scripts/scale/rehearse-production-scale.ts:234-247` — benchmark backup memanggil `POST /api/backups` dan optional `/drill`.
- `src/server/http.ts:428-436` — endpoint tersebut create legacy plaintext v1.
- Tidak ada call ke `createProtectedBackup` atau `verifyProtectedBackupAuthenticity` dari harness.

**Repro reasoning:** angka backup 100k-sale dalam report dapat terlihat meyakinkan, tetapi ia mengukur `VACUUM INTO` plaintext/hash-only lama, bukan encrypted package, Ed25519 signing, manifest v2, atau catalog anchor fsync. Dengan demikian evidence scale tidak menjawab risiko performance/reliability batch backup baru sama sekali.

**Rekomendasi:** setelah protected path diaktifkan, benchmark create+sign+anchor+verify+drill protected package sebagai benchmark terpisah. Sampai itu ada, label backup saat ini sebagai “legacy plaintext backup baseline” dan jangan gunakan untuk menilai readiness backup substrate.

### Finding S2 — High — Dataset direct-insert bukan rehearsal operasional; tidak ada write/concurrency path yang diukur

**Bukti:**

- `scripts/scale/README.md:8-12` eksplisit mengakui seed “menulis langsung ke SQLite (bukan lewat service layer)”.
- `scripts/scale/seed-production-scale.ts:452-477` sale/payment/receivable rows diinsert langsung.
- `scripts/scale/seed-production-scale.ts:513-585` journal sale juga diinsert langsung.
- `scripts/scale/rehearse-production-scale.ts:203-221` benchmark hanya GET bootstrap/open-items/kartu-stok/trial-balance/income-statement.
- `scripts/scale/rehearse-production-scale.ts:224-232` memory smoke juga hanya GET.

**Repro reasoning:** dataset dapat memenuhi constraint schema tetapi tidak membuktikan invariant service, idempotency, approval/capability wiring, journal derivation, fraud evidence, locking, transaction retry, atau hot checkout path. Satu regression pada `POST /api/sales` atau concurrency drawer tidak akan terlihat. Ini tetap bernilai sebagai read-model scale test, tetapi klaim “production-scale rehearsal” terlalu kuat.

**Rekomendasi:** tambahkan write-phase terukur menggunakan real API/service seam: sale posting exact, mixed payment/credit, idempotent replay/conflict, approvals, receivables payment, transfer/opname posting, dengan concurrency kecil tapi nyata. Pertahankan direct-insert hanya untuk backfill historis, lalu pisahkan hasil “read-only scale benchmark” dan “operational write rehearsal”.

### Finding S3 — Medium — `datasetHash` bukan hash dataset dan tidak membuktikan byte-identical determinism

**Bukti:**

- `scripts/scale/seed-production-scale.ts:933-947` — hash hanya meliputi count beberapa tabel plus sum money/qty.
- `tests/scale/production-scale-seed.test.ts:39-52` — determinisme hanya membandingkan `datasetHash` yang lemah ini.
- `scripts/scale/README.md:18-20` mengklaim anchor tetap menghasilkan byte-identical/`datasetHash` stabil.

**Repro reasoning:** ubah nama customer, SKU, tanggal satu sale, distribusi item, atau tukar dua dokumen tanpa mengubah count/sum; `datasetHash` tidak berubah. Jadi regression test dapat lolos walaupun isi dataset berubah signifikan. Sebaliknya, hash byte database memang tidak selalu portable, tetapi klaim saat ini jauh lebih kuat daripada mekanismenya.

**Rekomendasi:** gunakan canonical ordered row digest per tabel kritikal (primary-key ordered, field whitelist eksplisit) atau minimal beberapa bucket checksum tanggal/lokasi/channel. Dokumentasikan apakah targetnya semantic determinism atau byte-level reproducibility.

### Finding S4 — Medium — Threshold dan sampling sengaja longgar; assertion p50 tidak sensitif terhadap regression nyata

**Bukti:**

- `scripts/scale/rehearse-production-scale.ts:18-32` — komentar mengkalibrasi threshold 2–3x aktual; trial balance 20s, income statement 11s, backup 30s, RSS 128MiB.
- `scripts/scale/rehearse-production-scale.ts:123-158` — warmup tidak dihitung, default iterations hanya 5 (`scripts/scale/rehearse-production-scale.ts:164`), dan pass dinilai dari p50 saja.
- `scripts/scale/rehearse-production-scale.ts:224-232` — memory baseline diambil setelah round pertama, tanpa GC/heap split/leak curve assertion.

**Repro reasoning:** endpoint yang regresi 30–80% masih pass bila berada di bawah 2–3x baseline; tail latency/cold-cache regression juga hilang karena warmup+p50. Memory leak kecil tetapi monoton dapat tetap jauh di bawah 128MiB dalam 12 round. Assertion memang documented, tetapi bukti ini tidak boleh dibaca sebagai performance acceptance production.

**Rekomendasi:** pertahankan threshold longgar sebagai CI guard, tetapi report juga baseline-relative delta, cold call, p95/max gate, dan memory slope. Tambahkan performance budget bisnis eksplisit (mis. p95 cashier/catalog/read report) daripada hanya actual+headroom.

### Verdict area scale harness

**Partial / tidak self-deceiving total, tetapi overclaimed.** Harness tidak bohong tentang apa yang diukur di dalam README, tetapi nama/interpretasi “production-scale rehearsal” terlalu luas. Ia adalah read-model scale smoke plus legacy backup benchmark atas dataset sintetis direct-insert; belum membuktikan production operational readiness.

---

## 3. QA re-audit gap fixes

### Finding Q1 — High — Historical fraud scan menerima `from`/`to` tetapi mengabaikannya

**Bukti:**

- `src/fraud/scheduler.ts:20-24` — range historical divalidasi dan dibatasi 31 hari.
- `src/fraud/scheduler.ts:26-35` — audit event mencatat `triggerType: 'historical'` beserta `from/to`.
- `src/fraud/scheduler.ts:36-40` — saat memanggil `runFraudScan`, `from`/`to` tidak diteruskan sama sekali.
- `src/fraud/scanner.ts:629-646` — `runFraudScan` memang tidak memiliki parameter range; ia membaca `readFacts(db)` umum lalu checkpoint highwater global.

**Repro reasoning:** `POST /api/fraud/scans` dengan `{from:'2026-01-01',to:'2026-01-02'}` sukses/audit sebagai historical scan untuk rentang itu, tetapi scanner mengevaluasi fakta global/current dan memajukan checkpoint seperti scan biasa. Operator dapat percaya periode historis sudah discan padahal tidak; worse, checkpoint global dapat membuat gap scan berikutnya sulit terlihat.

**Rekomendasi:** fail-closed: tolak `from/to` dengan 400/501 sampai scanner benar-benar range-aware, atau implementasikan filtering berdasarkan window dan jangan memajukan incremental highwater untuk historical replay. Audit harus membedakan requested range, actual scanned range, dan checkpoint mutation.

### Finding Q2 — Medium — Fraud findings location filtering dilakukan setelah `LIMIT`, sehingga scoped actor dapat kehilangan finding yang visible

**Bukti:**

- `src/fraud/read-models.ts:75-76` — query mengambil newest `limit * 2` lalu memfilter location di memory dan slice ke `limit`.

**Repro reasoning:** jika 200 finding terbaru berada di lokasi yang tidak dapat diakses actor, actor scoped dapat menerima 0 finding walaupun finding visible milik lokasi actor ada tepat setelah window tersebut. Ini bukan kebocoran data, tetapi read model authz-aware yang salah secara operasional dan dapat membuat investigasi lokasi tampak bersih.

**Rekomendasi:** push `canAccessLocation` scope ke SQL sebelum `LIMIT` (atau iterate batch sampai limit terpenuhi dengan bound ketat), dengan test multi-location scoped actor.

### Finding Q3 — Medium/Low — Beberapa browser evidence masih bergantung pada fixture manipulation, bukan product-only path

**Bukti:**

- `tests/browser-qa/run.ts:525-529` — harness memulihkan stock fixture dengan direct `INSERT INTO movements` ke SQLite setelah membuat piutang nonzero-sen.
- `tests/browser-qa/run.ts:551-555` — fraud policy dibuat/diaktifkan lewat service-level DB fixture, bukan product HTTP surface.

**Repro reasoning:** screenshot/visible text memang membuktikan rendering populated state, tetapi fixture tidak membuktikan seluruh state dapat muncul lewat product workflow murni. Untuk fraud policy, plan memang mengizinkan service bootstrap karena admin policy HTTP berada di luar scope; untuk stock restore direct-insert, ini mengaburkan interaksi inventory/opname.

**Rekomendasi:** pisahkan label evidence “UI rendering with seeded service fixture” dari “full workflow browser proof”. Bila memungkinkan, gunakan real API untuk setup yang menjadi object assertion; direct DB hanya untuk orthogonal cleanup dan harus disebut eksplisit.

### Verdict area QA gap fixes

**Partial root-cause.** Fraud read/manual-scan surface, manual-hold approval chain, piutang populated evidence, dan contrast token tampak ditangani pada lapisan yang benar daripada hanya menulis screenshot. Tetapi Q1 adalah defect nyata pada surface baru: validation/audit menyiratkan historical scan yang tidak pernah terjadi. Karena itu area ini belum clean-pass.

---

## 4. EM-4 client cutover / decision 0016

### Finding E1 — High — Price-override policy amount masih unit-incoherent: whole-rupiah legacy diperlakukan sebagai minor dan dihitung dengan float

**Bukti:**

- `src/payments.ts:401-414` — approval summary menghitung `effectiveUnitPrice` dan `discountMinor` dengan arithmetic JS `number` atas legacy whole-rupiah inputs.
- `src/payments.ts:464-482` — `overrideDiscountAmountMinor` memakai exact decimal helper tetapi kemudian `roundHalfUpToMinorUnits(total, 0)`, yaitu whole-unit scale-0, bukan scale-2 minor.
- `src/payments.ts:528-530` — hasil itu diberikan sebagai `amountMinor` ke policy engine.
- Server sendiri mendokumentasikan `items.price` sebagai legacy scale-0 integer dan memproyeksikannya ke minor dengan multiply-by-100 (`src/server/http.ts:185-189`).

**Repro reasoning:** list price `15000`, requested `12000`, qty `2` menghasilkan selisih `(15000-12000)*2 = 6000` whole-rupiah. Exact minor seharusnya `600000` sen. Code menyimpan/memberi nama nilai `6000` sebagai `discountMinor`/`amountMinor`. Akibatnya threshold policy yang dimaksudkan dalam minor dinilai 100x terlalu kecil: diskon Rp600.000 tampak seperti 6000 “minor” (Rp60 dalam semantics exact). Pada jalur summary, arithmetic masih float sehingga boundary percent/qty juga dapat rounded berbeda dari exact computation.

**Rekomendasi:** buat satu exact function yang mengembalikan bigint minor scale-2 (`roundHalfUpToMinorUnits(total, 2)` setelah input canonical major decimal), gunakan untuk summary dan policy, simpan minor sebagai decimal string di payload summary, dan tambahkan regression test threshold tepat di boundary 100x.

### Finding E2 — High — Approval UI masih menerima/menampilkan amount melalui `number`, melanggar decision 0016 dan menyembunyikan unit bug di atas

**Bukti:**

- Decision 0016 mensyaratkan exact string-based minor dan “tidak pernah lewat `Number`” (`docs/decisions/0016-idr-display-formatting-decision.md:11-16`).
- `src/client/screens/admin/approval-model.ts:186-192` — `formatIntegerMinorAmount(value: number)` menerima number.
- `src/client/screens/admin/approval-model.ts:304-309` — `discountMinor` divalidasi sebagai safe integer number lalu diformat.
- `src/client/screens/admin/approval-model.ts:335-339` — `totalDiscountMinor` juga number.
- Formatter ini juga tidak menampilkan dua desimal fixed accounting; ia mengelompokkan angka seolah whole rupiah (`Rp6.000`), bukan `rupiahAccountingMinor` (`Rp6.000,00` atau sen exact).

**Repro reasoning:** payload summary server adalah JSON number. Selain kehilangan kemampuan exact di atas `Number.MAX_SAFE_INTEGER`, UI approval tidak memakai canonical formatter 0016. Untuk kasus saat ini output dapat “terlihat benar” secara kebetulan karena server sebenarnya menghitung whole-rupiah tetapi menamai field minor; itu adalah silent semantic mismatch, bukan compliance.

**Rekomendasi:** ubah payloadSummary menjadi minor string canonical dan render dengan `rupiahAccountingMinor`. Jika backward compatibility diperlukan, tandai legacy shape sebagai invalid/legacy-only daripada memformatnya seolah exact.

### Finding E3 — Medium — Masih ada client paths yang render dari float, terutama quantity/stock/transfer; sebagian diakui legacy-only tetapi cutover belum total

**Bukti:**

- `src/client/types.ts:314-326` — item price tetap `number` alongside `priceMinor`; stock quantities/total, movement qty, card saldo/masuk/keluar tetap `number`.
- `src/client/screens/StockScreen.tsx:44-45` — stock summary/kartu stok memanggil `legacyQuantityProjectionText(number)`.
- `src/client/screens/TransferScreen.tsx:13` — transfer qty masih legacy projection.
- `src/client/format.ts:46-55` — legacy quantity formatter membaca number dan memberi label `legacy-only`/dirty bila tidak lossless.

**Repro reasoning:** ini bukan pelanggaran langsung decision 0016 yang money-specific, dan label `legacy-only` lebih jujur daripada silent rounding. Tetapi jawaban adversarial atas pertanyaan “ada path client yang masih render dari float?” adalah **ya**. Selama stock/transfer adalah operational surfaces, exact cutover belum complete dan user masih melihat data turunan float.

**Rekomendasi:** lanjutkan exact wire matrix untuk quantity aggregate/stock card/transfer; sampai belum ada, pertahankan label legacy-only tetapi jangan mengklaim EM client cutover total.

### Positive observation EM-4

Central formatter sendiri sesuai decision: `rupiahExactMinor`/`rupiahAccountingMinor` berbasis string di `src/client/format.ts:22-32`; cashier memakai exact minor strings untuk harga/subtotal/total/payment (`src/client/screens/KasirScreen.tsx:199-237`); accounting memakai `rupiahAccountingMinor` melalui `formatMinorUnits`. Ini adalah kemajuan nyata, tetapi belum konsisten end-to-end karena approval adalah control surface anti-fraud/finance yang justru masih numeric.

### Verdict area EM-4

**Tidak konsisten penuh; changes required.** Kasir/accounting utama makin exact, tetapi approval override — jalur yang paling membutuhkan exact evidence — masih float/unit-incoherent. Decision 0016 belum diterapkan konsisten di semua client money paths.

---

## Verdict akhir

**Overall verdict: CHANGES REQUIRED / NOT ACCEPTED AS OPERATIONAL PROOF.**

Batch ini layak diakui sebagai primitive/evidence progress, bukan sebagai control-plane yang sudah enforcing:

1. Backup protected path harus benar-benar diaktifkan atau klaimnya diturunkan; saat ini production surface tetap plaintext legacy.
2. Catalog continuity perlu chain/head/verification anchors dan trust posture yang lebih dari boolean self-attestation.
3. Scale harness harus di-relabel atau diperluas ke protected backup dan real write/concurrency workloads; dataset digest harus diperkuat.
4. Fraud historical scan harus fail-closed atau benar-benar range-aware.
5. Price override exactness harus diperbaiki sebagai root-cause unit bug, bukan hanya formatting UI.

Tanpa perbaikan tersebut, evidence batch dapat menimbulkan false confidence: test hijau menunjukkan komponen baru dapat bekerja dalam fixture, tetapi jalur produksi dan semantics otoritas/money/continuity belum membuktikan posture yang diminta owner gates.
