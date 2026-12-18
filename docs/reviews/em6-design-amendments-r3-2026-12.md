# Changelog amendemen desain EM6 streaming r3

Tanggal: 2026-12
Status: **docs-only amendment selesai; implementation freeze tetap tertutup menunggu owner gate Patrick**
Scope lane: amendemen authoritative terhadap `docs/ops/em6-streaming-redesign-2026-12.md`, `lane-prompts/post-migration/18-em6-streaming-fix.md`, penyesuaian coupling `docs/ops/ws01-scale-cost-fix-design-2026-12.md`, koreksi authority scalar `docs/reviews/em6-canonical-characterization-2026-12.md`, dan changelog ini. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
Sumber finding: `docs/reviews/em6-design-adversarial-r2-2026-12.md` item R2-01..R2-15.

## Ringkasan verdict amendemen

Seluruh hole R2-01..R2-15 telah dijawab sebagai kontrak desain/lane yang explicit. “Resolved” di dokumen ini berarti **dokumentasi sekarang memilih semantics/protokol/interface dan menyebut test/gate implementasinya**; bukan klaim implementation ada, bukan owner approval, dan bukan production GO.

Keputusan besar r3:

1. report `preconditionEvidenceHash` memakai **initial scan-validation model** sehingga renewal execution evidence tidak mengubah report checksum;
2. post-commit trust anchor adalah immutable database report+metadata plus sealed archive/sidecars, bukan live recompute atau workspace;
3. archive replay mempunyai digest equation per scalar/spec/column/row dan small canonical sidecars inspectable;
4. writer-stop/fencing dibedakan tegas antara persistent technical fence dan operational writer-stop non-cryptographic;
5. final transaction tidak lagi disebut cheap constant-time; ia adalah minimized atomic write transaction dengan cost classification dan measurement/owner-threshold gate;
6. WS-01 harus menyediakan streaming/count/hash/accessor contract sebelum WS-02; `ReadonlyMap` total bukan production path;
7. runtime API/descriptors/errors/accessors/manifest/row transport ditulis sebagai versioned contract exact;
8. canonical characterization success scalar dikoreksi ke pinned artifact authority `25/901`.

## Traceability per item R2

| Item | Disposisi r3 | Resolusi dan lokasi kontrak |
|---|---|---|
| R2-01 renewal/checksum semantics | **Resolved in design** | Initial scan-validation model dipilih. Report root `preconditionEvidenceHash` frozen pada preflight scan-validation pertama; current/final artifact hash berada di current execution binding, manifest, metadata, validation token, dan runtime result. Final memeriksa initial dan current equality terpisah. Lihat desain §0.1/R3-01, §3.1, §3.6.0, §6.4; lane “Kontrak amendemen r3” item 1, keputusan 9, order 8, test 14. |
| R2-02 post-commit trust chain | **Resolved in design** | Live recompute data binding setelah commit dilarang. Recovery post-commit memverifikasi immutable report+metadata ↔ manifest/sidecars/chunks/chains ↔ consumption marker. Workspace hanya diagnostic post-commit; workspace absent dengan committed evidence complete tetap `final_committed`, sedangkan pre-commit workspace absent/corrupt fail closed. Retention/cleanup workspace didefinisikan. Lihat desain §0.1/R3-02, §3.6.1, §4.3; lane item 2, order 9–10, test 22. |
| R2-03 archive replay digest equation | **Resolved in design** | Digest equation exact kini menetapkan sumber setiap scalar/spec/column/row field: conversion spec hash-bound sidecar, execution contract, projected staging counts dengan final equality abort, initial precondition hash, independent counters/hashes, archive rows, dan cross ranges. `input-inventory.json`, `conversion-spec.json`, dan `execution-contract.json` menjadi sidecars wajib. Negative scalar/spec/staging tamper tests wajib. Lihat desain §0.1/R3-03, §2.2.3, §3.6, §4.1–4.2, §6.4; lane item 3, order 7, test 8. |
| R2-04 writer-stop/fencing | **Resolved in design** | Persistent monotonic fence sidecar/token/events didefinisikan, termasuk acquire/resume/release/verify points dan quarantine conditions. Dokumen juga menyatakan limit epistemiknya: fence tidak membuktikan writer noncompliant; operational writer-stop tetap correctness boundary non-cryptographic dan cheap equality bukan freshness proof. Bukti gap crash/resume yang acceptable didefinisikan. Lihat desain §0.1/R3-04, §3.1.1; lane item 4, order 3. |
| R2-05 final cheap transaction | **Resolved in design** | “Cheap” diganti menjadi minimized atomic transaction. Setiap langkah diklasifikasikan constant/linear; full validation keluar dari write transaction; linear mutation/insert/coverage/FK yang tersisa harus indexed dan diukur. Production numeric threshold tidak dipretendkan; owner harus meratifikasi setelah measurement/rehearsal. Lihat desain §0.1/R3-05, §3.6.0a; lane item 5, order 8, test 21. |
| R2-06 SQLite/query memory proof | **Resolved in design** | Query/index contract sekarang menetapkan clustered logical evidence primary key, covering writeback/projection keys, access-path matrix per final/staging/cross/archive operation, larangan per-row full scan/temp B-tree unbounded, `EXPLAIN QUERY PLAN` regression, temp-store/cache/mmap posture, dan native/temp byte measurement. Lihat desain §0.1/R3-06, §3.3, §5; lane item 6, order 3/8. |
| R2-07 inventory canonicalization/versioning | **Resolved in design** | `em6-canonical-json-small/v1` didefinisikan byte-exact dengan algorithm labels untuk inventory/spec/data/execution binding. Runtime Node/V8/SQLite/driver/collation/platform/zlib policy masuk inventory; unknown input/version fail closed; v2 memerlukan owner-approved compatibility document; inventory/spec sidecars inspectable wajib. Lihat desain §0.1/R3-07, §2.2.3; lane item 7, keputusan 2. |
| R2-08 WS-01 coupling | **Resolved in design; precondition owner/sequencing gate remains** | Keputusan r3: WS-01 harus diamendemen menjadi streaming/count/hash/accessor contract sebelum WS-02 implementation. 1 MiB tetap input artifact budget tetapi bukan lisensi `ReadonlyMap` total pada production path. WS-01 design §0/§7.4 dan lane 18 precondition/order 4 sama-sama diamendemen sehingga tidak ada runtime interface negotiation. Lihat desain EM6 §0.1/R3-08; WS-01 design amendemen r3; lane item 8 dan precondition 1. |
| R2-09 relocation audit home | **Resolved in design** | Relocation post-commit adalah packaging operation eksternal; immutable DB metadata tidak berubah. `relocation-events.jsonl` versioned sidecar menjadi audit home chain-of-custody dan ikut evidence package, tetapi verification tetap content-hash-only. Workspace mirror hanya diagnostic. Lihat desain §0.1/R3-09, §4.1.1; lane item 9, output 4. |
| R2-10 failure-state machine | **Resolved in design** | State machine menambah `conversion_failed_evidence_sealed`, `cross_failed_evidence_sealed`, dan `preflight_failed`. Failure archive diagnostic immutable/uncommitted, retention/retry/cleanup didefinisikan; owner correction/input change menghasilkan data binding dan workspace baru. Lihat desain §0.1/R3-10, §3.6.1; lane item 10, order 9. |
| R2-11 canonical JSONL byte proof | **Resolved in design** | Replay/accessor wajib parse lalu canonical re-emit setiap row dan membandingkan `emitCanonicalRow(row) + "\n"` byte-per-byte dengan raw line. Parse-equivalent noncanonical JSON fail closed. Artifact hashes memakai raw bytes; logical digest canonical re-emission; karena byte equality wajib, archive valid tidak menyisakan ambiguity. Lihat desain §0.1/R3-11, §4.1; lane item 11, order 7, test 8. |
| R2-12 zero rows/zero chunks | **Resolved in design** | Empty evidence format didefinisikan total: no chunks, `chunkCount=0`, `chunkDescriptors=[]`, chain0 values, payload domain hash, empty ranges tanpa `firstSeq`/`lastSeq`, first chunk indexing bila non-empty, dan golden test. Semantic rejection database kosong tetap input-validation terpisah. Lihat desain §0.1/R3-12, §4.1, §6.4; lane item 12, order 7, test 22. |
| R2-13 runtime API compatibility | **Resolved in design** | Section 6.4 sekarang menuliskan exact TypeScript contracts untuk run result, column summary, archive/workspace descriptors, failure/quarantine errors, accessor options, row union, sequence ranges, chunk descriptors, manifest, dan streaming accessors, termasuk serialized JSON versioning dan compatibility tests. Lihat desain §0.1/R3-13, §6.4; lane item 13, order 9, test 16. |
| R2-14 EM7 validation boundary | **Resolved in design** | EM7 wajib structural committed-evidence gate sebelum dual-write: metadata/manifest/sidecars/chunk presence/compressed hashes/chains/whole-payload hash. EM7 tidak wajib full row replay karena itu verifier/backup audit, tetapi archive missing/corrupt fail closed. Decision table untuk streaming valid/missing/legacy/corrupt/unknown ditulis. Lihat desain §0.1/R3-14, §6.1–6.3; lane item 14, order 10–11. |
| R2-15 characterization docs inconsistency | **Resolved in docs** | Tabel prose success fixture dikoreksi dari `25/25` menjadi `25/901`; failure tetap `25/25`. Pinned JSON artifact dinyatakan satu-satunya authority machine-readable dan static consistency test wajib. Lihat `docs/reviews/em6-canonical-characterization-2026-12.md` §5.1, desain §0.1/R3-15, lane item 15/order 1. |

## Hal yang dipertahankan dari r2

Amendemen ini sengaja tidak membuang arah yang sudah benar: digest v1 byte-exact, duplikasi logical rows, physical row-major scan dengan logical column-major evidence, data/execution binding split, archive replay authoritative, logical/artifact/whole-payload hash separation, workspace migration-only, recovery post-commit first-class, verifier streaming backward-compatible, dan scope acceptance EM6-only.

## Konsistensi tambahan yang dikoreksi

- Column/row canonical key-order examples kini memuat `ownerCorrectedCount` serta conditional `ownerCorrectionEvidenceHash`/`reconstructionEvidenceHash` sesuai sparse contract pasca-WS-01.
- Report `mutable` replay didefinisikan sebagai `reportMutableEffective`, bukan raw conversion-spec mutable, sehingga override cash sessions tidak hilang.
- `sourceHash` dibedakan dari `exactOutputHash`: ia direcompute untuk persistence/evidence metadata tetapi tidak otomatis masuk report digest kecuali shape baseline memang memuatnya.
- Fence schema menyimpan `owner_run_token_hash`, bukan bearer token mentah.
- Final validation token sekarang memuat initial/current precondition hash dan initial/current execution binding hash.
- Metadata immutable memakai nama current binding/precondition hash; current pada commit adalah final execution context.
- Controlled renewal re-seal mencakup execution-contract sidecar, bukan hanya manifest.
- Manifest chunk list dinamai `chunkDescriptors` konsisten dengan zero-chunk contract.
- `execution-contract.json` dikunci sebagai immutable scan/projection replay contract; renewal tidak me-rewrite sidecar itu, sehingga tidak ada crash window inconsistent contract/manifest. Current renewal execution context berada pada append-only manifest events.
- Runtime row values dikembalikan ke tipe legacy exact (`string | null` untuk source/evidence/unconvertible values; `proposedOwnerAction` union exact), conditional provenance tetap sparse; failure error dibuat discriminated union sehingga preflight failure tidak dipaksa memiliki report/binding hash yang belum ada; `executionBindingEvents` mempunyai event shape exact, execution-window/backup/drill context, dan continuity rules.
- Runtime `stagingCounts` dibuat exact union: empat key fixed untuk success dan serialized `{}` untuk failure; runtime column summary dinyatakan superset metadata, bukan penambahan field digest v1.
- Archive write order sidecars/chunks/manifest dibuat exact; consumption marker final harus memuat current precondition/execution binding hash agar post-commit verification tidak circular.

## Residual owner-gate disposition exact

Tidak ada residual design hole R2 yang dibiarkan “implicit”. Yang tersisa adalah **owner-gate keputusan/operasional**, bukan kebebasan implementer:

| Gate | Status exact | Kondisi pelepasan |
|---|---|---|
| G-R3-A implementation dispatch WS-02 | **BLOCKING / OPEN** | Patrick harus tertulis meratifikasi amendemen r3, khususnya initial scan-validation checksum semantics, persistent fence + operational writer-stop boundary, archive sidecar/trust-chain layout, dan keputusan WS-01 streaming/count/hash/accessor. Lane 18 tetap STOP sampai Patrick explicitly membuka freeze implementation untuk WS-02. |
| G-R3-B WS-01 sequencing/interface | **BLOCKING / OPEN** | WS-01 streaming/count/hash/accessor contract harus selesai atau minimal terratifikasi sebagai contract amendment sebelum coding WS-02. Jika WS-01 final tetap hanya mengekspos production `ReadonlyMap` total, lane 18 tidak boleh mulai. |
| G-R3-C operational writer-stop evidence | **BLOCKING / OPEN** | Owner/operator harus menyetujui prosedur writer-stop dan evidence inventory/deployment-controller yang dipakai untuk crash gap. Desain secara eksplisit tidak mengklaim freshness proof cryptographic terhadap writer noncompliant. |
| G-R3-D evidence package retention/relocation | **BLOCKING sebelum merge acceptance lane** | Owner/operator harus meratifikasi retention workspace/archive, sidecars yang masuk evidence package, relocation chain-of-custody, dan kapan cleanup manual boleh terjadi. |
| G-R3-E production final-lock/WAL numeric thresholds | **BLOCKING sebelum production cutover, bukan blocker untuk mulai implementation** | Tidak ada threshold production yang boleh diklaim dari desain. Owner harus menilai measurement 100k/250k/500k/1M plus production-copy rehearsal dan menetapkan/menerima numeric final write-lock, rollback, WAL, checkpoint, dan window slack threshold sebelum cutover. |
| G-R3-F production GO | **BLOCKING / NOT GRANTED** | Bahkan bila WS-02 implementation hijau, acceptance tetap EM6-only. Production migration chain belum GO sampai EM7+ production-scale diukur/diredesain dan seluruh gate program diputuskan Patrick. |

Exact disposition: **implementation freeze tetap tertutup**. Dokumen ini tidak membuka freeze dan tidak menggantikan persetujuan Patrick.

## Verification lane docs-only

Perintah wajib: `npm run verify`.

Run pertama pada worktree fresh gagal environmental sebelum typecheck/test berjalan karena dependency belum terinstall:

```text
> kasir-sendiri@0.1.0 typecheck
> tsc --noEmit

'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Remediasi environment mengikuti preseden r2: `npm ci --ignore-scripts`. Output: 27 packages ditambahkan, 28 packages diaudit, 0 vulnerabilities. Perintah ini hanya membuat `node_modules`; `package.json` dan `package-lock.json` tidak berubah.

Run setelah remediasi environment dan run final setelah seluruh edit kontrak/design/lane r3 sama-sama **PASS**. Angka `duration_ms` di bawah adalah bookkeeping evidence yang disalin setelah run final tersebut; bookkeeping ini tidak mengubah kontrak/design/lane yang diverifikasi. Bukti run final:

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
duration_ms 45057.7016
```

Karena lane ini docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation EM6 streaming.

## Batas dokumen

Changelog ini adalah traceability amendemen, bukan adversarial review baru dan bukan owner approval. Reviewer berikutnya tetap harus membaca desain r3 secara adversarial sebelum implementation freeze dibuka. Production migration tetap jauh dari GO.
