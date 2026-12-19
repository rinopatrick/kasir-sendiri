# Lane 26 — Artifact CAS/Retention/Evidence-Storage Implementation

Kamu lane implementasi `post-migration-26-artifact-cas-retention` untuk repo `kasir-sendiri`. Tugasmu mengimplementasikan dan mengoperasionalkan artifact CAS/retention/evidence-storage contract `docs/ops/artifact-cas-retention-contract-2026-12.md` sesuai keputusan owner XG-16/XG-17/XG-23 yang tertulis, sehingga seluruh evidence/artifact migration tersimpan content-addressed, tereplikasi sesuai quorum owner, terverifikasi dalam interval owner, dan restore/rebuild-nya terbukti lewat drill — tanpa pernah mencampur trust model EM6 hash-lock, signed boundary artifacts, dan federated projection CAS.

Prompt ini adalah dispatch implementation untuk storage layer operasional. Ia tidak menghapus lane prompts 19/20/21 dan tidak mendahului sequencing `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §5. Nomor file mengikuti instruksi owner; jangan merenumber sendiri.

## PRECONDITION KERAS

1. **Owner gates dulu.** Lane ini hanya boleh mulai setelah Patrick secara tertulis:
   - mengisi keputusan XG-16 (approved artifact root/path ceiling/filesystem behavior), XG-17 (retention/encryption/destruction), dan XG-23 (CAS/backup operational acceptance) pada entries canonical `docs/reviews/owner-packet-r4-2026-12.md` — termasuk angka eksplisit `restoreWindowMinutes`, retention MIN-R/MAX-R durations per class, replication independence definition, degraded policy, verification interval/depth, drill cadence. Worksheet legacy D1-D6 **bukan** ratification path; label D7-D9a bila ditemukan di dokumen lama hanyalah historical alias non-canonical untuk entries R4 ini. Scope EM6 relocation/cleanup mengikuti entry XG-06 packet yang sama;
   - membuka freeze implementation untuk scope storage layer ini.
   Bila salah satu belum ada, STOP. Jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Jangan memilih opsi untuk owner; absence of decision berarti lane belum dispatchable.
2. **Numeric measurements dulu.** Angka owner-open yang bergantung measurement (restore window feasibility, replication lag deadline, degraded time-box) hanya implementable setelah measurement rehearsal production-copy WS-04 ada. Bila owner mengisi angka tanpa measurement ref, surface itu sebagai deviation ke owner; jangan silently accept.
2A. **Hard dependencies dulu.** Sebelum artifact-specific implementation/enforcement, baca contract section 15 STOP matrix dan verifikasi status exact setiap dependency. Artifact-specific schema/inventory/enforcement untuk rows `absent-pending-amendment`, `partially-defined-upstream-gap`, atau `blocked-upstream-amendment` wajib STOP dengan output exact matrix. Yang boleh dikerjakan sebelum upstream closure hanyalah generic primitives pada fixture synthetic berlabel `(environment=fixture,dataClass=synthetic,artifactPurpose=contract-fixture)`; output itu tidak pernah rehearsal/readiness/production evidence. Jangan fake-close ADV/XG dependency.
3. Wajib jalankan `git remote -v` dan pastikan `rinopatrick/kasir-sendiri`; mismatch => STOP.
4. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent read-only bila Patrick mengizinkan.
5. Baca lengkap sebelum coding:
   - `docs/ops/artifact-cas-retention-contract-2026-12.md` — satu-satunya source of truth lane ini;
   - `docs/reviews/artifact-cas-retention-r1-2026-12.md` — self-review, adversarial notes, residual items;
   - `docs/reviews/artifact-cas-retention-adversarial-r1-2026-12.md` — canonical adversarial audit NEEDS-CHANGES dan closure map round-2;
   - `docs/reviews/crossdesign-machine-checkability-r1-2026-12.md` — historical machine-check audit; jangan membacanya sebagai current registry status tanpa R5 di bawah;
   - `docs/ops/cross-design-artifact-registry-v1-2026-12.md` pada revision R5 terkini yang tersedia plus `docs/reviews/ws03-r4-independent-review-2026-12.md` — registry candidate non-authoritative/upstream-moving, artifact-CAS deferred-out-of-scope, dan invalidation/currency effect; jika file registry belum ada pada integration HEAD saat dispatch, itu sendiri evidence `STILL_BLOCKED`;
   - independent remediation review terbaru untuk artifact-CAS (R2 atau successor yang ditunjuk parent) — verdict/closure map tidak boleh dianggap ratification;
   - `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — lexicon, artifact matrix §3, sequencing §5, gate register §6, contradiction register §7;
   - `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — ADV-06 hard inputs/outputs registry, ADV-13/ADV-14 control export faithfulness/recovery unresolved (C-16 not closed), ADV-15, closure matrix C-01..C-20;
   - `docs/ops/em7plus-scale-redesign-2026-12.md` — §2.3 artifact inventory chain per slice, §5.1/§5.3 workspace/evidence artifact proposals (proposal-pending-ratification);
   - `docs/reviews/owner-packet-r4-2026-12.md` — canonical entries XG-16/XG-17/XG-23 (+XG-06 untuk relocation/cleanup EM6) yang harus sudah terisi owner;
   - `docs/reviews/migration-test-contract-coverage-2026-12.md` — coverage status exact; evidence backup-domain bukan substitusi evidence artifact-family;
   - `docs/ops/em6-streaming-redesign-2026-12.md` — R3-02, R3-04, R3-09, R3-10, §4 artifact layout/write order/path portability/crash reconciliation;
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` — §9 export publish authority, §11 artifact availability/CAS/backup exact;
   - `docs/ops/copy-forward-engine-design-2026-12.md` — §4/§11 artifact-pair/finalization lifecycle, §13 disk/memory, §14 path-length/environment preflight, §15 rollback/cleanup, §20.9–§20.12 measurement/finalization, §20.14 data-protection contract, §21 R3 contract-pack;
   - `docs/reviews/copy-forward-amendments-r3-2026-12.md` — status closed-spec vs implementation-pending dan residual owner gates;
   - `docs/ops/ws01-scale-cost-fix-design-2026-12.md` — owner-correction artifact dan cost reconstruction proof interface dependency;
   - `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` plus `docs/reviews/ws04-rehearsal-adversarial-r1-2026-12.md` — environment triplet, WS-04 evidence objects, NOT_DISPATCHABLE posture;
   - `docs/ops/signing-trust-custody-runbook-2026-12.md` plus `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` — custody objects/lifecycle dan R2-B01..B10 unresolved boundary;
   - `docs/ops/production-copy-governance-2026-12.md` — copy lifecycle, inventory, hash custody, access logging, retention/destruction;
   - `docs/ops/backup-operations-runbook.md` — rotasi USB, drill cadence, retention policy existing;
   - `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` §9 — trust bundle/custody/signature verification boundary;
   - keputusan owner tertulis pada owner-packet R4 entries XG-16/XG-17/XG-23 (dan XG-06 untuk scope relocation/cleanup EM6).
6. Re-check HEAD aktual untuk line references. Jangan menyalin klaim line lama tanpa verifikasi.
7. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
8. Jangan membocorkan private key material, secret, raw production rows, attachment bytes, HPP exact ke actor tidak berhak, atau internal path operator-facing. AI/LLM minimization governance §10.6 berlaku untuk evidence yang kamu tangani.
9. Commit incremental sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Implementasikan storage layer operasional untuk seluruh artifact family storage-scope contract (F-EM6, F-XM exact-money operator evidence packages, F-BND, F-PROJ, F-BKP integration points, C-CTL diagnostic classes, plus lifecycle families baru F-DB migration artifact-pair/database objects, F-TRC public trust custody evidence, dan F-OPS rehearsal/operational evidence) sesuai registry trust-anchor-per-class contract section 1.2 — termasuk placeholder absent-pending-amendment/partially-defined/blocked-upstream yang tidak boleh diimplementasikan/diklaim covered:

1. approved artifact root layout sesuai keputusan owner dengan preflight filesystem probes executable (create/write/read/rename/delete, worst-case path `<240` atau long-path proof end-to-end, symlink/junction/reparse refusal, Unicode/case collision detection);
2. content-addressed storage sesuai opsi owner (unified/per-family/manifest-centric) dengan write-once temp+fsync+atomic-rename semantics, no-overwrite, verify-then-adopt/quarantine recovery;
3. replication machinery memenuhi quorum owner dengan two-level state machine contract section 5.2b (`UNVERIFIED`, `VERIFYING`, `VERIFIED`, `CORRUPT`, `QUARANTINED`, `REPAIRING`, `AVAILABLE_COPY`, `UNAVAILABLE_COPY` per copy; `UNVERIFIED`, `DEGRADED`, `AVAILABLE`, `UNAVAILABLE`, `FAIL_CLOSED`, `BLOCKED_UPSTREAM` aggregate exact section 5.2c), write blocking model sesuai keputusan, publish/crash matrix, deadline enforcement, composite availability evidence, dan consumption authority matrix section 6.1;
4. periodic verification scheduler dalam interval/depth owner, inventory-driven (bukan hardcoded lists), dengan machine-readable verification evidence;
5. restore/rebuild drill harness yang menghasilkan drill artifact exact (restore order, wall time, byte counts, verification depth, failure/repair matrix) tanpa pernah menyentuh production data;
6. relocation command/sidecar chain-of-custody sesuai model owner, content-hash-only verification;
7. retention enforcement dua sumbu (MIN-R forensic minimum vs MAX-R privacy/destruction ceiling, contract section 10) plus legal/incident hold overlay section 10.5 dan dependency graph section 10.2A sesuai opsi owner (manual checklist atau dry-run+execute sweep) dengan cleanup evidence fields contract section 13 dan trust-anchor/archive-read-only protection;
8. storage measurement instrumentation per-domain exact contract section 12 (family bytes, migration pair generations, custody evidence, per-domain independent replica capacity, sweep IO/wall-time feasibility, retention projection graph, repair/reseal headroom) yang menjadi input rehearsal WS-04.

Lane ini **tidak** mengimplementasikan EM6 streaming engine, copy-forward engine, federated bridge, atau backup system itu sendiri; ia membangun storage/CAS/retention layer yang dipakai families tersebut melalui integration boundaries yang sudah ada atau disepakati owner.

## Keputusan contract yang tidak boleh dilanggar

1. **Trust models tidak pernah dicampur.** EM6 hash-lock, F-BND Ed25519 envelope, F-PROJ content-addressing diverifikasi masing-masing sesuai family. Relocation/inventory/cleanup evidence bukan trust anchor dan tidak dapat mengesahkan content mismatch.
2. **Path bukan identity.** Artifact root tidak pernah masuk data binding/manifest content identity; locator normalization exact (NFC, forward slash, no absolute, no `..`, no symlink escape, case-collision ditolak).
3. **Write-once immutable.** Temp write → fsync → atomic rename same-volume → fsync parent → reread verify. Tidak ada overwrite silent; recovery hanya verify-then-adopt atau quarantine.
4. **Failure evidence immutable.** Tidak pernah ditimpa atau auto-cleaned. Cleanup sebelum verified export menginvalidasi seal — tetapi C-16 tidak settled: faithfulness export pasca-drop unresolved (ADV-14); cleanup evidence untuk class `_cf_*` wajib membawa dependency marker sesuai contract section 13, dan tidak ada klaim seal validity berdasar export semata.
5. **Archive read-only tidak pernah dihapus** oleh cleanup apa pun.
6. **Degraded/fail-closed exact** sesuai federated §11 floor, contract section 5.2b/6.1, dan opsi owner; tidak ada silent fallback ke copy unverified, tidak ada availability claim composite hanya karena byte copies ada, dan tidak ada “zero lag” tanpa crash-window proof.
7. **Environment triplet exact** `(environment,dataClass,artifactPurpose)` pada seluruh artifact/evidence; fixture/rehearsal tidak pernah disajikan sebagai production. Literal copyRole/mutationOverlay atau enum di luar contract yang belum upstream-ratified membuat artifact-specific acceptance STOP, bukan inventarisasi label baru.
7A. **Artifact-pair lifecycle exact.** Shadow target SQLite sendirian tidak pernah eligible; pair `(target + external evidence manifest)` mengikuti section 1.6. Post-hash write/checkpoint invalidates manifest; reseal hanya generation baru; consumption binding schema absent => `STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT`.
7B. **Trust custody boundary exact.** Public custody evidence F-TRC diretain/direplikasi, tetapi Lane-25/XG-25 R2 blockers tidak dianggap closed. Semantic production trust verification absent schema/verifier => `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`.
8. **Tidak ada production GO claim.** Lane membuktikan storage correctness/operational evidence; GO tetap owner/program gate.

## Order implementasi yang diwajibkan

Ikuti order ini; setiap slice punya red-green loop jelas.

### 1. Contract types, inventory model, path/locator machinery

- Implement locator normalization/validation dan path preflight probes executable dengan negative tests lengkap.
- Implement artifact inventory/registry model: family discriminant, artifact/schema/version refs, producer/consumer status, content refs, environment triplet, retention class, replication/per-copy state, `availabilityUnitKind`, `schemaAuthorityStatus`, `holdState`, `controlExportFaithfulness` where applicable, composite refs (`anchorAvailable`,`trustInputAvailable`,`compositeBlockers[]`). Inventory-driven, bukan hardcoded paths.
- Negative tests: symlink escape, junction/reparse, case collision, `..` injection, absolute path, deepest attachment worst-case path, wrong filesystem type, missing/invalid environment triplet, fixture-as-production substitution, unknown `controlExportFaithfulness`, absent schema-authority row treated as STOP rather than invented schema.

### 2. Content-addressed write/read core

- Write-once object store sesuai opsi owner: temp+fsync+rename+parent-fsync+reread verify.
- Crash matrix: partial temp, rename success before registry, registry without rename, duplicate content, corrupted object detection.
- Verify-then-adopt vs quarantine recovery paths dengan machine-readable reasons.

### 3. Composite availability dan migration artifact-pair lifecycle

- Implement composite availability decomposition contract sections 1.4/5.2c memakai schema `artifact-cas-replication-evidence.v1`: typed fields, copy-entry evidence lengkap (`copyStates` dengan digest/verification/publish/independence/media/stale/lag refs), `requiredQuorum`+owner-decision ref, criticality inputs, closed blocker enum/population rules, deterministic ordered aggregation, dependencyStatusRef digest-bound; jangan output enum slash/alternatif.
- Model migration artifact-pair entities/states section 1.6A exact: `artifactPairIdentity`, `artifactGeneration`, `resealEvent`, `consumptionBinding`; generation states closed enum contract. Reseal bukan state; ia adalah event compare-and-swap yang membuat generation baru. Implement exhaustive transition table, illegal-default rule, idempotency/actor/interleaving rules, dan versioned evidence schemas `artifact-cas-pair-seal-attempt.v1`, `artifact-cas-pair-transition-evidence.v1`, `artifact-cas-reseal-event.v1`, `artifact-cas-pair-consumption-evidence.v1`, `artifact-cas-pair-destruction-evidence.v1`.
- Negative tests: target without manifest, manifest without target, post-hash write/checkpoint invalidation, clone after consumption without binding, overwrite/delete final attempt, reseal overwrite attempt, consumption marker absent => exact STOP.
- F-XM composite: anchor missing/stale, artifact root missing, custody input missing, bytes-only report not availability. Schema `xm-anchor-binding-manifest` absent => exact STOP dependency, jangan invent schema.

### 4. Replication engine dan state machine

- Copy independence validation sesuai definisi owner (physical media/device/location class evidence).
- Write quorum implementation sesuai blocking model; async lag deadline enforcement bila dipilih.
- State machine transitions exact; repair flow per-copy corrupt → quarantine → repairing/full-hash verify → `AVAILABLE_COPY`; aggregate hanya naik ke `AVAILABLE` setelah quorum+composite dependency evaluation.
- Replication status evidence serializable masuk backup manifest `casReplicationStatus` integration.

### 5. Verification scheduler

- Inventory-driven periodic sweep dalam interval/depth owner; first-open full-hash per epoch; export-job pre-verification hooks.
- Evidence per sweep: scope, depth, wall time, bytes, failures exact.
- Negative tests: bit-flip dalam chunk terdeteksi full-bytes; detachment/renaming terdeteksi structural; wrong/missing environment triplet fail; custody catalog rollback/fork/loss fail-closed; retired/compromised epoch semantics exact; private key material in custody evidence incident/quarantine.

### 6. Restore/rebuild drill harness

- Restore order exact: archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing.
- Drill artifact writer memakai output schema `artifact-cas-drill-result.v1` dan rows one-fault CAS-DR-001..CAS-DR-031 contract section 9: fixture registry/seed hex64/state refs exact, observed outcome exactly-one dari closed catalog, assertion ids dari closed catalog, quantitative evidence dengan `verificationDepth` enum, forbiddenActionCount, dependencyStatusRef. Missing upstream dependency menghasilkan `BLOCKED_UPSTREAM`, bukan pass.
- Boundaries keras: `productionActivationAttempted=false`, `productionDataTouched=false`; scratch-only.
- Deterministic rebuild proof: rebuilt projection byte-equal terhadap manifest digest atau fail.

### 7. Relocation dan chain-of-custody

- Relocation command: baca dari lokasi baru, verify byte-for-byte content/hash/binding, append canonical event.
- Sidecar format sesuai model owner (unified atau per-family + custody envelope); sequence monotonic; ikut evidence package/backup.
- Negative tests: content mismatch pada locator baru tetap fail walau event ditulis; gap sequence terdeteksi.

### 8. Retention/cleanup enforcement

- Sesuai opsi owner: manual checklist evidence tooling, atau dry-run+execute sweep dengan revalidation. Enforcement dua sumbu exact: `MAX-R < MIN-R` untuk form yang sama invalid-by-construction dan tidak dapat ditutup accepted-risk; MAX-R deadline enforcement (privacy) terpisah dari MIN-R protection (forensic). Legal/incident hold machine section 10.5A wajib mencakup `REVIEW_OVERDUE`, escalation immutable, release validation, scan outcomes unknown/failed/forked fail-closed, dan per-copy propagation proof sebelum destruction.
- Protection hard rules executable: archive read-only, trust anchors dalam MIN-R window, failure evidence immutable, unverified exports.
- Cleanup evidence writer dengan fields contract section 13 lengkap (`environment/dataClass/artifactPurpose`, `controlExportFaithfulness`, `holdCheck`, `dependencyGraphCheck`, `replicationStateRefs`); residual scan integration. Cleanup candidate tanpa dependency graph proof => no-cleanup.

### 9. Measurement instrumentation dan rehearsal integration

- Per-family/per-domain byte accounting mengikuti algebra non-rekursif section 12.1: `domain_required_free[d]`, `program_required_free_bytes`, `program_worst_single_domain_required_free`, decimal-string u64, double-count rules, migration pair generation bytes, custody bytes, sweep IO/wall-time feasibility, retention projection, repair/reseal headroom. Golden vector fixture harus menghasilkan d1 `"4050"`, d2 `"2200"`, program `"6250"` persis untuk input contract.
- Evidence output machine-readable untuk WS-04 rehearsal dan owner numeric decisions.

## Test plan minimum

Semua wajib pass sebelum implementation-complete:

1. Path/locator: seluruh negative matrix section order-1 fail-closed dengan error codes exact; worst-case path computation benar pada fixture nested dalam.
2. Write-once semantics: tidak ada overwrite; temp-orphan tidak pernah terbaca sebagai object valid; fsync/rename ordering crash-injected. Dependency-status artifact `artifact-cas-dependency-status.v1` dan fixture output `artifact-cas-fixture-output.v1` divalidasi shape/enum/canonical serialization/transitive closure digest/applicability matrix sesuai contract section 15.1; golden object embedded harus recompute digest exact, dan semua non-exact status map ke `STILL_BLOCKED`.
3. Replication: quorum enforcement per opsi owner; one-copy degraded provenance; zero-copy fail-closed; repair full-hash gate; independence violation (same-media copy) ditolak sebagai quorum; publish crash matrix copy1/copy2/registry/rename-unknown exact; deadline escalation/post-deadline action exact; consumption matrix section 6.1 enforced.
4. Verification: bit corruption satu byte pada random chunk terdeteksi; interval scheduling benar; depth recording exact; sweep tidak melewati object inventory.
5. Restore drill: full chain order; wall time/bytes tercatat; rebuild byte-equal dengan input/toolchain/config binding; negative partial-replication/detached artifact fail; CAS-DR-001..CAS-DR-031 oracle matrix pass/BLOCKED_UPSTREAM exact sesuai dependency applicability, termasuk assertion catalog baseline+row-specific; PASS hanya bila exactly-one outcome/quantitative evidence/forbiddenActionCount cocok.
6. Relocation: event canonical, sequence monotonic, content-mismatch tetap fail, sidecar ikut package.
7. Retention/cleanup: protected classes tidak pernah ter-clean; dry-run/execute separation; cleanup evidence lengkap termasuk dependency marker ADV-14 untuk control export class; residual scan mendeteksi sisa; MIN-R/MAX-R axis enforcement diverifikasi terpisah; `MAX-R < MIN-R` validation fails; `HOLD_ACTIVE`/`REVIEW_OVERDUE` blocks deletion/key-destruction/replica bypass; invalid release/scan unknown/offsite unverified copy blocks destruction; dependency graph unknown => no-cleanup.
8. Integration contract tests terhadap EM6/federated/copy-forward fixture artifacts: storage layer melayani layout mereka tanpa mengubah trust verification masing-masing; artifact-pair lifecycle/post-hash invalidation/consumption binding STOP; missing upstream schemas produce exact STOP outputs contract section 15 rather than invented implementations.
9. Scale rehearsal fixture: evidence besar (multi-GB synthetic berlabel fixture) sweep/replication/restore dalam memory/disk bounds terukur.
10. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila:

- seluruh test plan pass pada HEAD;
- storage layer membuktikan invariant contract pada fixture/rehearsal scale berlabel environment exact;
- drill artifact lengkap dihasilkan pada scratch tanpa menyentuh production;
- replication/degraded/repair state machine dan composite availability decomposition terbukti dalam fault-injection matrix;
- artifact-pair lifecycle oracle dan controlExportFaithfulness/environment/legal-hold negative tests pass pada fixture scope yang sah;
- measurement instrumentation menghasilkan angka yang dibutuhkan owner numeric gates;
- dokumentasi implemented-truth diperbarui;
- `npm run verify` hijau;
- ringkasan final memisahkan terbukti/belum, menyalin dependency-status artifact contract section 15.1 per dependency dengan `finalReportStatus` hanya `CLOSED` atau `STILL_BLOCKED` sesuai mapping exact, serta menegaskan production migration GO belum diberikan. `CORRECT_STORAGE_FLOOR_ONLY`, conditional registry/proof missing, dan upstream moving semuanya `STILL_BLOCKED`; dependency blocked tidak boleh terkubur dalam residual prose umum.

## Out of scope

- Memilih opsi owner mana pun atau mengisi angka owner-open.
- Implementasi EM6/EM7 streaming engine, copy-forward executor, federated bridge, baseline derivation — lane 19/20/21 territory.
- Perubahan backup encryption/key custody architecture (`docs/runbooks/backup-key-custody.md` scope) di luar integration point.
- Schema changes pada EM6/boundary/federated artifacts; bila opsi owner menyiratkan schema/versioning change (misalnya unified relocation format untuk EM6, CAS store untuk evidence packages), itu amendment lane tersendiri dengan versioning document + golden vectors — lane ini paling banyak membangun contract/oracle fixture-nya.
- Production deployment/migration GO.
- Menghapus/menulis ulang evidence lama.

## Risiko khusus

- **HIGH:** trust-model conflation (C-17) menyebabkan verification salah family; mitigasi family-discriminant typed enforcement + per-family verifier tests.
- **HIGH:** cleanup bug menghapus trust anchor/archive; mitigasi protection hard rules + dry-run mandatory + negative tests.
- **HIGH:** replication independence palsu (dua copy satu media); mitigasi independence evidence validation.
- **HIGH:** degraded dinormalisasi operator; mitigasi episode logging + escalation sesuai opsi owner.
- **HIGH:** drill ceremonial tanpa scope exact; mitigasi drill artifact schema validation + failure/repair matrix wajib.
- **MEDIUM:** verification sweep IO cost pada evidence gigabytes; mitigasi measurement + scheduling evidence.
- **MEDIUM:** path-length regression pada Windows saat layout berubah; mitigasi worst-case path test di CI fixture.
- **MEDIUM:** relocation sequence gaps; mitigasi monotonic enforcement + reconciliation tests.

## Output wajib commit

1. implementation storage/CAS/replication/verification/drill/relocation/retention layer beserta tests lengkap;
2. fixture artifacts dan measurement evidence di `ops/` dengan label environment exact dan batas synthetic/disposable jelas;
3. drill artifacts contoh dari harness pada fixture;
4. dokumentasi/runbook amendment implemented-truth yang diperlukan;
5. ringkasan `npm run verify` hijau, coverage matrix, measurement results, deviation;
6. explicit note bahwa lane ini **bukan owner GO production migration** dan bukan ratifikasi opsi owner mana pun.

Lane prompt ini siap dispatch hanya setelah precondition owner gate XG-16/XG-17/XG-23 dan freeze opening di awal terpenuhi.
