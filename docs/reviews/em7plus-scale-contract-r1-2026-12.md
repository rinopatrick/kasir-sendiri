# Contract review R1 — EM7–EM10 production-scale redesign

Tanggal: 2026-12  
Status: **docs-only contract review; implementation freeze tetap tertutup; bukan owner approval; bukan production GO**  
Baseline review: commit `19e701389505431dac3f1c26b406c074feaa3093` plus artifact lane ini yang belum menjadi baseline upstream  
Object review:
- `docs/ops/em7plus-scale-redesign-2026-12.md` (“desain EM7+”)
- `lane-prompts/post-migration/23-em7plus-scale-redesign.md` (“lane 23”)

Cross-design authority yang dipakai: `docs/reviews/ws03-cross-design-reconciliation-2026-12.md`, amendemen EM6 r3, program R2, copy-forward design, federated bridge design, dan current source inventory EM7–EM10.

## 0. Verdict ringkas

**Verdict R1: arah desain secara konseptual valid dan lebih aman daripada arsitektur monolithic current, tetapi kontrak belum implementation-ready.** Lane prompt benar menutup implementation di belakang owner gate. Freeze implementation harus tetap tertutup sampai hole blocking di dokumen ini diputuskan/diamendemen dan owner meratifikasi contract final.

Yang sudah kuat:

1. diagnosis bahwa EM7–EM10 current memakai pola monolithic yang sama dengan failure EM6 didukung source inventory;
2. pemisahan EM6-only success dari production migration GO jelas;
3. derived artifact non-authoritative, prepare/commit split, streaming/chunked/resume, mode copy-forward-vs-fallback explicit, dan measurement-first posture konsisten dengan WS-03;
4. lane 23 tidak memutuskan XG-07, evidence cadence, copy-forward/federated owner gates, atau production GO.

Yang masih blocking:

1. physical publication/schema-object strategy belum exact;
2. per-stage archive/digest/trust-chain equations belum exact;
3. workspace/fencing/resume identity lintas stage belum exact;
4. boundary-aware invariant algebra belum machine-checkable;
5. CLI/API orchestrator dan evidence cadence belum versioned final;
6. scale matrix terlalu besar bila dibaca literal tanpa prioritization/sampling contract;
7. beberapa measurement claims masih bergantung pada kemampuan environment yang belum didefinisikan fallback-nya.

Karena itu dokumen desain boleh dipakai sebagai **owner-review contract candidate**, bukan sebagai implementation plan final.

## 1. Metode review

Review ini memeriksa konsistensi internal dan coupling berikut:

- failure-mode claims terhadap current source inventory;
- compatibility dengan temporal lexicon `E0`/`B0` dan precedence WS-03;
- artifact binding EM6 R3-14;
- interaction dengan copy-forward `CF-SCALE-PROD-1`, boundary manifests, dan fallback decision;
- interaction dengan federated identity/partition/lineage constraints;
- owner gate register XG dan program G0–G7;
- apakah lane prompt benar-benar executable tanpa memberi implementer kebebasan semantic;
- apakah acceptance criteria menghindari klaim implementation-ready/production GO.

Ini bukan independent adversarial implementation review karena implementation belum ada. Ini juga bukan owner decision packet final.

## 2. Register severity/disposition

| kode | arti |
|---|---|
| **RESOLVED-DIRECTION** | direction kontrak memadai pada level redesign; detail implementation masih harus mengikuti contract final |
| **BLOCKING-DESIGN** | hole desain yang harus diamendemen sebelum implementation freeze dibuka |
| **OWNER-GATE** | keputusan owner/operasional yang benar dibiarkan terbuka, tetapi harus dibawa explicit ke Patrick |
| **MEASUREMENT-REQUIRED** | tidak boleh diputuskan tanpa measurement; desain sudah/belum cukup exact sesuai catatan item |
| **CONSISTENCY-FIX** | inkonsistensi dokumentasi kecil yang harus dikoreksi sebelum artifact dianggap final |

## 3. Findings traceability

| ID | Severity/disposition | Finding | Penilaian R1 |
|---|---|---|---|
| E7R1-01 | RESOLVED-DIRECTION | Inventory EM7–EM10 current | Desain benar mengidentifikasi hot-path monolithic: EM7 full staging/plan/rebuild, EM8 full credit snapshots, EM9 readiness scan di dalam write transaction, EM10 full snapshot/copy/replace. Kesimpulan “unproven at production scale” valid. |
| E7R1-02 | RESOLVED-DIRECTION | Pemisahan EM6-only vs production GO | Konsisten dengan amendemen EM6 r3 dan program R2. Tidak ada klaim bahwa EM6 streaming saja membuktikan chain. Ini harus dipertahankan verbatim di acceptance implementation. |
| E7R1-03 | RESOLVED-DIRECTION | Derived artifact non-authoritative | Arah benar dan diperlukan untuk menghindari partial in-place state. Namun item ini hanya menyelesaikan posture, bukan mechanics; lihat E7R1-04/05. |
| E7R1-04 | **BLOCKING-DESIGN** | Physical publication/schema-object strategy belum exact | Desain menyebut shadow objects/target dan publication minimized, tetapi belum memutuskan/menspesifikasikan exact apakah shadow rows berada dalam file target yang sama, object naming/versioning, rename/drop order, compatibility views, index build timing, bagaimana target tidak dapat dibuka aplikasi sebelum seal, atau bagaimana schema versions 901–905 dipetakan. Lane tidak boleh improvisasi. Perlu schema-inventory/publication contract per stage sebelum implementation. |
| E7R1-05 | **BLOCKING-DESIGN** | Final publication atomicity belum cukup | Prepare/commit split benar, tetapi “object publication step yang sudah dibuktikan minimized” masih placeholder. SQLite DDL/RENAME/DROP/INDEX/VTABLE behavior harus dibedakan per object, dengan measurement dan failure matrix. Kalau publication tetap linear besar, prepare/commit split hanya memindahkan masalah. |
| E7R1-06 | **BLOCKING-DESIGN** | Archive/digest equation per stage belum exact | Desain mewarisi prinsip chunks+manifest EM6 tetapi belum menentukan canonical row shapes, ordering keys, logical-vs-byte hash domains, zero-row shapes, sidecar inventory, replay equations, dan tamper oracle untuk EM7/EM8/EM10. “Artifact names proposal” bukan contract executable. Perlu versioned artifact spec per stage/amendemen. |
| E7R1-07 | **BLOCKING-DESIGN** | Workspace/fencing/resume identity belum exact | Belum jelas apakah workspace per stage atau chain, bagaimana input binding hash dihitung, bagaimana lock/fence owner/run token dipakai lintas stage, bagaimana crash window antar-stage dibedakan, dan kapan workspace boleh reuse/discard. Recovery vocabulary bagus, tetapi implementation memerlukan state transition + persistence schema exact. |
| E7R1-08 | OWNER-GATE + blocking sequencing | Dependency pada EM6/WS-01/WS-02 | Structural gate R3-14 disebut benar, tetapi EM6 streaming belum implementation. Interface metadata/archive final belum stable. Lane 23 benar mewajibkan owner sequencing. Test doubles boleh untuk unit, tetapi chain integration tidak boleh diklaim sebelum WS-01/WS-02 artifacts nyata. |
| E7R1-09 | **BLOCKING-DESIGN** | Boundary-aware invariant algebra belum machine-checkable | Prinsip copied exact once/archive-only complement/baseline exact once benar, tetapi belum ada equation matrix per table/domain: inventory, receivable, cash, journal, sales/payment allocations, movement lineage, reference-copy non-authority, complement digest. Negative oracle `+10/-4/-2` bagus sebagai contoh, bukan complete matrix. Copy-forward correctness tidak boleh hanya prose. |
| E7R1-10 | OWNER-GATE | Evidence cadence compatibility-vs-consolidated | Desain benar tidak memutuskan. Namun production feasibility sangat bergantung pada keputusan ini. Owner harus memilih setelah measurement; implementation lane tidak boleh memulai final orchestrator sebelum versioning cadence diputuskan atau dimandatkan dual-path explicit. |
| E7R1-11 | **BLOCKING-DESIGN** | CLI/API orchestrator contract belum versioned | Lane menyebut prepare/finalize split tetapi belum ada command names, args, exit codes, serialized results, idempotency keys, artifact root layout, state machine exposure, atau compatibility story dengan orchestrator frozen current. Perlu versioned contract exact sebelum implementation. |
| E7R1-12 | **BLOCKING-DESIGN** | EM9 runtime writer matrix generation under-specified | Requirement “generated/verified dari inventory exact” benar, tetapi belum ada inventory source of truth, static/dynamic classification rules, false-positive policy, atau how unsupported writers are proven absent. Ini correctness boundary activation dan tidak boleh checklist manual implicit. |
| E7R1-13 | **BLOCKING-DESIGN** | EM10 exact stock/projection semantics unresolved | Desain benar menandai `SUM(qty_scaled)/1000000.0` sebagai audit risk, tetapi belum ada authoritative decision apakah projection ini compatibility-only, bagaimana exact quantity authority dibaca, atau remediation schema/consumer contract. Ini bukan sekadar performance item; ini correctness gate sebelum retirement. |
| E7R1-14 | **BLOCKING-DESIGN** | Scale matrix combinatorial tidak executable literal | Matrix 4 scales × 2 modes × 4 stages × closure scenarios × repetitions dapat meledak. Desain menyebut minima tetapi tidak menentukan reduced-order priority, mana closure depths wajib per scale, mana repetisi cukup, atau bagaimana failure environmental menghasilkan partial-but-valid evidence. Perlu measurement plan exact agar lane tidak cherry-pick atau endless. |
| E7R1-15 | MEASUREMENT-REQUIRED + design gap | Native/temp SQLite metrics portability | Desain benar meminta native/temp measurement, tetapi “bila tersedia” terlalu lembut untuk acceptance. Harus ada per-platform fallback exact: compile/runtime SQLite mem stats, temp file accounting, query-plan proxy, atau declared unsupported dengan owner impact. Jika tidak, acceptance memory proof bisa gameable. |
| E7R1-16 | MEASUREMENT-REQUIRED + design gap | Final-lock representativeness | Final-lock pada derived target offline tidak otomatis merepresentasikan operational cutover. Perlu contention/reopen writer gate simulation, checkpoint/truncate behavior, backup final, startup smoke, dan read/write concurrency posture. Desain menyebut sebagian, tetapi acceptance harus memisahkan offline derived lock dari operational activation lock. |
| E7R1-17 | **BLOCKING-DESIGN** | Schema migration-load proof belum exact | Copy-forward design punya schema inventory/migration-load proof; EM7+ menyebut schema inventory tetapi belum menjelaskan bagaimana SQLite `schema_version`/user version/control tables/checkpoint state dimigrasikan pada derived target. Perlu inventory object-by-object dan proof no temporary/unregistered objects. |
| E7R1-18 | OWNER-GATE | Data protection/disposable-copy custody | Desain menyebut inventory tetapi final retention/destruction/evidence custody adalah owner/WS-00/WS-03d boundary. Jangan ditutup di lane implementation. Harus masuk owner packet sebelum production-copy rehearsal. |
| E7R1-19 | RESOLVED-DIRECTION | Federated identity/lineage constraints | Desain konsisten: tidak reset highwater, tidak auto-remap, exact-side rows baru `EXACT_NEW`, crossing equivalence tetap gate WS-03e/G4. Tidak boleh dilonggarkan. |
| E7R1-20 | RESOLVED-DIRECTION | Rollback posture | Pemisahan pre-seal discard, post-seal pre-cutover nonactivation, dan post-cutover restore-only benar. Direct in-place fallback tidak direkomendasikan; owner dapat meminta research, tetapi equivalence tidak boleh diasumsikan. |
| E7R1-21 | RESOLVED-DIRECTION | Lane prompt dispatch discipline | Lane 23 benar menyebut dirinya dispatch-only, precondition keras, no parallel write, no owner decision, no push, no production GO. Ini mencegah prompt menjadi semantic authority. |
| E7R1-22 | RESOLVED-DIRECTION | Verification docs-only | Placeholder sementara ditutup sebelum commit final; output `npm run verify` exact dicatat pada desain §14 dan review §9. |
| E7R1-23 | OWNER-GATE | Artifact names proposal belum ratified | Desain sudah menyatakan proposal, tetapi lane harus memperlakukan semua nama/format sebagai blocking ratification, bukan contract final. Lane 23 sudah melakukannya; jangan mengubah wording menjadi “implement exactly” sebelum owner approval. |
| E7R1-24 | RESOLVED-DIRECTION | No threshold pretense | Desain/lane benar menyatakan memory posture 512 MiB/RSS sebagai measurement budget awal, bukan owner-approved production threshold. Ini konsisten dengan XG-07. |

## 4. Penilaian terhadap consistency authority

### 4.1 WS-03 / temporal lexicon

Dokumen desain memakai canon `E0` dan `B0` serta tidak memakai spelling legacy untuk artifact baru. Tidak ditemukan usaha mengubah partition enum, precedence, atau gate register. Konsisten.

### 4.2 EM6 R3

Desain mengikat EM7 ke structural committed-evidence gate R3-14 dan tidak meminta EM7 full row replay sebagai gate. Ini konsisten. Risiko utamanya adalah dependency timing: EM6 streaming belum implementation, sehingga test doubles tidak boleh disebut chain proof.

### 4.3 Copy-forward

Desain benar membawa `CF-SCALE-PROD-1`, closure inflation, lineage depths, mutable churn, boundary exact `E0`, dan fallback decision interaction. Tetapi invariant algebra belum cukup machine-checkable. Ini hole desain, bukan konflik authority.

### 4.4 Federated bridge

Desain benar tidak mengklaim crossing equivalence; ia hanya menyediakan handoff constraints. Owner gates mutation ledger/lineage dan WS-03e tetap terbuka. Konsisten.

### 4.5 Program R2

Acceptance criteria memisahkan EM6-only, EM7+ fixture implementation-complete, production-copy rehearsal evidence, dan final owner GO. Ini alignment yang benar. Tidak ada production GO implicit.

## 5. Amendemen minimum sebelum implementation freeze boleh dibuka

Berikut bukan optional polish; semua adalah precondition desain:

1. **Publication/schema contract.** Object inventory, shadow naming/file placement, publication order, index build timing, schema versions, final marker, no-temporary-object proof, dan behavior crash tiap step.
2. **Artifact/digest specs.** Versioned per-stage evidence shapes, canonical row encoding, hash domains, zero-row behavior, sidecars, replay equations, tamper oracle.
3. **Workspace/state persistence.** Per-stage-vs-chain workspace identity, input/execution binding algorithms, lock/fence ownership, resume transitions, cleanup/retention matrix.
4. **Invariant equation matrix.** Copy-forward boundary-aware equations per domain plus fallback full-coverage equations dan negative oracle catalog.
5. **CLI/API contract.** Prepare/finalize command surface, serialized results, exit/error taxonomy, idempotency, artifact layout, compatibility/migration dari orchestrator frozen.
6. **Scale measurement plan.** Reduced-order matrix exact: scale/mode/stage/closure/lineage/repetition priority, environmental failure semantics, machine-readable report schema.
7. **EM9 writer inventory contract.** Generated writer/consumer inventory source, exactness proof, unsupported writer policy.
8. **EM10 exact projection decision.** Audit/contract apakah REAL compatibility projection boleh ada dan bagaimana exact authority dibaca.
9. **SQLite metrics fallback.** Per-platform measurement method dan non-gameable acceptance evidence.
10. **Owner cadence decision.** Compatibility vs consolidated evidence cadence atau explicit dual implementation mandate.

Sampai sepuluh item itu diamendemen/diratifikasi, lane 23 tidak boleh mulai implementation meskipun owner secara umum berkata “lanjutkan”; owner dispatch harus menjawab hole ini atau menyatakan explicitly item mana yang boleh dikerjakan sebagai design-amendment lane lanjutan.

## 6. Owner packet yang harus dibawa

Owner tidak boleh hanya diberi pertanyaan generic “setuju?”. Packet minimum:

- ringkasan monolithic failure EM7–EM10 dan cost evidence EM6;
- pilihan derived-target/shadow architecture vs direct in-place research/fallback;
- artifact format/version names dan trust-chain layout;
- evidence cadence compatibility vs consolidated dengan measured cost setelah harness awal;
- schema/publication strategy;
- copy-forward/fallback branch policy dan closure-inflation implications;
- data protection/disposable-copy custody;
- numeric production thresholds setelah measurement 100k–1M dan production-copy rehearsal;
- final production GO decision tetap terpisah di G7.

## 7. Penilaian lane prompt

Lane 23 cukup ketat pada precondition, mission, non-violable decisions, TDD order, test plan, acceptance, out-of-scope, risks, dan output. Dua peringatan:

1. lane prompt tidak boleh dibaca sebagai authorization implementasi sekarang; precondition owner gate adalah bagian contract;
2. order implementation yang sangat panjang tetap membutuhkan owner ratification artifact details, bukan hanya ratification umum.

Dengan catatan itu, lane prompt cocok sebagai dispatch candidate setelah amendemen blocking ditutup.

## 8. Acceptance dokumen lane ini

Dokumen desain dan lane prompt memenuhi tujuan lane desain: inventory chain, data sizes/dependencies, failure modes monolithic, streaming/chunking/resume requirements, artifact binding to EM6 evidence, copy-forward/federated interaction, measurement harness, memory/disk/WAL/final-lock budget posture, rollback/recovery, owner gates, dan acceptance separation EM6-only vs production GO.

Mereka **tidak** memenuhi standar implementation-ready karena blocking design holes di atas. Ini bukan kegagalan lane desain; itu disposition yang benar untuk contract evaluation pertama. Yang tidak boleh terjadi adalah artifact ini dipakai sebagai bukti bahwa implementation boleh mulai tanpa owner ratification detail.

## 9. Verification lane docs-only

Perintah wajib: `npm run verify`.

Worktree fresh awalnya tidak mempunyai `node_modules`, sehingga remediasi environment dilakukan dengan `npm ci --ignore-scripts`. Output: 27 packages ditambahkan, 28 packages diaudit, 0 vulnerabilities. Perintah ini tidak mengubah `package.json` atau `package-lock.json`.

Run final `npm run verify` **PASS**. Angka `duration_ms` disalin sebagai bookkeeping setelah run; bookkeeping ini tidak mengubah kontrak/design/lane yang diverifikasi:

```text
npm run typecheck                 PASS (tsc --noEmit)
npm run check:exact-money-static  PASS (hanya baselined debt existing)
npm test                          PASS
tests 1941
suites 0
pass 1941
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 86959.6607
```

Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation EM7–EM10 streaming.

## 10. Bottom line

Desain EM7+ adalah arah yang benar tetapi masih contract candidate. Lane 23 adalah dispatch candidate yang aman karena menutup implementation di belakang owner gate. Verdict R1 final: **NO-GO untuk implementation sekarang; lanjut hanya untuk owner adjudication/amendment round berikutnya; production migration GO not granted**.
