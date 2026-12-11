# Adversarial review round 5 — 2026-12 travel-period batch

Lane: read-only adversarial review. Branch: `docs/adversarial-review-round5`.
Range reviewed: `3528382..5f3888c` (16 commits): R4 production-scale harness fixes, EM-7 immutable exact-money evidence rebuild, dan attachment backup artifact integration. Review ini statis/read-only terhadap diff, implementasi, test, dan dokumen desain. Saya tidak mengubah implementation files, tidak menjalankan migrasi produksi, dan tidak menyentuh `main`.

Batas verifikasi lane: saya mencoba `npm run typecheck -- --pretty false`, tetapi environment worktree ini tidak memiliki `tsc` ter-install (`'tsc' is not recognized`), jadi verdict di bawah adalah audit statik plus penelusuran test/evidence, bukan klaim suite hijau ulang.

## Ringkasan eksekutif

Batch ini berisi banyak pekerjaan defensif yang nyata: EM-7 memvalidasi staging hash, rebuild dalam transaksi, dan menolak reverse-SQL rollback; attachment artifact format memiliki canonical index, byte hash verification, exact-layout scan, scratch restore, serta retention all-or-nothing; scale harness sekarang benar-benar memukul endpoint protected backup dan beberapa write path operasional. Namun integrasi end-to-end masih belum sekuat klaim “integrated/complete”:

1. **Attachment backup belum terintegrasi pada jalur backup operasional sama sekali.** HTTP dan CLI tidak pernah mengoper `artifactProviders`, jadi backup nyata tetap `database_only`; provider hanya hidup di test/direct service call.
2. **Attachment external-byte backup tidak punya jalur portable/offsite yang sah.** Copy package yang memuat artifact plaintext selalu ditolak setelah scan, sehingga disaster-copy posture untuk attachment masih fail-closed tanpa replacement.
3. **EM-7 precondition D8 masih evidence-by-shape/self-attestation, bukan evidence-of-claim.** Hash artifact hanya divalidasi sebagai hex string; freshness dan binding artifact terhadap backup/window tidak dibuktikan.
4. **EM-7 mencampur fakta exact asli dan derivasi legacy tanpa provenance.** Final immutable row tidak dapat membedakan split exact v14 yang memang ada dari inferensi aljabar legacy; report column mapping juga memperkuat confusion ini.
5. **Restore drill attachment memang memvalidasi byte-level cukup kuat, tetapi evidence drill masih memuat klaim continuity yang tidak diuji.**
6. **Scale harness post-fix berhenti mengukur plaintext legacy backup dan mulai menulis lewat API, tetapi tetap lebih tepat disebut functional/read-scale rehearsal daripada production write-performance/backup-artifact evidence.**

## Skala severity

- **High**: kontrol tidak bekerja pada jalur nyata, evidence dapat berbohong, atau rollback/data-integrity posture tidak sesuai doctrine.
- **Medium**: mekanisme lokal kuat tetapi incomplete, misleading, atau belum membuktikan semantics yang diklaim.
- **Low**: gap residu/robustness yang tidak mengubah verdict utama.

---

## 1. EM-7 immutable exact-money evidence rebuild

### Finding E1 — High — D7/D8 precondition evidence hanya hex-shaped self-attestation; freshness/binding tidak dibuktikan

**Bukti:**

- `src/db/exact-money-em7-migration.ts:105-121` — setiap artifact precondition hanya harus memenuhi regex sha256 hex. Tidak ada artifact bytes/path/content yang dibaca, tidak ada hash yang dibandingkan dengan semantic snapshot aktual, stopped-process list, rehearsal output, continuity procedure, owner acceptance, atau integration lock.
- `src/db/exact-money-em7-migration.ts:110-115` — backup/drill gate hanya membaca row `backup_inventory.status/authenticity_status` dan `backup_verifications.result`. Tidak ada freshness window, timestamp/sequence binding, schema/app binding, atau pembuktian bahwa drill itu untuk backup fresh tepat sebelum destructive window.
- `docs/design/exact-money-em7-capability-report.md:40-48` mengakui artifact production belum ada, tetapi implementation tetap mempresentasikan interface sebagai enforcement precondition.

**Repro reasoning:** pada database yang sudah memenuhi EM-6 dan memiliki satu backup lama berstatus verified plus satu drill pass lama, caller dapat memberikan delapan hash hex acak untuk semantic snapshot, maintenance attestation, stopped process list, two-process rehearsal, continuity procedure, owner downtime acceptance, serial integration lock, dan EM-7 tetap melewati `validatePreconditions`. Tidak ada writer yang benar-benar harus berhenti dan tidak ada artifact yang harus ada. Ini bukan fail-closed terhadap D8; ini fail-closed hanya terhadap absent/invalid string shape.

**Rekomendasi:** pisahkan jujur antara “schema-shaped precondition interface” dan “validated execution evidence”. Sebelum destructive DDL, migration/operator harness harus membaca artifact canonical, memverifikasi hash byte-level, mengikat artifact ke installation/backup id/schema/created_at/window, memverifikasi backup fresh dan drill fresh untuk backup yang sama, serta membuktikan writer-stop/serial-lock artifact berasal dari execution window tersebut. Jika itu berada di luar migration library, report tidak boleh menyebut precondition “enforced”.

### Finding E2 — High — Exact split provenance tidak honest: derived legacy inference menjadi immutable fact tanpa marker, dan v14 exact facts tidak boleh diverge dari legacy

**Bukti:**

- `src/db/exact-money-em7-migration.ts:204-212` — bila split exact v14 null, `total_tendered_minor` diambil dari converted legacy `total_paid`, `change_minor` dari converted legacy `change_amount`, dan `total_financed_minor` diturunkan aljabar sebagai `total + change - tendered`.
- `src/db/exact-money-em7-migration.ts:212` — bila split exact v14 ada tetapi berbeda dari converted legacy tender/change, migration menolak. Dengan kata lain legacy REAL conversion tetap menjadi arbiter, padahal doctrine target mengatakan exact authority tidak boleh diturunkan dari legacy; v14 exact fields seharusnya menjadi evidence canonical yang dapat mengoreksi compatibility projection.
- `src/db/exact-money-em7-migration.ts:218-224` — exact hash tetap hanya atas `total`, `total_paid`, dan `change_amount`; ia tidak mengikat apakah split berasal dari v14 facts atau fallback derivation.
- `src/db/exact-money-em7-migration.ts:617` — report memetakan `total_paid -> total_tendered_minor`, tetapi tidak ada column report untuk `total_financed_minor`; nilai financing derived disajikan seolah hasil conversion langsung.
- `docs/design/exact-money-em7-capability-report.md:11` mengatakan fallback “validated rather than trusted blindly”. Validasi allocation reconciliation memang ada di `src/db/exact-money-em7-migration.ts:215-217`, tetapi validasi konsistensi tidak sama dengan provenance evidence.

**Repro reasoning:** untuk sale pre-v14 dengan allocation rows konsisten, formula memang dapat diselaraskan; namun final immutable row tidak menyimpan fakta bahwa `total_financed_minor` adalah inferensi dari tiga legacy numeric facts, bukan evidence split asli. Sebaliknya untuk sale v14 yang memiliki exact fields, bila exact canonical berbeda satu sen dari legacy REAL karena legacy adalah projection lossy/compat, EM-7 gagal daripada memilih exact authority. Hasilnya: derived data terlihat setara dengan observed exact data, sedangkan exact observed data tidak dapat menjadi authoritative bila legacy projection tidak cocok.

**Rekomendasi:** tambahkan provenance/extraction metadata per row atau per column-group (`existing_v14_exact`, `legacy_reconciled_inference`, `owner_corrected`) yang ikut di-hash dan dipertahankan di final evidence/report. Report column-level harus membedakan `total_paid_minor` compatibility conversion, `total_tendered_minor` observed/derived, `total_financed_minor` observed/derived, dan `change_minor` observed/derived. Bila v14 exact sudah canonical, conflict dengan legacy REAL harus menghasilkan owner decision/exception evidence, bukan otomatis menjadikan legacy sebagai arbiter.

### Finding E3 — Medium — Reconciliation financing hard-coded ke `customer_credit`, bukan channel semantics

**Bukti:**

- `src/db/exact-money-em7-migration.ts:184-186` — aggregate staging memperlakukan semua channel selain literal `customer_credit` sebagai monetary.
- `src/db/exact-money-em7-migration.ts:579` — invariant post-rebuild mengulang literal yang sama.
- Channel payment memiliki metadata `creates_receivable`/usable-credit/combination policy (`src/db/receivables-migration.ts:9-17`), tetapi EM-7 tidak membacanya atau meng-hash policy snapshot itu.

**Repro reasoning:** bila channel financing bertambah atau semantics channel berubah, migration tetap memakai literal legacy. Paling baik migration fail closed untuk data valid; lebih berbahaya, model classification yang dipakai untuk immutable canonical evidence tidak lagi sama dengan domain payment yang sebenarnya. Ini bukan eksploitasi hari ini karena writer sekarang juga masih hard-coded, tetapi sebagai rebuild immutable ia mengunci assumption tanpa evidence.

**Rekomendasi:** derive monetary/financing classification dari snapshot `payment_channels`/combination policy, hash metadata policy itu dalam precondition/report, dan tambahkan negative test untuk financing-channel non-default atau metadata mismatch.

### Finding E4 — Medium — Cash-session exact arithmetic hanya one-time migration gate, bukan invariant database untuk close berikutnya

**Bukti:**

- `src/db/exact-money-em7-migration.ts:326-329` — exact cash columns hanya nullable/non-negative; tidak ada CHECK arithmetic `counted - expected = difference` untuk closed rows.
- `src/db/exact-money-em7-migration.ts:425-444` — trigger mewajibkan exact fields non-null saat close dan melindungi opening evidence, tetapi tidak memvalidasi arithmetic.
- `src/db/exact-money-em7-migration.ts:580,591-595` — arithmetic existing rows memang divalidasi post-rebuild, tetapi hanya saat migration.

**Repro reasoning:** setelah commit, writer/bug/manual maintenance path yang dapat menjalankan open-to-close transition dapat menyimpan `expected=100`, `counted=100`, `difference=50` tanpa dilanggar constraint. Row itu lalu berada dalam tabel immutable exact evidence. Ini bukan data loss migration, tetapi memungkinkan evidence salah baru menjadi immutable.

**Rekomendasi:** tambahkan CHECK/trigger invariant untuk closed rows: exact expected/counted/difference non-null dan arithmetic cocok, plus negative test close inconsistent fail-closed.

### Positif EM-7 yang terverifikasi statik

- Rebuild plan dibuat sebelum destructive DDL; final rows di-hash ulang dan dibandingkan dengan plan (`src/db/exact-money-em7-migration.ts:467-529`).
- Failure pre-commit berada dalam migration transaction; dokumen menyatakan post-commit rollback adalah restore verified backup plus continuity/replay, bukan reverse SQL (`docs/design/exact-money-em7-capability-report.md:21,56`). Secara konsep ini sesuai D8.
- Id/ref/timestamp/idempotency/reversal lineage dipertahankan; immutable triggers direcreate; journal tidak direwrite menurut capability report.

### Verdict EM-7

**Partially accept sebagai lane-local capability; reject sebagai execution-ready D8 evidence.** Mechanics rebuild cukup kuat, tetapi precondition evidence belum membuktikan execution window dan provenance exact split belum jujur untuk immutable canonical evidence. Jangan eksekusi EM-7 atas nama D8 sebelum E1/E2 ditutup.

---
## 2. Attachment backup artifact integration

### Finding A1 — High — Provider tidak wired ke jalur backup operasional; backup produksi tetap database-only

**Bukti:**

- `src/server/http.ts:432-441` — `POST /api/backups` memanggil `createProtectedBackup` tanpa `artifactProviders`.
- `src/backup/cli.ts:124-130` — CLI `create` juga memanggil `createProtectedBackup` tanpa `artifactProviders`.
- `src/backup/protected-service.ts:287-294` — artifact collection hanya terjadi bila provider diberikan.
- `createAttachmentArtifactProvider` muncul di tests/direct service fixtures, tidak di server/CLI production path.

**Repro reasoning:** operator membuat backup lewat UI/API/CLI setelah integration “complete”. Karena tidak ada provider, coverage menjadi `database_only_no_external_bytes_claimed`; tidak ada `index.json`, tidak ada blob copy, dan drill tidak punya attachment bytes untuk divalidasi. Positive tests yang mem-pass provider eksplisit tidak membuktikan behavior product surface.

**Rekomendasi:** wire provider explicitly di server/CLI dengan source root/store fingerprint yang terverifikasi, atau ubah status menjadi “provider implemented, operational wiring blocked”. Tambahkan HTTP/CLI integration test yang membuktikan backup route nyata menghasilkan `database_plus_external_bytes` atau sengaja fail-closed saat provider/config hilang.

### Finding A2 — High — Tidak ada portable/offsite copy path untuk attachment bytes; copy yang konsisten tetap ditolak

**Bukti:**

- `src/backup/protected-service.ts:884-894` — copy package dengan posture `plaintext_internal_protected_root_only` selalu fail setelah scan karena plaintext artifact bukan encrypted portable payload.
- Copy/verify-copy plaintext lama retired di CLI, tetapi tidak ada encrypted artifact container pengganti yang aktif.
- Plan final notes mengakui posture ini disengaja; konsekuensinya disaster-copy attachment belum selesai.

**Repro reasoning:** buat backup direct dengan provider sehingga artifact coverage pass, lalu stage exact byte-perfect copy package. Verifier dapat membuktikan consistency internal, kemudian tetap mengembalikan fail. Tidak ada jalur owner-approved untuk membawa artifact bytes ke second media; restore setelah device loss kehilangan attachment evidence walau database payload encrypted portable.

**Rekomendasi:** implement encrypted portable artifact container/manifest extension sebelum production activation attachment, atau nyatakan attachment byte backup belum memenuhi disaster-copy doctrine dan tetap block activation. Jangan menganggap scan-internal-then-reject sebagai copy evidence.

### Finding A3 — High — Restore drill memvalidasi bytes, tetapi `continuityEnforcementResult='pass'` adalah fabricated evidence

**Bukti:**

- `src/backup/restore-drill.ts:243-245` — continuity result di-hardcode `pass` tanpa menjalankan continuity gate, prepare incarnation, sensitive-operation denial, smoke-test correlation, atau negative continuity case.
- `insertEvidence` (`src/backup/restore-drill.ts:39-78`) menyimpan hasil ini sebagai drill evidence.

**Repro reasoning:** drill happy path apa pun menghasilkan row yang mengatakan continuity enforcement pass walau kontrol itu tidak dieksekusi. Auditor dapat mengira continuity activation posture sudah terbukti padahal drill hanya membuktikan scratch restore/integrity/artifact path.

**Rekomendasi:** ubah default menjadi `not_run`/`blocked` sampai ada uji continuity nyata, atau implement negative continuity proof dalam drill. Jangan menulis pass untuk kontrol yang tidak dieksekusi.

### Finding A4 — Medium — Byte-level drill kuat, tetapi tombstone/quarantine semantics baru dibuktikan pada metadata/placement, bukan behavior attachment store hasil restore

**Bukti positif:**

- Extractor mencakup semua blob rows active/quarantined termasuk blob yang hanya direferensikan tombstoned attachment, dengan metadata cross-check (`src/backup/attachment-artifact-index.ts`).
- Drill mem-pass `scratchSnapshotPath` dan manifest expectations (`src/backup/restore-drill.ts:204-217`); `restoreToScratch` memverifikasi package, membandingkan index scratch SQLite, menulis active bytes canonical dan quarantined bytes opaque, lalu reread-verify (`src/backup/attachment-artifact-restore.ts:432-459`).

**Gap:** drill tidak membuka scratch root lewat storage/service adapter untuk membuktikan active byte readable, quarantined byte tetap denied tetapi discoverable by controlled hash scan, tombstoned access policy tidak berubah, dan `orphans`/`incoming` tidak tercampur. Quarantined file ditulis random (`src/backup/attachment-artifact-restore.ts:421-438`), tetapi drill hanya tahu file yang baru ditulisnya sendiri; ia tidak membuktikan resolver/investigator dapat menemukannya lagi di scratch store.

**Repro reasoning:** kesalahan layout/placement kecil dapat lolos sebagian assertions karena test memeriksa file yang baru ditulis dan hash, bukan behavior service-level terhadap store hasil restore. Metadata DB memang cocok, tetapi “semantics survive backup/restore” belum end-to-end.

**Rekomendasi:** setelah scratch restore, buka scratch attachment root melalui storage/service read-only adapter dan buktikan active canonical resolve+hash, quarantined discovery by hash, tombstone access semantics, dan exclusion orphan/incoming.

### Finding A5 — Medium — Crash/kill saat create dapat meninggalkan artifact orphan/partial tree yang tidak ter-reconcile

**Bukti:**

- Artifact root final langsung dipakai sebelum manifest/inventory commit (`src/backup/protected-service.ts:273-293`).
- Cleanup hanya di `catch` (`src/backup/protected-service.ts:439-441`), sehingga tidak menangani process crash/kill/power loss.
- Tidak ada startup reconciliation/pending-create marker untuk membedakan partial artifact tree orphan dari package valid.

**Repro reasoning:** kill process setelah beberapa blob ter-hardlink tetapi sebelum inventory transaction commit. `<backupId>.artifacts` partial tetap ada tanpa row inventory/custody/manifest final. Operator tidak dapat membedakan partial attack artifact, incomplete backup, atau evidence yang perlu investigasi.

**Rekomendasi:** buat package di deterministic pending/staging directory, tulis pending marker, finalize atomically sebisa filesystem memungkinkan, dan tambahkan startup/operator reconciliation untuk pending/orphan package artifacts tanpa menghapus unknown evidence.

### Verdict attachment backup

**Partially accept untuk local artifact mechanics; reject sebagai integrated backup capability.** Canonical index, exact-layout verification, copy reread, scratch byte validation, tombstone inclusion, quarantined opaque evidence, dan all-or-nothing retention adalah fondasi kuat. Tetapi jalur operasional tidak memakai provider, portable copy tidak ada, drill memuat continuity pass palsu, dan crash-scatter belum tertangani. Status “attachment backup integration complete” belum jujur.

---
## 3. R4 production-scale harness post-fix

### Finding R1 — High — Backup metric masih bukan full protected backup artifact metric

**Bukti:**

- `scripts/scale/rehearse-production-scale.ts:681-701` — harness memang memukul `/api/backups`, verify, dan drill protected v2.
- `scripts/scale/rehearse-production-scale.ts:712-715` — report `bytes`/`sha256` tetap plaintext `snapshotBytes`/`snapshotSha256`, bukan encrypted payload bytes/hash, complete package bytes, manifest hash, artifact coverage, atau artifact byte total.
- Karena server tidak wiring attachment provider (A1), backup yang diukur database-only; harness juga tidak men-seed attachment store/bytes.

**Repro reasoning:** pada dataset 100k sales, report dapat menunjukkan backup duration pass dan `formatVersion=2` meskipun attachment byte copying, artifact verification, artifact custody, encrypted portable copy, dan package retention tidak diukur. Ini lebih baik daripada plaintext metric round 4, tetapi masih bukan production backup end-to-end untuk sistem dengan external attachment evidence.

**Rekomendasi:** report payload/package/artifact size+hash+coverage; seed attachment fixtures; wire operational provider; ukur create/verify/drill/copy/retention sesuai capability aktif; fail threshold evaluation bila coverage seharusnya `database_plus_external_bytes` tetapi bukan.

### Finding R2 — Medium — Write rehearsal membuktikan functionality, bukan performance write-path pada scale

**Bukti:**

- `scripts/scale/rehearse-production-scale.ts:437-515` dan blok write berikutnya — sebagian besar operation hanya satu request; p50/p95/min/max dihitung dari sample berukuran satu.
- `scripts/scale/rehearse-production-scale.ts:157-172` — `expectedRejections` dihitung sebagai `results.length - successes`, jadi label “expected” hanya complement status, bukan expectation independen.
- Tidak ada threshold per write operation; test hanya memeriksa operation ada dan duration > 0 (`tests/scale/production-scale-rehearsal-harness.test.ts:52-77`).
- `Promise.all` transfer batch adalah API concurrency smoke, tetapi SQLite write pada satu server process tetap terserialize; ia tidak membuktikan multi-process lock/throughput behavior.

**Repro reasoning:** exact sale 200 ms atau 2 s sama-sama dapat dicatat tanpa failure karena tidak ada threshold/write latency budget. Statistik p95 satu sample memberi kesan rigor yang tidak ada. Concurrent transfer dapat pass karena request queueing, bukan karena contention behavior production benar.

**Rekomendasi:** pisahkan `functionalWriteProofs` dan `writePerformanceBenchmarks`. Performance harus memakai repeated iterations, warm-up, percentile meaningful, threshold, dan skenario concurrency sesuai deployment. Correctness proof harus mendeklarasikan expected status/rejection sebelum call dan assert no-partial-write.

### Finding R3 — Medium — Dataset digest lebih semantic, tetapi coverage tidak lengkap dan tidak dipakai sebagai post-write invariant

**Bukti:**

- `scripts/scale/seed-production-scale.ts:148` — digest mencakup tabel operational/business inti seperti items, customers, sales, payments, movements, receivables, journals, opname, adjustments.
- Digest tidak mencakup attachment metadata/bytes, backup inventory/protection/custody, audit events, approval artifacts, auth/session/device state, payment channel/bank/location configuration, refund/return tables, dan evidence/security tables lain.
- Harness memakai digest hanya sebagai `seed.datasetHash`; tidak ada post-write recompute/compare invariant atau expected delta proof.

**Repro reasoning:** bug write path yang merusak audit/approval/backup custody/attachment metadata dapat terjadi selama rehearsal tanpa mengubah digest yang dilaporkan. Digest deterministic seed berguna, tetapi bukan semantic proof dataset aplikasi keseluruhan.

**Rekomendasi:** dokumentasikan digest sebagai subset seed, perluas coverage atau buat digest per domain, serta tambahkan post-write expected-delta assertions untuk rows yang sengaja ditulis dan no-op digest untuk domain yang harus tidak berubah.

### Verdict scale harness

**Improved tetapi masih self-deceiving bila dibaca sebagai production-scale proof.** Perbaikan R4 nyata: backup sekarang protected v2 melalui endpoint dan write path tidak lagi nol. Namun harness paling jujur disebut read/query benchmark + functional write smoke + protected database-only backup smoke, bukan production write-performance atau full backup artifact evidence.

---

## 4. Cross-cutting doctrine consistency

### Reversal-only / destructive behavior

- EM-7 secara fisik drop/recreate financial tables, tetapi dalam explicit owner-triggered migration lane dengan preservation/hash validation; ini tidak sama dengan runtime update/delete business evidence. Trigger immutable direcreate. Namun karena precondition/provenance issues, destructive slice belum boleh dieksekusi atas nama doctrine.
- Attachment backup retention menghapus backup package bytes hanya setelah terminal custody evidence dan capability owner-only; ini bukan deletion attachment source/business rows. Desain evidence-first konsisten, walaupun crash orphan A5 perlu ditutup.
- Tidak terlihat path runtime baru yang update/delete posted movements/sale/payment sebagai koreksi bisnis; reversal-only tidak dilanggar langsung oleh batch ini.

### Fail-closed posture

- Attachment artifact validation banyak yang fail-closed dengan benar: malformed metadata, hash/size mismatch, unexpected entries, plaintext portable copy, dan interface-only coverage tidak dipromosikan menjadi pass.
- EM-7 fail-closed untuk staging mismatch, missing EM-6 hash-lock, rejected rows, invariant violation, dan rollback pre-commit. Tetapi precondition execution evidence tidak fail-closed terhadap artifact palsu/absen karena artifact tidak dibaca.
- Mekanisme yang fail-closed tanpa path sukses sah — terutama portable artifact copy — harus diperlakukan sebagai blocker activation, bukan compliance selesai.

### Evidence-of-claim discipline

Tiga klaim evidence paling berbahaya:

1. EM-7 “precondition evidence enforced” padahal hanya hex shape + DB status rows (E1).
2. Drill `continuityEnforcementResult='pass'` tanpa test (A3).
3. “Attachment backup integration complete” padahal operational create paths tidak mengintegrasikannya (A1).

Sebaliknya, klaim byte-level artifact scan/restore relatif jujur: manifest-bound expectations, canonical parse, exact file layout, per-byte SHA-256/size, scratch no-overwrite writes, dan scratch SQLite index comparison semuanya ada.

---

## Verdict akhir

**Overall verdict: REJECT sebagai batch yang siap dianggap integrated/production-evidence; ACCEPT terbatas sebagai foundational capability dengan blocker eksplisit.**

- **EM-7:** partially accept mechanics, reject execution readiness (E1/E2 high).
- **Attachment backup:** reject integration completeness (A1/A2 high); byte mechanics promising tetapi belum operational/disaster-capable.
- **Scale harness:** accept improvement, reject interpretation sebagai production-scale write/backup proof (R1 high, R2/R3 medium).
- **Doctrine cross-cutting:** reversal-only tidak dilanggar langsung, fail-closed banyak mengarah benar, tetapi evidence-of-claim masih belum disiplin pada tiga titik penting.

Prioritas sebelum batch ini dijadikan dasar lane berikutnya:

1. Wire attachment artifact provider ke HTTP/CLI atau ubah status integration menjadi blocked/not operational.
2. Tutup portable encrypted artifact copy path sebelum activation attachment.
3. Ubah drill continuity default ke `not_run`/`blocked` atau implement uji nyata.
4. Bangun execution-window evidence binder untuk EM-7 dan provenance/extraction metadata untuk exact split facts.
5. Re-label/rework scale harness agar report memisahkan functional proof dari performance evidence dan memasukkan artifact coverage penuh.
