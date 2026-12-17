# Adversarial design review — archive boundary manifest dan opening baselines

- Lane: `audit-archive-boundary-adversarial`
- Base commit yang direview: `c533034fd5af70630ea547f0a8aa3ba9edc59905`
- Target review: `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` dan `lane-prompts/post-migration/20-archive-boundary-baseline.md`
- Jenis review: adversarial design review, tanpa implementasi
- Freeze compliance: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`
- Notasi: `design:<line>` merujuk ke target design; `lane-20:<line>` ke lane prompt 20; `cf:<line>` ke `docs/ops/copy-forward-engine-design-2026-12.md`; `bridge:<line>` ke `docs/ops/federated-reporting-bridge-design-2026-12.md`; `r2:<line>` ke `docs/ops/pre-migration-program-r2-2026-12.md`

## 0. Verdict utama

**NO-GO / FATAL sebagai kontrak implementasi.**

Arah desain benar: satu frozen snapshot, exactly-once partition, baseline genesis bukan transaksi palsu, recompute sebelum signature, artifact content-addressed, open state tanpa batas umur, dan fail-closed negative tests. Hardening R21, copy-forward engine, dan federated bridge juga sudah berisi sebagian jawaban teknis yang dibutuhkan.

Masalah fatalnya adalah **boundary/baseline contract tidak terintegrasi exact dengan jawaban-jawaban itu**. Beberapa bagian target design bertentangan langsung dengan WS-03d/WS-03e, beberapa contract penting hanya ada di dokumen lain yang tidak wajib dibaca Lane 20, dan beberapa lifecycle hash-chain/trust/rollback memang belum mempunyai protokol yang mungkin secara temporal. Jika dua implementer mengikuti dokumen apa adanya, mereka dapat menghasilkan partition universe, baseline cost state, chain, dan acceptance production yang berbeda tetapi sama-sama mengklaim `v1`.

Fatal di sini berarti: implementasi yang mengikuti dokumen saat ini dapat menghasilkan evidence cryptographically valid tetapi semantically salah/ambiguous, atau acceptance yang diminta tidak dapat direcompute independently. Semua fatal finding memiliki required amendment.

| ID | Temuan fatal | Area |
|---|---|---|
| F-01 | Ownership partition/closure circular antara WS-03b/c dan WS-03d; tidak ada satu registry authoritative | canonical partition function |
| F-02 | Universe `ingestionKey <= finalHighwater` bertentangan dengan generalized membership boundary WS-03d | highwater/completeness/collation |
| F-03 | `businessDateInterpretation` belum executable; timestamp bisnis HEAD heterogen dan bridge hanya menyelesaikan reporting, bukan classifier | timezone/calendar |
| F-04 | Row digest/typed-value canonicalization belum mempunyai satu byte contract; BIGINT/NULL/REAL/TEXT/BLOB dan ordering tidak dapat direcompute unik | canonical serialization/null |
| F-05 | Inventory baseline `costSumMinor` per `(item,location)` bertentangan/tidak sinkron dengan company-wide exact cost state dan numerator/denominator contract WS-03d/e | opening inventory baseline |
| F-06 | Accounting/clearing/receivable baseline belum mempunyai schema dimensional dan temporal yang selaras dengan journal/reporting/lineage HEAD | opening accounting baseline |
| F-07 | Fraud closure tidak membuktikan equivalence scanner/rules; input scanner dan rolling 30-day windows lebih luas daripada payment/allocation lineage | fraud/open-state |
| F-08 | Hash-chain temporal impossible/ambiguous karena schema/chain mencampur hash yang belum ada sebelum cutover; optional absence dan signing phase tidak terdefinisi | hash-chain EM6/EM7/post-cutover |
| F-09 | Trust/custody/key lifecycle yang sudah ada tidak di-bind ke boundary authority; witness/approval belum recomputeable dan fork/rotation semantics hilang | signature/trust anchor |
| F-10 | Replay/rollback/clone/fork tidak punya branch/incarnation/fork-choice protocol; policy hanya reference string | replay/rollback/tamper |
| F-11 | Freeze/closeout tidak membuktikan archive rows == declared universe; write sesudah highwater dapat tersegel di luar classification | immutable archive/freeze |
| F-12 | `federatedBridgeDigest` optional padahal reporting bridge adalah correctness gate production | reporting bridge dependence |
| F-13 | EM6 streaming metadata opsional di schema tetapi missing fail-closed di tests; compatibility modes tidak terdefinisi | EM6 dependency |
| F-14 | Schema identity integer-only tidak cukup untuk membuktikan DDL/trigger/migration path; evidence hash WS-03d belum di-bind ke manifest | schema/version migration |

Temuan nonfatal tetapi wajib diamendemen ada di section 5. Yang paling penting: scale/memory controls sebenarnya sudah ada di WS-03d/e tetapi tidak diwarisi eksplisit oleh Lane 20, negative-test matrix belum mencakup serangan fork/timezone/collation/cost continuation, dan penempatan lane `post-migration` membingungkan sequencing pre-migration.

## 1. Scope dan validasi anchor HEAD

Review ini membaca target design, Lane 20, hardening R21, program R2, desain copy-forward WS-03d, dan federated bridge WS-03e. Beberapa fakta HEAD yang mengikat analisis:

1. `movements.id` integer sedangkan `sale_documents.ref_id` TEXT primary key; timestamps operational memakai UTC SQLite (`src/db/schema.ts:60-78`, `:188-208`). Cash session adalah interval state (`:171-187`), bukan satu timestamp. Beberapa text keys memakai `COLLATE NOCASE` (`:152-155`, `:225-228`).
2. Journal entries punya `document_date` date-only dan `posted_at` timestamp (`src/db/accounting-migration.ts:62-89`); journal lines membawa dimensi counterparty/location/origin/item/channel/bank/cash-session/source-line/transfer/tax/metadata (`:89-115`).
3. Receivable payment membedakan `received_at` dan `recorded_at` (`src/db/receivables-migration.ts:62-94`); tenders/allocations memakai composite primary key `(payment_document_id,line_no)` plus unique `id` (`:99-129`).
4. Canonical JSON approval menolak bigint dan berbudget 64 KiB (`src/lib/canonical-json.ts:4-16`, `:27-33`); EM6 menulis bigint sebagai JSON decimal string (`src/db/exact-money-conversion.ts:112-130`); semantic snapshot menulis bigint sebagai object `{"bigint":"..."}` dan scan `ORDER BY rowid` (`src/lib/exact-money-semantic-snapshot.ts:22-35`, `:70-80`).
5. Cost authority HEAD adalah company-wide per item: `exactAverageCost` dan `companyMovingAverageCostMinor` membaca movements satu item tanpa filter lokasi (`src/posting.ts:464-491`, `src/accounting/read-models.ts:936-947`). Opname highwater juga item-wide (`src/opname/stock.ts:138-153`).
6. Fraud scanner membaca cash sessions, sale evidence, movements, sale docs, audit events, returns/lines, refund allocations, dan repayment claims (`src/fraud/scanner.ts:128-178`). Fraud aggregation memakai rolling 30 hari (`src/fraud/aggregation-rules.ts:68-76`, `:113-120`).
7. Copy-forward sudah mengakui highwater tidak cukup untuk TEXT PK dan mutable tables (`cf:64-73`), mempunyai closure rules/table classification 111 tabel (`cf:139-231`), memory/disk bounds (`cf:552-590`), serta rollback restore-only (`cf:627-649`). Federated bridge sudah mengakui boundary day, exactly-once row identity, exact cost continuation, dan streaming performance (`bridge:86-107`, `:188-232`, `:399-455`). Karena itu review ini tidak menilai program seolah jawaban itu tidak ada; masalahnya adalah target boundary/baseline belum mengintegrasikannya menjadi satu kontrak authoritative.

## 2. Temuan fatal

### F-01 — Fatal: ownership partition/closure circular; tidak ada satu registry authoritative

**Evidence.** Target design menyatakan satu canonical partition function v1 dengan input minimal row canonical (`design:51-63`) dan menjadikannya milik WS-03b/c. Copy-forward menyatakan hal yang sama (`cf:28`, `:698`), tetapi WS-03d sendiri juga mendefinisikan seed/closure fixpoint, `partition_exactly_once()`, selection rules kanonik, reverse/live-state closure, dan exhaustive table classification (`cf:100-231`). Lane 20 tidak mewajibkan membaca copy-forward design (`lane-20:7-10`).

Ini circular: WS-03d “mengkonsumsi” output partition oracle, tetapi closure/selection yang menentukan row facts dan economic effects dirancang di WS-03d. Jika implementer Lane 20 membuat oracle tanpa table registry WS-03d, oracle tidak executable pada schema nyata. Jika implementer WS-03d membuat closure sendiri, ada dua partition authorities yang dapat drift.

**Failure mode.** Dua implementasi sama-sama menghasilkan counts/digests internally consistent tetapi berbeda untuk receivable pre-cutoff allocation, fraud evidence, attachments, atau mutable masters. Manifest tetap signed karena verifier hanya recompute menurut registry yang sama dengan generator, bukan registry canonical yang disepakati.

**Required amendment.** Buat **canonical partition/closure registry v1** sebagai artifact versioned tunggal yang dipakai WS-03b/c, WS-03d, dan projection bridge. Registry machine-checkable per table: row identity, boundary kind, temporal fields, mutation class, open-state predicate, closure edges, economic-effect rule, copy class, quarantine behavior, conservation account, dan reporting owner. Pisahkan dengan tegas: partition oracle pure function vs copy planner yang memakai outputnya. Hash registry ke boundary manifest dan `_cf_session`; Lane 20 dan WS-03d wajib fail bila versi/hash tidak sama.

---

### F-02 — Fatal: universe highwater target bertentangan dengan generalized boundary WS-03d

**Evidence.** Target design menulis completeness atas universe `ingestionKey <= finalHighwater` (`design:63-70`) dan snapshot per-table hanya menyebut `rowIdColumn/ingestionKey`, low/final highwater, count/digest, ordering (`design:38-49`). WS-03d secara eksplisit menyatakan highwater tidak boleh hanya `MAX(id)`: integer monotonic boleh integer highwater; TEXT primary key harus memakai membership boundary count+digest key set; mutable masters full refresh/reconcile; TEXT id tidak boleh dianggap monotonic (`cf:64-73`).

Ini bukan perbedaan wording. Universe `<=H` tidak terdefinisi atau salah untuk:

- `sale_documents.ref_id` TEXT (`src/db/schema.ts:188-199`);
- journal/receivable/return/approval/attachment TEXT ids;
- composite primary key `(payment_document_id,line_no)` pada tenders/allocations (`src/db/receivables-migration.ts:99-129`);
- mutable master/current-state rows yang di-update atau delete;
- collation-sensitive text comparison dan SQLite type affinity.

**Failure mode.** Row baru dengan TEXT key lexicographically lebih kecil dapat berada dalam archive tetapi di luar universe yang dihitung verifier. Atau implementer memakai hidden rowid, implementer lain memakai logical TEXT id; keduanya menghasilkan count/digest berbeda. Completeness invariant tidak lagi mathematically valid.

**Required amendment.** Ganti contract universe dengan generalized typed boundary union, selaras `cf:64-73` tetapi lebih exact: `INTEGER_HIGHWATER`, `MEMBERSHIP_DIGEST`, `MUTABLE_FULL_REFRESH`, atau tuple/composite boundary. Untuk setiap bentuk definisikan typed canonical encoding, ordering/collation, null handling, count/digest algorithm, proof monotonicity bila integer highwater dipakai, dan relationship terhadap archive row universe. Boundary manifest schema harus menyimpan variant per table, bukan field generic ambiguous.

---

### F-03 — Fatal: temporal classifier belum executable meskipun bridge punya boundary-day rules

**Evidence.** Target design memilih exact UTC `T0` inclusive (`design:11-16`) dan menyimpan `businessTimezone`/`businessDateInterpretation` (`design:38-46`, `:83-84`), tetapi tidak mendefinisikan grammar atau per-table derivation. Bridge mendefinisikan `B0` dan conservative boundary day untuk reporting (`bridge:88-107`, `:164-232`), tetapi itu visibility reporting, bukan classifier migration.

HEAD heterogen:

- operational timestamps SQLite UTC (`src/db/schema.ts:68`, `:176`, `:198`);
- accounting sale posting memakai UTC date (`src/accounting/sale-posting.ts:219`);
- opname document period memakai host-local date (`src/opname/primitives.ts:200-215`);
- kartu stok HEAD memfilter `createdAt.slice(0,10)` UTC-string menurut bridge evidence (`bridge:52-57`);
- fraud report memakai `date(sd.created_at)` SQLite/UTC (`src/fraud/digest.ts:62`, `src/fraud/noncash-report.ts:39`).

Tidak ada jawaban unik untuk `document_date` vs `posted_at`, `received_at` vs `recorded_at`, cash session open/close interval, malformed date-only, postdated/backdated rows, atau host timezone saat freeze.

**Failure mode.** Sale pada `2026-12-31T17:30:00Z` adalah UTC 31 Desember tetapi Asia/Jakarta 1 Januari. Satu implementasi memakai UTC date, satu memakai Asia/Jakarta, satu memakai ingestion timestamp; partisi berubah. “14 hari kalender” juga bukan instant UTC sampai owner/date compiler ditetapkan.

**Required amendment.** Tambahkan timezone/cutoff compiler v1: business policy → exact UTC `T0`; IANA timezone/version; `B0` derivation; per-table authoritative temporal field precedence; treatment date-only, missing/null, malformed, future/postdated/backdated, interval state, exact-`T0`; host timezone independence. Bridge dan classifier harus memakai compiled boundary yang sama, dengan compatibility delta UTC-date lama dicatat eksplisit.

---

### F-04 — Fatal: canonical digest/typed-value contract belum recomputeable unik

**Evidence.** Target memperkenalkan `archive-cutoff-row-digest-v1` tetapi tidak menuliskan row encoding byte-level. Design memang menulis aturan canonical JSON untuk key ordering, undefined, arrays, bigint decimal string, finite numbers, dan escaping (`design:20-32`); itu cukup sebagai arah untuk JSON manifest, tetapi bukan typed SQLite row/tuple encoding. Copy-forward menuntut canonical row hash type-stable untuk INTEGER/BigInt, REAL legacy, TEXT, NULL, BLOB (`cf:523-548`), tetapi juga tidak memberi encoding exact. HEAD memiliki tiga representasi berbeda:

1. approval `canonicalJson` menolak bigint (`src/lib/canonical-json.ts:14-16`);
2. EM6 bigint sebagai JSON decimal string (`src/db/exact-money-conversion.ts:118`);
3. semantic snapshot bigint sebagai object wrapper dan row order `rowid` (`src/lib/exact-money-semantic-snapshot.ts:22-35`, `:70-80`).

Perbedaan encoding boleh saja ada bila setiap artifact punya label eksplisit. Masalahnya boundary manifest tidak menyebut label/version untuk semantic snapshot checksum, source row digest, baseline row hash, partition digest, atau bagaimana typed highwater/key dan NULL direpresentasikan. SQL collation ordering juga berbeda dari UTF-16 JSON key ordering.

**Failure mode.** Independent verifier memilih semantic-snapshot encoding, generator memilih EM6 encoding, dan copy-forward verifier memilih encoding ketiga. Semua “canonical” tetapi digest berbeda. Untuk NULL/absent optional fields, REAL legacy, bigint negative/max int64, BLOB, dan TEXT collation, tidak ada golden bytes yang mengunci behavior.

**Required amendment.** Tulis canonicalization suite v1 per artifact class: manifest JSON, SQLite row value/row digest, semantic snapshot reference, baseline rows, partition aggregates, chain binary input, dan typed boundary keys. Definisikan null/undefined/absent, bigint, REAL legacy finite/nonfinite, TEXT bytes/Unicode/no-normalization, BLOB, ordering/collation, raw32 vs hex, domain separation, budget, duplicate-key handling, dan trailing newline. Beri golden vectors lintas implementasi.

---

### F-05 — Fatal: inventory baseline cross-contract tidak sinkron dengan cost authority exact

**Evidence.** Target baseline per `(itemId,locationId)` berisi `qtyScaled,costedQtyScaled,costSumMinor,movingAverageStateHash` dan menyebut replay moving-average exact (`design:155-178`). Tetapi:

- HEAD cost authority company-wide per item, bukan per-location (`src/posting.ts:464-491`, `src/accounting/read-models.ts:936-947`);
- WS-03d conservation menyebut opening moving-average **numerator/denominator** plus hot costed movements (`cf:533-541`);
- bridge menyebut projection menyimpan **per-item company cost state plus per-location quantity/value decomposition** (`bridge:113-125`) dan continuation memakai `qtyUnits,costedQtyUnits,costSumMinorUnits`, bukan rounded unit cost (`bridge:282-291`, `:437-441`).

Dengan kata lain, ecosystem sudah tahu jawaban yang benar: state harus exact numerator/denominator-like dan memisahkan company cost authority dari decomposition lokasi. Target baseline tidak menyatakannya. `costSumMinor` bahkan ambigu: di exact path HEAD accumulator adalah `qtyUnits * unitCostMinor`, bukan saldo “minor” biasa (`src/posting.ts:480-491`).

**Failure mode.** Implementer menyimpan rounded moving average atau state per-location; implementer lain menyimpan numerator/denominator company-wide. Keduanya reconcile qty/value awal pada fixture sederhana tetapi diverge setelah sale/adjustment pertama pasca-cutover. Ini persis serangan continuation, bukan sekadar pembulatan presentasi.

**Required amendment.** Owner/architecture harus memutuskan satu cost semantics v1: company-wide cost authority dengan per-location quantity/value decomposition, atau per-location cost authority sebagai perubahan semantik yang disetujui eksplisit. Schema baseline harus memakai exact units dan state variables yang sama di WS-03b/c/d/e, termasuk treatment transfer, sale outbound cost, reversal, adjustment, unvalued stock, negative/depleted denominator, dan tie ordering. Tambahkan oracle continuation 1/100 post-cutover movements, bukan hanya reconcile pada `T0`.

---

### F-06 — Fatal: accounting/clearing/receivable baseline belum dimensional/temporal exact

**Evidence.** Target menyebut opening debit/credit/balance “per akun/dimensi lokasi”, clearing unresolved lots, dan receivable open positions/allocation lineage/credit state (`design:180-184`). Lane menambah “per dimension” tetapi tetap tidak mendefinisikan dimension vector (`lane-20:38-44`). HEAD journal lines mempunyai dimensi jauh lebih luas daripada lokasi (`src/db/accounting-migration.ts:89-115`). Bridge mensyaratkan clearing baseline lots per `(location,channel,bank)` lengkap tanggal/remaining/source digest (`bridge:275-281`) dan financial facts reporting membawa counterparty/item/channel/bank/cash session (`bridge:113-125`). Copy-forward mewajibkan full allocation/cancellation lineage historis untuk receivable selected (`cf:155-165`).

Temporal authority juga belum ada: journal `document_date` vs `posted_at`, payment `received_at` vs `recorded_at`, reversal/cancellation created time, dan postdated/backdated rows belum dipetakan ke baseline `T0`.

**Failure mode.** Baseline per account/location dapat balance secara debit/credit tetapi tidak dapat melanjutkan clearing aging FIFO, reversal/document detail, counterparty/channel/bank reporting, atau audit drill-down. Open receivable dapat tampak benar net outstanding tetapi salah allocation lineage/historical aging.

**Required amendment.** Definisikan baseline schema v1 per domain: GL opening dimension vector; unresolved clearing lot table; receivable document/payment/allocation/cancellation lineage; credit policy/hold/evaluation state; source row set/highwater/digest; temporal predicate; continuation behavior; dan conservation equations. Dimension vector harus berasal dari posting/reporting requirements HEAD dan bridge, bukan agregasi ad hoc.

---

### F-07 — Fatal: fraud/open-state closure tidak membuktikan rule equivalence

**Evidence.** Target menaruh `fraudPaymentInputDigest` dan lineage payment/allocation (`design:186-192`). Copy-forward memilih `fraud_*` current/unresolved/lineage terhadap selected rows (`cf:168-171`) dan derived fraud checkpoints di-clamp ke boundary (`cf:213-219`). Tetapi scanner HEAD membaca lebih luas: cash sessions, sale line/payment evidence, movements, sale docs, audit, returns, refund allocations/claims (`src/fraud/scanner.ts:128-178`). Rolling cumulative cash divergence memakai 30 hari (`src/fraud/aggregation-rules.ts:68-76`, `:113-120`), lebih panjang daripada hot cutoff 14 hari.

Tidak ada proof bahwa rows pre-`T0` yang dibutuhkan untuk future detection ikut `REFERENCE_COPY`/`BASELINE_EFFECT`, atau bahwa scanner pasca-cutover difederasikan ke archive/projection. Fraud checkpoints juga tidak boleh dimajukan melewati evidence yang benar-benar ada, tetapi target tidak menyimpan fraud highwater per input table selain satu digest payment.

**Failure mode.** Pola cash variance mulai sebelum cutoff tidak terdeteksi setelah cutover karena rows hari 15–30 tidak ada di hot DB dan scanner tidak membaca archive. Atau checkpoint dimajukan seolah scan sudah mencakup evidence yang tidak di-copy, menyebabkan missed detection permanen.

**Required amendment.** Buat fraud closure registry per rule family: input tables, rolling window, highwater/checkpoint semantics, dedup keys, active policy/review/quarantine lineage, unresolved findings, evidence rows yang harus hot/reference/archive-federated. Manifest harus memuat fraud input highwater/digest per table dan fixture harus membuktikan scan post-cutover+federation equivalent dengan scan full-history untuk window relevan.

---

### F-08 — Fatal: hash-chain circular/temporal impossible

**Evidence.** Manifest root dapat memuat `exactGenesisAuditEventHash?` dan `firstPostCutoverEvidenceHash?` (`design:95-100`). Rumus chain memakai keduanya dalam `chain2/chain3` (`design:208-218`). Lane 20 menginstruksikan satu chain archive→seal→manifest→genesis→EM6/EM7→post-cutover (`lane-20:18-20`, `:70-76`).

Desain tidak menyatakan signing/authority phase. Ada tiga tanduk yang sama-sama tidak acceptable:

1. Bila manifest dimaksudkan sebagai authority pre-cutover — urutan chain memang menaruh boundary manifest sebelum exact genesis — maka `exactGenesisAuditEventHash` dan `firstPostCutoverEvidenceHash` belum ada secara temporal.
2. Bila manifest baru disigning setelah genesis/post-cutover evidence ada, ia tidak lagi menjadi authority yang menyetujui dan mengikat copy-forward/genesis sebelum irreversible cutover; owner hanya menandatangani fakta setelah kejadian.
3. Bila fields dikosongkan lalu diisi melalui artifact/manifest kedua, tidak ada amendment linkage, version transition, atau fork-selection rule yang membedakan kelanjutan sah dari manifest kompetitor.

Optional fields juga tidak mempunyai binary absence encoding. Rumus `raw32(...)` mengasumsikan digest ada; tidak ada presence bitmap/tag/length untuk field optional. Ordering chain juga mencampur EM6/EM7 evidence pre-cutover dengan genesis/post-cutover tanpa causal proof.

**Required amendment.** Pisahkan minimal dua artifact/versioned events: `boundary-seal-manifest.v1` pre-cutover dan `post-cutover-closure-attestation.v1`. Chain harus acyclic mengikuti causality. Definisikan tagged fixed-width/presence encoding untuk optional links, single chain head, signer/witness untuk setiap fase, dan bagaimana verifier memilih authoritative head. Jangan men-sign field yang belum dapat ada.

---

### F-09 — Fatal: trust/custody/key lifecycle tidak di-bind ke boundary authority

**Evidence.** ADR 0021 dan backup substrate sudah mempunyai external fingerprint, unique active epoch, custody attestations, rotation/retirement/compromise procedure (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:8-24`, `src/db/backup-substrate-migration.ts:11-42`). Target memang mengambil prinsip external fingerprint (`design:121-128`), tetapi manifest hanya menyimpan `witnessTranscriptId`, `custodyCatalogDigest`, approvals array, fingerprint/keyEpoch (`design:95-106`) tanpa schema/equations yang membuat verifier dapat membuktikan transcript/approval/custody cocok dengan external trust input.

Copy-forward justru mengklasifikasi `backup_key_epochs` sebagai `BOUNDARY_CONFIG_REVIEW` dan backup custody evidence lama sebagai archive-only (`cf:199-203`, `:221-225`). Artinya ada kemungkinan key rotation total pasca-cutover. Boundary design tidak menyatakan: key mana yang men-sign archive seal, boundary manifest, genesis audit, closure attestation, dan post-cutover evidence; bagaimana chain bertahan saat epoch dirotasi/retired/compromised; atau bagaimana verifier menolak fork dua manifest valid dari key yang sama.

**Failure mode.** Owner key sama men-sign dua manifest untuk snapshot/branch berbeda; keduanya cryptographically valid. Atau key dirotasi setelah cutover dan verifier tidak dapat membedakan legitimate rotation dari epoch reuse/backdating. Witness ID di dalam payload dapat merujuk transcript yang tidak pernah diverifikasi isinya.

**Required amendment.** Definisikan external trust bundle v1: custody catalog schema/version/monotonic epoch, externally supplied fingerprint capture, witness transcript schema, approval payload artifact roles, actor/approver identity, key lifecycle/rotation/compromise binding, dual-control bila diminta owner, dan verification report. Tetapkan key epoch chain across archive/genesis/closure/post-cutover. Fork policy harus menyatakan satu authority per `(installationId,databaseInstanceId,snapshotId,branch/incarnation)` dan memerlukan owner rollback attestation untuk cabang lain.

---

### F-10 — Fatal: replay/rollback/clone/fork tidak tertutup

**Evidence.** ADR 0021 mengakui clone byte-identical adalah restore/rollback incident atau legitimate restore, bukan distinct installation (`docs/decisions/0021-exact-money-evidence-signing-boundary.md:20`). HEAD punya `restore_incarnations` dan `continuity_markers` (`src/db/schema.ts:634-656`), tetapi WS-03d mengklasifikasi chain backup/restore lama sebagai archive-only dan memulai backup genesis baru (`cf:221-225`). Rollback pasca-cutover hanya “restore-only” plus quarantine/replay owner-approved (`cf:627-635`), tanpa protocol. Target hanya memiliki `rollbackPolicyRef` dan `quarantinePolicyRef` string (`design:104`); tidak ada artifact role/content digest yang membuat policy immutable.

**Serangan.** Cutover valid, lalu clone pre-cutover direstore dan melanjutkan writes pada installation sama. Sekarang ada dua branch yang dapat menghasilkan evidence owner-signed. Hash chain tidak memberi fork-choice. Manifest juga tidak berubah bila teks rollback/quarantine policy diganti, karena policy tidak content-bound.

**Required amendment.** Jadikan rollback/quarantine policy required content-addressed artifacts. Definisikan branch/incarnation id, monotonic owner-witnessed rollback event, continuity marker integration, fork-choice rule, dan treatment writes pasca-cutover per table. Negative drills wajib clone pre-cutover replay, rollback setelah first post-cutover write, dua competing signed manifests, dan restore pada installation/hostname/path berbeda.

---

### F-11 — Fatal: freeze closeout tidak membuktikan archive rows == declared universe

**Evidence.** Seal procedure adalah checkpoint/backup konsisten, close, no pending sidecars, hash, seal/sign (`design:143-153`). Descriptor mencatat freeze window/actor (`design:38-49`), tetapi tidak ada equation yang membuktikan seluruh rows dalam sealed archive termasuk dalam declared ingestion/membership universe atau ada exception eksplisit. Copy-forward generalized membership boundary sebenarnya dapat membantu (`cf:64-73`), tetapi tidak di-bind ke target.

Bila writer masih masuk setelah final highwater tetapi sebelum file disegel, byte archive memuat row tambahan yang berada di luar universe classifier. Hash tetap cocok dengan file itu, tetapi completeness partition terhadap archive tidak lagi terbukti. Read-only opener/hash-before-after hanya deteksi sesudah seal; ia tidak membuktikan freeze interval bersih.

**Required amendment.** Tambahkan freeze/fencing protocol dan archive-universe reconciliation: maintenance/stop-writer proof atau fencing token; snapshot/copy ordering exact; per-table archive row count/digest vs universe boundary count/digest; explicit classification/count untuk rows outside highwater; hash original/copy before-after; no-writer witness; concurrent-writer negative drill. Definisikan file mana yang authoritative archive dan bagaimana working copies diverifikasi.

---

### F-12 — Fatal: reporting bridge evidence optional padahal bridge adalah production correctness gate

**Evidence.** Manifest validation field menulis `federatedBridgeDigest?` optional (`design:95-96`). Program R2 menyatakan crossing reports adalah correctness gate dan default program tidak menerima risiko laporan lintas-boundary tidak tersedia (`r2:293-310`, `:393-399`). Bridge sendiri menyatakan silent truncation/fallback live-only dilarang (`bridge:20-30`). Lane 20 hanya menyebut validate chain/read-only/projection evidence dalam pipeline umum (`lane-20:66`), tanpa mode production yang tegas.

**Failure mode.** Boundary manifest production dapat signed lengkap secara hash/baseline tetapi projection/bridge belum ada atau incomplete; operasional lalu tidak dapat menjawab arbitrary-range/crossing reports tanpa semantic truncation. Ini mengulangi risiko utama yang membuat cutoff tanggal tidak cukup.

**Required amendment.** Untuk `environment=production`, projection/federated bridge evidence harus required kecuali owner amendment tertulis yang explicitly menerima outage reporting lintas boundary — dan default program mengatakan tidak menerima. Manifest harus menyimpan projection artifact id, completeness digest, bridge validation digest, report-family coverage, dan negative drill fail-closed.

---

### F-13 — Fatal: EM6 streaming metadata optional vs fail-closed tidak konsisten

**Evidence.** Manifest root membuat `em6EvidenceManifestHash`/`em6EvidenceChainDigest` optional (`design:97-99`) dan teks mengatakan “jika EM6 streaming metadata tersedia” (`design:220`); Lane 20 mengulang “bila tersedia” (`lane-20:72`). Namun negative test menyatakan metadata missing/unknown/chunk hilang fail closed (`design:239`) dan Lane 20 juga menyatakan missing/unknown fail-closed (`lane-20:74`).

Program R2 membuktikan current monolithic EM6 gagal `RangeError` pada 100k/250k dan OOM fatal pada 500k, jauh di bawah 2,9M production (`r2:53-65`), serta menyatakan archive-cutoff tidak menghapus kebutuhan EM6 streaming (`r2:86-97`). Dependency graph memang mengizinkan WS-03b/c disiapkan sebelum WS-02 (`r2:373-399`); masalahnya bukan parallelism, melainkan tidak adanya mode acceptance yang membedakan fixture/rehearsal development dari production signing.

**Required amendment.** Definisikan compatibility modes: `fixture-legacy-em6`, `rehearsal-legacy-em6`, `production-streaming-em6`, masing-masing dengan chain label dan acceptance. Production boundary signing/copy-forward wajib streaming metadata valid atau owner amendment tertulis. Absence yang tidak sesuai environment mode fail-closed. Jangan membuat WS-03b/c development serial penuh di belakang WS-02, tetapi jangan pula mengizinkan production anchor ke evidence monolithic yang tidak punya completion finite.

---

### F-14 — Fatal: schema identity integer-only tidak cukup untuk boundary authority

**Evidence.** Manifest menyimpan `schemaBefore/After` dalam versions (`design:79-87`). HEAD migration memakai lane-local TypeScript contiguous versions (`src/db/schema.ts:710-800`) dan runtime classifier sendiri menolak manual version rewriting/incoherent shape (`src/runtime/schema-contract.ts:79-115`). Copy-forward sudah menyimpan source schema hash, target migration-load inventory hash, expected final baseline inventory hash, dan schema hash setelah cleanup (`cf:87-96`, `:523-531`). Tetapi target manifest tidak menamai/binding artifact itu.

`user_version` integer tidak membuktikan SQLite DDL, triggers, indexes, collations, constraints, views, atau migration path. Baseline/partition sangat bergantung pada trigger immutable dan exact-money lane state.

**Required amendment.** Manifest harus memuat canonical schema descriptor: normalized `sqlite_master` digest/version, table/column/trigger/index/view inventory, relevant PRAGMAs, migration-chain labels/digest, runtime coherence classification, source/target pre-load/final schema hashes, dan EM6/EM7/EM8/EM9/EM10 markers. Unknown drift fail-closed.

## 3. Cross-check attack area

| Attack area | Verdict | Alasan ringkas |
|---|---|---|
| Canonical partition function | **Fatal** | ownership circular + registry/highwater tidak exact (F-01/F-02). |
| Signature/trust anchor | **Fatal** | external fingerprint benar, tetapi custody/witness/rotation/fork validation belum executable (F-09). |
| Immutable archive enforcement | **Fatal** | read-only opener baik, tetapi freeze universe/fencing/copy authority belum terbukti (F-11). |
| Opening baseline completeness | **Fatal** | inventory cost cross-contract dan accounting/fraud dimensional/rolling-state gap (F-05..F-07). |
| Replay/rollback/tamper | **Fatal** | clone/fork/branch/incarnation protocol tidak ada (F-10). |
| Hash-chain EM6/EM7 | **Fatal** | circular post-cutover fields + EM6 optional contradiction (F-08/F-13). |
| Schema/version migration | **Fatal** | integer-only tidak cukup; schema hash WS-03d belum bound (F-14). |
| Timezone/calendar boundary | **Fatal** | bridge punya reporting rule, classifier tidak (F-03). |
| Null/collation canonicalization | **Fatal** | byte contract typed rows/keys tidak exact (F-04). |
| Negative tests | **Nonfatal high** | matrix berguna tetapi belum menyerang temuan fatal di atas; lihat section 5. |

## 4. Required amendment package

Minimum amendment sebelum Lane 20 implementation dibuka:

1. **Canonical partition/closure registry v1** — satu artifact authoritative untuk WS-03b/c/d/e; machine-checkable per table dan di-hash ke manifest/session.
2. **Generalized boundary contract v1** — integer highwater/membership digest/mutable full refresh/tuple variants dengan typed canonical encoding dan collation rules.
3. **Timezone/cutoff compiler v1** — exact UTC `T0`, `B0`, per-table temporal precedence, malformed/interval/date-only semantics, golden vectors Asia/Jakarta.
4. **Canonicalization suite v1** — byte-level contracts untuk manifest JSON, SQLite typed rows, source/partition/baseline digests, chain binary input, optional presence, dan golden vectors.
5. **Inventory cost amendment v1** — owner-approved global-vs-location semantics; exact numerator/denominator or equivalent state; continuation equations/oracles across WS-03b/c/d/e.
6. **Accounting/open-state baseline schema v1** — dimensional GL, clearing lots, receivable lineage, credit/hold state, temporal predicates, conservation equations.
7. **Fraud closure registry v1** — rule windows/highwaters/checkpoints/lineage and post-cutover scan equivalence proof.
8. **Two-phase chain amendment v1** — pre-cutover boundary manifest + post-cutover closure attestation; acyclic causal order; tagged optional links; single authoritative chain head.
9. **External trust bundle v1** — custody catalog/witness/approval schemas, key lifecycle/rotation/compromise/fork rules, externally supplied trust-input verification report.
10. **Rollback/incarnation amendment v1** — content-bound policies, branch/fork-choice, clone/replay/quarantine drills.
11. **Freeze/universe reconciliation protocol v1** — writer fencing, archive rows vs declared universe proof, authoritative copy custody.
12. **Production bridge/EM6 mode amendment v1** — bridge evidence required for production; EM6 fixture/rehearsal/production compatibility modes explicit.
13. **Schema descriptor amendment v1** — canonical DDL/trigger/index/migration-chain identity bound into manifest.

## 5. Temuan nonfatal tetapi wajib

### NF-01 — Prioritas `REFERENCE_COPY` vs `EXACT_ACTIVITY_COPY` masih ambigu

Target menaruh reference closure sebelum exact activity (`design:57-64`), walaupun `REFERENCE_COPY` dideskripsikan sebagai row lama. WS-03d memberi rule lebih jelas bahwa pre-`T0` economic rows tetap `BASELINE_EFFECT` dan post-`T0` tetap `EXACT_ACTIVITY_COPY` (`cf:164-173`). Target harus menyalin truth table itu secara eksplisit.

### NF-02 — Scale/memory controls ada tetapi tidak diwarisi eksplisit Lane 20

Copy-forward memiliki memory invariant 512 MiB, larangan `.all()` unbounded, disk/WAL formula, kill/resume, dan scale acceptance (`cf:552-590`, `:672-688`). Federated bridge juga memiliki streaming/index/checkpoint requirements (`bridge:399-455`). Karena itu tidak akurat menyatakan program tidak punya scale controls. Namun Lane 20 tidak mewajibkan membaca/mewarisi dokumen-dokumen itu untuk baseline derivation, partition oracle, dan independent verifier. Ini integration gap nonfatal-high: buat acceptance memory/disk/resume eksplisit untuk WS-03b/c artifacts dan verifier.

### NF-03 — Negative-test matrix belum adversarial terhadap fork/canonical/cost continuation

Tambahkan tests: dua valid signed manifests/forked chain; key compromise/rotation/epoch reuse; clone rollback setelah post-cutover write; writer race selama freeze; TEXT non-monotonic/composite/NOCASE/null keys; Asia/Jakarta midnight dan host timezone non-Jakarta; same `user_version` dengan DDL drift; baseline continuation setelah 1/100 post-cutover movements; fraud rolling 30-day equivalence; projection missing/incomplete; memory/fault injection mid-partition/mid-baseline/mid-verify.

### NF-04 — Lane placement dan required reading membingungkan sequencing

Lane 20 berada di folder `post-migration`, padahal program menjadikan archive-cutoff pre-migration. Lane federated bridge secara eksplisit mengakui paradox ini (`lane-prompts/post-migration/19-federated-reporting-bridge.md:1-5`), tetapi Lane 20 tidak. Lane 20 juga tidak mewajibkan membaca `copy-forward-engine-design` atau `federated-reporting-bridge-design`, padahal temuan F-01/F-02/F-05/F-06 bergantung pada integrasi dengan keduanya. Tambahkan sequencing/required-reading amendment.

### NF-05 — Extensions/artifact governance terlalu longgar

`extensions` additive non-critical (`design:32`) belum mempunyai criticality registry, max size/count, atau larangan semantic claims informal. `locatorHint` diagnostic tetapi tidak ada canonicalization/relocation/case-normalization rules. Tambahkan extension registry, size budgets, artifact redundancy/custody metadata, dan production linter.

## 6. Kesimpulan

Desain target tidak boleh dijadikan kontrak implementation dalam bentuk saat ini. Masalah terbesar bukan bahwa program tidak punya ide solusi; sebaliknya, WS-03d dan WS-03e sudah memuat banyak kontrol yang benar. Masalah fatalnya adalah **boundary/baseline v1 belum menjadi integrating contract** yang menyamakan partition authority, generalized boundary, canonical bytes, exact cost state, temporal semantics, trust lifecycle, rollback branch, reporting bridge, dan EM6 acceptance.

Lane 20 harus tetap STOP pada precondition sampai amendment package section 4 ditulis sebagai design v1.1/v2 dan di-review ulang. Setelah amendment itu ada, implementation masih harus serial, TDD, rehearsal copy produksi, dan owner gate; review ini tidak mengubah freeze atau membuka implementation.
