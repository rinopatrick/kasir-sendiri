# Adversarial Review Round 6 — Endgame Exact-Money Wave

**Tanggal:** 2026-12-13  
**Lane:** `docs/adversarial-review-round6`  
**Sifat:** read-only audit terhadap `src/` dan `tests/`; satu-satunya file yang ditulis adalah dokumen ini.  
**Scope wave:** EM-10 dormant/retirement capability, strict EM-7 provenance evidence, security posture gates, drill evidence hardening, operator runbook, dan fixture integrasi EM-10 terbaru.

## 0. Baseline verification

`npm install` dijalankan sesuai klarifikasi constraint; install sukses dan tidak mengubah `package.json`/`package-lock.json`. Setelah itu `npm run verify` dijalankan dua kali:

1. Run pertama: typecheck dan static check berjalan, tetapi test suite gagal satu kali pada performance smoke `tests/accounting-performance.test.ts:56-72` karena `trial p95 290.5918ms` melebihi bound `250ms`; total 1481 pass / 1 fail.
2. Run kedua yang lengkap dan fresh: **hijau**, 1482 pass / 0 fail, duration 43.7s, exit code 0.

Karena failure pertama hilang pada run lengkap berikutnya tanpa perubahan kode, baseline akhir environment ini hijau, tetapi performance gate terbukti flaky/environment-sensitive; lihat R6-11. Audit correctness di bawah tetap berdasarkan code tracing, bukan menganggap test hijau sebagai bukti negative assurance.

## 1. Verdict per area

| Area audit | Verdict | Ringkasan |
|---|---|---|
| 1. Correctness destruktif EM-10 | **NO-GO / high risk** | Transaksi retirement memang dirancang sebagai satu `BEGIN IMMEDIATE`/`COMMIT`, tetapi klaim end-to-end belum aman: provenance sale di-drop diam-diam, core POS/read surfaces masih menulis/membaca kolom legacy yang dihapus, dan atomicity power-loss belum dibuktikan khusus EM-10. |
| 2. Provenance chain EM-6→EM-7→EM-9→EM-10 | **FAIL / high risk** | Chain tidak executable karena collision schema EM-8/EM-9. Selain itu EM-8/EM-9/EM-10 kembali menerima bare hex hash tanpa byte-level canonical artifact validation; EM-7 sendiri masih punya TOCTOU writer race sebelum transaksi DDL dimulai. |
| 3. Security posture gates | **PARTIAL / medium risk** | Baseline JSON headers adalah perbaikan nyata dan wildcard canonical `0.0.0.0`/`::` ditolak. Tetapi wildcard IPv6 non-canonical masih dapat lolos, policy tidak membuktikan explicit overlay IP, TLS/proxy/cookie `Secure` contract belum ditutup, dan binary responses belum memakai baseline header terpusat. |
| 4. Interaction effects wave final | **FAIL / high risk** | Kombinasi EM-8/EM-9/EM-10 tidak dapat dieksekusi berurutan; drill continuity masih `blocked_gap`; runbook operator stale terhadap current HEAD; drill/pass evidence tidak terhubung cryptographically ke precondition migration. |
| 5. Regression risk operasional toko nyata | **FAIL / high risk** | Bila EM-10 retirement berhasil commit, operasi inti toko — buka drawer, item catalog/stock read model, sale posting, payment allocation, close drawer — masih memakai legacy columns/view yang sudah dihapus. Ini bukan sekadar cleanup risk; ini availability outage yang memerlukan restore backup/continuity recovery. |

**Overall verdict:** **NO-GO untuk production execution atau klaim endgame complete.** Wave ini berisi capability yang berguna dan beberapa hardening yang honest, tetapi chain final belum coherent, precondition enforcement tidak konsisten, dan EM-10 belum executable tanpa melumpuhkan operasi toko.

## 2. Findings berperingkat

### R6-01 — HIGH: chain EM-8→EM-9→EM-10 tidak mungkin dieksekusi karena schema-version collision

**Severity:** high  
**Area:** provenance chain, interaction effects, migration correctness

**Evidence:**

- EM-8 menetapkan `EXACT_MONEY_EM8_SCHEMA_VERSION = 903` (`src/db/exact-money-credit-policy-migration.ts:10`), mewajibkan pre-state `902` (`src/db/exact-money-credit-policy-migration.ts:530-532`), lalu migrate ke `903` (`src/db/exact-money-credit-policy-migration.ts:544-546`).
- EM-9 juga menetapkan `EXACT_MONEY_EM9_SCHEMA_VERSION = 903` (`src/db/exact-money-em9-cutover.ts:5`), tetapi migration-nya menolak semua state selain `902` (`src/db/exact-money-em9-cutover.ts:149-150`).
- Setelah EM-8 sukses, `user_version` adalah `903`; EM-9 menolak karena bukan `902`. Urutan terbalik juga tidak menyelesaikan masalah: setelah EM-9 sukses `user_version` juga `903`, sedangkan EM-8 mewajibkan `902`.
- Test EM-10 membangun chain EM-7 langsung ke EM-9 (`tests/exact-money-em10-retirement.test.ts:44-52`), sehingga tidak membuktikan chain produksi EM-7→EM-8→EM-9→EM-10.

**Repro reasoning:**

1. Jalankan EM-7 pada schema 902.
2. Jalankan EM-8: sukses dan menulis `user_version=903`.
3. Jalankan EM-9: ditolak karena current schema bukan 902.
4. Tidak ada ordering EM-8/EM-9 yang menghasilkan chain valid karena keduanya menempati target version yang sama.

**Impact:** migration chain final tidak executable sebagai satu end-to-end sequence. EM-10 test yang “green” memakai path integrasi yang melewatkan EM-8, sehingga tidak membuktikan endgame wave yang sebenarnya.

**Rekomendasi executable:**

1. Renumber/relock seluruh lane-local schema dalam satu final map, misalnya EM-8=`903`, EM-9=`904`, EM-10=`905` atau mapping final lain yang disetujui owner.
2. Tambahkan integration test wajib `em6 → em7 → em8 → em9 → em10` pada satu database file-backed, bukan hanya slice-local fixtures.
3. Static guard harus menolak duplicate migration target version di exact-money chain.

---

### R6-02 — HIGH: EM-10 commit yang “sukses” melumpuhkan core POS/read operations karena runtime belum exact-only

**Severity:** high  
**Area:** destructive correctness, regression risk operasional

**Evidence:**

- EM-10 secara eksplisit meretire `items.price`, legacy `movements.*`, `sale_documents.total/total_paid/change_amount`, `payment_allocations.amount`, legacy cash-session columns, dan view `movement_stock` (`src/db/exact-money-em10-retirement.ts:64-75`), lalu drop/rebuild object tersebut (`src/db/exact-money-em10-retirement.ts:386-399`).
- `openDrawerSession` masih memilih branch berdasarkan `isExactMoneyAuthorityActive(db)` dan menulis `opening_float` ketika authority aktif (`src/payments.ts:199-203`). EM-10 tidak menonaktifkan EM-9 authority, jadi branch ini tetap diambil setelah retirement, tetapi kolom `opening_float` sudah tidak ada.
- Sale document posting masih menulis `total`, `total_paid`, `change_amount` pada branch exact-authority (`src/payments.ts:902-908`), padahal kolom itu sudah dihapus EM-10.
- Payment allocation posting masih menulis `amount` pada branch exact-authority (`src/payments.ts:926-930`), padahal kolom itu sudah dihapus.
- Drawer close masih menulis `expected_cash`, `counted_cash`, `difference` (`src/payments.ts:1178-1184`), padahal kolom itu sudah dihapus.
- Item price lookup masih membaca `SELECT price FROM items` (`src/payments.ts:216-220`; juga `src/posting.ts:565-568`), padahal `items.price` sudah dihapus.
- Read model catalog/stock masih membaca `price` dan `movement_stock` (`src/read-models.ts:22-27`), padahal keduanya sudah diretire.
- Runtime proof EM-10 hanya mencakup exact purchase dan transfer (`tests/exact-money-em10-runtime.test.ts:72-90`). Capability report sendiri mengakui sale-document posting, drawer close/read models, server/client wire removal, scheduler/CLI, accounting/report readers masih integration work (`docs/design/exact-money-em10-capability-report.md:17`, `:44-46`).

**Repro reasoning:**

1. Selesaikan EM-10 retirement; migration commit sukses.
2. Buka drawer baru. Karena EM-9 authority masih active, kode mengeksekusi `INSERT INTO cash_sessions(... opening_float ...)`.
3. SQLite menolak karena `opening_float` tidak ada. Sale/payment/close drawer gagal dengan pola yang sama.
4. Bahkan sebelum insert sale, catalog/item price lookup dapat gagal karena `items.price` tidak ada; stock summary gagal karena `movement_stock` tidak ada.

**Impact:** owner tidak otomatis kehilangan database karena transaksi retirement commit, tetapi toko kehilangan kemampuan operasi inti. Recovery memerlukan restore pre-retirement backup plus continuity/replay. Ini adalah outage production nyata, bukan sekadar dormant-capability caveat.

**Rekomendasi executable:**

1. Jangan izinkan `executeExactMoneyEm10Retirement` sampai semua consumer yang masih supported machine-verified exact-only: drawer open/close, sale posting, payment allocation, item catalog, stock/read models, accounting/reporting, server/client, scheduler/CLI, backup verification, opname/refund/receivables.
2. Tambahkan post-retirement smoke test minimum: open drawer → sale exact → payment allocation → close drawer → stock summary → sale/audit read → backup verification.
3. Buat runtime hard gate yang menolak retirement bila static scan masih menemukan supported consumer legacy. Disclosure dokumen tidak cukup; gate harus executable.

---

### R6-03 — HIGH: EM-10 diam-diam menghapus `split_provenance` dan `split_provenance_evidence_hash` di luar daftar retired objects

**Severity:** high  
**Area:** provenance chain, destructive correctness

**Evidence:**

- EM-7 sengaja menambahkan provenance split: `split_provenance` dan `split_provenance_evidence_hash` dengan constraint bukti owner correction (`src/db/exact-money-em7-migration.ts:424-426`), mengisinya saat rebuild (`src/db/exact-money-em7-migration.ts:291`, `:559-561`), dan memasukkannya ke hash evidence (`src/db/exact-money-em7-migration.ts:590`).
- Target schema EM-10 untuk `sale_documents` tidak memiliki kedua kolom tersebut (`src/db/exact-money-em10-retirement.ts:137-152`).
- Daftar kolom yang disalin/dibuktikan EM-10 juga tidak memuatnya (`src/db/exact-money-em10-retirement.ts:365-371`).
- Daftar `RETIRED_OBJECTS` tidak menyebut `sale_documents.split_provenance` atau `sale_documents.split_provenance_evidence_hash` (`src/db/exact-money-em10-retirement.ts:64-75`), sehingga removal ini tidak menjadi owner-visible retired object.

**Repro reasoning:**

1. EM-7 menghasilkan sale rows dengan provenance `existing_v14_exact`, `legacy_reconciled_inference`, atau `owner_corrected` plus hash evidence bila owner-corrected.
2. EM-10 drop/recreate `sale_documents` tanpa kolom provenance.
3. Hash before/after EM-10 tetap pass karena hash hanya mencakup subset `EXACT_COLUMNS`; data provenance hilang tanpa terdeteksi oleh proof.

**Impact:** chain provenance yang baru saja diperbaiki pada round 5 diputus di slice final. Owner correction evidence tidak lagi dapat dibaca dari operational database; audit harus bergantung pada backup/archive yang — seperti finding berikutnya — tidak benar-benar divalidasi EM-10.

**Rekomendasi executable:**

1. Pertahankan `split_provenance` dan `split_provenance_evidence_hash` pada schema EM-10, atau buat owner decision eksplisit bahwa keduanya boleh diretire setelah archive canonical terbukti.
2. Masukkan kolom tersebut ke snapshot/hash proof dan test row preservation.
3. Bila memang diretire, masukkan ke `RETIRED_OBJECTS` dan owner approval artifact secara eksplisit; jangan drop diam-diam.

---

### R6-04 — HIGH: precondition evidence EM-8/EM-9/EM-10 dapat dipalsukan sebagai bare hex hash; tidak ada byte-level binding/freshness/window proof

**Severity:** high  
**Area:** provenance chain, owner/P5 evidence, destructive precondition

**Evidence:**

- EM-10 hanya memvalidasi setiap evidence field sebagai lowercase hex 64 karakter (`src/db/exact-money-em10-retirement.ts:310-314`), lalu memeriksa backup row/drill row secara database-resident (`src/db/exact-money-em10-retirement.ts:315-321`) dan menghash object evidence apa adanya (`src/db/exact-money-em10-retirement.ts:322`).
- EM-9 memakai pola yang sama: regex hash lalu row lookup (`src/db/exact-money-em9-cutover.ts:586-599`).
- EM-8 juga memakai pola regex hash saja (`src/db/exact-money-credit-policy-migration.ts:115-129`).
- Test EM-10 secara eksplisit memakai hash palsu seperti `'a'.repeat(64)` untuk semantic snapshot, maintenance attestation, stopped process, rehearsal, continuity, owner downtime, dan serial lock (`tests/exact-money-em10-retirement.test.ts:17-25`) serta hash palsu untuk owner read retirement/no consumer/archive/static guard (`tests/exact-money-em10-retirement.test.ts:60-69`).
- EM-7, sebaliknya, membaca file artifact byte-level, memverifikasi sha256 bytes, format/kind, installation/schema/app/backup/window binding, freshness, dan semantic body (`src/db/exact-money-precondition-artifacts.ts:62-89`, `:117-149`).
- Capability report EM-10 mengakui boundary ini: artifact hashes adalah schema-shaped references, bukan byte-level validation/freshness/window binding (`docs/design/exact-money-em10-capability-report.md:40-42`).
- Tidak ada production operator entrypoint EM-9/EM-10 yang terbukti melakukan validasi eksternal tersebut; runbook sendiri masih mencatat entrypoint final sebagai blocker (`docs/ops/exact-money-production-migration-runbook.md:46-49`).

**Repro reasoning:**

1. Operator/attacker yang dapat memanggil library migration dapat mengisi semua hash precondition dengan nilai hex random.
2. Selama database berisi satu backup row `verified` dan satu drill row `pass` untuk id yang sama, EM-9/EM-10 menerima evidence tanpa membuktikan file artifact ada, benar, fresh, owner-approved, dalam window, atau benar-benar membuktikan writer stop/no supported consumer.
3. Test suite sendiri mendemonstrasikan bahwa nilai artifacts yang tidak bermakna dapat memenuhi interface.

**Impact:** klaim fails-closed “requires owner/P5 evidence” tidak benar pada level enforcement. Legacy data dapat diretire tanpa evidence owner/P5 yang lengkap atau valid. Ini adalah bypass langsung terhadap kontrol paling penting pada slice paling destruktif.

**Rekomendasi executable:**

1. Generalize validator canonical EM-7 untuk EM-8/EM-9/EM-10 dengan artifact kinds per slice, termasuk owner read-retirement approval, no-supported-consumer evidence, audit export archive, migration report archive, strict static guard evidence, dan EM-9 activation report artifact.
2. Bind backup/drill ke installation id, schema/app version, `created_at`/`verified_at`, freshness window, integrity/FK flags, dan artifact hashes.
3. Migration harus menolak bare-hash-only input pada production path. Jangan mengandalkan integrator eksternal yang belum ada.
4. Test negative wajib: random hex tidak boleh pass; artifact valid tetapi stale/wrong window/wrong installation/wrong backup/wrong schema tidak boleh pass.

---

### R6-05 — HIGH: strict EM-7 artifact validation masih punya TOCTOU writer race sebelum plan/destructive transaction

**Severity:** high  
**Area:** canonical artifact validation, writer-stop evidence, destructive correctness

**Evidence:**

- Validator EM-7 membandingkan semantic snapshot artifact dengan live database pada saat validasi (`src/db/exact-money-precondition-artifacts.ts:131-135`).
- `runExactMoneyEm7Migration` kemudian memvalidasi precondition (`src/db/exact-money-em7-migration.ts:750`), membangun rebuild plan di luar transaction (`src/db/exact-money-em7-migration.ts:752`), baru kemudian memanggil `applyMigrations` (`src/db/exact-money-em7-migration.ts:754-761`).
- `applyMigrations` baru memperoleh `BEGIN IMMEDIATE` di dalam migration wrapper (`src/db/schema.ts:718-720`).
- Rebuild EM-7 lalu drop table lama dan menggantinya dari plan yang sudah diambil sebelumnya (`src/db/exact-money-em7-migration.ts:574-587`).

**Repro reasoning:**

1. Snapshot/precondition divalidasi dan rebuild plan dibaca dari database.
2. Sebelum `BEGIN IMMEDIATE` diperoleh, writer lain menyisipkan sale/movement/payment/cash row baru.
3. Row baru itu tidak ada di plan karena plan sudah dibangun.
4. Migration drop/recreate tables dari stale plan; row baru hilang dari operational database. Serial integration lock artifact tidak mengunci apa pun secara teknis — ia hanya JSON yang menyatakan lock sudah ada.

**Impact:** validasi artifact EM-7 yang kuat secara format tetap tidak membuktikan quiet writer pada interval yang menentukan. Ini adalah cleanup/writer race konkret pada destructive rebuild.

**Rekomendasi executable:**

1. Acquire write exclusion (`BEGIN IMMEDIATE` atau mekanisme single-writer enforced) **sebelum** semantic snapshot comparison, rebuild-plan construction, dan destructive DDL; keep all three inside one transaction/lock epoch.
2. Verifikasi ulang semantic snapshot/data-version di dalam transaction tepat sebelum rebuild.
3. Buat serial integration lock teknis yang dapat diverifikasi di database/process, bukan hanya artifact naratif.
4. Tambahkan race regression test dengan writer concurrent yang mencoba insert di celah validation→begin; migration harus reject atau include row tersebut, tidak boleh silent-drop.

---

### R6-06 — MEDIUM: atomicity in-process EM-10 terlihat benar, tetapi klaim power-loss atomicity masih conditional/unproven

**Severity:** medium  
**Area:** SQLite transaction atomicity, power-loss correctness

**Evidence yang mendukung desain atomic:**

- `executeExactMoneyEm10Retirement` menjalankan precondition/readiness sebelum DDL, lalu `PRAGMA foreign_keys=OFF`, `BEGIN IMMEDIATE` (`src/db/exact-money-em10-retirement.ts:503-510`), seluruh copy/drop/rebuild/report/state update di dalam `applyRetirement`, `COMMIT` di akhir (`src/db/exact-money-em10-retirement.ts:511-515`), dan `ROLLBACK` pada error (`src/db/exact-money-em10-retirement.ts:515-517`).
- Snapshot diambil setelah transaction dimulai (`src/db/exact-money-em10-retirement.ts:445-452`), sehingga tidak memakai stale pre-transaction plan seperti EM-7.
- SQLite DDL adalah transactional; runtime durability normal mengatur WAL dan `synchronous=FULL` (`src/db/durability.ts:56-67`) dan production runtime memeriksa posture itu (`src/runtime/environment.ts:182-184`).

**Evidence gap:**

- `executeExactMoneyEm10Retirement` menerima arbitrary `DatabaseSync`; function itu sendiri tidak menegakkan WAL/FULL/process-lock/durable handle. Tidak ada check `PRAGMA journal_mode`/`synchronous` di retirement path (`src/db/exact-money-em10-retirement.ts:498-520`).
- Test EM-10 memakai `:memory:` dan menguji error/invariant, bukan file-backed kill/power-loss drill (`tests/exact-money-em10-retirement.test.ts:80-161`).
- Drill power-loss yang ada membuktikan write burst umum, bukan crash di tengah drop/recreate multi-table EM-10 (`tests/drill/drill-evidence.test.ts:319-338`).

**Repro reasoning:** in-process throw setelah `BEGIN` harus rollback, dan commit/rollback transactional. Namun belum ada evidence bahwa kill/power loss pada titik-titik kritis EM-10 — setelah `DROP TABLE`, saat copy back, sebelum/after report insert, sebelum `COMMIT` — selalu recover ke pre-state atau post-state utuh pada file-backed production database.

**Rekomendasi executable:**

1. Tambahkan startup assertion di `executeExactMoneyEm10Retirement`: database harus WAL + synchronous FULL dan berada dalam durable process-lock epoch, atau migration entrypoint production harus menjadi satu-satunya caller.
2. Tambahkan file-backed crash drill yang force-kill child pada titik instrumen EM-10; setelah recovery verify hanya ada dua outcome valid: pre-retirement lengkap atau post-retirement lengkap plus report/state konsisten.
3. Verifikasi foreign keys, exact rows, `user_version`, immutable reports, dan absence/presence staging setelah setiap crash-point.

---

### R6-07 — MEDIUM: wildcard bind policy dapat dilewati dengan representasi IPv6 wildcard non-canonical dan tidak membuktikan explicit overlay IP

**Severity:** medium  
**Area:** security posture gates, remote attack surface

**Evidence:**

- Policy hanya menolak string persis `0.0.0.0`, `::`, `::ffff:0.0.0.0`, atau empty (`src/server/bind-policy.ts:13-18`).
- Test hanya mencakup `0.0.0.0`, `::`, `[::]` (`tests/server-bind-policy.test.ts:10-13`).
- Non-loopback diizinkan bila `plaintextRemoteAccepted=true` (`src/server/bind-policy.ts:21-29`) tanpa memvalidasi bahwa host adalah IP interface overlay yang memang ada/approved.

**Repro reasoning:** representasi IPv6 wildcard yang setara tetapi tidak canonical — misalnya expanded `0:0:0:0:0:0:0:0`, compressed variant seperti `0::`, atau zero-padded forms — tidak equal string `::`. Bila env acceptance diset, host tersebut diperlakukan sebagai “explicit non-loopback” dan dapat lolos meskipun secara semantik wildcard, melanggar invariant “wildcard refused even when plaintext acceptance is present”. Probe read-only Node pada environment audit mengonfirmasi `net.Server.listen(0, host)` untuk `0::`, `0:0:0:0:0:0:0:0`, dan zero-padded expanded form semuanya bind ke alamat actual `::` (unspecified/wildcard).

**Impact:** operator yang salah konfigurasi tetap dapat mengekspos API plaintext ke semua interface, persis attack surface yang ingin ditutup patch.

**Rekomendasi executable:**

1. Parse IP secara semantik/canonical (misalnya `node:net.isIP` plus normalisasi IPv6/IPv4-mapped atau library parser yang teruji), bukan string equality.
2. Untuk non-loopback, wajibkan exact IPv4/IPv6 address yang ada pada allowlist owner-approved overlay interfaces; jangan menerima hostname arbitrary.
3. Negative tests untuk semua wildcard representations, IPv4-mapped forms, uppercase/bracketed/zero-padded forms, dan hostname resolving behavior.

---

### R6-08 — MEDIUM: TLS/reverse-proxy/cookie-secure contract masih belum ditutup; security headers hanya defense-in-depth parsial

**Severity:** medium  
**Area:** security posture gates, transport security

**Evidence:**

- Transport masih disimpulkan hanya dari `request.socket.encrypted` (`src/server/router.ts:224-234`); tidak ada trusted proxy allowlist atau validasi `X-Forwarded-Proto` yang aman.
- Cookie hanya mendapat `Secure` bila cookie/route meminta atau socket backend terdeteksi HTTPS (`src/server/router.ts:284-291`). Pada reverse proxy TLS → HTTP backend, backend tetap menganggap transport `http`.
- JSON responses kini memang membawa baseline headers (`src/server/router.ts:303-312`), tetapi ini tidak menyelesaikan plaintext credential/session exposure di jaringan.
- Binary responses memakai path terpisah yang hanya menulis route-supplied headers (`src/server/router.ts:523-526`). Attachment bytes memang punya `nosniff`/CSP sandbox/no-store (`src/server/attachment-routes.ts:52`), tetapi tidak menerima baseline `referrer-policy`, `cross-origin-resource-policy`, dan `permissions-policy` secara terpusat.

**Repro reasoning:** pada deployment reverse-proxy HTTPS, cookie session dapat dikeluarkan tanpa `Secure` karena backend socket adalah HTTP. Bila origin HTTP masih reachable atau terjadi downgrade/deployment mistake, cookie dapat dikirim plaintext. Wildcard bypass di R6-07 memperbesar dampaknya.

**Rekomendasi executable:**

1. Implement TLS native atau explicit trusted-proxy contract: proxy allowlist, forwarded proto validation, anti-spoofing rules, HSTS di HTTPS edge, dan cookie `Secure` untuk remote HTTPS deployment.
2. Production smoke harus membuktikan direct LAN/public interface ditolak dan cookie flags benar pada deployment nyata.
3. Pusatkan baseline security headers untuk semua response termasuk binary, dengan route headers tidak boleh me-override invariant kecuali allowlisted.

---

### R6-09 — MEDIUM: drill hardening honest tetapi tidak terhubung sebagai execution precondition; continuity masih `blocked_gap`

**Severity:** medium  
**Area:** interaction effects, drill evidence, recovery readiness

**Evidence:**

- Index drill saat ini mencatat continuity sebagai `blocked_gap`, bukan pass (`tests/drill/evidence/current/index.json:21-27`); index juga menyatakan tidak ada production activation (`tests/drill/evidence/current/index.json:37`).
- Test continuity memang sengaja honest bahwa activation/continuity enforcement tidak proven (`tests/drill/drill-evidence.test.ts:340-355`).
- EM-10 tidak membaca artifact drill tersebut; ia hanya menerima `continuityProcedureHash` sebagai hex arbitrary (lihat R6-04) dan database-row restore drill `pass` (`src/db/exact-money-em10-retirement.ts:315-321`).
- Runbook mencatat continuity production readiness masih precondition-blocking (`docs/ops/exact-money-production-migration-runbook.md:50-53`, `:146`).

**Repro reasoning:** wave final dapat terlihat “drill hardened” karena test drill pass, tetapi continuity drill yang paling relevan untuk rollback/operations masih honest-blocked. Karena precondition migration tidak terhubung ke artifact drill canonical, tidak ada control yang memaksa owner melihat `blocked_gap` sebelum destructive retirement.

**Rekomendasi executable:**

1. Jangan treat drill hardening sebagai production readiness sampai continuity `blocked_gap` ditutup atau owner menerima residual risk secara eksplisit.
2. Buat artifact drill canonical signed/hash-indexed yang menjadi input validator migration; mismatch/stale/blocked status harus fail-closed.
3. Tambahkan integration test bahwa `blocked_gap` continuity menolak EM-9/EM-10 production execution.

---

### R6-10 — MEDIUM: operator runbook stale terhadap HEAD dan memuat fakta yang sudah salah

**Severity:** medium  
**Area:** operator safety, interaction effects, governance evidence

**Evidence:**

- Runbook menyebut baseline current-main/HEAD `5f3888c` (`docs/ops/exact-money-production-migration-runbook.md:3`, `:39`), bukan HEAD audit ini.
- Runbook menyatakan file EM-8 tidak ada (`docs/ops/exact-money-production-migration-runbook.md:48`), tetapi `src/db/exact-money-credit-policy-migration.ts` sekarang ada.
- Runbook menyatakan server memanggil `createServer(db)` tanpa backup dependencies (`docs/ops/exact-money-production-migration-runbook.md:51`), tetapi server sekarang memuat `loadProductionBackupOperatorDependencies` dan meneruskan `backupOperator` bila tersedia (`src/server/index.ts:24-34`).
- Runbook masih menyatakan EM-10 di luar scope window dan memerlukan approval terpisah (`docs/ops/exact-money-production-migration-runbook.md:17-27`), yang benar secara safety, tetapi tidak memberi executable current-state gate untuk wave yang sekarang sudah merged.

**Impact:** operator non-expert dapat melakukan STOP yang benar tetapi untuk alasan yang salah, atau lebih buruk, agent/operator dapat “menyesuaikan” langkah karena dokumen terlihat usang. Pada migration destruktif, runbook yang tidak current bukan evidence operasional yang dapat diandalkan.

**Rekomendasi executable:**

1. Regenerate/rebase runbook terhadap HEAD exact setelah schema renumbering selesai.
2. Tambahkan machine-generated current-capability matrix dari source/test truth, bukan manual prose yang cepat stale.
3. Pisahkan runbook EM-6→EM-9 dari runbook EM-10 dengan owner approval artifact dan blockers saat ini.

---

### R6-11 — LOW: performance verification gate flaky karena wall-clock bound sempit pada sample kecil

**Severity:** low
**Area:** verification reliability, operational regression signal

**Evidence:** `tests/accounting-performance.test.ts:61-72` menjalankan hanya lima iterasi lalu menghitung p95; dengan lima sample, p95 secara efektif adalah sample maksimum. Run pertama `npm run verify` gagal karena satu outlier `trial p95 290.5918ms > 250ms`, sedangkan run kedua lengkap tanpa perubahan kode pass 1482/1482.

**Repro reasoning:** satu scheduling/GC/CPU-noise outlier pada salah satu dari lima iterasi cukup membuat gate merah meskipun tidak ada regression kode. Ini mengurangi kepercayaan pada verify sebagai baseline migration gate.

**Rekomendasi executable:** pisahkan correctness verify dari perf smoke wall-clock atau buat perf gate lebih stabil: warmup, lebih banyak sample, percentile yang bukan max, retry budget yang terukur, atau threshold berbasis benchmark environment. Jangan menurunkan bound tanpa data profiling.

## 3. Hal yang dapat dibuktikan positif oleh tracing

1. **EM-10 dormant by default:** ordinary `applyMigrations` tidak menjalankan EM-10; v904 migration explicit dan hanya membuat control state dormant (`src/db/exact-money-em10-retirement.ts:479-489`; test `tests/exact-money-em10-retirement.test.ts:80-95`).
2. **Destructive execution memerlukan active EM-9 authority:** ada check active authority dan activation hash (`src/db/exact-money-em10-retirement.ts:303-308`, `:503-505`).
3. **In-process transaction shape EM-10 benar:** snapshot/copy/drop/rebuild/report/state update berada dalam satu explicit transaction (`src/db/exact-money-em10-retirement.ts:508-517`).
4. **JSON security baseline benar ditambahkan:** `writeJson` mengirim `nosniff`, no-store, referrer policy, CORP, permissions policy, dan CSP deny-by-default (`src/server/router.ts:303-312`) dan test membuktikan satu endpoint JSON (`tests/server-security-headers.test.ts:14-33`).
5. **Drill evidence lebih honest:** continuity tidak dipalsukan sebagai pass, melainkan `blocked_gap` (`tests/drill/drill-evidence.test.ts:340-355`).

Hal positif ini tidak mengubah verdict karena blockers di atas berada pada execution correctness dan evidence boundary.

## 4. Keputusan owner yang diperlukan

Owner harus memutuskan/menyetujui hal berikut sebelum wave ini boleh dianggap production-executable:

1. **NO-GO final migration** sampai schema numbering EM-8/EM-9/EM-10 diperbaiki dan integration test end-to-end lulus pada satu database.
2. **NO-GO EM-10 retirement** sampai exact-only runtime integration mencakup seluruh consumer operasional dan post-retirement smoke test nyata lulus.
3. Putuskan apakah `split_provenance` harus **dipertahankan permanen** atau boleh diretire hanya setelah archive canonical yang owner-approved; default rekomendasi: pertahankan.
4. Tolak bare-hash precondition model untuk destructive slices; owner harus mensyaratkan canonical byte-level artifacts + freshness/window/backup/installation binding untuk EM-8/EM-9/EM-10.
5. Setujui enforcement model quiet window: technical single-writer lock, bukan attestation naratif saja.
6. Putuskan transport production: overlay-only dengan interface allowlist, TLS native, atau reverse-proxy contract. Jangan menganggap security header patch menutup plaintext transport.
7. Tentukan apakah continuity `blocked_gap` adalah blocker absolut (rekomendasi: ya) atau residual risk yang diterima tertulis dan time-boxed.
8. Minta runbook diregenerasi pada HEAD final sebelum window apa pun.

## 5. Rekomendasi prioritas eksekusi

1. **P0:** perbaiki schema chain EM-8/EM-9/EM-10 dan tambahkan end-to-end integration test.
2. **P0:** blokir EM-10 sampai POS/read model exact-only dan provenance columns tidak hilang.
3. **P0:** implement canonical artifact validation untuk semua destructive/cutover slices; hapus kemampuan random hex pass.
4. **P1:** pindahkan semantic validation + rebuild plan EM-7 ke dalam write-exclusion transaction/epoch.
5. **P1:** tambahkan EM-10 file-backed crash/power-loss drill.
6. **P1:** perbaiki bind policy dengan semantic IP parser dan overlay interface allowlist.
7. **P2:** tutup TLS/proxy/cookie contract dan binary security-header parity.
8. **P2:** regenerate operator runbook dan hubungkan drill artifacts sebagai executable gates.
