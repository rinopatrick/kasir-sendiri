# Review WS-04 rehearsal contract R1 — 2026-12

Tanggal: 2026-12-18
Lane: `plan-ws04-rehearsal-contract`
Repo/worktree: `kasir-sendiri`, worktree `x-plan-ws04-rehearsal-c-569f023054893aab`
Base/anchor terverifikasi: `19e701389505431dac3f1c26b406c074feaa3093`
Design reviewed: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md`
Lane prompt reviewed: `lane-prompts/post-migration/22-production-copy-rehearsal.md`

Status: **desk review docs-only; bukan independent implementation review; bukan owner approval; bukan XG-27 decision; bukan production GO**

## 1. Scope dan batas review

Review ini memeriksa apakah dua artifact baru WS-04 menutup contract yang diminta lane desain:

- snapshot/freeze rehearsal;
- baseline + oracle build;
- boundary candidate;
- copy-forward execution;
- EM6/EM7 chain;
- federated projection/bridge readiness + pemisahan production evidence;
- rollback/restore/smoke;
- memory/disk/WAL/final-lock measurements;
- report oracle reconciliation;
- artifact custody/retention/cleanup;
- failure/quarantine taxonomy;
- environment tagging `fixture/rehearsal/production`;
- numeric evidence template XG-27/XG-28;
- pemisahan measured evidence versus owner threshold.

Review tidak mengeksekusi rehearsal, tidak menjalankan migration engine, tidak memeriksa implementation source, dan tidak membuktikan artifact production nyata ada. Tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 2. Authority yang dipakai

Review membaca dan memakai precedence berikut:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` sebagai cross-design authority;
2. program R2 WS-00/WS-04/WS-05;
3. desain archive-boundary/baseline, copy-forward, EM6 streaming, federated bridge;
4. production-copy governance dan owner checklist WS-00;
5. lane prompts 18–21 sebagai konvensi dispatch.

Karena lane ini menulis design dan review dalam satu workstream, review R1 adalah self/desk review, bukan fresh-context independent adversarial review. Keterbatasan ini sengaja dicatat agar tidak diperlakukan sebagai owner sign-off atau independent assurance.

## 3. Traceability coverage terhadap scope wajib

| Scope wajib | Lokasi design WS-04 | Lokasi lane prompt | Verdict R1 |
|---|---|---|---|
| snapshot/freeze rehearsal | §6.3, binary gate §7 | R2 | **covered** |
| owner-correction scan/plan pada copy | §6.2, metric `WS04-CORR-001` | R1, output 4 | **covered as consumption/scan contract; semantics remain WS-01/owner** |
| baseline + oracle build | §6.4, binary gate §7 | R3 | **covered** |
| boundary candidate | §6.5, artifact roles §5.2 | R4 | **covered** |
| copy-forward execution, exact artifact names, dan seal artifact-pair/reseal rule | §5.2, §6.6, measurement §8.3 | R5 | **covered** |
| EM6/EM7 chain + owner-declared EM7–EM10/selection-aware-equivalent/operational-continuation scope | §4 precondition 10, §6.7, binary gate §7 | precondition 4, R6 | **covered; scope equivalence and continuation inclusion remain owner/frozen artifacts** |
| federated projection/bridge readiness, termasuk conditional exact genesis/first-write continuity | §3, §6.7–§6.8, §10 | R6/R7 | **covered; controlled writes remain rehearsal/diagnostic evidence** |
| production evidence separation | §3, §10, §12 | hard rule 6, output note | **covered at contract level** |
| archive seal/restore + rollback/restore/smoke | §6.10, binary gate §7, metric `WS04-ARCHREST-001` | R9 | **covered** |
| memory/disk/WAL/I-O/final-lock measurements | §6.6–§6.9, §8.3 | R5/R6/R10 | **covered** |
| report oracle reconciliation | §6.9 | R8 | **covered** |
| artifact custody/retention/cleanup | §5, §6.12 | R11, output section | **covered** |
| failure/quarantine taxonomy | §9 | failure section | **covered** |
| environment tagging fixture/rehearsal/production | §2–§3 | hard rule 1 | **covered** |
| numeric evidence template XG-27/XG-28 | §8.3–§8.4 | R10 | **covered** |
| measured vs owner threshold separation | §8.1–§8.4 | hard rule 3 | **covered** |
| no production number without measurement | §0, §8.1, §11 | hard rule 4 | **covered** |

## 4. Konsistensi dengan cross-design authority

| Check | Hasil review |
|---|---|
| Temporal lexicon | Design memakai `E0/B0/P0/H` sesuai reconciliation dan melarang comparison lintas type. Tidak ditemukan alias `T0` sebagai authority baru. |
| Partition vocabulary | Design memakai upstream enum `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED`, plus `EXACT_NEW` exact-side. Tidak menjadikan compatibility label authoritative. |
| Artifact producer boundary | WS-04 tidak mengambil alih producer authority WS-03b/c/d/e atau EM6; ia mengorkestrasikan consumption/evidence. |
| Non-circular bridge evidence | Design memisahkan readiness evidence rehearsal dari production evidence post-copy/pre-cutover. Tidak ada klaim WS-04 dapat menghasilkan production evidence aktual. |
| Owner gate routing | Design §8.4 menyalin verbatim canonical rows XG-07/XG-18/XG-27/XG-28. Measurement hanya input XG-07/XG-18; lane hanya melaporkan evidence completeness untuk penilaian XG-27 dan tidak mengklaim XG-28. |
| Environment substitution | Matrix fixture/rehearsal/production dan dataClass production-copy/production-live mencegah rehearsal-as-production substitution. |
| EM6 trust model | EM6 tetap streaming/chained evidence; boundary/copy artifacts tetap trust/signature territory. Tidak ada conflation baru. |
| Copy governance | Custody lifecycle, retention, destruction, orphan reconciliation, dan raw-data minimization ditarik dari WS-00 tanpa menggantikan authority WS-00. |

Tidak ditemukan konflik semantic langsung dengan reconciliation pada level dokumen. Implementation nanti tetap harus membuktikan schema/artifact machine-readable benar-benar menegakkan kontrak ini.

## 5. Adversarial self-check dan disposition

| Finding | Risiko | Disposition R1 |
|---|---|---|
| F-R1-01: Rehearsal evidence bisa dipakai sebagai production evidence oleh reader downstream. | Circular gate kembali melalui interpretasi longgar. | **mitigated spec-level**: design §3/§10, lane hard rule 6, dan acceptance report memakai label eksplisit. Residual: schema implementation harus enforce, bukan hanya prose. |
| F-R1-02: Numeric metric families dapat ditulis sebagai satu row agregat sehingga phase-specific peak hilang. | Owner melihat angka rata-rata yang menyembunyikan spike. | **fixed in draft**: design §8.3 sekarang mewajibkan expand ke row measurement atomic dengan suffix phase/metric stabil. |
| F-R1-03: Oracle production-copy full-history bisa mahal; operator tergoda mengganti dengan sampling. | Correctness evidence turun tanpa terlihat. | **accepted explicit cost / mitigated**: design §6.9 menyatakan oracle independent exact atas frozen query matrix; sampling rows bukan substitute. Bila cost tidak feasible, itu measurement/environment failure, bukan silent pass. |
| F-R1-04: Freeze rehearsal pada copy tidak membuktikan production operational writer-stop. | Owner bisa salah membaca duration sebagai downtime production. | **mitigated spec-level**: design §6.3 mencatat batas klaim; production window tetap owner/runbook WS-05 decision. |
| F-R1-05: Smoke scripts belum didefinisikan exact di kontrak. | Smoke dapat menjadi vague/manual tanpa reproducibility. | **residual open precondition**: lane prompt mewajibkan scripts/versions frozen dan owner-approved. Kontrak tidak mengarang script sebelum command surface final. |
| F-R1-06: Evidence yang perlu untuk debugging dapat memuat raw rows. | Privacy/custody conflict. | **mitigated spec-level**: artifact roles dan WS-00 memaksa klasifikasi T-B/T-C/T-D, repo/prompt prohibition, dan controlled custody. Residual operational discipline tetap owner/operator. |
| F-R1-07: External attachment bytes dapat membuat copy scope blocked. | Rehearsal terlihat impossible bila scope salah. | **explicit fail-closed**: preconditions R0/R1 mewarisi WS-00; tidak boleh copy manual sebagai workaround. |
| F-R1-08: `evidence-complete` bisa dibaca sebagai XG-27 pass. | Lane overclaim. | **mitigated spec-level**: design §11 dan lane acceptance format memisahkan evidence completeness dari owner assessment. |
| F-R1-09: Owner thresholds belum ada, sehingga template mungkin kosong saat packet selesai. | Packet terlihat tidak actionable. | **intended**: template adalah input owner; lane dilarang memilih threshold. Owner packet harus meminta keputusan eksplisit. |
| F-R1-10: Contract panjang dan bergantung pada banyak artifact upstream yang belum implementation-complete. | Dispatch terlalu dini dapat berhenti di mana-mana. | **intentional hard dependency**: preconditions dan fail-closed STOP lebih aman daripada rehearsal palsu. Ini bukan implementation-ready claim. |
| F-R1-11: Program R2 menyebut EM7–EM10 chain atau selection-aware equivalent, sedangkan cross-design sequencing menyebut EM6 streaming/EM7 chain. | Agent bisa diam-diam memilih subset dan mengklaim scope program selesai. | **fixed in draft**: design §4/§6.7 dan lane precondition 4/R6 mewajibkan owner-declared scope plus frozen equivalence artifact; minimum EM6+EM7 tetap wajib. Residual: owner tetap harus memutuskan scope sebelum dispatch. |
| F-R1-12: Controlled first-write drill mencampur synthetic writes dengan production-copy rows. | Hybrid clone bisa salah dipakai sebagai scale/copy evidence atau production evidence. | **fixed in draft**: design §3 menyatakan clone turunan bukan input production-copy murni, tidak valid untuk scale/copy measurement, dan controlled writes tidak pernah menjadi production evidence. Residual: schema implementation harus membawa provenance refs machine-readable. |
| F-R1-13: Shadow target, EM6 payload, dan projection/CAS payload dapat memuat production-copy rows tetapi berisiko dilabeli evidence metadata biasa. | Retention/destruction T-C bisa dilewati dan raw rows survive sebagai “metadata”. | **fixed in draft**: design §5.2 memisahkan payload T-C controlled artifact dari owner-facing refs/digests/timings T-D; R11 tetap mewajibkan classify/destroy/reconcile semua artifact. Residual: implementasi inventory harus machine-readable, bukan prose. |

## 6. Residual gaps yang sengaja tidak ditutup

1. Implementation WS-01/WS-02/WS-03b/c/d/e belum dibuktikan oleh dokumen ini.
2. Owner decisions upstream dan numeric thresholds tetap terbuka.
3. Production trust/signing custody belum dinilai.
4. Smoke script exact menunggu frozen command surface/owner approval.
5. Owner-correction semantics/artifact tetap milik WS-01/owner; WS-04 hanya scan/plan/consume frozen input.
6. Scope full EM7–EM10 versus selection-aware equivalent plus inclusion operational continuation exact-genesis/first-write proof tetap owner-declared sebelum run; dokumen ini tidak memilih.
7. Production evidence aktual tetap hanya dapat dibuat pada production-live chain, bukan WS-04.
8. Independent adversarial review implementation/artifact nyata masih diperlukan setelah implementation ada.
9. XG-27 dan XG-28 tetap keputusan owner/program.

## 7. Verdict R1

Pada level dokumen, kontrak WS-04 **menutup scope yang diminta** dan konsisten dengan cross-design authority. Lane prompt cukup ketat untuk mencegah substitution rehearsal-as-production, threshold fabrication, oracle sampling substitution, dan cleanup/custody dilupakan.

Verdict exact: **DESIGN CONTRACT COVERED AT DOCS LEVEL — OPEN FOR OWNER-GATED DISPATCH REVIEW ONLY**.

Ini bukan klaim implementation-ready, bukan production readiness, bukan XG-27 pass, bukan XG-28 GO, dan bukan independent assurance atas implementation yang belum ada.

## 7A. Koreksi integrasi pass kedua — 2026-12

Pass pertama kontrak ini berbasis cross-design authority pada state base lane (`19e70138`). Setelah pass pertama, integration line `integrate/keeper` bergerak maju: kontrak exact lineage XG-22, redesain scale EM7–EM10, owner packet R4, audit migration-docs-drift, audit test-contract-coverage, dan **audit adversarial terhadap rekonsiliasi WS-03** sendiri. Koreksi integrasi ini men-align tiga artifact WS-04 terhadap state upstream baru. Ia tetap docs-only, tidak memutuskan owner gate, dan tidak mengubah verdict batas R1.

Perubahan integrasi yang dilakukan:

1. **Authority list diperluas** (design §0): `exact-lineage-migration-design-2026-12.md` (authority XG-22), `em7plus-scale-redesign-2026-12.md` (migration modes, boundary-aware invariant algebra, evidence classes, §12.3 rehearsal requirements), `owner-decision-packet-2026-12.md` + worksheet R4 (canonical gate index), dan `ws03-reconciliation-adversarial-2026-12.md` sebagai register open findings — bukan semantic authority baru, tetapi daftar blocker.
2. **Aturan fail-closed baru**: semantics yang masih open menurut adversarial register tidak boleh diisi interpretasi agent WS-04; phase terkait menghasilkan `evidence-incomplete`/`BLOCKED` sampai authoritative amendment atau owner-frozen binding ada (design §0, precondition §4 item 12, prompt item 4b).
3. **Migration mode explicit** owner-approved menjadi precondition dan input R6; pada remediation round-2 scope legal dikoreksi menjadi hanya `copyforward_archive_cutoff` sampai amendment fallback versioned ada. Boundary-aware/selection-aware invariant algebra EM7+ §7.2 menggantikan invariant full-table pada archive-cutoff mode.
4. **Koreksi exact genesis binding** mengikuti XG-22: `migrationArtifactSha256` adalah content digest `exact-federation-migration-input.v1` immutable bundle (XL-AM-01 anti-circular); genesis audit event `mutation_sequence=1` vs runtime `>1`; `federation_ordinal_allocator` highwater+1; write-path coverage registry; first-write proof per XG-22 §7.2. Wording lama yang hanya menyebut "migration artifact" generik diganti di design §6.7 dan prompt R6.
5. **ADV findings dipetakan sebagai blocker bernama** pada phase terkait: ADV-16 date-only non-midnight (R3), ADV-12 WS-01 cost proof interface (R3), ADV-19 ordering families (R3/R5), ADV-11 EM6 boundary-awareness (R6), ADV-17 constraint proof router (R7), ADV-03 machine-checkable readiness-vs-production schema roles (R7), plus register penuh ADV-01..ADV-19 sebagai residual gate (design §12 item 9).
6. **XG-22 dicatat di interpretasi gate** §8.4 sebagai upstream implementation gate dengan authority kontrak exact lineage; evidence operational-continuation rehearsal hanya sah mengikuti contract/oracle XG-22.
7. Reading list lane prompt diperluas dengan keempat dokumen upstream baru.

Yang **tidak** dilakukan koreksi ini: tidak ada amendment semantics upstream yang ditulis lane ini (ADV findings tetap open milik lane amendment/owner yang berwenang); tidak ada numeric threshold diisi; artifact names copy-forward yang dipakai kontrak ini tidak diubah karena ADV-05 menunjuk upstream sendiri belum konsisten — closure spelling canonical adalah bagian register blocker, bukan keputusan lane ini.

Verdict R1 tidak berubah: **DESIGN CONTRACT COVERED AT DOCS LEVEL — OPEN FOR OWNER-GATED DISPATCH REVIEW ONLY**. Koreksi integrasi memperkuat fail-closed posture kontrak terhadap semantics upstream yang belum settled; ia tidak menaikkan readiness claim apa pun.

## 7B. Koreksi blocker NEEDS-CHANGES — pass ketiga (B1/B2/B3)

Independent review atas pass kedua memberi verdict **NEEDS-CHANGES** dengan tiga blocker. Pass ketiga ini menutupnya secara implementable, tetap docs-only dalam write scope yang sama.

**B1 — copy-forward choreography.** Design §6.6 sekarang mendefinisikan state binding exact: `S_pre` (pristine copy content-hashed), controlled mutation window khusus controlled clone, `S_final` (frozen final snapshot, satu-satunya input recompute closeout), dan `H` vector per-table dari `S_final`. Copy topology dinyatakan explicit: **multiple inventoried copies** — pristine (`dataClass=production-copy`, `copyRole=pristine`, `mutationOverlay=none`, T-B, tidak pernah menerima controlled write) vs controlled-write clone (`dataClass=production-copy`, `copyRole=controlled-clone`, `mutationOverlay=controlled-diagnostic`, T-C), dibedakan custody/tag dan refs `copyTopology` di run manifest. Literal interim `production-copy-pure`/`controlled-write-diagnostic` superseded dan tidak legal. Positive controlled mutable-churn matrix mencakup seluruh enam forms `CF-MUT-1` final closeout (recompute, immutable append-only delta, inserted-mutable-row delta, mutable selective reconcile, mutable full-reference reconcile, selection retraction) plus negative drills immutable-field drift/illegal transition/attachment lifecycle. Final closeout evidence wajib membuktikan recompute actual dari `S_final` content hash — simulasi tidak valid. Measurement rows wajib memisahkan pure-copy measurements dari controlled-churn diagnostics; round-2 menajamkan admissibility menjadi pure sterile `lower-bound-only` untuk production window dan controlled diagnostics `diagnostic-only` default, dengan owner-threshold admissibility hanya lewat amendment pre-run. External bytes terbind explicit ke protocol `CF-ATT-FREEZE-1` scan-`A`/copy/scan-`B`/fence dengan zero-window proof.

**B2 — migration mode.** Dipilih cabang scope-limitation yang diizinkan review: **revisi WS-04 ini hanya mencakup `copyforward_archive_cutoff`**; `full_migration_fallback` memerlukan amendment WS-04 versioned sebelum rehearsal (precondition §4 item 11, prompt 4a, R6). Ini bukan pemilihan mode owner — owner tetap memutuskan mode, tetapi fallback STOP sampai amendment ada. `migrationMode` menjadi field wajib exact pada run manifest (§5.1), measurement rows (§8.1), dan deviation log.

**B3 — deviation log.** Ditambahkan artifact versioned `ws04-rehearsal-deviation-log.v1` (design §5.3) distinct dari failure/quarantine register: logical fields exact, zero-row behavior (log wajib ada walau kosong; absent = evidence-incomplete), custody T-D/no raw rows, relasi disjoint-ke-failure-register dengan cross-reference hanya untuk failure yang owner-dispositioned sebagai accepted deviation, lane outputs (prompt section DEVIATION LOG WAJIB), dan kriteria evidence-completeness (row `owner-pending` tanpa disposition atau deviation `invalidating` owner-accepted → tidak evidence-complete). Log ini lane-local dan tidak menjadi artifact-registry authority; gap canonical schema/golden-vector registry dibiarkan ke amendment R4/upstream berwenang.

**Status dispatchability transparent pada akhir pass ketiga:** WS-04 **belum dispatchable** sampai (a) R4 artifact registry/amendments upstream land menutup open findings adversarial yang menyentuh semantics artifact/temporal/ordering/bridge/EM6/control-plane, dan (b) owner gates tertulis ada (threshold numeric, migration mode, chain scope, custody acceptance). Verdict pass ketiga adalah docs-level coverage untuk blocker B1/B2/B3 lama, bukan dispatch authorization. Separasi measured-vs-owner-threshold dipertahankan; round-2 §7C menajamkan admissibility dan status NOT_DISPATCHABLE.


## 7C. Remediation adversarial R1 round-2 — 2026-12

Input pass ini adalah audit canonical `docs/reviews/ws04-rehearsal-adversarial-r1-2026-12.md` dengan verdict **NEEDS-CHANGES** dan sepuluh blocker B1–B10. Remediation ini docs-only dalam tiga file scoped: design WS-04, review ini, dan lane prompt 22. Tidak ada implementation, tidak ada owner decision, tidak ada production GO, dan tidak ada klaim audit sebagai ratification.

Status exact setelah pass ini: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE** sampai implementation/artifact dependencies pada design §4/§5.4 dan owner gates tertulis tertutup. Tiga state berikut tetap berbeda dan tidak boleh dilompat: `contract-corrected-docs-only`, `implementation/artifact-dependencies-closed`, `rehearsal-executed`.

### Closure map per blocker

| Blocker | Disposition round-2 | Closure substantif dalam file scope | Sisa dependency exact |
|---|---|---|---|
| B1 topology `S_pre`/mutation/`S_final` | **CLOSED-CONTRACT** | Design §5.1/§6.6 sekarang mendefinisikan dua track exact: pure-copy correctness/scale pada pristine dan controlled-churn diagnostic pada controlled clone. Setiap lifecycle claim wajib `S_pre.copyId == S_final.copyId`; clone wajib `derivedFromCopyId`, `cloneBaseDigest`, `preMutationEqualityProofRef`, mutation window refs, controlled write ledger, dan lifecycle claim refs. Pure track tidak boleh mengklaim mutable lifecycle; controlled track tidak boleh mengklaim pure measurement. | Execution proof, machine schema/validator, dan artifact registry belum ada. |
| B2 enum `dataClass` | **CLOSED-CONTRACT** | Enum `dataClass` dikembalikan exact ke `synthetic` / `production-copy` / `production-live`; literal interim `production-copy-pure`/`controlled-write-diagnostic` dinyatakan invalid. Pembedaan dipindah ke `copyRole`, `mutationOverlay`, `trackClass`, `admissibilityClass`, plus `contentionProfileId` bila applicable, dan disinkronkan di design + lane prompt + review ini. | Machine enum registry/validator cross-design masih upstream. |
| B3 scale representativeness/measurement 100k–1M | **CLOSED-CONTRACT** | Design R1 menambahkan `ws04-production-shape-admission.v1` dengan expected production shape owner/WS-00 content-bound, per-dimension comparison, disposition `representative` / `deviation` / `not-proven`, dan deviation cross-refs. Run manifest/owner packet wajib `scaleEvidenceRefs[]` untuk 100k/250k/500k/1M atau exact EM7+ §8.5 environmental failures, plus reconciliation posisi production-copy terhadap scaling curve/variance/extrapolation. | Expected shape reference owner/WS-00 dan evidence scale upstream belum dibuktikan ada. |
| B4 deterministic replay antar-run | **CLOSED-CONTRACT** | Design R10 menambahkan `ws04-deterministic-replay-proof.v1`: dua execution minimum atas deterministic stages dari byte-identical frozen input/candidate/config, digest/count/equation/semantic/error-class comparison, whitelist exact hanya timestamp/locator/process id, full end-to-end repeat wajib, mismatch adalah correctness failure. | Harness/implementation repeat belum ada; infeasible full repeat adalah invalidating deviation, bukan pass. |
| B5 checkpoint/resume/failure injection | **CLOSED-CONTRACT** | Design §6.6 mengimpor exact upstream matrices: copy-forward §11.4 windows, CF-FIN-REC rename/journal windows, EM7+ §8.4 12 windows per applicable scan/rebuild stage, repeated resume dua kali, post-commit pre-response, plus failure classes kill/power-loss/ENOSPC/rename-fsync uncertainty/chunk corruption/stale artifact/permission/WAL checkpoint/memory pressure. Row schema wajib injection mechanism, exact window, expected state, recovery command, verification digest/query, before/after hashes, actor/witness, independent verifier. | Fault-injection harness dan machine artifact validator belum ada. |
| B6 performance under contention/admissibility | **CLOSED-CONTRACT** | Design §8.1A menambahkan `ws04-contention-profile.v1` frozen pre-run: production-rate read/write mix, concurrent report queries, backup/checkpoint/IO pressure, operator delay, cache/IO baseline, exact start/stop. Measurement rows wajib `contentionProfileId`, readers/writers/write rate/query mix/lockWait/checkpoint overlap. Pure sterile rows `lower-bound-only`; controlled contention rows default `diagnostic-only`; admissibility berubah hanya lewat owner amendment pre-run. XG-18 incomplete tanpa contention measurement atau exact inability failure. | Contention harness executable dan owner admissibility decision belum ada. |
| B7 comparison oracle independence/freeze | **CLOSED-CONTRACT** | Design §6.9 menambahkan `ws04-report-query-matrix.v1` logical binding exact: content digest, witness/signature, created-before-execution proof, snapshot/epoch refs, coverage refs, amendment log, oracle producer/verifier, module boundary, forbidden dependencies, shared-library exceptions versioned/digest-bound. `ws04-report-oracle-reconciliation.v1` wajib matrix digest, implementation digests, coverage proof, mismatch taxonomy, negative drills, independent verifier. Coverage incomplete berarti evidence incomplete. | Canonical machine schema/golden vectors/validator tetap dependency B8. |
| B8 deviation log/run manifest/evidence digest canonical machine artifacts | **BLOCKED-UPSTREAM — tidak fake-closed** | Design §5.4 sekarang menulis fail-closed requirement exact untuk semua WS-04 artifacts: canonical JSON/JSONL envelope, closed-object/unknown fields, required/nullable, cardinality/ordering, content-id formula, digest algorithm, canonical empty-set digest, signature/trust/witness, environment/dataClass/artifactPurpose/copyRole/mutationOverlay validation, producer/consumer, retention/redaction, fail-closed behavior, dependency/invalidation edges, golden positive/negative vectors, dan machine-validated deviation/failure cross-reference. | Tidak dapat ditutup dalam file-scope lane karena `crossdesign-artifact-registry.v1`/R4 registry, `.jsonl` schema-id spelling ADV-05, producer/consumer registry ADV-06, `_cf_session` faithful export ADV-13/14, artifact-CAS `absent-pending-amendment`, validator dan golden-vector corpus berada di upstream. WS-04 tetap NOT_DISPATCHABLE sebagai machine-verifiable readiness rehearsal sampai itu land. |
| B9 rollback/restore/smoke oracle state | **CLOSED-CONTRACT** | Design §6.10 menambahkan `ws04-rollback-restore-oracle.v1`: pre/post restore semantic equality (schema/migration state, counts/canonical row digest subset, report-oracle subset), post-cutover write ledger count/digest, quarantine exactly-once, replay eligibility/disposition, reverse-merge scan proof, frozen smoke script ids/versions/digests/expected outputs/pass-fail counts, rollback phases/actors/witnesses/failure injection, writer-reopen criteria. | Frozen smoke scripts/command surface owner-approved dan executable oracle harness belum ada. |
| B10 mode input/canonical contract path/dispatchability | **CLOSED-CONTRACT untuk packaging; dispatch tetap blocked** | Design §0 menetapkan file design sebagai canonical contract path dan tidak ada non-design authority file. R6 input/lane prompt dikoreksi menjadi hanya `copyforward_archive_cutoff`; fallback literal illegal sampai amendment versioned. Owner/report format memisahkan `contract-corrected-docs-only`, dependency closure, dan rehearsal execution. | Owner gates, upstream ADV/artifact dependencies, implementation evidence, dan rehearsal execution belum closed; lane tetap NOT_DISPATCHABLE. |

### Batas remediation

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak memeriksa artifact nyata, tidak menjalankan `npm run verify` penuh sesuai instruksi parent lane, dan tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Verifikasi lane ini terbatas pada file scope exact dan `git diff --check`; hasilnya dicatat di final report lane, bukan sebagai evidence implementation.

## 7D. Remediation independent review R2 round-3 — 2026-12

Input pass ini adalah independent review R2 canonical pada git object `c770b9224b6f830913733819aba1312cacae6cfa` path `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan tujuh blocker R2-01..R2-07 atas evidence range round-2. Pass round-3 tetap docs-only dalam tiga file scoped yang sama. Bagian round-2 yang dinyatakan benar dipertahankan: canonical design path, mode scope `copyforward_archive_cutoff`, penghapusan literal invalid `dataClass`, shape admission direction, controlled contention direction, oracle freeze direction, rollback direction, B8 non-fake-closed, owner dependencies visible, dan status NOT_DISPATCHABLE.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, atau dispatch authorization.

### Closure map blocker R2

| Blocker R2 | Disposition round-3 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R2-01 packaging/execution contradiction dan topology model | **PARTIAL at round-3 — dikoreksi round-4, lihat §7E** | Lane mission tidak lagi menyebut `delta closeout simulation`; closeout adalah recompute actual dari `S_final`. `rehearsalRun` diamend menjadi umbrella multi-track dengan `pristineCopyId` sebagai source intake identity; tidak ada top-level `copyId` generik. Pure track wajib `S_pre.contentDigest == S_final.contentDigest` plus `ws04-pure-nowrite-proof.v1`; controlled track wajib conditional-required rules mengikat `derivedFromCopyId`, `cloneBaseDigest == S_pre.contentDigest`, clone derivation proof, pre-mutation equality proof sebelum controlled write pertama, mutation window, controlled write ledger, dan lifecycle claim proof. | Machine validator/harness dan actual execution belum ada. |
| R2-02 taxonomy propagation | **CLOSED-CONTRACT** | `migrationMode`, `copyRole`, `mutationOverlay`, `trackClass`, `trackId`, `admissibilityClass`, dan `contentionProfileId` sekarang dipropagasikan ke run-manifest artifact inventory, measurement template §8.3 dengan nullability exact, failure/evidence rows, shape admission logical shape, rollback oracle, dan contention profile/rows sesuai applicability. | Canonical registry encoding/nullability tetap upstream B8. |
| R2-03 deterministic replay logical proof | **CLOSED-CONTRACT** | `ws04-deterministic-replay-proof.v1` sekarang mempunyai logical minimum: input bundle refs+digests, distinct execution process identity, clean workspace digest/proof, environment fingerprint, per-stage input/output refs+digests, pairwise comparisons, canonicalization profile digest, whitelist application proof refs, full end-to-end repeat linkage, machine-readable mismatch taxonomy/disposition, dan independent verifier identity/result. Wording lama yang duplikatif dirapatkan menjadi reference ke logical minimum. | Executable repeat harness dan upstream machine schema belum ada. |
| R2-04 kill/resume matrix exact windows | **PARTIAL at round-3 — dikoreksi round-4, lihat §7E** | Matrix sekarang mempunyai stable IDs per window. `WS04-KR-CF-07` dipecah menjadi `PRE/DURING/POST`; CF-FIN-REC windows `WS04-KR-FIN-01..05`; EM7+ windows `WS04-KR-EM7-W01..W12`, dengan row identity `(stageId, stableWindowId)` per applicable stage. Wording owner-reducible dihapus; owner/operator hanya dapat menambah, tidak mengurangi atau menggabungkan row minimum. | Fault-injection harness/validator belum ada. |
| R2-05 contention/ledger integration | **PARTIAL at round-3 — dikoreksi round-4, lihat §7E** | Controlled-contention writes didefinisikan sebagai controlled mutations pada controlled clone, wajib masuk `ws04-controlled-write-ledger.v1`, dan dibedakan `writeClass` `cf-mut-drill` / `contention-load` / `operator-injected`. Relasi exact ke mutation window dan `S_final` ditetapkan; write setelah `S_final` meng-invalidate snapshot untuk closeout. `ownerOrProgramApprovalRef` mandatory karena harness menulis controlled clone berbasis production-copy rows. | Contention executable harness dan approval aktual belum ada. |
| R2-06 B8 boundary exact | **BLOCKED-UPSTREAM — boundary dikoreksi, tidak fake-closed** | §5.4 sekarang memisahkan output artifacts WS-04 dari input artifacts owner-frozen/upstream. Inventory output mencakup controlled write ledger, clone derivation proof, pre-mutation equality proof, lifecycle claim proof, pure no-write proof, production-copy profile, custody/destruction/owner packet. Input boundary mencakup expected production shape reference, production operations/rate basis, frozen smoke package, owner-declared report coverage, owner decisions/chain scope, dan scale refs. Logical names tetap dependency inventory, bukan shadow schema/registry authority. | Tetap blocked pada canonical registry/schema/validator/golden vectors/ADV upstream; WS-04 tetap NOT_DISPATCHABLE sebagai machine-verifiable readiness rehearsal. |
| R2-07 rollback oracle reverse-merge proof | **PARTIAL at round-3 — dikoreksi round-4, lihat §7E** | Pada round-3, `ws04-rollback-restore-oracle.v1` memperoleh reverse-merge scan proof singular (scan input/output digest, ledger/quarantine reconciliation refs, verifier identity/result, machine-readable no-reverse-merge invariant, copy/track taxonomy tags); struktur current adalah `reverseMergeScanProofs[]` per-scope, lihat §7E/§7F. | Frozen smoke package owner-approved dan rollback executable harness belum ada. |

### Batas round-3

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` yang dilaporkan lane.

## 7E. Remediation independent review R3 round-4 — 2026-12

Input pass ini adalah independent review R3 canonical pada git object `f66f3ed542384600ea75272da914368bbc97956d` path `docs/reviews/ws04-remediation-r3-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan empat blocker R3-01..R3-04 atas evidence range round-3. Review itu menilai R2-02 dan R2-03 **CLOSED-CONTRACT at docs level subject to B8/harness**, dan mengonfirmasi R2-06 tetap **BLOCKED-UPSTREAM** dengan boundary inventory yang improved. Pass round-4 tetap docs-only dalam tiga file scoped yang sama dan tidak memberi implementation/dispatch authorization.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R3

| Blocker R3 | Disposition round-4 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R3-01 topology proof artifacts black-box | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Design §5.1A sekarang mendefinisikan logical minimum field-level untuk `ws04-pure-nowrite-proof.v1`, `ws04-clone-derivation-proof.v1`, `ws04-premutation-equality-proof.v1`, `ws04-lifecycle-claim-proof.v1`, dan `ws04-controlled-write-ledger.v1`: proof/run/candidate/copy/track refs, snapshot/digest refs, canonical comparison/digest profiles, method/evidence refs, event ordering, verifier identity/result, mismatch/violation taxonomy, dan fail-closed semantics. Artifact-role producers diperkuat dengan independent verifier. | Canonical machine schema/validator/golden vectors tetap upstream B8; executable harness/verifier belum ada. |
| R3-02 controlled-write ledger completeness/self-attestation | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Ledger logical minimum sekarang memuat ordered entries, closed-world `writeClass` enum untuk revisi ini, canonical entry/count/digest totals, first/last ordering proof, drain/quiesce refs, `S_final` linkage, independent capture refs (`write-watch`/`cdc`/`journal`/`state-delta` atau equivalence yang diamend), reconciliation count/digest equality, missing/extra/misclassified taxonomy, unknown-write scan/no-unledgered-write invariant, independent verifier result, dan fail-closed rejection. Harness/witness self-attestation dinyatakan tidak cukup. | Independent capture/reconciliation implementation dan validator belum ada. |
| R3-03 stableTestId/stage/window encoding ambiguity | **CLOSED-CONTRACT at docs level** | Satu encoding exact dipilih: CF/FIN rows memakai `stableTestId` id katalog dan `stableWindowId=null`; EM7 rows memakai `stableWindowId` id katalog, `stageId` registry-safe, dan `stableTestId` deterministic composite exact `WS04-KR-EM7:<stageId>:<stableWindowId>`. `rowId` matrix-local unique instance identity; `attemptOrdinal=1` mandatory, repetisi extra `>1`. Negative validator expectations logical contract ditetapkan. | Executable matrix harness/validator belum ada. |
| R3-04 rollback heterogeneous scope binding | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Rollback oracle memakai model multi-scope rows dalam satu composite oracle: `scopeBindings[]`, semantic equality proofs, post-cutover ledgers, reverse-merge scan proofs, rollback phases, dan smoke suites semuanya membawa `scopeId` plus `copyId/copyRole/mutationOverlay/trackClass/trackId` sendiri. Copy/track tags tidak lagi diwarisi dari top-level tunggal. | Frozen smoke package, rollback harness, dan machine validator belum ada. |

### Disposition ulang blocker R2 setelah round-4

| Blocker R2 | Disposition round-4 | Catatan exact |
|---|---|---|
| R2-01 topology/copy lifecycle | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Topology model round-3 ditambah logical proof artifacts round-4, tetapi relational proof topology masih partial sampai round-5. |
| R2-02 taxonomy propagation | **CLOSED-CONTRACT at docs level, subject to B8** | Tidak diregresikan; taxonomy rollback kini per-scope. |
| R2-03 deterministic replay | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Tidak diregresikan. |
| R2-04 kill/resume matrix | **CLOSED-CONTRACT at docs level, subject to harness** | Stable windows round-3 ditambah exact encoding round-4. |
| R2-05 contention/ledger integration | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Window/ledger integration round-3 ditambah independent completeness direction round-4, tetapi separation-of-duties/coverage masih partial sampai round-5. |
| R2-06 B8 machine artifacts | **BLOCKED-UPSTREAM — tidak fake-closed** | Boundary inventory dipertahankan exact untuk refs current; canonical registry/schema/validator/golden vectors tetap upstream blocked. |
| R2-07 rollback oracle | **PARTIAL at round-4 per independent review R4 — dikoreksi round-5, lihat §7F** | Reverse-merge proof round-3 ditambah multi-scope direction round-4, tetapi copy identity/cardinality/legality masih partial sampai round-5. |

### Batas round-4 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` yang dilaporkan lane. Independent re-review round-4 dapat menilai ulang R2-01/R2-04/R2-05/R2-07 terhadap logical contracts baru; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7F. Remediation independent review R4 round-5 — 2026-12

Input pass ini adalah independent review R4 canonical pada git object `3f90f197c4023938ec68ac5e6a986bfab795bcd0` path `docs/reviews/ws04-remediation-r4-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan tiga blocker R4-01..R4-03 atas evidence range round-4. Review itu menilai R3-03 **CLOSED-CONTRACT** (encoding EM7 exact — dipertahankan, tidak diregresikan) dan menetapkan R3-01/R3-02/R3-04 tetap partial sebagai R4-01/R4-02/R4-03. Pass round-5 tetap docs-only dalam tiga file scoped yang sama, dengan checkpoint commit terpisah per blocker sesuai required correction order review: R4-01 dahulu sebagai fondasi, kemudian R4-02, kemudian R4-03.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R4

| Blocker R4 | Disposition round-5 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R4-01 proof artifacts tidak machine-constructible penuh | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Design §5.1A.1 sekarang memuat invariant matrix lintas kelima proof artifacts: relational/digest equality rows exact per artifact, continuous interval coverage dengan `coverageEvidence[]`/`intervalBinding` dan exactly-one `whole-copy-content` row requirement, comparison/event cardinality minimum, conditional nullability exact per `claimClass` (interim vs final lifecycle artifact, null first-write binding), plus negative validator expectations logical contract untuk digest-chain mismatch, coverage gap/subinterval, fieldClass di luar enum, cardinality/order violation, dan interim-as-final misuse. | Canonical machine schema/validator/golden vectors tetap upstream B8; executable harness belum ada. |
| R4-02 ledger independence/capture-scan coverage tidak third-party machine-checkable | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Ledger sekarang memuat `participants` dan `separationOfDuties` machine-checkable: identity resolution wajib, ledger-side vs independent-side pairwise distinct, independent-side pairwise distinct, overlap hanya sah lewat owner-frozen versioned pre-run exception dengan exact pair enumeration. Capture/scan memakai scope object exact: same-copy `copyId`/`trackId`, full mutation surface digest, drain/`S_final` linkage, coverage equality result, dan continuity no-gap proof. Capture window equality exact dengan mutation window; scan window adalah superset — mencakup mutation window + drain sampai `S_final` (inequality, bukan equality); subwindow/subscope invalid. `captureMethodAmendmentRef` mandatory iff `equivalent-amended`, null selainnya. Closed-world `writeClass` exhaustive diharmoniskan di §8.1A. Self-attestation eksplisit invalid. | Independent capture/scan implementation, registry/amendment authority, validator belum ada. |
| R4-03 rollback scope binding tidak exact | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Rollback oracle sekarang memakai copy identity roles explicit: `sourceCopyId`/`executionCopyId`/`restoredTargetCopyId` per role — tidak ada `copyId` generik. `scopeId` unik per oracle, `(operationClass, scopeDiscriminator)` unik, discriminator wajib non-null registry-safe. Nested-row tuple `(executionCopyId, copyRole, mutationOverlay, trackClass, trackId)` wajib byte-equal dengan scope binding (equality-mandatory, termasuk null==null). Operation-class legality/nullability matrix exact: hanya `post-cutover-restore-only-drill` yang track-bound controlled-churn; restore/backup/smoke/pre-cutover scopes track-null dengan copyRole/overlay consistency lintas copyTopology. Cardinality matrix per scope exact: post-cutover drill exactly 1 scope dengan exactly 1 semantic equality + 1 ledger + 1 reverse-merge scan row; semantic equality exactly 1 per restore scope; smoke exactly 1 per smoke scope; rollback phases per rollback scopes. Negative validator expectations delapan item ditetapkan. | Frozen smoke package, rollback harness, machine validator belum ada. |

### Disposition ulang blocker R2/R3 setelah round-5

| Item | Disposition round-5 | Catatan exact |
|---|---|---|
| R2-01 / R3-01 / R4-01 proof topology chain | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Invariant matrix round-5 ada tetapi profile compatibility/conditional nullability/endpoint relation/batch coverage masih partial sampai round-6. |
| R2-02 taxonomy propagation | **CLOSED-CONTRACT at docs level, subject to B8** | Tidak diregresikan; taxonomy rollback kini copy-identity/tuple-equality exact per scope. |
| R2-03 deterministic replay | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Tidak diregresikan. |
| R2-04 / R3-03 kill-resume matrix encoding | **CLOSED-CONTRACT at docs level, subject to harness** | R3-03 CLOSED-CONTRACT per review R4; encoding EM7/CF/FIN exact tidak disentuh round-5. |
| R2-05 / R3-02 / R4-02 ledger integration/completeness chain | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Separation direction round-5 ada tetapi reconciliation relational joins dan substrate-level independence masih partial sampai round-6. |
| R2-06 B8 machine artifacts | **BLOCKED-UPSTREAM — tidak fake-closed** | Boundary inventory dipertahankan exact; canonical registry/schema/validator/golden vectors tetap upstream blocked. |
| R2-07 / R3-04 / R4-03 rollback oracle chain | **PARTIAL at round-5 per independent review R5 — dikoreksi round-6, lihat §7G** | Copy identity roles round-5 ada tetapi taxonomy masih satu tuple ambigu, pre-cutover binding, restore completion encoding, dan phaseClass cardinality masih partial sampai round-6. |

### Checkpoint commits round-5

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R4-01 proof invariants | `a6b529dd2b0bc15631e6197b7d750e4178df87a2` |
| 2 | R4-02 ledger independence | `00da6ccfa414948c1a2bda9cf29b3f8da5eb4c15` |
| 3 | R4-03 rollback scope identity | `477f82ee8ffb93f3387232611f93773b6f627f6d` |
| 4 | propagasi + koreksi overclaim kontrak | `3d1b8f53e0ac919768914d02ecfeac565922b0eb` — dicatat retrospective pada round-6; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-5 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Koreksi overclaim dilakukan pada closure map round-4 (§7E) yang sebelumnya menandai R3-01/R3-02/R3-04 dan R2-01/R2-05/R2-07 closed padahal independent review R4 menilainya partial; disposition historis round-4 dikoreksi apa adanya. Independent re-review round-5 dapat menilai ulang R4-01/R4-02/R4-03 terhadap logical contracts baru; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7G. Remediation independent review R5 round-6 — 2026-12

Input pass ini adalah independent review R5 canonical pada git object `8da7256bbf32ce95c2001a91893e861901b23a98` path `docs/reviews/ws04-remediation-r5-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan tiga blocker R5-01..R5-03 atas evidence range round-5 (`e63e116..3d1b8f5`). Review itu menilai R3-03 tetap **CLOSED-CONTRACT** (tidak regressed — dipertahankan) dan menetapkan R4-01/R4-02/R4-03 tetap partial sebagai R5-01/R5-02/R5-03. Pass round-6 tetap docs-only dalam tiga file scoped yang sama, dengan checkpoint commit terpisah per blocker sesuai required correction order review §6: R5-01 dahulu, kemudian R5-02, kemudian R5-03, lalu editorial/propagasi.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R5

| Blocker R5 | Disposition round-6 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R5-01 proof artifacts machine-exactness critical incomplete | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | §5.1A.1-A0 profile compatibility invariant: canonical digest/comparison profile refs wajib byte-equal lintas kelima artifact dan manifest; deviasi hanya lewat owner-frozen compatibility registry amendment versioned pre-run. Conditional nullability exact per matrix D: `mismatchRef` required-on-fail/forbidden-on-pass; `rowCountEqualityResult` required untuk `whole-copy`/`table-inventory`, null untuk `schema-migration-state`; `stateDigestRef` required hanya pada capture events dengan join ke stateRefs; `ledgerEntryRefs[]` non-empty hanya pada batch events. Batch-to-ledger exactly-once machine-checkable: refs resolve ke ledger entryIds same track/copy, union multiset equality exact tanpa missing/extra/duplikat. `endpointDigestRelation` machine-computed deskriptif — net-zero writes legal, endpoint relation bukan pass/fail proxy. Negative validator expectations diperluas (10)-(13). | Canonical machine schema/validator/golden vectors tetap upstream B8; executable harness belum ada. |
| R5-02 ledger independence identity-label self-attestation + reconciliation joins hilang | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | Reconciliation relational joins exact: `expectedCount==entryTotals.entryCount`, `actualCount==capturedWriteCount`, kedua canonical digests byte-equal source fields; verifier recompute wajib, reported equality tidak menggantikan recomputability. Substrate-level independence machine-checkable: `substrateIdentities` per instrumentation (implementation fingerprint digest, instance identity, host/service ref, lineage proof refs) plus `substrateSeparation` — instance sharing invalid absolute tanpa pengecualian, same implementation fingerprint invalid kecuali owner-frozen substrate exception dengan exact pair enumeration + independent verification method ref, capture/scan tidak boleh lineage turunan harness. Attack same-instrumentation-different-labels tertutup machine. | Independent capture/scan implementation, registry/amendment authority, validator belum ada. |
| R5-03 rollback taxonomy role/restored binding/phase coverage tidak machine-exact | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | Taxonomy per-role: `sourceTaxonomy`/`executionTaxonomy`/`restoredTargetTaxonomy` terpisah, tidak ada satu tuple ambigu; nested-row tuple equality terbind `executionTaxonomy` semata. Enrollment-binding invariant: copy enrolled byte-equal enrollment manifest; restored target track-null dengan copyRole/overlay faithful-restore equal source. Pre-cutover rollback: execution copy wajib resolve shadow/rehearsal target enrollment pure track machine-verified, bukan hardcoded pristine/none. Restore completion machine-encoded: `executionCopyId == restoredTargetCopyId` unconditional untuk restore scopes dengan `restoreCompletion.completionState=completed` + inventory registration proof; tidak ada temporal prose. `rollbackPhases` membawa `phaseClass` closed enum (stop/discard/quarantine/restore/verify/writer-reopen-decision) dengan cardinality exact per operationClass: pre-cutover >=1 stop+discard+quarantine; post-cutover drill >=1 stop+quarantine+restore+verify; forbidden classes per scope; phase rows forbidden pada non-rollback scopes. Negative validator expectations diperluas (9)-(13). | Frozen smoke package, rollback harness, machine validator belum ada. |

### Disposition ulang blocker R2/R3/R4 setelah round-6

| Item | Disposition round-6 | Catatan exact |
|---|---|---|
| R2-01 / R3-01 / R4-01 / R5-01 proof topology chain | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | Profile compatibility, conditional nullability, endpoint relation, batch exactly-once round-6 melengkapi invariant matrix round-5. |
| R2-02 taxonomy propagation | **CLOSED-CONTRACT at docs level, subject to B8** | Tidak diregresikan; taxonomy rollback kini per-role enrollment-bound. |
| R2-03 deterministic replay | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Tidak diregresikan. |
| R2-04 / R3-03 kill-resume matrix encoding | **CLOSED-CONTRACT at docs level, subject to harness** | R3-03 CLOSED-CONTRACT per review R4/R5; encoding tidak disentuh round-6. |
| R2-05 / R3-02 / R4-02 / R5-02 ledger chain | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | Relational joins + substrate independence round-6 melengkapi separation/scope/continuity round-5. |
| R2-06 B8 machine artifacts | **BLOCKED-UPSTREAM — tidak fake-closed** | Boundary inventory dipertahankan exact; canonical registry/schema/validator/golden vectors tetap upstream blocked. |
| R2-07 / R3-04 / R4-03 / R5-03 rollback oracle chain | **PARTIAL at round-6 per independent review R6 — dikoreksi round-7, lihat §7H** | Per-role taxonomy, enrollment binding, restore completion encoding, phaseClass cardinality round-6 melengkapi copy identity roles round-5. |

### Checkpoint commits round-6

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R5-01 proof exactness | `3d8677a5eddb08c459232c97e19726a83b54b69a` |
| 2 | R5-02 substrate independence | `e6e4d0c287f8a778fc21d0e5a530b5f2baecb024` |
| 3 | R5-03 rollback per-role taxonomy | `4dea8ce082286322a2b6462c864b4c6cce4a697f` |
| 4 | editorial + propagasi + koreksi overclaim | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-6 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Koreksi editorial dilakukan: scan-window superset versus capture equality diperjelas pada ringkasan round-5; checkpoint table round-5 row-4 dilabeli retrospective explicit. Koreksi overclaim dilakukan pada closure map round-5 (§7F) yang menandai R4-01/02/03 closed-menunggu-review padahal independent review R5 menilainya partial. Independent re-review round-6 dapat menilai ulang R5-01/R5-02/R5-03 terhadap logical contracts baru; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7H. Remediation independent review R6 round-7 — 2026-12

Input pass ini adalah independent review R6 atas evidence range round-6 (`3d1b8f5..82643f9`), verdict **NEEDS-CHANGES**: relational joins/substrate identity/rollback taxonomy/phaseClass dinilai perbaikan substantif, tetapi ketiga blocker round-5 tetap partial machine-exact sebagai R6-01/R6-02/R6-03. R3-03 tetap **CLOSED-CONTRACT** tidak regressed. Pass round-7 tetap docs-only dalam tiga file scoped yang sama, checkpoint commit terpisah per blocker: R6-01, R6-02, R6-03, lalu propagasi.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R6

| Blocker R6 | Disposition round-7 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R6-01 A0 profile compatibility vacuous/non-constructible + ledgerEntryRefs nullability edge | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | Schema diamend explicit: `canonicalDigestProfileRef` ditambahkan ke controlled-write ledger dan lifecycle claim proof; `canonicalDigestProfileRef`/`canonicalComparisonProfileRef` ditambahkan ke setiap row `copyTopology.tracks[]` run manifest — invariant A0 kini constructible atas fields yang benar-benar ada, dengan byte-equality lintas artifact/manifest exact. `ledgerEntryRefs[]` diubah menjadi non-optional field dengan null explicit pada non-batch events sesuai nullability global — absent tanpa null invalid. Negative validator expectation diperluas untuk profile field absent/non-explicit. | Canonical machine schema/validator/golden vectors tetap upstream B8; executable harness belum ada. |
| R6-02 scanProducer di luar participants + substrate resolution/recompute tidak machine-decidable | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | `scanProducerIdentity` masuk `participants` dengan equality join ke `unknownWriteScan.scanProducerIdentity` dan independent-side membership pada separation matrix (empat independent roles pairwise distinct). Substrate resolution machine-decidable: `fingerprintResolutionRef` resolve ke registered build/package entry, `instanceIdentity` resolve ke `(hostOrServiceRef, osProcessOrServiceId)` dengan `instanceObservationEvidenceRefs[]`; dua instance labels yang resolve ke pair sama invalid — attack same-instrumentation-dua-machine-labels tertutup evidence-based, bukan kepercayaan label. `verifierRecomputeResult` wajib pass atas process-tree/service-inventory/fingerprint recomputation evidence; reported results tidak self-attesting. Negative expectations diperluas (i)/(j). | Independent capture/scan implementation, registry/amendment authority, validator belum ada. |
| R6-03 pre-cutover binding + taxonomy track-null reconciliation + restoredTargetInventoryRef nullability | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | `copyTopology.rehearsalTargetCopyId` ditambahkan ke run manifest sebagai shadow/rehearsal target identity explicit. Pre-cutover rollback: executionCopyId wajib byte-equal `rehearsalTargetCopyId` (machine-decidable, bukan resolution prose), sourceCopyId wajib byte-equal `pristineCopyId` top-level manifest, evidence refs wajib membuktikan source authority tidak ditulis selama drill. Legal-combination global di-scope exact: kombinasi (a)/(b) untuk measurement-track evidence; kombinasi (c) operational non-measurement scope taxonomy legal exact dengan trackClass/trackId null berpasangan dan copyRole/overlay provenance pair — rekonsiliasi rollback track-null terhadap global rule. `restoredTargetInventoryRef` conditional nullability dikembalikan exact: non-null IFF restore scope, null selainnya. Smoke scope binding dikonsistensikan ke `rehearsalTargetCopyId`. Negative expectations diperluas (13)-(16). | Frozen smoke package, rollback harness, machine validator belum ada. |

### Disposition ulang chains setelah round-7

| Item | Disposition round-7 | Catatan exact |
|---|---|---|
| R2-01/R3-01/R4-01/R5-01/R6-01 proof topology chain | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | Profile fields kini ada explicit pada seluruh artifact/manifest rows yang dirujuk invariant; batch edge nullability consistent dengan global null-explicit contract. |
| R2-02 taxonomy propagation | **CLOSED-CONTRACT at docs level, subject to B8** | Tidak diregresikan; legal-combination global kini di-scope exact dengan kombinasi (c) operational. |
| R2-03 deterministic replay | **CLOSED-CONTRACT at docs level, subject to B8/harness** | Tidak diregresikan. |
| R2-04 / R3-03 kill-resume matrix encoding | **CLOSED-CONTRACT at docs level, subject to harness** | R3-03 CLOSED-CONTRACT; encoding tidak disentuh round-7. |
| R2-05/R3-02/R4-02/R5-02/R6-02 ledger chain | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | Scan producer masuk matrix penuh; substrate evidence-resolution machine-decidable melengkapi substrate fields round-6. |
| R2-06 B8 machine artifacts | **BLOCKED-UPSTREAM — tidak fake-closed** | Boundary inventory dipertahankan exact; canonical registry/schema/validator/golden vectors tetap upstream blocked. |
| R2-07/R3-04/R4-03/R5-03/R6-03 rollback oracle chain | **PARTIAL at round-7 per independent review R7 — dikoreksi round-8** | Shadow-target/source-authority byte-equal machine binding, kombinasi (c) reconciliation, inventory-ref nullability round-7 melengkapi per-role taxonomy round-6. |

### Checkpoint commits round-7

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R6-01 profile fields constructible | `58dfdca02e5c9bf45f8f0d104d32ace54dc52c6e` |
| 2 | R6-02 substrate resolution | `607d7e7ae55adbd0364fe2d74bb83ef58b2305bc` |
| 3 | R6-03 rollback machine binding | `d288a0934961b47c22df0bff1d1f5bbd54c448d3` |
| 4 | propagasi + koreksi overclaim | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-7 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Koreksi overclaim dilakukan pada closure map round-6 (§7G) yang menandai R5-01/02/03 closed-menunggu-review padahal independent review R6 menilainya tetap partial. Independent re-review round-7 dapat menilai ulang R6-01/R6-02/R6-03 terhadap logical contracts baru; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7I. Remediation independent review R7 round-8 — 2026-12

Input pass ini adalah independent review R7 atas evidence range round-7 (`82643f9..1d98fb5`), canonical pada keeper path `docs/reviews/ws04-remediation-r7-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan empat blocker hasil mechanical construction test: R7-01 (A0 non-constructible — premutation proof tidak membawa `canonicalDigestProfileRef`), R7-02 (producer tidak terbind ke instrumentation, observation window/granularity tanpa operands machine, owner substrate exception belum machine-checkable), R7-03 (`rehearsalTargetCopyId` belum reality-bound + negative expectation (14) bertabrakan matrix), R7-04 (closure map §7H overclaim). R3-03 tetap **CLOSED-CONTRACT** tidak regressed. Pass round-8 tetap docs-only dalam tiga file scoped yang sama, checkpoint commit terpisah per blocker.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R7

| Blocker R7 | Disposition round-8 | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R7-01 A0 non-constructible — premutation proof tanpa `canonicalDigestProfileRef` | **CLOSED-CONTRACT at docs level, subject to B8/harness — menunggu independent re-review round-8** | Model (a) dipilih exact: `canonicalDigestProfileRef` ditambahkan required pada `ws04-premutation-equality-proof.v1`; relasi machine digest-vs-comparison profile dinyatakan — digest operands `baseContentDigest`/`spreContentDigest` adalah canonical content digests under digest profile, row-level comparison semantics under comparison profile, comparison profile tidak menggantikan digest profile; matrix A premutation row kini join byte-equal kedua profile refs ke `tracks[]`. Schema/invariant/negative validator menyebut field set sama — satu authority constructible end-to-end. | Canonical machine schema/validator/golden vectors tetap upstream B8. |
| R7-02 producer-instrumentation binding + canonical granularity + exception machine object | **PARTIAL at round-8 per independent review R8 — dikoreksi round-9** | `producerInstrumentationBindings` causal machine binding: capture/scan producer byte-equal participants, instrumentation instance byte-equal substrate rows, `producerAttestationRef` content-bound exact ke canonical digest output artifact dengan witness independent dan `bindingVerificationResult` pass. Canonical instance key per `instrumentationClass`: service restart-stable `(hostCanonicalForm, serviceCanonicalName)`, process `(hostCanonicalForm, osProcessOrServiceId, processStartToken, bootOrSessionId)` dengan observation window operands exact — pair-identical dan restart/relabel attack variants tertutup, PID reuse tertolak. Owner substrate exception menjadi artifact object machine-checkable: pair-set multiset-equal overlap aktual no missing/no extra, method ref resolve, execution evidence, result pass. Negative expectations (k)/(l). | Independent capture/scan implementation, attestation witness infrastructure, validator belum ada. |
| R7-03 rehearsalTarget reality binding + kombinasi (c) reconciliation + null-explicit notation | **PARTIAL at round-8 per independent review R8 — dikoreksi round-9** | `copyTopology` membawa `rehearsalTargetInventoryRef`/`rehearsalTargetRegistrationProofRef`/`copyForwardOutputCopyIdRef`; invariant reality binding machine exact: `rehearsalTargetCopyId` wajib resolve WS-00 inventory authority entry content-bound dan byte-equal output copy identity copy-forward final evidence — self-declare invalid. Negative expectation (14) di-scope exact: track-null mandatory hanya operational non-measurement, dengan dua pengecualian legality matrix explicit (post-cutover drill track-bound, enrolled-source byte-equal) — tidak lagi bertabrakan matrix. `restoredTargetInventoryRef` notation diharmonisasi null-explicit seperti `ledgerEntryRefs[]`. Negative expectation (17). | WS-00 inventory authority closure, frozen smoke package, validator belum ada. |
| R7-04 closure map 7H overclaim | **PARTIAL at round-8 per independent review R8 — dikoreksi round-9** | Disposition R6-01/02/03 dan ketiga chain pada §7H dikoreksi menjadi PARTIAL at round-7 per independent review R7; historiografi §7H dipertahankan, tidak ditulis ulang seolah closure round-7 valid. §7I ini mencatat status round-8 honest: closure substantif hanya dapat dikonfirmasi independent re-review round-8. | Independent re-review round-8. |

### Checkpoint commits round-8

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R7-01 premutation profile field | `138fc854d7d6dc9ae5cdfe8a7f9051634c95258e` |
| 2 | R7-02 producer-instrumentation binding | `d8be79a20a899ecabfefd4603ced8fa41e20cea5` |
| 3 | R7-03 rehearsal target reality binding | `0161fb040501534ab990f9b29da8365c7758c210` |
| 4 | propagasi + koreksi overclaim 7H + 7I | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-8 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-8 dapat menilai ulang R7-01/R7-02/R7-03 terhadap logical contracts baru; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7J. Remediation independent review R8 round-9 — 2026-12

Input pass ini adalah independent review R8 atas evidence range round-8 (`1d98fb5..ae98e87`), canonical pada keeper path `docs/reviews/ws04-remediation-r8-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan lima blocker: R8-01 (causal attestation non-constructible/circular), R8-02 (substrate operand authority ganda/tidak total), R8-03 (reality join non-constructible terhadap upstream bytes/inventory), R8-04 (negative (14) ambiguous untuk post-cutover enrolled source), R8-05 (closure map §7I overclaim). Reviewer mengonfirmasi **R7-01 CLOSED-CONTRACT at docs level, subject to B8/harness** — tidak disentuh round-9. R3-03 tetap **CLOSED-CONTRACT** tidak regressed. Pass round-9 tetap docs-only dalam tiga file scoped yang sama, checkpoint commit terpisah per blocker.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R8 — honest labeling standard baru

Mengikuti koreksi reviewer R8-05, disposition di bawah **tidak** menandai CLOSED-CONTRACT hanya karena logical direction benar; mechanical construction confirmation hanya dapat dinyatakan independent re-review round-9.

| Blocker R8 | Disposition round-9 honest | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R8-01 causal attestation non-constructible/circular | **PARTIAL at round-9 per independent review R9 — dikoreksi round-10** | Output digest operand exact: `outputArtifactDigestValue` nilai byte-equal `independentCapture.capturedCanonicalDigest` / `unknownWriteScan.scanOutputDigest` — bukan object reference. Attestation logical minimum `ws04-producer-attestation.v1`: issuer provenance byte-equal producer, canonical instance key/window copy, proof-of-production machine-readable (signed creation log/process-witness transcript), attestation digest recomputable. Witness independence machine-defined: resolve registry, distinct dari ledger-side identities dan producer, signature atas attestation digest. Verifier non-self-report: identity/method/evidence independent dengan recompute pass. Negative (k) operand exact. | Attestation/witness infrastructure, registry, validator belum ada. |
| R8-02 substrate operand authority ganda/tidak total | **REMEDIATED at docs level — BELUM diklaim CLOSED-CONTRACT; mechanical construction confirmation hanya independent re-review round-9** | Satu authority canonical: inventory host/service identifier non-canonical dinyatakan input yang wajib dinormalisasi exact ke `hostCanonicalForm`/`serviceCanonicalName`/`osProcessOrServiceId`; equality hanya pada canonical operands — vocabulary lama retired dari invariant/negative/lane. `instrumentationClass` closed enum exact `service \| process` — nilai lain/absent/unknown invalid, equality formula total. Nested path exact `observationWindow.observationStartUtc`/`observationWindow.observationEndUtc`. Schema/invariant/negative/lane harmonis. | Inventory normalization implementation, validator belum ada. |
| R8-03 reality join non-constructible terhadap upstream | **UPSTREAM-PARTIAL, adapter PARTIAL at round-9 per independent review R9 — dikoreksi round-10** | Adapter artifact logical minimum `ws04-rehearsal-target-registration.v1` content-bound ke evidence yang benar-benar ada: `copyForwardFinalEvidenceDigest` recompute-target atas artifact final evidence aktual, `targetPathIdentity`/`targetSha256` byte-equal upstream fields, `inventoryRowCanonicalRepr` + `inventoryRowContentDigest`, `adapterCanonicalDigest` digest formula exact recomputable. [KOREKSI ROUND-11 HISTORIOGRAFI: teks round-9/round-10 row ini sebelumnya menyebut positive `finalManifestDigest` — operand itu BUKAN operand upstream aktual dan sudah SUPERSEDED oleh §7K/`manifestPayloadSha256` sebagai operand canonical tunggal; mention dihapus dari teks ini agar tidak ada vocabulary divergence positive, penghapusan dicatat explicit di sini alih-alih rewrite silent.] Upstream requirements exact didokumentasikan pada design §5.4: **U1** canonical machine-readable inventory row/registration proof schema; **U2** copy-forward final evidence memuat output copy inventory identity — keduanya BLOCKED-UPSTREAM. Negative (17) diperbarui operand adapter exact + larangan klaim closure tanpa U1/U2. | U1/U2 upstream closure, WS-00 inventory authority, validator belum ada. |
| R8-04 negative (14) ambiguous post-cutover enrolled source | **REMEDIATED at docs level — BELUM diklaim CLOSED-CONTRACT; mechanical construction confirmation hanya independent re-review round-9** | Model enrolled-source dipilih exact: matrix cell post-cutover source menyatakan source copy adalah controlled clone enrolled pada controlled tracks dengan trackClass/trackId byte-equal enrollment (track-non-null legal, bukan kombinasi (c)); negative (14) kini mengecualikan tiga kasus exact termasuk post-cutover sourceTaxonomy enrolled — negative validator/legality matrix/enrollment invariant satu rule sama. | Validator belum ada. |
| R8-05 closure map §7I overclaim | **CLOSED at docs level — koreksi dokumentasi** | Rows R7-02/R7-03/R7-04 pada §7I dikoreksi menjadi PARTIAL at round-8 per independent review R8; historiografi dipertahankan. §7J ini memakai honest labeling standard baru — tidak ada CLOSED-CONTRACT untuk remediation substantif sampai independent re-review mengonfirmasi mechanical construction pass. | Independent re-review round-9. |

### Checkpoint commits round-9

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R8-01 attestation non-circular | `34ed67c927d95b5a3400733d267e97d5cf844739` |
| 2 | R8-02 substrate operands unified | `41f2c5dc1469760825c526d82557f46105d5fcc9` |
| 3 | R8-03 adapter reality binding | `54ee15e5524d3ae6c14d340812f9ddaaae913fad` |
| 4 | R8-04 negative-14 enrolled source | `be96b0829d842eda16bf9a283f6bb719e7973c76` |
| 5 | propagasi + koreksi overclaim 7I + 7J | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-9 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-9 dapat menilai ulang R8-01/R8-02/R8-04 terhadap logical contracts baru dan R8-03 terhadap adapter contract plus upstream-gap documentation; R7-01 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7K. Remediation independent review R9 round-10 — 2026-12

Input pass ini adalah independent review R9 atas evidence range round-9 (`ae98e87..b453fd2`), canonical pada keeper path `docs/reviews/ws04-remediation-r9-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan dua blocker residual: R9-01 (attestation masih circular/ambiguous — verifier authority ganda, witness independence, proof-of-production, binding-level recompute), R9-02 (adapter upstream-partial belum machine-exact/misleading — byte-boundary, operand mapping, inventory repr authority, U1/U2 acceptance, machine state). Reviewer mengonfirmasi **R8-02/R8-04/R8-05 CLOSED** dan output-digest target exact closed — tidak disentuh round-10. R7-01/R3-03 tetap CLOSED-CONTRACT tidak regressed. Pass round-10 tetap docs-only dalam tiga file scoped yang sama, checkpoint commit terpisah per blocker.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R9 — honest labeling

| Blocker R9 | Disposition round-10 honest | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R9-01 attestation circular/ambiguous | **REMEDIATED at docs level — BELUM diklaim CLOSED-CONTRACT; mechanical construction confirmation hanya independent re-review round-10** | Verifier authority TUNGGAL: `attestation.verifierIdentity`/`verifierMethodRef`/`verifierEvidenceRefs[]` byte-equal binding-level equivalents — tidak ada vocabulary divergen; `bindingVerifierRecomputeResult` operand binding-level ditambahkan dan `bindingVerificationResult` wajib byte-equal recompute result (reported boolean tanpa recompute invalid). Witness: multiset equality `witnessEntries[].witnessIdentity` == `attestationWitnessRefs[]`, pairwise independence matrix exact (producer/ledger-side/independent roles/verifier/antar-witness), observation timestamp anti-post-hoc dalam window. Proof-of-production logical minimum: signer identity, canonical signature payload formula exact, algorithm/trust root, production timestamp dalam window — post-hoc transcript tertolak machine. `ws04-producer-attestation.v1` enrolled §5.4.1. | Attestation/witness/trust-root infrastructure, registry, validator belum ada. |
| R9-02 adapter machine-exactness/state | **UPSTREAM-PARTIAL — adapter transcription layer REMEDIATED at docs level — BELUM diklaim CLOSED; end-to-end closure tetap BLOCKED-UPSTREAM pada U1/U2 — tidak fake-bind** | Byte-boundary exact: `copyForwardFinalEvidenceDigest` = canonical digest atas ordered pair (final sealed journal line terseleksi selection-rule exact, external evidence manifest). Operand mapping upstream-exact: `adapter.targetPathIdentity/targetSha256/manifestPayloadSha256 == journalLine` fields — `finalManifestDigest` tanpa mapping dihapus. Dua layer state machine-readable: `bindingState` closed enum `upstream-partial\|closed`; `inventoryRowCanonicalRepr` conditional null exact (non-null IFF U1 land, null + `inventoryRowEvidenceRefs[]` saat absent); rollback-reality evidence machine-incomplete selama state != closed. U1/U2 acceptance contract machine-checkable: named schema/owner/required fieldset/canonicalization/digest formula/copy identity field/byte-binding/positive-negative vectors. Adapter enrolled §5.4.1. Negative (17) menilai machine state, bukan prose claim. | U1/U2 upstream acceptance land, WS-00 inventory authority, validator belum ada. |

### Checkpoint commits round-10

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R9-01 verifier authority unified | `8a043618cc570527382b79d9a1eb166064d81a36` |
| 2 | R9-02 adapter machine-exact partial | `901e48147585449bc4f4f4aff2ec9fabccc84f08` |
| 3 | propagasi + koreksi overclaim 7J + 7K | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-10 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-10 dapat menilai ulang R9-01/R9-02 terhadap logical contracts baru; R7-01/R8-02/R8-04/R8-05 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7L. Remediation independent review R10 round-11 — 2026-12

Input pass ini adalah independent review R10 atas evidence range round-10 (`b453fd2..4a420b0`), canonical pada keeper path `docs/reviews/ws04-remediation-r10-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan tiga blocker: R10-01 (attestation canonical digest/signature payload circular + anti-post-hoc belum exact), R10-02 (adapter byte-boundary/generations/framing/acceptance-evidence/oracle-state belum exact), R10-03 (propagation/closure-map exactness — positive `finalManifestDigest` pada §7J, lane dependency tidak enumerate dua artifact baru). Yang diakui reviewer dan tidak diregresikan: verifier authority equality relation, `bindingVerifierRecomputeResult`, witness direction, `manifestPayloadSha256` operand, `bindingState`, U1/U2 acceptance criteria textual, dua artifact enrolled design. R7-01/R8-02/R8-04/R8-05 tetap CLOSED tidak disentuh. R3-03 tetap CLOSED-CONTRACT tidak regressed.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R10 — honest labeling

| Blocker R10 | Disposition round-11 honest | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R10-01 attestation circular/anti-post-hoc | **REMEDIATED at docs level — BELUM diklaim CLOSED-CONTRACT; mechanical construction confirmation hanya independent re-review round-11** | Unsigned ordered fieldset + exclusion precise (signature/digest/envelope fields dieksklusikan preimage — circularity digest-signature tertutup); multi-witness signing order canonical ascending + append semantics exact; signed payload memuat production/observation timestamp terikat signature; contemporaneity proof machine-readable (trusted timestamp/countersignature atau monotonic hash-chained transcript independent); trust-root independence matrix; verifier recompute input/output exact (method id/transcript digest/result enum/preimage-signature-contemporaneity validation); `canonicalDigestProfileRef` pada attestation byte-equal A0. | Trusted time authority/trust-root infrastructure, registry, validator belum ada. |
| R10-02 adapter machine-exactness/state | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — BELUM diklaim CLOSED; end-to-end tetap BLOCKED-UPSTREAM U1/U2** | Input identity exact: journal content id/path + generation selection (FAILED_CLOSED/DISCARD_REQUIRED/recovery-invalidated tidak eligible, `journalGenerationOrdinal`), sequence/lineSha256 hash-chain validation, manifest selection via `manifestFinalPathIdentity` + byte cross-check sha256(manifest)==manifestPayloadSha256; digest domain-separated/length-prefixed canonical tuple + newline semantics + `canonicalDigestProfileRef`; `u1/u2AcceptanceEvidenceRefs[]` non-null wajib untuk closed (absent proof = tidak boleh closed machine); provisional transcription evidence exact saat U1 absent; oracle fields `realityBindingEvidenceComplete` + failure enum `reality-binding-upstream-partial` machine-readable. | U1/U2 acceptance land, journal upstream stability, validator belum ada. |
| R10-03 propagation/closure-map exactness | **CLOSED at docs level — koreksi dokumentasi/propagation** | Positive `finalManifestDigest` pada §7J dihapus dengan koreksi historiografi explicit superseded (bukan silent rewrite); lane 4c kini enumerate `ws04-producer-attestation.v1`/`ws04-rehearsal-target-registration.v1` pada registry/schema/golden-vector dependency; wording acceptance diturunkan honest: acceptance criteria textual exact, evidence refs/validator upstream belum ada. | Independent re-review round-11. |

### Checkpoint commits round-11

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R10-01 unsigned payload anti-circular | `112eb4192dab3256b46a5089ce33a2639c079533` |
| 2 | R10-02 adapter input identity exact | `06f243157d178be2ef263aff75f0a86aa281ecde` |
| 3 | propagasi + koreksi 7J + 7L | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-11 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-11 dapat menilai ulang R10-01/R10-02/R10-03; R7-01/R8-02/R8-04/R8-05 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7M. Remediation independent review R11 round-12 — HISTORICAL SUPERSEDED BY 7Q — 2026-12

Input pass ini adalah independent review R11 atas evidence range round-11, canonical pada keeper path `docs/reviews/ws04-remediation-r11-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan dua blocker: R11-01 (payload production/witness tidak unified, unsigned preimage over-exclude witness material, contemporaneity proof prose bukan machine object, verifier recompute tidak byte-comparable) dan R11-02 (adapter field schema/digest circularity/framing/generation selection/oracle downgrade non-exact). R10-03 dinilai reviewer **CLOSED narrow at docs level** (§7J superseded + artifact enumeration + no new artifact tokens). Yang diakui reviewer dan dipertahankan: R7-01/R8-02/R8-04 CLOSED-CONTRACT, R8-05 narrow closed, R3-03 encoding, unsigned-digest direction, timestamp direction, adapter upstream-exact direction (`manifestFinalPathIdentity` selection, sha256 byte cross-check, journal hash-chain, operand `manifestPayloadSha256`), honest upstream-partial U1/U2, NOT_DISPATCHABLE boundary, owner threshold separation. Tidak ada closure positif yang diregresikan; positive `finalManifestDigest` tidak dikembalikan.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map blocker R11 — honest labeling

| Blocker R11 | Disposition round-12 honest | Koreksi kontrak exact | Sisa dependency exact |
|---|---|---|---|
| R11-01 attestation unified/contemporaneity/recompute | **REMEDIATED at docs level — BELUM diklaim CLOSED-CONTRACT; mechanical construction confirmation hanya independent re-review round-12** | Unified canonical signature-payload tuple tunggal `(domainSeparator, payloadSchemaVersion, signerIdentity, evidenceEventId, attestationId, runId, instrumentationCanonicalInstanceKey, outputArtifactSchemaId, outputArtifactId, outputArtifactDigestValue, productionOrObservationTimestamp, observationWindow.observationStartUtc, observationWindow.observationEndUtc)` — domain separator ASCII exact per evidence class, superseded semua formula sebelumnya, timestamp terikat posisi tuple exact; unsigned preimage kini membind seluruh non-signature witness/observation content (`witnessIdentity`, `witnessObservationEvidenceRef` + digest observation evidence) dengan exclusion enumerative HANYA signature values/digest field/envelope — attack observation-swap tertutup; contemporaneity proof machine object `ws04-contemporaneity-proof` (token membind digest evidence/attestation/window, atau transcript anchored hash-chain formula exact + checkpoint independent); verifier recompute object shape byte-comparable `(methodId, inputEvidenceRefs[] ordered, transcriptDigest, resultEnum pass\|fail, failureTaxonomyRef)`; negative (k) machine-extended. | Trusted time/trust-root infrastructure, registry, validator belum ada; residue trust pada anchor/authority itu inherent dan kini machine-defined explicit. |
| R11-02 adapter machine-exactness | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — BELUM diklaim CLOSED; end-to-end tetap BLOCKED-UPSTREAM U1/U2 — tidak fake-bind** | Satu ordered field schema tunggal memuat `copyForwardFinalEvidenceRef`/`journalArtifactContentId`/`selectedJournalSequence`/`selectedJournalLineSha256`/`journalGenerationOrdinal`/`manifestFinalPathIdentity`/`canonicalDigestProfileRef`/`u1AcceptanceEvidenceRefs[]`/`u2AcceptanceEvidenceRefs[]` — tidak ada field prose-overlay di luar schema; `adapterCanonicalDigest` exclusion enumerative seperti attestation (tidak circular, membind generation/acceptance evidence); generation derivation machine atas operand upstream aktual (`SEALED_MANIFEST_RENAMED`/`FAILED_CLOSED`/`DISCARD_REQUIRED` — upstream tidak punya generation field, murni journal-derived bukan filesystem-derived, failure selalu evidence-incomplete bukan silent fallback); framing byte-exact `WS04-CF-FINALEV-BIND-V1` + u32be length prefixes + newline excluded + tuple encoding exact; oracle downgrade schema-propagated (`realityBindingEvidenceComplete` + `realityBindingFailureEnum` closed enum `none\|reality-binding-upstream-partial` dalam schema block). | U1/U2 acceptance land, stabilitas struktur journal upstream (derivation mengasumsikan setiap generation diakhiri tepat satu terminal line — pelanggaran membuat evidence-incomplete, bukan silent wrong), validator belum ada. |

### Checkpoint commits round-12

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R11-01 unified payload/contemporaneity machine | `94cfb9a07d719b221fc2b104e1f29843cdccbf9d` |
| 2 | R11-02 adapter machine-exact partial | `1b586d9f798d73f48ee7b6d25c884296d6ee1b7a` |
| 3 | propagasi + §7M | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-12 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-12 dapat menilai ulang R11-01/R11-02; R7-01/R8-02/R8-04/R8-05/R10-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7N. Remediation independent review R12 round-13 — HISTORICAL SUPERSEDED BY 7Q — 2026-12

Input pass ini adalah independent review R12 atas evidence range round-12, canonical pada keeper path `docs/reviews/ws04-remediation-r12-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan dua blocker mechanical (R11-01 PARTIAL enam sub-item; R11-02 UPSTREAM-PARTIAL empat sub-item) plus satu propagation blocker (`ws04-contemporaneity-proof` belum ter-enumerate). Yang diakui reviewer dan dipertahankan: R7-01/R8-02/R8-04 CLOSED-CONTRACT, R8-05 narrow, R3-03, R10-03 narrow (positive `finalManifestDigest` tidak dikembalikan), ordered tuple nomenklatur, unsigned preimage direction, adapter field consolidation, framing byte-exact `copyForwardFinalEvidenceDigest`, oracle downgrade fields, honest U1/U2 BLOCKED-UPSTREAM, NOT_DISPATCHABLE boundary. Tidak ada closure positif yang diregresikan.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map sub-item mechanical round-13 — honest per sub-item, bukan per-klaim

| Sub-item | Disposition round-13 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R11-01(a) byte encoding/framing tuple | **REMEDIATED at docs level — konfirmasi hanya independent re-review round-13** | Shared profile `ws04-canonical-tuple-encoding-v1`: preimage = domain ASCII + u32be length prefix + canonical value bytes per field ordered; canonical value encoding exact (RFC3339 UTC canonical no fractional/no non-Z, refs canonical registry UTF-8, digests lowercase hex, null-absent forbidden dalam tuple) — dua implementer bytes identical. | Profile belum punya canonical test vectors (bagian B8 registry). |
| R11-01(b) signing order kontradiksi | **REMEDIATED at docs level — konfirmasi re-review** | Konstruksi 4-step exact: preimage lengkap (tanpa signature) → `attestationCanonicalDigest` dihitung → witness menandatangani bytes digest ascending canonical → signatures di-append tanpa mengubah preimage/digest; digest selalu terbentuk sebelum signing; witness attestation signature = atas bytes digest (equality derivation explicit), witness observation signature = atas tuple preimage — dua signature scope berbeda exact. | Reviewer dapat menguji edge multi-witness partial signing/abort semantics. |
| R11-01(c) field names schema alignment | **REMEDIATED at docs level — konfirmasi re-review** | `signedTimestamp` logical slot = `productionTimestamp`/`observationTimestamp` per class schema aktual; `evidenceEventId` = `productionEventId`/`observationEventId`; `attestationId` absence rule exact per class; tidak ada field tuple yang tidak ada pada schema evidence. | Sinkronisasi dengan future schema versioning belum machine (B8). |
| R11-01(d) observation digest circularity/scope | **REMEDIATED at docs level — konfirmasi re-review** | Object schema `ws04-witness-observation-evidence` ordered fields exact; unsigned digest exclusion enumerative (HANYA signature values + digest field + envelope); object tidak memuat `attestationId` sehingga ordering acyclic exact: observation content/digest/signature sebelum attestation digest; `witnessObservationEvidenceRef` content-bound `observationEvidenceDigest`. | — |
| R11-01(e) contemporaneity constructible/cadence | **REMEDIATED at docs level — konfirmasi re-review** | Schema exact discriminant `trusted-token\|monotonic-transcript`, common ordered fields + per-class ordered fields, byte framing hash-chain exact `entryDigest[i]=canonicalDigest(u32be(seq)\|\|prev\|\|u32be(len)\|\|content)`, `checkpointMaxGapSeconds` frozen pre-run + minimal satu checkpoint independent dalam/sebelum window end + latency bound explicit, genesis anchor authority/timing/digest exact, validation result enum closed `valid\|invalid-anchor\|invalid-chain\|invalid-cadence\|invalid-binding`. | Kekuatan aktual bergantung time authority/anchor infrastructure belum ada (B8); residue trust inherent kini machine-defined. |
| R11-01(f) verifier recompute byte-comparable | **REMEDIATED at docs level — konfirmasi re-review** | Nested object ordered fields + input refs ordered canonical ascending; transcript entry schema exact (step closed enum fixed order, per-entry `(stepEnum, inputRefDigest, outcome)`); `transcriptDigest` byte-exact under `ws04-canonical-tuple-encoding-v1`; closed failure taxonomy `preimage-mismatch\|signature-invalid\|contemporaneity-invalid\|digest-mismatch\|witness-independence-fail\|schema-invalid`. | — |
| R11-02(a) newest-terminal-aware selection | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — konfirmasi re-review** | T_newest rule exact: terminal failure terbaru meng-invalidasi seluruh success lama untuk current-reality binding → evidence-incomplete fail-closed; success terseleksi hanya generation pemilik terminal success terbaru overall. | Machine proof bahwa failure scope tidak mengubah target sengaja tidak diasumsikan ada — fail-closed conservative; reviewer dapat menilai apakah scoped-failure proof layak upstream nanti. |
| R11-02(b) terminal-only success rejection | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — konfirmasi re-review** | Valid state path wajib: generation lines membentuk path valid upstream state machine menuju `SEALED_MANIFEST_RENAMED` (start/transition enumerated atau recovery transition); terminal-only generation invalid → evidence-incomplete; adjacent/duplicate terminal invalid kecuali upstream-enumerated idempotent completion adoption. | Enumerated upstream state names bergantung stabilitas journal upstream — pelanggaran fail-closed, bukan silent. |
| R11-02(c) producer/witness refs positioned exact | **REMEDIATED at docs level — koreksi dokumentasi/propagation** | Prose overlay `plus producer/witness refs` dihapus; fields dinamai exact `transcriptionProducerIdentity`/`transcriptionWitnessRefs[]` pada posisi ordered dalam schema tunggal. | — |
| R11-02(d) adapter preimage byte-constructible | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — konfirmasi re-review** | Preimage ter-encode `ws04-canonical-tuple-encoding-v1` domain `WS04-RT-ADAPTER-PREIMAGE-V1`; inclusion/exclusion per field exact; conditional-null `inventoryRowCanonicalRepr` encoding length-0 HANYA saat U1 absent. | — |
| Propagation contemporaneity enumeration | **CLOSED at docs level — koreksi dokumentasi/propagation** | `ws04-contemporaneity-proof` + `ws04-witness-observation-evidence` + `ws04-canonical-tuple-encoding-v1` ter-enumerate di design output/logical-object inventory (17c/17d) dan lane dependency enumeration; §7M note ini melengkapi. | — |

### Checkpoint commits round-13

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R11-01 byte encoding/signing/observation/contemporaneity/recompute exact | `84f5c22602d0ab6bef4ae91d2de0eecd5164d227` |
| 2 | R11-02 generation fail-forward/preimage encoding exact | `9f0c41f6e9dbfa060a4f19987c12688700d2b845` |
| 3 | propagasi inventory/lane + §7N | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-13 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-13 dapat menilai ulang seluruh sub-item; R7-01/R8-02/R8-04/R8-05/R10-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7O. Remediation independent review R13 round-14 — HISTORICAL SUPERSEDED BY 7Q — 2026-12

Input pass ini adalah independent review R13 atas evidence range round-13, canonical pada keeper path `docs/reviews/ws04-remediation-r13-independent-review-2026-12.md`, verdict **NEEDS-CHANGES** dengan steering strategis: pola defect tiga round berakar pada satu kelas — canonical representation exactness — yang harus ditutup sekaligus, bukan ditambal per-defect. Yang diakui reviewer dan dipertahankan: outer framing domain separator + u32be, signing order separation, newest-terminal fail-forward, trailing refs dinamai, inventory surface narrow PASS, semua closures/boundaries sebelumnya. Tidak ada closure positif yang diregresikan; positive `finalManifestDigest` tidak dikembalikan.

**Keputusan steering round-14 exact — HISTORICAL, WITHDRAWN as authority by §7Q:** WS-04 MENGADOPSI `kasir-sendiri-canonical-json-sha256-v1` (copy-forward/trust boundary suite yang sudah diverifikasi independen) sebagai type system canonical representation TOTAL atas semua tipe WS-04 (structured instance key/object/array/integer/enum/digest-bytes/string/timestamp), alih-alih membangun type system piecemeal. Thin framing layer `ws04-canonical-tuple-encoding-v1` dipertahankan dengan alasan exact: canonical JSON object self-delimiting untuk satu object, tetapi concatenation multi-field/multi-component membutuhkan length-prefix unambiguity — profile ini didefinisikan sebagai thin layer di atas adopted type system (field values diserialisasi canonical JSON adopted lalu u32be length-prefixed), bukan type system baru.

Status exact setelah pass ini tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, atau rehearsal execution claim.

### Closure map sub-item round-14 — honest per sub-item

| Sub-item | Disposition honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R11-01 type system structured/integer/enum | **REMEDIATED at docs level — konfirmasi hanya independent re-review round-14** | Type system total adopted `kasir-sendiri-canonical-json-sha256-v1` (object sorted keys, array ordered, integer decimal canonical, enum-as-string closed, digest lowercase-hex, timestamp canonical instant); scope encoding exact ke signature payload/unsigned preimage/adapter preimage/observation digest/recompute transcript | Profile adoption bergantung stabilitas upstream boundary suite — bila suite berubah, WS-04 mengikuti amendment upstream (bukan fork) |
| R11-01 attestationId contradiction | **REMEDIATED at docs level — konfirmasi re-review** | `attestationId` dihapus dari tuple kedua class; binding observation↔attestation murni digest chain acyclic — tidak ada kontradiksi schema | — |
| R11-01 witness digest payload choice | **REMEDIATED at docs level — konfirmasi re-review** | Satu pilihan exact: raw 32-byte digest bytes, bukan lowercase-hex, bukan tuple | — |
| R11-01 transcript/taxonomy reachable | **REMEDIATED at docs level — konfirmasi re-review** | Step enum extended `witness-independence-validation`; mapping satu-ke-satu taxonomy→step exact — taxonomy di luar step-nya invalid machine | — |
| Contemporaneity issuance/backdate/cadence/chain | **REMEDIATED at docs level — konfirmasi re-review** | Issuance invariant ≤ window end + frozen `tokenMaxLatencySeconds`; checkpoint entries countersigned trusted-token authority independent (timing trust-bound — backdate mustahil tanpa authority collusion); cadence freeze source content-bound `contemporaneityCadenceRef` run manifest; hash-chain atas canonical JSON entry bytes exact | Kekuatan bergantung time authority infrastructure belum ada (B8); collusion authority+producer residual inherent — kini machine-defined explicit |
| R11-02 state path MANIFEST_RENAME_INTENT | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — konfirmasi re-review** | Valid path exact: ordered pair `MANIFEST_RENAME_INTENT` → `SEALED_MANIFEST_RENAMED` per upstream ordering publication (evidence refs exact); honest mapping note — intent adalah journal line-level ordering requirement, bukan state baru yang diada-adakan; recovery transition enumerated upstream exact (adopt-as-sealed/retry-once/discard-republish) | Bila reviewer menilai state machine normatif upstream sendiri defect (tidak memuat intent), itu upstream defect di luar scope lane — lane tidak mengada-ada, hanya memvalidasi line-level evidence yang ada |
| R11-02 adapter types integer/array/enum/structured | **UPSTREAM-PARTIAL — transcription layer REMEDIATED at docs level — konfirmasi re-review** | Type system total adopted menutup integer/array/enum/structured inventory row encoding | — |
| Propagation overbroad | **CLOSED at docs level — koreksi dokumentasi** | `kasir-sendiri-canonical-json-sha256-v1` adoption + thin profile + seluruh domain separators ter-enumerate exact di design inventory 17e dan lane dependency; closure map ini tidak mengklaim melebihi koreksi dokumentasi/propagation | — |

### Checkpoint commits round-14

| Checkpoint | Blocker | Commit SHA |
|---|---|---|
| 1 | R11-01 canonical type system total adopted | `ed17af44cc919a3c258a15a3cd8222d63f8d4516` |
| 2 | contemporaneity trust-bound exact | `91745bfc898e6cd728db8db0a928d98ec9f872e7` |
| 3 | R11-02 state path upstream-exact | `bedb20dfa91292af4b027c72b15538f643488dc7` |
| 4 | propagasi inventory/lane + §7O | dicatat retrospective pada re-review berikutnya; self-hash tidak dapat tertanam dalam commit itu sendiri |

### Batas round-14 dan re-review berikutnya

Pass ini tidak menjalankan rehearsal, tidak membuka production copy, tidak membuat implementation, tidak membuat schema registry shadow, tidak menjalankan `npm run verify` penuh, tidak push/merge/PR, dan tidak mengubah owner gates. Verification pass ini terbatas pada scope check exact dan `git diff --check` per checkpoint. Independent re-review round-14 dapat menilai ulang seluruh sub-item; R7-01/R8-02/R8-04/R8-05/R10-03 tetap closed bila tidak regressed; R2-06 tetap `BLOCKED-UPSTREAM` sampai registry/validator/golden-vector upstream benar-benar land, dan WS-04 tetap `NOT_DISPATCHABLE`.

## 7P. Remediation independent review R14 round-15 — HISTORICAL SUPERSEDED BY 7Q — 2026-12

Input pass ini independent review R14 (`docs/reviews/ws04-remediation-r14-independent-review-2026-12.md`, NEEDS-CHANGES, 5 defect exact). Steering kelas canonical representation: upstream suite sendiri critical-blocker belum byte-exact, sehingga WS-04 beralih dari adoption ke **self-contained type universe** (Addendum A) — verifiable tanpa menunggu upstream. Yang diakui reviewer dipertahankan: R7-01/R8-02/R8-04 CLOSED-CONTRACT docs-level subject to B8/harness, R8-05 narrow, R3-03 utuh, R10-03 narrow tidak reopened, NOT_DISPATCHABLE, B8/R2-06 blocked-upstream. Tidak ada closure positif diregresikan.

Status tetap: **DESIGN CONTRACT REMEDIATED AT DOCS LEVEL — TETAP NOT_DISPATCHABLE**. Tidak ada implementation/owner decision/production GO/rehearsal execution claim.

### Closure map defect round-15 — honest per defect

| Defect | Disposition honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| 1 canonical representation class | **REMEDIATED at docs level — konfirmasi hanya independent re-review round-15** | Addendum A: type universe total self-contained byte-exact per semantic type (integer JSON number canonical, timestamp grammar fixed-width exact, digest raw-32-bytes vs lowercase-hex per posisi matrix, enum/array/object sorted keys/structured instance key/string minimal escaping) — verifiable tanpa upstream | Belum ada golden test vectors (B8); reviewer dapat menguji edge integer64 range/unicode normalization string |
| 2 tuple hygiene/constructibility | **REMEDIATED at docs level — konfirmasi re-review** | Label 12-field exact; runId masuk observation object; domain separator matrix total 9 scope (Addendum B); hash-chain single formula canonical JSON dengan withdrawal explicit formula lama; multi-witness occurrence states total `complete/partial-incomplete/aborted` machine | — |
| 3 contemporaneity trust-bound | **REMEDIATED at docs level — konfirmasi re-review** | issuanceTimestampUtc dalam signed token payload; checkpoint countersign membind authority issuance time; mechanical distinguishing test 3-step exact (signature-validity + window/latency + monotonic gap cadence) | Collusion authority+producer residual inherent machine-defined; infrastructure belum ada (B8) |
| 4 state path upstream-exact | **UPSTREAM-PARTIAL — transcription layer REMEDIATED — konfirmasi re-review** | Normative states progression + publication subsequence enumerated exact; recovery hanya tiga actions upstream enumerated machine; adapter structured types byte-constructible Addendum A | Bila upstream state machine berubah, enumeration perlu amend — fail-closed bukan silent |
| 5 propagation closure | **CLOSED at docs level — koreksi dokumentasi/propagation** | Domain matrix total menutup overclaim — seluruh 9 scope punya separator; lane dependency diperbarui self-contained wording | — |

### Checkpoint commits round-15

| Checkpoint | Defect | Commit SHA |
|---|---|---|
| 1 | type universe self-contained | lihat git log round-15 (dicatat retrospective — self-hash tidak dapat tertanam) |
| 2 | tuple hygiene/matrix/witness states | idem |
| 3 | contemporaneity coverage/test | idem |
| 4 | state path enumeration | idem |
| 5 | propagasi + §7P | idem |

### Batas round-15

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/`npm run verify` penuh/push/merge/PR/owner gates. Verifikasi terbatas scope check exact + `git diff --check` per checkpoint. Closure substantif hanya dikonfirmasi independent re-review round-15. R2-06 tetap `BLOCKED-UPSTREAM`; WS-04 tetap `NOT_DISPATCHABLE`.

## 7Q. Remediation independent review R15 round-16 — in-place consolidation — 2026-12

Input pass ini independent review R15 (`docs/reviews/ws04-remediation-r15-independent-review-2026-12.md`, NEEDS-CHANGES, lima defect open). Instruksi structural round-16 adalah konsolidasi in-place: Addendum A/B/C/D round-15 tidak lagi menjadi authority terpisah; content yang valid dipindahkan ke active sections design, sedangkan active text lama yang mutually-inconsistent dihapus atau dinyatakan withdrawn machine-explicit. Status authoritative pass ini: **DESIGN CONTRACT CONSOLIDATED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review — TETAP NOT_DISPATCHABLE**. Tidak ada implementation proof, owner decision, production GO, machine-validator closure, rehearsal execution claim, atau dispatch authorization.

### Precedence/withdrawal map machine-explicit round-16

1. Active canonical authority tunggal adalah design §2.2A (`Canonical representation, signature encoding, dan domain separator authority`) plus active object/adapter paragraphs yang dirujuknya. Tidak ada Addendum authority.
2. Sections 7M–7P adalah historical audit trail, bukan active canonical authority. Setiap statement di dalamnya yang inconsistent dengan design active round-16 dan closure map ini WITHDRAWN as authority, termasuk exact stale constructions berikut: tuple payload yang memuat `attestationId` pada row R11-01 historical 7M; hash-chain concatenation historical `entryDigest[i]=canonicalDigest(u32be(seq)||prev||u32be(len)||content)` pada row R11-01(e) 7N; upstream-adoption decision round-14 atas `kasir-sendiri-canonical-json-sha256-v1` pada §7O; dan round-15 Addendum-based nine-scope matrix, token payload monotonicity-only test, serta three-action-only recovery enumeration pada §7P.
3. Occurrences aktual `attestationId` yang tetap sah hanya sebagai field artifact attestation/unsigned attestation preimage atau sebagai statement explicit bahwa field itu tidak masuk unified signature tuple/observation object; tidak ada occurrence sebagai production/observation signature payload field.
4. `GATES_PASSED` dan `INCOMPLETE` hanya boleh muncul sebagai transient `_cf_final_gate` statuses atau negative/explanatory statements; keduanya bukan journal states normative. Journal state authority adalah enumeration upstream exact pada active adapter paragraph.
5. `adopted`/`adoption` canonical upstream hanya boleh muncul dalam explicitly-withdrawn historical/provenance context. Active inventory 17e dan lane dependency memakai self-contained design §2.2A.
6. Digest dalam framed signature payload aktual selalu canonical JSON lowercase-hex string; satu-satunya raw32 exception adalah detached witness-attestation digest-signature input yang didefinisikan explicit di design §2.2A. Zero-length encoding exception lama WITHDRAWN; nullable preimage memakai canonical JSON `null` bytes length 4.

### Closure map defect round-16 — honest per defect, belum independent-confirmed

| Defect round-15 | Disposition retrospective honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| 1 canonical representation class | **OPEN at independent review round-16 — round-16 lane claim downgraded; round-17 correction attempted, NOT_CONFIRMED** | §2.2A active sole authority; signature value object representation exact; digest-in-framed-signature-payload satu construction lowercase-hex canonical JSON string; detached raw32 exception explicit; array ordering per named set-like refs; string escape single lexical form; integer grammar/range/parser exact; upstream canonical adoption withdrawn | Golden vectors/schema registry/time-authority implementation belum ada (B8); NFC normalization dan edge Unicode masih harus diuji independent |
| 2 tuple hygiene/domain/witness states | **OPEN at independent review round-16 — round-16 lane claim downgraded; round-17 correction attempted, NOT_CONFIRMED** | stale production `attestationId` payload dihapus; domain matrix diperluas ke seluruh scopes termasuk contemporaneity proof, checkpoint content/entry, abort digest/signature, dan inherited detached witness input; `proofCanonicalDigest` preimage/exclusion exact; abort record schema/domain/digest/signature/order/multi-abort rules exact; occurrence records/state integrated; hash-chain satu canonical-object formula dengan genesis/prev/content/schema exact | Belum ada machine validator/golden vectors; independent review harus menguji apakah matrix memang total atas implementasi schema final |
| 3 contemporaneity trust-bound | **OPEN at independent review round-16 — round-16 lane claim downgraded; round-17 correction attempted, NOT_CONFIRMED** | trusted-token payload coverage tunggal memuat `issuanceTimestampUtc` dan latency signed; interval inclusive exact; checkpoint entry menyimpan `authorityIssuanceTimestampUtc` verifier-reconstructible; checkpoint timestamp byte-equal authority issuance; min/max cadence + first/final window predicates exact; section-6 honest-authority batch-backdated construction explicitly rejected | Collusion authority+producer residual inherent; time authority infrastructure belum ada (B8); owner/program belum memilih numeric cadence/latency values |
| 4 state path/recovery/adapter | **UPSTREAM-PARTIAL — transcription construction CORRECTED at docs level — NOT_CONFIRMED; end-to-end tetap BLOCKED-UPSTREAM U1/U2/B8** | upstream journal states enumerated exact; `MANIFEST_RENAME_INTENT` line-level publication marker separated from state machine; `GATES_PASSED`/`INCOMPLETE` rejected as journal states; recoveryAction acceptance dictionary covers adopt/retry/discard/quarantine/corrupt/unknown-rename probe semantics; adapter sequence decimal-string mapping, array ordering, null structured row, dan U1 schema conditional exact | U1/U2 acceptance belum land sehingga reality binding tetap upstream-partial; upstream tidak menormalkan lexical recoveryAction sehingga dictionary ini adalah WS-04 acceptance/transcription rule, bukan fake upstream amendment |
| 5 propagation/closure honesty | **OPEN at independent review round-16 — round-16 lane claim downgraded; round-17 closure-map correction attempted, NOT_CONFIRMED** | inventory 17e regenerated untuk self-contained §2.2A dan domain separator set aktual plus item 17f `ws04-witness-abort-record`; lane dependency consistent termasuk abort logical object; §7P round-15 overclaims ditandai historical/superseded; closure map ini tidak mengklaim independent confirmation | Independent re-review round-16 tetap wajib; bila reviewer menemukan stale occurrence lain, propagation belum closed |

### Checkpoint commits round-16

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| structural | in-place consolidation/addendum removal/inventory+lane propagation awal | `4a4408fcd362e51af62ad36a95aa81498bb6b1b7` |
| 1 | canonical representation authority | `5fce51f5f8e987f7987c6ccb27f61a453a9c77da` |
| 2 | tuple/domain/witness/abort/hash-chain | `18fee54f27a85ecbdfa819a4773e44da5384cbd4` |
| 3 | contemporaneity trust binding | `f03805cec85aa25850e459a68293b8e643f181b1` |
| 4 | upstream state/recovery/adapter construction | `bd19eb616f7aa57349c59980794eb29a55dfa72c` |
| 5 | propagation/closure map ini | `a317cf6bee3fed46352b84d6f48e62386fe129af` |
| final-consistency | payload/abort/inventory propagation corrections | `37174d76a31318c2ad37c682a96da69321ff36a6` |
| byte-closure | canonical-object/framed digest alignment | `dd6bfad71bf5575902d562746327ebfa15999010` |

### Positives yang dipertahankan exact

R7-01/R8-02/R8-04/R8-05 closures tidak diregresikan; R3-03 encoding tetap; R10-03 narrow tidak reopened; newest-terminal fail-forward dipertahankan; `copyForwardFinalEvidenceDigest` byte-boundary positive round-15 tetap; U1/U2 tetap honest `BLOCKED-UPSTREAM`; B8/R2-06 tetap `BLOCKED-UPSTREAM`; owner threshold/verdict separation tetap; WS-04 tetap **NOT_DISPATCHABLE**.

### Verification round-16 docs-only lane

Perintah repo baseline dijalankan setelah `npm ci --ignore-scripts` memasang dependency workspace lokal tanpa mengubah manifest/lockfile: `npm run verify` exit 0. Ringkasan output exact: `tsc --noEmit` pass; `node scripts/check-exact-money-static.ts` hanya melaporkan baselined debt yang sudah ada dan tidak gagal; test suite `1941` tests pass, `0` fail, duration_ms `46039.1427`. Verification ini membuktikan baseline implementation repo pada worktree docs-only ini; ia bukan rehearsal evidence, bukan machine-validation atas schema WS-04, bukan production readiness, dan bukan owner approval.

### Batas round-16

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTED` di atas adalah claim lane yang belum dikonfirmasi independent re-review round-16. R2-06 tetap `BLOCKED-UPSTREAM`; WS-04 tetap `NOT_DISPATCHABLE`.

## 7R. Remediation independent review R16 round-17 — mechanical blocker correction — 2026-12

Input pass ini independent review R16 (`docs/reviews/ws04-remediation-r16-independent-review-2026-12.md`, verdict NEEDS-CHANGES) atas range round-16 `166a44b1bf68ece7d240c683c915b5b60d23c638..0e64f817cd825f4436739c4078cde1b5979d17d1`. Empat blocker exact review ditangani tanpa menambah scope rehearsal/implementation. Status authoritative pass ini: **ROUND-17 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review round-17 — TETAP NOT_DISPATCHABLE**. Round-16 structural consolidation yang reviewer validasi dipertahankan: zero Addendum authority, §2.2A single canonical authority, upstream-adoption withdrawal, digest framed-payload lowercase-hex construction, exact upstream journal-state enumeration, domain propagation, checkpoint cadence predicates, dan honest upstream-partial recovery mapping.

### Precedence/withdrawal map machine-explicit round-17

1. Closure rows defect 1/2/3/5 pada §7Q yang semula membaca `CORRECTED at docs level` untuk round-16 adalah **historical lane overclaim yang DOWNGRADED** oleh independent review R16; rows tersebut sekarang explicitly `OPEN at independent review round-16` dan bukan active closure authority.
2. Active correction authority untuk blocker round-17 adalah closure map §7R ini. Ia tidak mengklaim independent confirmation, implementation proof, golden vectors, owner approval, production GO, rehearsal execution, atau end-to-end upstream closure.
3. Positives round-16 tetap authoritative dan tidak diregresikan; upstream `GATES_PASSED`/`INCOMPLETE` tetap bukan journal states; U1/U2/B8/R2-06 tetap blocked upstream sebagaimana berlaku.
4. Domain matrix §2.2A round-17 berisi 16 distinct domain separators pada 17 rows setelah dua controlled-write ledger digest scopes ditambahkan: 14 separators round-16 tetap ada plus `WS04-LEDGER-ENTRY-DIGEST-V1` dan `WS04-LEDGER-ENTRYSET-DIGEST-V1`; inventory 17e menyebut 16 separators aktual yang sama plus explicit inherited-domain detached witness row.

### Closure map blocker round-17 — honest per blocker, belum independent-confirmed

| Blocker R16 | Disposition round-17 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R16-01 canonical representation not total | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | §2.2A menambah exactQuantity rational/scaled/unit-tagged representation tunggal (`numerator`,`denominator`,`unit`) dengan reduksi gcd, denominator positive, integer64 bounds, arbitrary-precision comparison, dan larangan float/decimal lexical; oracle exact-value comparison dan metric `measured_value` diarahkan ke representation itu; metric compound units wajib expanded atomic; normalization/validation grammars dipin untuk `hostCanonicalForm` (case/trailing-dot/non-ASCII rejection/A-label acceptance/tagged machine UUID/rejection), `serviceCanonicalName`, `osProcessOrServiceId`, `processStartToken`, dan `bootOrSessionId` | Belum ada schema registry implementation, golden vectors, atau independent property tests; restriction grammar ASCII/tagged-machine dapat mengubah deployment assumptions dan masih harus dinilai reviewer |
| R16-02 domain/signature/schema matrix not total | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | dangling `proofSignature` dihapus dari common contemporaneity-proof fields dan digest exclusions karena tidak ada signer/payload/verification architecture; controlled-write `canonicalEntryDigest` dan `canonicalEntrySetDigest` kini exact canonical-object constructions dengan domain rows `WS04-LEDGER-ENTRY-DIGEST-V1`/`WS04-LEDGER-ENTRYSET-DIGEST-V1`, contiguous ordinal ordering, dan verifier recomputation; ledger `evidenceRefs[]` declared sorted; occurrence conditional-nullability matrix exact untuk `signed`/`missing`/`aborted` termasuk abort pre/post-signature cases | Belum ada machine validator/golden vectors; independent review harus menguji matrix final terhadap schema implementation; method-specific independent-capture digest construction tetap bergantung pada capture method evidence dan tidak dinaikkan menjadi fake upstream closure |
| R16-03 checkpoint-token payload not byte-constructible | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | logical payload slot `checkpointEntryDigest` explicitly byte-equal recompute `entryDigest[i]`; digest intentionally not stored in checkpoint entry artifact; logical payload slot `timeAuthorityIdentity` explicitly byte-equal artifact field `checkpointTimeAuthorityIdentity`; schema text sekarang menyatakan derivation/not-stored status exact | Belum ada executable test vector; independent review harus memeriksa byte construction end-to-end; time authority infrastructure tetap B8 blocked |
| R16-04 propagation closure map overclaim | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | §7Q rows defect 1/2/3/5 downgraded retrospectively dari round-16 `CORRECTED` menjadi `OPEN at independent review round-16`; §7R ini menjadi active round-17 correction map dengan labels correction-attempted/not-confirmed; checkpoint commits round-17 dicatat exact; tidak ada claim independent confirmation/end-to-end closure | Independent re-review round-17 tetap wajib; bila reviewer menemukan mechanical gap baru, rows ini tetap open/partial; upstream U1/U2/B8 amendments tetap diperlukan untuk end-to-end closure |

### Checkpoint commits round-17

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| 1 | exactQuantity numeric representation dan operand normalization grammars | `f0ce69752e886aceb55eddb630936a61a0a1e47f` |
| 2 | proofSignature removal, ledger digest domains/constructions, occurrence nullability | `2549fce1d8596e47e0e104d52773ce8b9f3ac492` plus ordering followup `5a2377d22a8cf0a4665ee00bdfde3c422831624e` |
| 3 | checkpoint signed-payload operand derivation alignment | `a5130796aba6cb41462207e25d0f6d7282d7e22f` |
| 4 | closure-map downgrade dan propagation round-17 ini | retrospective — SHA recorded only after commit; tidak dipakai sebagai evidence closure |

### Positives round-16 yang dipertahankan exact

No Addendum headings/authority; §2.2A self-contained single canonical authority; upstream canonical suite explicitly informational/provenance only; digest representation in framed/signature payloads remains lowercase-hex canonical JSON string with sole raw32 detached witness input exception; signature object representation exact; stale production/observation `attestationId` uses absent; upstream success/failure journal states enumerated exact; recovery mapping remains adapter-local and honestly not upstream-normative; cadence/timestamp-equality predicates continue rejecting honest-authority batch-backdated construction; adapter preimage construction remains narrow and U1 conditional; no end-to-end upstream closure claim.

### Verification round-17 docs-only lane

`npm run verify` exit 0 pada worktree lane. Ringkasan output exact: `tsc --noEmit` pass; exact-money static checker hanya melaporkan baselined debt existing (`66` entries) dan exit ok; test suite `1941` tests pass, `0` fail, duration_ms `47499.6215`. Verification ini membuktikan baseline implementation repo pada worktree docs-only ini; ia bukan machine validation atas schema WS-04, bukan rehearsal evidence, bukan independent confirmation, bukan production readiness, dan bukan owner approval.

### Batas round-17

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTION ATTEMPTED` adalah claim lane yang belum dikonfirmasi independent re-review round-17. U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 tetap upstream constraints sebagaimana status existing. WS-04 tetap **NOT_DISPATCHABLE**.


## 7S. Remediation independent review R17 round-18 — mechanical blocker correction — 2026-12

Input pass ini independent review R17 (`docs/reviews/ws04-remediation-r17-independent-review-2026-12.md`, verdict NEEDS-CHANGES) atas range round-17 `0e64f817cd825f4436739c4078cde1b5979d17d1..32792f0fdaf6691ebf828bffcd28c0c5a293f203`. Tiga blocker exact review ditangani tanpa menambah scope rehearsal/implementation. Status authoritative pass ini: **ROUND-18 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review round-18 — TETAP NOT_DISPATCHABLE**. Structural positives round-16 dan round-17 yang reviewer validasi dipertahankan: zero Addendum authority, §2.2A single canonical authority, upstream-adoption withdrawal, domain matrix round-17, ledger digest constructions, checkpoint operand derivations, cadence anti-backdating predicates, dan honest upstream-partial recovery mapping.

### Precedence/withdrawal map machine-explicit round-18

1. §7R tetap historical correction authority untuk input round-17, tetapi semua rows-nya sudah membaca `CORRECTION ATTEMPTED — NOT_CONFIRMED`; independent review R17 menunjukkan tiga mechanical gaps substantif yang sekarang ditangani di §7S. Tidak ada row lama yang dinaikkan menjadi closed.
2. Active correction authority untuk blocker round-18 adalah closure map §7S ini. Ia tidak mengklaim independent confirmation, implementation proof, machine validator, golden vectors, owner approval, production GO, rehearsal execution, atau end-to-end upstream closure.
3. Positives round-16/17 tetap authoritative dan tidak diregresikan; `proofSignature` tetap absent; ledger digest domain rows tetap; checkpoint digest/time-authority derivation equalities tetap; upstream `GATES_PASSED`/`INCOMPLETE` tetap bukan journal states; U1/U2/B8/R2-06 tetap blocked upstream sebagaimana berlaku.
4. Tidak ada domain separator baru pada round-18: measured-value union, host grammar closure, dan `signingStateAtAbort` adalah schema/value/validation corrections dalam object types yang sudah ada; `WS04-WITNESS-ABORT-DIGEST-V1` dan `WS04-WITNESS-ABORT-SIGN-V1` tetap domain authority untuk abort record/signature.

### Closure map blocker round-18 — honest per blocker, belum independent-confirmed

| Blocker R17 | Disposition round-18 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R17-01 canonical value totality incoherent | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | `measured_value` sekarang closed discriminated tagged union exact berfields hanya `valueKind`,`unit`,`value`; `valueKind` closed enum `exactInteger\|exactQuantity\|exactHexDigest\|exactBoolean`; variant-unit matrix total memetakan `bytes/rows/count/ops` ke exactInteger, `duration_ms/ratio/bytes_per_sec/rows_per_sec` ke exactQuantity, `hex_sha256` ke exactHexDigest lowercase 64-hex, dan `boolean` ke exactBoolean; machine sweep lane atas 47 register rows menemukan 10 atomic units dan zero uncovered units; exactQuantity tetap rational-only dengan numerator/denominator int64 dan nilai non-rational yang tidak reducible explicitly invalid | Belum ada schema implementation, machine validator, golden vectors, atau independent property tests; reviewer harus menguji semantic appropriateness variant-unit matrix dan batas int64/rational terhadap metric production nyata |
| R17-02 hostCanonicalForm grammar not byte-exact/total | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | DNS branch sekarang positive closed LDH grammar machine regex exact `^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$` per label setelah ASCII casefold/exactly-one-root-dot strip; regex menolak empty label, `$`, slash, `@`, underscore, colon, whitespace, control ASCII, punctuation lain, non-ASCII, leading/trailing hyphen, dan label >63 bytes; total output <=253 bytes; machine branch regex exact `^machine:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` dengan lexical 8-4-4-4-12 lowercase dan explicit policy bahwa version/variant bits tidak divalidasi; machine sweep lane menerima positive probes dan menolak negative probes reviewer | Version/variant UUID intentionally lexical-only; Unicode/IDNA semantic validation sengaja di luar scope karena non-ASCII rejected dan A-label diperlakukan LDH; belum ada golden vectors independent; restriction ini dapat mengubah deployment assumptions dan harus dinilai reviewer |
| R17-03 witness occurrence schema not machine-consistent | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | `witnessEntries[]` dan `witnessOccurrenceRecords[]` sekarang di-join exact byte-level: identity multiset entries sama dengan records yang observation-ref non-null; untuk setiap identity exactly one pair dengan `witnessSignatureRef` byte-equal `witnessSignatureRefOrNull` dan `witnessObservationEvidenceRef` byte-equal `witnessObservationEvidenceRefOrNull`, plus converse; duplicate identity/orphan/divergent refs invalid; uniqueness exact melarang dua distinct observation/signature identities untuk tuple `(witnessIdentity,runId,outputArtifactId,observationWindowStartUtc,observationWindowEndUtc)`; abort schema menambah signed closed enum `signingStateAtAbort` (`no-observation-signature-before-abort`/`observation-signature-before-abort`) yang masuk abort digest+signature tuple; cabang pre-signing mewajibkan both refs null, no witnessEntries row, dan zero-count machine scan atas semua valid signed observation evidence untuk scope sama dalam resolved evidence closure; cabang post-signing mewajibkan refs/pair non-null byte-equal dan `observationTimestamp <= abortTimestampUtc` | Machine scan absence hanya decidable atas resolved evidence closure, bukan bukti completeness dunia nyata; completeness/collusion tetap residual evidence-boundary; schema masih memperlakukan observation/signature refs sebagai pair pada outcome valid dan independent review harus menilai apakah intermediate operational states perlu representation tambahan; belum ada executable validator/golden vectors |

### Checkpoint commits round-18

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| 1 | measured-value closed tagged union dan total register-unit coverage | `a834165b1666ddfd7e5788d0a01ece75779b860f` |
| 2 | hostCanonicalForm positive DNS/UUID regex grammar closure | `78d7a3b40adcfc05591180489a47be9f6fa21a31` |
| 3 | witness cross-channel byte equality, scope uniqueness, abort ordering predicate | `449e986b25a2c3c20bdf394ea20cb2c2f5c3f9b3` |
| 4 | closure-map propagation round-18 ini | `f53d90ca56544d7a498a2e797a863a2eb8632035` |
| final-consistency | IDNA lexical boundary, pre-sign absence scan total, negative-validator propagation | `7ce98af6e78df30d65d065ce8a343c3a664d27d1` |
| final-verification | verification output round-18 exact | retrospective — SHA recorded only after commit; tidak dipakai sebagai evidence closure |

### Positives round-16/17 yang dipertahankan exact

No Addendum headings/authority; §2.2A self-contained single canonical authority; upstream canonical suite explicitly informational/provenance only; `proofSignature` absent; ledger digest constructions/domain rows unchanged; checkpoint signed-payload operand derivations unchanged; digest representation in framed/signature payloads remains lowercase-hex canonical JSON string with sole raw32 detached witness input exception; signature object representation exact; stale production/observation `attestationId` uses absent; upstream success/failure journal states enumerated exact; recovery mapping remains adapter-local and honestly not upstream-normative; cadence/timestamp-equality predicates continue rejecting honest-authority batch-backdated construction; no end-to-end upstream closure claim.

### Verification round-18 docs-only lane

`npm run verify` exit 0 pada worktree lane. Ringkasan output exact: `tsc --noEmit` pass; exact-money static checker hanya melaporkan baselined debt existing (`66` entries) dan exit ok; test suite `1941` tests pass, `0` fail, duration_ms `58165.3348`. Verification ini membuktikan baseline implementation repo pada worktree docs-only ini; ia bukan machine validation atas schema WS-04, bukan rehearsal evidence, bukan independent confirmation, bukan production readiness, dan bukan owner approval.

### Batas round-18

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTION ATTEMPTED` adalah claim lane yang belum dikonfirmasi independent re-review round-18. U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 tetap upstream constraints sebagaimana status existing. WS-04 tetap **NOT_DISPATCHABLE**.


## 7T. Remediation independent review R18 round-19 — witness lifecycle totality correction — 2026-12

Input pass ini independent review R18 (`docs/reviews/ws04-remediation-r18-independent-review-2026-12.md`, verdict NEEDS-CHANGES) atas range round-18 `32792f0fdaf6691ebf828bffcd28c0c5a293f203..f1d885c6c3c0c865651c51c8c373e00152731d6b`. Satu blocker exact review ditangani tanpa menambah scope rehearsal/implementation. Status authoritative pass ini: **ROUND-19 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review round-19 — TETAP NOT_DISPATCHABLE**. Dua blocker R17 yang review round-18 nyatakan closed mechanical — canonical measured-value union 61 atomic measurements/10 units dan hostCanonicalForm LDH/UUID deterministic — dipertahankan dan tidak diregresikan.

### Precedence/withdrawal map machine-explicit round-19

1. §7S tetap historical correction authority untuk input round-18, tetapi deskripsi witness non-null pair dan enum abort dua nilai di row R17-03 **superseded sebatas round-19** oleh lifecycle/nullability matrix total dan partial-capable `witnessEntries[]`; bagian cross-channel byte-equality/scope-uniqueness/absence-scan yang tidak bertentangan tetap authoritative.
2. Active correction authority untuk blocker round-19 adalah closure map §7T ini. Ia tidak mengklaim independent confirmation, implementation proof, machine validator, golden vectors, owner approval, production GO, rehearsal execution, atau end-to-end upstream closure.
3. Positives round-16/17/18 tetap authoritative dan tidak diregresikan; `proofSignature` tetap absent; domain matrix tetap 17 rows/16 distinct separators plus inherited detached-witness row; measured-value union, hostCanonicalForm grammar, ledger digest constructions, checkpoint operand derivations, cadence anti-backdating predicates, upstream journal-state honesty, dan adapter-local recovery mapping tetap.
4. Tidak ada domain separator baru pada round-19: lifecycle matrix adalah validation/nullability authority dalam object types yang sudah ada; `WS04-WITNESS-ABORT-DIGEST-V1` dan `WS04-WITNESS-ABORT-SIGN-V1` tetap domain authority untuk abort record/signature.

### Closure map blocker round-19 — honest, belum independent-confirmed

| Blocker R18 | Disposition round-19 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R18-01 witness abort nullability non-total untuk observation-signed/attestation-unsigned | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | Design sekarang membedakan exact embedded `observationSignature` pada observation evidence dari detached attestation signature atas `attestationCanonicalDigest` yang direferensikan `witnessSignatureRefOrNull`. `witnessEntries[]` menjadi partial-capable: observation-signed/attestation-unsigned state memakai row dengan observation ref non-null dan signature null; detached signature non-null hanya bila attestation-signed. Enum abort diperluas menjadi tiga nilai exact: `no-observation-signature-before-abort`, `observation-signature-before-attestation-signature`, dan `observation-and-attestation-signature-before-abort`, semuanya masuk abort digest/signature tuple. Authority tunggal `ws04-witness-lifecycle-nullability-v1` memuat literal matrix 24 rows atas Cartesian product `{OU,OS} x {AP,AD,AS} x {AA,A0,A1,A2}` dengan nullability exact per observation/signature/abort ref dan witnessEntries row; intermediate blocker state direpresentasikan exact sebagai `L16` (observation signed, attestation pre-digest, abort post-observation-pre-attestation) dan `L17` (observation signed, attestation digested tetapi detached signature absent); pre-observation abort total sebagai `L07/L08`, signed normal `L06`, post-attestation abort `L24`, missing abort-absent `L01/L02`, incomplete nonterminal `L04/L05`, dan semua contradiction rows invalid machine. Ordering lama yang menyatakan abort/occurrence selalu post-digest dikoreksi: abort dapat terbentuk pre/post digest, occurrence terminal adalah post-hoc evidence non-circular, dan pre-digest abort ditandai signer-declared `attestationCanonicalDigestOrNull=null`; independent review round-19 kemudian menemukan bahwa operand itu bukan independent temporal proof — lihat koreksi semantics §7U. Machine sweep lane parse matrix literal: 24 rows, 24 unique combinations, Cartesian-complete, nullability konsisten dengan axes, valid terminal set exact `L01/L02/L06/L07/L08/L16/L17/L24` | Belum ada schema implementation, executable validator, golden vectors, atau independent property tests. Distinction `AP` versus `AD` pada abort-absent missing rows pada round-19 masih bergantung pada absence/timeout scan dengan `evidenceCutoffUtc` yang tidak cukup machine-defined; independent review round-19 menemukan evaluation point/cutoff itu belum machine-decidable — lihat koreksi §7U. Itu bukan cryptographic completeness proof dunia nyata. Post-hoc assembly of terminal occurrence artifacts dan partial-row representation adalah semantic design choices yang harus dinilai independent reviewer. Evidence completeness/collusion boundary tetap residual; matrix membuktikan totality dokumentasi logical-nullability, bukan operational liveness atau non-repudiation end-to-end |

### Checkpoint commits round-19

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| 1 | witness lifecycle/nullability matrix total, partial-capable witness entries, abort enum expansion, ordering correction | `dd46c1ae3b296683ce80b433a9036b536711fd34` |
| 2 | closure-map propagation round-19 ini | `510e5eff6adef3f90a2f501a7b9d341df9766655` |
| final-consistency | embedded/detached post-abort signature terminology cleanup dan verification record round-19 | retrospective — SHA recorded only after commit; tidak dipakai sebagai evidence closure |

### Positives round-16/17/18 yang dipertahankan exact

No Addendum headings/authority; §2.2A self-contained single canonical authority; upstream canonical suite explicitly informational/provenance only; `proofSignature` absent; measured-value closed tagged union and total atomic-unit mapping unchanged; hostCanonicalForm positive LDH/UUID regex grammar unchanged; ledger digest constructions/domain rows unchanged; checkpoint signed-payload operand derivations unchanged; digest representation in framed/signature payloads remains lowercase-hex canonical JSON string with sole raw32 detached witness input exception; signature object representation exact; stale production/observation `attestationId` uses absent; upstream success/failure journal states enumerated exact; recovery mapping remains adapter-local and honestly not upstream-normative; cadence/timestamp-equality predicates continue rejecting honest-authority batch-backdated construction; no end-to-end upstream closure claim.

### Verification round-19 docs-only lane

`npm run verify` exit 0 pada worktree lane. Ringkasan output exact: `tsc --noEmit` pass; exact-money static checker hanya melaporkan baselined debt existing (`66` entries) dan exit ok; test suite `1941` tests pass, `0` fail, duration_ms `49394.4646`. Machine sweep lane pada committed/propagated text mem-parse lifecycle matrix literal: 24 rows, 24 unique Cartesian combinations, nullability konsisten dengan axes, valid terminal set exact `L01/L02/L06/L07/L08/L16/L17/L24`; regression sweep measured-value register tetap 47 rows/61 atomic measurements/10 atomic units dan domain matrix tetap 17 rows/16 distinct separators. Verification ini membuktikan baseline implementation repo pada worktree docs-only ini dan konsistensi textual sweep lane; ia bukan machine validation executable atas schema WS-04, bukan rehearsal evidence, bukan independent confirmation, bukan production readiness, dan bukan owner approval.

### Batas round-19

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTION ATTEMPTED` adalah claim lane yang belum dikonfirmasi independent re-review round-19. U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 tetap upstream constraints sebagaimana status existing. WS-04 tetap **NOT_DISPATCHABLE**.

## 7U. Remediation independent review R19 round-20 — lifecycle evaluation-point dan multiplicity totality correction — 2026-12

Input pass ini independent review R19 (`docs/reviews/ws04-remediation-r19-independent-review-2026-12.md`, verdict NEEDS-CHANGES) atas range round-19 `f1d885c6c3c0c865651c51c8c373e00152731d6b..fe0d0a86dc35756f7c2b328f28697035a577b610`. Dua defect exact review ditangani tanpa menambah scope rehearsal/implementation. Status authoritative pass ini: **ROUND-20 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review round-20 — TETAP NOT_DISPATCHABLE**. Positives round-17/18/19 yang reviewer verifikasi mechanical — measured-value union, host grammar, domain matrix, consolidation, partial-capable witness entries, dan 24-row Cartesian lifecycle matrix — dipertahankan struktural; semantics temporal matrix dikoreksi honest sebagaimana di bawah.

### Precedence/withdrawal map machine-explicit round-20

1. §7T tetap historical correction authority untuk representasi nullability round-19, tetapi setiap frasa yang menyatakan evaluation exact pada `abortTimestampUtc`, pre-digest abort “dibuktikan” oleh `attestationCanonicalDigestOrNull=null`, atau post-abort detached signature dapat ditolak berdasarkan timestamp **withdrawn/superseded sebatas round-20**. Matrix rows `L01`–`L24` tetap sebagai shape/nullability authority, tetapi meaning-nya sekarang final-closure consistency, bukan historical temporal proof.
2. Active correction authority untuk defect round-20 adalah closure map §7U ini. Ia tidak mengklaim independent confirmation, implementation proof, machine validator, golden vectors, owner approval, production GO, rehearsal execution, atau end-to-end upstream closure.
3. Tidak ada domain separator baru pada round-20: `ws04-witness-closure-scan` adalah validator-derived recompute/evaluation object, bukan signer artifact baru dan bukan cryptographic proof object; domain matrix tetap 17 rows/16 distinct separators plus inherited detached-witness row.
4. Positives round-16/17/18/19 tetap authoritative dan tidak diregresikan; `proofSignature` tetap absent; measured-value closed tagged union, hostCanonicalForm LDH/UUID regex grammar, ledger digest constructions, checkpoint operand derivations, cadence anti-backdating predicates, upstream journal-state honesty, adapter-local recovery mapping, partial-capable `witnessEntries[]`, tiga nilai abort enum, dan 24 unique Cartesian rows tetap.

### Closure map defect round-20 — honest, belum independent-confirmed

| Defect R19 | Disposition round-20 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R19-01 lifecycle evaluation points tidak machine-decidable/provable | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | Design sekarang explicitly memilih reviewer option final-closure consistency, bukan trusted-ordering proof. `abortTimestampUtc` diturunkan menjadi signer-declared in-window scalar payload dan bukan evaluation point. Ditambahkan logical machine object `ws04-witness-closure-scan` dengan fields exact untuk scope, frozen `witnessTerminalEvidenceGraceSeconds`, derived `terminalEvidenceCutoffUtc = observationWindowEndUtc + grace`, `terminalAuthorityTimestampUtcOrNull` dari trusted-token issuance atau final monotonic checkpoint authority issuance, `closureFinalBoolean`, explicit `evidenceClosureArtifactRefs[]`, candidate refs, digest-presence boolean, deduplicated refs, dan multiplicity error. Lifecycle state machine transitions sekarang byte predicates: observation valid embedded signature, attestation digest recompute pass, detached signature raw32 verification, abort class from signed byte value. Detached attestation signing boundary explicitly tidak mempunyai ordering predicate terhadap abort karena signature object tidak mempunyai trusted timestamp/sequence; post-abort detached signing tidak machine-detectable dan tidak boleh diklaim terdeteksi. Construction-order proof dipersempit honest menjadi positive inclusion dalam attestation preimage saja. Terminal cutoff rule exact memakai frozen grace dan authority timestamp artifact bytes; absence rows terminal hanya bila `closureFinalBoolean=true`. Followup round-20 juga menghilangkan circularity evidence untuk missing: `ws04-witness-closure-scan` validator-derived tidak dimasukkan sebagai positive `occurrenceEvidenceRefs[]`; refs apa pun tidak pernah menggantikan scan derivation, dan disposition `terminal` matrix explicitly closure-local shape classification, bukan real-world finality proof | Ini semantic downgrade yang disengaja: matrix tidak lagi membuktikan historical ordering wall-clock, absence dunia nyata, atau completeness. Closure scan validator-derived dan closure input vector explicit; scan recomputable atas vector itu tetapi tidak membuktikan vector itu complete di dunia nyata. Karena detached signature tidak mempunyai ordering operand, post-abort detached signature yang dimasukkan closure tidak dapat dibedakan; protocol memilih memperlakukan presence sebagai final-shape `AS`, sehingga `A0/A1+AS` invalid shape dan supplemental post-abort signature tidak dapat direpresentasikan valid. Trusted-token/monotonic proof hanya memberi authority timestamp untuk cutoff predicate, bukan cryptographic completeness proof. Belum ada schema implementation, executable validator, golden vectors, atau independent property tests |
| R19-02 matrix exactly-one gagal untuk multiplicity evidence | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | Design sekarang mendefinisikan pre-matrix pipeline total N0-N3: individual validity, full-canonical-byte dedup, multiplicity rejection, lalu matrix admission. Dedup byte-identical exact memakai full canonical object bytes termasuk signature fields; digest equality explicitly necessary-not-sufficient untuk observation/abort karena digest excludes signature. Canonical representative untuk byte-identical copy dipilih lexicographically smallest canonical ref. Distinct observation count >1 reject-all literal `ERR-WS04-WITNESS-MULTIPLICITY-OBSERVATION-DISTINCT`; distinct detached signature count >1 reject-all literal `ERR-WS04-WITNESS-MULTIPLICITY-ATTESTATION-SIGNATURE-DISTINCT`; distinct abort count >1 reject-all literal `ERR-WS04-WITNESS-MULTIPLICITY-ABORT-DISTINCT` tanpa canonical selection, termasuk conflicting labels/timestamps/ordering. Error precedence fixed observation → detached-signature → abort sehingga multiple simultaneous violations tetap exactly-one first error. Dokumen memuat literal multiplicity × lifecycle truth table 45 rows atas cardinality `{0,1,N}` untuk observation/signature dan abort cardinality/class `{0,1/A0,1/A1,1/A2,N}`, dengan mapping lifecycle rows atau rejection exact untuk setiap kombinasi. Exactly-one matrix claim dipersempit ke canonical normalized closures; raw multiplicity closure mempunyai exactly-one validator rejection dan individually invalid artifacts tetap pre-matrix rejection | Belum ada executable implementation/property tests. Detached signature object tidak memuat scope metadata; scan association therefore positional via refs pada witness/scope positions, dan orphan signature objects explicitly out-of-scope — reviewer harus menilai apakah wrapper metadata tetap diperlukan. Individual/schema invalid inputs reuse existing error layer rather than new closed literal taxonomy. Matrix multiplicity totality adalah dokumentasi validation layering, bukan machine-validated implementation |

### Checkpoint commits round-20

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| 1 | closure-scan evaluation object, final-closure semantics, state machine/cutoff downgrade, multiplicity normalization, initial compact 27-row truth table | `2ffb9e30695571787f5d43a49997aa4c87493a39` |
| 1a | closure-local terminal semantics clarification | `49aabb064473f0a170cfb23698b4e07e3729b871` |
| 1b | stale abort timestamp/signature proof wording removed | `278a7b423369b187e1a88a6dc0908875ea7a39d8` |
| 1c | missing-scan circularity removed; literal abort-label multiplicity table expanded to 45 rows | `de7c5cd30cf9b541a6dd7b61f4c78c633c49973c` |
| 2 | initial closure-map propagation round-20 | `85dc5be0cb6dc4b3fcee260120af2f179eb22f75` |
| 2a | followup closure-map propagation for terminal semantics, stale wording, circularity, and 45-row table | `c55062738f9aac3cb570c1a6af056bb136ff06ce` |
| final-verification | verification output round-20 exact | retrospective — SHA recorded only after commit; tidak dipakai sebagai evidence closure |

### Verification machine round-20 — bukan machine validator WS-04

- `npm run verify` exit `0` pada committed tree sebelum final-record commit: `tsc --noEmit` pass, exact-money checker hanya baselined existing debt, tests `1941 pass / 0 fail`, duration_ms `73711.5741`. Ini baseline repository verification, bukan schema implementation/golden-vector proof untuk WS-04.
- Lane sweep machine pass pada final design text: lifecycle rows `24/24` unique Cartesian; multiplicity rows `45/45` unique atas `{0,1,N} × {0,1,N} × {0,1/A0,1/A1,1/A2,N}`; first-error precedence exact; valid lifecycle rows exactly `L01,L02,L06,L07,L08,L16,L17,L24`; `proofSignature=0`; zero Addendum headings; measured union, host UUID regex, ledger digest domains, dan closure-scan inventory `17g` retained; stale temporal proof phrases absent.
- `lane-prompts/post-migration/22-production-copy-rehearsal.md` sweep menemukan zero occurrence untuk stale terms `abortTimestampUtc`, `evidenceCutoffUtc`, `post-abort`, `duplicate`, `multiplicity`, `witness closure`, `signedTimestamp`; lane prompt tidak diubah round-20.

### Positives round-16/17/18/19 yang dipertahankan exact

No Addendum headings/authority; §2.2A self-contained single canonical authority; upstream canonical suite explicitly informational/provenance only; `proofSignature` absent; measured-value closed tagged union and total atomic-unit mapping unchanged; hostCanonicalForm positive LDH/UUID regex grammar unchanged; ledger digest constructions/domain rows unchanged; checkpoint signed-payload operand derivations unchanged; digest representation in framed/signature payloads remains lowercase-hex canonical JSON string with sole raw32 detached witness input exception; signature object representation exact; stale production/observation `attestationId` uses absent; upstream success/failure journal states enumerated exact; recovery mapping remains adapter-local and honestly not upstream-normative; cadence/timestamp-equality predicates continue rejecting honest-authority batch-backdated construction; partial-capable witness entries and 24-row lifecycle Cartesian structure retained; no end-to-end upstream closure claim.

### Batas round-20

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTION ATTEMPTED` adalah claim lane yang belum dikonfirmasi independent re-review round-20. U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 tetap upstream constraints sebagaimana status existing. WS-04 tetap **NOT_DISPATCHABLE**.


## 7V. Remediation independent review R20 round-21 — terminal-authority derivation dan attestation cardinality correction — 2026-12

Input pass ini independent review R20 canonical keeper (`docs/reviews/ws04-remediation-r20-independent-review-2026-12.md`, verdict NEEDS-CHANGES) atas branch pin round-20 `739ba26c4a855a161c874bfdc4f7ad4230be09af`. Dua residual blocker exact review ditangani tanpa menambah scope rehearsal/implementation: R20-01 terminal authority timestamp derivation tidak machine-total/unambiguous, dan R20-02 multiplicity/cardinality producer-attestation artifact tidak machine-exact. Status authoritative pass ini: **ROUND-21 CORRECTION ATTEMPTED AT DOCS LEVEL — NOT_CONFIRMED by independent re-review round-21 — TETAP NOT_DISPATCHABLE**.

### Precedence/withdrawal map machine-explicit round-21

1. §7U tetap historical correction authority untuk final-closure semantics round-20. Positives round-20 yang diverifikasi reviewer dipertahankan: matrix sebagai final-closure shape consistency function, `abortTimestampUtc` signer-declared scalar dan bukan evaluation point, evaluation point validator-derived `ws04-witness-closure-scan`, pipeline N0–N3 total deterministic, relative first-error precedence observation → detached-signature → abort untuk tiga class awal, lifecycle matrix 24 rows L01–L24, exactly-one claim yang scoped ke canonical normalized closures, dan withdrawal stale temporal-proof wording.
2. Truth table multiplicity round-20 tidak dihapus; ia diperluas karena review R20-02 dari 45 rows atas tiga evidence class menjadi 90 rows literal atas `(Pmult,O#,S#,B#)` dengan producer-attestation multiplicity gate `Pmult` `{<=1,N}`. Producer-attestation rejection adalah precedence keempat setelah tiga class round-20 sehingga ordering lama tidak diregresikan; simultaneous violations tetap exactly-one first error.
3. Active correction authority untuk defect round-21 adalah closure map §7V ini. Ia tidak mengklaim independent confirmation, implementation proof, machine validator, golden vectors, owner approval, production GO, rehearsal execution, atau end-to-end upstream closure.
4. Tidak ada domain separator baru pada round-21: `ws04-witness-closure-scan` tetap validator-derived recompute/evaluation object, bukan signer artifact baru dan bukan cryptographic proof object. Aggregate terminal-authority derivation adalah evaluator construction atas contemporaneity proofs yang sudah ada, bukan proof baru; domain matrix tetap 17 rows/16 distinct separators plus inherited detached-witness row.
5. Positives/invariants round-16–20 tetap authoritative dan tidak diregresikan: `proofSignature` tetap absent; measured-value closed tagged union, hostCanonicalForm LDH/UUID regex grammar, ledger digest constructions, checkpoint operand derivations, cadence anti-backdating predicates, upstream journal-state honesty, adapter-local recovery mapping, partial-capable `witnessEntries[]`, tiga nilai abort enum, lifecycle Cartesian rows, checkpoint equality requirements, upstream constraints U1/U2/B8/R2-06, dan status NOT_DISPATCHABLE tetap.

### Closure map defect round-21 — honest, belum independent-confirmed

| Defect R20 | Disposition round-21 honest | Koreksi exact | Residual jujur |
|---|---|---|---|
| R20-01 terminal authority timestamp derivation tidak machine-total/unambiguous | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | Design sekarang mendefinisikan `terminalAuthorityTimestampUtcOrNull` sebagai aggregate closed construction atas **semua** deduplicated individually-valid producer attestations untuk `runId` yang ada dalam explicit `evidenceClosureArtifactRefs[]`, bukan pilihan bebas satu attestation. Scan object mencatat `runTerminalAuthorityAttestationRefs[]`, `terminalAuthorityProofRefOrNull`, dan `terminalAuthoritySourceAttestationRefs[]` sehingga derivation recomputable. Untuk tiap attestation, timestamp authority adalah `issuanceTimestampUtc` trusted-token atau final checkpoint `authorityIssuanceTimestampUtc` yang byte-equal `checkpointTimestampUtc` monotonic-transcript. Empty set menghasilkan null; non-empty memakai maximum integer-second timestamp, dengan tie-break lexicographically smallest canonical proof reference UTF-8 dan source attestation refs sorted. Design memuat derivation table exact untuk setiap shape L01–L24: AP rows termasuk L01 memakai run set tanpa scope operand dan null bila set kosong; AD/AS rows memakai run set yang memuat exactly-one normalized scope attestation sehingga non-null. Proof non-scope hanya dipakai sebagai validated authority-time bytes, tidak sebagai production/witness/completeness evidence untuk scope scan. Multiplicity rejection tidak dapat direscue oleh derivation ini | Ini adalah aggregate evaluator construction, bukan run-level trusted-time artifact baru dan bukan cryptographic completeness proof. Bila explicit closure vector tidak memuat attestation run apa pun, AP absence rows fail-closed null/nonterminal. Belum ada schema implementation, executable validator, golden vectors, atau independent property tests |
| R20-02 producer-attestation artifact multiplicity/cardinality tidak machine-exact | **CORRECTION ATTEMPTED at docs level — NOT_CONFIRMED** | Design sekarang mendefinisikan scope key exact `(runId,outputArtifactSchemaId,outputArtifactId,outputArtifactDigestValue,observationWindowStartUtc,observationWindowEndUtc)`. Byte-identical producer-attestation copies dideduplikasi full-canonical-byte di N1; digest equality tidak sufficient. Dua distinct valid producer attestations untuk scope key sama invalid-multiple: uniqueness berlaku run-global pada resolved artifact inventory dan closure-local pada explicit scan vector; scan N2 reject-all dengan literal `ERR-WS04-WITNESS-MULTIPLICITY-PRODUCER-ATTESTATION-DISTINCT`, tanpa canonical selection/tiebreak. Scan object mencatat `producerAttestationCandidateRefs[]` dan `deduplicatedProducerAttestationRefOrNull`; `attestationDigestPresentBoolean` pinned ke artifact resolved di explicit closure vector. Semua axis/byte-equality operands memakai `resolvedAttestationCanonicalDigest` dari exactly-one resolved attestation, sehingga positional filtering, axis `AS`, abort nullability rows, occurrence validation, dan cross-channel projection tidak lagi membaca digest ambigu dari multiple attestations. Truth table literal diperluas menjadi 90 rows M01–M90 atas Cartesian gate `{<=1,N} × {0,1,N} × {0,1,N} × {0,1/A0,1/A1,1/A2,N}` | Belum ada executable implementation/property tests. Run-global uniqueness tetap evaluator/validator contract, bukan production enforcement yang sudah terpasang. Detached signature tetap positional sebagaimana round-20; orphan signatures out-of-scope. Individual/schema invalid inputs tetap berhenti pada pre-matrix error layer |

### Checkpoint commits round-21

| Checkpoint | Scope | Commit SHA |
|---|---|---|
| 1 | terminal-authority aggregate derivation, per-shape table, producer-attestation uniqueness/cardinality, scan operands, 90-row truth table, closure-map propagation round-21 | retrospective — SHA recorded only after commit; tidak dipakai sebagai evidence closure |

### Verification machine round-21 — bukan machine validator WS-04

- Lane sweep machine pass pada final design text: lifecycle rows `24/24` unique Cartesian `{OU,OS} × {AP,AD,AS} × {AA,A0,A1,A2}`; valid lifecycle rows exactly `L01,L02,L06,L07,L08,L16,L17,L24`; ref derivation mismatches `0`.
- Multiplicity truth table rows parsed `90/90` unique atas `{<=1,N} × {0,1,N} × {0,1,N} × {0,1/A0,1/A1,1/A2,N}` = `2*3*3*5=90`; cartesian missing `0`, extra `0`, duplicate keys `0`; first-error precedence errors `0` across all rows; pass-normalization rows pada `Pmult<=1` exactly `16`; producer-attestation first-error rows pada `Pmult=N` exactly `16`, dengan `29` rows lain tetap earlier-class rejection sesuai precedence.
- Terminal-authority derivation table rows parsed `24/24` untuk L01–L24 in order; AT labels match lifecycle matrix; zero missing/extra/duplicate shape rows.
- Regression spot sweep: `proofSignature=0`; zero Addendum headings; domain separator inventory `17` rows/`16` distinct `WS04-` literals plus inherited detached-witness row; measured-value closed union markers retained; host LDH/machine-UUID regex retained; checkpoint timestamp/authority-issuance equality predicates retained; U1/U2/B8/R2-06 upstream constraints retained; WS-04 `NOT_DISPATCHABLE` retained.
- Stale wording sweep zero active hits untuk `dievaluasi exact pada`, `evidenceCutoffUtc`, `temporal contradiction`, old terminal derivation phrase `diturunkan byte-exact dari validated contemporaneity proof producer-attestation`, dan ambiguous digest phrase `byte-equal attestationCanonicalDigest` tanpa `resolved` operand.
- `git diff --check` exit `0` atas diff round-21. `npm run verify` juga PASS exit `0` pada docs-only working tree round-21 (implementation inputs tidak berubah): TypeScript typecheck PASS, exact-money static checker PASS dengan baselined-debt warnings existing saja, test suite `1941 pass / 0 fail / 0 skipped / 0 todo` (`duration_ms≈62140.5854`). Ini repository baseline regression evidence saja; tetap bukan WS-04 schema implementation/golden-vector proof.

### Positives round-16/17/18/19/20 yang dipertahankan exact

No Addendum headings/authority; §2.2A self-contained single canonical authority; upstream canonical suite explicitly informational/provenance only; `proofSignature` absent; measured-value closed tagged union and total atomic-unit mapping unchanged; hostCanonicalForm positive LDH/UUID regex grammar unchanged; ledger digest constructions/domain rows unchanged; checkpoint signed-payload operand derivations unchanged; digest representation in framed/signature payloads remains lowercase-hex canonical JSON string with sole raw32 detached witness input exception; signature object representation exact; stale production/observation `attestationId` uses absent; upstream success/failure journal states enumerated exact; recovery mapping remains adapter-local and honestly not upstream-normative; cadence/timestamp-equality predicates continue rejecting honest-authority batch-backdated construction; partial-capable witness entries and 24-row lifecycle Cartesian structure retained; final-closure shape semantics, signer-declared abort timestamp downgrade, positional detached-signature filtering, detached post-abort non-detection honesty, dan absence-scan circularity withdrawal round-20 retained; no end-to-end upstream closure claim.

### Batas round-21

Pass ini docs-only: tidak rehearsal/production copy/implementation/registry shadow/push/merge/PR/owner gates. Semua disposition `CORRECTION ATTEMPTED` adalah claim lane yang belum dikonfirmasi independent re-review round-21. U1/U2 acceptance, B8 trust/time-authority infrastructure, dan R2-06 tetap upstream constraints sebagaimana status existing. WS-04 tetap **NOT_DISPATCHABLE**.

## 8. Verification lane docs-only

Catatan historis berikut berasal dari pass verification sebelum remediation adversarial round-2. Pada pass round-2, round-3, dan round-4 lane ini **tidak** menjalankan `npm run verify` penuh sesuai instruksi parent; verification round-2/round-3/round-4 hanya scope check exact dan `git diff --check`. Historisnya, `npm run verify` dijalankan pada worktree ini setelah dependency workspace lokal dipasang dengan `npm ci --ignore-scripts` (manifest/lockfile tidak diubah), diulang setelah substantive contract edits final pass pertama, integration-correction edits final pass kedua, dan blocker-correction edits final pass ketiga (B1/B2/B3). Ringkasan output akhir exact historis (run pass ketiga):

```text
> kasir-sendiri@0.1.0 verify
> npm run typecheck && npm run check:exact-money-static && npm test

> kasir-sendiri@0.1.0 typecheck
> tsc --noEmit

> kasir-sendiri@0.1.0 check:exact-money-static
> node scripts/check-exact-money-static.ts
[checker melaporkan hanya entri "baselined debt" yang sudah ada; command tidak gagal]

ℹ tests 1941
ℹ suites 0
ℹ pass 1941
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 58891.8658

exit code: 0
```

Interpretasi terbatas: hasil ini membuktikan verification baseline implementation repo pada worktree docs-only ini. Ia **bukan** WS-04 rehearsal evidence, bukan measurement production-copy, dan bukan production readiness.
