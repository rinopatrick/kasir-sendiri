# Independent review artifact CAS/retention remediation R2 — 2026-12

Tanggal: 2026-12
Lane: `x/review-artifact-cas-remediation-r2`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan implementation authorization, bukan freeze decision, bukan production GO**

## 0. Verdict

**Verdict: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Remediation round-2 adalah perbaikan substantif dan tidak boleh dibuang: inventory object diperluas, trust-custody floor dipisahkan dengan jujur, post-hash invariant artifact-pair ditulis, zero-lag claim dikoreksi, MIN-R/MAX-R dipisahkan, legal-hold overlay ditambahkan, `controlExportFaithfulness` tidak lagi berupa prose bebas, drill matrix diperluas, dan hard-dependency matrix mempunyai output STOP bernama.

Namun remediation ini belum memenuhi standar machine-exact yang dipakai audit machine-checkability: dua implementer/validator independen harus dapat mengeksekusi contract tanpa menebak semantics, dengan object shape/enum/oracle yang cukup exact (`MCR1:L25-L29`). Audit yang sama juga membedakan logical minima dari implementation-ready validation: absent-vs-null, cardinality, unknown fields, integer/string exactness, dan enum registry harus tertutup (`MCR1:L68-L70`). Dengan standar itu, beberapa klaim `CLOSED-IN-CONTRACT-SCOPE` masih berupa prose yang lebih baik, bukan closure executable.

Blocker integrasi paling keras adalah overlap dengan central artifact-registry R4/round-5. Registry candidate itu sudah masuk `integrate/keeper` sebelum endpoint remediation dibuat, tetapi remediation masih membaca world melalui machine-check audit lama yang menyatakan registry absent. Ada konflik schema-name langsung pada row-partition artifact dan cost-reconstruction proof. Registry candidate memang non-authoritative dan independently NEEDS-CHANGES, tetapi justru karena itu remediation harus menyatakan disposition/precedence exact, bukan mengabaikannya.

Selain itu: replication/composite availability belum mempunyai typed/closed evidence schema dan deterministic aggregation function; artifact-pair lifecycle masih mencampur object state, generation event, dan consumption outcome; legal-hold belum menutup expired-review escalation yang diminta audit canonical; formula storage measurement ambiguous/dapat rekursif; drill matrix masih missing canonical adversarial scenarios dan memakai oracle alternatif; matrix STOP masih prose-status tanpa proof/digest/version binding. Oleh karena itu endpoint boleh dipakai sebagai draft substantial-progress, tetapi belum boleh diintegrasikan sebagai final closed-contract remediation.

Review ini tidak mengimplementasikan apapun, tidak memilih owner gate, tidak membuka Lane 26, tidak melakukan push/merge/PR, dan tidak memberi production GO.

## 1. Evidence basis dan metode

Evidence semantic dibaca langsung dari Git object, bukan main worktree:

- range remediation exact: `5b72bc832215979981ffa2c397d816dde3347f85..5052a7784ffd0ecd0cc188bf0c0dab05ff16d194`;
- branch evidence: `x/plan-artifact-cas-remediation-r2`;
- endpoint `5052a7784ffd0ecd0cc188bf0c0dab05ff16d194` mempunyai parent/base `5b72bc832215979981ffa2c397d816dde3347f85` dan timestamp `2026-12-18T21:10:44+07:00`;
- merge-base endpoint terhadap `integrate/keeper` tetap `5b72bc832215979981ffa2c397d816dde3347f85`; endpoint belum terintegrasi;
- independent review R4/registry terintegrasi pada commit `c96f526bc668d2ee658947fada530036799e3762` timestamp `2026-12-18T21:01:28+07:00`, sebelum endpoint remediation tetapi setelah base `5b72bc8` (`2026-12-18T16:24:53+07:00`);
- diff exact berisi tiga file: kontrak `+329/-32`, status review R1 `+58/-0`, lane prompt `+43/-26`;
- saat evidence final dibaca, local `integrate/keeper` berada pada `a478a4ed895e167e821aa29ce5126eb8f18add5c`, sedangkan `origin/integrate/keeper` berada pada `fb104cf3e0d5e3a8b33ad7d8f00b2faf25ebe74b`; blob upstream yang dikutip identik pada kedua ref tersebut.

Tidak ada `npm run verify` penuh yang dijalankan, sesuai instruksi. Klaim verify dalam dokumen lane diperlakukan sebagai klaim dokumen, bukan independent rerun.

### 1.1 Exact evidence objects

Digest dihitung sebagai sha256 atas byte content blob yang dikeluarkan `git show <commit>:<path>`.

| Alias evidence | Object/path exact | Git blob | sha256-over-blob-bytes |
|---|---|---|---|
| CAS-BASE | `5b72bc8:docs/ops/artifact-cas-retention-contract-2026-12.md` | `0209777bb369dd2a7fbe012eacece7f159d4bf76` | `02ed6a26a523fcad5cfe1fed25b3ea6a1f27b7f4b82e133da21cd0f893af4576` |
| CAS-R2 | `5052a77:docs/ops/artifact-cas-retention-contract-2026-12.md` | `832b76ce584b80c3295f22de479c04396eec26f9` | `2cea2ef79b9c4dbe3ed3d804374f643f9d0f84d42730fc94085c91546cbe5e8f` |
| LANE26 | `5052a77:lane-prompts/post-migration/26-artifact-cas-retention.md` | `0aa6e4f1425c5936bfb05cf8a8c4f2138c1215f0` | `a86bc7c536b45bdd8d3d1b6ffc474e9793e6685cfaa2822b5898ca75ff1c8e91` |
| R1STATUS-R2 | `5052a77:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `3a7938486f31b42c55077e1945356c2bd09a4243` | `773e1e024192f3989ce3dff9874106acf61cb12112a2ebfeda33549f948876ed` |
| AUDIT-R1 | `integrate/keeper:docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md` | `a4f328e28742783968396509e33fca3482fcdf41` | `e851dab4b7e51a3d15f14778e2b65ca70d3bfadef37de6d353d4e1fbabddcd23` |
| R4REG | `integrate/keeper:docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` | `42324c8e9af60edcd7a01118eb4a8f6940532769277a5da70fedbc2ee4167307` |
| MCR1 | `integrate/keeper:docs/reviews/crossdesign-machine-checkability-r1-2026-12.md` | `dd73d7663196d8cf5080177e73e010e354c5cbc5` | `585f13fd6e053a9f708dc2c0534f191be15fd1b9fbd764820b695faba1edb469` |
| WS04 | `integrate/keeper:docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` | `a88d23d8efb649923ce97d0f112ee4e6521740e5e357414fdbbc4e0cdda4d340` |
| OWNER-R4 | `integrate/keeper:docs/reviews/owner-packet-r4-2026-12.md` | `11c4743722034ff0a89a5b023e7b3aacc0ac14ea` | `1f2907765bdd210cd2f47021043a40c2dfd8740372d7d63d07c01a332d714890` |
| R4REV | `integrate/keeper:docs/reviews/ws03-r4-independent-review-2026-12.md` | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` | `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |

### 1.2 Notasi sitasi

`[CAS-R2:Lx-Ly]` dalam prose ditulis sebagai `(CAS-R2:Lx-Ly)` dan menunjuk baris blob exact pada tabel di atas, bukan file worktree yang dapat berubah.

## 2. Ringkasan closure B1–B12

Self-review mendefinisikan `CLOSED-IN-CONTRACT-SCOPE` sebagai “executable-enough” dalam tiga file lane (`R1STATUS-R2:L155-L158`). Istilah itu sendiri terlalu longgar untuk machine-checkability: ia tidak menyebut closed enum, typed schema, validator oracle, golden vector, atau deterministic transition/function. Independent assessment berikut memakai standar lebih ketat.

| Finding R1 | Independent assessment | Alasan ringkas |
|---|---|---|
| B1 object model/inventory | **PARTIAL** | Sembilan family jelas dan coverage storage-scope membaik, tetapi overlap/konflik dengan central registry round-5 belum direkonsiliasi (Blocker 1). |
| B2 composite availability anchor | **PARTIAL** | Mechanism floor dan pemisahan byte/anchor/trust input benar, tetapi evidence schema open/untyped dan aggregate availability tidak deterministic (Blocker 2). |
| B3 trust custody lifecycle | **CORRECT-BUT-UPSTREAM-BLOCKED** | Storage floor, epoch/catalog-loss treatment, dan batas honest Lane-25/XG-25 sudah baik. Ini bukan closure semantic custody, tetapi untuk storage-scope termasuk bagian yang kuat. |
| B4 artifact-pair lifecycle | **PARTIAL** | Post-hash invariant benar; state model belum dinormalisasi sebagai entity/transition machine exact (Blocker 3). |
| B5 replication/quorum | **PARTIAL** | Per-copy table, publish/crash matrix, deadline machine, dan consumption matrix adalah kemajuan besar, tetapi vocabulary state ganda, slash-state, open blocker enum, dan aggregate precedence mencegah execution deterministic (Blocker 2). |
| B6 taxonomy environment/data/purpose | **CORRECT-BUT-UPSTREAM-BLOCKED untuk triplet storage-facing** | Kontrak secara eksplisit tidak mengarang mapping untuk `copyRole`/`mutationOverlay` atau literal di luar enum dan memarkir artifact-specific acceptance sebagai blocked (`CAS-R2:L134`). Itu honest. Yang belum terselesaikan adalah overlap taxonomy central registry/cross-design, bagian dari Blocker 1. |
| B7 MIN-R/MAX-R precedence | **MOSTLY-CORRECT** | Pemisahan axis dan invalid-by-construction rule kuat (`CAS-R2:L495-L507`); residual utama ada pada measurement/form semantics, bukan precedence inti. |
| B8 legal-hold/delete/destruction | **PARTIAL** | Overlay dan precedence kuat, tetapi expired-review escalation yang diminta audit canonical belum ada, dan propagation/evidence outcomes belum cukup machine-exact (Blocker 4). |
| B9 measurement superset | **PARTIAL/FAILING** | Superset measurement lebih lengkap, tetapi formula per-domain/`required_free` ambiguous dan dapat dibaca rekursif/double-count (Blocker 5). |
| B10 controlExportFaithfulness | **CORRECT-BUT-UPSTREAM-BLOCKED** | Singleton token `"UNRESOLVED-ADV14"` adalah pilihan yang benar dan tidak memalsukan resolution (`CAS-R2:L699-L710`); residual hanya required-on propagation matrix dan central-registry overlap. |
| B11 drill matrix | **PARTIAL/FAILING** | Matrix CAS-DR-01..14 lebih luas, tetapi masih missing canonical adversarial rows dan belum parameterized/measurable cukup untuk oracle independen (Blocker 6). |
| B12 hard STOP semantics | **PARTIAL** | Output STOP bernama dan fixture boundary adalah kemajuan penting, tetapi statuses/proof/currency tidak machine-verifiable dan central registry posture sudah stale (Blocker 7). |

## 3. Blockers bernomor

### Blocker 1 — Central registry round-5 adalah overlap langsung yang belum direkonsiliasi; remediation stale terhadap artifact-contract digest dan schema naming

**Severity:** critical untuk integration correctness.

Endpoint remediation dibuat setelah independent review R4/registry terintegrasi, tetapi tetap berdiri di atas base lama dan tidak membaca/disposisi candidate itu. Kontrak endpoint menyatakan central `crossdesign-artifact-registry.v1` masih absent/BLOCKED berdasarkan machine-check audit lama (`CAS-R2:L121-L128`; `MCR1:L14`). Audit itu memang benar pada waktunya, tetapi candidate round-5 sekarang ada di `integrate/keeper` dan independent review-nya sendiri ber-verdict NEEDS-CHANGES (`R4REV:L7-L13`). Status “absent” tidak lagi cukup exact: yang benar adalah “candidate non-authoritative exists, not ratified, and itself needs changes”.

Masalahnya bukan hanya metadata. Ada konflik schema-level langsung:

1. **Digest/currency.** Registry candidate mengamati artifact-CAS contract lama dengan sha256 `02ed6a26...` (`R4REG:L98-L103`), sedangkan endpoint remediation mempunyai sha256 `2cea2ef...` pada blob `CAS-R2`. Registry menyatakan perubahan artifact/schema semantics setelah candidate adalah invalidation trigger dan consumer harus fail-closed bila trigger true (`R4REG:L38-L44`, `R4REG:L120`). Dengan literal rule registry sendiri, integration remediation ini membuat registry candidate stale untuk family artifact-CAS.
2. **Row-partition schema spelling/model.** Registry round-5 menyatakan `artifactSchema` tidak memakai suffix encoding/filename; contoh invalid eksplisit adalah `copyforward-row-partition-manifest.v1.jsonl`, dan `.jsonl` hanya encoding transport (`R4REG:L126-L130`). Registry kemudian memisahkan `copyforward-row-partition-manifest.v1` summary `.json` dari `copyforward-row-partition-rows.v1` stream `.jsonl` (`R4REG:L231-L232`). Storage contract masih mendaftarkan `copyforward-row-partition-manifest.v1.jsonl` sebagai schema-defined artifact row dan F-BND object (`CAS-R2:L33`, `CAS-R2:L66`).
3. **Cost-reconstruction proof spelling.** Registry round-5 mendaftarkan `movement-cost-reconstruction-proof.v1` (`R4REG:L215`) dan `movement_cost_owner_corrections` (`R4REG:L216`). Storage contract memakai `ws01-cost-reconstruction-proof.v1` sebagai artifact/interface yang absent-pending-amendment (`CAS-R2:L100`, `CAS-R2:L769`). Tidak ada mapping/versioned alias yang menyatakan apakah ini sama, berbeda, atau rename.
4. **Control export overlap.** Registry mendaftarkan `copyforward-control-export.v1` dan `copyforward-control-plane-predrop-digest.v1` (`R4REG:L243-L244`), sementara storage contract tetap memperlakukan `_cf_*` faithful export/control-plane digest sebagai unresolved upstream (`CAS-R2:L687-L707`, `CAS-R2:L770`). Ini bisa saja kompatibel karena registry candidate non-authoritative, tetapi tidak ada disposition yang menyatakan hubungan keduanya.
5. **Normalization boundary.** Registry sendiri mengatakan artifact CAS copy/restore/verification/relocation/retention/destruction schemas berada dalam integrated-but-not-normalized/out-of-scope normalization (`R4REG:L28-L35`, `R4REG:L321-L325`). Storage remediation tidak mengakui status itu ataupun menentukan precedence antara storage-scope inventory dan registry candidate.

Dokumen lane juga tidak memasukkan central registry candidate atau independent review round-5 ke reading list implementer; reading list masih menunjuk machine-check audit lama sebagai posture registry (`LANE26:L17-L35`). Ini menciptakan dua sumber koordinasi yang tidak kompatibel tepat pada area yang harus mencegah premature implementation.

**Koreksi wajib:** rebase/remediasi terhadap current `integrate/keeper`; baca exact blob registry round-5 dan independent review-nya; tulis disposition per overlap (`adopt-central-name`, `storage-local-only`, `requires-central-amendment`, atau `upstream-schema-absent`). Selesaikan spelling row-partition dan cost proof. Tambahkan invalidation/currency effect: artifact-CAS amendment ini mengubah digest observed dan harus memicu refresh registry, bukan diintegrasikan diam-diam. Jangan menyebut registry “absent” tanpa menyebut candidate non-authoritative yang ada.

### Blocker 2 — Replication/composite availability lebih kuat tetapi belum deterministic machine-exact

**Severity:** critical untuk B2/B5.

Kontrak sekarang mempunyai per-copy table dengan state/guard/evidence, aggregate table, publish atomicity, crash matrix, deadline machine, dan consumption matrix (`CAS-R2:L352-L432`). Ini jauh melampaui prose awal. Tetapi belum cukup untuk dua implementer independen.

1. **Evidence schema masih open/untyped.** `bytesAvailable`, `anchorAvailable`, `trustInputAvailable`, `availabilityUnitState`, dan `compositeBlockers[]` ditulis sebagai pseudocode tanpa type, integer cardinality, nullability, timestamp/source refs, atau versioned schema (`CAS-R2:L152-L160`). `compositeBlockers[]` bahkan berakhir dengan ellipsis (`...`) sehingga enum blocker tidak closed. `xmAnchorDependencyStatus` memang absent upstream, tetapi itu berarti `anchorAvailable`/`trustInputAvailable` belum dapat dievaluasi machine-exact untuk production-shaped evidence.
2. **Dua vocabulary state machine tidak dimapping.** Section 2.4 mempertahankan simple replication health machine `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE` dengan `REPAIRING` (`CAS-R2:L231-L239`). Section 5.2b memakai per-copy states `UNVERIFIED/VERIFYING/VERIFIED/CORRUPT/QUARANTINED/REPAIRING/AVAILABLE_COPY/UNAVAILABLE_COPY` plus aggregate states terpisah (`CAS-R2:L356-L381`). Tidak ada mapping exact: apakah simple `AVAILABLE` berarti `VERIFIED`, `AVAILABLE_COPY`, atau aggregate `AVAILABLE`? Kontrak bahkan menyebut perubahan state machine “section 2.4.5” memerlukan amendment (`CAS-R2:L343`), tetapi tidak menyatakan 5.2b sebagai versioned refinement/superset.
3. **Slash-state bukan closed enum.** Enum pseudocode mempunyai token terpisah `UNAVAILABLE` dan `FAIL_CLOSED` (`CAS-R2:L155`), sedangkan aggregate table memakai row label gabungan `UNAVAILABLE/FAIL_CLOSED` (`CAS-R2:L378`) dan lane mengulang bentuk itu (`LANE26:L49`). Tidak ada precedence deterministic: nol copy authoritative seharusnya `UNAVAILABLE` atau `FAIL_CLOSED`? Composite critical dependency hilang menghasilkan yang mana? CAS-DR-07 mengulang `UNAVAILABLE/FAIL_CLOSED` (`CAS-R2:L482`), sedangkan CAS-DR-08 memakai alternatif `UNAVAILABLE`/`BLOCKED_UPSTREAM` (`CAS-R2:L483`). Ini bisa berarti set-of-allowed-outcomes, tetapi notation itu tidak didefinisikan.
4. **Tidak ada aggregation function exhaustive.** Definisi aggregate menjelaskan beberapa kondisi (`CAS-R2:L375-L381`), tetapi tidak ada ordered evaluation table untuk kombinasi nyata: satu copy `AVAILABLE_COPY` + anchor missing + custody fork; dua copies + schema registry absent; satu copy corrupt + satu copy unverified; anchor verified tetapi consumption binding absent. `UNVERIFIED`, `DEGRADED`, `UNAVAILABLE`, `FAIL_CLOSED`, dan `BLOCKED_UPSTREAM` dapat overlap; precedence tidak ditulis.
5. **Crash/deadline outcomes masih alternatif.** Crash matrix copy1 incomplete mengizinkan aggregate `DEGRADED` atau `UNVERIFIED` tanpa membedakan guard mana yang memilih salah satu (`CAS-R2:L385-L397`). Deadline machine mempunyai evidence fields yang baik (`CAS-R2:L398-L406`), tetapi tidak ada machine state/transition table untuk timer paused/reset/expired/deviated.
6. **W1/W2 visibility belum distributed-exact.** Publish sequence single-copy sudah jelas: temp/fsync/rename/parent-fsync/reread/index commit/visibility (`CAS-R2:L385-L386`). Namun cross-domain replication coordination — apakah domain kedua dapat observe copy pertama selama publish, bagaimana independent registry/index transaction direconcile, dan kapan consumer visibility aggregate berubah — belum dimodelkan. Klaim zero-lag memang dikoreksi (`CAS-R2:L394-L397`), tetapi fault-injection oracle W1/W2 belum executable.

Kesimpulan: B5 tidak lagi prose-level secara umum, tetapi closure `CLOSED-IN-CONTRACT-SCOPE` masih terlalu kuat untuk standar machine-exact.

**Koreksi wajib:** tulis versioned schema untuk replication evidence dan composite blockers; tutup enum; definisikan notation slash atau hilangkan; berikan ordered deterministic aggregation function dengan exhaustive precedence; buat mapping/resolution antara simple federated machine dan extended per-copy machine; lengkapi transition/event/guard/evidence table termasuk timeout/io/fork/stale rejoin; model cross-domain visibility dan fault timing W1/W2.

### Blocker 3 — Artifact-pair lifecycle memuat invariant yang benar tetapi entity/generation/reseal semantics belum machine-normalized

**Severity:** high untuk B4.

Section 1.6 benar menulis post-hash invalidation invariant: write/checkpoint/truncate/vacuum/restore-sidecar mutation setelah target hash menginvalidasi manifest, verifier wajib re-open read-only/re-hash, mismatch masuk `FAILED_CLOSED` atau `DISCARD_REQUIRED`, dan tidak ada manual edit/in-place repair (`CAS-R2:L176-L203`). Ini adalah inti yang diminta audit R1.

Masalahnya state machine belum menjadi machine artifact:

- `RESEALED_GENERATION` ditulis sebagai target state dari `SEALED/FAILED_CLOSED/QUARANTINED`, tetapi aturan mengatakan reseal menghasilkan generation baru dan generation lama tetap dipertahankan (`CAS-R2:L186-L201`). Tidak jelas apakah token itu state object lama, state generation baru, atau relation/event pada pair identity. Tiga interpretasi menghasilkan implementation berbeda.
- Tidak ada deklarasi initial state/terminal states, terminality `CONSUMED_OR_ACTIVATED`, atau apakah `DISCARD_REQUIRED` terminal sampai destruction evidence ada.
- Transition rules berada dalam prose numbered list, bukan matrix `(from,event,guard,to,evidence)` dengan actor, idempotency, concurrency, failure outcome, dan immutable evidence fields.
- Tidak ada invariant predecessor-chain exact: apakah generation baru wajib memuat digest predecessor, apakah forked reseal dilarang, bagaimana dua reseal concurrent dideteksi, dan bagaimana generation lama tetap queryable tanpa dianggap active consumable pair.
- `CONSUMED_OR_ACTIVATED` memang honestly blocked pada schema upstream (`CAS-R2:L195-L197`, `CAS-R2:L777`), tetapi berarti lifecycle tidak dapat dieksekusi end-to-end; closure harus tetap scoped, bukan full machine closure.

**Koreksi wajib:** pisahkan entity `artifactPairIdentity`, `artifactGeneration`, `resealEvent`, dan `consumptionBinding`. Definisikan initial/terminal state, exhaustive legal/illegal transitions, predecessor digest/no-fork invariant, concurrent reseal behavior, dan evidence schema. Pertahankan consumption binding sebagai `HONESTLY-BLOCKED-UPSTREAM` sampai upstream schema ada.

### Blocker 4 — Legal-hold overlay kuat tetapi expired-review escalation dan propagation proof belum menutup requirement R1

**Severity:** high untuk B8.

Audit canonical secara eksplisit meminta object yang melewati review deadline tanpa release untuk escalate/stop, bukan silently deletable (`AUDIT-R1:L230-L233`). Kontrak menambahkan field `holdReviewDeadlineUtc` (`CAS-R2:L573`), tetapi tidak mendefinisikan apa yang terjadi saat `now > holdReviewDeadlineUtc`: tidak ada state `REVIEW_OVERDUE`, escalation event, owner/legal notification evidence, atau effect pada destruction eligibility. Negative tests tidak memuat expired-review hold (`CAS-R2:L582-L583`); drill CAS-DR-11 hanya menguji hold aktif pada object MAX-R expired (`CAS-R2:L486`).

Selain itu:

- `holdCheck` outcome closed set adalah `none-active` / `released` / `blocked-active` (`CAS-R2:L582`, `CAS-R2:L721`). Tidak ada outcome untuk scan incomplete, registry unavailable, forked hold record, atau verification impossible. Fail-closed dapat disimpulkan dari missing/invalid evidence, tetapi partial scan tidak dapat direpresentasikan sebagai evidence machine-readable; itu penting untuk distributed/offsite destruction.
- Propagation wajib ke replicas/backup/extracted/detached/key material/derived plaintext (`CAS-R2:L580-L581`), tetapi tidak ada per-copy outcome schema, timeout/partial propagation state, offline/offsite media handling, atau proof bahwa semua known copies di-scan. `replicationStateRefs` membantu (`CAS-R2:L723`) tetapi bukan transitive propagation proof.
- Negative tests mencakup deletion under active hold, crypto-erase, replica bypass, invalid release, corrupt artifact tetap invalid, dan expired MAX-R after release (`CAS-R2:L583`) — itu bagus. Tetapi tidak ada drill row terpisah untuk release invalid, expired review, hold scan unknown, destruction evidence bypass backup/replica/log, atau offsite copy lag.

**Koreksi wajib:** tambahkan hold lifecycle state machine yang memuat `REVIEW_OVERDUE`/escalation dan exact post-release due behavior; tutup outcome scan termasuk unknown/failed/forked dengan fail-closed semantics; definisikan per-copy propagation evidence dan residual scan proof; tambahkan drill/negative rows untuk expired review, invalid release, scan failure, backup/replica bypass, dan offsite lag.

### Blocker 5 — Storage measurement bertambah lengkap tetapi formula `required_free` malformed/ambiguous

**Severity:** high untuk B9.

Kontrak mengadopsi formula copy-forward §20.12 verbatim (`CAS-R2:L616-L634`) dan menambahkan artifact-family terms per domain (`CAS-R2:L635-L648`). Ini direction yang benar. Tetapi term berikut tidak well-formed:

`+ replication_independent_domain_required_free[d] (required_free dihitung per domain d; ...)` (`CAS-R2:L644`).

Ada dua pembacaan berbeda:

1. bila formula utama `required_free` adalah aggregate, term ini dapat berarti menambahkan required-free domain sebagai bagian dari aggregate — tetapi bagaimana menjumlah/aggregate tanpa double-count tidak didefinisikan;
2. bila formula utama sudah per-domain, term ini rekursif karena `required_free` domain memakai `replication_independent_domain_required_free[d]` sebagai salah satu term dirinya.

Kontrak memang menjelaskan replication harus dihitung required-free pada setiap independent domain, bukan multiplier pada satu root (`CAS-R2:L659`). Tetapi notation formalnya tidak cukup untuk menghasilkan satu angka yang sama pada dua implementer. Tidak ada definisi `domain_required_free[d]`, `program_required_free`, copy-set per domain, unit integer/decimal, atau double-count rule untuk artifact bytes yang sudah muncul dalam base terms dan family terms. `growth_bytes` dalam time-series juga tidak menyebut satuan rate per hari/minggu secara eksplisit (`CAS-R2:L652-L659`).

**Koreksi wajib:** pisahkan exact `domain_required_free[d]` dan `program_required_free` sebagai fungsi non-rekursif; tulis copy-set/domain aggregation rule; tetapkan satuan semua terms; berikan double-count rule dan worked numeric example/golden vector. Measurement table harus menandai metric mana owner input pre-implementation, fixture output, atau post-implementation evidence.

### Blocker 6 — Drill matrix diperluas tetapi masih missing canonical adversarial scenarios dan belum oracle-measurable

**Severity:** high untuk B11.

Audit canonical meminta minimum scenarios yang lebih spesifik daripada matrix baru: corruption selama O23-W2 lag sebelum copy kedua verified, stale/forked replica rejoin setelah reseal/catalog fork, offsite replica lag/rotasi tidak current, insufficient scratch/path/filesystem semantics, relocation/custody chain gap, generation preservation, anchor/custody loss combinations, dan `_cf_*` no-claim behavior (`AUDIT-R1:L287-L299`).

Kontrak menambah CAS-DR-01..14 (`CAS-R2:L476-L489`). Ini improvement nyata, tetapi belum closure:

- corruption selama W2 lag tidak ada sebagai row exact; CAS-DR-05 hanya satu copy hilang selama degraded episode (`CAS-R2:L480`);
- stale/forked replica rejoin setelah reseal/catalog fork tidak ada row exact; fork/rollback custody catalog ada pada CAS-DR-09, tetapi itu trust catalog, bukan replica/catalog storage rejoin;
- offsite replica lag/rotasi tidak current, insufficient scratch/path/filesystem failure, relocation/custody chain gap, dan quarantine/reseal generation preservation tidak muncul sebagai rows terpisah;
- expired legal-hold review/invalid release tidak ada drill row;
- CAS-DR-03 masih memakai “variation yang masih legal” tanpa domain fixture exact dan memperbolehkan byte-equal **atau** failure exact (`CAS-R2:L478`);
- CAS-DR-06 memakai alternatif `FAILED_CLOSED`/`DISCARD_REQUIRED` (`CAS-R2:L481`), CAS-DR-07 memakai `UNAVAILABLE/FAIL_CLOSED` (`CAS-R2:L482`), CAS-DR-08 memakai `UNAVAILABLE`/`BLOCKED_UPSTREAM` (`CAS-R2:L483`); tidak ada guard yang memilih outcome mana;
- CAS-DR-09 menggabungkan rollback/fork/loss, CAS-DR-10 menggabungkan retired/compromised epoch, dan CAS-DR-12 menggabungkan beberapa substitution cases; satu row menguji beberapa fault class sekaligus;
- tidak ada seed/fixture bytes, timing injection, initial/final state schema, quantitative wall-time/bytes/count oracle, atau expected machine output schema yang membuat dua validator independen memberi pass/fail sama.

Pernyataan bahwa setiap row wajib mencatat setup/fault/expected transition/evidence/recovery/forbidden actions (`CAS-R2:L473-L475`) adalah requirement yang benar, tetapi requirement itu belum menjadi machine contract karena schema drill artifact tidak didefinisikan.

**Koreksi wajib:** ubah matrix menjadi parameterized fault matrix: satu fault per row, exact setup/seed/timing, initial state, expected transition tunggal atau guard exact, quantitative evidence oracle, dan machine output schema. Tambahkan missing canonical scenarios di atas sebagai rows non-owner-optional.

### Blocker 7 — Hard STOP matrix berharga tetapi status/proof/currency masih prose dan tidak cukup machine-verifiable untuk mencegah premature dispatch

**Severity:** critical untuk B12.

Matrix section 15 adalah salah satu bagian terbaik remediation: per-activity blocking columns, permissible fixture scope, dan exact output tokens seperti `STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT` (`CAS-R2:L763-L779`). Lane precondition 2A juga benar melarang artifact-specific implementation untuk rows absent/partial/blocked (`LANE26:L14`). Ini harus dipertahankan.

Tetapi closure B12 belum machine-exact:

1. **Current status stale.** DEP-REG masih mengatakan registry absent/BLOCKED per machine-check audit (`CAS-R2:L765`), padahal candidate round-5 non-authoritative sekarang ada. Output STOP mungkin tetap sama, tetapi implementer tidak diberi fact/current proof exact untuk menilai hubungan candidate itu dengan storage rows.
2. **Status vocabulary bukan closed enum.** Kolom memakai prose seperti `open`, `absent-pending-amendment`, `proposal-pending-ratification`, dan `unresolved` (`CAS-R2:L765-L779`). Tidak ada schema machine-readable, proof artifact id, digest/commit/version pin, atau resolver yang memutuskan kapan status berubah menjadi `CLOSED`.
3. **Final report mapping tidak exact.** Matrix mewajibkan final report implementation berstatus `CLOSED`/`STILL_BLOCKED` (`CAS-R2:L783-L785`), tetapi tidak ada mapping dari status prose/artifact proof ke dua nilai itu. Implementer masih harus judgement-call.
4. **WS-04 transitive dependencies tidak diikat proof-wise.** WS-04 precondition sendiri mencakup ADV-01,04,05/06,07,09,11,12,13/14,16,17,19 (`WS04:L164`). Matrix storage mencakup sebagian langsung dan sebagian hanya lewat DEP-WS04. Itu bisa diterima sebagai transitive dependency, tetapi tidak ada transitive-closure/proof rule yang menyatakan bagaimana DEP-WS04 dianggap closed. Akibatnya matrix tidak machine-complete terhadap dispatch precondition yang ia kutip.
5. **Fixture boundary belum punya output object.** Lane membedakan generic fixture synthetic versus artifact-specific implementation (`LANE26:L14`), tetapi tidak ada machine output object/exit contract yang membedakan `fixture-coverage-only`, `upstream-blocked`, `not-implemented`, dan `production-forbidden`.

Matrix ini kemungkinan besar tetap mencegah implementer jujur dari production-shaped implementation, karena semua row utama blocking. Tetapi ia belum cukup untuk machine-verifiable dispatch gate dan masih dapat menjadi checklist prose ketika upstream bergerak.

**Koreksi wajib:** buat dependency-status artifact versioned (bahkan sebelum implementation) dengan closed enum, proof kind, digest/commit/version refs, transitive closure rule, applicability matrix, dan exact mapping ke `CLOSED`/`STILL_BLOCKED`. Masukkan central registry candidate status dan refresh rules. Definisikan output object/exit status untuk fixture-only implementation.

## 4. Additional contradictions, dead references, dan type/reference mismatches

1. **Dead internal reference `section 1.1.2`.** Kontrak merujuk “section 1.1.2” pada matrix retention (`CAS-R2:L516`), tetapi tidak ada heading `1.1.2`; heading yang ada adalah `### 1.1`, `### 1.2`, dan `### 1.2.1` (`CAS-R2:L42-L121`).
2. **Numbered items dipakai sebagai section refs.** Beberapa tempat merujuk “section 2.4.5” atau “section 2.4.6” (`CAS-R2:L343`, `CAS-R2:L410`, `CAS-R2:L450`, `CAS-R2:L477`, `CAS-R2:L647`, `CAS-R2:L672`), padahal `2.4.5`/`2.4.6` adalah numbered items di bawah `### 2.4` (`CAS-R2:L231-L239`), bukan heading machine-resolvable.
3. **Self-review dead reference.** Self-review menyebut “section 10.1.3” (`R1STATUS-R2:L90`), tetapi contract tidak mempunyai heading `10.1.3`; conflict rule berada sebagai numbered item dalam `### 10.1` (`CAS-R2:L495-L507`).
4. **Dependency inventory tidak one-to-one.** Residual list self-review memperlakukan ADV-11/12/13/14/15/17/19 sebagai rangkaian finding terpisah plus dependency lain (`R1STATUS-R2:L208`), sedangkan matrix menggabungkan ADV-13/14 dalam satu row DEP-ADV1314-01 (`CAS-R2:L770`) dan tidak menyatakan aggregation/counting rule. Implementer tidak dapat membuktikan coverage dependency hanya dengan membandingkan jumlah rows.
5. **Schema spelling mismatch terhadap registry round-5** untuk row-partition dan cost-proof sudah tercakup sebagai Blocker 1, tetapi juga harus masuk structural consistency check karena klaim verifikasi round-2 menyebut cross-reference/heading consistency (`R1STATUS-R2:L200-L202`).

## 5. Bagian yang benar dan harus dipertahankan

1. **Boundary non-authoritative/non-GO konsisten.** Kontrak tidak mencuri owner decision dan secara eksplisit menolak implementation-ready/production-GO claim (`CAS-R2:L807-L816`).
2. **Sembilan family inventory adalah perbaikan nyata.** F-DB/F-TRC/F-OPS dan rows blocked/partial tidak lagi hilang diam-diam (`CAS-R2:L60-L118`).
3. **Composite trust direction benar.** Byte availability, database anchor/binding, custody trust input, dan consumption dependency dipisahkan (`CAS-R2:L137-L160`).
4. **Trust-custody storage floor jujur dan kuat.** Rotation/compromise/catalog-loss diperlakukan fail-closed/quarantine tanpa mengklaim closure Lane-25 (`CAS-R2:L161-L170`).
5. **Post-hash invalidation invariant benar.** Ini adalah salah satu closure paling penting dari audit R1 (`CAS-R2:L176-L203`).
6. **Replication design jauh lebih operational.** Publish atomicity, crash matrix, deadline enforcement, dan degraded consumption matrix adalah fondasi yang baik (`CAS-R2:L352-L432`) walau belum deterministic penuh.
7. **Zero-lag claim dikoreksi.** Kontrak tidak lagi memalsukan synchronous replication sebagai tanpa window (`CAS-R2:L394-L397`).
8. **MIN-R/MAX-R dipisahkan dengan benar.** `MAX-R < MIN-R` invalid-by-construction dan form splitting adalah arah yang tepat (`CAS-R2:L495-L507`).
9. **Legal-hold overlay adalah kemajuan material.** Hold precedence atas destruction/crypto-erase/replica deletion dan missed-deadline recording benar (`CAS-R2:L571-L583`).
10. **`controlExportFaithfulness` tidak memalsukan closure.** Singleton token `"UNRESOLVED-ADV14"` dan larangan melaporkan faithfulness/drop recovery true adalah exactly the right storage-facing posture (`CAS-R2:L699-L710`).
11. **Cleanup evidence lebih kaya.** Triplet, dependency graph check, replication state refs, residual scan, dan holdCheck adalah fields yang benar (`CAS-R2:L713-L726`).
12. **Fixture-only boundary dan STOP tokens adalah arah yang benar.** Matrix tidak mengizinkan artifact-specific implementation saat dependency absent (`CAS-R2:L763-L785`; `LANE26:L14`).

## 6. Required correction order sebelum READY-INTEGRATE

1. **Rebase dan rekonsiliasi central registry round-5.** Baca registry + independent review exact, koreksi status “absent”, selesaikan schema conflicts row-partition/cost-proof/control-export, dan tulis invalidation/currency effect amendment artifact-CAS terhadap registry (Blocker 1).
2. **Buat dependency-status/STOP artifact machine-readable.** Closed status enum, proof digest/version, transitive closure WS-04/ADV dependencies, final-report mapping, dan fixture-output object (Blocker 7). Ini harus mendahului dispatch implementation.
3. **Normalisasi evidence/state schemas.** Replication composite evidence, closed blocker enums, deterministic aggregation function, simple-vs-extended state mapping, artifact-pair entity/generation/reseal transition matrix (Blockers 2–3).
4. **Tutup legal-hold lifecycle dan measurement formula.** Expired-review escalation, scan unknown/fork outcomes, per-copy propagation proof, `domain_required_free`/`program_required_free` non-rekursif, double-count/unit rules, worked numeric vector (Blockers 4–5).
5. **Rewrite drill matrix sebagai executable oracle.** Parameterized one-fault rows, missing canonical scenarios, exact outcome guards, machine output schema, quantitative evidence requirements (Blocker 6).
6. **Rekonsiliasi taxonomy dan control-export propagation hanya setelah central/upstream disposition jelas.** Untuk taxonomy, pertahankan fail-closed posture tetapi tambahkan versioned mapping bila registry/amendment menyelesaikannya. Untuk control export, pertahankan singleton token; tambahkan required-on propagation matrix tanpa mengarang resolution upstream.
7. **Rewrite closure map konservatif.** Pisahkan `closed-machine-exact-in-storage-scope`, `correct-storage-floor-only`, dan `honestly-blocked-upstream`; hilangkan label closed untuk item yang masih prose/partial.
8. **Independent re-review ulang.** Setelah dokumen dikoreksi, review git-object baru terhadap diff final; verdict ini tidak boleh dianggap terbatalkan hanya oleh update self-review.

## 7. Scope dan mechanical verification review ini

Review ini hanya menulis satu file baru:

- `docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md`

Tidak ada file kontrak, lane prompt, source, package, atau test yang diubah. Tidak ada implementasi, push, merge, PR, freeze decision, owner decision, atau production GO.

Mechanical verification yang dijalankan pada lane review ini:

- exact scope check: `git diff --name-only HEAD` setelah file ditandai untuk diff menghasilkan hanya `docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md`;
- whitespace check: `git diff --check` bersih/no output;
- tidak ada `npm run verify` penuh, sesuai batas eksplisit tugas.

## 8. Batas review

Review ini tidak menilai kelayakan ekonomi migration, tidak memutus owner gates XG-16/XG-17/XG-23/XG-25/XG-28, tidak memutus apakah central registry round-5 harus diratifikasi, tidak mengubah artifact contract atau lane prompt, tidak mengimplementasikan storage/replication/drill harness, dan tidak memberi production GO. Semua evidence semantic dikunci pada blob/commit yang tercantum agar perubahan worktree atau branch yang bergerak tidak mengubah basis verdict.
