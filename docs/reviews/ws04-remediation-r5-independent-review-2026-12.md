# Review independen WS-04 remediation R5 — 2026-12

Tanggal: 2026-12-19
Lane review: `x/review-ws04-remediation-r5-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Round-5 adalah perbaikan substantif terhadap round-4: §5.1A.1 sekarang berisi invariant matrix lintas proof artifacts, ledger memperoleh participants/separation-of-duties plus capture/scan scope objects, dan rollback oracle memperoleh copy identity roles, discriminator, tuple equality, legality/nullability matrix, serta cardinality matrix. Namun verdict belum `READY-INTEGRATE` karena ketiga blocker round-4 belum tertutup machine-exact:

1. `R4-01` tetap **PARTIAL / NOT-CLOSED**: invariant matrix ada, tetapi digest/comparison profile compatibility, beberapa conditional-nullability critical, applicability comparison row, dan controlled endpoint digest semantics masih tidak machine-exact (`R5-01`);
2. `R4-02` tetap **PARTIAL / NOT-CLOSED**: independence sekarang mempunyai identity separation matrix, tetapi reconciliation relational joins masih hilang dan independence instrumentation/capture substrate masih self-attested; attack round-4 berupa satu instrumentation dengan dua identity labels belum dapat ditolak machine (`R5-02`);
3. `R4-03` tetap **PARTIAL / NOT-CLOSED**: scope binding jauh lebih exact, tetapi satu tuple `copyRole/mutationOverlay/trackClass/trackId` masih dipakai ambiguously untuk source/execution/restored-target identities, equality `executionCopyId == restoredTargetCopyId` masih temporal-prose, dan cardinality rollback stop/discard/quarantine tidak machine-constructible karena `rollbackPhases[]` tidak mempunyai `phaseClass` (`R5-03`).

`R3-03` tidak regressed dan tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**. `B8/R2-06` tetap **BLOCKED-UPSTREAM** dan WS-04 tetap **NOT_DISPATCHABLE**. Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
e63e116db51394e731ae9c2caf5ed00d51ef5b86..3d1b8f53e0ac919768914d02ecfeac565922b0eb
```

- old/base commit: `e63e116db51394e731ae9c2caf5ed00d51ef5b86` (`docs(plan): remediasi rehearsal WS-04 r4`), tree `517198ebeaadce97d9543d79743ab26292e961be`;
- new/final commit: `3d1b8f53e0ac919768914d02ecfeac565922b0eb` (`docs(plan): ws04 r5 propagasi + koreksi overclaim kontrak`), tree `5c2fbec144c1082ce09be2c183f7806e46e04fca`;
- tip branch `x/plan-ws04-rehearsal-remediation-r2` yang dicek adalah exact final commit `3d1b8f53e0ac919768914d02ecfeac565922b0eb`.

Checkpoint lineage exact:

| Checkpoint | Commit | Parent | Tree |
|---|---|---|---|
| base | `e63e116db51394e731ae9c2caf5ed00d51ef5b86` | — | `517198ebeaadce97d9543d79743ab26292e961be` |
| 1 R4-01 | `a6b529dd2b0bc15631e6197b7d750e4178df87a2` | `e63e116db51394e731ae9c2caf5ed00d51ef5b86` | `4148ab2d2eb599731a25ea334702821b88d34872` |
| 2 R4-02 | `00da6ccfa414948c1a2bda9cf29b3f8da5eb4c15` | `a6b529dd2b0bc15631e6197b7d750e4178df87a2` | `34d200449ef5d299d9cb03457f61d8cfcd87e7ad` |
| 3 R4-03 | `477f82ee8ffb93f3387232611f93773b6f627f6d` | `00da6ccfa414948c1a2bda9cf29b3f8da5eb4c15` | `a8926e67098b7a585db706027b4b12b5b7298b04` |
| 4 propagation | `3d1b8f53e0ac919768914d02ecfeac565922b0eb` | `477f82ee8ffb93f3387232611f93773b6f627f6d` | `5c2fbec144c1082ce09be2c183f7806e46e04fca` |

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Base blob `e63e116` | Final blob `3d1b8f5` |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `93348ac9063bc3ea9dd605b4e118917ea445d9be` | `001cca43ab4032360e4a71561a4e2419a00bb2ea` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` | `b0a969629086eda229c865c0c19a255feca18b28` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `fd952efa5d9cca78589784559f87bd1ba664c9d1` | `2fc8ba08722ff4090b74256f5444ee8dd674d565` |

Blob checkpoint per file:

| Commit | `design` blob | `contract` blob | `lane` blob |
|---|---|---|---|
| `e63e116db51394e731ae9c2caf5ed00d51ef5b86` | `93348ac9063bc3ea9dd605b4e118917ea445d9be` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` | `fd952efa5d9cca78589784559f87bd1ba664c9d1` |
| `a6b529dd2b0bc15631e6197b7d750e4178df87a2` | `6d6aa96749225cb6245d6a2e6b4eb93a0c8708c0` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` | `565d357fe78956827ea92a9d69c22dcf99615b0c` |
| `00da6ccfa414948c1a2bda9cf29b3f8da5eb4c15` | `26547cd2700eba46ba183dcf7611a59d10520e7a` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` | `01c1fdc72d428941187522de751dde695597e4fe` |
| `477f82ee8ffb93f3387232611f93773b6f627f6d` | `fe2dd9e073b740e901c8264f6634eab5ae7e8830` | `10da1dd3abf7d8978fd66a61615a1345e9cc319d` | `14999d833937555c9ced5caa6ef96698c0787be9` |
| `3d1b8f53e0ac919768914d02ecfeac565922b0eb` | `001cca43ab4032360e4a71561a4e2419a00bb2ea` | `b0a969629086eda229c865c0c19a255feca18b28` | `2fc8ba08722ff4090b74256f5444ee8dd674d565` |

Canonical independent review round-4 diverifikasi sebagai commit object `3f90f197c4023938ec68ac5e6a986bfab795bcd0` (`docs(reviews): review independen remediasi WS-04 round 4`) pada `integrate/keeper` tip `ae13e5eaa4c44dd2c13d0aea73695a5141ddf3d8`; path blob `docs/reviews/ws04-remediation-r4-independent-review-2026-12.md` = `3193f82fcb903414b8c864af00ac24146cb2d410`.

Diff patch evidence range yang direview mempunyai SHA-256 `186c40eb7f3dd0620c39a41b5549b419f41a61d8cd16d8ac6a2d8111999750ba` ketika dihasilkan dengan `git diff e63e116db51394e731ae9c2caf5ed00d51ef5b86..3d1b8f53e0ac919768914d02ecfeac565922b0eb -- <tiga path scoped>`.

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse`, `git cat-file`). Main worktree tidak dipakai sebagai semantic evidence. Semua line reference `design:<line>`, `contract:<line>`, dan `lane:<line>` di bawah merujuk final blob pada commit `3d1b8f53e0ac919768914d02ecfeac565922b0eb`, bukan working tree branch review ini.

Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision. Istilah `CLOSED-CONTRACT` berarti logical contract docs-level cukup untuk implementer/verifier independent menghasilkan artifact yang dapat dibandingkan, **subject to B8/harness**; ia tidak berarti machine validator atau rehearsal harness sudah ada.

## 2. Independent disposition matrix terhadap klaim lane

| Blocker R4 | Klaim lane round-5 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R4-01 proof artifacts tidak machine-constructible penuh | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | §5.1A.1 kini berisi matrix foreign-key/copy/digest equality, cardinality, continuous coverage, conditional nullability, dan negative expectations (`design:459-517`). Ini perbaikan besar. Namun equality masih didefinisikan “under profile yang dirujuk” tanpa invariant bahwa profile canonical sama/compatible; `rowCountEqualityResult`, `mismatchRef`, dan `stateDigestRef` masih optional tanpa conditional nullability exact; controlled endpoint digest equality/inequality tidak dinyatakan. Lihat R5-01. |
| R4-02 ledger independence/capture-scan coverage tidak third-party machine-checkable | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | Ledger sekarang mempunyai `participants`, `separationOfDuties`, capture/scan scope objects, continuity, amendment-ref conditional, dan negative expectations (`design:253-333`). Namun reconciliation count/digest fields tidak terbind relational exact ke `entryTotals` dan `independentCapture`; separation masih identity-label based tanpa instrumentation/substrate separation proof machine-checkable. Attack same-instrumentation/two-labels masih hidup. Lihat R5-02. |
| R4-03 rollback scope binding tidak exact | CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu re-review | **PARTIAL / NOT-CLOSED** | Rollback oracle sekarang mempunyai `sourceCopyId`/`executionCopyId`/`restoredTargetCopyId`, uniqueness/discriminator, equality-mandatory nested tuple, legality/nullability matrix, cardinality matrix, dan negative validator expectations (`design:1007-1088`). Namun copy taxonomy role masih ambiguous antara source/execution/restored target, pre-cutover rollback dipaksa `pristine/none` tanpa binding machine ke shadow-target reality, equality execution/restored target masih temporal prose, dan stop/discard/quarantine coverage tidak dapat divalidasi karena tidak ada `phaseClass`. Lihat R5-03. |

Regression maintenance: `R3-03` tetap **CLOSED-CONTRACT at docs level, subject to harness/B8**; `R2-06/B8` tetap **BLOCKED-UPSTREAM**. Tidak ada evidence bahwa round-5 membuka implementation freeze, mengisi owner threshold, atau memberi production GO.

## 3. Numbered blockers round-5

### R5-01 — Invariant matrix proof artifacts substantif, tetapi machine-exactness critical masih incomplete sehingga R4-01 belum closed

**Evidence positif.** Round-5 menambahkan relational/coverage/nullability invariant matrix yang explicitly diminta review R4: foreign-key/copy/digest joins ke manifest (`design:463-471`), ledger ordinal/comparison/event cardinality (`design:473-494`), pure no-write continuous coverage (`design:496-502`), conditional-required matrix per `claimClass` (`design:504-515`), dan negative validator expectations (`design:517`). Lane prompt mempropagasikan requirement ini ke R5 (`lane:120-123`) dan §5.4 memasukkan validator semantics round-5 sebagai upstream dependency (`design:622`).

**Hole.**

1. **Digest/comparison profile compatibility tidak exact.** Matrix menyatakan “Equal” berarti byte-equal canonical value “di bawah canonical digest/comparison profile yang dirujuk” (`design:461`). Rows kemudian memakai equality `under canonicalDigestProfileRef` atau `under canonicalComparisonProfileRef` (`design:468-470`), tetapi tidak ada invariant bahwa proof artifacts yang dibandingkan memakai profile yang sama, profile yang compatible menurut owner-frozen registry, atau profile yang sama dengan profile manifest/track. Dua artifact dapat memilih profile berbeda; byte equality digest kemudian tidak membuktikan semantic equality content.
2. **Conditional nullability critical masih terselesaikan oleh inferensi.** `mismatchRef?` optional pada clone/premutation comparison rows (`design:387`, `design:409`) tanpa matrix required-on-fail/forbidden-on-pass. `rowCountEqualityResult?` optional (`design:409`) dan matrix hanya menyatakan pass “bila applicable” (`design:479`) tanpa applicability per `scopeId` (`whole-copy`, `table-inventory`, `schema-migration-state`). Lifecycle `stateDigestRef?` juga optional (`design:443`) tetapi tidak masuk conditional-nullability matrix. Validator machine tidak dapat memutuskan kapan absence invalid tanpa menebak semantics.
3. **Controlled endpoint digest relation tidak dinyatakan exact.** Matrix mengikat clone base dan `S_pre` (`design:469-470`) serta closeout input ke `S_final` (`design:471`), tetapi tidak menyatakan relasi exact antara controlled `S_pre.contentDigest` dan `S_final.contentDigest`: apakah inequality tidak pernah wajib karena net-zero writes legal, atau equality/inequality conditional pada ledger mutation effect. Tanpa statement itu, validator dapat salah menolak controlled write net-zero yang sah atau salah menerima claim yang tidak menjelaskan endpoint equality.
4. **Batch-to-ledger exactly-once masih belum operational.** Lifecycle matrix mensyaratkan union `evidenceRefs[]` pada `CONTROLLED_WRITE_BATCH` mencakup semua ledger entries exactly once (`design:490`), tetapi event schema tidak mempunyai field `ledgerEntryRefs[]`, entry-id multiset digest, atau rule bahwa refs tersebut harus resolve specifically ke ledger entries. Envelope `evidenceRefs[]` umum dapat membuat implementer berbeda menencode coverage berbeda.

**Serangan.** Implementer A memakai satu canonical digest profile dan implementer B profile lain; keduanya byte-compare digest tetapi membuktikan hal berbeda. Implementer lain menghilangkan `mismatchRef` pada comparison fail atau `rowCountEqualityResult` pada table inventory dengan klaim “not applicable”; validator yang berbeda dapat membuat keputusan berbeda. Harness juga dapat mengisi batch events dengan evidence refs umum yang tidak exactly-once terhadap ledger entries sambil tetap memenuhi envelope.

**Correction exact.** Tambahkan compatibility/equality matrix untuk canonical digest/comparison profile refs lintas proof artifacts dan manifest; lengkapi conditional nullability untuk setiap optional critical (`mismatchRef`, `rowCountEqualityResult`, `stateDigestRef`, interim/final artifact fields) dengan required/forbidden/null rules per result/scope/claimClass; nyatakan controlled endpoint digest relation exact (termasuk net-zero write legality); encode batch-to-ledger entry coverage dengan explicit ledger-entry refs/count/canonical multiset digest dan negative validator expectations.

### R5-02 — Ledger independence membaik tetapi masih identity-label self-attestation; reconciliation relational joins hilang sehingga R4-02 belum closed

**Evidence positif.** Logical minimum ledger sekarang memuat `participants` dan `separationOfDuties` (`design:253-266`), capture scope object dengan copy/track/window/surface/drain/`S_final` linkage (`design:287-300`), scan scope superset mutation window sampai `S_final` (`design:308-319`), closed-world `writeClass` exhaustive (`design:324`), dan invariant identity resolution/pairwise distinctness/scope equality/no-gap/negative expectations (`design:326-333`). `captureMethodAmendmentRef` mandatory iff `equivalent-amended` (`design:288-290`), dan §8.1A sudah diharmoniskan menjadi closed-world exhaustive (`design:1239`).

**Hole.**

1. **Reconciliation relational joins tidak machine-exact.** Schema memuat `expectedCount`, `actualCount`, `ledgerCanonicalDigest`, dan `capturedCanonicalDigest` (`design:302-305`) serta ledger `entryTotals.entryCount/canonicalEntrySetDigest` dan capture `capturedWriteCount/capturedCanonicalDigest` (`design:278-300`). Namun invariant matrix tidak menyatakan equality wajib: `expectedCount == entryTotals.entryCount`, `actualCount == independentCapture.capturedWriteCount`, `ledgerCanonicalDigest == entryTotals.canonicalEntrySetDigest`, dan reconciliation `capturedCanonicalDigest == independentCapture.capturedCanonicalDigest`. Validator masih harus menginferensi binding dari nama field.
2. **Instrumentation/substrate independence tidak diencode.** Separation matrix hanya membandingkan identity strings/roles (`design:258-265`, `design:328-329`). Negative expectation menyebut capture/scan/ledger “diproduksi instrumentation yang sama tanpa separation proof sah” (`design:333`), tetapi schema tidak memuat instrumentation identity, implementation fingerprint, capture-substrate identity/lineage, atau field/proof canonical yang dimaksud “separation proof”. Dua identity berbeda dapat tetap menjalankan instrumentation sama yang sama-sama tidak melihat unknown write.
3. **Owner exception bukan hidden self-attestation, tetapi tidak menutup independence gap.** `exceptionRef` memang owner-frozen/versioned/pre-run dan harus enumerate exact pairs (`design:263-265`, `design:329`), sesuai koreksi R4. Saya tidak menilai existence exception itu sendiri sebagai blocker. Blockernya adalah bahwa bahkan tanpa exception, distinctness masih hanya membuktikan label identity berbeda; ia tidak membuktikan capture/scan substrate benar-benar independent dari ledger instrumentation.

**Serangan.** Harness memakai satu write-watch implementation yang sama untuk ledger, capture, dan scan, tetapi mendaftarkan tiga identity berbeda. Identity matrix pass karena strings distinct; unknown write yang tidak terlihat instrumentation tidak muncul di ketiganya. Count/digest reconciliation tetap equal — terlebih lagi karena artifact tidak harus membuktikan bahwa reconciliation fields benar-benar berasal dari `entryTotals` dan capture. Scan scope tampak full-window, tetapi completeness tetap self-attested oleh substrate yang sama.

**Correction exact.** Tambahkan relational equality rows untuk reconciliation count/digest ke `entryTotals` dan `independentCapture`; encode machine-checkable capture/scan/ledger instrumentation atau substrate identity/lineage plus separation proof minimum, termasuk negative validation untuk same-instrumentation-different-label; tetapkan exact schema/verifier rule untuk owner-frozen overlap exception dan pair enumeration; jangan biarkan aggregate result fields menggantikan recomputability third-party.

### R5-03 — Rollback scope identity/cardinality membaik tetapi copy taxonomy role dan rollback phase coverage belum machine-exact sehingga R4-03 belum closed

**Evidence positif.** Oracle round-5 menghapus `copyId` generik pada scope/nested rows dan menggantinya dengan `sourceCopyId`, `executionCopyId`, `restoredTargetCopyId`, inventory ref, discriminator, uniqueness rules, tuple equality, operation-class legality/nullability matrix, cardinality matrix, serta negative expectations delapan item (`design:1007-1088`). Lane prompt mempropagasikan model ini (`lane:168-170`) dan evidence completeness mengikat matrix exact (`design:1430`).

**Hole.**

1. **Satu tuple taxonomy tidak cukup untuk tiga copy identities.** Scope binding memuat tiga copy identity roles (`design:1013-1018`) tetapi hanya satu tuple `copyRole/mutationOverlay/trackClass/trackId` (`design:1019`). Tuple itu di-copy ke nested rows dan diikat ke `executionCopyId` (`design:1060`), sementara legality matrix archive/backup menyatakan role harus consistent dengan `sourceCopyId` (`design:1066`) dan consistency prose menyebut `sourceCopyId`/`executionCopyId` (`design:1072`). Ketika source dan execution/restored target berbeda, tidak ada machine way untuk mengetahui tuple mendeskripsikan copy mana. Restored target bahkan dapat bukan anggota `copyTopology.tracks[]`, sehingga taxonomy target tidak terdefinisi.
2. **Pre-cutover rollback dipaksa taxonomy yang tidak terbukti cocok dengan operasi aktual.** Required execution mengatakan pre-cutover rollback adalah stop/discard/quarantine **shadow target** tanpa menyentuh source copy authority (`design:996`). Matrix malah mewajibkan `copyRole=pristine` dan `mutationOverlay=none` (`design:1069`) sementara `executionCopyId` adalah “copy inventory id tempat operasi berjalan” (`design:1058`). Tidak ada invariant yang membuktikan shadow target tersebut memang pristine/none; bila yang dimaksud adalah source authority, operation tidak berjalan di sana. Ini ambiguity substantif, bukan sekadar naming.
3. **Equality execution/restored target masih temporal prose.** `executionCopyId` untuk restore “sama dengan `restoredTargetCopyId` setelah restore selesai” (`design:1014-1015`, `design:1058`). Oracle tidak mempunyai machine state/phase marker yang menentukan kapan restore selesai dan equality mulai wajib, maupun apa nilai sah sebelumnya. Validator tidak dapat mengevaluasi invariant tersebut tanpa narrative interpretation.
4. **Stop/discard/quarantine cardinality tidak machine-constructible.** Cardinality matrix mensyaratkan `rollbackPhases` rows “mencakup stop/discard/quarantine phases” (`design:1081`), tetapi schema row hanya mempunyai `phaseId`, scope/operation/copy fields, timestamps, actor/witness/failure/recovery refs (`design:1043-1045`); tidak ada `phaseClass` closed enum atau exact multiplicity per class. Validator tidak dapat membedakan stop row dari discard/quarantine row atau membuktikan coverage minimum. Post-cutover drill juga hanya `>= 1 rollbackPhases` (`design:1082`) tanpa required phase classes.

**Serangan.** Implementer A mengisi tuple berdasarkan source copy, implementer B berdasarkan execution/restored target; keduanya dapat mengklaim mengikuti matrix. Implementer lain memberi `phaseId` bebas seperti `phase-1`/`phase-2` dan menyatakan stop/discard/quarantine tercakup; validator tidak mempunyai machine field untuk menolaknya. Pre-cutover rollback dapat memakai taxonomy pristine/none hanya untuk memenuhi matrix walaupun execution copy shadow target bukan pristine.

**Correction exact.** Pisahkan taxonomy per identity (misalnya `sourceCopyRole`, `executionCopyRole`, `restoredTargetCopyRole` plus overlay/track applicability) atau tambahkan `taxonomySubject` closed enum exact per operation; definisikan topology/inventory binding untuk restored target; encode restore lifecycle state dan exact point saat `executionCopyId == restoredTargetCopyId` wajib; koreksi pre-cutover rollback taxonomy agar sesuai shadow-target/source-authority reality; tambahkan `phaseClass` closed enum dan exact cardinality/coverage per operationClass, lalu propagasikan ke lane/contract.

## 4. Regression audit terhadap bagian round-4 yang benar

1. **R3-03 tidak regressed.** Encoding CF/FIN versus EM7 exact tetap sama: CF/FIN catalogue id dengan `stableWindowId=null`/`stageId=null`; EM7 `stableTestId=WS04-KR-EM7:<stageId>:<stableWindowId>`; `rowId`, `attemptOrdinal`, uniqueness tuples, negative validator expectations, dan semantic join exact tetap ada (`design:883`; `lane:123`; `contract:210`, `contract:250`). Perbandingan extraction base-vs-final atas lines encoding tersebut identical, dan diff range tidak menurunkan encoding itu.
2. **Overclaim correction historis honest secara struktur.** §7E round-4 kini menandai R3-01/R3-02/R3-04 dan R2-01/R2-05/R2-07 sebagai `PARTIAL at round-4 per independent review R4` alih-alih mempertahankan closure palsu (`contract:208-223`). Klaim round-5 juga explicitly mengatakan “menunggu independent re-review round-5” (`contract:239-253`). Namun independent review ini tidak menerima closure substantif tersebut; map harus dikoreksi lagi setelah R5-01..R5-03.
3. **B8/R2-06 tetap honestly blocked.** Contract tetap menandai `R2-06 B8 machine artifacts` sebagai `BLOCKED-UPSTREAM — tidak fake-closed` (`contract:252`); design §5.4 menyatakan validator semantics round-5 harus diencode upstream dan bukan shadow schema (`design:622`); lane precondition 4c STOP bila registry/schema/golden-vector dependencies absent (`lane:17`).
4. **Tidak ada hidden implementation authorization atau production GO.** Design status menyatakan docs-only, bukan implementation authorization/owner approval/production GO (`design:5`) dan NOT_DISPATCHABLE/bukan READY/bukan implementation-complete/bukan XG-27/XG-28 GO (`design:28`). Lane mengulang NOT_DISPATCHABLE (`lane:7`), melarang implementation write lane (`lane:34`), menyatakan lane tidak memutuskan XG-27/XG-28 atau production GO (`lane:56`), dan acceptance template memaksa `XG-28 production GO: NOT_DECIDED / NOT_CLAIMED` (`lane:248`).
5. **Dead-reference scan tidak menemukan missing primary authority refs.** Path `docs/...` dan `lane-prompts/...` yang direferensikan tiga evidence files ada pada final commit, kecuali tiga independent-review files round-2/3/4 yang memang direferensikan sebagai git objects historis; blob object round-4 diverifikasi di keeper, dan pola yang sama sudah berlaku untuk review sebelumnya. Ini bukan dead refs semantic.
6. **Editorial propagation inconsistency kecil harus dikoreksi.** Contract/lane merangkum capture/scan dengan frasa “window equality dengan mutation window” (`contract:240`; `lane:180`), sedangkan design exact memakai equality untuk capture tetapi scan superset/inequality sampai `S_final` (`design:330-331`). Design authoritative sudah benar; ringkasan harus diperjelas agar implementer tidak membaca scan equality literal. Checkpoint table juga menyebut row ke-4 `commit final section ini` alih-alih SHA (`contract:262`); final SHA exact adalah `3d1b8f53e0ac919768914d02ecfeac565922b0eb` sebagaimana dicatat review ini. Karena self-hash tidak dapat tertanam dalam commit itu sendiri, ini bukan blocker, tetapi tabel sebaiknya dilabeli self-reference explicit daripada “Commit SHA”.
7. **Tidak ada regression file-scope.** Evidence range mengubah tepat tiga file scoped yang sama seperti round-4; tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 5. Bagian yang benar dan harus dipertahankan

1. §5.1A.1 adalah arah yang benar: logical invariant matrix explicit, lintas artifact, dengan foreign-key/copy/digest equality, cardinality, continuous coverage, conditional nullability, dan negative validator expectations (`design:459-517`).
2. Pure no-write coverage sekarang jauh lebih kuat: window mencakup `S_pre`/execution sampai `S_final`, verification window equality, same-copy coverage evidence, minimum write-watch/fencing/writer-inventory/read-only refs, dan write-then-revert tetap violation (`design:496-502`).
3. Controlled ledger sekarang mempunyai participants, separation direction, capture/scan scope object, continuity/no-gap requirement, amendment-ref conditional, scan sampai drain/`S_final`, dan closed-world writeClass harmonis (`design:253-333`, `design:1239`).
4. Rollback oracle bergerak benar ke copy identity roles explicit, discriminator, uniqueness, equality-mandatory nested tuple, operation-class matrices, dan negative expectations (`design:1056-1088`).
5. R3-03/EM7 encoding tidak diturunkan; propagation lane/contract tetap konsisten (`design:883`; `lane:123`; `contract:250`).
6. Overclaim round-4 dikoreksi secara honest pada closure history, dan round-5 tidak menyembunyikan bahwa independent re-review masih diperlukan (`contract:208-253`).
7. B8 tetap blocked upstream, NOT_DISPATCHABLE dipertahankan, owner thresholds tidak diisi, dan tidak ada hidden GO/implementation authorization (`design:5`, `design:28`; `lane:7`, `lane:17`, `lane:248`; `contract:252`, `contract:266`).

## 6. Required correction order

1. **Tutup R5-01 terlebih dahulu.** Encode canonical digest/comparison profile compatibility, lengkapi conditional nullability critical, nyatakan controlled endpoint digest semantics, dan buat batch-to-ledger exactly-once machine-checkable. Ini tetap fondasi proof topology.
2. **Kunci R5-02.** Tambahkan reconciliation relational joins dan machine-checkable instrumentation/substrate independence proof; jangan hanya mengandalkan identity-string distinctness. Kunci exception semantics bila overlap owner-frozen dipakai.
3. **Kunci R5-03.** Pisahkan copy taxonomy per source/execution/restored-target role atau tambahkan taxonomy-subject exact; koreksi pre-cutover rollback binding; encode restore completion state; tambahkan rollback `phaseClass` dan cardinality exact.
4. **Propagate corrections ke semua surfaces.** Update design §5.1A/§6.10/§8.1A/§11, lane R5/R9/R10 requirements, dan contract closure map. Perjelas scan window superset versus capture equality, dan hindari placeholder yang terlihat seperti SHA pada checkpoint table.
5. **Pertahankan regression positif.** Jangan menurunkan R3-03 encoding, jangan fake-close B8, jangan mengisi owner threshold, jangan memberi implementation/dispatch authorization, dan jangan mengubah WS-04 menjadi READY/GO.
6. **Baru lakukan independent re-review berikutnya.** Pada titik itu R4-01/R4-02/R4-03 dan turunan R2/R3 dapat dinilai ulang; R3-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden vectors benar-benar land.

## 7. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `e63e116db51394e731ae9c2caf5ed00d51ef5b86..3d1b8f53e0ac919768914d02ecfeac565922b0eb`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R4 review diverifikasi pada commit object `3f90f197c4023938ec68ac5e6a986bfab795bcd0` dan `integrate/keeper` dengan blob identik `3193f82fcb903414b8c864af00ac24146cb2d410`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
