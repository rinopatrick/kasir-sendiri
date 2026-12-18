# Review independen WS-04 remediation R3 — 2026-12

Tanggal: 2026-12-18
Lane review: `x/review-ws04-remediation-r3-independent`
Status: **docs-only independent review; bukan implementation review; bukan owner approval; bukan rehearsal evidence; bukan production GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Remediation round-3 memuat koreksi substantif dan beberapa blocker round-2 memang tertutup pada logical-contract level. Namun verdict bukan `READY-INTEGRATE` karena empat hole machine-exact masih ada pada closure yang diklaim:

1. proof artifacts topology/load-bearing masih black-box tanpa logical minimum yang cukup (`R3-01`), sehingga R2-01 belum tertutup penuh;
2. controlled-write ledger masih tidak mempunyai completeness proof/independent reconciliation, sehingga `writeClass` belum menutup ledger bypass (`R3-02`) dan R2-05 belum tertutup penuh;
3. encoding `stableTestId` versus `(stageId, stableWindowId)` untuk EM7 rows masih ambigu (`R3-03`), sehingga R2-04 belum tertutup penuh;
4. rollback oracle memakai satu set copy/track tags top-level untuk operasi yang tersebar di beberapa scope copy/target (`R3-04`), sehingga R2-07 belum machine-exact.

Verdict ini **bukan** production GO, bukan owner decision, bukan dispatch authorization, dan tidak menyatakan WS-04 executable. WS-04 tetap `NOT_DISPATCHABLE`.

## 1. Evidence base exact git-object

### 1.1 Commits dan diff range

Evidence remediation yang dinilai adalah exact range berikut pada branch `x/plan-ws04-rehearsal-remediation-r2`:

```text
15e0383be68f8a6f798c1481e2cd73cf160f7059..63ebf6d967064279a797bf1eb3b8e8371e41f48f
```

- old commit: `15e0383be68f8a6f798c1481e2cd73cf160f7059` (`docs(plan): remediasi rehearsal WS-04 r2`)
- new commit: `63ebf6d967064279a797bf1eb3b8e8371e41f48f` (`docs(plan): remediasi rehearsal WS-04 r3`)

Review kanonik round-2 diverifikasi ada pada dua git object dengan blob identik `517eba0750989c465093c7481aef42723137bc97`: commit asal `c770b9224b6f830913733819aba1312cacae6cfa` (yang juga dirujuk contract §7D pada `contract:178`) dan integrate/keeper commit `368e4620494d6bd8267835f750bab9a21101720f`, path `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md`.

### 1.2 Blob hashes primary evidence

| Alias review ini | Path | Old/input blob | New/evidence blob |
|---|---|---|---|
| `design` | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `26f38c5d892672c7a8f0988bd218c143c7c4a465` | `4e73d03310034a5b9b576d6a89bc18de1daf5c6f` |
| `contract` | `docs/reviews/ws04-rehearsal-contract-r1-2026-12.md` | `8c125011889d25404548225ac9b2f8ab7535e0dc` | `96180b48837fd3250ea424c134332b236a468e90` |
| `lane` | `lane-prompts/post-migration/22-production-copy-rehearsal.md` | `9896bd886e81c1e17e53b73432c9333fe2594b63` | `a373b7cb8e74ab63d3af9bfb23470b167e333cae` |
| `r2-review` | `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md` | n/a | `517eba0750989c465093c7481aef42723137bc97` |

Upstream anchor blobs yang dipakai hanya untuk memverifikasi completeness stable windows pada commit baru:

| Path | Blob pada `63ebf6d` |
|---|---|
| `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` |
| `docs/ops/em7plus-scale-redesign-2026-12.md` | `07e03449e0e4cbe31dfb14eea4e9d84761d81346` |

### 1.3 Batas verification review

Review ini membaca evidence lewat git objects (`git show`, `git diff`, `git rev-parse` pada commit `63ebf6d`). Main worktree tidak dipakai sebagai semantic evidence. Review ini docs-only/read-only terhadap kontrak: tidak menjalankan rehearsal, tidak membuka production copy, tidak mengubah implementation, tidak membuat schema registry shadow, tidak push/merge/PR, dan tidak membuat owner decision.

Istilah `CLOSED-CONTRACT` di review ini berarti logical contract docs-level cukup untuk dua implementer/verifier menghasilkan artifact yang sama, **subject to B8**. Ia tidak berarti machine validator/harness sudah ada. B8 tetap upstream blocked dependency.

## 2. Independent disposition matrix terhadap klaim lane

| Blocker R2 | Klaim lane round-3 | Verdict independen | Ringkasan alasan |
|---|---|---|---|
| R2-01 topology/copy lifecycle | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Model umbrella multi-track, `pristineCopyId`, penghapusan top-level `copyId`, conditional-required rules, dan koreksi lane mission memang ada (`design:95-107`, `design:234-240`, `lane:48`, `lane:120-121`). Namun proof artifacts load-bearing masih black-box tanpa logical minimum; lihat R3-01. |
| R2-02 taxonomy propagation | CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8** | Tujuh field taxonomy sekarang ada di artifact inventory, measurement template/nullability, shape admission, failure rows, rollback oracle, kill matrix rows, dan contention rows sesuai applicability (`design:222-227`, `design:411-413`, `design:600`, `design:726-728`, `design:935-944`, `design:1058`); lane mengulang nullability exact (`lane:60`). Scope ambiguity rollback dinilai terpisah di R3-04. |
| R2-03 deterministic replay proof | CLOSED-CONTRACT | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Logical minimum sekarang memuat input bundle, distinct process/workspace/environment identity, stage inputs/outputs, pairwise comparisons, whitelist profile/application proof, end-to-end repeat linkage, mismatch taxonomy/disposition, dan independent verifier (`design:775-819`); fail-closed semantics dan required stages ada (`design:821-827`); lane bahkan menetapkan minimum dua execution (`lane:178`). |
| R2-04 kill/resume matrix exact windows | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Split `WS04-KR-CF-07-PRE/DURING/POST`, `WS04-KR-FIN-01..05`, dan `WS04-KR-EM7-W01..W12` ada dan cocok dengan upstream window inventory (`design:541-581`). Namun schema/envelope tidak mendefinisikan encoding exact `stableTestId` untuk EM7 rows versus pair `(stageId, stableWindowId)`; lihat R3-03. |
| R2-05 contention/ledger integration | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | Relasi contention writes ke mutation window/`S_final`, `writeClass` minimum, dan mandatory approval memang ditambahkan (`design:902-907`; `lane:180`). Tetapi ledger completeness masih self-attested oleh harness dan tidak ada independent reconciliation/closed-world rejection exact; lihat R3-02. |
| R2-06 B8 boundary | BLOCKED-UPSTREAM, boundary dikoreksi | **CONFIRMED BLOCKED-UPSTREAM; boundary improved to exact inventory level for current refs** | §5.4 sekarang memisahkan output/input boundary, memasukkan seluruh proof artifacts baru, production-copy profile, expected shape/rate/smoke/hotspot/scale inputs, dan menyatakan registry/schema/golden vectors tetap blocked (`design:317-364`). Ini bukan machine closure; status blocked jujur. Boundary harus dipertahankan bila logical envelopes dikoreksi. |
| R2-07 rollback oracle reverse-merge proof | CLOSED-CONTRACT | **PARTIAL / NOT-CLOSED** | `reverseMergeScanProof` sekarang benar-benar ada dalam schema, bukan hanya prose (`design:738-742`), dengan input/output digest, ledger/quarantine refs, verifier, dan invariant. Namun copy/track binding top-level tunggal tidak exact untuk heterogenous backup/restore/smoke/rollback scopes; lihat R3-04. |

## 3. Numbered blockers

### R3-01 — Topology proof artifacts load-bearing masih black-box; digest/no-write/clone/lifecycle claims belum machine-auditable

**Evidence positif.** R2-01 memang diperbaiki substantially:

- `rehearsalRun` sekarang umbrella multi-track dan bukan one-copy lifecycle (`design:95-98`);
- top-level `copyId` generik dilarang; `pristineCopyId` hanya source intake identity (`design:100-107`);
- pure/controlled conditional-required rules, digest equality, clone derivation/equality linkage, mutation window, ledger, dan lifecycle claim dinyatakan di manifest (`design:234-240`) dan diulang pada execution contract (`design:514`; `lane:120-121`);
- lane mission memakai final closeout recompute actual dari `S_final`, bukan simulasi (`lane:48`, `lane:121`);
- artifact-role table dan §5.4 registry inventory memasukkan `ws04-controlled-write-ledger.v1`, `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, `ws04-lifecycle-claim-proof.v1`, dan `ws04-pure-nowrite-proof.v1` (`design:267-271`, `design:337-341`).

**Hole.** Kelima artifact correctness-critical itu masih hanya nama/role/prose binding. Scan exact pada blob baru menunjukkan occurrences mereka hanya di artifact-role table (`design:267-271`), registry list (`design:337-341`), R5 requirement (`design:514`), dan — untuk ledger — §8.1A (`design:902`); tidak ada logical minimum block sebagaimana yang sekarang ada untuk deterministic replay (`design:775-819`), kill matrix (`design:587-603`), rollback oracle (`design:722-752`), query matrix (`design:674-688`), atau deviation log. Round-2 review secara exact menuntut artifact-artifact ini *defined* (`r2-review` R2-01 correction), dan standard definisi yang dipakai di seluruh dokumen ini adalah logical minimum field-level — bukan sekadar nama artifact.

Akibatnya:

1. `ws04-pure-nowrite-proof.v1` dapat berisi self-declaration "no writes" plus digest endpoints tanpa binding ke read-only substrate/fencing/writer-inventory/write-watch evidence atau verifier recomputation. Endpoint digest equality adalah invariant field-level yang berguna, tetapi tidak membuktikan tidak ada write yang kemudian dikembalikan bit-identical; proof method untuk klaim sterile tidak exact.
2. `ws04-clone-derivation-proof.v1` dan `ws04-premutation-equality-proof.v1` tidak mempunyai comparison rows/proof method/verifier result fields yang cukup untuk membuktikan clone yang sama, snapshot yang sama, dan ordering sebelum first write secara machine-auditable. Clone derivation bahkan diproduksi "harness + witness" tanpa independent verifier (`design:268`), tidak seperti equality/lifecycle/no-write proofs yang setidaknya menamai independent verifier di producer column.
3. `ws04-lifecycle-claim-proof.v1` hanya dideskripsikan sebagai binding track/copy/`S_pre`/window/ledger/`S_final`/closeout claim (`design:270`); tidak ada logical event-ordering/evidence-ref structure yang membuat claim itu lebih dari tautan artifact.
4. Controlled-write ledger tidak mempunyai logical envelope sama sekali; aspek completeness-nya dibahas terpisah pada R3-02.

Ini bukan tuntutan agar lane membuat shadow machine schema. Logical minimum docs-level tetap diperlukan agar upstream B8 punya semantics exact untuk di-encode — persis standard yang dipakai review round-2 terhadap deterministic replay dan yang round-3 sendiri terapkan pada replay/kill-matrix/rollback-oracle. Standard tidak boleh lebih longgar hanya karena artifact dinamai "proof".

**Serangan.** Harness dapat membuat manifest yang tampak lengkap: pure track menunjuk proof artifact kosong/self-attested; controlled track menunjuk clone/equality/lifecycle artifacts yang tidak membuktikan ordering atau input snapshot exact; validator masa depan hanya dapat memeriksa refs exist, bukan proof validity. Dua implementer dapat menghasilkan "proof" yang tidak interoperable karena tidak ada field minimum bersama.

**Correction exact.** Tambahkan logical minimum docs-level untuk setiap artifact berikut, tanpa mendefinisikan canonical machine schema final:

- `ws04-pure-nowrite-proof.v1`: proof id/run/candidate/track/copy refs, `S_pre`/`S_final` snapshot+digest refs, canonical digest profile ref, read-only/fencing/writer-inventory/write-watch evidence refs, verification interval/method, verifier identity/result, machine-readable violation taxonomy, dan fail-closed semantics.
- `ws04-clone-derivation-proof.v1`: proof id/run/track refs, source snapshot/copy inventory identity, derived clone inventory identity, source/base/clone digest rows, copy method/custody refs, witness/verifier identity/result, mismatch taxonomy.
- `ws04-premutation-equality-proof.v1`: proof id, clone/track refs, compared snapshot refs/digests, canonical comparison method/profile, equality rows atau digest equality proof, timestamp/ordering proof sebelum first controlled write, verifier identity/result, mismatch taxonomy.
- `ws04-lifecycle-claim-proof.v1`: claim id, track/copy refs, ordered lifecycle event refs (`S_pre` → pre-copy → mutation window bila controlled → window close/freeze → `S_final` → closeout recompute), ledger/proof refs, closeout recompute digest binding, claim class exact, verifier identity/result, mismatch taxonomy.
- `ws04-controlled-write-ledger.v1`: envelope minimum pada R3-02.

Propagate setiap field/ref baru ke artifact inventory, evidence completeness, lane output, dan §5.4 tanpa mengubah status B8.

### R3-02 — `writeClass` belum menutup controlled-write ledger bypass; ledger completeness tetap self-attested

**Evidence positif.** §8.1A sekarang menyatakan contention writes adalah controlled mutations yang wajib masuk ledger pada track yang sama (`design:902`), membedakan minimum `writeClass` `cf-mut-drill`/`contention-load`/`operator-injected` (`design:903`), mengikat CF-MUT dan contention-load ke mutation window/`S_final` (`design:904-905`), dan membuat `ownerOrProgramApprovalRef` mandatory (`design:907`). Lane mengulang hal itu (`lane:180`).

**Hole.** Tidak ada machine-auditable completeness proof bahwa semua writes benar-benar masuk ledger:

1. Artifact role ledger diproduksi oleh "WS-04 controlled mutation/contention harness + witness" (`design:267`); tidak ada independent verifier requirement seperti deterministic replay/kill matrix/rollback oracle yang semuanya menuntut independent verifier (`design:262`, `design:263`, `design:266`).
2. Tidak ada logical envelope sama sekali untuk `ws04-controlled-write-ledger.v1` (bandingkan deterministic replay logical minimum pada `design:775-819`).
3. Tidak ada reconciliation oracle yang mengikat ledger count/digest dengan independent mutation capture, source state delta, write-watch/CDC/journal evidence, atau scan proof. Manifest hanya menegaskan ledger "wajib enumerate/count/digest semua controlled writes" (`design:239`, `design:514`); assertion itu tidak self-proving.
4. "`writeClass` exact minimum" tidak menyatakan closed-world enum/unknown-class rejection. Bila maksudnya tiga class itu exhaustive untuk revisi ini, harus exact; bila extension dimungkinkan, harus ada amendment/validation rule agar class baru tidak menjadi bypass.
5. Tidak ada first/last write ordering proof yang machine-bound ke `mutationWindowStartUtc/EndUtc`, drain/quiesce evidence, dan `S_final` capture. Saat ini ordering hanya invariant prose (`design:239`).

**Serangan.** Harness yang sama dapat menulis ke controlled clone, tidak mencatat sebagian write atau salah-classify write sebagai class non-enum, lalu mengeluarkan ledger yang internally consistent. Witness tanpa independence/completeness method tidak membuktikan absence of omission. Karena controlled-churn measurement dan lifecycle claim bergantung pada ledger ini, bypass mengontaminasi R2-01 dan R2-05 sekaligus.

**Correction exact.** Definisikan logical minimum `ws04-controlled-write-ledger.v1`: ledger id/run/candidate/track/copy refs, mutation window refs, ordered entries dengan `writeClass` closed enum untuk revisi ini atau explicit versioned extension rule, actor/harness/profile/drill refs, timestamp, redacted table/classification, before/after digest refs, canonical entry digest, count/digest totals, first/last write ordering proof, drain/quiesce verification refs, `S_final` capture linkage, independent capture/reconciliation refs (misalnya write-watch/CDC/journal/state-delta proof yang sesuai implementation), verifier identity/result, mismatch taxonomy, dan fail-closed semantics untuk unknown class/missing reconciliation. Jangan memilih implementation capture di dokumen ini; cukup tetapkan proof obligations exact.

### R3-03 — EM7 row identity encoding masih ambiguous: `stableTestId` mandatory versus pair `(stageId, stableWindowId)`

**Evidence positif.** Copy-forward §11.4 windows diimpor dengan stable IDs unik; `WS04-KR-CF-07` dipecah menjadi PRE/DURING/POST (`design:541-552`). Lima finalization windows CF-FIN-REC diberi `WS04-KR-FIN-01..05` (`design:554-564`), dan dua belas EM7+ §8.4 windows diberi `WS04-KR-EM7-W01..W12` (`design:566-581`). Upstream anchors pada commit evidence cocok secara semantic coverage. Wording owner-reducible lama juga sudah diganti menjadi owner/operator hanya dapat menambah (`design:537`, `design:605`).

**Hole.** Envelope tidak exact untuk EM7 rows:

```text
rows[] {
  rowId, stableTestId, stableWindowId?, stageId?, upstreamWindowRef,
  ...
  copyId?, copyRole?, mutationOverlay?, trackClass?, trackId?, contentionProfileId?,
```

(`design:593-601`)

Teks lain menyatakan canonical row identity untuk EM7 adalah pair `(stageId, stableWindowId)` (`design:583`), tetapi kemudian menyatakan "`stableTestId` wajib unik per exact window dalam scope matrix; untuk EM7 rows `stableWindowId` wajib diisi dan uniqueness adalah `(stageId, stableWindowId)`" (`design:605`). Dokumen tidak menyatakan apakah untuk EM7:

1. `stableTestId == stableWindowId` dan uniqueness-nya scoped by pair — tetapi itu menegangkan klausa pertama bahwa `stableTestId` unik per exact window dalam scope matrix, karena window id yang sama dipakai lintas stage;
2. `stableTestId` adalah deterministic composite dari `(stageId, stableWindowId)` — tetapi format composite tidak didefinisikan;
3. atau `stableTestId` adalah id katalog upstream yang boleh duplicate lintas stage selama pair unik — tetapi tabel upstream hanya mendefinisikan "stable window id", bukan `stableTestId` sama sekali.

Lane mengulang pair identity tetapi tidak menyelesaikan encoding (`lane:123`). Relasi `rowId` terhadap keduanya juga tidak didefinisikan.

**Serangan.** Dua implementer dapat menghasilkan matrix yang sama secara semantik tetapi tidak byte/field comparable: satu mengisi `stableTestId=WS04-KR-EM7-W01` untuk setiap stage, satu membuat composite per stage dengan formatnya sendiri, satu lagi memakai `rowId` sebagai satu-satunya composite. Validator juga dapat membaca kalimat uniqueness sebagai kontradiksi: stable id yang sama pada dua stage sekaligus wajib unik per exact window dan wajib dipakai ulang sebagai window id.

**Correction exact.** Tetapkan satu encoding machine-exact. Misalnya: untuk CF/FIN rows `stableTestId` wajib id katalog dan `stableWindowId=null`; untuk EM7 rows `stableWindowId` wajib id katalog, `stableTestId` wajib deterministic composite exact `{stageId}:{stableWindowId}` atau dinyatakan equal to `stableWindowId` dengan uniqueness explicitly scoped to `(stageId, stableWindowId)`. Pilih satu; jangan biarkan keduanya. Definisikan relasi `rowId` terhadap identity itu dan tambahkan negative validator expectation sebagai logical contract (bukan shadow schema).

### R3-04 — Rollback oracle reverse-merge proof ada, tetapi copy/track binding top-level tunggal tidak exact lintas heterogeneous rollback scopes

**Evidence positif.** `reverseMergeScanProof` sekarang ada dalam `ws04-rollback-restore-oracle.v1` logical schema dengan `scanProofRef`, input/output digest, ledger/quarantine reconciliation refs, `noReverseMergeInvariant`, verifier identity/result (`design:738-742`). Prose exact minimum juga menyatakan scan absent membuat evidence incomplete (`design:754`). Copy/track taxonomy fields memang ditambahkan (`design:726-728`) dan lane mengulang scan-proof tagging (`lane:168`, `lane:170`).

**Hole.** Schema memakai satu `copyId` plus satu set `copyRole/mutationOverlay/trackClass/trackId` top-level tunggal (`design:726-727`), sementara R9 mengorkestrasikan beberapa scope yang tidak terbukti sama:

- restore archive seal/package ke clean approved root (`design:714`);
- protected backup final dan restore-nya (`design:715-716`);
- smoke pada rehearsal target/copy (`design:717`);
- pre-cutover rollback terhadap shadow target (`design:718`);
- post-cutover restore-only drill pada controlled clone (`design:719`).

`semanticEqualityProof`, `postCutoverWriteLedger`, `reverseMergeScanProof`, `rollbackPhases[]`, dan `smokeSuite` tidak mempunyai per-scope/per-row copy/track tags (`design:730-749`). Manifest juga hanya mempunyai singular `rollbackRestoreOracleRef`. Kontrak tidak menyatakan apakah artifact top-level scope adalah controlled clone, rehearsal target, shadow target, atau seluruh R9 bundle. Lane meminta scan proof copy/track-tagged (`lane:168`) tetapi schema tidak menyediakan field itu di dalam `reverseMergeScanProof` — hanya top-level tunggal yang tidak bisa membedakan scope.

**Serangan.** Implementer dapat men-tag oracle sebagai controlled clone karena post-cutover drill, sementara backup/restore/smoke evidence sebenarnya berasal dari target lain; atau sebaliknya. Validator tidak dapat membedakan scope mixing karena nested evidence tidak punya tags. Implementer lain dapat memecah evidence per copy tetapi manifest singular tidak menjelaskan bagaimana refs itu dipakai. Ini persis kelas ambiguity taxonomy yang R2-02 coba tutup.

**Correction exact.** Pilih satu model exact:

1. per-scope rows/subartifacts: setiap rollback phase, smoke suite, restore equality proof, post-cutover ledger, dan reverse-merge scan wajib memuat `copyId/copyRole/mutationOverlay/trackClass/trackId` atau nullability exact; manifest dapat tetap satu oracle hanya bila envelope mendukung multi-scope rows; atau
2. narrow artifact scope: nyatakan oracle ini hanya untuk controlled-clone post-cutover drill, sedangkan backup/restore/smoke/pre-cutover evidence menjadi scoped refs/artifacts terpisah dan manifest memakai array/explicit composite refs.

Model mana pun harus membuat reverse-merge scan proof membawa copy/track tags sendiri, bukan mewarisi ambiguity top-level.

## 4. Regression audit terhadap bagian round-2 yang benar

1. **Canonical path/anti-provenance drift dipertahankan.** Design tetap canonical contract path, membedakan tiga state `contract-corrected-docs-only` / `implementation/artifact-dependencies-closed` / `rehearsal-executed`, dan menyatakan `NOT_DISPATCHABLE` (`design:26-28`).
2. **Mode scope dipertahankan.** Revisi tetap hanya `copyforward_archive_cutoff`; fallback memerlukan amendment versioned (`design:186`).
3. **Illegal `dataClass` literals tidak kembali aktif.** `production-copy-pure` dan `controlled-write-diagnostic` tetap dinyatakan invalid/unknown enum alias (`design:128`; `lane:60`).
4. **Shape admission direction dipertahankan/diperkuat.** Expected reference content-bound, dimension comparison, disposition, deviation cross-refs tetap ada dan taxonomy fields ditambah (`design:411-413`).
5. **Contention direction dipertahankan.** Sterile pure measurement tetap lower-bound-only; controlled contention default diagnostic-only; retroactive admissibility dilarang (`design:911-914`).
6. **Oracle independence/freeze direction dipertahankan.** Query matrix digest/freeze/witness/coverage/producer/verifier/module-boundary/shared-library exception tetap ada (`design:674-692`).
7. **Rollback direction dipertahankan dan reverse-scan field ditambah.** Namun scope hole R3-04 mencegah closure penuh.
8. **B8 tidak fake-closed.** §5.4 menyatakan logical names bukan shadow schema, canonical registry/schema/validator/golden vectors blocked, dan run tidak machine-verifiable bila dependency absent (`design:319`, `design:362-364`; `design:1116`).
9. **Owner dependencies tidak disembunyikan.** Residual owner/program gates tetap visible (`design:1103-1117`; `contract:180`). Tidak ada production GO atau threshold owner yang diisi lane; hard limits eksplisit (`design:30-35`).
10. **Tidak ada hidden implementation authorization.** Design/lane tetap menyatakan docs-only/dispatch blocked dan tidak membuka implementation freeze (`design:32`; `contract:196`).

Regression notes exact:

- Tidak ada dead primary file references yang ditemukan pada authority list; file-file upstream yang dirujuk ada pada commit evidence. Upstream anchors CF/EM7 yang dicek juga ada.
- Kontradiksi/false precision baru utama adalah closure map lane di `contract:186-192` yang menandai R2-01/R2-04/R2-05/R2-07 `CLOSED-CONTRACT` lebih cepat daripada bukti machine-exact; map itu harus dikoreksi setelah blocker R3 ditutup.
- Koreksi editorial yang harus ikut dilakukan: `design:1117` masih menyebut "Contract round-2 mendefinisikan requirement exact". Independent review round-2 justru menemukan requirement itu belum exact; logical shapes exact baru ditambah round-3. Ganti menjadi wording netral/current contract atau round attribution yang benar. Ini bukan blocker independen karena tidak mengubah gate, tetapi tidak boleh dipertahankan sebagai provenance exact.
- WS-04 tetap `NOT_DISPATCHABLE`; tidak ada owner decision/implementation authorization/production GO yang diselundupkan.
- B8 boundary kini **exact enough at logical dependency-inventory level** untuk artifact refs yang digunakan round-3, tetapi tetap genuinely `BLOCKED-UPSTREAM`; boundary ini harus direvisi lagi bila correction R3 menambah/mengubah artifact refs.

## 5. Bagian yang benar dan harus dipertahankan

1. Umbrella multi-track `rehearsalRun`, larangan top-level generic `copyId`, dan `pristineCopyId` sebagai intake identity (`design:95-107`).
2. Conditional-required rules pure versus controlled track, termasuk digest equality untuk pure dan clone/equality/window linkage untuk controlled (`design:234-240`).
3. Lane mission sudah memakai final closeout recompute actual dari `S_final`, bukan delta closeout simulation (`lane:48`, `lane:121`).
4. Taxonomy propagation pada measurement/artifact/failure/shape/rollback/contention shapes (`design:222-227`, `design:411-413`, `design:600`, `design:726-728`, `design:935-944`, `design:1058`).
5. Deterministic replay logical minimum dan fail-closed semantics (`design:775-827`).
6. Stable window inventory CF/FIN/EM7 lengkap secara semantic coverage dan `WS04-KR-CF-07` sudah dipecah (`design:541-581`).
7. Mandatory contention approval serta relasi write/window/`S_final` (`design:902-907`).
8. Reverse-merge scan proof structure dalam rollback oracle (`design:738-742`, `design:754`).
9. §5.4 output/input split dan anti-shadow-registry posture (`design:317-364`).
10. Status honest `NOT_DISPATCHABLE`, visible owner gates, no production GO, no implementation authorization (`design:26-35`, `design:1103-1117`; `contract:180`).

## 6. Required correction order

1. **Tutup logical proof/ledger foundation terlebih dahulu (R3-01 + R3-02).** Tambahkan logical minimum untuk pure no-write, clone derivation, pre-mutation equality, lifecycle claim, dan controlled-write ledger beserta independent completeness/reconciliation proof. Ini fondasi topology dan contention.
2. **Kunci kill/resume row identity encoding (R3-03).** Pilih satu encoding exact untuk `stableTestId`, `stableWindowId`, `stageId`, dan `rowId` pada CF/FIN/EM7 rows.
3. **Kunci rollback oracle scope binding (R3-04).** Pilih multi-scope rows atau narrow artifact scope; reverse-merge scan proof harus copy/track-tagged exact.
4. **Propagate semua correction ke surfaces yang sudah benar.** Update run-manifest conditional rules bila perlu, artifact inventory, evidence completeness, lane prompt R5/R9/R10/output list, precondition machine dependency, dan §5.4 dependency inventory. Jangan menurunkan taxonomy propagation R2-02 atau logical proof R2-03 yang sudah benar.
5. **Koreksi overclaim dan provenance.** Update closure map `contract:186-192` agar tidak menandai blocker closed sebelum memang closed; koreksi `design:1117` agar tidak salah atribut "requirement exact" ke round-2.
6. **Pertahankan B8/NOT_DISPATCHABLE apa adanya.** Jangan membuat shadow schema, jangan mengisi owner threshold, jangan memberi implementation/dispatch authorization, dan jangan mengubah status blocked menjadi machine closure.
7. **Baru lakukan independent re-review round-4.** Pada titik itu R2-01/R2-04/R2-05/R2-07 dapat dinilai ulang; R2-02/R2-03 dapat tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai upstream registry/validator/golden vectors benar-benar land.

## 7. Verification lane review ini

Verification yang sah untuk lane review ini adalah docs/git-object scope saja:

- evidence remediation dibaca via git objects pada exact range `15e0383be68f8a6f798c1481e2cd73cf160f7059..63ebf6d967064279a797bf1eb3b8e8371e41f48f`;
- exact evidence scope check pada range itu menghasilkan tepat tiga modified files: design WS-04, contract review R1, dan lane prompt 22 — `PASS`;
- `git diff --check` pada evidence range exit `0` — `PASS`;
- canonical R2 review diverifikasi dari dua git objects (commit asal `c770b9224b6f830913733819aba1312cacae6cfa` dan keeper `368e4620494d6bd8267835f750bab9a21101720f`) dengan blob identik `517eba0750989c465093c7481aef42723137bc97`;
- `npm run verify` penuh **tidak** dijalankan sesuai batas lane review ini;
- working diff lane review ini exact satu file baru ini saja — `PASS`; `git diff --cached --check` atas staged deliverable exit `0` — `PASS` (dijalankan sebelum commit, output tercatat di terminal lane).

Tidak ada bagian review ini yang merupakan owner decision, production readiness finding, rehearsal pass, dispatch authorization, atau production GO.
