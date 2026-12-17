# Federated bridge amendments R3 — 2026-12

Tanggal: 2026-12-18
Lane: `plan-federated-bridge-amendments-r3`
Base/anchor terverifikasi: `b63cdf731446ff39081f0b95ff05ff7cb5d6a410`
Status: **authoritative docs-only R3 amendment; implementation tetap frozen**
Freeze: dipatuhi. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Hanya tiga file deliverable yang diubah/dibuat:

1. `docs/ops/federated-reporting-bridge-design-2026-12.md` — rewrite menyeluruh menjadi kontrak R3 terintegrasi;
2. `lane-prompts/post-migration/19-federated-reporting-bridge.md` — dispatch implementation diselaraskan ke R3;
3. dokumen ini — traceability dan residual owner gates.

Archive-boundary dan copy-forward design **tidak diedit**. Sinkronisasi dilakukan dengan consumer contract/mapping di dokumen bridge R3 dan dengan residual upstream gates exact di bawah.

## 0. Ringkasan verdict

Amendment R2 sudah benar sebagai arah, tetapi review adversarial R2 menunjukkan ia belum implementation-ready karena temporal ontology lintas WS bertabrakan, partition/lineage contract tidak menyambung upstream, §0A masih patch di atas teks lama, schema/DDL/wire/export/audit belum executable, oracle masih judul test, dan owner ratification belum ada.

R3 menutup ambiguity desain dengan cara berikut:

- rewrite total desain menjadi satu kontrak normatif; tidak ada teks lama yang masih operative atau marker supremacy ambigu;
- `T0econUtc` dipetakan exact ke upstream `T0`; `H_T` adalah ingestion/membership vector per table; `E0:=T0econUtc` untuk v2 sehingga baseline upstream langsung authoritative;
- partition upstream pass-through tanpa semantic renaming; hanya exact-side post-cutover facts memakai kelas tambahan `EXACT_NEW`;
- logical identity, lineage, ordinal movement, mutation ledger, snapshot epoch, typed DDL, canonical hash/wire, export atomic authority, audit chain migration, quarantine containment, CAS/backup, permission matrix, dan fixture FB-T01..FB-T24 ditulis executable;
- lane implementation dilarang invent semantics upstream; artifact/gate yang belum ada dinyatakan explicit sebagai blocker.

Ini tetap **bukan implementation GO** dan bukan production migration GO. Verdict setelah R3: **design ambiguity closed; implementation gate tetap NO-GO sampai residual owner/upstream gates section 5 terpenuhi.**

## 1. Traceability findings lama F-01..F-12

| Finding | Verdict R2 | Resolusi authoritative R3 | Lokasi utama |
|---|---|---|---|
| F-01 classification business-date | partial | Classifier dua-axis sekarang memakai semantic universe × machine-checkable constraint proof; business date bukan ownership proof. Tanpa proof => `CROSSING`, tanpa exactly-once => fail. Classifier date-only lama dihapus karena rewrite total. | design §2.3, §8.2; lane order 3 |
| F-02 interval `T0`/dual-clock | unresolved | Lexicon dipisah exact: `T0econUtc` business/effect, `H_T` ingestion/membership vector, `E0:=T0econUtc`. Tidak ada comparison lintas type. Exact-at-cutoff masuk exact candidate economically. | design §2.1–2.3, §4.2 |
| F-03 canonical identity/highwater | partial | Structured `canonical-source-identity.v1`, `logicalFactIdentity`, lineage fields, typed boundary/highwater, dan ordinal manifest contract ditulis. Missing upstream generator tidak disamarkan; menjadi gate exact OG-FB-02/03. | design §3.2–3.4, §6.3; amendment §5 |
| F-04 duplicate/precedence opname | resolved | Matrix precedence dipertahankan dan diperjelas per family; duplicate output corruption, duplicate physical resolved precedence bukan corruption. | design §3.3 |
| F-05 decimal/string/hash | partial | Decimal strings, rational cost/residual, BigInt overflow algorithm, canonical JSON/CSV exact, array-order semantics, NFC, domain separation, dan golden hash vectors sekarang executable. | design §5, §6.1 movement DDL, FB-T05/T20 |
| F-06 inventory/opname highwater/baseline | unresolved | `canonicalMovementOrdinal` positive integer dengan signed upstream manifest + exact allocator highwater; opname book state memakai ordinal. Active-at-freeze strategy tetap owner/upstream artifact, tidak diputuskan bridge. | design §3.4, §4.3, §6; amendment OG-FB-02/05 |
| F-07 exact-leg consistency epoch | partial | `federation_mutation_ledger`, exact epoch, single SQLite snapshot per request, cursor binding/revalidation, export snapshot/workspace strategies ditulis exact. | design §6.3, §7; lane order 3 |
| F-08 API/export compatibility/atomicity | partial | Wire provenance v2 mengganti numeric formatVersion/artifact immutable exact/sourceRowId/baseline boolean. Export atomic authority adalah immutable generation directory + registry compare-and-swap dengan crash matrix. | design §8.1–8.2, §9 |
| F-09 audit export projection | partial | Retroactive backfill chain dinyatakan jujur sebagai attestation, derived event identity, predecessor selection, genesis linkage, selective-copy completeness, redaction/emission separation, streaming fail-closed. | design §10, FB-T09 |
| F-10 performance/index/DDL | unresolved | Typed logical DDL kini mencakup keys/nullability/check constraints/collation semantics, dimensions cash/bank/channel/session/counterparty/item, receivable/opname/audit/reference/baseline typed tables, checkpoints, dan index matrix. | design §6, §15 |
| F-11 historical as-of scope | resolved | Historical inventory/piutang tetap in-scope final; intermediate `REPORT_ASOF_UNSUPPORTED` hanya visible transitional state. Governance tetap owner ratification gate. | design §8.2, §14, §19; amendment OG-FB-01 |
| F-12 baseline representation/evidence | partial | `E0:=T0econUtc`; baseline typed per inventory/accounting/clearing/receivable/opname plus artifact index/equation digests. Provenance structured, bukan Boolean. | design §4.2, §6.2, §8.1 |

## 2. Traceability nonfatal/new findings N-01..N-08

| Finding | Verdict R2 | Resolusi authoritative R3 |
|---|---|---|
| N-01 reversal/correction lineage | partial | Correction/reversal adalah logical fact baru dengan parent identity; inverse lookup index dan collision fixture FB-T15/T22. |
| N-02 source labeling/copy lineage | resolved | Output rows membawa serving/origin owner, partition class, reason codes, copy lineage; enum upstream pass-through. |
| N-03 permission/redaction granularity | partial | Matrix concrete per data class, visible-universe totals, redacted provenance format; cost hidden tidak memakai hash surrogate. |
| N-04 backup/archive availability | partial | CAS write quorum dua copy, degraded/fail/repair semantics, full verification lifecycle, backup manifest refs, restore order exact. |
| N-05 artifact verification/TOCTOU | partial | Build/open/replacement/export verification, open-file pinning, epoch invalidation, max 24h/restart periodic verification, crash/TOCTOU tests. |
| N-06 reference/master-data snapshots | partial | Snapshot-on-fact default, valid-from/to, supersession digest, current label secondary, explicit Unicode collation; FB-T19. |
| N-07 oracle/test matrix | partial | FB-T01..FB-T24 kini punya input/expected/error-level fixture contract dan coverage tambahan partition/ordinal/reference/CAS/document collision/clearing/piutang. |
| N-08 quarantine/operator recovery | resolved+detail | `REJECT_QUARANTINED` pass-through; containment conservative untuk malformed time/unknown dimensions; state machine + resolution digest exact. |

## 3. Closure serangan baru R2-01..R2-03

### R2-01 temporal ontology tidak coherent — closed dalam desain

`T0` bridge lama dibuang. R3 tidak memakai istilah itu untuk dua arti. Upstream `T0` dipetakan menjadi `T0econUtc`; `H_T` adalah vector typed per table; `E0` tidak lagi independent floating concept melainkan equality explicit dengan `T0econUtc` pada v2. Ini menghapus type error instant-vs-ingestion-position dan global-vs-per-table. Exact-at-cutoff sekarang berarti economically exact candidate, sedangkan physical serving ditentukan partition/lineage.

### R2-02 partition vocabulary/ownership artifact tidak menyambung — closed sebagai contract, gated sebagai artifact
Bridge tidak lagi melakukan cosmetic rename `EXACT_ACTIVITY_COPY→COPY_FORWARD_ACTIVITY` atau `REJECT_QUARANTINED→QUARANTINED`. Enum upstream pass-through; `EXACT_NEW` hanya untuk facts yang memang tidak ada di frozen legacy snapshot. Karena upstream manifest saat ini belum memuat `logicalFactIdentity`/`canonicalMovementOrdinal`, R3 tidak berpura-pura artifact itu ada. Contract consumer dan residual owner/artifact gates exact ditulis di section 5; implementation lane STOP untuk scope terdampak bila artifact absent.

### R2-03 patch §0A bukan kontrak terintegrasi — closed

Desain sekarang rewrite total. Tidak ada §0A overlay, supremacy clause, atau appendix operative lama. Wire schema hanya `federated-v2`/legacy compatibility explicit; exact leg memakai mutable epoch; structured identity mengganti `sourceRowId`; baseline structured mengganti Boolean; partition enum sinkron.

## 4. Closure sepuluh required amendments R2

| Required R2 | Status R3 |
|---|---|
| 1. Ratifikasi owner OD-1..OD-6 | **Tetap residual gate exact** OG-FB-01. Desain tidak mengklaim ratifikasi ada. |
| 2. Satukan temporal lexicon lintas WS | **Closed dalam bridge** melalui `T0econUtc/H_T/E0`; upstream tidak diedit, residual confirmation OG-FB-04. |
| 3. Canonical partition/lineage registry + ordinal owner | **Contract closed; artifact gated** OG-FB-02/03. Mapping upstream pass-through dan exact-side `EXACT_NEW` ditulis. |
| 4. Rewrite unified normative v2 | **Closed.** Desain bukan patch; semua contradictions lama dihapus. |
| 5. State-transition algebra non-additive | **Closed dalam desain** untuk accounting/inventory/clearing/receivable/opname/cash, termasuk knowledge semantics dan vector boundary. |
| 6. Executable DDL/wire/hash vectors | **Closed dalam desain**: typed DDL, provenance v2, canonical vectors, baseline/checkpoint typed. |
| 7. Mutation ledger + snapshot/cursor/export epoch | **Closed dalam desain**; schema migration approval tetap gate implementasi normal. |
| 8. Export pair atomic authority | **Closed** dengan immutable generation directory + registry CAS dan crash matrix. |
| 9. Audit chain migration/backfill/redaction/streaming | **Closed** sebagai retroactive attestation + post-genesis chain contract. |
| 10. FB-T01..FB-T16 executable + holes | **Closed dalam desain** sebagai FB-T01..FB-T24 fixture matrix dengan input/expected/error; literal digest golden implementation wajib setelah generator frozen. |

## 5. Residual owner/upstream gates exact

Gates berikut adalah satu-satunya residual yang boleh menahan implementation/scope. Tidak boleh ada tambahan ambiguity tersembunyi; bila artifact/keputusan absent, lane STOP untuk scope terdampak atau hanya membangun contract/oracle fixture yang tidak bergantung padanya.

### OG-FB-01 — owner ratification OD-1..OD-6/R3

**Owner:** Patrick.
**Isi yang harus diratifikasi:** historical as-of inventory/piutang in-scope final; timezone federated-v2 `Asia/Jakarta`; export canonical generation-directory+registry; backdate/postdate allowed dengan ownership physical/lineage; quarantine fail-universe conservative; projection CAS dua copy + restore/rebuild drill; retrospective economic state as known at query snapshot dengan application order physical/versioned per family; `E0:=T0econUtc` untuk v2.
**Evidence exact:** owner decision refs dalam packet/worksheet, decision digest, chosen option, artifact refs, witness transcript id; semua masuk boundary manifest `ownerDecisionRefs[]` sebelum production signing.
**Blocks:** seluruh implementation gate WS-03e.

### OG-FB-02 — signed movement ordinal manifest dan allocator proof

**Owner artifact:** lane 20/WS-03c boundary-baseline owner untuk ordering proof dan baseline binding; lane 21/WS-03d copy-forward owner untuk row-level mapping/final manifest publication; runtime/final migration owner untuk allocator enforcement.
**Artifact exact:** `copyforward-movement-ordinal-manifest.v1` berisi algorithm version, source snapshot digest, ordering proof version, mapping canonical movement key→dense ordinal `1..N`, count/highwater `N`, digest, signature/witness binding.
**Runtime proof exact:** exact DB allocator ter-install sebelum movement write pertama pasca-cutover; first ordinal `N+1`; no reuse/gap/collision.
**Blocks:** inventory valuation, kartu stok, opname highwater, final crossing implementation.

### OG-FB-03 — logical lineage companion output upstream

**Owner artifact:** lane 21/WS-03d copy-forward finalization owner.
**Artifact exact:** companion signed manifest yang mengikat setiap copied row ke `logicalFactIdentity`, `originalSourceIdentity`, `physicalCopyIdentity`, `lineageParentIdentity`, partition class upstream, reason codes, baseline equation ref, closure group/path digest. Bila digabung ke `copyforward-row-partition-manifest.v2`, version baru harus explicit.
**Evidence exact:** hash equality dengan row partition manifest/key registry, row-level count/digest reconciliation, negative mismatch/rename/missing lineage tests.
**Blocks:** exactly-once federation dan semua crossing detail reports.

### OG-FB-04 — baseline artifact typed confirmation pada `T0`

**Owner artifact:** lane 20/WS-03c boundary-baseline owner.
**Isi exact:** baseline artifact v1 pada upstream `T0` dinyatakan authoritative untuk bridge `E0:=T0econUtc`; payload typed per inventory/accounting/clearing/receivable/opname/cash sesuai grain closure, equation version/input/output/exception digest, movement ordinal highwater reference.
**Evidence exact:** artifact id/digest dalam boundary manifest dan report provenance; independent recompute fixture conservation.
**Blocks:** point-in-time/running state reconstruction dan production bridge evidence.

### OG-FB-05 — upstream operational closure decisions tetap milik WS-03a–d

**Owner:** Patrick melalui gate upstream yang sudah dinamai boundary design: inventory cost semantics, returnable-sale, active opname straddling cutoff, cash session atomicity/stale sessions, fraud scan coverage, clearing unresolved tail.
**Bridge position exact:** bridge tidak menyelesaikan atau mengubah decisions tersebut; ia hanya consume artifacts. Jika active-opname/cash/returnable/fraud/clearing evidence absent, report terdampak fail-closed.
**Blocks:** production GO dan report families yang bergantung pada domain evidence terkait; bukan alasan untuk mengaburkan read-only boundary bridge.

### OG-FB-06 — exact DB mutation/lineage migration authorization

**Owner:** Patrick + implementation owner exact schema/runtime.
**Isi exact:** migration menambah `federation_mutation_ledger`, `federation_lineage`, dan `federation_audit_chain`, write-path coverage seluruh report-relevant mutations, ordinal allocator, append-only enforcement, backfill/copy lineage installation.
**Evidence exact:** migration artifact, trigger/application coverage matrix, first-write proof, rollback/no-row proof, concurrency test.
**Blocks:** exact-leg epoch, cursor/export consistency, `EXACT_NEW` lineage, audit post-genesis chain, implementation runtime.

### OG-FB-07 — CAS/backup operational acceptance

**Owner:** Patrick/ops owner.
**Isi exact:** replication quorum dua copy, degraded policy, max verification interval 24h/restart, maintenance window restore/rebuild acceptance dalam angka `restoreWindowMinutes` yang owner pilih eksplisit (tidak ada default desain), backup manifest v-next fields.
**Evidence exact:** drill artifact berisi restore order, wall time, byte counts, verification depth, failure/repair matrix.
**Blocks:** production availability claim; bukan fixture correctness implementation.

### OG-FB-08 — final UI/copy acceptance untuk provenance labels

**Owner:** Patrick/product owner.
**Isi exact:** label copy “Exact — copy-forward dari arsip tersegel”, badge archive/exact/crossing, redaction/empty/error copy, disabled historical controls selama intermediate.
**Evidence exact:** UI copy review plus snapshot/accessibility regression bila UI implementation masuk scope.
**Blocks:** UI release saja; tidak menahan backend/oracle implementation.

## 6. Sinkronisasi vocabulary/manifest contract lintas WS

| Istilah/field R3 | Boundary/copy-forward HEAD | Sinkronisasi authoritative tanpa mengedit upstream |
|---|---|---|
| `T0econUtc` | upstream `T0` | sama persis; bridge tidak lagi mendefinisikan `T0` ingestion cutoff |
| `H_T` | upstream `H` generalized ingestion boundary per table | bridge selalu table-scoped typed vector; tidak pernah scalar global |
| `E0` | baseline pada upstream `T0` | v2 equality explicit `E0:=T0econUtc`; tidak ada artifact transformasi baru |
| `EXACT_ACTIVITY_COPY` | upstream partition | pass-through unchanged |
| `BASELINE_EFFECT` + reason codes | upstream partition/reason | pass-through unchanged; represented zero-effect, late-backdated adjustment once |
| `REFERENCE_COPY` | upstream partition | pass-through unchanged; evidence/lineage only |
| `ARCHIVE_ONLY_DETAIL` | upstream partition/complement | pass-through; archive/projection authoritative |
| `REJECT_QUARANTINED` | upstream partition | pass-through; bridge tidak memakai label `QUARANTINED` |
| `EXACT_NEW` | tidak ada upstream karena bukan row `S_final` | exact-side only melalui mutation ledger/lineage; tidak ditambahkan ke upstream manifest secara retroaktif |
| `logicalFactIdentity` | belum output explicit upstream | consumer contract R3 + companion artifact gate OG-FB-03 |
| `canonicalMovementOrdinal` | belum output explicit upstream | consumer contract R3 + signed ordinal manifest gate OG-FB-02 |
| partition counts/digests | copy-forward manifest summary | bridge report provenance membawa counts/digests per `(table,partitionClass)` sebelum precedence dan total deduped output |
| baseline artifact | upstream `baseline-artifact.v1` | bridge typed projection memuat/merefleksikan grain dan digest, bukan payload opaque |

Bila upstream nanti menamai ulang artifact/version, bridge tidak boleh silent alias; perlu amendment versioned baru.

## 7. Boundary lintas workstream yang tidak berubah

1. Bridge tetap reporting/read-only federation. Operational resolution sales-return/opname/cash/fraud/clearing bukan tugas bridge.
2. Copy-forward/baseline/boundary implementations tetap lane lain. R3 hanya menetapkan consumer contract dan exact evidence blockers.
3. Production bridge evidence tetap required oleh boundary production signing. R3 tidak menurunkan gate itu.
4. EM6/WS-02 streaming, WS-04 rehearsal production copy, dan WS-05 runbook tetap dependency terpisah.

## 8. Verdict akhir amendment

- **Design coherence:** closed. Dua implementer tidak lagi bebas memilih schema/algebra/vocabulary yang berbeda dari teks kontradiktif.
- **Implementation readiness:** conditional. Contract executable sudah ada, tetapi implementation gate tetap tertutup sampai OG-FB-01..OG-FB-06 sesuai scope terpenuhi; OG-FB-07/08 menahan production/UI release terkait.
- **Production migration GO:** tidak diberikan.
- **Freeze:** tetap. Amendment ini docs-only.

## 9. Verifikasi lane ini

Repo/worktree/anchor diverifikasi sebelum perubahan:

```text
worktree = C:\Users\patri\.t3\worktrees\kasir-sendiri\x-plan-federated-bridge-4c9c1a1c227341ec
HEAD/anchor = b63cdf731446ff39081f0b95ff05ff7cb5d6a410
branch = x/plan-federated-bridge-amendments-r3
status awal = clean
remote = origin https://github.com/rinopatrick/kasir-sendiri.git (fetch/push)
```

Freeze tetap dipatuhi. `git diff --name-only` pada deliverable hanya menunjukkan tiga file yang diizinkan; `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak berubah.

`npm run verify` pertama gagal environmental karena dependencies belum terinstal:

```text
'tsc' is not recognized as an internal or external command,
operable program or batch file.
exit 1
```

`npm ci` kemudian dijalankan reproducible (`added 27 packages`, 0 vulnerabilities); command ini hanya mengisi `node_modules` dan tidak mengubah `package.json`/`package-lock.json`. Verify final pada worktree ini:

```text
npm run verify
exit 0
tests 1941
pass 1941
fail 0
duration_ms 47633.441
```

Static exact-money checker tetap mencetak `baselined debt` existing sesuai baseline repository, tetapi gate akhir exit 0.

Smoke check tambahan untuk logical DDL pada desain: enam fenced SQL blocks diekstrak dan dijalankan berurutan terhadap SQLite in-memory; semua block `ok` tanpa SQL error. Ini bukan implementation test, hanya validasi docs contract tidak syntactically broken.
