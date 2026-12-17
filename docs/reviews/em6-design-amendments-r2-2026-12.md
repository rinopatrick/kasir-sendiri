# Changelog amendemen desain EM6 streaming r2

Tanggal: 2026-12
Status: **docs-only amendment selesai; implementation freeze tetap tertutup**
Scope lane: revisi `docs/ops/em6-streaming-redesign-2026-12.md`, revisi `lane-prompts/post-migration/18-em6-streaming-fix.md`, dan changelog ini. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
Sumber finding: `docs/reviews/em6-streaming-design-adversarial-2026-12.md`.

## Ringkasan keputusan amendemen

Desain EM6 streaming telah diamendemen substantif terhadap seluruh fatal finding F-01..F-06 dan required amendments A-01..A-18. Arah desain yang semula benar tetap dipertahankan: digest v1 byte-exact, duplikasi logical rows, physical row-major scan dengan logical column-major evidence, batch checkpoint workspace, archive seal sebelum final transaction, artifact consumption atomic, fraud-payment input binding, uncompressed canonical bytes sebagai logical identity, dan workspace bukan runtime authority.

Amendemen r2 mengubah desain dari “arah streaming yang masih ambigu” menjadi kontrak implementasi yang lebih exact:

1. input inventory `em6-input-inventory/v1`, conversion-spec hash, fraud-payment digest, owner-correction binding, sparse/null/presence tri-state, dan canonical byte micro-contract ditulis eksplisit;
2. memory proof tidak lagi menganggap cross evidence atau owner corrections kecil; keduanya unbounded `O(N)` dan harus streaming/indexed;
3. data binding dan execution binding dipisah, dengan renewal window/artifact sebagai event auditable yang tidak menghapus scan state;
4. archive replay authoritative wajib membuktikan rows dapat merekonstruksi report digest sebelum manifest final/final transaction;
5. logical row chain dan gzip artifact byte chain dipisah;
6. recovery state machine mencakup post-commit/pre-response crash dan quarantine;
7. full validation akhir dipindah pre-final; final transaction hanya cheap equality/state checks plus writes yang sudah disiapkan;
8. path portability, crash reconciliation, workspace locking/fencing, ATTACH lifecycle, runtime API kecil, measurement acceptance, dan EM6-only scope warning dikunci;
9. lane 18 ditulis ulang sebagai implementasi TDD serial dengan precondition owner gate dan test/acceptance matrix yang sesuai amendemen.

“Terselesaikan” dalam dokumen ini berarti **desain/lane prompt sekarang memuat kontrak implementasi dan test acceptance yang diminta finding**. Ini bukan klaim implementation sudah ada atau production migration sudah GO.

## Matriks fatal findings

| Finding | Status r2 | Resolusi substantif dan lokasi kontrak |
|---|---|---|
| F-01 memory proof invalid | **Resolved in design** | Cross evidence, fraud evidence, owner corrections, dan correction provenance dinyatakan unbounded `O(N)`; array/map total dilarang; owner-correction artifact harus streaming/indexed ke workspace; formula memory memakai `Xbatch` batch aktif; SQLite native memory/RSS ikut dihitung; adversarial fixtures 100% cross rejection dan correction saturation wajib. Lihat desain §2.5, §3.5.2, §5; lane keputusan 7, order 4/12, test 19–20. |
| F-02 post-commit crash tidak recoverable | **Resolved in design** | Resume wajib recovery reconcile sebelum artifact validation. State legal mencakup `final_committed` dan `quarantined`; post-commit/pre-response crash tidak scan/consume/DDL ulang, melainkan membaca committed report+metadata+archive dan mengembalikan descriptor kecil. Lihat desain §3.6.1, §6.4; lane keputusan 13, order 9, test 13. |
| F-03 archive chain tidak mengikat rows ke report checksum | **Resolved in design** | Archive sealed menjadi authoritative row-level evidence. Sebelum manifest final/final transaction seluruh archive dibaca ulang dari disk, didecompress, di-parse, divalidasi sequence/ranges/count/schema, dan direplay menjadi report digest v1 dengan duplikasi logical rows. Workspace checksum hanya diagnostic. `whole_payload_uncompressed_sha256` didefinisikan domain-separated/versioned dan terpisah. Negative valid-gzip-wrong-order wajib. Lihat desain §3.6, §4.2, §7.2; lane keputusan 10, order 7, test 8–9. |
| F-04 execution-window binding menghilangkan resume setelah expiry | **Resolved in design** | `em6_data_binding_hash` dan `em6_execution_binding_hash` dipisah. Resume mengikat data/content identity, bukan window/path. Renewal artifact/window diizinkan hanya dengan data binding byte-equal, writer-stop continuity terbukti, backup setara, owner approval, dan renewal event auditable. Manifest renewal re-seal controlled didefinisikan sehingga execution evidence baru tidak menulis ulang chunks atau mengubah report digest. Renewal after data change quarantine. Lihat desain §3.1, §3.6.0; lane keputusan 9, order 3/7/9, test 14. |
| F-05 input/presence contract tidak implementable | **Resolved in design** | `em6-input-inventory/v1` sekarang mendefinisikan input, metode binding, conversion-spec hash, semantic snapshot binding, owner-correction artifact hash/version/count, algorithm labels, dan fraud digest exact memakai domain `kasir-sendiri/em6-fraud-payment-input/v1\0`, `ORDER BY allocation_id`, canonical row encoding, bigint representation, dan per-row digest chain. Optional report fields memakai tri-state absent/null/value atau canonical sparse bytes; SQL NULL tidak boleh menebak absence. Golden vectors wajib mencakup owner_corrected/rejected/already_exact/null_preserved/absent/explicit-null. Lihat desain §2.2.1–2.2.2; lane keputusan 2–3, order 1–2, test 3/5. |
| F-06 cash post-DDL row-shape drift | **Resolved in design** | `source_row_hash` didefinisikan atas legacy post-DDL source row shape, bukan row pra-DDL apa adanya. Untuk `cash_sessions`, projection menyintesis `opening_float_minor`, `expected_cash_minor`, `counted_cash_minor`, `difference_minor` sebagai present-null bila scan pre-DDL. Key set exact movements/sale/payment/cash ditulis dan EM7 tidak boleh diubah untuk menyesuaikan drift. Lihat desain §3.5.1; lane order 6, test 6. |

## Matriks required amendments tambahan

| Amendment | Status r2 | Resolusi dan lokasi kontrak |
|---|---|---|
| A-07 pre-final validation/final cheap transaction | **Resolved in design** | Full semantic/fraud/content validation terakhir dilakukan pre-final sebelum `BEGIN IMMEDIATE`; final transaction hanya cheap equality/state checks, artifact consumption, DDL, set/batched SQL mutation, staging insert, coverage/FK validation, report summary, metadata. Artifact consumption tetap atomic dengan migration commit/rollback. Lihat desain §3.6; lane order 8, test 21. |
| A-08 verifier backward compatibility | **Resolved in design** | Klaim “legacy embedded row evidence” dihapus. Legacy layout berarti metadata streaming absent dikenali eksplisit, verifier semantic-recalculate bila state valid, atau menolak dengan reason row-level evidence legacy tidak portable/tersedia. Unknown/corrupt streaming metadata bukan silent fallback. Lihat desain §6.1–6.2; lane order 11. |
| A-09 logical vs artifact chain | **Resolved in design** | `logical_row_chain_digest` dihitung dari uncompressed canonical row/sequence identity; `artifact_byte_chain_digest` dihitung dari compressed artifact bytes; `whole_payload_uncompressed_sha256` terpisah. Verifier dapat membedakan logical rows valid tetapi packaging corrupt/recompressed. Lihat desain §4.2–4.3; lane order 7/10, test 9. |
| A-10 path/artifact-root portability | **Resolved in design; owner ratification still required** | Desain explicitly memilih content-hash portability, bukan hard-pin path. Logical relative locator dinormalisasi NFC/forward slash/no `..`/no absolute drive/UNC/no symlink escape, dengan collision case policy. Artifact root tidak masuk digest/data binding. Relocation hanya melalui `relocate-evidence` verify-then-record; content/hash mismatch tetap fail closed. Lihat desain §4.1.1. Keputusan ini harus diratifikasi owner karena adversarial review meminta tradeoff explicit. |
| A-11 canonical byte micro-contract | **Resolved in design** | UTF-16 key ordering, escaping, undefined omission, absent/null distinction, bigint decimal string pada report canonical, number spelling/negative zero, array order, explicit undefined element, array holes, sparse cross objects, chunk-boundary irrelevance, scalar success/failure exact, dan manifest root-only `manifestHash` omission ditulis. Lihat desain §2.2–2.2.1; lane order 2, test 1/5. |
| A-12 ordering/index/keyset contract | **Resolved in design** | Logical order `ALL_COLUMNS` + `ORDER BY rowIdColumn`; covering/logical index `(column_ordinal, table_row_ordinal)`; typed integer/text key; SQL collation equality; null/duplicate/unsupported row-id rejection; keyset source scan no offset; regression integer `1,2,10`, numeric-looking text, Unicode/case. Lihat desain §2.3–2.4, §3.3; lane order 5, test 4. |
| A-13 archive manifest/state reconciliation | **Resolved in design** | Heterogeneous conversion/cross rows dibedakan schema/sequence ranges, chunk constants frozen/versioned, crash after chunk rename/checkpoint/manifest/archive-state/sealed-files cases didefinisikan verify-then-adopt atau quarantine, never overwrite silent. Lihat desain §4.1.2, §3.6.1; lane test 13. |
| A-14 workspace/process concurrency + ATTACH lifecycle | **Resolved in design** | Workspace exclusive inter-process lock, owner token, fencing epoch, WAL/FULL/checkpoint/cache/temp/mmap posture, corrupt fail-closed, attach+verify sebelum `BEGIN IMMEDIATE`, detach setelah transaction dalam `finally`, attach failure tidak meninggalkan consumption marker. Lihat desain §3.3; lane order 3, test 11–12. |
| A-15 final transaction/WAL/lock measurement | **Resolved in design** | Metrics wajib: final write-lock duration, pre-final validation time outside transaction, cheap in-transaction validation time, WAL bytes, checkpoint time, insert-select per table, rollback time forced failure, commit-to-response gap, maximum artifact/window slack, disk/memory per phase. Lihat desain §5, §7.4; lane order 8/12, test 21. |
| A-16 EM6-only scope warning | **Resolved in design** | Desain dan lane menyatakan acceptance scale/memory hanya EM6-only; EM7/EM8/EM9/EM10 small-fixture compatibility bukan bukti production feasibility. Production chain belum GO sampai downstream diukur/diredesain. Lihat desain §0 keputusan 11, §9 acceptance; lane keputusan 17, out of scope, acceptance akhir. |
| A-17 writer-stop continuity runtime control | **Resolved in design** | Continuity sekarang runtime control: process lock dipertahankan selama process hidup, re-acquired pada resume, writer inventory re-check pada resume/renewal/pre-final, fencing/ownership verification, quarantine bila continuity tidak terbukti. Crash sendiri tidak otomatis membatalkan resume; crash plus bukti continuity hilang adalah quarantine. Batas revert-to-identical attack dinyatakan explicit. Lihat desain §3.1, §3.3; lane order 3/9, test 11/13–14. |
| A-18 runtime API compatibility | **Resolved in design** | `ExactMoneyEm6RunResult` versioned small result didefinisikan; tidak ada `rows` pada success/error. `reportHash` tetap nilai legacy checksum/report hash. Error lama `error.report.rows` sengaja dihapus; quarantine memakai error terpisah. Streaming accessors dan consumer inventory ditulis. Lihat desain §6.4; lane order 9, test 16. |

## Nonfatal findings

| Nonfatal ID | Resolution r2 |
|---|---|
| N-01 legacy embedded evidence salah | Dikoreksi penuh melalui A-08/desain §6.2. |
| N-02 logical/compressed chain tercampur | Dipisah melalui A-09/desain §4.2. |
| N-03 path locator portability bertentangan | Diselesaikan melalui A-10/desain §4.1.1 dengan content-hash relocation protocol. |
| N-04 canonical micro-contract incomplete | Dilengkapi melalui A-11/desain §2.2–2.2.1. |
| N-05 ordering/index/collation/typed-key missing | Dilengkapi melalui A-12/desain §2.3–2.4. |
| N-06 filesystem-vs-SQLite crash reconciliation incomplete | Dilengkapi melalui A-13/desain §4.1.2 dan §3.6.1. |
| N-07 full validation dalam final transaction | Dipisah melalui A-07/desain §3.6. |
| N-08 EM7+ masih monolithic | Diperingatkan explicit melalui A-16/desain §0/§9 dan lane acceptance/out-of-scope. |
| N-09 writer-stop continuity tidak runtime-proven | Dijadikan runtime control melalui A-17/desain §3.1/§3.3. |
| N-10 workspace concurrency/ATTACH unspecified | Dilengkapi melalui A-14/desain §3.3. |
| N-11 runtime API breaking change belum berkontrak | Dilengkapi melalui A-18/desain §6.4. |
| N-12 memory proof mengabaikan SQLite native/RSS | Dilengkapi melalui A-01/desain §5: PRAGMA budget explicit, `rss`, `external`, `arrayBuffers`, heap ratio, numeric ceilings. |

## Perubahan besar pada lane 18

`lane-prompts/post-migration/18-em6-streaming-fix.md` ditulis ulang agar implementation order mengikuti dependency correctness:

1. baseline characterization/input inventory/golden digest;
2. canonical streaming writer/presence emitter;
3. workspace locking/binding/ATTACH lifecycle;
4. owner-correction streaming ingestion;
5. scan conversion resumable/column summaries;
6. staging projection/post-DDL row shape/cross validation streaming;
7. archive writer/replay gate/manifest chain;
8. pre-final validation/final cheap atomic transaction;
9. recovery reconcile/runtime API kecil;
10. database metadata/chain integration;
11. verifier streaming backward-compatible;
12. static guard/adversarial memory/scale harness.

Lane sekarang mewajibkan test eksplisit untuk:

- valid-gzip-wrong-order rows gagal sebelum final commit;
- renewal valid setelah window expiry dengan unchanged data binding;
- renewal after data change quarantine;
- kill/resume post-commit/pre-response;
- crash reconciliation chunk/manifest/state;
- concurrency/lock/fencing dan ATTACH lifecycle;
- runtime API small descriptor/accessor streaming;
- owner-correction saturation/oversize dan cross-rejection 100%;
- memory `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, `rss` per phase;
- final lock/WAL/checkpoint/insert-select/rollback/window slack measurement.

Lane tetap tidak boleh mulai implementasi sebelum owner membuka freeze dan sequencing WS-01 final. Bila WS-01 hanya menyediakan `ReadonlyMap` total yang tidak bisa direfactor untuk input unbounded, lane harus STOP/eskalasi, bukan mengklaim memory bounded.

## Keputusan owner/residual gates yang tetap terbuka

1. **Ratifikasi path portability.** Amendemen memilih content-hash relocation protocol sesuai opsi portability. Owner harus meratifikasi atau mengganti dengan hard-pin fail-closed sebelum implementation freeze dibuka; desain tidak lagi menyembunyikan tradeoff.
2. **Ratifikasi renewal protocol.** Renewal window/artifact memerlukan owner approval dan bukti writer-stop continuity. Owner harus menyetujui operational procedure ini.
3. **WS-01 sequencing.** Rekomendasi tetap implementasikan WS-02 setelah lane 11/WS-01. Jika WS-01 belum final, lane 18 STOP.
4. **Numeric memory ceiling.** Default desain adalah heap budget `--max-old-space-size=512` dengan peak heap <80% budget, RSS ceiling awal 1 GiB non-final process dan 2 GiB process final transaction. Owner boleh mengubah angka sebelum run, tetapi tidak boleh retroactive setelah pelanggaran.
5. **Final transaction tetap besar.** Streaming tidak menghapus atomic write final atau WAL/rollback disk linear; ia menghapus scan/hash/staging preparation dari heap dan memindahkan validation mahal keluar write transaction. Feasibility operasional tetap harus dibuktikan measurement.
6. **Archive availability adalah control wajib.** Rows tidak embedded di DB; archive chunks harus ikut evidence packaging/backup. Kehilangan chunks menurunkan verifiability.
7. **EM6-only.** Bahkan bila lane 18 lulus seluruh acceptance, production migration chain belum GO karena EM7+ masih monolithic/unproven pada production scale.

## Konsistensi yang diperiksa pada amendemen ini

- Tidak ada lagi istilah `em6_input_binding_hash`; desain memakai `em6_data_binding_hash` dan `em6_execution_binding_hash` terpisah.
- Tidak ada klaim cross evidence “kecil”; cross/owner correction diperlakukan unbounded.
- Tidak ada klaim legacy embedded full row evidence.
- Tidak ada full precondition scan di dalam final transaction; validation mahal pre-final dan in-transaction hanya cheap checks.
- Report checksum tidak lagi bergantung pada compressed bytes; logical chain, artifact chain, dan whole-payload hash terpisah.
- Manifest execution binding dapat direvisi pre-final hanya melalui controlled renewal re-seal; chunks dan logical identity tidak berubah.
- Crash tidak otomatis menghapus resume, tetapi lock/fencing/writer-stop continuity harus dibuktikan ulang; bukti yang hilang berarti quarantine.
- Runtime API small result tidak menyatakan quarantine sebagai success/failure result biasa; quarantine memakai error terpisah.
- Keyset scan source memakai typed `rowIdColumn` ordering; `scan_checkpoint` adalah cursor recovery dan bukan logical ordering authority.
- Conversion-spec hash mencakup behavioral override cash (`reportMutableEffective`/`writebackMutableEffective`), bukan hanya raw spec array.
- Writer-stop continuity memakai durable process lock production/handle assertion untuk main database plus workspace lock sidecar child-process-tested.

## Verification lane docs-only

Perintah wajib: `npm run verify`.

Percobaan pertama gagal environmental sebelum test berjalan karena dependency belum terinstall di worktree baru:

```text
> tsc --noEmit
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Remediasi environment dilakukan dengan `npm ci --ignore-scripts` (27 packages ditambahkan, 0 vulnerabilities; tidak mengubah `package.json`/`package-lock.json`). Verify kemudian dijalankan ulang dan **PASS**:

```text
npm run typecheck                 PASS (tsc --noEmit)
npm run check:exact-money-static  PASS (hanya output baselined debt yang memang di-baseline)
npm test                          PASS
tests 1941
pass 1941
fail 0
duration_ms 48538.428
```

Karena lane ini docs-only, verify tersebut membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation EM6 streaming yang memang belum dibuka.

## Batas dokumen

Changelog ini bukan review adversarial baru dan bukan owner approval. Ia memetakan finding lama ke amendemen desain/lane. Sebelum dispatch implementation, reviewer/owner tetap harus memverifikasi bahwa interpretasi amendemen ini sesuai keputusan program R2 dan bahwa residual gates di atas sudah diputuskan.
