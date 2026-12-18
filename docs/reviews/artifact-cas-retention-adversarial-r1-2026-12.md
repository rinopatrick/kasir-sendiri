# Audit adversarial artifact CAS/retention/evidence-storage R1 — 2026-12

Tanggal: 2026-12
Lane: `audit-artifact-cas-adversarial-r1`
Base/anchor dispatch: `ff20b4f` (`docs(plan): catat integrasi trust dan defect WS-01`)
Status: **docs-only adversarial audit; bukan owner decision; bukan amendment authoritative; bukan implementation-ready claim; bukan production GO**
Freeze: dipatuhi. Audit ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Verdict

**NEEDS-CHANGES — kontrak belum boleh dipakai sebagai integrated storage/retention contract untuk owner ratification atau dispatch lane 26.**

Kontrak hasil integrasi sudah lebih jujur daripada revisi awal: enam family dinamai, trust mechanism dipisah pada level tinggi, proposal EM7+ dan absent classes tidak diam-diam dianggap final, MIN-R/MAX-R dipisah, content seal tidak lagi disamakan dengan availability quorum, dan copy-forward §20.12 disalin sebagai floor. Namun audit silang menemukan bahwa kontrak masih **tidak complete dan sebagian tidak executable**: artifact registry bukan registry hard-input/output yang lengkap, composite trust/availability unit tidak dimodelkan, custody evidence yang membuat signature dapat diverifikasi tidak masuk retention/CAS, lifecycle artifact pair dan invalidasi digest target SQLite hilang, degraded/write state machine belum cukup exact untuk implementation, taxonomy evidence WS-04 bertentangan, legal-hold semantics kosong, measurement tambahan mengandung dimensional/per-domain error, dan STOP semantics untuk hard dependencies upstream belum cukup precise.

Ini bukan penilaian bahwa arah desain salah. Ini penilaian bahwa dokumen current masih berbahaya bila dibaca sebagai kontrak terintegrasi: owner dapat meratifikasi angka/policy di atas object model yang belum mencakup object yang benar-benar menentukan restorasi, signature validity, dan migration seal.

## 1. Scope dan evidence yang dibaca silang

Audit menyerang dokumen utama:

- `docs/ops/artifact-cas-retention-contract-2026-12.md` — contract yang diaudit;
- `docs/reviews/artifact-cas-retention-r1-2026-12.md` — self-review/integration-correction;
- `lane-prompts/post-migration/26-artifact-cas-retention.md` — dispatch implementation masa depan.

Evidence authoritative/pembanding yang dibaca silang meliputi:

- `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §3–§7;
- `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` terutama ADV-06, ADV-11..ADV-15;
- `docs/ops/copy-forward-engine-design-2026-12.md` §4, §11, §15, §20.12–§20.16, §21.5–§21.6;
- `docs/ops/federated-reporting-bridge-design-2026-12.md` §11;
- `docs/ops/em7plus-scale-redesign-2026-12.md` §2.3, §5.1–§5.3, §6.5, §7;
- `docs/ops/exact-money-production-migration-runbook.md` §2, §8;
- `docs/ops/signing-trust-custody-runbook-2026-12.md` §5, §8–§11;
- `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` §2–§6, §9–§11;
- `docs/ops/production-copy-governance-2026-12.md` §11–§13;
- `docs/reviews/owner-packet-r4-2026-12.md` entries XG-06/XG-16/XG-17/XG-23/XG-25 dan completeness warning;
- `docs/reviews/migration-test-contract-coverage-2026-12.md` matrix XG-16/XG-17/XG-23/XG-25.

Audit tidak menjalankan `npm run verify` penuh sesuai instruksi dispatch. Ini audit dokumen; tidak ada klaim executable implementation.

## 2. Blockers bernomor

### Blocker 1 — “Registry lengkap” tidak lengkap untuk object hard lifecycle yang benar-benar menentukan seal/restore

**Severity:** critical untuk implementation/rehearsal/production.

**Temuan.** Section 1.2 contract menyebut dirinya registry storage-contract-level untuk hard inputs/outputs dan gate matrix menyebut “family inventory lengkap”. Tetapi inventory 32 rows tidak memuat beberapa object yang authoritative docs jadikan hard lifecycle artifacts:

1. **Artifact pair migration target** `(shadow target sqlite + external evidence manifest)` beserta source/archive snapshot/input database. Copy-forward secara eksplisit membedakan archive copy, workspace sidecar, shadow target SQLite, evidence directory, dan baseline artifacts; target pair adalah unit `SEALED` yang boleh masuk EM6. Contract malah hanya memiliki `_cf_*`, signed manifests, workspace/temp generik, dan artifact evidence — tidak ada row untuk target SQLite/artifact pair atau archive/input snapshot sebagai object lifecycle.
2. **WS-01 cost reconstruction/proof artifact.** ADV-12 mensyaratkan artifact/gate first-class producer WS-01 yang dikonsumsi WS-03b/c/d dan EM6/verifier. Contract sama sekali tidak memuat row ini; `movement_cost_owner_corrections` hanya disebut sebagai bagian opsional package F-XM, bukan proof interface cost reconstruction.
3. **Signing/trust custody evidence packet.** Signing-trust runbook mensyaratkan current/historical custody catalogs, witness transcripts, externally captured fingerprint records, artifact custody event ledger, verification reports, owner decision refs/digests, dan drill reports. Tanpa object-object ini, signature envelope F-BND/F-XM tidak dapat diverifikasi lintas rotation/compromise. Contract tidak memberi family/row/retention/replication class untuk packet itu.
4. **WS-04 operational evidence artifacts.** `ws04-rehearsal-run-manifest.v1`, measurement register, failure/quarantine register, deviation log, custody closure evidence, destruction evidence, dan owner packet addendum adalah artifact roles minimum rehearsal. Contract menyebut measurement surface tetapi tidak menginventarisasi artifact-artifact itu sebagai object yang harus disimpan, diretain, direplikasi, atau dibuktikan.

**Evidence.**

- Contract inventory rows dan klaim scope: `docs/ops/artifact-cas-retention-contract-2026-12.md:44-87`, gate claim `:493-509`.
- ADV-06 minimum registry hard inputs/outputs: `docs/reviews/ws03-reconciliation-adversarial-2026-12.md:124-139`.
- Copy-forward artifact types dan artifact pair: `docs/ops/copy-forward-engine-design-2026-12.md:90-109`, `:517`.
- ADV-12 cost reconstruction interface: `docs/reviews/ws03-reconciliation-adversarial-2026-12.md:221-235`; WS-01 coupling: `docs/ops/ws01-scale-cost-fix-design-2026-12.md:361-365`.
- Signing evidence packet composition: `docs/ops/signing-trust-custody-runbook-2026-12.md:110-127`; retention list `:1463-1476`.
- WS-04 run manifest/artifact roles: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:169-215`.

**Koreksi exact.**

1. Tambahkan rows first-class minimal untuk: archive/input snapshot/copy, shadow target SQLite, external evidence manifest dan artifact pair identity, WS-01 cost reconstruction proof, signing custody catalog sequences, witness transcripts, artifact custody event ledger, verification reports, WS-04 run manifest/measurement/failure/deviation/custody-closure artifacts.
2. Perluas columns registry agar memenuhi ADV-06: schema/version, producer, consumer, canonical envelope/signature/content binding, environment semantics, dependency order, digest binding, retention class, lifecycle state, dan fail-closed behavior. Jangan menyebut inventory “lengkap” sebelum kolom/rows itu ada.
3. Bila scope contract memang sengaja hanya artifact evidence dan bukan database artifacts, tulis boundary itu eksplisit dan nyatakan XG-16/XG-17/XG-23 **not closable** karena artifact pair/database snapshot/custody evidence berada di luar model. Jangan membiarkan pembaca menganggap “storage layer seluruh artifact family” sudah mencakupnya.
4. Update lane 26 mission/order agar object-object di atas menjadi inventory-driven input/output atau lane secara eksplisit STOP pada absence mereka.

### Blocker 2 — Availability quorum mengabaikan composite trust unit F-XM: artifact bytes dapat “AVAILABLE” sementara anchor authoritative-nya hilang

**Severity:** critical untuk correctness availability/restore.

**Temuan.** Contract benar menyatakan F-XM adalah satu availability unit artifact-root↔database-anchor dan bahwa kehilangan salah satu sisi memutus re-verification. Tetapi replication floor/quorum section 5 hanya membicarakan “copy” artifact bytes. Tidak ada model untuk mereplikasi/mengekspor/menautkan database-durable audit anchor bersama artifact copy. Akibatnya dua independent artifact copies dapat memenuhi quorum palsu padahal anchor tetap single point di satu database. Sebaliknya database dapat di-backup tetapi artifact root hilang. Restore drill matrix tidak menguji empat quadrant loss: artifact root only, database anchor only, both, neither.

Runbook exact-money menegaskan trust integrity artifact berasal dari database-durable audit anchor yang ditulis sebelum migration dan migration CLI membandingkan artifact root terhadap anchor itu; artifact evidence juga bukan replay protection global lintas clone. Karena itu “availability” tanpa anchor tidak cukup untuk re-verification atau consumption sah.

**Evidence.**

- Contract availability-unit admission: `docs/ops/artifact-cas-retention-contract-2026-12.md:38-42`.
- Replication floor/quorum artifact-only: `:209-241`.
- Runbook audit-anchor trust boundary: `docs/ops/exact-money-production-migration-runbook.md:599-612`; threat boundary/clone semantics `:39-46`.
- Restore drill matrix contract yang tidak memuat anchor-loss quadrant: `docs/ops/artifact-cas-retention-contract-2026-12.md:283-293`.

**Koreksi exact.**

1. Definisikan `availabilityUnit` per family. Untuk F-XM unitnya composite: artifact bytes + database anchor row/binding + signature/fingerprint validity + predecessor chain context. Unit tidak boleh `AVAILABLE` hanya karena dua artifact byte copies verified.
2. Pilih dan tulis mechanism exact: (a) export anchor/binding manifest sebagai signed artifact yang ikut CAS replication, atau (b) database anchor backup/replication evidence sebagai separate required copy dalam quorum. Bila keduanya ditolak, F-XM tidak boleh mendapat availability claim dari storage layer.
3. Tambahkan restore/loss matrix quadrant artifact-root×database-anchor, plus clone/pre-consumption custody case. Setiap quadrant punya expected fail-closed/recovery action.
4. Update replication evidence fields agar `casReplicationStatus` membedakan `bytesAvailable`, `anchorAvailable`, `trustInputAvailable`, dan composite `availabilityUnitState`.

### Blocker 3 — Trust custody lifecycle tidak masuk CAS/retention, sehingga signature validity tidak survive rotation/compromise/loss

**Severity:** critical untuk trust anchors.

**Temuan.** Contract menyebut fingerprint/key epoch dibaca dari custody external dan melarang private key pada artifact root, tetapi berhenti di situ. Ia tidak menyimpan/mereplikasi/meretain public custody evidence yang membuat verifier masa depan dapat memutuskan: key epoch apa, active/retired/compromised kapan, untuk environment apa, catalog sequence mana, transcript mana, dan apakah artifact signed sebelum compromise. “Fingerprint external” bukan storage contract bila custody catalog/transcript/custody event ledger sendiri tidak menjadi replicated retained artifacts.

Signing-trust runbook memiliki negative drills yang jelas: catalog rollback/fork, epoch reuse, retired/compromised key, environment mismatch, relocation tanpa custody event, destruction tanpa evidence semuanya STOP. Contract tidak mengintegrasikan drills atau failure codes itu ke verification/replication/retention model.

**Evidence.**

- Contract fingerprint statement: `docs/ops/artifact-cas-retention-contract-2026-12.md:101-106`; key-material prohibition `:38-43`.
- F-BND trust anchor summary tanpa epoch lifecycle detail: `:29-36`.
- Signing packet composition: `docs/ops/signing-trust-custody-runbook-2026-12.md:110-127`.
- Trust model residual dan external root: `docs/ops/signing-trust-custody-runbook-2026-12.md:95-108`.
- Negative drills ND-01..ND-30: `docs/ops/signing-trust-custody-runbook-2026-12.md:1399-1436`.
- STOP conditions: `docs/ops/signing-trust-custody-runbook-2026-12.md:1438-1461`.
- Evidence retention/prohibitions: `docs/ops/signing-trust-custody-runbook-2026-12.md:1463-1476`.

**Koreksi exact.**

1. Tambahkan trust-custody artifact class/family atau explicitly extend F-BND/F-XM registry rows untuk custody catalogs, transcripts, artifact custody events, verification reports, owner decision refs, rotation/compromise/destruction evidence.
2. Tentukan verification semantics exact: signature valid hanya bila signer epoch valid untuk artifact kind/environment pada signing time menurut custody catalog chain; verification-time compromise memicu re-evaluation/quarantine sesuai runbook, bukan blanket accept/reject tanpa rule.
3. Tetapkan replication/retention floor untuk public custody evidence. Ia harus minimal sama dengan trust anchors yang bergantung padanya; kehilangan custody catalog berarti artifact tidak dapat diverifikasi dan harus treated sebagai availability/trust failure.
4. Integrasikan negative drill IDs/expected failure semantics XG-25 ke drill matrix section 9/13 atau tulis hard dependency explicit bahwa XG-23 tidak close tanpa XG-25 evidence.

### Blocker 4 — Lifecycle migration artifact pair dan exact digest invalidation tidak ada

**Severity:** critical untuk migration correctness.

**Temuan.** Contract tidak memiliki lifecycle state machine untuk artifact pair `(target sqlite + external evidence manifest)`: unsealed/prepare, sealed, consumed/activated, failed-closed, quarantined, discard-required, resealed generation. Yang lebih fatal, kontrak tidak menyalin invariant exact bahwa **write/checkpoint apa pun setelah target hash meng-invalidasi manifest dan memaksa re-verification/reseal**, serta final sealed artifact bersifat no-overwrite/no-delete. Tanpa invariant ini, replication/retention layer dapat secara sah-sah saja menyimpan target SQLite yang berubah setelah seal tetapi tetap menyebut content id lama valid.

EM7+ juga mensyaratkan derived artifact posture: partial target tidak pernah eligible; inconsistent immutable report/manifest/binding/consumption marker masuk `quarantined`, tidak auto-repair. Contract tidak memiliki consumption marker semantics walau runbook/EM7+ mengikat artifact consumption ke final migration transaction dan single-use database-file-instance marker.

**Evidence.**

- Copy-forward artifact pair/seal invalidation: `docs/ops/copy-forward-engine-design-2026-12.md:44`, `:107`, `:517`.
- Recovery windows and invalidation after hash/rename: `docs/ops/copy-forward-engine-design-2026-12.md:1105-1112`.
- No-overwrite/no-delete and journal corrupt STOP: `docs/ops/copy-forward-engine-design-2026-12.md:1436-1449`.
- EM7+ derived artifact posture/pair/activation: `docs/ops/em7plus-scale-redesign-2026-12.md:279-306`; inconsistent binding => quarantined `:342-355`.
- Consumption binding current: `docs/ops/em7plus-scale-redesign-2026-12.md:78-89`; runbook single-use/clone boundary `docs/ops/exact-money-production-migration-runbook.md:44`.
- Contract search hanya memakai “consumption” untuk availability-dependent consumption replication, bukan lifecycle artifact pair: `docs/ops/artifact-cas-retention-contract-2026-12.md:227-241`.

**Koreksi exact.**

1. Tambahkan lifecycle state machine artifact pair dengan state minimum: `UNSEALED_PREPARE`, `PRESEAL_VERIFYING`, `SEALED`, `CONSUMED_OR_ACTIVATED`, `FAILED_CLOSED`, `QUARANTINED`, `DISCARD_REQUIRED`, `RESEALED_GENERATION`. Definisikan terminal/illegal transitions.
2. Tulis invariant exact: setelah target hash diambil, write/checkpoint/truncate/vacuum/restore-sidecar mutation apa pun pada target menginvalidasi manifest; verifier wajib re-open read-only/re-hash; mismatch => `FAILED_CLOSED`/`DISCARD_REQUIRED`, tidak overwrite/delete final.
3. Reseal hanya sebagai generation baru unique dengan journal/hash-chain dan predecessor/quarantine refs; tidak ada in-place repair/manual edit.
4. Modelkan consumption marker/binding final migration transaction dan clone/pre-consumption custody semantics, atau nyatakan sebagai hard dependency upstream yang mem-block storage acceptance.

### Blocker 5 — Replication/degraded state machine masih prose-level; W1/W2 tidak executable exact dan klaim “lag zero” tidak benar pada crash window

**Severity:** high untuk implementation/rehearsal.

**Temuan.** Contract meningkatkan pemisahan content seal vs availability quorum, tetapi belum menghasilkan state machine implementable:

1. Notasi `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE` bukan state machine exact: tidak jelas mana state per-copy, mana aggregate artifact, apa trigger tiap transition, apakah `QUARANTINED` state explicit, bagaimana masuk/keluar `REPAIRING`, dan apa terminal/fail-closed transitions.
2. O23-W1 mengklaim lag window “nol by construction” kecuali transisi write. Itu mengabaikan crash sesudah copy pertama commit/fsync tetapi sebelum copy kedua verified/published. Jika object pertama hanya temp/unpublished, kontrak tidak menyebut recovery/orphan semantics; jika ia inventory-visible, lag nyata ada.
3. O23-W2 melarang “consumption yang bergantung availability claim” tetapi tidak mendefinisikan operation matrix: migration pipeline boleh lanjut atau tidak? independent verifier boleh membaca? backup manifest boleh mencatat apa? crossing/rehearsal/owner evidence dilarang, tetapi boundary machine-readable antara read diagnostic, consumption correctness, dan availability claim tidak ada.
4. Deadline lag hanya escalation duty. Tidak ada enforcement semantics saat deadline lewat: apakah object tetap readable degraded, pipeline berhenti, replication job fail-closed, atau hanya log? “State tetap DEGRADED” tidak menambah enforcement.

**Evidence.**

- Federated floor asli: `docs/ops/federated-reporting-bridge-design-2026-12.md:537-546`.
- Contract replication floor/state machine: `docs/ops/artifact-cas-retention-contract-2026-12.md:122-130`, `:209-241`.
- Contract degraded policy: `:243-253`.
- Lane implementation expectations yang justru memerlukan exactness: `lane-prompts/post-migration/26-artifact-cas-retention.md:78-89`, `:119-128`.

**Koreksi exact.**

1. Tulis dua-level state machine: per-copy state (`UNVERIFIED`, `VERIFYING`, `VERIFIED`, `CORRUPT`, `QUARANTINED`, `REPAIRING`, `AVAILABLE_COPY`, `UNAVAILABLE_COPY`) dan aggregate artifact availability (`UNVERIFIED`, `DEGRADED`, `AVAILABLE`, `UNAVAILABLE/FAIL_CLOSED`). Berikan transition trigger/guard/evidence output per edge.
2. Definisikan publish atomicity: object tidak visible sebagai artifact candidate sampai minimal per-copy seal + registry transaction selesai; crash matrix untuk copy1-sealed/copy2-pending/registry-pending/rename-unknown harus exact.
3. Definisikan read/consumption authority matrix selama `DEGRADED`: diagnostic read, correctness input, backup reference, rehearsal evidence, production availability evidence, crossing query. Jangan memakai frasa “availability-dependent” tanpa enumeration.
4. Definisikan deadline enforcement machine: timer start event, pause/reset rule, escalation output, owner deviation mechanism, pipeline action setelah deadline, dan evidence fields.
5. Hapus klaim “lag window nol by construction” atau batasi secara jujur pada successful synchronous completion path, dengan crash-window residual explicit.

### Blocker 6 — Environment taxonomy contract bertentangan dengan WS-04 evidence model

**Severity:** high untuk substitution resistance.

**Temuan.** Contract mewajibkan storage layer hanya memakai enum exact `production/rehearsal/fixture` dan melarang label baru. WS-04 justru mewajibkan triplet `environment`, `dataClass`, `artifactPurpose`; rehearsal normal adalah `environment=rehearsal`, `dataClass=production-copy`, `artifactPurpose=rehearsal-evidence/readiness-evidence`, dan controlled clone adalah diagnostic/readiness, tidak pernah production evidence. Hanya environment tag tidak cukup untuk membedakan synthetic fixture, production-copy rehearsal, controlled post-genesis clone, dan production-live evidence.

Contract memang mencatat taxonomy lintas desain belum machine-consistent, tetapi lalu memilih satu enum tanpa amendment. Ini bukan resolusi; itu membuat storage layer tidak dapat menyimpan/menegakkan fields yang WS-04 wajibkan dan berisiko rehearsal evidence disalahgunakan sebagai production evidence di downstream inventory.

**Evidence.**

- Contract environment rule: `docs/ops/artifact-cas-retention-contract-2026-12.md:89-95`; lane rule `lane-prompts/post-migration/26-artifact-cas-retention.md:51-60`.
- WS-04 identity/tagging: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:93-110`, `:126-148`.
- WS-04 readiness-vs-production evidence: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:702-712`.
- WS-04 fail-closed artifact tag taxonomy: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:651-668`.

**Koreksi exact.**

1. Jadikan triplet `(environment,dataClass,artifactPurpose)` first-class custody/identity metadata pada inventory rows, verification evidence, replication evidence, cleanup evidence, dan drill artifacts.
2. Bila boundary §6 memang hanya mendukung `environment`, tulis amendment requirement exact dan sementara tandai storage acceptance untuk WS-04 artifacts `BLOCKED`, bukan silently drop fields.
3. Tambahkan negative tests: rehearsal-as-production, production-copy-as-synthetic, controlled-clone-as-pure-production-copy, diagnostic-as-production-evidence semuanya fail.

### Blocker 7 — MIN-R/MAX-R dipisah tetapi conflict-resolution belum executable; beberapa retention assumptions privacy/rebuild tidak supported

**Severity:** high untuk owner decision correctness.

**Temuan.** Contract benar memperbaiki inversion MIN-R/MAX-R, tetapi masih menyisakan tiga celah:

1. Tidak ada validation rule exact ketika owner mengisi `MAX-R < MIN-R`. Contract menyebut desain inconsistent-by-construction, tetapi kemudian menyerahkan penyelesaian sebagai keputusan owner dengan consequence tertulis. Itu tidak menjawab apakah isian invalid, STOP, atau sah sebagai accepted-risk. Accepted-risk tidak dapat membuat lifecycle impossible menjadi executable.
2. Untuk F-BND, contract menyatakan MAX-R “umumnya tidak binding” karena oracle/partition rows “bukan plaintext economic rows”. Itu unsupported. `copyforward-row-partition-manifest.v1.jsonl` berisi satu row per copied row dengan table name, primary key, partition, reason codes, lineage/closure refs, dan source row digest; complement berisi counts/key digests/row digest/rationale. Meskipun bukan amount rows, object itu production-derived row-level metadata yang dapat mengungkap eksistensi/status entitas. Tidak ada basis untuk pre-clear MAX-R sebagai umumnya tidak binding.
3. F-PROJ disebut derivable sehingga MIN-R teknis optional. Itu hanya benar bila input archive/baseline/partition artifacts, builder/version/config, dan deterministic rebuild proof ikut survive. Contract tidak memodelkan retention dependency graph itu. Rebuild byte-equal sekali pada satu toolchain tidak membuktikan future rebuild setelah input/tooling dihancurkan atau berubah.

**Evidence.**

- Dua sumbu dan conflict language: `docs/ops/artifact-cas-retention-contract-2026-12.md:297-310`.
- Matrix F-BND/F-PROJ: `:315-324`.
- Row partition/complement contents: `docs/ops/copy-forward-engine-design-2026-12.md:1397-1409`.
- Deterministic rebuild/verification EM7+: `docs/ops/em7plus-scale-redesign-2026-12.md:281-290`.
- Federated backup/rebuild dependency: `docs/ops/federated-reporting-bridge-design-2026-12.md:537-546`.

**Koreksi exact.**

1. Tambahkan rule exact: `MAX-R < MIN-R` untuk object/form yang sama adalah invalid decision dan mem-block ratification/implementation; owner hanya boleh menyelesaikannya dengan transformation menjadi object forms berbeda (misalnya plaintext destroyed via crypto-erase, non-plaintext hash-bound manifest retained) yang masing-masing punya MIN/MAX sendiri.
2. Hapus pre-clearance “MAX-R umumnya tidak binding” untuk F-BND. Klasifikasikan tiap artifact schema berdasarkan fields aktual; row-level production-derived metadata wajib punya MAX-R/privacy disposition sadar.
3. Tambahkan retention dependency graph untuk rebuildable artifacts: projection generation hanya disposable bila semua input artifacts, builder/version/config digests, oracle/golden proof, dan restore environment prerequisites tetap dalam MIN-R atau direkonstitusi sebagai retained rebuild capsule.
4. Cleanup enforcement harus graph-aware: tidak boleh destroy input forensic/trust chain hanya karena downstream generation dianggap derivable.

### Blocker 8 — Legal-hold/delete semantics tidak ada

**Severity:** high untuk deletion/destruction correctness.

**Temuan.** Satu-satunya jejak “legal” adalah T-D dapat lebih lama “kecuali owner/legal menetapkan lebih lama”. Itu bukan legal-hold contract. Tidak ada semantics untuk litigation/investigation/regulatory hold, incident hold, owner dispute hold, atau preservation order: scope object, start/end authority, precedence terhadap MAX-R dan cleanup sweep, propagation ke semua replicas/derived copies/backup artifacts, release procedure, witness/evidence, minimization, dan apa yang terjadi pada crypto-erase key destruction.

Konsekuensinya automated/manual retention sweep dapat menghancurkan object yang sedang wajib dipertahankan, atau sebaliknya operator menahan plaintext indefinite tanpa authority dan review. Governance destruction procedure memberi fields dasar tetapi tidak mengintegrasikan hold state.

**Evidence.**

- Contract retention/cleanup sections yang tidak memuat legal hold: `docs/ops/artifact-cas-retention-contract-2026-12.md:295-356`, `:434-465`.
- T-D owner/legal mention only: `:323`; governance source `docs/ops/production-copy-governance-2026-12.md:294-304`.
- Destruction procedure/evidence governance: `docs/ops/production-copy-governance-2026-12.md:306-330`.
- Orphan/incident controls that freeze evidence but do not define legal hold: `docs/ops/production-copy-governance-2026-12.md:331-380`.

**Koreksi exact.**

1. Tambahkan third lifecycle axis atau explicit hold overlay: `HOLD_NONE`, `HOLD_ACTIVE`, `HOLD_RELEASED`, dengan scope refs, legal/owner authority, reason class redacted, start timestamp, review deadline, release approval, witness, dan evidence refs.
2. Rule precedence exact: `HOLD_ACTIVE` mengalahkan MAX-R destruction deadline dan cleanup sweep, tetapi tidak mengubah MIN-R dan tidak menjadi license untuk akses/use baru; violation atau expiry tanpa release review => incident/escalation.
3. Definisikan propagation ke semua replicas, derived copies, backup packages, artifact custody events, dan encryption keys. Crypto-erase key destruction dilarang untuk object under hold.
4. Tambahkan cleanup/destruction evidence fields `holdCheck` dan negative tests: deletion under active hold rejected; release without owner/legal approval rejected; expired-review hold escalated.

### Blocker 9 — Measurement superset salah dimensi/per-domain dan tetap incomplete untuk object storage yang benar

**Severity:** high untuk owner numeric decisions.

**Temuan.** Contract benar menyalin formula copy-forward §20.12 verbatim, tetapi term tambahan artifact-family tidak sound:

1. `retention_accumulation_projection (bytes × durasi MIN-R/MAX-R)` secara dimensional salah. Disk capacity adalah bytes pada suatu waktu, bukan bytes dikali waktu. Untuk object immutable, retention duration tidak mengalikan bytes; untuk growing families, requirement adalah integral/akumulasi growth rate selama retention window dikurangi destruction/cleanup schedule.
2. `replication_copies_multiplier` diberi catatan “per replica domain” tetapi formula tidak domain-indexed. Root/media berbeda dapat punya cluster size, filesystem, dedupe, compression, free-space, dan artifact subset berbeda. Satu `required_free` global dapat undersize removable/offsite domain.
3. Superset tidak memuat storage untuk trust custody packet, WS-04 run/deviation/failure/measurement artifacts, custody event ledgers, replication/index/catalog metadata, relocation journals, CAS refcount/index overhead, dan reseal generations/quarantine copies. Sebagian kecil mungkin byte-nya kecil dibanding chunks, tetapi inventory-driven sizing harus lengkap dan small-file amplification justru menjadi alasan `filesystem_allocation_granularity_slack` ditambahkan.
4. Verification sweep dimasukkan sebagai “term” padahal bukan bytes. Contract mengakuinya, tetapi menempatkannya dalam formula `required_free` membuat unit formula campuran.

**Evidence.**

- Copy-forward authoritative formula/complexity: `docs/ops/copy-forward-engine-design-2026-12.md:1149-1184`.
- Contract copied formula dan superset: `docs/ops/artifact-cas-retention-contract-2026-12.md:383-432`.
- Small-file amplification note: `:418`.
- Trust/WS04 artifacts missing dari inventory: bukti Blocker 1.

**Koreksi exact.**

1. Tulis formula per replica domain: `required_free(domain) = base_copyforward_terms(domain) + artifact_terms(domain) + metadata/custody/index_terms(domain) + drill_scratch(domain) + slack(domain) + margin(domain)`. Quorum aggregate adalah penjumlahan/penilaian lintas domains, bukan multiplier tunggal di satu formula.
2. Ganti `bytes × duration` dengan retention projection time-series: initial bytes plus integral growth rate per class selama MIN/MAX horizon minus scheduled destruction/cleanup, dengan worst-case dan measured confidence.
3. Pisahkan capacity model bytes dari IO/wall-time budget. `verification_sweep_io_headroom` boleh menjadi operational feasibility metric, bukan term dalam `required_free`.
4. Tambahkan terms/rows untuk trust custody, artifact custody ledgers, relocation journals, WS-04 evidence, CAS index/refcount/catalog, quarantine/reseal generations, dan small-file granularity per filesystem/domain.

### Blocker 10 — `controlExportFaithfulness` masih marker prose, bukan contract field exact atau propagation matrix

**Severity:** high untuk C-16/ADV-13/ADV-14 honesty.

**Temuan.** Contract benar tidak memperlakukan C-16 settled dan mengakui export hash-bound tidak terbukti faithful. Tetapi penanganan berhenti pada marker `controlExportFaithfulness: "UNRESOLVED-ADV14"` **“atau naming final amendment”**. Itu belum implementable: tidak ada schema owner, type enum, producer, consumer, required/optional behavior, propagation target, ataupun fail behavior bila marker absent/misspelled. Lane 26 hanya menyebut marker pada cleanup evidence; contract section 2.5 menyebut drill/verification/cleanup, tetapi tidak mengikat replication evidence, inventory rows, backup manifest `casReplicationStatus`, restore drill artifact, WS-04 run manifest, owner packet addendum, atau final closure evidence.

Akibatnya marker dapat hilang tepat di evidence yang owner baca. Lebih buruk, storage layer dapat “benar” secara bytes tetapi downstream menganggap control export final-auditable karena unresolved marker tidak propagate.

**Evidence.**

- Contract unresolved dependency text: `docs/ops/artifact-cas-retention-contract-2026-12.md:131-137`, `:443-448`.
- Cleanup evidence fields tidak memuat dependency marker sebagai required field: `:450-460`.
- Lane 26 test expectation terbatas cleanup: `lane-prompts/post-migration/26-artifact-cas-retention.md:104-128`.
- ADV-13/ADV-14 exact problem: `docs/reviews/ws03-reconciliation-adversarial-2026-12.md:237-268`.
- WS-04 hard dependency register memasukkan ADV-13/14: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:163-164`.

**Koreksi exact.**

1. Tetapkan exact field contract sementara tanpa menunggu amendment: nama canonical, enum values (`UNRESOLVED-ADV14` plus future resolved/amended state), schema owner, required-on classes, serialization location, dan unknown/missing behavior.
2. Tambahkan propagation matrix: artifact inventory row, verification evidence, replication status, drill artifact, cleanup evidence, backup/cas manifest refs, WS-04 run manifest/deviation log, owner evidence packet, closure attestation refs. Missing marker pada `_cf_*` control export class => evidence invalid/incomplete, bukan optional omission.
3. Pisahkan claim levels machine-readable: `bytesVerified`, `hashBound`, `exportFaithfulnessProven`, `dropRecoverySemanticsResolved`. Storage boleh pass bytes/hash tetapi harus fail/no-claim pada faithfulness/recovery sampai amendment upstream.
4. Lane 26 acceptance/tests harus memuat negative test: marker absent/misspelled/not propagated causes fail-closed evidence validation.

### Blocker 11 — Restore/corruption/loss drills belum mencakup failure matrix storage yang menentukan operational survival

**Severity:** high untuk XG-23 operational acceptance.

**Temuan.** Drill scope contract mencakup single artifact restore, full restore order, deterministic projection rebuild, corrupt-copy repair, dan degraded behavior. Itu perlu tetapi tidak cukup untuk integrated artifact storage. Missing minimum scenarios:

1. artifact root hilang tetapi database anchor ada; database anchor hilang tetapi artifact bytes ada; custody catalog hilang; ketiganya hilang dalam kombinasi berbeda;
2. corruption satu byte pada copy pertama selama O23-W2 lag window sebelum copy kedua verified;
3. stale/forked replica rejoin setelah reseal generation baru atau catalog fork;
4. offsite replica lag/rotasi tidak current saat restore dimulai;
5. wrong environment/dataClass/artifactPurpose artifact diberikan ke restore drill/production chain;
6. restore gagal karena insufficient scratch space/path too long/filesystem semantics, dengan machine-readable environmental failure;
7. custody/key unavailable, expired/compromised epoch, witness/catalog chain mismatch;
8. relocation/custody chain gap selama restore;
9. quarantine/reseal generation preservation: corrupt/uncertain final tidak dihapus/ditimpa;
10. `_cf_*` export present tetapi faithfulness unresolved; drill harus no-claim, bukan pass final-auditable.

WS-04 failure taxonomy dan signing negative drills sudah memiliki banyak class/failure expectations itu; contract tidak mengintegrasikannya menjadi drill matrix XG-23.

**Evidence.**

- Contract drill matrix: `docs/ops/artifact-cas-retention-contract-2026-12.md:283-293`.
- Federated restore order/backup refs: `docs/ops/federated-reporting-bridge-design-2026-12.md:537-546`.
- WS-04 failure taxonomy: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:651-700`.
- Signing artifact/key/custody negative drills: `docs/ops/signing-trust-custody-runbook-2026-12.md:1399-1436`.
- Production-copy incident/loss classes: `docs/ops/production-copy-governance-2026-12.md:360-380`.

**Koreksi exact.**

1. Tambahkan drill matrix loss/corruption di atas sebagai minimum non-owner-optional, masing-masing dengan setup, expected state machine transition, expected evidence, allowed recovery, dan forbidden action.
2. Drill artifact schema harus memuat composite trust inputs (artifact bytes, database anchor, custody catalog/fingerprint, environment triplet) dan bukan hanya wall time/byte counts.
3. Tambahkan negative pass criterion: drill tidak pass bila restoration “works” dengan artifact tetapi trust/custody input absent; hasilnya harus fail-closed/quarantine.
4. Integrasikan `_cf_*` unresolved marker sebagai drill output wajib sampai ADV-14 amendment.

### Blocker 12 — Hard-dependency STOP semantics tidak exact: lane 26 dapat mulai membangun di atas registry/semantics yang upstream sendiri menyatakan blocked

**Severity:** high untuk dispatch correctness.

**Temuan.** Contract/lane 26 benar memiliki owner-gate/freeze/measurement STOP. Tetapi itu bukan seluruh hard dependency. Owner packet R4 sendiri menyatakan artifact registry R4 final, disposition ADV-01..ADV-19, supplemental EM7+ gates, dan keberadaan evidence masih pending. WS-04 precondition 12 mengenumerasi amendment/binding minimum yang harus ditutup sebelum phase terkait, termasuk ADV-05/06 artifact registry, ADV-11 EM6 boundary-awareness, ADV-12 WS-01 cost reconstruction interface, ADV-13/14 control export, ADV-17 route proof, ADV-19 ordering. Contract hanya menonjolkan ADV-14/ADV-15 dan absent/proposal rows; lane 26 tidak punya dependency matrix yang menyatakan dependency mana mem-block implementation storage, mana hanya rehearsal, mana production.

Ini berbahaya karena lane 26 dapat “successfully” mengimplementasikan inventory/replication/verification atas schema artifact yang masih berubah atau belum sah, lalu evidence measurement WS-04 invalid karena upstream binding absent. Sebaliknya blanket STOP untuk semua ADV juga mungkin terlalu luas; yang dibutuhkan adalah stop-scope exact.

**Evidence.**

- Lane 26 preconditions: `lane-prompts/post-migration/26-artifact-cas-retention.md:7-34`.
- Contract residual dependencies: `docs/reviews/artifact-cas-retention-r1-2026-12.md:110-118`.
- Owner packet completeness warning: `docs/reviews/owner-packet-r4-2026-12.md:14-25`.
- WS-04 hard dependency precondition 12: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:149-165`.
- WS-04 conflict authority STOP rule: `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md:8-31`.
- ADV-11/ADV-12 evidence: `docs/reviews/ws03-reconciliation-adversarial-2026-12.md:205-235`.

**Koreksi exact.**

1. Tambahkan hard-dependency matrix pada contract/lane 26 dengan columns: dependency ID, authoritative artifact/amendment required, blocks `storage-schema implementation`/`storage-drill`/`WS-04 rehearsal`/`production signing`/`production GO`, current status, acceptable temporary fixture scope, dan exact STOP output.
2. Minimum rows: ADV-05/06 artifact registry canonical spelling/schema ids, ADV-11 EM6 boundary-awareness/downstream verifier, ADV-12 WS-01 cost reconstruction proof, ADV-13/14 `_cf_session`/faithful export/recovery, ADV-15 `exactGenesisDigest`, ADV-17 route constraint proof, ADV-19 ordering/canonical movement ordinal, XG-25 custody packet, EM7+ proposal ratification rows.
3. Bedakan dengan tegas: storage primitives generic (locator/write-once/replication) boleh fixture-only bila owner unfreeze; artifact-specific schema/inventory/enforcement harus STOP sampai authoritative schema/binding ada; rehearsal/production evidence tidak sah tanpa binding.
4. Lane 26 acceptance harus menyatakan blocked dependencies dalam final report; tidak boleh menyembunyikan di residual prose umum.

## 3. Attack-surface disposition matrix

| Attack surface | Disposition | Blocker |
|---|---|---|
| Enam artifact families completeness | **fail** — enam label ada, tetapi object hard lifecycle/custody/migration tidak lengkap | 1 |
| Distinct trust anchors | **partial/fail** — mekanisme dipisah prose, tetapi composite availability dan custody verification tidak dimodelkan | 2, 3 |
| EM7 proposal-pending separation | **pass-with-caveat** — status proposal jujur dan bukan implementation claim; tetap menunggu ratification/dependency matrix | 12 |
| Absent/pending adversarial classes honesty | **partial** — placeholder ada, tetapi registry tidak lengkap dan STOP scope belum exact | 1, 12 |
| MIN-R forensic floor vs MAX-R privacy ceiling | **partial/fail** — framing benar, validation conflict dan retention dependency belum executable | 7 |
| Legal hold/delete semantics | **fail** — absent | 8 |
| Content seal vs availability quorum | **partial** — konsep benar, machine semantics belum exact | 5 |
| Degraded seal behavior | **fail/partial** — prohibition tidak enforceable tanpa state/read matrix dan crash semantics | 5 |
| Copy-forward §20.12 measurement terms | **partial/fail** — base formula verbatim benar, superset salah/ incomplete | 9 |
| C-16/ADV-13/ADV-14 unresolved handling | **partial** — tidak ditutup palsu, tetapi marker tidak implementable/propagated | 10 |
| `controlExportFaithfulness` | **fail** — prose marker, bukan field contract | 10 |
| Exact digest invalidation | **fail** — write/checkpoint post-hash invalidation absent | 4 |
| Migration artifact lifecycle | **fail** — artifact pair/consumption/reseal lifecycle absent | 1, 4 |
| Storage corruption/loss/restore drills | **fail/partial** — drill matrix terlalu sempit untuk loss/trust/custody cases | 11 |
| Hard-dependency STOP semantics | **fail/partial** — owner/freeze STOP ada, upstream dependency stop-scope absent | 12 |

## 4. Hal yang dinilai sudah benar dan tidak diserang ulang

1. Contract tidak memilih opsi owner dan tidak mengisi numeric owner-open; ini konsisten dengan owner-packet R4.
2. Lima trust mechanisms tidak dicampur pada level vocabulary, dan C-CTL dinyatakan bukan trust anchor.
3. EM7+ `proposal-pending-ratification` dan ADV-06 `absent-pending-amendment` tidak diklaim schema-defined; ini lebih jujur daripada inventory yang mengarang schema.
4. C-16 tidak diperlakukan settled; contract explicitly mengakui pre-drop digest dan contradictory recovery semantics.
5. Governance §11.1 benar dibaca sebagai privacy maximum/default, bukan forensic minimum.
6. Formula copy-forward §20.12 dasar disalin verbatim, bukan diganti formula lebih lemah.
7. USB backup gap untuk external artifact bytes diakui; tidak ada klaim artifact ikut rotasi USB.

Hal-hal ini mengurangi risiko, tetapi tidak menutup blockers di atas.

## 5. Required correction order

Urutan koreksi yang aman:

1. **Object model dulu:** tutup Blocker 1/2/3/4 sebelum owner diminta mengisi XG-16/XG-17/XG-23 detail. Owner tidak dapat memilih retention/replication untuk object yang tidak ada di model.
2. **Machine semantics:** tutup Blocker 5/6/10/12 agar lane 26 memiliki implementable state, taxonomy, marker, dan dependency STOP exact.
3. **Retention/deletion correctness:** tutup Blocker 7/8 sebelum matrix owner disusun.
4. **Measurement/drill:** tutup Blocker 9/11 sebelum numeric evidence rehearsal dianggap input owner.

Jangan mengubah owner packet atau melakukan ratifikasi atas nama owner. Amendment authoritative harus melalui lane desain yang berwenang; dokumen ini hanya audit adversarial.

## 6. Verifikasi lane audit docs-only

Write scope dispatch: tepat satu file baru ini. Tidak ada edit file lain. Tidak ada implementation, push, merge, owner decision, freeze opening, atau production claim.

Verifikasi yang dijalankan untuk lane audit ini:

```text
git diff --check: PASS (output kosong)
npm run verify: tidak dijalankan — dilarang oleh dispatch; parent verification tetap serial
```

Freeze count/impact: **zero** terhadap `src/`, `scripts/`, `package.json`, `package-lock.json`.
