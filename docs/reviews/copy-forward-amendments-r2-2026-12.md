# Changelog amendemen R2 — copy-forward execution engine

Tanggal: 2026-12-18  
Lane: `plan-copyforward-amendments-r2`  
Base integrasi terverifikasi: `a8f81945f62b7eccfa9da5c5a034bd0f01b9b32b`  
Remote terverifikasi: `https://github.com/rinopatrick/kasir-sendiri.git`  
Anchor terverifikasi: `docs/ops/em6-streaming-redesign-2026-12.md` ada pada HEAD  
Freeze: dipatuhi. Amendemen ini docs-only; tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Ringkasan

Dokumen berikut diamendemen secara authoritative:

1. `docs/ops/copy-forward-engine-design-2026-12.md`
   - status/header diperbarui menjadi R2 correctness contract;
   - section 20 ditambahkan sebagai authoritative overlay implementable;
   - section lama yang bertentangan atau terlalu longgar diarahkan ke contract R2;
   - economic equation, failure modes, owner decisions, acceptance boundaries, dan ringkasan implementability diperbarui.
2. `lane-prompts/post-migration/21-copy-forward-engine.md`
   - lane prompt ditulis ulang agar dependency tidak circular;
   - implementasi diarahkan ke section 20;
   - test plan dan acceptance criteria dipisah antara apa yang Lane 21 buktikan sendiri, input artifact/decision, dan downstream hard gates.

Sumber amendemen:

- `docs/reviews/copy-forward-design-adversarial-2026-12.md`
- `docs/ops/cross-cutoff-domain-closure-2026-12.md`

Ini bukan izin implementasi. Owner gate tetap wajib.

## 1. Resolution map fatal findings CF-F1..CF-F8

| Finding | Resolution authoritative | Lokasi utama |
|---|---|---|
| CF-F1 mutable selective rows stale | Final closeout sekarang wajib lima reconcile forms, termasuk mutable selective row-content reconcile per PK dengan canonical row hash; immutable-field drift fail-closed; fixture lifecycle per mutable class wajib. | design §20.5, §5.4; lane order 6, tests 8–9 |
| CF-F2 selection rules tidak total | Ditambahkan per-table canonical selection matrix untuk seluruh 30 `SELECT_FACT` + 19 `SELECT_LINEAGE`, machine-checkable terhadap schema introspection, dengan seed predicate, mutability/time, closure edges, partition behavior, archive-only negative rule, positive/negative oracle. | design §20.4; lane order 1, test 2 |
| CF-F3 ingestion versus business time belum implementable | `CF-TIME-1` memisahkan ingestion/membership boundary `H` dan business/effect boundary `T0`; parser/comparator, exact-`T0`, backdated, postdated, malformed, dan late-backdated exactly-once didefinisikan. | design §20.2; lane order 2, test 6 |
| CF-F4 partition semantics hilang downstream | Ditambahkan signed/content-addressed `copyforward-row-partition-manifest.v1` row-level plus archive-only complement dan consumer contract. Full-table consumer tanpa partition awareness bukan input valid; EM6 chain smoke menjadi downstream post-integration gate, bukan circular completion criterion. | design §20.7, §20.16; lane dependency matrix, order 10 |
| CF-F5 baseline equation incoherent | `baseline-artifact.v1` schema/grain didefinisikan; equations formal membedakan `ALREADY_REPRESENTED_IN_T0_BASELINE` zero-effect dan `LATE_BACKDATED_NOT_IN_T0_BASELINE` single post-baseline adjustment; qty/cost/receivable/journal/clearing/cash grains eksplisit. | design §20.6, §12.2; lane order 10, tests 15–16/21 |
| CF-F6 highwater/ID enforcement circular | Key risk dipisah menjadi SQLite rowid/AUTOINCREMENT, business idempotency keys, dan document sequences. WS-03d menghasilkan registry/highwater signed handoff; enforcement first-write adalah downstream final migration/runtime hard gate. | design §20.8, §20.16; lane order 7, tests 17–18 |
| CF-F7 finalization tidak crash-atomic | Ditambahkan `copyforward-finalization-journal.v1.jsonl`, state machine, exact crash-window matrix, discard/full-reverify rule setelah `_cf_*` drop, atomic temp+fsync+rename manifest publication. | design §20.9; lane order 8, test 22 |
| CF-F8 attachment external consistency/security | Ditambahkan attachment root inventory awal/final, canonical storage-key validation, containment/symlink/reparse refusal, deterministic quarantine resolver, streaming chunked copy, lifecycle reconcile, archive-object access contract. | design §20.10; lane order 9, test 23 |

## 2. Resolution map 12 required amendments

| Required amendment | Status/resolution |
|---|---|
| 1. Mutable selective reconcile spec | Selesai: design §20.5 + fixture matrix lane order 6. |
| 2. Per-table canonical selection matrix / atomic closure groups | Selesai: 49/49 selective tables ada di matrix §20.4; atomic groups sale/return/receivable/cash/opname/journal/fraud di §20.3. |
| 3. Ingestion vs business-time canonicalization | Selesai: `CF-TIME-1` §20.2; exact/backdated/postdated/malformed rules eksplisit. |
| 4. Signed row-partition manifest / downstream consumer contract | Selesai: §20.7; complement archive-only dan non-full-scan consumer contract ada. |
| 5. Baseline artifact schema/equations | Selesai: §20.6 memuat inventory/cost/accounting/receivable/clearing/cash/opname/fraud/returnable fields dan equations. |
| 6. Executable highwater/ID enforcement | Selesai sebagai boundary-correct handoff: §20.8; Lane 21 tidak lagi circularly diminta membuktikan runtime enforcement sendiri. |
| 7. Finalization crash state machine | Selesai: §20.9 + exact recovery table. |
| 8. Attachment external consistency/security | Selesai: §20.10 mengadopsi canonical object/quarantine invariant dan archive-object contract. |
| 9. Canonical row value encoding | Selesai: `CFRVE-1` §20.11 untuk NULL/INTEGER/REAL/TEXT/BLOB, BigInt, composite keys, collation ordering, target digest. |
| 10. Memory/disk measurement model | Selesai: §20.12 complexity matrix per phase dan disk formula lengkap/measured peaks/exact failure reasons. |
| 11. Schema inventory/load proof | Selesai: §20.13 canonical object inventory, migration-load vs final hashes, zero-row/scrub proof, exact trigger restore. |
| 12. Rewrite dependency lane agar tidak circular | Selesai: lane prompt dependency matrix memisahkan Lane 21 proof, input artifact/decision, dan downstream hard gates; chain smoke EM6 bukan completion tunggal. |

## 3. Integrasi closure amendments WS-03d

| Closure amendment | Resolution |
|---|---|
| Polymorphic resolver | `CF-RESOLVER-1` di design §20.3 mencakup audit, attachment, fraud source, journal source, reminder/followup invoice, approval/posting logical refs; unknown reference fail-closed. |
| Atomic groups sale/return/receivable/cash/opname/journal/fraud | Tabel atomic groups eksplisit di design §20.3; partial group failure. |
| Returnable-sale hard stop | Design §20.3 dan §20.15; lane keputusan 13, order 3, test 20. Strategy wajib owner-approved: resolver/capsule/copy threshold/max-age. |
| Fraud scan coverage gate | Design §20.3; lane keputusan 14 dan test 19. Tidak ada checkpoint advance ke `H` tanpa scan evidence atau owner unscanned-tail quarantine. |
| Exactly-once baseline effect | Reason codes `ALREADY_REPRESENTED_IN_T0_BASELINE` versus `LATE_BACKDATED_NOT_IN_T0_BASELINE` di §20.1/§20.6; consumer effect rules di §20.7. |
| Key highwater final verification | §20.8 dan lane order 7/test 18; manifest+handoff diverifikasi final, enforcement downstream adalah hard gate. |
| Cash session atomicity | Atomic group dan hard stop di §20.3; equation/lineage fixture di lane test 21. |
| Active opname highwater | Hard stop di §20.3; owner decision di §19; lane test 21. |
| Clearing lots tidak netted | Baseline grain/equations di §20.6; measurement tails di §20.15. |

## 4. Nonfatal hardening coverage

Amendemen nonfatal adversarial juga diintegrasikan melalui design §20.17 dan lane prompt:

- CF-N1 graph proof machine-readable; waves bukan proof.
- CF-N2 FK deferment/retraction exact semantics.
- CF-N3 batch key materialization, composite/collation handling, target digest, snapshot binding.
- CF-N4 schema inventory, migration-load reconstruction, seed scrub, exact trigger restore.
- CF-N5 CFRVE-1 canonical database encoding/golden vectors.
- CF-N6 memory complexity/measurement model per phase.
- CF-N7 disk model per phase/filesystem dengan peaks dan machine-readable failures.
- CF-N8 attachment/path containment, reparse, Unicode, atomic rename, sidecar probes.
- CF-N9 executable read-only substrate proof.
- CF-N10 disposable-copy inventory, encryption/ACL/retention/destruction evidence, rollback drill.
- CF-N11 machine-derived idempotency registry with collation/composite/partial/NULL semantics.
- CF-N12 lane dependency rewrite non-circular.
- CF-N13 per-table/classification rationale fields and owner/domain review dependencies.
- CF-N14 closure-inflation estimate plus owner GO/RENEGOTIATE/FALLBACK/NO-GO budget.

## 5. Perubahan lane prompt yang penting

1. Precondition sekarang membedakan implementation fixtures dari production-shaped seal. Synthetic signed fixtures boleh untuk unit/integration implementation; production seal/GO tetap fail-closed tanpa artifact nyata.
2. Dependency matrix baru mencegah circular acceptance:
   - Lane 21 membuktikan engine, manifests, fixtures, metrics, handoffs;
   - WS-03c/owner/Lane 19 menyediakan baseline artifact, substrate proof, decisions;
   - EM6/EM7/WS-03e/runtime allocator/WS-04 membuktikan downstream integration.
3. Test 20 lama yang mewajibkan chain smoke EM6 sebagai completion dihapus. Chain smoke sekarang evidence **bila tersedia** setelah boundary-aware EM6 owner-authorized.
4. Acceptance “executable registry/integration path” dipecah: Lane 21 memproduksi registry/highwater signed handoff; first-write no-reuse proof berada di final migration/runtime lane.
5. Scale harness tidak boleh memakai escape hatch generik. Setiap scale yang tidak berjalan wajib exact environmental failure dengan hardware, disk, memory, command, error text, timeout, highest completed scale, dan metrics.

## 6. Residual gates yang masih terbuka

Amendemen ini membuat correctness contract implementable, tetapi tidak menyatakan production GO. Yang tetap terbuka:

1. owner implementation freeze/authorization untuk Lane 21;
2. owner decision returnable-sale strategy, active opname, stale cash sessions, fraud scan tail, closure-inflation thresholds, postdated-date policy, attachment archive-object access;
3. signed `baseline-artifact.v1` dari WS-03c;
4. executable read-only substrate proof dari Lane 19/WS-03b;
5. boundary-aware EM6/EM7 consumer implementation sebelum chain integration;
6. runtime/final-migration highwater allocator proof sebelum operational writes;
7. production measurement dan WS-04 rehearsal.

## 7. Verifikasi lane amendemen

Perintah dan hasil dicatat di sini apa adanya:

- `git diff --check` — PASS, exit code 0.
- Validasi script lokal terhadap dokumen — PASS: 49/49 selective tables ada tepat satu kali di matrix; tidak ada missing/extra/duplicate; contract markers utama ada; table-row sanity check untuk tiga dokumen tidak menemukan malformed markdown table rows.
- Percobaan awal `npm run verify` — gagal environment lokal karena `node_modules` belum ada di worktree: exact error `'tsc' is not recognized as an internal or external command, operable program or batch file.` dengan exit code 1.
- Remediasi environment — `npm ci` PASS, 27 packages added, 0 vulnerabilities; tidak mengubah `package.json`/`package-lock.json`.
- `npm run verify` final — PASS, exit code 0: `tsc --noEmit` pass; `node scripts/check-exact-money-static.ts` pass dengan output baselined debt; `npm test` pass **1941/1941**, fail 0, duration 47.4556322 s.

## 8. Files changed

- `docs/ops/copy-forward-engine-design-2026-12.md`
- `lane-prompts/post-migration/21-copy-forward-engine.md`
- `docs/reviews/copy-forward-amendments-r2-2026-12.md`
