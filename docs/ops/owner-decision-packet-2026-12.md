# Owner Decision Packet R4 — Migrasi Produksi Exact-Money — 2026-12

> **Status R4: canonical owner-gate packet; implementation freeze tetap tertutup; bukan owner approval; bukan klaim implementation-ready; bukan production GO.**
>
> Canonical gate index untuk program migration sekarang adalah **XG-01..XG-28** dari `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6. Worksheet isian owner yang sah untuk round R4 adalah `docs/reviews/owner-packet-r4-2026-12.md`. Dokumen ini menjelaskan index, sumber, pemetaan legacy, dan konsekuensi gate; **tidak mengisi jawaban owner**.
>
> **Post-merge semantic caveat:** XG-01..XG-28 adalah owner-decision surface canonical, bukan artifact registry lengkap dan bukan bukti bahwa semua technical contract sudah implementable. Owner dapat memilih policy atau meratifikasi evidence, tetapi cross-design contract, artifact registry, dan amendment R4 dapat menambah technical precondition yang tetap blocking walau owner memilih opsi “setuju”. Bila ada ketidakcocokan, implementer tidak boleh memilih interpretasi; lane fail closed sampai amendment/versioned contract jelas.
>
> **EM7+ supplemental gates:** index XG-01..XG-28 canonical tetapi tetap **incomplete untuk implementation dispatch** sampai rows supplemental ditutup. Structured undecided register canonical sekarang ada sebagai `owner-decision-register-r1` pada `docs/reviews/owner-packet-r4-2026-12.md`; register itu membuat struktur/authority exact, bukan keputusan. Tidak ada lane dispatch, termasuk `lane-prompts/post-migration/23-em7plus-scale-redesign.md`, yang boleh menganggap packet/worksheet ini otorisasi lengkap.

**Pemetaan supplemental EM7+ adjudications (undecided — bukan keputusan):** tabel ini mencegah dead-end tanpa memutuskan apa pun. Overlap XG hanya konteks, bukan jawaban. Setiap item menunggu closure rows `EM7P-SUP-*` pada `owner-decision-register-r1`; struktur canonical ada, keputusan/design amendment belum ada.

| Supplemental owner adjudication | Overlap konteks XG (bukan keputusan) | Routing canonical |
|---|---|---|
| shadow-target/blue-green architecture | XG-18/XG-28 konteks cutover | register `EM7P-SUP-*` — undecided |
| evidence cadence | XG-05/XG-06 konteks evidence operasional | register `EM7P-SUP-*` — undecided |
| artifact/format names | XG-26 konteks artifact inventory | register `EM7P-SUP-*` — undecided |
| schema/publication strategy | XG-22/XG-26 konteks artifact/authorization | register `EM7P-SUP-*` — undecided |
| direct in-place fallback | XG-18/XG-28 konteks fallback/GO | register `EM7P-SUP-*` — undecided |
| downtime/multi-window policy | XG-18/XG-27/XG-28 konteks window | register `EM7P-SUP-*` — undecided |
| EM6 staging/lineage retention | XG-06 konteks retention EM6 | register `EM7P-SUP-*` — undecided |
>
> **Completeness konservatif:** machine-checkable sekarang terbatas pada struktur/kekosongan closure fields, status checkbox, dan conformance enum pada worksheet. Artifact registry R4 final, disposition ADV-01..ADV-19, closure/amendment rows `EM7P-SUP-*`, dan keberadaan evidence nyata tetap pending; tidak ada bagian packet ini yang mengklaim sebaliknya.

## 0. Authority dan aturan pakai

Precedence yang dipakai packet ini:

1. Owner decision tertulis dan program R2 berada di atas semua dokumen desain.
2. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` adalah cross-design authority untuk vocabulary, artifact boundary, sequencing, dan canonical gate routing XG-01..XG-28.
3. Detail internal workstream mengikuti dokumen desain authoritative masing-masing selama tidak bertentangan dengan reconciliation contract.
4. Lane prompt adalah dispatch instruction, bukan semantic authority kedua. Nomor lane saja ambiguous; referensi packet/worksheet harus memakai exact filename. Untuk lane lama yang sudah ada, exact filenames adalah `lane-prompts/post-migration/18-em6-streaming-fix.md`, `lane-prompts/post-migration/19-cutoff-security-implementation.md`, `lane-prompts/post-migration/19-federated-reporting-bridge.md`, `lane-prompts/post-migration/20-archive-boundary-baseline.md`, dan `lane-prompts/post-migration/21-copy-forward-engine.md`. Dua prompt berawalan `19` adalah lane berbeda; shorthand `lane 19` dilarang.
5. Lane contract/amendment yang belum merged tidak menjadi semantic authority hanya karena disebut di packet ini. Bila kemudian merged, referensikan exact document/path/version-nya.
6. Tidak ada bagian packet ini yang membuka freeze, memilih opsi owner, atau memberi production GO.

Aturan pengisian:

- Owner hanya mengisi worksheet R4. Agent tidak boleh mengisi, memilih default, atau “mewakili” owner.
- Tulisan **Rekomendasi desain** adalah rekomendasi teknis/desain non-binding. Tulisan **Keputusan owner** hanya sah setelah owner menulis/menandatangani pilihan di worksheet.
- Gate berkelas `IMPL-GATE` atau `PROD-GATE` bukan kebebasan implementer. Ia tetap dicatat di worksheet agar owner dapat meratifikasi/menolak evidence yang disajikan.
- Semua jawaban owner harus punya `decision reference`, tanggal, pilihan exact, evidence/artifact refs bila diminta, paraf/tanda tangan owner, dan witness bila gate memintanya.
- Bila evidence belum ada, owner tidak boleh mengisi seolah evidence ada. Isi `BELUM ADA EVIDENCE` atau tunggu; jangan menganggap gate hijau.

## 0A. Register canonical R1, precedence, dan blocked dependencies

Mulai remediation R1, satu canonical index machine-oriented adalah `owner-decision-register-r1` pada `docs/reviews/owner-packet-r4-2026-12.md`. Packet ini tetap penjelas; tidak ada keputusan owner yang diisi di sini.

**Precedence exact:**

1. Owner decision tertulis pada worksheet/register canonical berada di atas dokumen desain, tetapi tidak dapat mengubah technical verdict atau membuat artifact/evidence absent menjadi ada.
2. Approved precedent ADR 0017/0019/0020 diakui sebagai `APPROVED-PRECEDENT` dalam register. Mereka tidak diputus ulang secara terselubung; bila konflik dengan architecture baru muncul, lane harus membuat conflict/amendment register explicit.
3. `EMX-D7` maintenance-window/single-writer tetap binding sebagai execution safety posture lintas architecture; `EMX-D8` backup-restore-only rollback tetap binding dengan preconditionsnya, sementara copy-forward menambah phase pre-seal discard/quarantine tanpa membuka reverse SQL.
4. ADR 0019 backup/media/authenticity/continuity decisions dipetakan ke XG-15/XG-17/XG-23/XG-25/XG-28 sesuai register. ADR 0020 serial lock owner+installation+window adalah implementation-boundary precedent dan tidak membuka ulang EMX-D7.
5. Worksheet legacy `OP-D1..OP-D6` adalah VOID for migration. Residue non-migration memakai namespace `OPR-D4-WHATSAPP`, `OPR-D5-POS-DRAFT`, dan `OPR-D6-USB-ROUTINE`; residue itu tidak membuka freeze/implementation/cutoff/cutover/GO.

**Structured supplemental rows yang sekarang canonical tetapi belum diputuskan:**

- `XG-S04-OPEN`, `XG-S04-COPY-SCOPE`, `XG-S04-MIGRATION-MODE`, `XG-S04-CHAIN-SCOPE`, `XG-S04-CONTINUATION-SCOPE`, `XG-S04-ROSTER-ABORT` untuk WS-04 opening/scope/mode/chain/continuation/roster.
- `XG-ARCH-BUSINESS-ACCESS` untuk archive business access actors, latency, retention, dan restore drill cadence; ini berbeda dari evidence retention XG-17/XG-23.
- `EM7P-SUP-01..07B` untuk supplemental EM7+. Rows `DESIGN-AUTHORITATIVE` memerlukan design amendment/versioned artifact, bukan owner signature; rows owner-business/risk tetap kosong sampai owner memutuskan.
- `WS01-MANUAL-INPUT-COST-GAP` adalah fail-closed hard blocker: purchase/positive-adjust invalid input-cost facts dan downstream blocked rows tidak punya audited owner-certified artifact path pada contract current. Artifact replay `movement_cost_owner_corrections` tidak boleh dipakai untuk mengarang input facts.

**Blocked dependency yang tidak boleh disamarkan:** `docs/ops/production-readiness-final-report-2026-12.md` berada di luar file-scope remediation ini dan belum menerima banner VOID/superseded upstream. Ia harus diperlakukan sebagai point-in-time/VOID-for-migration sampai amendment file itu ada; tidak ada instruksi OP-D1–OP-D6 atau cutoff 6/13/24 bulan dari dokumen itu yang sah.

**Machine-checkability:** closure baru memakai `xg-decision-closure-v2` pada worksheet R4. Composite XG-16/XG-17/XG-20/XG-21/XG-23 mempunyai structured axes; numeric decisions measurement-bound; technical verdict dipisah dari owner disposition; digest memakai canonicalization byte-exact `xg-option-digest-v1`/closure v2. Independent verifier implementation tetap upstream dependency.

## 1. Ringkasan bahasa sederhana untuk owner

Rencana migration monolitik lama tidak dapat dipakai. Pada skala fixture yang jauh lebih kecil dari produksi, chain lama gagal deterministic; produksi toko sekitar 2,9 juta sales. Program R2 mengganti jalur menjadi:

1. perbaiki blocker cost `WS-01` dan streaming `WS-02/EM6`;
2. bangun archive-cutoff copy-forward `WS-03b/c/d` dan reporting bridge `WS-03e`;
3. buktikan semuanya pada rehearsal memakai copy produksi nyata `WS-04`;
4. regenerasi runbook final `WS-05`;
5. baru owner memutuskan GO atau NO-GO pada XG-28.

Archive-cutoff berarti data lama disegel sebagai arsip read-only, sedangkan data operasional yang masih dibutuhkan dipindah exact. Laporan yang melewati cutoff harus memakai federated reporting atau fail-closed. Empat belas hari hanya titik awal desain hot window, bukan tanggal produksi dan bukan bukti safety.

## 2. Canonical gate index XG-01..XG-28

`Blocking stage` adalah stage paling awal yang terhenti bila gate belum terselesaikan. Beberapa gate juga diverifikasi ulang pada stage berikutnya.

| ID | Kelas | Keputusan/gate canonical | Blocking stage | Sumber authoritative |
|---|---|---|---|---|
| XG-01 | OWNER | Pembukaan freeze implementation dan sequencing tertulis untuk setiap lane WS-01/WS-02/WS-03b/c/WS-03d/WS-03e. | dispatch | exact lane prompts `18-em6-streaming-fix.md`, `19-cutoff-security-implementation.md`, `19-federated-reporting-bridge.md`, `20-archive-boundary-baseline.md`, `21-copy-forward-engine.md`; program R2 |
| XG-02 | OWNER | WS-01 approval: unified exact moving-average cost, freeze dibuka sempit, rehearsal/runbook exact-money diulang. | dispatch | WS-01 §2/§3 |
| XG-03 | IMPL-GATE | WS-01 streaming/count/hash/accessor contract selesai/terratifikasi sebelum coding WS-02. | implementation | EM6 R3-08; WS-01 §12.1 amended |
| XG-04 | OWNER | Ratifikasi EM6 R3: initial scan-validation checksum, persistent fence/writer-stop boundary, sidecar/trust chain, WS-01 coupling; dispatch WS-02. | dispatch | EM6 amendments G-R3-A/B |
| XG-05 | OP-EVIDENCE | Writer-stop/deployment-controller evidence untuk preflight, resume/crash gap, pre-final. | implementation | EM6 R3-04/G-R3-C |
| XG-06 | OWNER+OP-EVIDENCE | EM6 workspace/archive/sidecar retention, evidence package contents, relocation chain-of-custody, cleanup policy. | implementation | EM6 G-R3-D/R3-09 |
| XG-07 | PROD-GATE+OWNER | Numeric thresholds final write-lock/WAL/checkpoint/rollback/window slack setelah measurement 100k–1M dan production-copy rehearsal. | cutover | EM6 G-R3-E |
| XG-08 | OWNER | ODG-COST inventory cost semantics: company-wide authority + location decomposition vs per-location authority. | implementation | boundary ODG-COST; baseline design |
| XG-09 | OWNER | ODG-RET returnable-sale strategy: federated resolver/capsule/max-age/full-copy threshold. | implementation | boundary ODG-RET; CF-OD-07 |
| XG-10 | OWNER | ODG-OPN active opname straddling cutoff. | implementation | boundary ODG-OPN; CF-OD-08 |
| XG-11 | OWNER | ODG-CASH cash session atomicity/stale open sessions. | implementation | boundary ODG-CASH; CF-OD-09 |
| XG-12 | OWNER | ODG-FRD fraud scan coverage vs quarantined tail vs federated equivalence. | implementation | boundary ODG-FRD; CF-OD-10 |
| XG-13 | OWNER | ODG-CLR clearing unresolved tail policy. | implementation | boundary ODG-CLR |
| XG-14 | OWNER | Auth sessions/pairing codes copy disposition. | implementation | CF-OD-01 |
| XG-15 | OWNER | Backup key epochs/config reuse vs rotation post-cutover. | implementation | CF-OD-02 |
| XG-16 | OWNER+OP-EVIDENCE | Approved artifact root/path ceiling/filesystem behavior untuk evidence/copy packages. | implementation | CF-OD-03 |
| XG-17 | OWNER+OP-EVIDENCE | Retention/encryption/destruction policy untuk production copies/evidence; artifact family tetap dicatat terpisah walau satu policy global dipilih. | implementation | CF-OD-04; EM6 G-R3-D |
| XG-18 | OWNER | Freeze/closeout time budget plus closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds berdasarkan rehearsal. | rehearsal | CF-OD-05+CF-OD-11 |
| XG-19 | OWNER+IMPL-GATE | Runtime ownership/remediation untuk global idempotency registry, rowid/highwater allocator, first-write no-reuse proof. | implementation | CF-OD-06; federated OG-FB-02/06 |
| XG-20 | OWNER | Future/postdated/malformed business-date entity policy dan archive-object attachment access strategy. | implementation | CF-OD-12; federated consumption semantics |
| XG-21 | OWNER | Ratifikasi federated FED-OD-1..FED-OD-6/R3: historical as-of scope, timezone, export authority, ownership physical/lineage, quarantine conservative, CAS/restore posture, knowledge/application-order semantics, `E0` equality. | implementation | federated OG-FB-01 |
| XG-22 | OWNER+IMPL-GATE | Authorization exact DB mutation/lineage migration: `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, ordinal allocator, write-path coverage. | implementation | federated OG-FB-06 |
| XG-23 | OWNER+OP-EVIDENCE | CAS/backup operational acceptance: replication quorum, degraded policy, verification interval, owner-chosen restore window, drill evidence. | rehearsal | federated OG-FB-07 |
| XG-24 | OWNER | Product/UI provenance labels/copy acceptance bila UI masuk scope. | GO | federated OG-FB-08 |
| XG-25 | OP-EVIDENCE | Signing key custody, trusted fingerprint external, witness transcript, key epoch monotonicity/rotation/compromise evidence. | cutover | boundary trust bundle ABR2-09 |
| XG-26 | IMPL-GATE | Artifact upstream evidence acceptance: boundary candidate, baseline/oracle, copy partition/lineage/ordinal, projection contract, EM6 streaming compatibility, plus artifact families yang diwajibkan artifact registry/cross-design amendment. Fixture boleh dulu; production artifact sesuai sequencing cross-design. | implementation | exact lane prompts `19-cutoff-security-implementation.md`, `19-federated-reporting-bridge.md`, `20-archive-boundary-baseline.md`, `21-copy-forward-engine.md`; matrix §3 |
| XG-27 | PROD-GATE | WS-04 rehearsal production-copy lengkap: scale/memory/disk/crash/final-lock/bridge/EM6/chain evidence. | rehearsal | program R2; semua lane acceptance |
| XG-28 | PROD-GATE+OWNER | Production migration/cutover GO. Hanya owner/program decision setelah semua rows canonical register yang applicable terpenuhi, termasuk supplemental rows. Tidak ada lane yang boleh mengklaim GO. | GO | program R2; EM6 G-R3-F |

## 3. Pemetaan legacy OP-D2a–OP-D2d

Legacy OP-D2a–OP-D2d tidak lagi menjadi index terpisah. Jangan menandatangani worksheet lama sebagai keputusan migration final.

| Legacy | Canonical R4 mapping | Catatan exact |
|---|---|---|
| OP-D2a — panjang cutoff | **XG-18**, dievaluasi lagi pada **XG-27** dan final **XG-28** | 14 hari kalender tetap titik awal desain hot seed; 30 hari hanya ceiling alternatif yang boleh diukur. State/lineage closure tanpa batas umur tetap wajib. Tidak ada tanggal produksi sebelum rehearsal PASS. |
| OP-D2b — laporan lintas arsip | **XG-21** untuk semantics federated; **XG-24** hanya untuk UI/copy label bila UI masuk scope | Program merekomendasikan federated reporting wajib. Bila bridge belum siap, crossing report harus fail-closed; archive-cutoff tidak boleh menghasilkan laporan yang diam-diam kurang. |
| OP-D2c — izin unfreeze blocker | **XG-01** untuk pembukaan freeze per lane; **XG-02/XG-03** untuk WS-01; **XG-04** untuk WS-02 | Izin harus sempit per lane. Worksheet lama yang hanya menyebut WS-01/WS-02 tidak cukup untuk WS-03b/c/d/e. Tidak ada implementation sebelum written unfreeze exact. |
| OP-D2d — target kalender | **XG-18** untuk budget/threshold; **XG-27** untuk rehearsal proof; **XG-28** untuk final GO/cutover | Target kalender tidak boleh diisi sebelum evidence rehearsal. XG-28 tetap keputusan final terpisah. |

Legacy OP-D1–OP-D6 harus dibaca sebagai **dua layer**, bukan satu formulir migration aktif:

| Legacy surface | Migration routing canonical | Non-migration residue yang masih boleh relevan |
|---|---|---|
| OP-D1 trust boundary | Migration signing/trust evidence masuk **XG-25**; bukan owner approval implementation. | Residual host-risk operasional tetap kontrol keamanan harian, tetapi tidak menjadi migration gate terpisah. |
| OP-D2/OP-D2a–OP-D2d migration architecture/cutoff/unfreeze/calendar | Seluruhnya masuk **XG-01..XG-04, XG-18, XG-21/XG-24, XG-27, XG-28** sesuai tabel di atas. | Tidak ada residue migration yang sah di formulir lama. |
| OP-D3 signing key custody | Migration production signing/custody masuk **XG-25**. | Backup-key custody rutin tetap mengikuti runbook backup operasional, tetapi tidak membuka migration/cutover. |
| OPR-D4-WHATSAPP | Bukan gate migration XG. | Bila masih relevan, ia adalah keputusan produk/operasional non-migration terpisah. |
| OPR-D5-POS-DRAFT | Bukan gate migration XG. | Bila masih relevan, ia adalah keputusan produk/security non-migration terpisah. |
| OP-D6/OPR-D6-USB-ROUTINE USB rotation/drill/cleanup | Bagian migration evidence/backup/rehearsal masuk **XG-17/XG-23/XG-27**. | Rotasi USB dan drill rutin non-migration tetap dapat berlaku sebagai kontrol operasional, tetapi tidak membuka freeze/implementation/GO. |

Dengan model ini, referensi lama ke “packet OP-D1–OP-D6” tidak menjadi dead-end: pembaca harus memetakan bagian migration ke XG canonical dan hanya memakai residue non-migration pada konteks operasionalnya. Worksheet legacy tetap bukan surface ratification migration.

## 4. Copy-forward CF-OD-01..CF-OD-12 yang diteruskan

Daftar ini berasal dari `docs/ops/copy-forward-engine-design-2026-12.md` §19. Nomor lama dipertahankan hanya untuk traceability; canonical ID adalah XG.

| Copy-forward # | Pertanyaan lama | Canonical XG |
|---:|---|---|
| 1 | Apakah active auth sessions tetap tidak copy (default desain: tidak copy/force re-auth). | XG-14 |
| 2 | Apakah backup key epochs/config reuse atau rotate total pasca-cutover. | XG-15 |
| 3 | Root artifact production dan path panjang yang owner-approved. | XG-16 |
| 4 | Retention/encryption/destruction policy untuk copy produksi. | XG-17 |
| 5 | Budget freeze/closeout dan margin waktu berdasarkan rehearsal aktual. | XG-18 |
| 6 | Remediation runtime untuk global idempotency registry dan rowid/highwater allocator bila existing runtime service tidak cukup. | XG-19 |
| 7 | Returnable-sale strategy: federated operational resolver, signed evidence capsule, copy closure dengan threshold, atau max-return-age policy. | XG-09 |
| 8 | Active-opname precondition: close/cancel, per-session baseline, atau delta copy. | XG-10 |
| 9 | Stale/open cash session disposition dan apakah per-session signed baseline pernah diizinkan. | XG-11 |
| 10 | Final fraud scan coverage versus unscanned-archive-tail quarantine acceptance. | XG-12 |
| 11 | Closure-inflation GO/RENEGOTIATE/FALLBACK/NO-GO thresholds dan freeze-time budget. | XG-18 |
| 12 | Future/postdated business-date entity policy dan archive-object attachment access strategy. | XG-20 |

Catatan dedupe cross-design: copy-forward 5 dan 11 digabung menjadi XG-18 karena keduanya satu tradeoff freeze time, copy volume, dan closure inflation. Copy-forward 7–10 adalah restatement downstream dari boundary ODG-RET/OPN/CASH/FRD, bukan keputusan terpisah.

## 5. EM6 G-R3-A..F yang diteruskan

| EM6 gate | Isi exact | Canonical XG |
|---|---|---|
| G-R3-A | Implementation dispatch WS-02: Patrick harus tertulis meratifikasi amendemen R3, khususnya initial scan-validation checksum semantics, persistent fence + operational writer-stop boundary, archive sidecar/trust-chain layout, dan keputusan WS-01 streaming/count/hash/accessor. | XG-04 |
| G-R3-B | WS-01 streaming/count/hash/accessor contract harus selesai atau minimal terratifikasi sebagai contract amendment sebelum coding WS-02. `ReadonlyMap` total tidak boleh menjadi production interface. | XG-03 |
| G-R3-C | Owner/operator harus menyetujui prosedur writer-stop dan evidence inventory/deployment-controller yang dipakai untuk crash gap. Fence tidak membuktikan negative fact terhadap writer noncompliant. | XG-05 |
| G-R3-D | Owner/operator harus meratifikasi retention workspace/archive, sidecars evidence package, relocation chain-of-custody, dan kapan cleanup manual boleh terjadi. | XG-06, dengan dedupe copy/evidence policy di XG-17 |
| G-R3-E | Owner harus menilai measurement 100k/250k/500k/1M plus production-copy rehearsal dan menetapkan/menerima numeric final write-lock, rollback, WAL, checkpoint, dan window slack threshold sebelum cutover. | XG-07 |
| G-R3-F | Production migration chain belum GO walau WS-02 implementation hijau; production GO menunggu EM7+ production-scale dan seluruh gate program diputuskan Patrick. | XG-28 |

Keputusan tambahan yang harus terlihat dalam isian XG-04/XG-06/XG-07:

- **Renewal semantics:** `preconditionEvidenceHash` pada report v1 adalah initial scan-validation hash; renewal hanya legal bila data binding byte-equal dan row payload/archive digest tidak berubah; manifest/DB metadata menyimpan initial dan current precondition/execution binding hash.
- **Relocation:** relocation post-commit adalah packaging operation eksternal. Chain-of-custody berada pada versioned `relocation-events.jsonl`; event bukan trust anchor dan tidak dapat mengesahkan content mismatch.
- **Memory:** heap JavaScript harus bounded; disk boleh linear. Measurement harus membuktikan memory posture, bukan hanya test pass. Baseline desain EM6 memakai `--max-old-space-size=512`, peak heap di bawah 80% budget, dan RSS ceiling desain 1 GiB untuk scan/archive/verifier-only serta 2 GiB untuk process final transaction kecuali owner meratifikasi amendment numerik.
- **WS-01 sequencing:** WS-01 implementation serial dan amendment streaming/count/hash/accessor harus selesai/terratifikasi sebelum coding WS-02; rehearsal lama invalid setelah migration semantics berubah.

## 6. Federated OG-FB-01..08 yang diteruskan

| Federated gate | Isi exact | Canonical XG |
|---|---|---|
| OG-FB-01 | Ratifikasi owner FED-OD-1..FED-OD-6/R3: historical as-of inventory/piutang in-scope final; timezone `Asia/Jakarta`; export canonical generation-directory+registry; backdate/postdate ownership physical/lineage; quarantine fail-universe conservative; projection CAS dua copy + restore/rebuild drill; retrospective economic state as known at query snapshot; application order physical/versioned; `E0:=T0econUtc`. | XG-21 |
| OG-FB-02 | Signed `copyforward-movement-ordinal-manifest.v1` dan runtime allocator proof: first ordinal `N+1`, no reuse/gap/collision. | XG-19 |
| OG-FB-03 | Logical lineage companion output upstream, one-to-one dengan row partition manifest. | XG-26 |
| OG-FB-04 | Baseline artifact typed confirmation pada `E0/T0econUtc`. | XG-26 |
| OG-FB-05 | Upstream operational closure decisions tetap milik boundary/copy-forward, bukan bridge. | XG-08..XG-13 |
| OG-FB-06 | Authorization exact DB mutation/lineage migration: `federation_mutation_ledger`, `federation_lineage`, `federation_audit_chain`, ordinal allocator, write-path coverage. | XG-22 |
| OG-FB-07 | CAS/backup operational acceptance: replication quorum dua copy, degraded policy, verification interval, owner-chosen `restoreWindowMinutes`, drill evidence. | XG-23 |
| OG-FB-08 | Final UI/copy acceptance untuk provenance labels. Blocks UI release only; tidak menahan backend/oracle implementation. | XG-24 |

## 7. Boundary ODG-COST/RET/OPN/CASH/FRD/CLR yang diteruskan

Enam boundary gate ini wajib mempunyai closure fields machine-checkable minimum: `boundaryClosureVersion`, `chosenOptionId`, `decisionRef`, `decisionDigestSha256`, `artifactRefs`, `artifactDigestsSha256`, `witnessTranscriptId`, `evidenceEnvironment`, `closureState`, `closureEvidenceComplete`, `blockingExceptions`, dan `closedAtUtc`. Field tersebut adalah extraction contract owner worksheet, bukan implementasi database/schema final. Production boundary manifest signed tetap membutuhkan artifact/schema authoritative dari cross-design registry; worksheet tidak menciptakan artifact itu.

| Boundary gate | Canonical XG | Inti pilihan |
|---|---|---|
| ODG-COST-01 | XG-08 | Company-wide cost authority + per-location decomposition, atau per-location cost authority sebagai semantic migration eksplisit. |
| ODG-RET-01 | XG-09 | Federated operational resolver, signed returnable capsule, owner max return age, atau full returnable copy. |
| ODG-OPN-01 | XG-10 | Close/cancel/reconcile active opname, signed per-session baseline pada `H0`, delta copy, atau quarantine/no-go. |
| ODG-CASH-01 | XG-11 | Close/reconcile stale/open sessions, copy full atomic group, session-grain signed baseline, atau quarantine/no-go. |
| ODG-FRD-01 | XG-12 | Final complete scan-to-`H`, archive tail unscanned quarantined, atau federated post-cutover scan equivalence. |
| ODG-CLR-01 | XG-13 | Settle/reconcile tail, signed unresolved-lot baseline FIFO, copy supplemental settlement rows, atau owner exception/quarantine. |

Catatan lexical penting: `H0` pada opname adalah movement highwater/ordinal domain opname — posisi dalam movement ordering pada saat count/session itu, **bukan waktu fisik** dan bukan freeze boundary `H`. Cross-design memakai `H={H_T}` sebagai typed vector per table/domain, bukan satu scalar global. Sampai amendment R4/state machine exact untuk open sessions/opname merged, opsi XG-10..XG-13 hanya memilih disposition policy dan evidence acceptance; opsi itu tidak mengotorisasi implementer membangun state machine lintas-cutoff menurut interpretasi sendiri.

## 8. Urutan non-circular yang tidak boleh dilompati

Ringkasan dari cross-design authority:

1. WS-01 implementation + streaming/count/hash/accessor amendment selesai/terratifikasi.
2. WS-02/EM6 implementation streaming dimulai hanya setelah precondition WS-01 itu. Secara paralel hanya bila owner membuka scope, WS-03b/c/d/e boleh membangun contract/oracle/fixture implementation.
3. WS-03b/c membangun canonicalization/timezone/schema/registry/baseline/oracle/ordering-proof machinery.
4. WS-03d membangun copy planner/executor/verifier/finalization/artifacts terhadap fixtures.
5. WS-03e membangun projection/router/report/export/audit/performance terhadap synthetic artifact chain.
6. WS-04 rehearsal production-copy membuktikan freeze, baseline/oracle, boundary payload, copy-forward, EM6/EM7 chain, bridge readiness, scale/memory/disk/final-lock/report performance.
7. Owner menilai rehearsal evidence dan mengisi/menolak domain/numeric/production gates.
8. Production freeze/cutover hanya setelah owner/program gates.
9. Production migration GO tetap keputusan owner/program pada XG-28; tidak ada lane yang mengklaim GO sendiri.

Fixture/contract oracle boleh dibangun sebelum upstream artifact nyata hanya bila owner freeze lane terkait dibuka. Output fixture bukan production artifact, bukan production seal, dan tidak boleh dipakai untuk production signing.

Untuk XG-26, inventory minimum meliputi boundary candidate/manifest, baseline artifact typed, membership oracle rows, selection matrix, row partition manifest, movement ordinal manifest, logical lineage companion, control export, dan EM6 evidence package. Cross-design adversarial/R4 amendment dapat mewajibkan artifact families tambahan seperti WS-01 cost reconstruction proof, movement-ordering proof, resolver inventory, mutable matrix, key-highwater/idempotency registry, schema inventory, attachment manifest, finalization journal, scale profile, dependency graph, dan copy/closure plan. Daftar final yang machine-checkable adalah artifact registry/amendment yang merged; owner worksheet bukan registry itu dan tidak boleh dipakai menyatakan artifact ada sebelum evidence nyata.

## 9. Cara membaca worksheet R4

Worksheet `docs/reviews/owner-packet-r4-2026-12.md` memakai format tetap per gate:

- konteks bahasa sederhana;
- opsi jawaban;
- consequence exact per opsi dan consequence bila tidak dijawab;
- evidence required;
- rekomendasi desain bila ada;
- blocking stage;
- isian owner kosong;
- checkbox ratification kosong.

Owner dapat menjawab tanpa membaca semua dokumen desain. Bila owner ingin memeriksa sumber, packet ini memberi referensi authoritative. Bila worksheet dan desain tampak bertentangan, STOP dan minta amendment; jangan memilih interpretasi sendiri.

## 10. Status akhir packet

Packet ini adalah index dan instruksi pengisian. Ia bukan decision log yang sudah terisi. Sampai worksheet R4 lengkap, evidence implementation/rehearsal valid, runbook final regenerated, dan XG-28 ditandatangani owner secara terpisah, status production migration tetap **NO-GO**.
