# Review independen WS-04 remediation R2 — 2026-12

- Tanggal: 2026-12-18
- Lane: `review-ws04-remediation-r2-independent`
- Branch: `x/review-ws04-remediation-r2-independent`
- Evidence range wajib: `5b72bc832215979981ffa2c397d816dde3347f85..15e0383be68f8a6f798c1481e2cd73cf160f7059` pada branch `x/plan-ws04-rehearsal-remediation-r2`
- Status: **read-only adversarial docs review; bukan implementation review; bukan owner approval; bukan XG-27 decision; bukan XG-28/production GO**
- Write scope lane ini: hanya file review ini. Tidak ada perubahan pada kontrak, lane prompt, implementation, manifest, atau lockfile.

## 0. Verdict exact

**NEEDS-CHANGES**

Remediation round-2 memang jauh lebih kuat daripada round-1: dua track pure/controlled kini menjadi arah yang benar, literal `dataClass` ilegal dihapus dari contract/lane aktif, production-shape admission dan scale reconciliation ditambahkan, contention/admissibility dibuat eksplisit, query-matrix oracle binding diperkuat, fallback mode dilarang sebagai input legal, canonical contract path ditetapkan, dan status **NOT_DISPATCHABLE** tidak disembunyikan. Bagian-bagian itu benar dan tidak boleh diregresikan.

Namun verdict integrasi tetap **NEEDS-CHANGES** karena closure map meng-overclaim beberapa item sebagai `CLOSED-CONTRACT` padahal contract/lane yang baru masih mempunyai kontradiksi executable yang material:

1. identity run/copy dan topology `S_pre`/mutation/`S_final` belum satu model yang konsisten; lane prompt bahkan masih menyebut `delta closeout simulation` walaupun contract melarang simulasi;
2. taxonomy baru `copyRole`/`mutationOverlay`/`trackClass`/`admissibilityClass` tidak dipropagasikan ke numeric measurement template dan beberapa logical artifact shape yang wajib memakainya;
3. deterministic replay diminta sebagai machine proof tetapi artifact proof tidak punya logical field/oracle structure yang cukup;
4. kill/resume/failure-injection matrix belum exact karena stable test id dan exact window per row tidak lengkap;
5. controlled-contention writes belum terintegrasi exact dengan controlled-write ledger/topology;
6. rollback oracle logical schema tidak memuat field reverse-merge scan proof yang oleh prose sendiri dinyatakan wajib;
7. B8 memang tidak fake-closed, tetapi blocked boundary-nya belum exact karena artifact-artifact baru yang menjadi load-bearing refs tidak masuk registry dependency surface.

Verdict ini tidak menyatakan bahwa WS-04 harus didispatch. Sebaliknya: label **NOT_DISPATCHABLE** pada remediation adalah benar. Verdict ini hanya menyatakan patch remediation belum layak diintegrasikan sebagai final contract-corrected document set tanpa koreksi numbered di bawah.

## 1. Evidence base exact git-object

Semantic evidence untuk review ini dibaca dari git objects, bukan dari semantic working tree/main worktree. File working tree hanya dipakai untuk menulis review ini.

### 1.1 Commits dan diff range

| Item | Object/hash |
|---|---|
| base commit | `5b72bc832215979981ffa2c397d816dde3347f85` |
| head remediation commit | `15e0383be68f8a6f798c1481e2cd73cf160f7059` |
| remediation branch | `x/plan-ws04-rehearsal-remediation-r2` |
| exact diff scope | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`, `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md`, `lane-prompts/post-migration/22-production-copy-rehearsal.md` |

### 1.2 Blob hashes primary evidence

| File | Base blob | Head blob |
|---|---|---|
| `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` | `26f38c5d892672c7a8f0988bd218c143c7c4a465` |
| `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `0ed2cc50fae847b169b21dda631c939157bde775` | `8c125011889d25404548225ac9b2f8ab7535e0dc` |
| `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `3ed58229648506f44d66c61b7ead8116bb40afac` | `9896bd886e81c1e17e53b73432c9333fe2594b63` |

Canonical audit input yang diminta:

| File | Ref canonical | Blob |
|---|---|---|
| `docs/reviews/ws04-rehearsal-adversarial-r1-2026-12.md` | `integrate/keeper` | `cab3aff165823f67bdf4f9061e9641ec998b0114` |

Blob canonical audit yang sama juga ada pada head remediation (`15e0383be68f8a6f798c1481e2cd73cf160f7059`), sehingga tidak ada divergence audit input antara `integrate/keeper` dan head remediation.

Upstream objects yang dipakai untuk cross-check exact matrix/reference pada head remediation:

| File | Head blob |
|---|---|
| `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |
| `docs/ops/em7plus-scale-redesign-2026-12.md` | `07e03449e0e4cbe31dfb14eea4e9d84761d81346` |
| `docs/ops/pre-migration-program-r2-2026-12.md` | `5c02a0d965d99e981f6ab496d3cd33aaf1673f4d` |
| `docs/ops/exact-lineage-migration-design-2026-12.md` | object ada pada head dan referensi `XL-AM-01`/§7.2 resolve |
| `docs/ops/em6-streaming-redesign-2026-12.md` | object ada pada head dan referensi R3-04..R3-14 resolve |

### 1.3 Batas verification review

- Tidak ada rehearsal, production copy, production data, raw rows, secret, artifact binary, atau implementation command yang dijalankan.
- Tidak ada `npm run verify` penuh, sesuai batas dispatch review ini.
- Scope diff remediation diverifikasi exact tiga file di atas.
- `git diff --check 5b72bc832215979981ffa2c397d816dde3347f85..15e0383be68f8a6f798c1481e2cd73cf160f7059` exit `0`.
- Scan manual file-like references pada tiga file scoped tidak menemukan path `docs/...`, `lane-prompts/...`, `package.json`, atau `package-lock.json` yang hilang pada head commit. Ini bukan bukti semantic correctness, hanya dead-file-ref check sempit.

Line references di bawah memakai shorthand `design` = blob head `26f38c5d892672c7a8f0988bd218c143c7c4a465`, `lane` = blob head `9896bd886e81c1e17e53b73432c9333fe2594b63`, dan `contract` = blob head `8c125011889d25404548225ac9b2f8ab7535e0dc`; format `name:line` adalah line number 1-based pada blob head tersebut.

## 2. Independent disposition matrix terhadap klaim lane

| Blocker R1 | Klaim lane round-2 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| B1 topology `S_pre`/mutation/`S_final` | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Arah dua track benar, tetapi run/copy identity, digest/equality linkage, artifact refs, dan lane wording simulation masih kontradiktif; lihat blocker R2-01. |
| B2 enum `dataClass` | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Literal ilegal memang dikeluarkan, tetapi taxonomy baru tidak dipropagasikan ke measurement template/artifact shapes; lihat blocker R2-02. |
| B3 scale representativeness | CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8** | Shape admission content-bound, dimension comparison, disposition, scale refs, variance/extrapolation reconciliation substantif. Machine schema/validator tetap upstream B8. |
| B4 deterministic replay | CLOSED-CONTRACT | **NOT-CLOSED** | Requirement prose ada, tetapi artifact proof belum mempunyai logical proof structure/execution identity yang cukup; lihat blocker R2-03. |
| B5 checkpoint/failure injection | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Upstream matrix diimpor, tetapi stable ids dan exact row windows tidak lengkap; lihat blocker R2-04. |
| B6 contention/churn measurement | CLOSED-CONTRACT | **PARTIAL** | Controlled contention harness/admissibility substantif, tetapi integration ke measurement rows/template dan controlled write ledger belum exact; lihat blockers R2-02 dan R2-05. |
| B7 oracle independence/freeze | CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8** | Query matrix digest/freeze/coverage/producer/verifier/module-boundary binding substantif. Machine schema/golden vectors tetap upstream B8 dan tidak boleh dianggap ada. |
| B8 canonical machine artifacts | BLOCKED-UPSTREAM | **GENUINELY BLOCKED, but boundary INEXACT** | Tidak fake-closed: dokumen jelas menolak shadow registry dan menyatakan NOT_DISPATCHABLE. Namun boundary tidak exact karena load-bearing artifact refs baru tidak masuk dependency surface; lihat blocker R2-06. |
| B9 rollback/restore/smoke oracle | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Semantic equality/exactly-once/smoke freeze direction benar, tetapi logical schema tidak memuat reverse-merge proof field wajib; lihat blocker R2-07. |
| B10 dispatchability/packaging | CLOSED-CONTRACT packaging; NOT_DISPATCHABLE | **PARTIAL** | Canonical path/mode/three-state reporting benar dan owner dependencies tidak disembunyikan. Namun packaging belum clean karena lane mission masih menyebut simulation dan run/copy identity kontradiktif. |

## 3. Numbered blockers

### R2-01 — B1/B10: topology copy dan lifecycle execution path masih bukan satu model exact

**Evidence.**

1. Design masih mendefinisikan `rehearsalRun` sebagai “satu eksekusi candidate terhadap satu copy” dengan tuple singular `copyId` (`design:95-103`). Pada saat yang sama run manifest baru mempunyai `copyTopology.tracks[]` dengan `copyId` per track (`design:198-207`) dan review round-2 menyatakan topology adalah **multiple inventoried copies** (`contract:142`). Tidak ada amendment yang mengubah definisi run menjadi umbrella multi-copy/multi-track atau menyatakan top-level `copyId` sebagai pristine source identity.
2. Pure track hanya menyatakan path `S_pre(copyId=pristine)` → sterile execution → `S_final(copyId=pristine)` (`design:450`). Ia tidak mewajibkan invariant `S_pre.contentDigest == S_final.contentDigest` atau failure bila ada mutation/uncontrolled write. `S_pre.copyId == S_final.copyId` saja (`design:448`) tidak membuktikan state identical/sterile.
3. Controlled track mewajibkan `derivedFromCopyId`, `cloneBaseDigest`, dan `preMutationEqualityProofRef` (`design:451-453`), tetapi tidak ada validation rule yang mengikat equality proof ke `S_pre` exact, tidak ada rule `S_pre.contentDigest == cloneBaseDigest` pada pre-mutation boundary, dan tidak ada conditional-required rule per `trackClass`; schema menulis fields itu optional generic (`design:203-204`).
4. `controlledWriteLedgerRef`, `preMutationEqualityProofRef`, dan `lifecycleClaimRef` adalah load-bearing refs (`design:203-205`, `design:453`) tetapi tidak mempunyai artifact role/schema/producer/custody entry pada artifact roles minimum (`design:228-254`) dan tidak disebut dalam registry dependency list (`design:288-301`).
5. Lane prompt masih menyatakan misi “copy-forward execution, online pre-copy, **delta closeout simulation**” (`lane:48`), padahal lane detail dan contract menyatakan final closeout harus recompute actual dan “bukan simulasi” (`lane:121`; `design:438`, `design:457`).

**Serangan.** Operator dapat membuat manifest yang superficially lengkap tetapi tidak membuktikan lifecycle yang dimaksud: pure track dapat berubah tanpa ledger/penjelasan; controlled-clone equality proof dapat menunjuk snapshot/window lain; top-level run/copy identity dapat diisi berbeda oleh dua implementer; dan kata “simulation” pada mission dapat dibaca sebagai licence untuk closeout non-actual sampai konflik prompt/contract di-stopkan manual.

**Correction exact.**

1. Amend definisi `rehearsalRun`: apakah satu run adalah umbrella multi-track multi-copy, atau setiap track adalah sub-run dengan `runTrackId`; interpretasikan/hapus top-level `copyId` secara explicit.
2. Pure track: tambahkan invariant digest equality/no-write proof, atau jadikan setiap perbedaan uncontrolled mutation failure.
3. Controlled track: tambahkan conditional-required rules dan equality linkage antara clone derivation proof, `S_pre`, `cloneBaseDigest`, equality proof, mutation window, dan controlled write ledger.
4. Tetapkan artifact identities/roles untuk controlled write ledger, pre-mutation equality proof, lifecycle claim/proof, dan clone derivation proof.
5. Koreksi `lane:48` menjadi final closeout recompute actual, bukan simulation.

### R2-02 — B2/B6: taxonomy dan admissibility fields tidak konsisten dengan measurement/artifact shapes

**Evidence.**

1. §8.1 mewajibkan setiap measurement row memuat `migrationMode`, `copyRole`, `mutationOverlay`, `trackClass`, `admissibilityClass`, dan `contentionProfileId` bila applicable (`design:711`). §3 juga mewajibkan tag-copy fields untuk copy-derived artifacts/measurements (`design:143-153`). Namun numeric evidence template yang “wajib disalin apa adanya” (`design:759-766`) tidak memuat fields tersebut.
2. Run-manifest `artifactInventory[]` tidak mempunyai `copyRole`, `mutationOverlay`, `trackClass`, atau `trackId` untuk copy-derived artifacts (`design:217-219`).
3. `ws04-production-shape-admission.v1` copy-derived tetapi logical minimum-nya tidak memuat copyRole/mutationOverlay/track binding (`design:353`).
4. `ws04-rollback-restore-oracle.v1` juga tidak memuat copyRole/mutationOverlay/track binding (`design:616`).
5. Lane precondition menyatakan setiap run manifest/measurement/evidence row wajib memuat `migrationMode` exact (`lane:15`), tetapi failure row fields di design tidak memuat `migrationMode` (`design:880`).

**Serangan.** Dua implementer tidak dapat menghasilkan field-compatible measurement register: satu mengikuti §8.1, satu menyalin template §8.3 apa adanya. Artifact validator juga tidak dapat membedakan pristine versus controlled-clone untuk shape/rollback evidence. Ini enum/type mismatch internal, bukan sekadar absence canonical machine schema upstream.

**Correction exact.** Amend §8.3 atau nyatakan explicit mandatory additional columns; tambahkan migration/copy/track/admissibility/contention fields where applicable ke artifact inventory dan logical shapes copy-derived; selaraskan failure/evidence row definition dengan klaim lane.

### R2-03 — B4: deterministic replay proof adalah klaim machine-checkable tanpa oracle/artifact structure yang cukup

**Evidence.** `ws04-deterministic-replay-proof.v1` muncul sebagai artifact role (`design:245`), registry dependency (`design:295`), output lane (`lane:223`), dan requirement R10 (`design:660`). Tetapi berbeda dari shape admission/query matrix/contention/rollback oracle, tidak ada logical minimum schema untuk artifact ini. R10 hanya menyebut dua execution, daftar stage, kategori digest yang dibandingkan, whitelist timestamp/locator/process id, dan full end-to-end repeat (`design:660`); lane mengulang hal serupa (`lane:178`). Tidak ada field exact untuk:

- identity dua atau lebih execution (`executionId`, process/workspace clean state, start/end refs);
- frozen input/candidate/config bundle digest per execution;
- per-stage input/output artifact refs dan expected-vs-actual digest rows;
- canonicalization/whitelist application proof;
- error-class comparison rows;
- full end-to-end repeat linkage ke stage-level repeats;
- independent verifier identity/result;
- mismatch disposition machine-readable.

**Serangan.** Harness dapat menjalankan fungsi yang sama dua kali dalam proses/memory yang sama dan menyebutnya dua execution, atau membandingkan hanya artifact akhir tanpa membuktikan stage deterministic. Artifact digest panjang dapat tampak rigorous tanpa oracle yang membuktikan clean execution, input byte-identity, whitelist exact, dan mismatch classification.

**Correction exact.** Tambahkan logical minimum proof: proof id/run/candidate refs, input bundle refs/digests, execution array dengan distinct process/workspace/environment identity, stage results array, pairwise comparison rows, whitelist canonicalization refs, full end-to-end repeat refs, mismatch taxonomy, independent verifier identity/result, dan fail-closed semantics. Machine schema final tetap upstream B8, tetapi logical contract harus cukup untuk dua implementer menghasilkan proof yang sama.

### R2-04 — B5: kill/resume/failure-injection matrix belum exact per stable window

**Evidence positif.** Remediation benar mengimpor copy-forward §11.4, finalization `CF-FIN-REC-1`, EM7+ §8.4, repeated resume, post-commit pre-response, dan failure classes minimum (`design:476-495`; `lane:123`). Ini lebih kuat daripada broad prose round-1.

**Hole.**

1. Contract mewajibkan stable test id per row (`design:476`), tetapi hanya copy-forward subset yang diberi id `WS04-KR-CF-01..08` (`design:480-489`). Lima finalization crash windows (`design:491`) dan dua belas EM7+ windows (`design:493`) tidak diberi stable test id.
2. `WS04-KR-CF-07` menulis “kill sebelum/dalam/sesudah final seal” dalam satu row (`design:488`) padahal itu tiga exact crash windows berbeda dan row schema menuntut “exact crash/fault window” (`design:495`).
3. Required execution lama masih menyebut matrix “pada rehearsal scope yang owner-approved” (`design:440`), meskipun paragraph baru menyatakan matrix mandatory tidak dapat dikurangi (`design:476`). Lane memang memperbaiki ini (`lane:123`), tetapi design internal tetap memuat wording broad-scope.
4. Artifact matrix tidak mempunyai logical minimum envelope/row schema; hanya prose field list. Karena B8 mengakui machine schema belum ada, ini tidak otomatis blocker upstream — tetapi stable ids/exact row windows adalah contract-level minimum yang masih hilang.

**Serangan.** Operator dapat memilih satu kill di sekitar final seal dan mengklaim row `WS04-KR-CF-07` pass untuk tiga windows; dua verifier tidak dapat membandingkan matrix karena finalization/EM7 rows tidak punya ids stabil. Owner-approved-scope wording dapat digunakan untuk menyusutkan matrix ke window mudah, persis serangan B5 round-1.

**Correction exact.** Beri stable id unik untuk setiap window finalization dan EM7+, pecah `WS04-KR-CF-07` menjadi subtests exact per pre/during/post final-seal window, hapus/klarifikasi wording owner-approved-scope agar owner hanya dapat menambah, dan tambahkan logical row envelope minimum sambil tetap menandai canonical schema final sebagai upstream B8.

### R2-05 — B6: controlled-contention measurement belum terintegrasi exact dengan mutation ledger/topology

**Evidence positif.** §8.1A substantif: contention profile frozen/versioned, production-rate basis content-bound, concurrent reads/writes/report queries/checkpoint/IO pressure, lockWait/checkpoint overlap, sterile lower-bound vs diagnostic-only default, dan admissibility hanya lewat pre-run owner amendment (`design:720-740`; `lane:180`). Ini koreksi arah yang benar.

**Hole.**

1. Controlled-contention harness “wajib mencakup production-rate write/read mix” pada controlled clone (`design:733`), tetapi contract tidak menyatakan apakah writes contention itu adalah controlled mutations yang wajib masuk `controlledWriteLedgerRef` (`design:453`), bagaimana dipisahkan dari CF-MUT mutation-window writes, atau bagaimana mutation window start/end berlaku bila contention berjalan selama measurement saja.
2. `ownerOrProgramApprovalRef?` pada contention profile optional (`design:724`) meskipun production-rate basis harus owner-approved/content-bound dan harness menjalankan controlled writes pada copy turunan produksi.
3. Measurement integration tetap cacat karena template §8.3 tidak memuat `contentionProfileId` dan taxonomy fields lain; lihat R2-02.

**Serangan.** Contention writes dapat menjadi controlled writes di luar ledger, sehingga invariant “tidak ada write operator ad-hoc di luar ledger” (`design:453`) tidak enforceable. Atau operator dapat memisahkan contention dari mutation window dan mengklaim closeout/churn measurement tanpa membuktikan state topology yang sama. Angka contention juga dapat tetap tidak dapat masuk register karena rows/template tidak kompatibel.

**Correction exact.** Definisikan relasi exact antara contention writes, controlled mutation window, controlled write ledger, CF-MUT drills, dan `mutationWindowStart/End`; buat owner/program approval mandatory bila harness menulis pada controlled clone; perbaiki measurement template/rows sesuai R2-02.

### R2-06 — B8: blocked boundary genuine tetapi tidak exact untuk artifact baru yang load-bearing

**Evidence positif.** §5.4 benar secara postur: WS-04 membutuhkan canonical machine artifacts, shadow schema lokal dilarang, schema requirements spesifik, upstream dependencies ADV-05/06/13/14 dan artifact-CAS disebut, serta run dinyatakan tidak machine-verifiable/NOT_DISPATCHABLE bila dependency absent (`design:286-305`). Ini bukan fake-closure.

**Hole.** Boundary belum exact. Artifact-role table dan §5.4 tidak mengcover seluruh artifact/ref correctness-critical baru:

1. controlled write ledger, pre-mutation equality proof, clone derivation proof, lifecycle claim/proof tidak ada artifact identity/schema/role/registry requirement;
2. production-copy profile/histogram disebut artifact role (`design:232`) dan output R1 (`design:343`) tetapi tidak mempunyai versioned schema identity dalam daftar machine artifacts minimum;
3. expected production shape reference, owner-approved production operations/rate basis, frozen smoke script package, query hotspot/profile input, dan environmental failure rows adalah input artifacts yang ikut menentukan validity, tetapi boundary tidak menjelaskan apakah mereka bagian `crossdesign-artifact-registry.v1`, owner-frozen bundle, atau lane-local evidence refs;
4. item §5.4 no. 12 menyebut “deterministic replay refs” (`design:301`) padahal `ws04-deterministic-replay-proof.v1` sudah disebut no. 6; wording ini tidak menjelaskan artifact tambahan apa yang dimaksud.

**Serangan.** Walau status blocked tidak disembunyikan, dependency boundary yang tidak lengkap dapat membuat upstream R4 menganggap registry selesai padahal artifact-artifact yang menentukan validity execution path belum terdaftar. Ini blocked-boundary inaccuracy, bukan fake-closure.

**Correction exact.** Perluas §5.4/artifact-role table dengan dependency inventory lengkap untuk seluruh correctness-critical artifact refs baru, pisahkan input artifact owner-frozen versus output artifact WS-04, dan koreksi wording duplicative/ambiguous pada item deterministic replay. Setelah itu B8 boleh tetap `BLOCKED-UPSTREAM`, tetapi boundary-nya menjadi exact.

### R2-07 — B9: rollback oracle logical schema tidak memuat reverse-merge proof wajib

**Evidence.** `ws04-rollback-restore-oracle.v1` logical minimum memuat semantic equality, post-cutover write ledger, rollback phases, smoke suite, writer-reopen criteria, verifier identity/result (`design:615-635`). Namun schema itu tidak mempunyai field untuk reverse-merge scan proof. Prose exact minimum justru mewajibkan “proof scan tidak ada reverse merge otomatis” dan menyatakan evidence incomplete bila reverse-merge scan absent (`design:637`); lane juga mewajibkan reverse-merge scan proof (`lane:170`). Schema rollback juga tidak memuat copyRole/mutationOverlay/track binding meskipun drill post-cutover dilakukan pada controlled clone (`design:609`).

**Serangan.** Artifact dapat pass logical schema sambil tidak memuat scan proof yang oleh prose sendiri adalah hard requirement. Implementer yang mengikuti schema menghasilkan evidence incomplete; implementer yang mengikuti prose menambah field non-schema dan dapat ditolak closed-object validator di masa depan.

**Correction exact.** Tambahkan `reverseMergeScanProofRef` atau struktur exact equivalent, lengkap dengan scan input/output digest, ledger/quarantine reconciliation refs, verifier result, dan no-reverse-merge invariant. Tambahkan copyRole/mutationOverlay/track binding sesuai R2-02.

## 4. Bagian yang benar dan harus dipertahankan

1. **Canonical path dan anti-provenance drift.** Design §0 menetapkan file design sebagai canonical contract, menyatakan tidak ada non-design authority file, dan memisahkan tiga state `contract-corrected-docs-only` / `implementation/artifact-dependencies-closed` / `rehearsal-executed` (`design:26`). Lane mengulang status NOT_DISPATCHABLE (`lane:7`).
2. **Mode migration scope.** `copyforward_archive_cutoff` menjadi satu-satunya input legal revisi ini; fallback memerlukan amendment versioned (`design:182`, `design:505-509`; `lane:15`, `lane:133`).
3. **Literal dataClass ilegal dikeluarkan dari contract/lane aktif.** Design/lane menyatakan `production-copy-pure` dan `controlled-write-diagnostic` invalid (`design:125`; `lane:60`). Residualnya propagation type, bukan penggunaan literal ilegal aktif.
4. **Production-shape admission.** R1 membutuhkan expected production shape owner/WS-00 content-bound, per-dimension comparison, disposition exact, dan deviation cross-refs (`design:339`, `design:349-369`). Scale reconciliation 100k/250k/500k/1M plus variance/extrapolation ditambahkan (`design:661`). Pada docs level ini substantif menutup B3, dengan machine schema tetap upstream B8.
5. **Contention/admissibility direction.** §8.1A benar menolak sterile pure measurement sebagai production window proof, membuat controlled contention evidence mandatory/diagnostic-only default, dan melarang retroactive admissibility amendment (`design:735-740`).
6. **Oracle independence/freeze direction.** Query matrix memuat digest, witness/signature refs, created-before-execution proof, snapshot/epoch binding, coverage, producer/verifier, module boundary, forbidden dependencies, dan shared-library exceptions digest-bound (`design:564-582`). Pada docs level ini menutup inti B7.
7. **Rollback/restore direction.** Semantic equality bukan sekadar hash file, exactly-once quarantine, replay eligibility, frozen smoke digests, actor/witness, failure injection, dan writer-reopen criteria adalah koreksi yang benar (`design:637`).
8. **B8 tidak fake-closed.** Dokumen tidak mendeklarasikan machine-verifiable readiness dari prose saja; ia menyatakan registry/schema/golden-vector upstream blocked dan melarang shadow registry (`design:303-305`).
9. **Owner dependencies tidak disembunyikan.** Residual owner/program gates, harness absence, frozen smoke absence, ADV dependencies, dan NOT_DISPATCHABLE visible (`design:925-940`; `contract:155-170`; `lane:7`). Tidak ada klaim production GO.
10. **Diff hygiene remediation.** Exact diff scope memang hanya tiga file yang diizinkan dan `git diff --check` pada range evidence exit `0`.

## 5. Required correction order

1. **Koreksi packaging/execution wording.** Hapus `delta closeout simulation` dari lane mission dan selaraskan definisi `rehearsalRun`/top-level `copyId` dengan multi-track topology.
2. **Kunci taxonomy propagation.** Amend measurement template, artifact inventory, failure/evidence rows, shape admission, rollback oracle, contention rows, dan manifest conditional-required rules untuk `migrationMode`, `copyRole`, `mutationOverlay`, `trackClass`, `trackId`, `admissibilityClass`, `contentionProfileId`.
3. **Kunci topology proof artifacts.** Definisikan controlled write ledger, clone derivation proof, pre-mutation equality proof, lifecycle claim/proof, digest equality rules, dan window linkage untuk pure/controlled tracks.
4. **Kunci deterministic replay oracle logical shape.** Tambahkan execution identity, input bundle, stage comparisons, whitelist application, full-repeat refs, mismatch taxonomy, verifier fields.
5. **Kunci kill/resume matrix row identity.** Tambahkan stable ids per exact window, pecah multi-window rows, hapus wording owner-reducible residual.
6. **Kunci contention/ledger integration.** Hubungkan contention writes ke controlled write ledger/mutation window atau pisahkan sebagai ledger class exact; buat approval mandatory bila menulis ke controlled clone.
7. **Kunci rollback oracle field completeness.** Tambahkan reverse-merge scan proof dan copy/track tags.
8. **Perluas B8 blocked dependency boundary.** Masukkan semua artifact/input correctness-critical baru ke artifact-role/registry dependency inventory tanpa membuat shadow schema.
9. **Baru lakukan independent re-review round-3.** Pada titik itu B1/B2/B4/B5/B6/B9 dapat dinilai ulang sebagai `CLOSED-CONTRACT`; B8 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land; WS-04 tetap `NOT_DISPATCHABLE` sampai implementation/artifact dependencies dan owner gates tertutup.

## 6. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- exact evidence range dibaca via `git show`/`git diff` pada commit objects;
- exact remediation scope dikonfirmasi tiga file;
- remediation range `git diff --check` exit `0`;
- review ini tidak menjalankan `npm run verify` penuh, tidak mengeksekusi rehearsal, dan tidak membuka data produksi;
- working diff lane review diverifikasi exact satu file dan `git diff --check` sebelum commit; hasil command final dicatat oleh lane execution report di luar dokumen kontrak.

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, atau production GO.
