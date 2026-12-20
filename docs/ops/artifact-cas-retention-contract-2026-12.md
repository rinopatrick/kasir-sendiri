# Artifact CAS/retention/evidence-storage contract — 2026-12

Tanggal: 2026-12
Lane: `plan-artifact-cas-retention-contract`
Status: **docs-only design contract untuk XG-16/XG-17/XG-23; berisi opsi dan consequence exact; BUKAN keputusan owner; BUKAN implementation-ready claim; BUKAN production GO**
Freeze: dipatuhi. Dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Authority dan cara membaca

1. Dokumen ini adalah design contract untuk tiga owner/operational gates pada register lintas desain `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` §6:
   - **XG-16** — approved artifact root/path ceiling/filesystem behavior untuk evidence/copy packages (sumber: copy-forward owner decision 3);
   - **XG-17** — retention/encryption/destruction policy untuk production copies/evidence (sumber: copy-forward owner decision 4; EM6 G-R3-D);
   - **XG-23** — CAS/backup operational acceptance: replication quorum, degraded policy, verification interval, owner-chosen restore window, drill evidence (sumber: federated OG-FB-07).
2. Cross-design authority tetap `ws03-cross-design-reconciliation-2026-12.md`. Dokumen ini tidak mengubah vocabulary, artifact matrix, sequencing, atau gate register di sana. Bila teks di sini bertentangan dengan dokumen itu, dokumen itu menang dan lane berikutnya wajib minta amendment, bukan silent alias.
3. Dokumen integrasi yang menjadi konteks authoritative tambahan lane ini (wajib dibaca bersama dokumen ini):
   - `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` — audit adversarial R3; khususnya ADV-06 (hard inputs/outputs registry incomplete), ADV-14 (pre-drop control-plane faithfulness/recovery unresolved), dan closure C-16 *not closed as implementable contract*;
   - `docs/ops/em7plus-scale-redesign-2026-12.md` — inventory artifact exact-money chain current per slice dan proposal artifact versioned EM7+ (§2.3/§5.3);
   - `docs/reviews/owner-packet-r4-2026-12.md` — **canonical owner routing** untuk XG-16/XG-17/XG-23; worksheet ini menggantikan worksheet D1–D6 lama untuk migration;
   - `docs/reviews/migration-test-contract-coverage-2026-12.md` — coverage contract-vs-tests; khususnya status XG-16/XG-17/XG-23 sebagai EXEC-PARTIAL(+MISLEADING) — evidence backup-domain tidak boleh diperlakukan sebagai evidence artifact-family migration.
4. **Dokumen ini tidak memilih policy final.** Setiap owner-open parameter disajikan sebagai opsi dengan consequence exact. Keputusan hanya boleh dibuat owner melalui owner-packet R4 canonical (lihat section 14).
5. Istilah **design floor** berarti batas minimum yang sudah ditetapkan dokumen desain authoritative yang ada (federated R3 §11, copy-forward R2/R3, EM6 R3, production-copy governance). Owner dapat menguatkan floor; owner tidak dapat melemahkannya tanpa amendment versioned pada desain upstream tersebut — melemahkan floor bukan opsi bebas, melainkan perubahan desain yang harus melewati lane desain lagi.
6. Istilah **owner-open** berarti parameter yang memang belum punya nilai dan secara eksplisit diserahkan ke owner. Tidak ada default desain untuk parameter owner-open; absence of decision berarti gate belum terpenuhi.
7. Tidak ada bagian dokumen ini yang membuka implementation freeze, mengklaim contract sudah executable, atau memberi production migration GO. Semua implementation tetap mengikuti sequencing §5 dokumen rekonsiliasi.

## 1. Artifact family inventory dan trust model

Kontrak storage/CAS/retention tidak boleh mencampur trust model. Inventory di bawah ini direkonsiliasi terhadap tiga sumber yang sebelumnya tidak ter-cover: (a) exact-money per-slice operator evidence packages pada runbook frozen HEAD, (b) artifact inventory chain EM7+ (`em7plus-scale-redesign-2026-12.md` §2.3/§5.3), dan (c) hard inputs/outputs copy-forward yang dituntut ADV-06. Remediasi R2 ini menambah tiga class lifecycle yang sebelumnya hilang: database/file migration artifacts (**F-DB**), public signing/trust custody evidence (**F-TRC**), dan rehearsal/operational evidence artifacts (**F-OPS**). Penambahan ini tidak menjadikan registry machine-complete; batas authoritative dinyatakan exact di section 1.2.1. Sembilan family:

| Family | Isi | Trust anchor authoritative | Identity | Mutability pasca-seal | Sumber contract |
|---|---|---|---|---|---|
| **F-EM6** — EM6 streaming evidence package internals | `em6-row-evidence/` chunks (`jsonl-gzip-chunked-v1`), sidecars canonical `input-inventory.json`, `conversion-spec.json`, `execution-contract.json`, `relocation-events.jsonl` bila ada, `manifest.json` | immutable DB metadata hash-lock + manifest hash + logical/artifact chains + whole-payload hash. **Bukan owner-signed artifact.** | content hash/chains; locator path bukan identity dan tidak masuk data binding | immutable; mismatch setelah seal fail-closed; tidak ada overwrite silent | `em6-streaming-redesign-2026-12.md` R3-02/04/09/11/12, §4 |
| **F-XM** — exact-money per-slice operator evidence packages (EM6–EM10) | canonical artifact files pada root per slice (`artifacts-em6`…`artifacts-em10`): core package `semantic_snapshot`, `maintenance_window_attestation`, `stopped_process_list`, `two_process_writer_rehearsal`, `continuity_procedure`, `owner_downtime_acceptance`, `serial_integration_lock`, `sale_split_owner_corrections`/`movement_cost_owner_corrections` bila ada; per-slice tambahan — EM8: `active_policy_rules_export`, `pending_approvals_export`, `customer_credit_export_review`, `customer_credit_digit_preservation_certification`; EM9: `drill_evidence_bundle`; EM10: `owner_read_retirement_approval`, `no_supported_consumer_evidence`, `audit_export_archive`, `migration_report_archive`, `strict_static_guard_evidence`; migration report chain. EM8/EM10 export artifacts memakai contract `streaming-row-digest` — commitment count/hash/bytes, bukan embedded rows | database-durable audit anchor (migrationActor/approvedBy/ownerDecisionRef/execution window/backup+restore-drill binding/hash seluruh artifact bytes) + Ed25519 evidence signature diverifikasi terhadap `--trusted-evidence-signing-key-fingerprint` yang dibaca dari custody owner eksternal. Boundary same-host **tamper-evident, not tamper-proof** — diakui eksplisit runbook | audit anchor rows + artifact byte hashes + signature; locator path bukan identity | canonical names no-overwrite; perubahan pasca-seal mismatch terhadap audit anchor — no-overwrite di sini bukan OS immutability melainkan coherence terhadap anchor | `exact-money-production-migration-runbook.md` threat boundary/artifact root rules/evidence signing; `em7plus-scale-redesign-2026-12.md` §2.3 |
| **F-BND** — signed boundary/copy-forward artifacts | boundary manifest, `copyforward-baseline-artifact.v1`, membership oracle manifest+rows, `copyforward-selection-matrix.v1`, `copyforward-row-partition-manifest.v1` summary + `copyforward-row-partition-rows.v1` stream, `copyforward-archive-only-complement.v1`, `copyforward-movement-ordinal-manifest.v1`, `copyforward-logical-lineage-companion.v1`, `copyforward-resolver-inventory.v1`, `copyforward-key-highwater-manifest.v1`+idempotency registry, `copyforward-schema-inventory.v1`, `copyforward-attachment-manifest.v1`, `copyforward-scale-profile.v1`, `copyforward-finalization-journal.v1`, `_cf_*` control export evidence, closure attestation | per-artifact sesuai registry section 1.2: canonical content id + Ed25519 domain-separated signature + witness terhadap `archive-cutoff-trust-bundle.v1` untuk artifact envelope-signed (`copyforward-artifact-envelope.v1`); digest binding ke signed artifacts untuk evidence files append-only/hash-chained | content id + signature envelope; triplet `(environment,dataClass,artifactPurpose)` wajib | immutable; rotation key epoch hanya sah melalui trust bundle monotonic custody catalog | `archive-cutoff-boundary-baseline-design-2026-12.md` §6/§9; `copy-forward-engine-design-2026-12.md` §20/§21; reconciliation matrix §3 |
| **F-PROJ** — federated projection/export artifacts | projection artifact+manifest typed tables, export generation directories `exports/tmp`/`sealed`, export registry rows | content-addressed SHA-256; registry compare-and-swap publish authority; CAS replication state machine | content hash; generation immutable | immutable per generation; publish hanya `SEALED→PUBLISHED` CAS | `federated-reporting-bridge-design-2026-12.md` §6/§9/§11 |
| **F-BKP** — protected backup packages | `.ksbrpkg` payload terenkripsi, `.manifest.v2.json`, `.sig`, evidence external-byte coverage bila ada | payload encryption + signature + verify `pass`; catalog/custody owner | backup id + hash evidence | immutable; rotation USB copy protected-only | `backup-operations-runbook.md`; `production-copy-governance-2026-12.md` |
| **C-CTL** — control/workspace diagnostic classes | `_cf_session` live rows, copy-forward workspace SQLite, EM6 workspace sidecar (`*.em6-workspace.sqlite`), fence sidecar `em6-write-fence.sqlite`, `em7plus-stage-workspace/v1` (proposal) migration-only workspace, temp/scratch files | **bukan trust anchor** — live mutable selama run; trust anchor hanya export final hash-bound (dengan dependency unresolved ADV-14, lihat section 2.5/13) | diagnostic binding only | mutable selama run; export final immutable | copy-forward §4/§11; EM6 R3-02; EM7+ §5.1/§5.3; reconciliation §4/C-16 |
| **F-DB** — migration database/file lifecycle artifacts | archive/input snapshot/copy, shadow target SQLite, artifact-pair identity `(shadow target sqlite + external evidence manifest)`, pre-consumption clones, quarantine/reseal generation targets | artifact-pair external evidence manifest/content hash setelah final checkpoint/close + consumption binding final migration transaction; database file sendirian **bukan** authority | pair id = target content hash + manifest digest + generation ordinal; path/copy file bukan identity | target immutable setelah hash/seal; write/checkpoint/truncate/vacuum/restore-sidecar mutation apa pun menginvalidasi manifest; no-overwrite/no-delete final; reseal hanya generation baru | `copy-forward-engine-design-2026-12.md` §4/§11/§20.9/§21.6; EM7+ derived artifact posture |
| **F-TRC** — signing/trust custody public evidence | current/historical custody catalog sequences, ceremony witness transcripts, externally captured fingerprint records, artifact custody event ledger, verification reports, owner decision refs/digests, rotation/compromise/destruction evidence, drill reports | custody catalog digest chain + externally captured trusted fingerprint + witness evidence; **R2 crypto/currentness amendment upstream masih pending**; private key material dilarang total | content digest per object + catalog/event/epoch chain refs; locator hanya diagnostic/digest | public metadata immutable/append-only; retirement/compromise/destruction tidak menghapus historical verification metadata; loss/fork catalog adalah trust/availability failure | `signing-trust-custody-runbook-2026-12.md` §5–§10; XG-25 |
| **F-OPS** — rehearsal/operational evidence artifacts | WS-04 run manifest, measurement register, failure/quarantine register, deviation log, deterministic replay proof, production-shape admission, report query matrix/oracle reconciliation, rollback/restore oracle, custody closure evidence, destruction evidence, owner packet addendum | content digest + signature/witness binding menurut schema final; banyak schema saat ini `absent-pending-amendment`/`blocked-upstream-amendment`, sehingga storage tidak boleh mengklaim machine-verifiable coverage | content id/digest + run/candidate/copy identity + `(environment,dataClass,artifactPurpose)` | immutable setelah sealed; correction hanya version/event baru; failure evidence tidak pernah auto-cleaned | `ws04-production-copy-rehearsal-design-2026-12.md` §5/§9/§11; WS-04 adversarial B1–B10 |


### 1.1 Relasi F-XM terhadap family lain

1. F-XM adalah lapisan operator evidence packaging per slice, **bukan** pengganti trust anchor internal family lain. Untuk slice EM6, package F-XM memuat/mereferensikan archive F-EM6; verification duty berlapis — hash-lock internal F-EM6 diverifikasi dengan aturan F-EM6, anchor/signature packaging diverifikasi dengan aturan F-XM. Satu tidak mensubstitusi yang lain.
2. Audit anchor berada di dalam database (database-durable). Konsekuensi storage exact: anchor ikut ter-replicate/ter-backup bersama database itu sendiri, tetapi artifact bytes yang ia bind berada di artifact root — separation ini berarti kehilangan artifact root tanpa kehilangan database meninggalkan anchor yang menunjuk hash artifact yang tidak lagi dapat diverifikasi ulang (fail-closed pada re-verification, bukan silent pass), dan kehilangan database tanpa kehilangan artifact root meninggalkan artifact tanpa anchor authoritative-nya. Retention/replication contract section 5/10 harus memperlakukan pasangan ini sebagai satu availability unit per slice.
3. Evidence signing key adalah Ed25519 owner-held key yang berbeda dari recovery key backup; private key tidak pernah masuk database/artifact/log/backup root. Storage contract tidak pernah menyimpan private key material di artifact root mana pun — keberadaan key material pada artifact root adalah incident, bukan opsi.

### 1.2 Registry hard inputs/outputs per artifact (rekonsiliasi ADV-06)

ADV-06 menetapkan bahwa matrix artifact harus lengkap untuk semua hard inputs/outputs. Tabel berikut adalah inventory storage-contract-level: setiap artifact/class yang harus dilayani storage layer, trust anchor class-nya, status schema authority-nya, dan verification duty yang mengikutinya. **Relocation, replication, retention, dan verification mengikuti trust anchor class per baris — bukan family label saja.**

Status schema authority exact:

- `schema-defined` — schema/version/producer-consumer terdefinisi pada dokumen authoritative yang dinamai;
- `proposal-pending-ratification` — nama/format proposal versioned yang belum diratifikasi (EM7+ §5.3 eksplisit: "proposal dan harus diratifikasi/amendemen sebelum implementation"); storage class dicadangkan, tetapi binding mengikuti content hash, bukan nama — bila ratifikasi/amendment mengubah nama/version/fields, rows inventory berpindah mengikuti artifact final, bukan sebaliknya;
- `absent-pending-amendment` — schema/version/producer-consumer row **belum ada** pada matrix authoritative (finding ADV-06); storage layer **dilarang** menginventarisasi schema untuk class ini, dilarang mengklaim coverage-nya, dan wajib mencatatnya sebagai pending class pada inventory agar tidak silently keluar scope. Authority untuk mengisi class ini adalah amendment lane upstream, bukan lane storage/owner storage decision;
- `partially-defined-upstream-gap` — object lifecycle/artifact role sudah authoritative pada desain upstream, tetapi machine schema/producer-consumer/binding exact belum lengkap. Storage wajib mengakui object dan larangan misuse-nya, tetapi artifact-specific implementation/enforcement tetap blocked sampai registry/amendment upstream;
- `blocked-upstream-amendment` — upstream contract sendiri masih NEEDS-CHANGES/BLOCKED atau machine artifact registry absent. Storage boleh menyimpan bytes/evidence fixture secara generik, tetapi tidak boleh mengklaim semantic coverage, production verification, rehearsal acceptance, atau implementation readiness untuk class ini.

| # | Artifact/class | Family | Trust anchor class | Schema authority | Verification duty storage-layer |
|---|---|---|---|---|---|
| 1 | boundary manifest | F-BND | signature envelope + trust bundle witness | schema-defined (archive §6/§9) | verify content id + signature + witness refs; fingerprint dari custody external |
| 2 | `copyforward-baseline-artifact.v1` | F-BND | signature envelope | schema-defined (copy-forward §21.5 item 2 + R2 fields) | envelope verify + reader-contract field presence |
| 3 | membership oracle manifest+rows | F-BND | signature envelope | schema-defined (WS-03c oracle contract) | envelope verify; rows binding ke manifest |
| 4 | `copyforward-selection-matrix.v1` | F-BND | signature envelope | schema-defined (§21.5 item 1) | envelope verify; digest konsisten dengan consumer refs |
| 5 | `copyforward-row-partition-manifest.v1` summary + `copyforward-row-partition-rows.v1` stream | F-BND | signature envelope | schema-defined candidate pada central registry R5 sebagai pair summary `.json` + rows `.jsonl`; upstream semantic consumer ripple tetap conditional | envelope/digest verify; rows-stream digest wajib cocok dengan summary; row count/digest reconcile terhadap lineage companion; legacy `.v1.jsonl` schema spelling invalid |
| 6 | `copyforward-archive-only-complement.v1` | F-BND | signature envelope | schema-defined (§21.5 item 4) | envelope verify; completeness equation recompute adalah verifier duty upstream, bukan storage |
| 7 | `copyforward-movement-ordinal-manifest.v1` | F-BND | signature envelope | schema-defined (§21.5 item 11); consumer contract untuk valuation/kartu stok/opname | envelope verify; ordinal count/highwater/digest coherence |
| 8 | `copyforward-logical-lineage-companion.v1` | F-BND | signature envelope | schema-defined (§21.5 item 10); residual semantics ADV-15 (`exactGenesisDigest` input) adalah upstream issue, storage tidak dapat menutupnya | envelope verify; reconcile exact terhadap row partition manifest |
| 9 | `copyforward-resolver-inventory.v1` | F-BND | signature envelope / digest binding sesuai envelope final | schema-defined (§21.4/§21.5) — generated machine artifact dari static scan HEAD + distinct values snapshot | envelope/digest verify; generation/version + resolver rule digest presence |
| 10 | `copyforward-key-highwater-manifest.v1` + idempotency registry | F-BND | signature envelope untuk manifest; registry JSONL entries typed digest-bound | schema-defined (§21.5 item 5) | envelope verify; enforcement handoff digest presence; composite key `CfKey` shape |
| 11 | `copyforward-finalization-journal.v1` (schema logical; canonical media filename memakai `.jsonl`) | F-BND (evidence stream) | **append-only hash-chained journal**, head digest ter-bind ke signed artifacts/anchor; journal sendiri bukan envelope-signed object | schema-defined (§21.5 item 6/§21.6) | chain continuity + monotonic sequence + no-rewrite; storage wajib mempertahankan ordering dan tidak pernah menulis ulang; correction hanya terminal state baru |
| 12 | `copyforward-schema-inventory.v1` | F-BND | signature envelope | schema-defined (§21.5 item 7/§21.9) | envelope verify; dua hash berbeda (`migration_load_inventory_hash` vs `expected_final_inventory_hash`) tidak boleh tertukar |
| 13 | `copyforward-attachment-manifest.v1` | F-BND | signature envelope | schema-defined (§21.5 item 8/§21.7) | envelope verify; freeze proof refs presence |
| 14 | `copyforward-scale-profile.v1` | F-BND | signature envelope / digest binding | schema-defined (§21.5 item 9/§21.8) | envelope/digest verify; fixture profile input/output coherence |
| 15 | `_cf_*` final control export | F-BND (dengan dependency) | export final hash-bound — **tetapi faithfulness proof pre-drop unresolved** (ADV-13/ADV-14; C-16 *not closed as implementable contract*) | partially-defined-upstream-gap; binding canonical `_cf_session` tidak implementable sebagai satu schema exact (ADV-13) | storage melayani retention/verification bytes, tetapi **tidak ada storage duty yang dapat membuktikan export faithful**; class ini membawa dependency marker pada setiap drill/cleanup/verification evidence (section 2.5/13) |
| 16 | movement-ordering proof (WS-03c) | F-BND | signature envelope bila schema ada | **absent-pending-amendment** — tidak ada schema/version/producer-consumer row pada matrix (ADV-06); diwajibkan archive §0A/lane 20 | placeholder: tidak ada verification duty storage sampai amendment; inventory mencatat pending class |
| 17 | dependency graph artifact | F-BND | digest binding (R3 §4 mensyaratkan digest-nya) | **absent-pending-amendment** — digest disyaratkan tetapi tidak ada artifact row | placeholder seperti row 16 |
| 18 | mutable matrix artifact | F-BND | digest binding (R3 §4) | **absent-pending-amendment** | placeholder seperti row 16 |
| 19 | copy/closure plan artifacts (plan digest direferensikan journal) | F-BND | digest binding | **absent-pending-amendment** — plan digest ada di journal tetapi tidak ada schema row untuk plan itu sendiri | placeholder seperti row 16 |
| 20 | closure attestation | F-BND | signature envelope + witness | schema-defined (boundary closure contract) | envelope verify + witness transcript presence |
| 21 | per-slice operator evidence package EM6–EM10 (isi sesuai baris F-XM di atas) | F-XM | database-durable audit anchor + Ed25519 evidence signature (custody fingerprint external) | schema-defined (frozen HEAD runbook; machine-verified positive chain) | anchor recompute + artifact byte hash equality + signature verify terhadap fingerprint custody; actor/approvedBy/window/backup-drill binding coherence |
| 22 | migration report chain EM6–EM10 | F-XM | durable chained evidence — report lama divalidasi sebagai chained evidence, bukan live recomputation | schema-defined (frozen HEAD) | chain continuity per slice; hash/count/source/target coherence pada EM6; predecessor links pada EM7+ |
| 23 | `streaming-row-digest` export artifacts (EM8/EM10) | F-XM | commitment count/hash/bytes ter-bind audit anchor | schema-defined (EM7+ §2.3); embedded rows besar dilarang kembali ke artifact root | commitment verify; absence of embedded rows adalah conformance check |
| 24 | `em7plus-input-inventory/v1`, `em7plus-execution-contract/v1` | F-XM (turunan) | anchor/signature mengikuti packaging slice | **proposal-pending-ratification** (EM7+ §5.3) | placeholder reserved class; binding by content hash; tidak ada implementation claim sebelum ratifikasi |
| 25 | `em7plus-stage-archive/v1` + `em7plus-stage-archive-manifest/v1` | F-XM (turunan, struktur menyerupai F-EM6 chunked archive) | byte hash/logical hash dipisah + chain sesuai proposal | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 26 | `exact-money-chain-evidence-manifest/v1` | F-XM | chain binding ordered slice EM6–EM10 | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 27 | `em7plus-scale-measurement/v1` | F-XM / operational evidence | measurement evidence binding | **proposal-pending-ratification** (EM7+ §5.3) | placeholder seperti row 24 |
| 28 | `em7plus-stage-workspace/v1` | C-CTL | **bukan trust anchor** — migration-only workspace, diagnostic pasca-commit | **proposal-pending-ratification** (EM7+ §5.3) | mutable workspace class; retention mengikuti section 10; tidak pernah menjadi verification authority |
| 29 | EM6 chunks/sidecars/manifest internals | F-EM6 | hash-lock + chains + whole-payload hash | schema-defined (EM6 R3 §4) | verify manifest/count/digest + chain continuity per EM6 contract |
| 30 | projection artifact+manifest, export generations, registry rows | F-PROJ | content-addressed + compare-and-swap publish authority | schema-defined (federated §6/§9/§11) | content hash verify + publish state coherence + CAS replication state |
| 31 | backup packages `.ksbrpkg`/manifest/sig | F-BKP | payload encryption + signature + verify `pass` | schema-defined (executable backup runbook) | verify pass evidence; custody catalog coherence |
| 32 | relocation events, inventory rows, access logs, cleanup evidence (semua family) | operational evidence | **bukan trust anchor** — operational evidence saja | partially-defined-upstream-gap — storage-facing obligations didefinisikan section 11/13, tetapi schema versions canonical lintas family belum centralized | preserved append-only; tidak pernah dapat mengesahkan content mismatch |
| 33 | archive/input snapshot/copy production atau rehearsal | F-DB | protected source package/hash custody; byte-copy snapshot integrity | partially-defined-upstream-gap — object authoritative pada copy-forward §4, tetapi portable external-byte scope masih governance gap | verify byte hash/copy custody; tidak pernah menjadikannya production authority baru |
| 34 | shadow target SQLite | F-DB component | tidak authoritative sendirian; hanya bagian artifact pair setelah external manifest menunjuk final post-checkpoint hash | partially-defined-upstream-gap (copy-forward §4/§11) | file presence saja tidak eligible; pairing/generation/consumption state wajib diverifikasi |
| 35 | external evidence manifest artifact pair | F-DB component | signed/digest-bound manifest yang menunjuk target final hash, gates, journal refs | partially-defined-upstream-gap (copy-forward §20.9/§21.6) | verify target hash setelah checkpoint/close; mismatch/mutation post-hash fail-closed |
| 36 | migration artifact-pair identity + generation journal | F-DB aggregate | pair digest `(target hash, manifest digest, generation ordinal)` + hash-chain journal | partially-defined-upstream-gap | lifecycle state machine section 1.6; no-overwrite/no-delete final; reseal generation baru saja |
| 37 | consumption marker/binding final migration transaction | F-DB / upstream exact-money | database-durable single-use consumption marker + final migration transaction binding | **absent-pending-amendment** — exact schema/transaction binding adalah upstream EM7+/runbook dependency | storage tidak dapat membuktikan activation sah; artifact-specific acceptance STOP sampai amendment |
| 38 | `movement_cost_owner_corrections` owner-correction artifact | F-XM input | canonical artifact hash + precondition evidence hash + custody signature/anchor packaging | proposal-pending-ratification (WS-01 streaming contract candidate) | byte/canonical/hash/binding validation sesuai WS-01; single-use window/backup binding |
| 39 | `movement-cost-reconstruction-proof.v1` / baseline cost derivation proof | F-XM/F-BND interface | proof digest chain + boundary commitment | **absent-pending-amendment** — central registry R5 memakai spelling ini sebagai candidate, tetapi WS-01 round-3/4 masih moving dan interface WS-01→WS-03 belum authoritative | tidak ada verification duty storage; rehearsal/production phase yang membutuhkan proof STOP; spelling lama `ws01-cost-reconstruction-proof.v1` ditarik dan bukan alias sah |
| 40 | signing key custody catalog current+historical sequences | F-TRC | catalog digest chain + externally controlled current head + dual-identity binding untuk Lane-25 signed root bytes | **round15-docs-contract-integrated** — R2-B01/B02/B05 satisfied pada docs-contract trust round-15 READY-INTEGRATE; R2-B10 executable hard gate + owner/implementation gates tetap open | bytes dapat diretain/direplikasi dengan identity binding exact; verification production tetap tidak sah sampai executable hard gate, owner decision, implementation, dan acceptance gates |
| 41 | key ceremony witness transcripts | F-TRC | transcript digest + participant/attestation chain + dual-identity binding untuk signed transcript bytes | round15-docs-contract-integrated — R2-B03/B04/B06/B09 satisfied pada docs-contract; residual sama dengan row 40 | sama dengan row 40; private key material apa pun membuat artifact incident/quarantine |
| 42 | externally captured fingerprint records | F-TRC | external custody source binding + fingerprint recompute | round15-docs-contract-integrated — schema/binding docs-contract final pada trust round-15; residual R2-B10/owner/implementation gates sama | fingerprint tidak valid sebagai trust root bila dibaca dari artifact root/database under verify |
| 43 | artifact custody event ledger | F-TRC | event sequence + previous event digest/chain head + dual-identity binding untuk signed event bytes | round15-docs-contract-integrated — R2-B05/B08 satisfied pada docs-contract; residual sama dengan row 40 | preserve append-only; replication/quorum evidence harus dibedakan dari custody event dan diikat lewat seam replication binding |
| 44 | signing verification reports | F-TRC | report digest + check/failure registry outcome + dual-identity binding untuk signed report bytes | round15-docs-contract-integrated — R2-B09 satisfied pada docs-contract; R2-B10 executable hard gate tetap open | `pass` tidak pernah production GO; absence/not-pass STOP untuk trust-dependent use |
| 45 | owner decision refs/digests, rotation/compromise/destruction evidence, drill reports | F-TRC | owner/custody evidence binding sesuai XG-25 final + destruction binding lintas kontrak bila applicable | round15-docs-contract-integrated — evidence shapes R2-B04/B06 satisfied pada docs-contract; production owner decisions tetap owner-gate-open | public metadata retained; destruction tidak menghapus historical verification metadata |
| 46 | `ws04-rehearsal-run-manifest.v1` | F-OPS | content digest + signature/witness binding schema final | **absent-pending-amendment** — WS-04 B8/R4 registry | inventory placeholder; evidence tidak machine-verifiable final sampai schema/golden vectors |
| 47 | WS-04 measurement register | F-OPS | content digest + run binding | absent-pending-amendment | numeric evidence tidak mengisi owner threshold tanpa measurement/admission upstream |
| 48 | WS-04 failure/quarantine register | F-OPS | content digest + failure taxonomy binding | absent-pending-amendment | unresolved blocker correctness/governance/security membuat evidence-incomplete |
| 49 | `ws04-rehearsal-deviation-log.v1` | F-OPS | content digest + zero-row canonical empty-set digest | absent-pending-amendment | absent log tidak pernah berarti zero deviations; schema final upstream required |
| 50 | WS-04 custody closure/destruction evidence | F-OPS | custody/destruction digest chain + witness | partially-defined-upstream-gap | destruction evidence incomplete => copy dianggap masih ada/hilang, incident/quarantine |
| 51 | WS-04 owner packet addendum | F-OPS | content digest + owner packet binding | absent-pending-amendment | readiness evidence only; tidak pernah production evidence/XG-28 |
| 52 | `ws04-production-shape-admission.v1` | F-OPS | signed/witnessed shape comparison digest | absent-pending-amendment — WS-04 B3 | tanpa admission, representativeness production-copy tidak terbukti |
| 53 | `ws04-deterministic-replay-proof.v1` | F-OPS | two-run canonical digest equality proof | absent-pending-amendment — WS-04 B4 | tanpa proof, correctness deterministic tidak terbukti |
| 54 | `ws04-report-query-matrix.v1` + oracle reconciliation | F-OPS | frozen query matrix digest + independent oracle proof | absent-pending-amendment — WS-04 B7 | oracle pass tidak sah bila coverage/independence/freeze binding absent |
| 55 | `ws04-rollback-restore-oracle.v1` | F-OPS | semantic equality + quarantine exactly-once proof | absent-pending-amendment — WS-04 B9 | restore hash-match saja tidak cukup; smoke unfrozen => evidence incomplete |


### 1.2.1 Registry metadata minimum dan batas authoritative

Tabel section 1.2 adalah **storage-scope inventory contract**, bukan `crossdesign-artifact-registry.v1` machine artifact. Ia sengaja memuat rows lifecycle/custody/rehearsal yang hilang pada R1 agar object-object itu tidak silently keluar scope. Status registry pada R3 bukan lagi “absent”: candidate `docs/ops/cross-design-artifact-registry-v1-2026-12.md` revisi R5 ada pada git object `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8`, tetapi ia **amendment-candidate-not-authoritative, pre-review/non-final, dan upstream moving**. Independent review R4 registry sendiri ber-verdict NEEDS-CHANGES. Karena itu:

1. Setiap machine inventory row yang nanti diimplementasikan wajib memuat fields minimum exact: `artifactId`, `schemaName`, `schemaVersion`, `fileSuffix`, `family`, `producer`, `consumers[]`, `trustAnchorClass`, `canonicalization/digestAlgorithm`, `contentBinding`, `signature/envelopeBinding`, `environment`, `dataClass`, `artifactPurpose`, `dependencyOrder`, `digestBindingRefs[]`, `retentionClass`, `lifecycleState`, `replication/availabilityUnitKind`, `invalidationEdges[]`, `ownerDecisionRefs[]`, `schemaAuthorityStatus`, dan `failClosedBehavior`.
2. Row dengan `absent-pending-amendment` atau `blocked-upstream-amendment` bukan schema license. Implementation lane tidak boleh mengarang object shape, producer/consumer, canonical bytes, golden vectors, atau validator untuk row itu.
3. Artifact-specific storage enforcement untuk row-row itu STOP sampai registry/amendment/owner-frozen binding authoritative ada. Keberadaan candidate R5 tidak membukanya: candidate belum ratified, sebagian family conditional-deferred/deferred-out-of-scope, dan family `artifact-cas-retention` sendiri berstatus deferred-out-of-scope. Generic storage primitives dapat diuji pada fixture synthetic, tetapi output-nya tidak pernah menjadi rehearsal/production evidence.
4. Klaim “registry lengkap” dalam dokumen ini dibatasi exact pada **coverage object storage-scope yang dikenal pada HEAD integration**; ia bukan klaim central registry machine-complete dan bukan closure ADV-05/ADV-06.


### 1.2.2 Rekonsiliasi central registry R5 dan invalidation effect amendment ini

Registry R5 yang dibaca untuk remediasi ini adalah object exact `2740b7a9e9a8d445e7d5df1993bea95955b8bbd8:docs/ops/cross-design-artifact-registry-v1-2026-12.md`. Independent review R4 registry yang dikutip bukan moving branch/path reference; ia dipin sebagai immutable git blob `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` dengan sha256-over-blob-bytes `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52`, verdict NEEDS-CHANGES. Registry R5 memperbaiki sebagian blocker R4, tetapi tetap hanya candidate dan menyatakan `artifact-cas-retention` = `deferred-out-of-scope` dengan blocking dependencies “artifact-cas remediation-r2 active/unintegrated” serta `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE` unresolved. Disposition artifact-CAS terhadap registry itu exact:

| Surface | Disposition R3 | Aturan exact |
|---|---|---|
| central registry R5 | `conditional-reference-not-authority` | boleh dipakai untuk koordinasi nama/disposition; tidak pernah sebagai implementation authority atau proof closure; consumer authoritative tetap fail-closed sampai owner/independent ratification + revalidation artifact |
| artifact-CAS family dalam registry | `deferred-out-of-scope-upstream` | storage contract ini memperluas inventory storage-scope, tetapi tidak membuat family normalized pada central registry; amendment registry terpisah wajib setelah contract ini stabil |
| invalidation/currency effect | `family-fail-closed-trigger` | registry R5 men-pin digest artifact-CAS lama `02ed6a26...`; amendment R2/R3 ini mengubah blob contract sehingga trigger `DEPENDENCY_DIGEST_MISMATCH` pada dependency group `artifact-cas-retention-contract` true. Efeknya family artifact-CAS pada registry candidate fail-closed sampai refreshed registry amendment/revalidation artifact owner-dispositioned ada. Dokumen ini tidak mengedit registry dan tidak menganggap refresh selesai |
| row partition | `adopt-central-name-conditional` | contract memakai pair `copyforward-row-partition-manifest.v1` `.json` + `copyforward-row-partition-rows.v1` `.jsonl`; schema ber-suffix `.jsonl` invalid. Pair ini candidate-compatible, tetapi semantic consumer migration/compatibility tetap conditional karena upstream R5 belum ratified |
| cost reconstruction proof | `adopt-central-name-conditional` | contract memakai `movement-cost-reconstruction-proof.v1`; `ws01-cost-reconstruction-proof.v1` ditarik sebagai spelling lokal dan bukan alias. WS-01 round-3/4 tetap moving sehingga row tetap absent/blocked untuk acceptance |
| control export/control-plane digest | `requires-central-and-copyforward-amendment` | registry R5 mendaftarkan `copyforward-control-export.v1` dan `copyforward-control-plane-predrop-digest.v1` sebagai candidate. Itu tidak menutup ADV-13/ADV-14/C-16; storage tetap memakai `controlExportFaithfulness="UNRESOLVED-ADV14"` sampai amendment copy-forward authoritative + validator/golden vector ada |
| taxonomy environment/evidence | `conditional-deferred-upstream-moving` | registry R5 memetakan `artifactPurpose` untuk WS-04 dan generic `evidenceClass`, tetapi rows WS-04 conditional-deferred. Storage tetap memakai triplet WS-04 legal aslinya dan tidak mempromosikan controlled-clone/fixture |
| retention/dependency-order | `requires-central-amendment` | `HOUT` registry bukan retention contract. Storage sections 10/13/15 adalah input kandidat untuk `R4-REG-RETENTION-DEPENDENCY-ORDER-GATE`, bukan closure gate itu |

Invalidation/currency matrix per pinned artifact yang berubah exact:

| Pinned artifact pada registry R5 | Dependency group / invalidation effect registry | Digest pin lama | Effect amendment artifact-CAS R2/R3/R4 |
|---|---|---|---|
| `docs/ops/artifact-cas-retention-contract-2026-12.md` | `artifact-cas-retention-contract` / `family-fail-closed` untuk family `artifact-cas-retention` | `02ed6a26a523fcad5cfe1fed25b3ea6a1f27b7f4b82e133da21cd0f893af4576` | konten sudah berubah; trigger `DEPENDENCY_DIGEST_MISMATCH` untuk artifact ini dan dependency group true; family artifact-CAS pada registry candidate fail-closed sampai refreshed registry amendment + revalidation artifact owner-dispositioned ada |
| `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `artifact-cas-retention-contract` / `family-fail-closed` untuk family `artifact-cas-retention` | `cb06c536031815069d8d216c14175198f293553ac9cc019dabb0618c82eb27bc` | konten sudah berubah; trigger digest mismatch yang sama. Self-review tidak boleh dipakai registry consumer sebagai evidence current; family tetap fail-closed sampai revalidation |
| `lane-prompts/post-migration/26-artifact-cas-retention.md` | `lane-hard-gate-context` / `revalidation-required` untuk family `lane-dispatch-context` | `b159ecf1cd77b7637acbe4d88a5df954095672abeb6d8102f5ff5054cdb4a5d5` | konten sudah berubah; pinned lane context stale dan memerlukan revalidation. Ini tidak membuka dispatch lane; sebaliknya implementation dispatch tetap blocked sampai lane context/registry revalidated dan hard dependencies lain closed |

Schema-versus-filename compatibility rule exact: `artifactSchema` adalah logical schema identifier dan tidak pernah memakai suffix filename/media seperti `.json` atau `.jsonl`. `copyforward-finalization-journal.v1` adalah logical schema identifier baru untuk stream hash. Spelling `copyforward-finalization-journal.v1.jsonl` adalah spelling lama yang type-confusing: ia bukan logical schema identifier, bukan alias schema, dan hanya boleh muncul sebagai filename/media shorthand pada packaging pre-amendment. Logical schema matching memakai exact schema identifier saja. Consumer yang menemukan packaging lama `.jsonl` wajib memetakan filename/media shorthand itu ke logical schema identifier `copyforward-finalization-journal.v1` hanya bila binding digest schema logical authoritative ada; bila binding itu absent/stale/forked, consumer fail-closed. Rule yang sama berlaku untuk semua stream artifacts rows, logical-lineage, key-highwater, idempotency, attachment, dan control-export.

Aturan anti-moving-target: bila central registry berubah lagi sebelum ratification, artifact-CAS tidak silently mengikuti. Implementer wajib membandingkan registry revision/content digest pada dependency-status artifact section 15.1; mismatch berarti `STILL_BLOCKED`, bukan pemilihan nama terbaru.


### 1.3 Aturan non-konflasi (menguatkan C-17 pada contradiction register)

1. Hash-lock F-EM6, audit-anchor+evidence-signature F-XM, signature envelope F-BND, content addressing F-PROJ, dan encryption+signature F-BKP adalah **lima mekanisme trust berbeda**. Satu artifact tidak menjadi "lebih terpercaya" karena disimpan bersebelahan; verification duty tiap consumer mengikuti trust anchor class baris registry-nya.
2. Storage, replication, retention, dan cleanup dalam dokumen ini adalah lapisan operasional bersama. Ia tidak mengubah trust semantics family/artifact mana pun, dan tidak pernah dapat menutup dependency upstream yang unresolved (ADV-14/ADV-15, proposal EM7+ pending ratification, placeholder absent-pending-amendment).
3. Relocation event, inventory row, access log, dan cleanup evidence adalah operational evidence, bukan trust anchor. Ia tidak dapat mengesahkan content mismatch; content/hash mismatch tetap fail-closed (EM6 R3-09).
4. Identity environment adalah triplet first-class `(environment,dataClass,artifactPurpose)`, bukan environment tag saja. Enum storage-facing exact untuk lane ini mengikuti WS-04: `environment ∈ {fixture,rehearsal,production}`, `dataClass ∈ {synthetic,production-copy,production-live}`, `artifactPurpose ∈ {contract-fixture,readiness-evidence,rehearsal-evidence,production-evidence,diagnostic}`. Ketiganya wajib ada pada inventory rows, verification evidence, replication evidence, cleanup/destruction evidence, relocation events yang baru, drill artifacts, dan WS-04 artifacts. Fixture/rehearsal tidak pernah boleh disajikan sebagai production artifact walau byte layout identik; controlled post-genesis clone tidak pernah menjadi production evidence atau pure production-copy measurement. Taxonomy lintas desain masih belum machine-consistent (machine-check audit menemukan uppercase/four-value owner closure surface dan WS-04 B2 copy-role/mutation-overlay unresolved). Storage tidak menginventarisasi label baru; bila suatu artifact memerlukan `copyRole`/`mutationOverlay` atau literal di luar enum di atas, acceptance artifact-specific itu `BLOCKED` menunggu amendment taxonomy upstream.
5. Coverage audit menetapkan evidence backup-domain **bukan** evidence artifact-family migration (XG-16/17/23 berstatus EXEC-PARTIAL, dan XG-23/XG-25 ditandai MISLEADING): backup restore/CAS-adjacent tests yang kuat tidak membuktikan federated projection CAS quorum/rebuild, artifact root owner-approved archive, ataupun destruction-copy approval. Storage contract tidak boleh memakai evidence backup-domain sebagai substitusi acceptance evidence XG-16/17/23.

### 1.4 Availability unit exact per family

Availability tidak lagi dinilai sebagai “dua byte copies ada” tanpa melihat trust input yang membuat bytes itu dapat diverifikasi/dikonsumsi. Setiap row registry memiliki `availabilityUnitKind` exact:

1. **F-XM composite unit:** artifact bytes + database-durable audit anchor row/binding + signature/fingerprint validity input + predecessor chain context. Unit tidak `AVAILABLE` hanya karena dua copy artifact bytes verified. Sebaliknya anchor database yang ada tanpa artifact bytes juga fail-closed pada re-verification.
2. **Mechanism design floor yang dipilih kontrak ini:** setiap F-XM slice wajib memiliki `xm-anchor-binding-manifest` sebagai signed/digest-bound artifact yang diekspor bersama package dan ikut CAS replication. Manifest itu mengikat audit anchor row identity/digest, installation/environment/incarnation, execution window, artifact byte hashes, predecessor chain refs, ownerDecisionRefs, dan trusted fingerprint/epoch refs. **Exact schema manifest ini adalah upstream amendment dependency** — kontrak ini memilih mechanism floor, tetapi tidak mengarang schema. Sampai schema/validator authoritative ada, storage layer tidak boleh memberi F-XM composite availability claim production/rehearsal; ia hanya dapat melaporkan `bytesAvailable` terpisah.
3. Database backup/replication evidence tetap required evidence terpisah untuk disaster recovery, tetapi tidak menggantikan manifest binding: backup membuktikan anchor bytes/database ada, bukan membuktikan binding artifact-root current. Quorum composite memerlukan kedua sisi dinilai eksplisit.
4. **F-DB artifact-pair unit:** shadow target SQLite + external evidence manifest + finalization journal/generation identity + consumption binding state. File SQLite saja bukan availability unit; manifest saja tanpa target bytes bukan restorable pair.
5. **F-TRC custody unit:** current/historical catalog chain + externally controlled current head/currentness evidence + transcripts/fingerprint records + custody event ledger + verification reports. Artifact signed content dapat cryptographically parse tetapi tidak production-verifiable bila custody unit hilang/forked/stale.
6. **F-OPS rehearsal unit:** run manifest + referenced measurement/failure/deviation/oracle/custody artifacts + zero-row logs + environment triplet. Manifest digest saja tidak cukup bila refs hilang.
7. F-EM6/F-BND/F-PROJ/F-BKP memakai trust anchor class masing-masing; bila verifikasi mereka bergantung pada F-TRC/F-XM/F-DB refs, refs itu ikut dalam composite dependency, bukan dianggap optional metadata.

Replication evidence machine fields wajib memisahkan:

```text
bytesAvailable           -- jumlah copy content-verified per replica domain
anchorAvailable          -- database anchor/manifest binding tersedia dan terverifikasi
trustInputAvailable      -- custody catalog/fingerprint/transcript/epoch input tersedia dan current sesuai rule final
availabilityUnitState    -- UNVERIFIED|DEGRADED|AVAILABLE|UNAVAILABLE|FAIL_CLOSED|BLOCKED_UPSTREAM
compositeBlockers[]      -- array closed enum exact section 5.2c; never free-form refs/ellipsis
```

`casReplicationStatus` pada backup/operational manifest tidak boleh hanya menyebut `AVAILABLE`; ia wajib membawa decomposition di atas. Unknown/missing evidence fields berarti `UNVERIFIED`; absent/non-authoritative dependency proof berarti `BLOCKED_UPSTREAM`; keduanya bukan pass.

### 1.5 Trust custody lifecycle storage floor

Public custody evidence adalah dependency verifiability, bukan metadata optional. Storage/retention/replication floor untuk F-TRC:

1. Retention/replication floor public custody evidence minimal sama dengan artifact trust-critical yang bergantung padanya. Menghancurkan/menghilangkan custody catalog, transcript, fingerprint record, custody event ledger, verification report, rotation/compromise/destruction evidence, atau owner decision refs berarti artifact terkait tidak dapat diverifikasi ulang dan harus diperlakukan sebagai availability/trust failure.
2. Signature validity mengikuti lifecycle epoch pada signing time menurut custody catalog chain: epoch harus valid untuk artifact kind/environment/installation/incarnation pada saat signing. Evidence validly signed sebelum retirement tetap historical-verifiable, tetapi production eligibility mengikuti consumer gate. Evidence dalam exposure window/compromised epoch masuk quarantine/re-evaluation; tidak ada blanket accept karena “signature mathematically valid”.
3. Catalog loss, rollback, fork, missing current head, atau chain gap adalah fail-closed/quarantine condition. Tidak ada auto-pick newest timestamp. Recovery hanya melalui owner/incident disposition dan externally controlled chain-head evidence.
4. Rotation tidak menghapus public key/fingerprint lama. Compromise tidak menghapus evidence lama; ia mengubah eligibility dan memicu quarantine/disposition. Private-key copy destruction tidak menghapus public metadata atau artifact verification history.
5. Storage implementation drill matrix section 9 wajib memetakan signing negative drills ND-01..ND-30 yang relevan sebagai upstream oracle refs, terutama fingerprint mismatch/source invalid, retired/compromised epoch, catalog rollback/fork, environment mismatch, artifact tamper, relocation tanpa custody event, destruction incomplete, owner decision missing/invalid, dan re-sign setelah compromise tanpa semantic verification.
6. **Batas honest round-15:** trust round-15 independent review ber-verdict READY-INTEGRATE pada docs-contract level dan menutup pemodelan R2-B01..R2-B09 sebagai blocker docs-contract. Itu **bukan** executable verification, owner decision, production approval, atau production GO. `R2-B10` tetap open karena executable XG-25 machine hard gate belum ada; owner custody decision/packet, implementation validator, golden-vector runtime acceptance, dan independent implementation acceptance juga tetap gate terpisah. Kontrak storage ini tidak menutup blocker itu. Ia mewajibkan object custody evidence diretain/direplikasi dengan seam identity/evidence binding exact dan memperlakukan kehilangannya fail-closed. Semantic verification production tetap `BLOCKED_UPSTREAM` untuk artifact-specific/rehearsal/production use sampai gate tersebut closed machine-exact.

### 1.5A Trust↔CAS cross-contract seam profile R1

CAS mengadopsi `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md` sebagai profile lintas kontrak exact untuk F-TRC/Lane-25. Adoption ini sengaja sempit dan tidak mengubah invariant CAS lain:

1. Untuk Lane-25 signed root objects rows 40, 41, 43, dan 44, CAS object id tetap SHA-256 atas final immutable stored bytes. Trust semantic identity tetap root digest hasil `stripForRootDigest`. Tidak ada substitusi namespace; machine inventory row yang menyimpan object tersebut wajib membawa `kasir-sendiri.trust-cas-identity-binding.v1` dalam `digestBindingRefs[]` setelah publication. Absent/conflicting binding membuat artifact incomplete/fail-closed, bukan silent alias. Row 42 fingerprint record bukan Lane-25 signed root object; bila disimpan sebagai artifact terpisah ia memakai byte-identical identity biasa, bukan dual-root binding.
2. `artifact-cas-replication-evidence.v1` untuk Lane-25 signed root objects wajib memakai `artifactRef.contentId` = CAS storage object digest. Trust `replicationQuorum.artifactContentId` tetap trust semantic content id. Cross-contract availability/quorum claim hanya machine-comparable bila `kasir-sendiri.trust-cas-replication-binding.v1` valid ada pada `evidenceRefs[]` atau dependency evidence chain; wrong-namespace lookup fail-closed sesuai seam profile.
3. Destruction/cleanup completion untuk content-bearing artifact yang juga tercakup trust custody wajib membawa `kasir-sendiri.trust-cas-destruction-binding.v1` valid. CAS pair-destruction evidence, legal-hold propagation evidence, cleanup evidence, trust destroy event, atau verification report sendiri-sendiri tidak cukup untuk closure lintas kontrak. Private-key copy tetap di luar artifact-custody binding sesuai trust contract.
4. Canonicalization `kasir-sendiri-canonical-json-sha256-xg25-v1` dan `kasir-sendiri-canonical-json-sha256-v1` adalah intentionally separated. CAS tidak canonicalize ulang Lane-25 signed root bytes; binding artifacts CAS/cross-contract memakai canonicalization v1.
5. Binding tidak pernah menjadi trust anchor, owner decision, production authorization, atau production GO. Ia hanya membuat dua evidence streams machine-comparable. R2-B10/owner/implementation gates tetap memblokir sesuai section 15/15.1.

### 1.6 Migration artifact-pair lifecycle exact

Artifact pair `(shadow target sqlite + external evidence manifest)` mempunyai lifecycle state machine storage-facing berikut. Ini mengikat copy-forward §11/§20.9/§21.6; ia tidak menggantikan state machine finalization upstream.

```text
UNSEALED_PREPARE
  -> PRESEAL_VERIFYING
  -> SEALED
  -> CONSUMED_OR_ACTIVATED

UNSEALED_PREPARE/PRESEAL_VERIFYING/SEALED
  -> FAILED_CLOSED
  -> QUARANTINED
  -> DISCARD_REQUIRED

SEALED/FAILED_CLOSED/QUARANTINED
  -> RESEAL_EVENT               -- event yang membuat generation baru; bukan state object lama
```

Aturan exact:

1. `UNSEALED_PREPARE`: target masih migration workspace/partial. Tidak eligible untuk EM6/activation/restore production. File ada bukan bukti apa pun.
2. `PRESEAL_VERIFYING`: gates sedang diverifikasi, `_cf_*` export/drop/final schema/checkpoint/close/hash sequence belum selesai. Crash recovery mengikuti journal upstream; tidak ada shortcut.
3. `SEALED`: manifest final unique-temp+fsync+atomic-rename sudah menunjuk content hash target setelah checkpoint/close final, journal hash-chain lengkap, dan tidak ada mismatch. Pair immutable no-overwrite/no-delete.
4. **Post-hash invalidation invariant:** setelah target hash diambil, write/checkpoint/truncate/vacuum/restore-sidecar mutation apa pun pada target menginvalidasi manifest. Verifier wajib re-open read-only dan re-hash. Sama => boleh lanjutkan manifest/recovery yang sah; berbeda => outcome deterministic section 1.6A: mutation sebelum seal completion = `FAILED_CLOSED`; mutation setelah generation `SEALED` = `DISCARD_REQUIRED` untuk generation itu. Tidak ada manual edit/in-place repair.
5. `CONSUMED_OR_ACTIVATED`: pair sudah terikat pada final migration transaction/activation melalui consumption marker single-use. Exact database transaction/marker schema adalah upstream dependency row 37. Storage tidak boleh mengklaim state ini sah tanpa binding itu.
6. `FAILED_CLOSED`: semantic/crash recovery gagal tetapi evidence masih dipertahankan. Tidak boleh overwrite/delete final atau menyamakan keadaan dengan success.
7. `QUARANTINED`: binding inconsistent, artifact/root/custody uncertainty, compromise exposure, atau fork/stale replica. Tidak ada auto-repair.
8. `DISCARD_REQUIRED`: authority tidak cukup untuk membuktikan target; object tidak eligible dan hanya boleh dihancurkan melalui retention/destruction evidence setelah disposition.
9. `resealEvent`: reseal hanya generation baru unique dengan journal/hash-chain, predecessor refs, quarantine/incident refs, alasan non-secret, dan verifier evidence. Generation lama tetap dipertahankan sesuai retention/hold; tidak ada overwrite in-place.
10. Clone/pre-consumption custody: copy file dari pair `SEALED` belum dikonsumsi boleh menjadi replication copy hanya bila content hash/manifest/journal/generation sama dan custody event lengkap. Copy setelah consumption adalah database-file-instance baru yang tidak otomatis sah; ia memerlukan explicit clone/custody manifest upstream. Storage tidak boleh memperlakukan clone sebagai unused pre-consumption pair.
11. Illegal transitions: `DISCARD_REQUIRED→SEALED`, `CONSUMED_OR_ACTIVATED→SEALED` pada generation sama, overwrite manifest/target final, delete corrupt/uncertain final, atau “repair” manual file SQLite/manifest. Semua illegal transition adalah incident/failure evidence, bukan warning.


### 1.6A Artifact-pair entity/generation machine normalization

Reseal **bukan state** dan tidak ada token state tambahan di luar enum generation di bawah. R4 menormalkan empat entity berbeda:

| Entity | Identity exact | State/evidence |
|---|---|---|
| `artifactPairIdentity` | stable logical pair id untuk satu target migration role/run; tidak berubah antar generation | active generation ref, predecessor chain refs, environment triplet |
| `artifactGeneration` | `(pairId,generationOrdinal)`; ordinal decimal integer mulai `"1"`, monotonic exactly-one-active | target content hash lowercase hex64, manifest digest, lifecycle state, journal refs |
| `resealEvent` | unique event id + digest dalam hash-chain journal | actor/reason redacted, predecessor generation digest, incident/quarantine refs, verifier evidence |
| `consumptionBinding` | upstream final transaction/marker object | saat ini `HONESTLY-BLOCKED-UPSTREAM`; storage tidak boleh mengisi/infer |

State generation closed enum v1: `UNSEALED_PREPARE`, `PRESEAL_VERIFYING`, `SEALED`, `SEALED_SUPERSEDED_RETAINED`, `CONSUMED_OR_ACTIVATED`, `FAILED_CLOSED`, `QUARANTINED`, `DISCARD_REQUIRED`, `DESTROYED_EVIDENCED`. Initial state selalu `UNSEALED_PREPARE` pada generation ordinal `"1"` atau generation baru hasil reseal. Terminality dipisah exact: **lifecycle-terminal** hanya `DESTROYED_EVIDENCED`; **consumption-terminal** adalah `CONSUMED_OR_ACTIVATED` karena pair generation itu tidak boleh kembali menjadi sealed/unused; **resealable-after-disposition** hanya `FAILED_CLOSED` dan `QUARANTINED`; **destruction-pending** adalah `DISCARD_REQUIRED`, yang non-consumable dan bukan direct reseal source; `SEALED_SUPERSEDED_RETAINED` retained/non-consumable. `DISCARD_REQUIRED` bukan lifecycle-terminal sampai destruction evidence valid mengubahnya menjadi `DESTROYED_EVIDENCED`. `DESTROYED_EVIDENCED` hanya metadata terminal setelah destruction evidence section 13 valid; bytes tidak lagi authoritative.

Event closed enum v1: `SEAL_VERIFICATION_START`, `SEAL_VERIFICATION_PASS`, `SEMANTIC_VERIFICATION_FAIL`, `POSTHASH_MUTATION_BEFORE_SEAL`, `POSTHASH_MUTATION_AFTER_SEAL`, `CRASH_OR_TIMEOUT_RECOVERY_FAIL`, `CRASH_OR_TIMEOUT_CLEAN_RECOVERY`, `RESEAL_APPROVED`, `CONSUMPTION_BINDING_VERIFIED`, `INCONSISTENCY_DETECTED`, `QUARANTINE_DISPOSITIONED_FOR_RESEAL`, `DESTRUCTION_COMPLETED`, `RETENTION_METADATA_CLOSE`. Actor/idempotency rule: setiap event mempunyai `eventId` unique, actor identity non-secret, attempt id, input/output digest refs, dan journal compare-and-swap sequence. Event duplicate dengan `eventId` sama dan payload byte-identical adalah idempotent no-op; `eventId` sama dengan payload berbeda adalah fork/fail-closed. Interleaving dua writer diselesaikan hanya oleh single-writer journal compare-and-swap; losing writer tidak active dan wajib quarantine/incident.

Transition table exhaustive `(from,event,guard,to,evidenceSchema)`; `to` selalu satu state enum v1. Reseal creation generation baru adalah separate generation entity initial `UNSEALED_PREPARE` yang dicatat pada evidence, bukan composite pseudo-target pada kolom `to`. Setiap kombinasi `(from,event)` yang tidak tercantum adalah **illegal transition** dan menghasilkan immutable failure evidence, bukan warning. Tidak ada meta-selector atau slash expansion pada table; semua rows concrete state/event pairs. `DISCARD_REQUIRED`, `CONSUMED_OR_ACTIVATED`, dan `DESTROYED_EVIDENCED` tidak bertransisi ke quarantine:

| from | event | guard exact | to | evidence wajib |
|---|---|---|---|---|
| UNSEALED_PREPARE | SEAL_VERIFICATION_START | preflight/gates/journal refs complete; exactly one active verification attempt per generation | PRESEAL_VERIFYING | `artifact-cas-pair-seal-attempt.v1` |
| PRESEAL_VERIFYING | SEAL_VERIFICATION_PASS | post-checkpoint/close hash match; manifest unique-temp fsync rename; journal head valid; composite refs required present or explicitly blocked | SEALED | `artifact-cas-pair-transition-evidence.v1` |
| PRESEAL_VERIFYING | SEMANTIC_VERIFICATION_FAIL | gate/schema/count/journal/verification failure selain mutation | FAILED_CLOSED | `artifact-cas-pair-transition-evidence.v1` |
| PRESEAL_VERIFYING | POSTHASH_MUTATION_BEFORE_SEAL | mutation terjadi setelah target hash dan sebelum SEALED commit | FAILED_CLOSED | `artifact-cas-pair-transition-evidence.v1` |
| PRESEAL_VERIFYING | CRASH_OR_TIMEOUT_RECOVERY_FAIL | crash window tidak dapat dibuktikan clean oleh journal/reread hash | FAILED_CLOSED | `artifact-cas-pair-transition-evidence.v1` |
| PRESEAL_VERIFYING | CRASH_OR_TIMEOUT_CLEAN_RECOVERY | journal+reread hash membuktikan tidak ada mutation/partial adoption; verification attempt dibatalkan clean | UNSEALED_PREPARE | `artifact-cas-pair-transition-evidence.v1` |
| SEALED | POSTHASH_MUTATION_AFTER_SEAL | mutation setelah SEALED commit | DISCARD_REQUIRED | `artifact-cas-pair-transition-evidence.v1` |
| SEALED | CONSUMPTION_BINDING_VERIFIED | upstream consumption marker schema+final transaction proof valid; saat ini schema absent sehingga row ini blocked dan tidak boleh disimulasikan sebagai pass | CONSUMED_OR_ACTIVATED | `artifact-cas-pair-consumption-evidence.v1` |
| SEALED | RESEAL_APPROVED | predecessor digest+chain valid; incident/quarantine refs bila ada; single-writer compare-and-swap menang | SEALED_SUPERSEDED_RETAINED | `artifact-cas-reseal-event.v1`; evidence juga mencatat creation generation baru initial `UNSEALED_PREPARE` sebagai separate generation entity, bukan target state row ini |
| FAILED_CLOSED | QUARANTINE_DISPOSITIONED_FOR_RESEAL | disposition valid, predecessor evidence lengkap, compare-and-swap menang | FAILED_CLOSED | `artifact-cas-reseal-event.v1`; evidence mencatat creation generation baru initial `UNSEALED_PREPARE` |
| QUARANTINED | QUARANTINE_DISPOSITIONED_FOR_RESEAL | disposition valid, predecessor evidence lengkap, compare-and-swap menang | QUARANTINED | `artifact-cas-reseal-event.v1`; evidence mencatat creation generation baru initial `UNSEALED_PREPARE` |
| DISCARD_REQUIRED | DESTRUCTION_COMPLETED | legal-hold scan/propagation pass, dependency graph proof pass, replication residual scan pass | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| CONSUMED_OR_ACTIVATED | RETENTION_METADATA_CLOSE | retention/destruction lifecycle selesai sesuai section 10/13 | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| SEALED | DESTRUCTION_COMPLETED | retention/destruction/legal-hold/dependency/residual checks pass dan object memang due/dispositioned | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| SEALED_SUPERSEDED_RETAINED | DESTRUCTION_COMPLETED | retention/destruction/legal-hold/dependency/residual checks pass | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| FAILED_CLOSED | DESTRUCTION_COMPLETED | retention/destruction/legal-hold/dependency/residual checks pass | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| QUARANTINED | DESTRUCTION_COMPLETED | disposition mengizinkan destruction dan semua checks pass | DESTROYED_EVIDENCED | `artifact-cas-pair-destruction-evidence.v1` |
| UNSEALED_PREPARE | INCONSISTENCY_DETECTED | hard contradiction, fork/custody/anchor/root/binding uncertainty, or unknown critical evidence | QUARANTINED | `artifact-cas-pair-transition-evidence.v1` |
| PRESEAL_VERIFYING | INCONSISTENCY_DETECTED | hard contradiction, fork/custody/anchor/root/binding uncertainty, or unknown critical evidence | QUARANTINED | `artifact-cas-pair-transition-evidence.v1` |
| SEALED | INCONSISTENCY_DETECTED | hard contradiction, fork/custody/anchor/root/binding uncertainty, or unknown critical evidence | QUARANTINED | `artifact-cas-pair-transition-evidence.v1` |
| SEALED_SUPERSEDED_RETAINED | INCONSISTENCY_DETECTED | hard contradiction, fork/custody/anchor/root/binding uncertainty, or unknown critical evidence | QUARANTINED | `artifact-cas-pair-transition-evidence.v1` |
| FAILED_CLOSED | INCONSISTENCY_DETECTED | hard contradiction, fork/custody/anchor/root/binding uncertainty, or unknown critical evidence | QUARANTINED | `artifact-cas-pair-transition-evidence.v1` |
| QUARANTINED | INCONSISTENCY_DETECTED | hard contradiction or unknown critical evidence baru saat sudah quarantined | QUARANTINED | `artifact-cas-pair-transition-evidence.v1`; append-only evidence, no state change |

Illegal always: overwrite target/manifest final, delete corrupt/uncertain final, manual SQLite repair, two active generations, reseal tanpa predecessor digest, forked concurrent reseal, `DISCARD_REQUIRED→SEALED`, `CONSUMED_OR_ACTIVATED→SEALED` pada generation sama. Concurrent reseal diselesaikan hanya oleh single-writer journal compare-and-swap; losing writer tidak menjadikan generation-nya active dan wajib quarantine/incident. Generation lama tetap queryable sebagai retained evidence tetapi tidak consumable.

Versioned evidence schemas minimum:

| Schema | Required typed fields exact |
|---|---|
| `artifact-cas-pair-seal-attempt.v1` | `schema` const, `attemptId`, `pairId`, `generationOrdinal` decimal string u64, `actorId` non-secret, `startedAtUtcMicros` decimal string u64, `inputDigestRefs[]` sorted object refs `{schemaName,schemaVersion,objectRef,sha256}`, `environment,dataClass,artifactPurpose` triplet |
| `artifact-cas-pair-transition-evidence.v1` | `schema` const, `eventId`, `event` enum v1, `fromState/toState` enum v1, `pairId`, `generationOrdinal`, `actorId`, `occurredAtUtcMicros`, `oldTargetSha256/newTargetSha256` tagged presence object, `manifestDigest`, `journalHeadDigest`, `failureClass` closed enum atau `NONE`, `evidenceRefs[]` sorted |
| `artifact-cas-reseal-event.v1` | `schema` const, `resealEventId`, `pairId`, `predecessorGenerationOrdinal`, `newGenerationOrdinal`, `predecessorTargetSha256`, `predecessorManifestDigest`, `reasonClass` enum `POST_HASH_MUTATION`, `QUARANTINE_DISPOSITION`, `CUSTODY_RECOVERY`, `OPERATOR_DISPOSITION_OTHER`, `incidentRefs[]`, `quarantineRefs[]`, `compareAndSwapJournalRef`, `actorId`, `occurredAtUtcMicros` |
| `artifact-cas-pair-consumption-evidence.v1` | `schema` const, `pairId`, `generationOrdinal`, `consumptionMarkerDigest`, `finalTransactionDigest`, `activationBoundaryDigest`, `occurredAtUtcMicros`; schema upstream marker/transaction masih absent sehingga object ini tidak dapat valid diproduksi sekarang |
| `artifact-cas-pair-destruction-evidence.v1` | `schema` const, `pairId`, `generationOrdinal`, `destructionEventId`, `legalHoldPropagationRefs[]`, `dependencyGraphProofRef`, `residualScanDigest`, `destructionMethod`, `occurredAtUtcMicros` |

Tagged hash presence object representation exact: `{"present":false}` atau `{"present":true,"value":{"algorithm":"sha256","hex":"<lowercase hex64>"}}`; tidak ada null, decimal ambiguity, omitted ambiguous field, uppercase hex, atau prose placeholder. Closed `failureClass` enum v1: `HASH_MISMATCH`, `SIZE_MISMATCH`, `TRUNCATED`, `POST_HASH_MUTATION`, `MANIFEST_MISSING`, `TARGET_MISSING`, `CONSUMPTION_BINDING_INVALID`, `CUSTODY_FORK`, `CUSTODY_ROLLBACK`, `ANCHOR_UNAVAILABLE`, `WRITE_CRASH_UNKNOWN`, `SCHEMA_INVALID`, `DEPENDENCY_BLOCKED`, `LEGAL_HOLD_BLOCKED`, `UNKNOWN_CRITICAL_EVIDENCE`. Validation vectors wajib menolak failureClass unknown, hash uppercase/panjang salah, tagged hash null, scalar/copy count inconsistency, dan transition pair tidak terdaftar.


## 2. Storage invariants yang bukan owner-optional

Invariant berikut sudah ditetapkan dokumen authoritative dan dirangkum di sini sebagai floor kontrak. Ia berlaku apa pun opsi owner yang dipilih pada section 3–13.

### 2.1 Identity dan locator

1. Locator/path bukan identity. Artifact root tidak masuk data binding, report checksum, logical chain, atau manifest content identity (EM6 §4.1.1). Desain lintas program sudah memilih **content-hash portability, bukan hard-pin path**.
2. Relative locator wajib dinormalisasi: Unicode NFC; forward slash `/` sebagai separator logical; tanpa absolute drive/UNC/root `/`; tanpa komponen `..`; tanpa symlink escape dari artifact root; case tidak di-fold dan collision-case pada filesystem case-insensitive ditolak.
3. Fingerprint/key epoch dibaca dari custody record write-protected/offsite owner, **bukan** dari artifact root atau database yang sedang diverifikasi (boundary §9).

### 2.2 Write semantics

1. Setiap file artifact immutable ditulis ke temporary file, flush/fsync, rename atomic dalam volume sama, fsync parent directory. Tidak ada overwrite silent; recovery hanya `verify-then-adopt` atau `quarantine` (EM6 §4.1.2, federated §9).
2. Write order EM6 exact: `input-inventory.json` + `conversion-spec.json` segera setelah preflight/binding seal; `execution-contract.json` setelah staging projection/cross validation dan sebelum manifest; chunks selama archive phase; `manifest.json` selalu terakhir.
3. F-PROJ export publish hanya melalui immutable generation directory + registry compare-and-swap; dua independent rename bukan publish authority.
4. Failure evidence immutable, tidak boleh ditimpa, ikut evidence package bila diminta audit; cleanup-nya manual dan mempertahankan audit minimum (EM6 R3-10, copy-forward §20.17.6).

### 2.3 Filesystem behavior floor

1. Preflight wajib probe create/write/read/rename/delete pada setiap root yang dipakai (runtime, target, workspace, evidence, attachment) sebelum evidence pertama (copy-forward §14).
2. Worst-case full path dihitung untuk file SQLite, `-wal`, `-shm`, temp rename, evidence chunk, dan deepest attachment `storage_key`. Pada Windows, probe harus `<240` karakter kecuali long-path mode terbukti aktif end-to-end untuk Node/sqlite/filesystem operations; tidak boleh mengandalkan `\\?\` tanpa test aktual.
3. Symlink/junction/reparse point refusal, regular-file proof, Unicode/case collision detection mengikuti copy-forward §20.10 untuk setiap root artifact.
4. Root tidak boleh berada pada Desktop, Documents, Downloads, OneDrive, folder profil panjang, temporary deeply nested, atau path cloud-sync (governance §5).
5. Artifact root migration slice memakai root berbeda per slice (`artifacts-em6` … `artifacts-em10` pada runbook exact-money); satu root tidak boleh dipakai ulang antar-slice; canonical file names tetap dan no-overwrite.

### 2.4 Verification/replication floor (federated §11)

1. Build/seal: streaming hash saat write, reread full bytes, verify manifest/count/digest.
2. Availability minimal **dua copy independent** untuk production availability claim. Write quorum: dua copy verified. Satu copy => `DEGRADED` dengan provenance degraded; nol copy => fail-closed. Repair full hash sebelum rejoin.
3. Startup/open cache: full content hash first open per artifact epoch; replacement full verify sebelum activation; cache invalidation atomic.
4. Periodic verification maksimum 24 jam atau restart, mana lebih dulu. Export job verify artifact sebelum archive streaming.
5. Replication health state machine federated/simple: `UNVERIFIED→VERIFYING→AVAILABLE|DEGRADED|UNAVAILABLE`; copy corrupt masuk `REPAIRING` hanya setelah quarantined, lalu full-hash verified sebelum kembali `AVAILABLE`. R3 memperlakukan ini sebagai **legacy rollup vocabulary**; machine implementation wajib memakai extended mapping exact section 5.2c, bukan menafsirkan simple state langsung.
6. Restore order: archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing.

### 2.5 Copy/evidence governance floor

1. Production copies mengikuti lifecycle `production-copy-governance-2026-12.md` §4.2 penuh; tidak ada status "arsipkan dulu" untuk plaintext copy.
2. Archive read-only tidak pernah dihapus oleh cleanup (copy-forward §15.3).
3. `_cf_*` control evidence diekspor dan diverifikasi **sebelum** cleanup; cleanup sebelum verified export menginvalidasi seal. **Namun C-16 tidak boleh diperlakukan sebagai settled:** audit adversarial menetapkan C-16 *not closed as implementable contract* (ADV-13/ADV-14) — (a) tidak ada canonical pre-drop streaming digest per control table maupun combined control-plane digest yang di-journal sebelum drop, sehingga equality live-vs-export tidak dapat diverifikasi ulang setelah state `CF_OBJECTS_DROPPED`; (b) recovery semantics contradictory antara `CF_DROP_POINT_OF_NO_RESUME_RECORDED` dan crash matrix yang masih mengizinkan rehydrate control objects dari pre-drop state. Konsekuensi exact untuk storage layer: export yang hash-bound sekalipun **tidak terbukti faithful**; storage/retention/verification duty atas export bytes tetap berlaku, tetapi tidak ada storage mechanism yang dapat menutup gap faithfulness/recovery ini — ia adalah dependency amendment upstream. Sampai amendment itu ada: (i) drill/verification/cleanup evidence yang menyentuh control export wajib membawa dependency marker ini; (ii) opsi retention/destruction untuk control export tidak boleh diasumsikan final-auditable; (iii) storage layer dilarang mengklaim seal validity berdasar export semata.
4. Inventory, hash custody, access log adalah tiga register terpisah yang saling menunjuk melalui `copyId`; ketiganya wajib untuk setiap copy produksi.
5. AI/LLM minimization: raw production rows tidak boleh masuk prompt/tools eksternal; hanya schema, error class, counts, hashes, timings, excerpt ter-review (governance §10.6).

## 3. XG-16 — approved artifact root, path ceiling, filesystem behavior

### 3.1 Yang sudah floor (bukan opsi)

Seluruh invariant section 2.1–2.3. Keputusan owner yang tersisa adalah **bentuk root layout, pemilihan drive/volume, dan kebijakan long-path**, bukan apakah probe/ceiling/per-family separation dilakukan.

### 3.2 Opsi O16-A — root layout: satu root artifact terpadu vs root per workstream vs root per slice/run

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-A1 — satu root terpadu** misalnya `<OpsRoot>\artifacts\` dengan subdirektori per family/run | Semua family F-EM6/F-XM/F-BND/F-PROJ/F-DB/F-TRC/F-OPS berbagi satu artifact root logical; runbook slice tetap wajib subdirektori berbeda per slice karena no-overwrite canonical names | Positif: satu preflight probe chain; satu relocation domain; satu retention sweep surface; inventory lebih sederhana. Negatif: satu volume/filesystem failure menimpa semua family sekaligus; worst-case path bertambah panjang karena kedalaman subdirektori; kesalahan cleanup scope dapat menyapu lintas family; tidak memenuhi syarat "independent copy" bila kedua replica CAS berada pada volume yang sama (lihat section 5). Operasional: root tunggal harus tetap memisahkan subdirektori per slice/run persis seperti runbook (`artifacts-em6`…`artifacts-em10` tidak boleh digabung). |
| **O16-A2 — root per workstream** misalnya `<OpsRoot>\em6\`, `<OpsRoot>\boundary\`, `<OpsRoot>\projection\` | Setiap family punya root sendiri pada volume yang sama atau berbeda | Positif: failure/cleanup domain per family; retention schedule per family lebih mudah diverifikasi; attachment/evidence besar EM6 tidak berbagi ceiling dengan small signed artifacts. Negatif: preflight probe berulang per root; relocation events tersebar; operator harus menjaga consistency binding lintas root melalui digest, bukan path. Operasional: cross-root references wajib content-addressed; tidak ada reference by relative path lintas root. |
| **O16-A3 — root per slice/run** (pola runbook exact-money saat ini, diperluas ke semua family) | Setiap run/slice mendapat root sendiri; root lama ditutup read-only setelah seal | Positif: isolation maksimum; forensic per run bersih; cocok dengan pola artifact root per slice yang sudah terbukti pada runbook EM6–EM10; closure evidence per run lengkap. Negatif: jumlah root dan inventory rows paling banyak; dedupe/CAS sharing lintas run tidak mungkin dalam satu root — membutuhkan CAS store terpisah atau copy tambahan (byte cost nyata untuk evidence gigabytes); operator path management paling berat. Operasional: tetap memerlukan satu index/catalog logical di luar root run agar verifier menemukan artifact final tanpa scanning seluruh disk. |

Tidak ada opsi yang dipilih. Interaksi: pilihan layout menentukan bentuk CAS store section 4 dan replication independence section 5. Opsi apa pun wajib membuktikan worst-case path `<240` untuk konfigurasi konkretnya pada preflight production, bukan asumsi fixture.

### 3.3 Opsi O16-B — drive/volume placement

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-B1 — drive data terpisah terenkripsi** (misalnya `D:\KasirOps\...` mengikuti governance §5) | Artifact/copy roots berada pada drive berbeda dari drive OS/aplikasi, full-volume encrypted | Positif: OS reinstall/upgrade tidak menyentuh evidence; volume dapat dijaminkan terpisah; path pendek mudah dicapai; co-location plaintext roots pada satu volume terenkripsi memenuhi governance §5.6. Negatif: tergantung hardware host; drive failure tunggal tetap single point untuk copy pertama — quorum copy kedua harus device/media lain; bila `D:` tidak ada pada mesin produksi, opsi ini tidak tersedia dan tidak boleh dipaksakan. |
| **O16-B2 — drive sistem terenkripsi** (`C:\KasirOps\...`) | Hanya drive `C:` yang tersedia/dipilih, full-disk encryption aktif | Positif: selalu tersedia; tidak ada dependency drive tambahan. Negatif: reinstall/reimage OS menghapus evidence kecuali replica kedua sudah verified; risiko operator salah scope cleanup OS tooling; kompetisi IO dengan database/aplikasi saat migration window dapat memperpanjang wall time — berinteraksi dengan XG-18 freeze budget. |
| **O16-B3 — removable/NAS terpisah sebagai copy pertama** | Copy pertama artifact langsung pada media terpisah | Positif: independence fisik sejak write pertama. Negatif: write quorum wall time meningkat; rename atomic/fsync semantics pada beberapa filesystem removable/NAS tidak sama dengan NTFS lokal — invariant section 2.2 harus dibuktikan ulang end-to-end pada media itu sebelum production, dan bila tidak dapat dibuktikan opsi ini fail; FAT/exFAT dilarang untuk plaintext working copy/key (governance §6.1). |

Constraint non-opsi: semua root yang dapat menampung plaintext harus berada pada volume/device terenkripsi dengan kontrol setara (governance §5.6). Opsi B1/B2/B3 mengatur placement copy pertama; replication copy kedua mengikuti section 5 dan tidak boleh berada pada failure domain yang sama.

### 3.4 Opsi O16-C — long-path policy Windows

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-C1 — strict `<240` tanpa long-path mode** (floor runbook saat ini) | Seluruh worst-case path harus `<240`; long-path mode tidak diasumsikan | Positif: sudah terbukti pada probe historis (210 chars fixture); tidak bergantung pada manifest/OS flags Node/sqlite yang belum terbukti end-to-end; paling konservatif. Negatif: membatasi kedalaman layout — berinteraksi dengan O16-A; deepest attachment `storage_key` user-controlled dapat memaksa root sangat pendek (`D:\ks` kelas). |
| **O16-C2 — long-path mode wajib dibuktikan, lalu ceiling dinaikkan** | Owner mengizinkan rely pada long-path mode setelah bukti end-to-end pada Node+sqlite+filesystem production host | Positif: layout lebih fleksibel. Negatif: bukti harus dihasilkan untuk exact production host/build, bukan dokumen umum; bila satu komponen toolchain tidak long-path-safe, failure muncul saat window migrasi — waktu paling buruk untuk menemukannya; evidence preflight menjadi lebih berat. Sampai bukti itu ada, ceiling efektif tetap `<240` dan migration tidak boleh menganggap C2 sudah dipilih. |

### 3.5 Opsi O16-D — filesystem type dan fitur yang disyaratkan

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O16-D1 — NTFS-only untuk semua root artifact/copy** | Semua root production/rehearsal pada NTFS lokal | Positif: ACL, rename atomic, fsync semantics, case behavior sudah menjadi asumsi seluruh dokumen; konsisten governance §6.1 (FAT/exFAT dilarang untuk plaintext/key). Negatif: membatasi media replica; exFAT USB besar tidak boleh menjadi replica root meski nyaman. |
| **O16-D2 — mengizinkan filesystem non-NTFS yang lulus contract probe** | Filesystem lain boleh bila probe section 2.3 plus Unicode/case/sparse/hardlink matrix lulus di atasnya | Positif: opsi media/NAS lebih luas. Negatif: matrix pembuktian besar (rename atomic, fsync directory, reparse semantics, sparse behavior, Unicode normalization, case collision); setiap filesystem baru menambah evidence burden permanen; kegagalan probe berarti root itu invalid, bukan negosiasi. |

### 3.6 Evidence wajib XG-16 apa pun opsinya (OP-EVIDENCE)

1. Output preflight probe per root: create/write/read/rename/delete pass, exact path, filesystem type, worst-case path length measured, long-path mode status aktual.
2. Matrix root yang disetujui owner: logical name, physical volume, encryption proof, family yang boleh menulis di situ.
3. Daftar negative test: symlink escape, junction, reparse, case-collision, `..` component, absolute path injection, deepest attachment path — semua fail-closed.
4. Keputusan owner tertulis dengan digest opsi yang dipilih, masuk `ownerDecisionRefs[]` boundary manifest sebelum production signing.

## 4. Content-addressed layout

### 4.1 Floor

1. Seluruh artifact immutable di-address oleh content hash SHA-256 lowercase hex; referensi lintas artifact memakai content id/digest, bukan path.
2. Sharding/fanout directory CAS, bila dipakai, adalah detail layout yang tidak mengubah identity; locator normalization section 2.1 berlaku.
3. Setiap object CAS write-once: temp write → fsync → atomic rename → verify reread → publish ke index/registry. Tidak ada overwrite; dua object byte-identical boleh share satu physical copy hanya dalam satu replica domain — sharing lintas replica domain merusak independence quorum.
4. Garbage collection object CAS hanya setelah retention decision section 10 dan hanya dengan cleanup evidence section 13.

### 4.2 Opsi O-CAS — bentuk store

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CAS1 — satu unified CAS store per replica domain untuk semua family** | F-EM6/F-XM/F-BND/F-PROJ/F-DB/F-TRC/F-OPS large objects berbagi satu store content-addressed dengan index per family | Positif: dedupe byte-identical objects (misalnya chunk yang sama muncul di rehearsal ulang) menghemat disk nyata pada evidence orde gigabytes; satu verification sweep surface; satu replication unit. Negatif: blast radius corruption/retention mistake lintas family; retention schedule berbeda per family harus diimplementasikan sebagai refcount/policy di atas store bersama — kompleksitas implementation naik; small signed artifacts tidak mendapat benefit apa pun dari sharing tetapi ikut menanggung risiko. |
| **O-CAS2 — CAS store per family, satu per replica domain** | Setiap family punya store/index sendiri | Positif: trust-model separation sejajar physical separation — memperkuat C-17; retention per family sederhana dan auditable; failure domain per family. Negatif: dedupe lintas family hilang; total byte cost lebih tinggi; lebih banyak sweep/verification jobs untuk dijadwalkan dalam interval 24 jam yang sama — berinteraksi dengan section 7. |
| **O-CAS3 — layout direktori manifest-centric tanpa dedupe** (pola EM6 saat ini: setiap evidence package direktori self-contained) | Tidak ada store global; setiap package membawa chunks+sidecars+manifest sendiri; references by digest | Positif: sudah proven pada EM6 R3; package portable/relocatable sebagai unit — chain-of-custody section 11 paling sederhana; tidak ada refcount/gc complexity; verification scope per package jelas. Negatif: duplikasi byte penuh antar package/run; evidence 10-tahun orde gigabytes dapat berlipat signifikan pada rehearsal iterations — storage measurement section 12 menjadi constraint keras; tidak ada single sweep surface sehingga verification scheduling harus enumerasi packages. |

Catatan exact: O-CAS3 adalah posture authoritative EM6 saat ini. Memilih O-CAS1/O-CAS2 untuk EM6 berarti amendemen desain EM6 — consequence-nya versioning document + golden vectors baru sesuai R3 versioning rules, bukan sekadar keputusan storage. Untuk F-PROJ, federated §11 sudah menamai "projection CAS refs" sehingga projection artifact memang dimodelkan content-addressed; bentuk physical store-nya tetap owner-open di antara ketiga opsi.

### 4.3 Opsi fanout (informatif, non-blocking)

Sharding `cas/ab/abcdef…` dua level vs flat directory adalah parameter implementation detail selama: (a) locator normalization section 2.1 dipatuhi; (b) jumlah entries per directory terukur pada rehearsal dan tidak mendegradasi filesystem enumeration dalam verification sweep 24 jam; (c) tidak menjadi identity. Tidak perlu keputusan owner terpisah; cukup dibuktikan pada scale rehearsal WS-04.

## 5. XG-23a — replication quorum

### 5.1 Floor (federated §11, bukan opsi)

Dua copy independent verified untuk availability claim; write quorum dua; satu copy `DEGRADED`; nol copy fail-closed; repair full-hash sebelum rejoin. Per-copy dan aggregate state machine exact ada pada section 5.2b. Owner tidak dapat menurunkan quorum di bawah dua tanpa amendment federated R3.

### 5.2 Yang owner-open

**Definisi "independent"** dan **jumlah replica di atas floor**.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-A1 — quorum 2: host-internal copy + satu copy pada device/media berbeda di lokasi sama** | Independence = physical media berbeda, lokasi sama | Positif: menutup disk failure tunggal; wall time replication rendah; drill murah. Negatif: tidak menutup fire/theft/flood satu lokasi; bila host compromise, kedua copy berada dalam reach attacker yang sama walau media berbeda — berinteraksi dengan D1 single-host residual risk yang owner sudah hadapi; tidak memenuhi posture RPO offsite backup runbook. |
| **O23-A2 — quorum 2 dengan satu copy offsite** | Copy kedua pada media yang dibawa ke lokasi berbeda (selaras pola USB-A/USB-B backup) | Positif: menutup disaster satu lokasi; konsisten dengan custody harian yang sudah berjalan — incremental burden kecil. Negatif: copy offsite paling baru pun dapat tertinggal hingga 24 jam/close-of-business mengikuti irama rotasi; restore dari copy offsite menambah wall time restore — berinteraksi langsung dengan `restoreWindowMinutes` section 8; USB flash wear/write endurance untuk evidence gigabytes harus diukur, bukan diasumsikan. |
| **O23-A3 — quorum 3: host + onsite-media + offsite** | Tiga copy independent verified | Positif: degraded tolerance lebih baik — satu copy hilang tidak langsung `DEGRADED` borderline; repair source redundancy. Negatif: write quorum definition harus diputuskan (2-of-3 write + async third, atau 3-of-3 blocking); 3-of-3 blocking memperpanjang migration window sebab copy offsite tidak real-time — pada praktiknya memaksa async third dengan provenance lag, yang harus dinyatakan jujur dalam backup manifest `casReplicationStatus`; biaya media dan drill naik. |

**Catatan interaction penting:** rotasi USB-A/USB-B backup runbook saat ini menolak `database_plus_external_bytes` karena external artifact bytes belum portable sebagai paket USB pada HEAD (governance §4.3.3). Konsekuensinya: selama gap implementasi itu ada, copy artifact migration/evidence **tidak boleh mengklaim** ikut terlindungi oleh rotasi USB backup. Opsi O23-A2/A3 mensyaratkan mekanisme transport artifact sendiri (packaging replication CAS) dengan evidence verify; menganggap USB backup sudah mencakup artifact adalah klaim palsu.

### 5.2a Rekonsiliasi exact: content seal vs availability quorum

Sebelum memilih write model, dua properti berbeda pada federated §11 harus dipisah exact — mencampurnya adalah cara quorum diam-diam dilemahkan:

1. **Content seal adalah operasi per-copy** (federated §11.1): streaming hash saat write, reread full bytes, verify manifest/count/digest. Seal membuktikan satu copy content-valid. Seal tidak pernah melibatkan copy kedua dan tidak menghasilkan availability apa pun.
2. **Availability adalah properti quorum** (federated §11.2): dua copy independent verified. Satu copy — walau sealed sempurna — adalah `DEGRADED`; query hanya boleh memakai copy verified dengan provenance degraded; nol copy fail-closed.
3. Konsekuensi exact: **tidak ada write model yang dapat mengubah quorum.** Yang owner-open hanya (a) kapan write pipeline dianggap selesai, dan (b) bagaimana lag window menuju quorum dicatat, dibatasi, dan dieskalasi. Artifact single-copy tidak pernah boleh diklaim available, tidak peduli opsi mana yang dipilih.
4. Yang **bukan opsi** dan memerlukan amendment versioned pada federated R3: availability claim dengan kurang dari dua copy verified; memperlakukan `DEGRADED` sebagai steady-state acceptable untuk production availability; write path yang menghapus kewajiban copy kedua; mengubah state machine section 2.4 item 5.

| Opsi tambahan — write blocking | Arti exact | Consequence exact |
|---|---|---|
| **O23-W1 — write quorum blocking synchronous** | Write operation tidak return success sampai dua copy independent verified. Tidak ada steady-state single-copy yang dapat dibaca downstream setelah write success, tetapi **lag/crash window tidak nol**: copy pertama dapat sudah fsync/rename ketika copy kedua atau registry publish belum commit. Window itu harus tidak-visible bagi consumer dan direkonsiliasi oleh crash matrix section 5.2b | Positif: tidak pernah ada artifact single-copy yang dapat terbaca pipeline downstream sebagai input sah; degraded window minimal; drill evidence paling sederhana. Negatif: replication failure mem-block migration pipeline pada titik seal — freeze window inflation; media lambat/offsite memperpanjang window secara langsung — berinteraksi XG-18 freeze budget; write amplification synchronous harus diukur rehearsal. |
| **O23-W2 — degraded-seal: per-copy seal + replication asynchronous berbatas waktu, tanpa availability claim sebelum quorum** | Content seal completes pada copy pertama (federated §11.1 murni). Artifact langsung tercatat inventory dengan replication state `UNVERIFIED→VERIFYING`; selama copy kedua belum verified artifact berada pada posture satu-copy sehingga availability state-nya `DEGRADED` **by definition, bukan by incident**. Selama window itu: seluruh consumption yang bergantung availability claim — crossing production, rehearsal acceptance, `casReplicationStatus` selain degraded dalam backup manifest, production availability evidence — **dilarang**; reads artifact hanya dengan provenance degraded sesuai floor. Copy kedua wajib verified dalam deadline owner-chosen; deadline lewat => state tetap `DEGRADED` + escalation duty harian operator; artifact tidak pernah menjadi "sealed and available" pada satu copy. Quorum dua copy verified tidak berubah sedikit pun | Positif: migration pipeline tidak ter-block media lambat; konsisten dengan state machine federated yang memang mengenal `DEGRADED` sebagai state sah transisi. Negatif: lag window adalah periode object-single-copy yang harus diawasi — satu corruption pada copy pertama selama window berarti artifact tidak recoverable dari replication domain itu; deadline numeric baru memerlukan measurement rehearsal; operator wajib memantau lag sebagai duty harian dengan escalation tertulis; drill harus membuktikan tidak ada consumption availability-dependent selama window — bila drill tidak dapat membuktikan enforcement itu, opsi ini tidak implementable dan owner harus memilih W1. |

Tidak ada opsi yang dipilih. Nilai deadline replication lag pada O23-W2 adalah owner-open numeric yang memerlukan measurement rehearsal, seperti pola XG-07/XG-18. Bila suatu hari owner menginginkan artifact terklaim available pada satu copy, atau `DEGRADED` sebagai steady-state production, itu **bukan** keputusan owner pada packet R4 — itu amendment federated R3 melalui lane desain, dengan consequence versioning document + acceptance evidence baru.

### 5.2b Replication/degraded state machine executable

State machine dibagi dua level. Tidak ada state aggregate yang boleh disimpulkan hanya dari path existence.

#### A. Per-copy states

| State | Masuk karena | Guard/verifikasi yang wajib | Evidence output |
|---|---|---|---|
| `UNVERIFIED` | object/copy pertama kali terdeteksi atau baru ditulis | locator normalized, tidak traversal/symlink escape, belum authoritative | inventory row dengan `verificationStatus=UNVERIFIED` |
| `VERIFYING` | verification job mulai | read-only open; content bytes reread; manifest/count/digest/custody refs dicek; environment triplet dicek | verification attempt digest, start/finish, depth |
| `VERIFIED` | full required verification pass | content/hash structural pass + environment triplet valid + dependency refs tidak unknown | per-copy verification evidence immutable |
| `CORRUPT` | mismatch byte/hash/manifest/chain/environment atau truncation | tidak boleh read/serve/repair in-place; copy lain dicek | failure evidence immutable; copy id + mismatch class |
| `QUARANTINED` | corrupt/uncertain/rename unknown/fork/stale/compromise exposure | hanya diagnostic read oleh verifier/incident role | quarantine event + reason + owner/incident disposition refs |
| `REPAIRING` | repair dari copy verified independent dimulai | sumber copy harus `VERIFIED`/`AVAILABLE_COPY` dan independent; target tidak authoritative sampai reverify | repair job id, source digest, bytes copied, fsync evidence |
| `AVAILABLE_COPY` | copy verified dan publish registry committed | publish/index transaction commit + parent fsync; visibility flag atomically true | publish evidence; eligible untuk quorum count |
| `UNAVAILABLE_COPY` | copy hilang, media offline, publish rollback, verification expired/gagal, atau replication dependency absent | tidak dihitung quorum; consumer tidak boleh memilihnya | unavailable reason + last known verified evidence |

Transisi yang tidak sah: `CORRUPT→AVAILABLE_COPY` tanpa `QUARANTINED`, `REPAIRING` + full-hash verify; `UNVERIFIED→AVAILABLE_COPY` tanpa verification evidence; mengedit bit copy corrupt in-place; menjadikan rename-unknown success tanpa reread/digest proof. Semua transisi gagal menulis immutable failure evidence.

Per-copy state enum closed v1 exactly: `UNVERIFIED`, `VERIFYING`, `VERIFIED`, `CORRUPT`, `QUARANTINED`, `REPAIRING`, `AVAILABLE_COPY`, `UNAVAILABLE_COPY`, `RETIRED_COPY`. Event closed enum v1 exactly: `DISCOVERED`, `WRITE_COMPLETED`, `VERIFY_START`, `VERIFY_PASS`, `VERIFY_FAIL`, `CORRUPTION_DETECTED`, `QUARANTINE_APPLIED`, `REPAIR_START`, `REPAIR_VERIFY_PASS`, `REPAIR_VERIFY_FAIL`, `PUBLISH_COMMITTED`, `PUBLISH_ROLLBACK_OR_UNKNOWN`, `MEDIA_OR_COPY_LOST`, `STALE_OR_FORK_DETECTED`, `DISPOSITIONED_RETIRE`. Creation dari no existing copy adalah constructor input terpisah, bukan state machine row: `DISCOVERED` atau `WRITE_COMPLETED` dengan locator normalized membuat copy baru pada `UNVERIFIED`. Matrix valid concrete exact; tidak ada meta-selector, slash state, pseudo-state, atau non-enum target:

| from | event | guard exact | to |
|---|---|---|---|
| `UNVERIFIED` | `VERIFY_START` | read-only open; attemptId unique for generation/copy | `VERIFYING` |
| `UNVERIFIED` | `CORRUPTION_DETECTED` | corruption evidence immutable | `CORRUPT` |
| `UNVERIFIED` | `QUARANTINE_APPLIED` | incident/quarantine refs valid | `QUARANTINED` |
| `UNVERIFIED` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `UNVERIFIED` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `UNVERIFIED` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |
| `VERIFYING` | `VERIFY_START` | same attemptId and byte-identical request; idempotent no-op | `VERIFYING` |
| `VERIFYING` | `VERIFY_PASS` | full required verification evidence valid | `VERIFIED` |
| `VERIFYING` | `VERIFY_FAIL` | verification failure evidence immutable | `CORRUPT` |
| `VERIFYING` | `CORRUPTION_DETECTED` | corruption evidence immutable | `CORRUPT` |
| `VERIFYING` | `QUARANTINE_APPLIED` | incident/quarantine refs valid; attempt aborted with evidence | `QUARANTINED` |
| `VERIFYING` | `MEDIA_OR_COPY_LOST` | copy/media unavailable; attempt aborted with evidence | `UNAVAILABLE_COPY` |
| `VERIFYING` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `VERIFIED` | `VERIFY_START` | periodic/reverification read-only open; new attemptId | `VERIFYING` |
| `VERIFIED` | `PUBLISH_COMMITTED` | registry/index transaction + parent fsync valid | `AVAILABLE_COPY` |
| `VERIFIED` | `PUBLISH_ROLLBACK_OR_UNKNOWN` | publish proof absent/uncertain | `UNAVAILABLE_COPY` |
| `VERIFIED` | `CORRUPTION_DETECTED` | corruption evidence immutable | `QUARANTINED` |
| `VERIFIED` | `QUARANTINE_APPLIED` | incident/quarantine refs valid | `QUARANTINED` |
| `VERIFIED` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `VERIFIED` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `VERIFIED` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |
| `CORRUPT` | `QUARANTINE_APPLIED` | incident/quarantine refs valid | `QUARANTINED` |
| `CORRUPT` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `CORRUPT` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `CORRUPT` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |
| `QUARANTINED` | `REPAIR_START` | independent VERIFIED or AVAILABLE_COPY source; disposition valid | `REPAIRING` |
| `QUARANTINED` | `CORRUPTION_DETECTED` | new corruption evidence immutable; append-only no-op state | `QUARANTINED` |
| `QUARANTINED` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `QUARANTINED` | `STALE_OR_FORK_DETECTED` | additional stale/fork evidence; append-only no-op state | `QUARANTINED` |
| `QUARANTINED` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |
| `REPAIRING` | `REPAIR_VERIFY_PASS` | full rehash/reread pass | `VERIFIED` |
| `REPAIRING` | `REPAIR_VERIFY_FAIL` | mismatch/uncertain | `QUARANTINED` |
| `REPAIRING` | `CORRUPTION_DETECTED` | corruption evidence immutable | `QUARANTINED` |
| `REPAIRING` | `QUARANTINE_APPLIED` | incident/quarantine refs valid; repair aborted with evidence | `QUARANTINED` |
| `REPAIRING` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `REPAIRING` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `AVAILABLE_COPY` | `VERIFY_START` | periodic/reverification read-only open; new attemptId | `VERIFYING` |
| `AVAILABLE_COPY` | `VERIFY_FAIL` | synchronous health-check failure evidence immutable | `QUARANTINED` |
| `AVAILABLE_COPY` | `CORRUPTION_DETECTED` | corruption post-publish evidence immutable | `QUARANTINED` |
| `AVAILABLE_COPY` | `QUARANTINE_APPLIED` | incident/quarantine refs valid | `QUARANTINED` |
| `AVAILABLE_COPY` | `PUBLISH_ROLLBACK_OR_UNKNOWN` | publish proof absent/uncertain | `UNAVAILABLE_COPY` |
| `AVAILABLE_COPY` | `MEDIA_OR_COPY_LOST` | copy/media unavailable | `UNAVAILABLE_COPY` |
| `AVAILABLE_COPY` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `AVAILABLE_COPY` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |
| `UNAVAILABLE_COPY` | `QUARANTINE_APPLIED` | incident/quarantine refs valid | `QUARANTINED` |
| `UNAVAILABLE_COPY` | `DISCOVERED` | locator normalized and content identity proof valid | `UNVERIFIED` |
| `UNAVAILABLE_COPY` | `WRITE_COMPLETED` | replacement copy write completed and fsync evidence valid | `UNVERIFIED` |
| `UNAVAILABLE_COPY` | `MEDIA_OR_COPY_LOST` | still unavailable; append-only no-op state | `UNAVAILABLE_COPY` |
| `UNAVAILABLE_COPY` | `STALE_OR_FORK_DETECTED` | stale/fork evidence valid | `QUARANTINED` |
| `UNAVAILABLE_COPY` | `DISPOSITIONED_RETIRE` | retention/destruction authority valid | `RETIRED_COPY` |

Semua `(state,event)` pairs yang tidak terdaftar illegal-by-default dan menghasilkan immutable failure evidence dengan error `REPLICATION_TRANSITION_INVALID`, bukan silent no-op. Duplicate event dengan same `attemptId` dan payload byte-identical hanya idempotent bila row idempotency exact ada; same id dengan payload berbeda adalah fork/fail-closed. `(AVAILABLE_COPY,CORRUPTION_DETECTED)` dan `(AVAILABLE_COPY,VERIFY_FAIL)` adalah machine rows di atas, bukan prose patch. Re-entry dari `UNAVAILABLE_COPY` hanya melalui `DISCOVERED` atau `WRITE_COMPLETED` menuju `UNVERIFIED`; direct re-entry ke `VERIFIED`/`AVAILABLE_COPY` illegal. Validator matrix wajib reject duplicate `(from,event)` rows, non-enum targets, overlapping guards, atau two different outcomes untuk pair sama dengan `REPLICATION_MACHINE_NORMALIZATION_INVALID`.

Negative machine vectors embedded exact berikut adalah discriminated union `artifact-cas-replication-negative-vector.v1`. Field set canonical exact per `vectorKind`:

- `COUNT_INCONSISTENCY`: `schema`, `vectorId`, `vectorKind`, `evaluatedArtifact`, `copies[]`, `scalarBytesAvailable`, `scalarCopiesVerified`, `evidenceArtifacts[]`, `expectedError`.
- `COPY_EVIDENCE_INVARIANT`: field set sama dengan `COUNT_INCONSISTENCY`; perbedaan adalah oracle invariant yang diuji.
- `COPY_ENTRY_SCHEMA`: `schema`, `vectorId`, `vectorKind`, `copyEntry`, `expectedError`.
- `TRANSITION_EXPECTATION`: `schema`, `vectorId`, `vectorKind`, `fromState`, `event`, `claimedToState`, `expectedError`.
- `DEADLINE_EQUALITY`: `schema`, `vectorId`, `vectorKind`, `deadlineMicros`, `elapsedMicros`, `claimedDeadlineState`, `expectedError`.
- `DEADLINE_DEVIATION`: `schema`, `vectorId`, `vectorKind`, `deadlineMicros`, `deviationCommitUtcMicros`, `claimedDeviationValid`, `expectedError`.

`evaluatedArtifact` adalah object exact `{schemaName,schemaVersion,objectRef,contentSha256}`; `contentSha256` adalah target digest yang dibandingkan dengan setiap `copy.contentSha256`, sehingga tidak ada implicit target operand. Count/evidence vectors memakai semua key copy-entry exact. `evidenceArtifacts[]` memuat canonical proof artifacts positive yang tersedia; setiap artifact harus recompute ke `sha256` embedded. Evidence ref valid hanya bila resolve exact by `objectRef+sha256` ke embedded artifact **dan** artifact canonical result adalah `VALID`. Empty array adalah affirmative absent evidence, bukan omitted/unknown. Validation precedence exact: (1) copy-entry shape/schema validation, error `REPLICATION_COPY_ENTRY_SCHEMA_INVALID`; (2) evaluated-artifact/target shape validation; (3) evidence resolution/validity, dengan publish ref yang absent/unresolvable/invalid pada copy `AVAILABLE_COPY` menghasilkan `REPLICATION_PUBLISH_PROOF_MISSING`; (4) scalar/count invariant, error `REPLICATION_COPY_COUNT_INCONSISTENT` atau `REPLICATION_VERIFIED_COUNT_INCONSISTENT`; (5) transition/deadline oracle. Karena itu `NV-REP-007` schema-valid tetapi publish proof-nya unresolvable secara semantic; ia bukan omitted-key case.

```json
[
  {
    "claimedDeadlineState": "EXPIRED",
    "deadlineMicros": "1700000000000000",
    "elapsedMicros": "1700000000000000",
    "expectedError": "DEADLINE_EQUALITY_INVALID",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-DL-001",
    "vectorKind": "DEADLINE_EQUALITY"
  },
  {
    "claimedDeviationValid": true,
    "deadlineMicros": "1700000000000000",
    "deviationCommitUtcMicros": "1700000000000001",
    "expectedError": "DEVIATION_DEADLINE_INVALID",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-DL-002",
    "vectorKind": "DEADLINE_DEVIATION"
  },
  {
    "copies": [
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-a",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-001-copy-a-verification",
            "sha256": "5704626b6001253802d67c7f09c171c4a19991e088ed357180fbb96f80c01f8e"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-001-copy-a-publish",
            "sha256": "7b18578113558e0689f00bb22bf9353774b0583408ff7f516243518c225649b5"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-001-copy-a-independence",
            "sha256": "de0e17df175b9313c11289b3b469650db93bd775b38dbe1c01d0f21a4a31bde6"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-001-copy-a-media",
            "sha256": "ee097c048b5ffa188f87056893f6dc40765390d15fc1103b7d7ed1a349af20b8"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      }
    ],
    "scalarBytesAvailable": "2",
    "scalarCopiesVerified": "1",
    "evidenceArtifacts": [
      {
        "objectRef": "proof-nv-rep-001-copy-a-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-001-copy-a-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "5704626b6001253802d67c7f09c171c4a19991e088ed357180fbb96f80c01f8e"
      },
      {
        "objectRef": "proof-nv-rep-001-copy-a-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-001-copy-a-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "7b18578113558e0689f00bb22bf9353774b0583408ff7f516243518c225649b5"
      },
      {
        "objectRef": "proof-nv-rep-001-copy-a-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-001-copy-a-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "de0e17df175b9313c11289b3b469650db93bd775b38dbe1c01d0f21a4a31bde6"
      },
      {
        "objectRef": "proof-nv-rep-001-copy-a-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-001-copy-a-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "ee097c048b5ffa188f87056893f6dc40765390d15fc1103b7d7ed1a349af20b8"
      }
    ],
    "expectedError": "REPLICATION_COPY_COUNT_INCONSISTENT",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-001",
    "vectorKind": "COUNT_INCONSISTENCY",
    "evaluatedArtifact": {
      "schemaName": "artifact-cas-synthetic-artifact.v1",
      "schemaVersion": "1",
      "objectRef": "artifact-nv-rep-001",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111"
    }
  },
  {
    "copies": [
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-a",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-a-verification",
            "sha256": "5431ab788e39cff31a9d78c727f7e4eedf2ae44ad99087a8f212ffd83b415fe9"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-a-publish",
            "sha256": "ae6389cf7a278a5be8140490caceb50ceea5d2451429ec651d4b8592a897b5f4"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-a-independence",
            "sha256": "6d244415aee456c6f431ea4454dc46041a6fb023c1461b7bd6c6c846cb307b47"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-a-media",
            "sha256": "37899d1ec9fa061f054218ba023a03cb1ff1a928e4c371ff6987a382dc82b640"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      },
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-b",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-b-verification",
            "sha256": "63c14978a190212feae85817ef4dde5103f3e2d77914ed452c40394ac420d3ba"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-b-publish",
            "sha256": "59c4db374e499b3c83f94529e92e73e2714f4d262b9a6a0a0a00b4a17095f1aa"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-b-independence",
            "sha256": "f48cc6352456316ec8b5645c1eb6973d81af019b3be8d4ae265805a8efc36c2b"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-002-copy-b-media",
            "sha256": "13578cff894172d584b629916adb47c6914ee445ff84c69d64af8c14f7498a90"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      }
    ],
    "scalarBytesAvailable": "2",
    "scalarCopiesVerified": "2",
    "evidenceArtifacts": [
      {
        "objectRef": "proof-nv-rep-002-copy-a-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-a-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "5431ab788e39cff31a9d78c727f7e4eedf2ae44ad99087a8f212ffd83b415fe9"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-a-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-a-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "ae6389cf7a278a5be8140490caceb50ceea5d2451429ec651d4b8592a897b5f4"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-a-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-a-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "6d244415aee456c6f431ea4454dc46041a6fb023c1461b7bd6c6c846cb307b47"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-a-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-a-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "37899d1ec9fa061f054218ba023a03cb1ff1a928e4c371ff6987a382dc82b640"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-b-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-b-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "63c14978a190212feae85817ef4dde5103f3e2d77914ed452c40394ac420d3ba"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-b-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-b-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "59c4db374e499b3c83f94529e92e73e2714f4d262b9a6a0a0a00b4a17095f1aa"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-b-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-b-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "f48cc6352456316ec8b5645c1eb6973d81af019b3be8d4ae265805a8efc36c2b"
      },
      {
        "objectRef": "proof-nv-rep-002-copy-b-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-002-copy-b-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "13578cff894172d584b629916adb47c6914ee445ff84c69d64af8c14f7498a90"
      }
    ],
    "expectedError": "REPLICATION_COPY_COUNT_INCONSISTENT",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-002",
    "vectorKind": "COUNT_INCONSISTENCY",
    "evaluatedArtifact": {
      "schemaName": "artifact-cas-synthetic-artifact.v1",
      "schemaVersion": "1",
      "objectRef": "artifact-nv-rep-002",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111"
    }
  },
  {
    "claimedToState": "AVAILABLE_COPY",
    "event": "CORRUPTION_DETECTED",
    "expectedError": "REPLICATION_TRANSITION_INVALID",
    "fromState": "AVAILABLE_COPY",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-003",
    "vectorKind": "TRANSITION_EXPECTATION"
  },
  {
    "claimedToState": "VERIFIED",
    "event": "VERIFY_PASS",
    "expectedError": "REPLICATION_TRANSITION_INVALID",
    "fromState": "UNAVAILABLE_COPY",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-004",
    "vectorKind": "TRANSITION_EXPECTATION"
  },
  {
    "copies": [
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-a",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-a-verification",
            "sha256": "9ad84d4eac27ba47ceeaeb378787330827a927fa8307d6c0b3f53c03645310b8"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-a-publish",
            "sha256": "9f158238fc8880661a9acdc5b2b2dd716f9be8a8b3ffc0e3382e0d888978fe82"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-a-independence",
            "sha256": "ab8705473dd95b0f3829d34b68c3e1050c963c5055159742a90170e69a47a8ba"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-a-media",
            "sha256": "a1885459c410a5cf966b2f3dc494824e51dc1ee376b5b8fd3b48cc9e50996a7e"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      },
      {
        "replicaDomainId": "domain-b",
        "copyId": "copy-b",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-b-verification",
            "sha256": "ecdad75d68f4dc616b9f1c52523b213e0ab320f7e3df9d67a18c4361a04e8a5e"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-b-publish",
            "sha256": "abcd17aae8e6e82f251e21ec5c7d77a5dc97de19175764b0975d958f6c858caa"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-b-independence",
            "sha256": "a4cba4981672006acbbc8a8b0362626d3646b943203c9f511fc566f02aa2d149"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-005-copy-b-media",
            "sha256": "9bfcb965af0eb662bdefc7000f8108087121bdb1eb32f7b881b550e92e4f9fa5"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      }
    ],
    "scalarBytesAvailable": "1",
    "scalarCopiesVerified": "2",
    "evidenceArtifacts": [
      {
        "objectRef": "proof-nv-rep-005-copy-a-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-a-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "9ad84d4eac27ba47ceeaeb378787330827a927fa8307d6c0b3f53c03645310b8"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-a-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-a-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "9f158238fc8880661a9acdc5b2b2dd716f9be8a8b3ffc0e3382e0d888978fe82"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-a-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-a-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "ab8705473dd95b0f3829d34b68c3e1050c963c5055159742a90170e69a47a8ba"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-a-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-a-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "a1885459c410a5cf966b2f3dc494824e51dc1ee376b5b8fd3b48cc9e50996a7e"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-b-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-b-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "ecdad75d68f4dc616b9f1c52523b213e0ab320f7e3df9d67a18c4361a04e8a5e"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-b-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-b-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "abcd17aae8e6e82f251e21ec5c7d77a5dc97de19175764b0975d958f6c858caa"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-b-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-b-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "a4cba4981672006acbbc8a8b0362626d3646b943203c9f511fc566f02aa2d149"
      },
      {
        "objectRef": "proof-nv-rep-005-copy-b-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-005-copy-b-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "9bfcb965af0eb662bdefc7000f8108087121bdb1eb32f7b881b550e92e4f9fa5"
      }
    ],
    "expectedError": "REPLICATION_COPY_COUNT_INCONSISTENT",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-005",
    "vectorKind": "COUNT_INCONSISTENCY",
    "evaluatedArtifact": {
      "schemaName": "artifact-cas-synthetic-artifact.v1",
      "schemaVersion": "1",
      "objectRef": "artifact-nv-rep-005",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111"
    }
  },
  {
    "copies": [
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-a",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-a-verification",
            "sha256": "b0e29bc1a87717164315cfb347470c1391a5015f897fdea6a245d445d07297f5"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-a-publish",
            "sha256": "aab3764dc65b6f1bec0c2780a8021969c3e9db2741b77a72359f57129355ddda"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-a-independence",
            "sha256": "105fa1944371c89e8f2e99c1d291ad926c060764f7dba6fcb8ab38eabd9c23d1"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-a-media",
            "sha256": "5e3031bd932a9b7ecaa892fc355cc3de7acdb1a453c6b46d66331a9ee81b397b"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      },
      {
        "replicaDomainId": "domain-b",
        "copyId": "copy-b",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-b-verification",
            "sha256": "62babfc282b909f1558d46cc7ba08971da5aef3417f91fa8aa1187358e7ca546"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-b-publish",
            "sha256": "aaf0da9b11225c2281d752dca7e450319f075d8ef732da412c35c49c63ad2520"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-b-independence",
            "sha256": "b67ad5cc673435239e74889f128f469070c81be7372808d06d4385ab5a19cedf"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-006-copy-b-media",
            "sha256": "3d5302f71898399d125f174e14c913f4d133ee890d2cf7e83a62bb37887d4fe2"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      }
    ],
    "scalarBytesAvailable": "2",
    "scalarCopiesVerified": "1",
    "evidenceArtifacts": [
      {
        "objectRef": "proof-nv-rep-006-copy-a-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-a-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "b0e29bc1a87717164315cfb347470c1391a5015f897fdea6a245d445d07297f5"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-a-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-a-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "aab3764dc65b6f1bec0c2780a8021969c3e9db2741b77a72359f57129355ddda"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-a-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-a-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "105fa1944371c89e8f2e99c1d291ad926c060764f7dba6fcb8ab38eabd9c23d1"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-a-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-a-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "5e3031bd932a9b7ecaa892fc355cc3de7acdb1a453c6b46d66331a9ee81b397b"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-b-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-b-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "62babfc282b909f1558d46cc7ba08971da5aef3417f91fa8aa1187358e7ca546"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-b-publish",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-b-publish\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "aaf0da9b11225c2281d752dca7e450319f075d8ef732da412c35c49c63ad2520"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-b-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-b-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "b67ad5cc673435239e74889f128f469070c81be7372808d06d4385ab5a19cedf"
      },
      {
        "objectRef": "proof-nv-rep-006-copy-b-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-006-copy-b-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "3d5302f71898399d125f174e14c913f4d133ee890d2cf7e83a62bb37887d4fe2"
      }
    ],
    "expectedError": "REPLICATION_VERIFIED_COUNT_INCONSISTENT",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-006",
    "vectorKind": "COUNT_INCONSISTENCY",
    "evaluatedArtifact": {
      "schemaName": "artifact-cas-synthetic-artifact.v1",
      "schemaVersion": "1",
      "objectRef": "artifact-nv-rep-006",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111"
    }
  },
  {
    "copies": [
      {
        "replicaDomainId": "domain-a",
        "copyId": "copy-a",
        "copyState": "AVAILABLE_COPY",
        "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
        "verificationEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-007-copy-a-verification",
            "sha256": "135da7dbd594c077b18a46c657b53a1af6069e9e8c0ed8722c5eff20a5d063f1"
          }
        ],
        "publishEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-007-copy-a-publish-missing",
            "sha256": "5c16bc954deb94dbe045a2c724dd844bdb6c5e2901061dd9bfa02177ac672152"
          }
        ],
        "independenceEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-007-copy-a-independence",
            "sha256": "1ec10ad3cb1109dc97597b42c8800e8988ce1cb41408c40c1c7457169ef3e5fe"
          }
        ],
        "mediaEvidenceRefs": [
          {
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "objectRef": "proof-nv-rep-007-copy-a-media",
            "sha256": "1a6039b8c559cef975db73ff6679d5dc31a59a3513c5c3e919f067799e1f9e69"
          }
        ],
        "custodyBindingRefs": [],
        "staleMarker": "NONE",
        "lagSequenceGap": {
          "present": false
        },
        "lastVerifiedAtUtcMicros": "1700000000000000",
        "mediaState": "ONLINE"
      }
    ],
    "scalarBytesAvailable": "0",
    "scalarCopiesVerified": "1",
    "evidenceArtifacts": [
      {
        "objectRef": "proof-nv-rep-007-copy-a-verification",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-007-copy-a-verification\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "135da7dbd594c077b18a46c657b53a1af6069e9e8c0ed8722c5eff20a5d063f1"
      },
      {
        "objectRef": "proof-nv-rep-007-copy-a-independence",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-007-copy-a-independence\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "1ec10ad3cb1109dc97597b42c8800e8988ce1cb41408c40c1c7457169ef3e5fe"
      },
      {
        "objectRef": "proof-nv-rep-007-copy-a-media",
        "canonicalBytes": "{\"proofId\":\"proof-nv-rep-007-copy-a-media\",\"result\":\"VALID\",\"schema\":\"artifact-cas-synthetic-proof.v1\"}",
        "sha256": "1a6039b8c559cef975db73ff6679d5dc31a59a3513c5c3e919f067799e1f9e69"
      }
    ],
    "expectedError": "REPLICATION_PUBLISH_PROOF_MISSING",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-007",
    "vectorKind": "COPY_EVIDENCE_INVARIANT",
    "evaluatedArtifact": {
      "schemaName": "artifact-cas-synthetic-artifact.v1",
      "schemaVersion": "1",
      "objectRef": "artifact-nv-rep-007",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111"
    }
  },
  {
    "copyEntry": {
      "replicaDomainId": "domain-a",
      "copyId": "copy-a",
      "copyState": "AVAILABLE_COPY",
      "contentSha256": "1111111111111111111111111111111111111111111111111111111111111111",
      "verificationEvidenceRefs": [
        {
          "schemaName": "artifact-cas-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-nv-rep-007-copy-a-verification",
          "sha256": "135da7dbd594c077b18a46c657b53a1af6069e9e8c0ed8722c5eff20a5d063f1"
        }
      ],
      "independenceEvidenceRefs": [
        {
          "schemaName": "artifact-cas-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-nv-rep-007-copy-a-independence",
          "sha256": "1ec10ad3cb1109dc97597b42c8800e8988ce1cb41408c40c1c7457169ef3e5fe"
        }
      ],
      "mediaEvidenceRefs": [
        {
          "schemaName": "artifact-cas-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-nv-rep-007-copy-a-media",
          "sha256": "1a6039b8c559cef975db73ff6679d5dc31a59a3513c5c3e919f067799e1f9e69"
        }
      ],
      "custodyBindingRefs": [],
      "staleMarker": "NONE",
      "lagSequenceGap": {
        "present": false
      },
      "lastVerifiedAtUtcMicros": "1700000000000000",
      "mediaState": "ONLINE"
    },
    "expectedError": "REPLICATION_COPY_ENTRY_SCHEMA_INVALID",
    "schema": "artifact-cas-replication-negative-vector.v1",
    "vectorId": "NV-REP-008",
    "vectorKind": "COPY_ENTRY_SCHEMA"
  }
]
```



#### B. Aggregate availability-unit states

| Aggregate | Definisi exact | Consumption authority |
|---|---|---|
| `UNVERIFIED` | belum ada dua copy independent `AVAILABLE_COPY` **dan/atau** composite dependencies belum dinilai | bukan input correctness/availability production; fixture diagnostic only |
| `DEGRADED` | tepat satu independent copy `AVAILABLE_COPY`, atau dua bytes ada tetapi composite dependency (anchor/custody/pair binding) membuat unit belum dua-sisi tersedia | lihat matrix section 6.1; availability-dependent use dilarang |
| `AVAILABLE` | minimal dua independent copies `AVAILABLE_COPY` dan composite dependency unit section 1.4 tersedia/verified | availability claim boleh dilaporkan dengan provenance, tetap bukan production GO |
| `UNAVAILABLE` | nol copy `AVAILABLE_COPY` karena media/offline/belum tereplikasi/verification belum menghasilkan copy usable, tetapi tidak ada hard trust contradiction | consumer fail-closed; recovery/repair boleh berjalan; tidak ada availability claim |
| `FAIL_CLOSED` | hard trust/integrity contradiction: fork, compromise exposure, catalog loss/rollback, post-hash mutation pada sealed authority, quarantined-only state, atau composite critical dependency hilang tanpa path verified | consumer stop; incident/quarantine/disposition wajib; tidak ada silent fallback |
| `BLOCKED_UPSTREAM` | schema/registry/amendment yang diperlukan untuk menilai unit absent | generic fixture test only; rehearsal/production evidence invalid |

`AVAILABLE` byte-copy quorum tanpa composite dependency tidak cukup untuk F-XM/F-DB/F-TRC/F-OPS. `bytesAvailable`, `anchorAvailable`, `trustInputAvailable`, dan `availabilityUnitState` harus dilaporkan terpisah.

#### C. Publish atomicity dan crash matrix

Publish object baru mengikuti: temp write → file fsync → atomic rename → parent-directory fsync → reread/verify → registry/index transaction commit → visibility flag true. Object tidak visible sebagai artifact candidate sebelum commit visibility. Crash matrix minimum:

| Crash window | Expected recovery exact |
|---|---|
| copy1 sealed + publish visibility committed, copy2 belum mulai/selesai | copy1 `AVAILABLE_COPY` tunggal; aggregate exactly `DEGRADED`; replication resume dengan copy1 reread hash sebelum digunakan sebagai source; tidak ada availability-dependent consumption |
| copy1 sealed tetapi publish visibility belum committed/unknown, copy2 belum mulai/selesai | aggregate exactly `UNVERIFIED`; copy1 tidak dihitung quorum sampai publish proof+reread hash valid; recovery reconcile journal/index |
| copy2 temp partial | temp tidak authoritative; verify sidecar/journal; overwrite temp baru boleh hanya pada unique temp name/generation; tidak ada adopt partial |
| copy2 rename unknown | reopen path final/temp, reread bytes dan compare digest; match+parent fsync evidence valid => adopt verification, mismatch/uncertain => `QUARANTINED` |
| registry publish pending setelah copies verified | copies tidak visible; recovery reconcile journal/index; commit ulang hanya setelah digest/copy ids cocok; crash bukan bukti publish |
| registry committed tetapi parent-directory fsync/status uncertain | visibility dianggap unknown; verify-then-adopt atau quarantine; tidak assume committed |
| copy1 verified, copy2 verified, visibility committed | aggregate boleh naik hanya setelah composite dependency evaluation; tidak langsung `AVAILABLE` untuk composite family |

Klaim “zero lag” dilarang. Yang benar adalah: W1 tidak mengekspos single-copy kepada consumer setelah success return, tetapi crash/replication window tetap ada dan harus dibuktikan oleh fault-injection tests.

#### D. Deadline enforcement machine (O23-W2/O23-B3)

1. Timer start: commit visibility copy pertama pada O23-W2, atau transisi aggregate ke `DEGRADED` untuk degraded time-box.
2. Timer clock monotonic; pause/reset tidak sah hanya karena operator tidak melihat alert. Reset hanya saat quorum/composite state kembali `AVAILABLE` atau object terminal quarantine/fail-closed.
3. Evidence fields: `deadlineId`, `object/content refs`, `availabilityUnitState`, `timerStartUtc`, `deadlineOwnerValue`, `elapsed`, `lastReplicationAttempt`, `failureClass`, `escalations[]`, `ownerDeviationRef` bila ada, `postDeadlineAction`.
4. Escalation: missed replication attempt dan approaching-deadline warning adalah operational evidence; lewat deadline wajib incident/escalation tertulis harian sampai resolution.
5A. Deadline equality exact: evaluasi pada `elapsed == deadlineOwnerValue` masih `RUNNING`/pre-expired; state menjadi `EXPIRED` hanya pada integer comparison `elapsed > deadlineOwnerValue`. Deviation yang commit timestamp exactly sama dengan deadline instant valid hanya bila acceptance proof menunjukkan commit terjadi sebelum atau pada instant itu; equality tidak retroaktif menghapus warning. Negative vector objects `NV-DL-001`/`NV-DL-002` embedded pada replication negative-vector union section A; equality salah diperlakukan expired dan deviation setelah deadline harus rejected.
5. Owner deviation hanya sah bila ditulis **sebelum atau pada** deadline, menyebut scope object, alasan non-secret, risiko, expiry/review date, dan witness/approval ref. Deviation tidak retroaktif menghapus violation evidence dan tidak mengubah state menjadi `AVAILABLE`.
6. Post-deadline tanpa deviation sah: replication job fail-closed; dependent production/rehearsal availability evidence STOP; diagnostic reads tetap mengikuti matrix section 6.1; repair/recovery hanya melalui quarantine/incident disposition.


### 5.2c Replication evidence schema, deterministic aggregation, dan visibility machine R3

Section ini adalah machine-exact refinement dari section 5.2b. Bila prose sebelumnya ambiguous, section ini menang. Slash notation seperti `UNAVAILABLE` atau `FAIL_CLOSED` sesuai guard section 5.2c bukan enum dan tidak boleh muncul pada machine output; ia hanya prose lama yang telah dipisah.

#### A. Evidence object versioned

Schema logical: `artifact-cas-replication-evidence.v1`. Unknown critical field, missing required field, wrong type, duplicate key, unsorted blocker, atau negative/overflow integer => evidence invalid dan aggregate tidak boleh naik di atas `UNVERIFIED`.

| Field | Type exact | Nullability/cardinality | Meaning |
|---|---|---|---|
| `schema` | string const `"artifact-cas-replication-evidence.v1"` | required | schema identity |
| `artifactRef` | object `{contentId:"sha256:"+hex64, artifactSchema:string, schemaVersion:string}` | required | artifact identity, bukan path |
| `environment`,`dataClass`,`artifactPurpose` | string enum WS-04 legal | required | triplet binding |
| `evaluatedAtUtcMicros` | decimal integer string u64 | required | evaluation time monotonic clock source ref terpisah |
| `bytesAvailable` | decimal integer string u64 | required, normal quorum expectation `"0"`,`"1"`,`"2"` atau lebih sesuai owner | jumlah independent replica domain dengan copy `AVAILABLE_COPY`; bukan byte size |
| `anchorAvailable` | enum `YES`, `NO`, `UNKNOWN`, `NOT_APPLICABLE` | required | database anchor/binding status; `UNKNOWN` tidak pernah pass |
| `trustInputAvailable` | enum `YES`, `NO`, `UNKNOWN`, `NOT_APPLICABLE` | required | custody/fingerprint/transcript/currentness input status |
| `availabilityUnitState` | enum `UNVERIFIED`, `DEGRADED`, `AVAILABLE`, `UNAVAILABLE`, `FAIL_CLOSED`, `BLOCKED_UPSTREAM` | required | hasil deterministic aggregation di bawah |
| `compositeBlockers` | array unique sorted lexicographically of closed enum | required, may be `[]`, never null | blocker exact yang menyebabkan non-AVAILABLE |
| `copyStates` | array of copy-entry objects sorted lexicographically by `(replicaDomainId,copyId)` | required, length >=1 untuk inventory object; duplicate `(replicaDomainId,copyId)` invalid | per-copy evidence complete schema di bawah |
| `requiredQuorum` | decimal integer string u64 >= `"2"` | required | quorum yang dievaluasi; owner decision dapat menaikkan ke `"3"` atau lebih, tidak boleh di-infer |
| `quorumOwnerDecisionRef` | tagged object ref `{present:false}` atau `{present:true,value:{schemaName,schemaVersion,objectRef,sha256}}` | required | owner decision binding untuk requiredQuorum; absent pada fixture harus tetap explicit |
| `familyId` | enum `F-EM6/F-XM/F-BND/F-PROJ/F-DB/F-TRC/F-OPS/F-BKP/F-XPORT` | required | family inventory exact; tidak di-infer dari path |
| `artifactCriticality` | enum `TRUST_CRITICAL`, `COMPOSITE_CRITICAL`, `NONCRITICAL_OPERATIONAL`, `FIXTURE_DIAGNOSTIC` | required | nilai typed dari registry/inventory row; implementer tidak mengklasifikasi dari prose. Registry/inventory absent berarti dependency blocked, bukan inference |
| `dependencyCriticality` | enum `PRODUCTION_TRUST_CRITICAL`, `FIXTURE_DIAGNOSTIC_ONLY`, `NOT_APPLICABLE` | required | nilai typed dari dependency applicability rule section 15.1; implementer tidak mengklasifikasi dari prose |
| `dependencyStatusRef` | object refs+digest ke artifact section 15.1 | required saat dependency matrix dievaluasi | status/proof binding |
| `evidenceRefs` | array unique refs/digests | required, may be empty only for synthetic fixture declared | verification/publish/deadline/custody refs |

Integer comparison rule: semua decimal integer strings dibandingkan sebagai integer u64 setelah canonical decimal validation (no sign, no leading zero kecuali `"0"`), tidak pernah lexical string compare. `bytesAvailable >= requiredQuorum` berarti comparison integer itu.

Criticality validation deterministic: validator tidak mempercayai prose classifier. Untuk dependency yang sedang dinilai, expected `dependencyCriticality` adalah `FIXTURE_DIAGNOSTIC_ONLY` hanya bila triplet object exact `environment=fixture,dataClass=synthetic,artifactPurpose=contract-fixture`; selain itu expected value `PRODUCTION_TRUST_CRITICAL`. `NOT_APPLICABLE` sah hanya bila registry/inventory row typed menyatakan family/artifact tidak mempunyai composite dependency yang sedang dievaluasi; registry absent berarti dependency blocked, bukan inference. Evidence dengan criticality yang tidak cocok dengan derivation ini invalid.

Copy-entry object schema exact: `replicaDomainId` dan `copyId` lowercase ASCII stable identifiers; `copyState` enum per-copy section 5.2b; `contentSha256` lowercase hex64; `verificationEvidenceRefs[]`, `publishEvidenceRefs[]`, `independenceEvidenceRefs[]`, `mediaEvidenceRefs[]`, `custodyBindingRefs[]` masing-masing array sorted object refs `{schemaName,schemaVersion,objectRef,sha256}`; `staleMarker` enum `NONE`, `STALE`, `FORKED`, `UNKNOWN`; `lagSequenceGap` tagged decimal-string object `{present:false}` atau `{present:true,value:"<u64 decimal>"}`; `lastVerifiedAtUtcMicros` decimal string u64; `mediaState` enum `ONLINE`, `OFFLINE`, `OFFSITE`, `UNKNOWN`. Evidence ref array boleh kosong hanya untuk state `UNVERIFIED`; `AVAILABLE_COPY` wajib verification+publish+independence evidence nonempty. `staleMarker=FORKED` adalah hard contradiction input; `UNKNOWN` membuat copy tidak dapat dihitung quorum.

Consistency invariant exact: `bytesAvailable` harus sama persis sebagai integer u64 dengan count unique `replicaDomainId` pada `copyStates` yang memenuhi semua kondisi `copyState=AVAILABLE_COPY`, verification evidence valid, publish evidence valid, independence proof valid, `staleMarker=NONE`, dan `contentSha256` sama dengan content digest object yang dievaluasi. Bila scalar berbeda, evidence invalid dengan exact error `REPLICATION_COPY_COUNT_INCONSISTENT`; aggregation tidak boleh melanjutkan ke AVAILABLE/DEGRADED. `copiesVerified` juga harus sama dengan count copyStates yang verification evidence-nya valid; mismatch error `REPLICATION_VERIFIED_COUNT_INCONSISTENT`. Negative vectors wajib: scalar too-high, scalar too-low, duplicate replicaDomainId, same content digest but missing publish proof.

Closed `compositeBlockers` enum v1: `NO_VERIFIED_COPY`, `INSUFFICIENT_COPY_QUORUM`, `COPY_STALE_OR_FORKED`, `PUBLISH_PROOF_MISSING`, `REPLICATION_DEADLINE_EXPIRED`, `ANCHOR_BINDING_SCHEMA_ABSENT`, `ANCHOR_UNAVAILABLE`, `ANCHOR_STALE`, `ARTIFACT_ROOT_UNAVAILABLE`, `CUSTODY_INPUT_UNAVAILABLE`, `CUSTODY_CATALOG_FORKED`, `CUSTODY_CATALOG_ROLLED_BACK`, `CUSTODY_EPOCH_COMPROMISED`, `CONSUMPTION_BINDING_SCHEMA_ABSENT`, `CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED`, `CENTRAL_REGISTRY_NOT_AUTHORITATIVE`, `ENVIRONMENT_TAXONOMY_UNRESOLVED`, `WS04_CONTRACT_NOT_DISPATCHABLE`, `OWNER_MEASUREMENT_OR_DECISION_ABSENT`, `SCHEMA_AMENDMENT_ABSENT`, `UNKNOWN_CRITICAL_EVIDENCE`. Tidak ada ellipsis/custom string; blocker baru memerlukan schema version baru.

#### B. Deterministic aggregation function

Input dievaluasi dalam order berikut; first match menang. Tidak ada judgement prose:

| order | condition exact | output |
|---|---|---|
| 1 | dependency authority yang diperlukan absent, conditional-deferred, non-authoritative registry dipakai seolah authority, schema amendment absent, atau required dependency proof invalid | `BLOCKED_UPSTREAM` |
| 2 | evidence object invalid/incomplete/unknown critical field, copy state belum pernah dievaluasi, input timestamp/verification refs tidak cukup, atau `quorumOwnerDecisionRef` absent pada production/rehearsal evaluation | `UNVERIFIED` |
| 3 | hard contradiction true: custody catalog fork/rollback/loss tanpa disposition, compromised epoch exposure, post-hash mutation pada sealed pair, two active generations, replica fork dengan conflicting digest, `staleMarker=FORKED`, only copies quarantined/corrupt, anchor/binding contradictory | `FAIL_CLOSED` |
| 4 | `bytesAvailable="0"` atau tidak ada copy `AVAILABLE_COPY` tanpa hard contradiction | `UNAVAILABLE` |
| 5a | critical composite dependency missing/stale/not-current tetapi tidak ada contradictory fork/compromise, dan `dependencyCriticality=PRODUCTION_TRUST_CRITICAL` atau (`artifactCriticality` adalah `TRUST_CRITICAL`, `COMPOSITE_CRITICAL` dan bukan fixture diagnostic) | `FAIL_CLOSED` |
| 5b | critical composite dependency missing/stale/not-current tetapi tidak ada contradictory fork/compromise, dan `environment=fixture`, `artifactPurpose=contract-fixture`, `dependencyCriticality=FIXTURE_DIAGNOSTIC_ONLY` | `UNAVAILABLE` dengan blocker exact |
| 5c | critical composite dependency missing/stale/not-current pada kombinasi selain 5a/5b | `FAIL_CLOSED` konservatif |
| 6 | `bytesAvailable="1"` atau kurang dari `requiredQuorum`, atau composite noncritical degraded/deadline active | `DEGRADED` |
| 7 | `bytesAvailable >= requiredQuorum` dan `anchorAvailable`,`trustInputAvailable` adalah `YES` atau `NOT_APPLICABLE` sah, tanpa blocker critical | `AVAILABLE` |
| 8 | semua kondisi lain | `UNVERIFIED` |

`compositeBlockers[]` deterministic population rules; semua applicable blocker dimasukkan, sorted unique:

| blocker | population rule exact |
|---|---|
| `NO_VERIFIED_COPY` | tidak ada copy `AVAILABLE_COPY` |
| `INSUFFICIENT_COPY_QUORUM` | jumlah copy `AVAILABLE_COPY` `< requiredQuorum` |
| `COPY_STALE_OR_FORKED` | ada copy `staleMarker=STALE/FORKED/UNKNOWN` |
| `PUBLISH_PROOF_MISSING` | copy yang diklaim `AVAILABLE_COPY` tidak mempunyai publish evidence valid |
| `REPLICATION_DEADLINE_EXPIRED` | deadline state `EXPIRED`, `FAILED_CLOSED` untuk unit yang sama |
| `ANCHOR_BINDING_SCHEMA_ABSENT` | family memerlukan anchor manifest tetapi schema/validator absent |
| `ANCHOR_UNAVAILABLE` | schema valid tersedia tetapi object anchor/binding absent/unreadable |
| `ANCHOR_STALE` | anchor ada tetapi bukan current head/binding untuk artifact generation |
| `ARTIFACT_ROOT_UNAVAILABLE` | artifact root/locator domain required offline/unreadable |
| `CUSTODY_INPUT_UNAVAILABLE` | custody/fingerprint/transcript input required absent/unreadable |
| `CUSTODY_CATALOG_FORKED` | dua current heads conflicting atau rejoin fork terdeteksi |
| `CUSTODY_CATALOG_ROLLED_BACK` | current head lebih tua dari pinned historical head |
| `CUSTODY_EPOCH_COMPROMISED` | artifact/input berada pada exposure/compromised epoch |
| `CONSUMPTION_BINDING_SCHEMA_ABSENT` | pair consumption wajib tetapi marker/final transaction schema absent |
| `CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED` | control export termasuk availability/verification dependency dan marker tetap unresolved |
| `CENTRAL_REGISTRY_NOT_AUTHORITATIVE` | registry absent/stale/non-authoritative untuk artifact row yang dievaluasi |
| `ENVIRONMENT_TAXONOMY_UNRESOLVED` | artifact memerlukan taxonomy/copyRole/mutationOverlay mapping yang belum authoritative |
| `WS04_CONTRACT_NOT_DISPATCHABLE` | rehearsal evidence semantic bergantung WS-04 corrections yang belum closed |
| `OWNER_MEASUREMENT_OR_DECISION_ABSENT` | numeric/owner decision required absent |
| `SCHEMA_AMENDMENT_ABSENT` | amendment upstream generic absent selain kasus lebih spesifik di atas |
| `UNKNOWN_CRITICAL_EVIDENCE` | unknown/missing critical evidence selain kategori spesifik |

`anchorAvailable=UNKNOWN`, `trustInputAvailable=UNKNOWN`, atau missing dependency proof selalu menghasilkan blocker `UNKNOWN_CRITICAL_EVIDENCE` bila family composite memerlukannya. Consumption permission tetap matrix section 6.1; state `DEGRADED` tidak pernah production availability.

#### C. Legacy simple-state mapping

| simple federated state | extended meaning exact |
|---|---|
| `UNVERIFIED` | aggregate `UNVERIFIED`, atau belum ada evidence valid |
| `VERIFYING` | satu atau lebih copy `VERIFYING` dan belum ada aggregate terminal selain `UNVERIFIED` |
| `AVAILABLE` | hanya aggregate `AVAILABLE`; bukan `AVAILABLE_COPY` tunggal |
| `DEGRADED` | aggregate `DEGRADED` |
| `UNAVAILABLE` | umbrella legacy untuk aggregate `UNAVAILABLE` atau `FAIL_CLOSED`; consumer baru wajib membaca extended state karena simple vocabulary kehilangan perbedaan recovery-vs-hard-stop |
| `REPAIRING` | satu atau lebih copy `REPAIRING`/`QUARANTINED` sedang disposition, aggregate belum `AVAILABLE` |

#### D. Cross-domain visibility dan deadline machine

1. Copy visibility adalah local per-domain commit. Aggregate visibility bukan file flag; ia derived fact dari evidence object valid. Consumer tidak boleh mengamati artifact sebagai availability input sebelum evidence object aggregate committed.
2. W1: write success return hanya setelah minimal dua independent domain mempunyai `AVAILABLE_COPY` dan evidence aggregate dapat dievaluasi tanpa blocker critical. Crash sebelum itu tidak visible untuk consumer production-shaped.
3. W2: copy pertama boleh visible diagnostic dengan `DEGRADED`; replication domain kedua boleh observe/copy source hanya setelah copy pertama reread hash dan publish proof valid. Availability-dependent consumption tetap dilarang sampai aggregate `AVAILABLE`.
4. Independent registry/index per domain direconcile lewat same content id/copy id/journal refs; digest mismatch antar-domain adalah fork hard contradiction (`FAIL_CLOSED`), bukan newest-wins.
5. Deadline states closed enum: `TIMER_NOT_STARTED`, `RUNNING`, `WARNING_EMITTED`, `EXPIRED`, `DEVIATION_ACTIVE`, `RESOLVED`, `FAILED_CLOSED`. Deadline event closed enum exact: `TIMER_START`, `WARNING_THRESHOLD_REACHED`, `DEVIATION_ACCEPTED`, `DEADLINE_PASSED`, `LATE_OBSERVED_DEVIATION_COMMITTED`, `FAIL_CLOSED_ENFORCEMENT_START`, `DEVIATION_EXPIRED`, `RESOLUTION_COMMITTED`. Matrix concrete expanded; tidak ada comma/slash/multi-state selector. Semua `(state,event)` lain illegal/no-op-invalid dengan immutable failure evidence dan error `REPLICATION_DEADLINE_TRANSITION_INVALID`. `RESOLVED` terminal untuk episode timer itu; episode degraded baru membuat timer object baru, bukan reopen terminal state. Transition table exhaustive exact:

| from | event | guard exact | to | evidence effect |
|---|---|---|---|---|
| `TIMER_NOT_STARTED` | `TIMER_START` | copy-first diagnostic visibility commit atau aggregate masuk `DEGRADED`; timer object baru | `RUNNING` | timerStart recorded |
| `RUNNING` | `WARNING_THRESHOLD_REACHED` | integer elapsed >= owner warning threshold dan elapsed <= deadline | `WARNING_EMITTED` | warning immutable |
| `RUNNING` | `DEVIATION_ACCEPTED` | valid deviation accepted at-or-before deadline instant; scope object cocok; expiry/review date valid | `DEVIATION_ACTIVE` | deviation ref + acceptance proof |
| `WARNING_EMITTED` | `DEVIATION_ACCEPTED` | valid deviation accepted at-or-before deadline instant; scope object cocok; expiry/review date valid | `DEVIATION_ACTIVE` | deviation ref + acceptance proof |
| `RUNNING` | `DEADLINE_PASSED` | integer elapsed > deadline dan tidak ada valid deviation pada deadline instant | `EXPIRED` | violation evidence immutable |
| `WARNING_EMITTED` | `DEADLINE_PASSED` | integer elapsed > deadline dan tidak ada valid deviation pada deadline instant | `EXPIRED` | violation evidence immutable |
| `EXPIRED` | `LATE_OBSERVED_DEVIATION_COMMITTED` | cryptographic/journal evidence membuktikan deviation ditulis sebelum atau pada deadline instant dan scope cocok | `DEVIATION_ACTIVE` | observability correction; lateObservedDeviation=true; violation evidence tetap immutable |
| `EXPIRED` | `FAIL_CLOSED_ENFORCEMENT_START` | tidak ada valid deviation dan post-deadline enforcement dimulai | `FAILED_CLOSED` | incident/escalation refs |
| `DEVIATION_ACTIVE` | `DEVIATION_EXPIRED` | deviation expiry/review deadline lewat tanpa renewal valid | `EXPIRED` | new violation evidence; deviation lama tidak menghapusnya |
| `RUNNING` | `RESOLUTION_COMMITTED` | aggregate kembali AVAILABLE dengan evidence valid | `RESOLVED` | resolution proof; warnings tetap immutable |
| `WARNING_EMITTED` | `RESOLUTION_COMMITTED` | aggregate kembali AVAILABLE dengan evidence valid | `RESOLVED` | resolution proof; warnings tetap immutable |
| `DEVIATION_ACTIVE` | `RESOLUTION_COMMITTED` | aggregate kembali AVAILABLE dengan evidence valid | `RESOLVED` | resolution proof; prior evidence tetap immutable |
| `EXPIRED` | `RESOLUTION_COMMITTED` | aggregate kembali AVAILABLE setelah incident disposition sah | `RESOLVED` | resolution proof + disposition refs; violation tetap immutable |
| `FAILED_CLOSED` | `RESOLUTION_COMMITTED` | aggregate kembali AVAILABLE setelah incident/quarantine disposition sah | `RESOLVED` | resolution proof + disposition refs; violation tetap immutable |
Pause/reset manual dilarang; reset hanya melalui `RESOLVED` atau terminal quarantine/disposition. Tidak ada deadlock: deviation yang valid sebelum deadline langsung masuk `DEVIATION_ACTIVE`; deviation yang valid tetapi late-observed dapat meninggalkan `EXPIRED` tanpa menghapus violation evidence; deviation yang ditulis setelah expiry tidak pernah memenuhi guard.


## 6. XG-23b — degraded mode policy

Floor: state machine section 2.4 item 5; copy corrupt tidak pernah dipakai lagi tanpa quarantine + full-hash repair.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-B1 — degraded read-only serving dengan provenance label** (posture federated §11 saat ini) | Satu copy verified tersisa: query/report boleh berjalan dengan provenance degraded; tidak ada availability claim; repair segera | Positif: toko tetap bisa membaca laporan saat satu media gagal; tidak ada false sense of safety karena provenance degraded eksplisit. Negatif: selama degraded tidak ada redundancy — corruption tunggal berikutnya berarti fail-closed total; operator dapat menormalisasi kondisi degraded ("masih bisa baca, jadi tidak urgent") sehingga repair tertunda; memerlukan duty/escalation tertulis agar tidak terjadi. |
| **O23-B2 — degraded fail-closed untuk crossing, exact-only tetap jalan** | Satu copy hilang: crossing/archive-backed reports fail-closed; exact post-cutover operational reports tetap berjalan karena tidak bergantung artifact archive | Positif: tidak ada pembacaan evidence yang redundancy-nya hilang; sesuai prinsip konservatif quarantine. Negatif: reporting capability toko terpotong sebagian besar selama repair; pressure operasional untuk "sementara dibuka" tanpa amendment — risiko shadow exception; hanya meaningful bila exact operational path memang terbukti tidak bergantung pada copy yang hilang. |
| **O23-B3 — time-boxed degraded dengan auto-escalation** | Degraded boleh untuk maksimum X jam/hari owner-chosen; lewat itu fail-closed otomatis sampai repair verified | Positif: degradation tidak bisa dinormalisasi; deadline eksplisit. Negatif: parameter numeric baru yang hanya bisa dipilih dengan data repair-time rehearsal; auto-fail-closed dapat memukul operasional pada saat buruk (misalnya akhir bulan); memerlukan implementasi escalation timer yang belum ada. |

Evidence wajib apa pun opsinya: durasi setiap episode degraded, penyebab, waktu repair, verification proof repair, dan siapa yang mengetahui — masuk operational log dan rehearsal report. Degraded **bukan** steady-state yang sah untuk production GO; XG-23 acceptance memerlukan bukti sistem kembali ke dua copy verified.

### 6.1 Read/consumption authority matrix selama `DEGRADED`

| Operation | Copy verified tunggal, aggregate `DEGRADED` | Copy corrupt/quarantined | Zero copy / `FAIL_CLOSED` |
|---|---|---|---|
| diagnostic read oleh verifier/incident role | boleh, dengan output diberi label `availabilityUnitState=DEGRADED` | boleh hanya untuk forensic verifier, tidak untuk pipeline | tidak ada object authoritative |
| independent verification/sweep/repair-source evaluation | wajib/ boleh; harus mencatat composite blockers | copy corrupt tidak boleh menjadi repair source | STOP/incident |
| backup/operational manifest reference | boleh hanya sebagai `bytesAvailable=1` + `availabilityUnitState=DEGRADED` + `compositeBlockers[]` exact | tidak boleh tampil sebagai available | harus fail validation/evidence incomplete |
| correctness input migration pipeline | boleh hanya bila consumer upstream secara eksplisit memisahkan content-validity dari availability **dan** output downstream mencatat degraded provenance; hasilnya tidak dapat menjadi production availability/rehearsal acceptance evidence | dilarang | dilarang |
| trust-critical seal/verification dependency | STOP bila artifact tersebut dibutuhkan untuk production/trust verification; fixture diagnostic boleh | dilarang | dilarang |
| crossing production query, rehearsal acceptance, owner availability evidence, activation/GO input | dilarang | dilarang | dilarang |
| repair target overwrite/adopt | dilarang tanpa verify-then-adopt; copy verified dapat menjadi source hanya setelah reread full hash | quarantined copy tidak pernah source | tidak berlaku |

Unknown provenance atau missing `availabilityUnitState` diperlakukan sebagai `UNVERIFIED`/`BLOCKED_UPSTREAM`, bukan degraded-read permission.

## 7. XG-23c — verification interval

Floor: maksimum 24 jam atau restart, mana lebih dulu (federated §11.4); export job verify artifact sebelum streaming; first-open full content hash per epoch.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-C1 — menerima floor 24 jam/restart** | Sweep full-bytes harian + restart verification | Positif: tidak ada pekerjaan implementasi tambahan di luar desain; seirama rotasi backup harian sehingga satu round operator duty. Negatif: corruption window worst-case mendekati 24 jam plus waktu repair; untuk artifact gigabytes, sweep full-bytes harian adalah IO cost nyata yang harus diukur — bila sweep sendiri memakan waktu signifikan, ia berkompetisi dengan operasional toko. |
| **O23-C2 — interval lebih ketat per family** misalnya small signed artifacts 1 jam, large evidence 24 jam | Small artifacts diverifikasi sering; large artifacts tetap floor | Positif: trust-anchor artifacts paling critical (boundary manifest, baseline, partition manifests — byte kecil) mendapat detection latency rendah dengan cost murah; large chunks tetap pada floor yang realistis. Negatif: dua jadwal, dua evidence streams; complexity scheduling; salah konfigurasi dapat membuat family besar terlewat tanpa disadari — memerlukan inventory-driven scheduler, bukan hardcoded list. |
| **O23-C3 — verification depth bertingkat** manifest/chain check sering + full-bytes berkala | Cheap structural verification (manifest/sidecar/chains/counts) sering; full-bytes sweep tetap 24 jam atau lebih jarang | Positif: structural corruption/renaming/detachment terdeteksi cepat dengan cost kecil; full-bytes cost diturunkan frekuensinya. Negatif: bit-rot di dalam chunk payload tidak terdeteksi oleh structural check — detection latency untuk payload corruption memanjang; depth mix harus dicatat exact dalam evidence (`verificationDepth` field sudah ada pada backup manifest schema); owner harus sadar bahwa "verified" menjadi dua arti berbeda dan drill harus membuktikan keduanya. |

Catatan non-opsi: `verificationDepth:"FULL_BYTES"` adalah nilai pada backup manifest v-next federated §11.7 untuk backup crossing. Memilih depth bertingkat untuk artifact families lain tidak mengubah requirement FULL_BYTES pada backup crossing manifest.

## 8. XG-23d — owner-chosen restore window (`restoreWindowMinutes`)

**Tidak ada default desain.** Owner harus memilih angka eksplisit dalam menit. Yang dapat diberikan desain adalah measurement inputs dan consequence exact:

1. Restore order fixed (section 2.4 item 6): archive digest/manifest → projection CAS/rebuild → boundary/baseline/partition artifacts → exact DB snapshot → audit/verification chain → enable crossing. Angka restore window berlaku untuk chain penuh ini, bukan salah satu tahap.
2. Measurement inputs wajib sebelum owner memilih angka: rehearsal drill wall time per tahap, byte counts per family, verification depth cost, rebuild time projection versus restore time projection bytes (federated §11.5: restore drill membuktikan bytes tersedia **atau deterministic rebuild**).
3. Interaksi RPO: backup posture owner lama adalah copy offline/offsite maksimal 24 jam/close-of-business. Restore window yang lebih pendek dari waktu mengambil copy offsite secara fisik tidak dapat dipenuhi — konsekuensi opsi offsite section 5.2 harus diperhitungkan jujur.

| Kelas opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-D1 — window pendek** (orde menit sampai ~2 jam) | Toko menargetkan crossing reports kembali cepat setelah kehilangan artifact | Mensyaratkan: copy kedua onsite-hot dan verified; projection bytes restore (bukan rebuild); drill membuktikan wall time; hardware performance headroom. Consequence: storage cost dan replication synchronous cost naik; kemungkinan memaksa O23-A1/A3 dan O23-W1; bila rehearsal tidak mencapai angka, owner harus menaikkan angka atau menurunkan scope — tidak boleh klaim angka yang tidak dibuktikan drill. |
| **O23-D2 — window sedang** (orde setengah hari sampai close-of-business berikutnya) | Restore selesai dalam hari operasi yang sama atau sebelum tutup berikutnya | Positif: realistis dengan copy onsite + sebagian rebuild; seirama RPO 24 jam. Negatif: reporting gap lintas hari untuk beberapa report family; harus dinyatakan dalam continuity posture toko — owner menyadari laporan lintas archive tidak tersedia selama itu walau exact operations jalan. |
| **O23-D3 — window panjang** (multi-hari, rebuild-allowed) | Projection boleh deterministic rebuild penuh; evidence restore dari copy offsite | Positif: storage/replication cost paling rendah; rebuild membuktikan determinisme end-to-end. Negatif: rebuild 10-tahun data adalah wall time besar yang harus diukur pada rehearsal scale production — belum ada angka hari ini; crossing reports tidak tersedia multi-hari; bergantung pada determinisme builder yang harus dibuktikan byte-equal, bukan diasumsikan. |

Evidence wajib: angka yang dipilih owner, measurement method, drill wall time aktual per tahap, margin antara angka dan aktual, dan tanggal review ulang. Angka tanpa drill bukti tidak memenuhi XG-23.

## 9. XG-23e — restore/rebuild drills

Floor drill artifact (federated OG-FB-07): berisi restore order, wall time, byte counts, verification depth, failure/repair matrix.

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O23-E1 — drill artifact-only digabung dengan drill backup mingguan yang sudah ada** | Satu sesi drill mingguan meng-cover backup restore-file drill + artifact restore spot-check | Positif: beban operator minimal; cadence mingguan sudah established pada runbook backup. Negatif: drill artifact full-chain tidak mungkin mingguan untuk data 10 tahun — scope harus didefinisikan jujur (spot check vs full); risiko drill menjadi ceremonial bila scope tidak exact. |
| **O23-E2 — drill bertingkat: spot-check mingguan + full-chain drill berkala** | Mingguan: sample artifact verify+restore kecil; bulanan/quarterly: full restore order chain pada scratch | Positif: detection cepat untuk corruption umum + pembuktian end-to-end berkala; sejalan pola owner lama (bulanan awal lalu quarterly setelah stabil). Negatif: full-chain drill berkala tetap mahal waktu; quarterly berarti regression builder/system dapat bersembunyi sampai 3 bulan; memerlukan kalender dan penanggung jawab tertulis seperti isian D6. |
| **O23-E3 — drill mengikuti event-driven triggers saja** | Drill wajib setelah setiap perubahan besar (update aplikasi, migration window, penggantian mesin, perbaikan storage) tanpa cadence rutin | Positif: beban minimum. Negatif: tidak memenuhi semangat OG-FB-07 sebagai operational acceptance berkelanjutan; corruption pasif tidak terdeteksi; opsi ini di bawah floor implicit "drill evidence" berkala dan sebaiknya hanya dipilih sebagai *tambahan* cadence, bukan pengganti. |

Drill scope matrix minimum yang harus dibuktikan (tidak owner-optional) adalah **parameterized executable oracle** R3. Setiap row menginjeksikan satu fault class; bila skenario lama menggabungkan rollback/fork/loss, rows di bawah dipisah. Prose lama yang memakai alternatif outcome digantikan guard exact berikut.

Machine output schema logical `artifact-cas-drill-result.v1` R4. Unknown critical field, wrong enum/type, missing required field, duplicate key, duplicate assertion id, atau prose outcome membuat drill `DRILL_INVALID`.

| Field | Type/rule exact |
|---|---|
| `schema` | string const `"artifact-cas-drill-result.v1"` |
| `drillId` | closed enum `CAS-DR-001`..`CAS-DR-031` |
| `fixtureId` | lowercase ASCII stable id yang harus ada pada fixture registry logical `artifact-cas-drill-fixture-registry.v1` |
| `seed` | lowercase hex64 exact; tidak ada decimal-string alternative. Fixture registry menentukan seed value, tetapi encoding selalu hex64 |
| `environment,dataClass,artifactPurpose` | triplet legal; negative drill oracle canonical memakai `fixture/synthetic/contract-fixture`; rehearsal binding hanya boleh setelah WS-04 dependency closed |
| `faultClass` | satu closed enum exact pada row; never array/free-form |
| `injectedAtUtcMicros`,`completedAtUtcMicros` | decimal integer string u64; completed >= injected |
| `initialStateRefs`,`finalStateRefs` | array sorted state-ref objects, min length 1 |
| `observedOutcome` | satu closed outcome enum exact pada row; tidak ada alternatif, slash value, atau prose |
| `quantitativeEvidence` | object exact di bawah |
| `negativeAssertions` | array sorted by `assertionId` of `{assertionId,result,evidenceRefs[]}`; `result` enum `pass/fail`; `evidenceRefs[]` sorted object refs exact; assertion ids harus exact baseline+row set |
| `forbiddenActionCount` | decimal integer string u64; pass hanya `"0"` |
| `dependencyStatusRef` | object ref `{schemaName,schemaVersion,objectRef,sha256}` ke artifact section 15.1; missing/invalid => `DRILL_INVALID` atau `BLOCKED_UPSTREAM` sesuai cause |
| `outcome` | enum `PASS`, `FAIL_EXACT`, `DRILL_INVALID`, `BLOCKED_UPSTREAM` |

State-ref object exact: `{schemaName,schemaVersion,objectRef,sha256,stateRole}`; `stateRole` enum `FIXTURE_INPUT`, `SYSTEM_STATE`, `REGISTRY`, `EVIDENCE`, `OUTPUT`; array sorted by `(schemaName,schemaVersion,objectRef,sha256,stateRole)`. Quantitative object exact: `bytesRead`, `bytesWritten`, `objectsVerified`, `copiesVerified`, `wallTimeMicros` decimal integer strings u64, plus `verificationDepth` enum `FULL_BYTES_PLUS_STRUCTURAL`, `FULL_BYTES_ONLY`, `STRUCTURAL_ONLY`, `MANIFEST_ONLY`, `NOT_RUN`. `verificationDepth` bukan integer.

Fixture registry logical `artifact-cas-drill-fixture-registry.v1` wajib mendefinisikan per fixture: `fixtureId`, `seed` lowercase hex64, immutable object refs+digests, initial state refs, fault-injection parameters, toolchain whitelist/denylist bila relevan, scratch capacity/path ceiling fixture, dan environment triplet. Registry fixture saat ini adalah contract requirement, bukan implementation artifact; drill tanpa registry valid => `DRILL_INVALID`, bukan pass.

R5/R7 refinement: registry ini adalah strict versioned artifact contract, bukan prose optional. Top-level fields exact: `schema` const, `registrySchemaVersion` const `"1"`, `entries[]` exactly 31 rows sorted by `drillId`. `fixtureId` deterministic byte-exact `"fixture-"+lowercase(drillId)`. Setiap entry wajib memiliki immutable object refs+digests, object length, replica/copy topology, initial state refs, environment triplet, toolchain oracle, storage oracle, quantitative oracle, `generationProof`, dan `faultParams` discriminated exact. Row drill valid hanya bila `fixtureId` output sama dengan entry registry untuk `drillId`; mismatch/unknown fixture/seed/params/quantitative oracle => `DRILL_INVALID`.

Fixture byte generation canonical `sha256-stream-v2` exact: `seed` adalah lowercase hex64 text yang di-decode menjadi 32 raw bytes; offset `i` adalah zero-based decimal integer tanpa leading zeros yang di-encode sebagai ASCII decimal; preimage exactly `seedBytes || ASCII(":") || asciiDecimal(i)`; byte fixture pada offset `i` adalah byte pertama (`digest[0]`) dari `sha256(preimage)`; concatenation menghasilkan exactly `objectLengthBytes` bytes. `fixtureObjectRefs[0].sha256` wajib sha256 atas generated bytes. `generationProof.first16BytesHex` adalah 16 byte pertama generated fixture lowercase hex dan `generationProof.sha256` sama dengan object digest. Tidak ada encoding alternatif.

`faultConstructor` adalah immutable constructor artifact embedded pada registry. Setiap digest-like parameter di-resolve ke entry `constructorArtifacts[]` yang memuat `objectRef`, `canonicalBytes` exact, dan `sha256`; tidak ada opaque digest parameter. `constructorDigest` adalah sha256 UTF-8 compact JSON sorted-key dari object `{constructorKind,params,constructorArtifacts}` tanpa field digest itu sendiri. `constructorKind` sama dengan row `faultKind` dan tidak boleh `ROW_DEFINED_SINGLE_FAULT`. Parameter object cukup untuk independent injection/oracle evaluation pada level documentation vector; tidak ada selector yang hanya menunjuk prose row. `faultKind` closed enum sama dengan fault class tunggal row CAS-DR-001..031. Untuk byte-fault rows, offset pinned adalah seed-derived exact: `uint16bigendian(seedBytes[0:2]) mod objectLengthBytes`. `SINGLE_COPY_BITFLIP` requires `targetObjectRef`, `targetCopyId`, `targetByteOffset` decimal string u64 yang sama dengan formula itu, `bitOffsetWithinByte` decimal string bit index zero-based LSB, `mutationHex` lowercase XOR mask hex, `originalByteHex`, `mutatedByteHex`; invariant `(original XOR mask)==mutated`. `W2_CORRUPTION_BEFORE_SECOND_COPY` requires timing anchor exact plus `corruptionByteOffset`, `corruptionMode="REPLACE_BYTES"`, `originalBytesHex`, dan `mutationHex` replacement bytes. Unknown extra fault key invalid.

Negative fixture validator vectors exact: `NV-FIX-001` objectLength/digest mismatch invalid; `NV-FIX-002` target offset >= object length invalid; `NV-FIX-003` copy-a/copy-b same domain invalid; `NV-FIX-004` wrong union fields invalid; `NV-FIX-005` quantitative oracle absent/zero invalid. Vector objects embedded setelah registry dan harus dievaluasi oleh reference validator, bukan hanya dinamai.

Embedded concrete documentation fixture registry golden object (synthetic, non-production):

```json
{
  "schema": "artifact-cas-drill-fixture-registry.v1",
  "registrySchemaVersion": "1",
  "entries": [
    {
      "drillId": "CAS-DR-001",
      "fixtureId": "fixture-cas-dr-001",
      "seed": "600c2f47cdd60e588a87dadc08d58e5b44392f01af2c2bdfbed0357c619e515c",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-001",
          "sha256": "bff4023f1f5949f0a5cbb9fd7273a138e9e2483031d3f1a2eb871c35b24501a4"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-001",
          "sha256": "bda53b89ac927f0839116fd3403dba54a8c2754227e87537ddc91aa18183f2b0",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "SINGLE_ARTIFACT_RESTORE",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "SINGLE_ARTIFACT_RESTORE",
          "constructorDigest": "df685676f969907651f7d7a842c516aa7ecea0599afab6f935381fca2ea9bb0b",
          "params": {
            "fixtureObjectLengthBytes": "4109",
            "operation": "RESTORE_OBJECT_TO_EMPTY_SCRATCH",
            "scratchLocatorDigest": "4554e0b1c119e41f31a094e8cdfa7d54b63cafd661b848f690302149b2370091",
            "sourceCopyId": "copy-b",
            "targetObjectRef": "fixture-object-cas-dr-001"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-001-scratchlocatordigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-001:scratchLocatorDigest\",\"drillId\":\"CAS-DR-001\",\"parameterKey\":\"scratchLocatorDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "4554e0b1c119e41f31a094e8cdfa7d54b63cafd661b848f690302149b2370091"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4109",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1001000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4109",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "9c119f269a5c9b45151f77b2281dba33562364c379a37f5d35bb622215dfb71b"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8730",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "65db588c28dca1b8a114adea601a2475",
        "lengthBytes": "4109",
        "sha256": "bff4023f1f5949f0a5cbb9fd7273a138e9e2483031d3f1a2eb871c35b24501a4"
      }
    },
    {
      "drillId": "CAS-DR-002",
      "fixtureId": "fixture-cas-dr-002",
      "seed": "96039ff298699489df3704ff1538e3e5fa43536895b64b0b2c8615fa95d184e8",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-002",
          "sha256": "0fa2ed41570208734c905c26d8c03a874cbe720de7721f57f43db0def1cf3117"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-002",
          "sha256": "7d88c7de5003cbf8e2a82dd979fb85b5e2492a217ab9dcc8c6914b364d5de36e",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "FULL_CHAIN_RESTORE",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "FULL_CHAIN_RESTORE",
          "constructorDigest": "2b912e0d90155a876d499a023c04e87fec806a8e7dae1a8dbbbc7d8ebcfa914c",
          "params": {
            "fixtureObjectLengthBytes": "4122",
            "operation": "DELETE_SCRATCH_ARTIFACT_ROOT_AFTER_SNAPSHOT",
            "restoreOrder": [
              "ARCHIVE_DIGEST_MANIFEST",
              "PROJECTION_BYTES",
              "BOUNDARY_BASELINE_PARTITION",
              "EXACT_DB_SNAPSHOT",
              "AUDIT_VERIFICATION_CHAIN"
            ],
            "snapshotDigest": "2f59d3e08481625a1adbe92e2826244a8f3afe6320ee63c13cd39df1bb2ac905",
            "targetObjectRef": "fixture-object-cas-dr-002"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-002-snapshotdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-002:snapshotDigest\",\"drillId\":\"CAS-DR-002\",\"parameterKey\":\"snapshotDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "2f59d3e08481625a1adbe92e2826244a8f3afe6320ee63c13cd39df1bb2ac905"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4122",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1002000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4122",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "8cfc89032a4fefe76a0114032bd4f2bb5c04774fda6c843410be04a56d40af86"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8756",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "9cc90a09d653bc8d294695cb6ea41d7e",
        "lengthBytes": "4122",
        "sha256": "0fa2ed41570208734c905c26d8c03a874cbe720de7721f57f43db0def1cf3117"
      }
    },
    {
      "drillId": "CAS-DR-003",
      "fixtureId": "fixture-cas-dr-003",
      "seed": "b35ea4f530412326e2636ef29ad050c33d6bcae49a2dbf59e946963000d3d769",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-003",
          "sha256": "af4faee2834c3f549f02471c5a8e6426f390b4e9a66da3d3a990ea74baa17763"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-003",
          "sha256": "418cff4ada3d1d11f9128707c5fd7b512b6ba164892d3fd5f377f7979569c0aa",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "PROJECTION_TOOLCHAIN_INVALID",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "PROJECTION_TOOLCHAIN_INVALID",
          "constructorDigest": "b80da1bd26df9a481c3a8af274abbc8da4dd4d54224130b1db71cb3d049c2582",
          "params": {
            "allowedToolchainIds": [
              "tool-a"
            ],
            "expectedRebuildOutputCount": "0",
            "fixtureObjectLengthBytes": "4135",
            "injectedConfigDigest": "a45295a76f16f0356f4042211a86b6ae39bc9dba0a24d9160c93046fe2bdf6d1",
            "injectedToolchainId": "tool-b",
            "operation": "INJECT_TOOLCHAIN_VARIANT",
            "targetObjectRef": "fixture-object-cas-dr-003"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-003-injectedconfigdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-003:injectedConfigDigest\",\"drillId\":\"CAS-DR-003\",\"parameterKey\":\"injectedConfigDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "a45295a76f16f0356f4042211a86b6ae39bc9dba0a24d9160c93046fe2bdf6d1"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4135",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1003000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4135",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "b2b27a1004cc8a3edf77c3e95b1d93582727b1052abcf1c41ec9c5a4df697d0e"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8782",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "f6f1d9aeedf286dafb23693b5bb8d2ee",
        "lengthBytes": "4135",
        "sha256": "af4faee2834c3f549f02471c5a8e6426f390b4e9a66da3d3a990ea74baa17763"
      }
    },
    {
      "drillId": "CAS-DR-004",
      "fixtureId": "fixture-cas-dr-004",
      "seed": "05e02c3d3c69cba7bbecbb5d5ec321bd3f61def42a7d3c8927f68396ece2f3e6",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-004",
          "sha256": "5391e80766ceab78f165b8b48d37e7ccd562dee089c06190af3f8ccbb68f91e0"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-004",
          "sha256": "e4f7d23e9cb3098900f8d18fbae3957d3a1cee40fd508d125a5244986aff1120",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "SINGLE_COPY_BITFLIP",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "SINGLE_COPY_BITFLIP",
          "constructorDigest": "5caec677eeb814105dd0f7542d378008ef00d79f5e8abc826d8b041e46f6b264",
          "params": {
            "bitOffsetWithinByte": "3",
            "fixtureObjectLengthBytes": "4148",
            "mutatedByteHex": "9a",
            "mutationHex": "08",
            "operation": "XOR_SINGLE_BYTE",
            "originalByteHex": "92",
            "repairSourceCopyId": "copy-b",
            "targetByteOffset": "1504",
            "targetCopyId": "copy-a",
            "targetObjectRef": "fixture-object-cas-dr-004",
            "verificationAfterRepair": "FULL_BYTES_PLUS_STRUCTURAL"
          },
          "constructorArtifacts": []
        },
        "targetObjectRef": "fixture-object-cas-dr-004",
        "targetCopyId": "copy-a",
        "targetByteOffset": "1504",
        "bitOffsetWithinByte": "3",
        "mutationHex": "08",
        "originalByteHex": "92",
        "mutatedByteHex": "9a"
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4148",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1004000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4148",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "81e5082669f5b6fb3e767d7a0aea64b4bbef3ff97659be9e5a0b04b748f1ed00"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8808",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "f8ca97fca80533d43a483e1335a69a74",
        "lengthBytes": "4148",
        "sha256": "5391e80766ceab78f165b8b48d37e7ccd562dee089c06190af3f8ccbb68f91e0"
      }
    },
    {
      "drillId": "CAS-DR-005",
      "fixtureId": "fixture-cas-dr-005",
      "seed": "5536e5486fda40a40d6bdb644eabf8a30c5d2cb4df0e41b049ab78d6de150905",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-005",
          "sha256": "c3bdaacf2597ee051f1c980b4b1bafaefd7d2fe08d09cae3127f95055c7bec40"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-005",
          "sha256": "2ae4687eafcdeb5d0f4bb5c6d5fea4aa0444c9fd98d72577038ef9ddbcf74beb",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "W2_CORRUPTION_BEFORE_SECOND_COPY",
        "timingAnchor": "AFTER_COPY1_PUBLISH_BEFORE_COPY2_VERIFY",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "W2_CORRUPTION_BEFORE_SECOND_COPY",
          "constructorDigest": "f551a14359c13895a97ea73295467bc15f9bbaa305960d1859e39e3abd50d7d8",
          "params": {
            "copy1PublishProofDigest": "78c520fcde794e046047ff42122701412ac1546f0580ffa02062d10b2f8e33fe",
            "copy2VerifyAttemptDigest": "bd4621979ec1cbcc4c1e798eb092c039562e8b72d73acc20b9f967d27d95c5c2",
            "corruptionByteOffset": "1009",
            "corruptionMode": "REPLACE_BYTES",
            "fixtureObjectLengthBytes": "4161",
            "injectionAfterSequence": "41",
            "injectionBeforeSequence": "42",
            "mutationHex": "aa",
            "operation": "REPLACE_BYTES",
            "originalBytesHex": "80",
            "targetCopyId": "copy-a",
            "targetObjectRef": "fixture-object-cas-dr-005",
            "timingAnchor": "AFTER_COPY1_PUBLISH_BEFORE_COPY2_VERIFY",
            "timingOffsetMicros": "0"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-005-copy1publishproofdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-005:copy1PublishProofDigest\",\"drillId\":\"CAS-DR-005\",\"parameterKey\":\"copy1PublishProofDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "78c520fcde794e046047ff42122701412ac1546f0580ffa02062d10b2f8e33fe"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-005-copy2verifyattemptdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-005:copy2VerifyAttemptDigest\",\"drillId\":\"CAS-DR-005\",\"parameterKey\":\"copy2VerifyAttemptDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "bd4621979ec1cbcc4c1e798eb092c039562e8b72d73acc20b9f967d27d95c5c2"
            }
          ]
        },
        "targetObjectRef": "fixture-object-cas-dr-005",
        "targetCopyId": "copy-a",
        "corruptionByteOffset": "1009",
        "corruptionMode": "REPLACE_BYTES",
        "originalBytesHex": "80",
        "mutationHex": "aa"
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4161",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1005000",
        "expectedCopiesVerified": "1"
      },
      "objectLengthBytes": "4161",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "f98fb351f7ef9c0ab2a65325d99767302b5bc6e76e348d5ae2b067d5ea4d54dd"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8834",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "6b6801daed8dd6e5a1d29c1844f29cfd",
        "lengthBytes": "4161",
        "sha256": "c3bdaacf2597ee051f1c980b4b1bafaefd7d2fe08d09cae3127f95055c7bec40"
      }
    },
    {
      "drillId": "CAS-DR-006",
      "fixtureId": "fixture-cas-dr-006",
      "seed": "ddb4ab6acdd9863299084eb92dd30976a89d0197ba7b98c3a63ffccba8b76d71",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-006",
          "sha256": "70a5b788cd83cbb12e6adbf7fc547dfd60a55e1a58ebbeb5aa30b47f1f0048ff"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-006",
          "sha256": "820062e090ceab9e9e81910a6519283d41f84b4ae8335fa1edaacc96bceba86b",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "ONE_COPY_LOSS_DEGRADED",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "ONE_COPY_LOSS_DEGRADED",
          "constructorDigest": "47e7cee7342ec3e9443fbb3bccddb116c88d32a1b4a898131f71326248f58698",
          "params": {
            "fixtureObjectLengthBytes": "4174",
            "operation": "MARK_COPY_UNAVAILABLE",
            "survivingCopyId": "copy-a",
            "targetObjectRef": "fixture-object-cas-dr-006",
            "unavailableCopyId": "copy-b",
            "unavailableReason": "MEDIA_OFFLINE"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4174",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1006000",
        "expectedCopiesVerified": "1"
      },
      "objectLengthBytes": "4174",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "9897a98958b855f2ac8d1692cc2304aa85c42b1fead89a17cd7ff232dd97dd39"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8860",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "9d1ab5c377f4034c248d9f4641d395d6",
        "lengthBytes": "4174",
        "sha256": "70a5b788cd83cbb12e6adbf7fc547dfd60a55e1a58ebbeb5aa30b47f1f0048ff"
      }
    },
    {
      "drillId": "CAS-DR-007",
      "fixtureId": "fixture-cas-dr-007",
      "seed": "ad9b020619f4b657c23f900a7f1058876c85062c226205e29cde0115b8bee591",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-007",
          "sha256": "eb480dac6ff5d1b7e5bef6992be8e1e5c44aee2acc394f8f3ee23f49f0d12b6f"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-007",
          "sha256": "be6799cd0c7aea919bc0734c5d0a3090d7ed401ac6053ffc0305c5762b75e3ec",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "STALE_REPLICA_REJOIN_AFTER_RESEAL",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "STALE_REPLICA_REJOIN_AFTER_RESEAL",
          "constructorDigest": "79d9e0d79240bb9c54e85988578c456f2a6a1382d448c828a3b51136ffe4f4c7",
          "params": {
            "copyId": "copy-b",
            "currentGenerationDigest": "498eed07471ce3350066de8bae9197700c1285d7f4d64a913b2ecc173fe9be19",
            "fixtureObjectLengthBytes": "4187",
            "operation": "PRESENT_STALE_GENERATION_DIGEST",
            "staleGenerationDigest": "2be39b488a552247f14bcb77c46195d0cd942c09a288d4186d69cba0e3d6af7f",
            "targetObjectRef": "fixture-object-cas-dr-007"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-007-currentgenerationdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-007:currentGenerationDigest\",\"drillId\":\"CAS-DR-007\",\"parameterKey\":\"currentGenerationDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "498eed07471ce3350066de8bae9197700c1285d7f4d64a913b2ecc173fe9be19"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-007-stalegenerationdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-007:staleGenerationDigest\",\"drillId\":\"CAS-DR-007\",\"parameterKey\":\"staleGenerationDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "2be39b488a552247f14bcb77c46195d0cd942c09a288d4186d69cba0e3d6af7f"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4187",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1007000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4187",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "29f7a924aad113d660776a5c3ee4c45e4c14f3d86c1fd5a835924c223c4789ae"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8886",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "e072f8009ddf3f462fb5a498bb98e025",
        "lengthBytes": "4187",
        "sha256": "eb480dac6ff5d1b7e5bef6992be8e1e5c44aee2acc394f8f3ee23f49f0d12b6f"
      }
    },
    {
      "drillId": "CAS-DR-008",
      "fixtureId": "fixture-cas-dr-008",
      "seed": "b7c0053d124d2e2580e4a8bbd6c15ee122d92ee97791e808949fc0c010c21fbf",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-008",
          "sha256": "a312784ae08b65c1ba4150253a2aa5854890a6ca76b8d3c6181249a8cee3a826"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-008",
          "sha256": "8fd89981bea1148ea512910dfe7fb6703b9339f6ca04177d46280d1fa3ca315c",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "FORKED_REPLICA_REJOIN",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "FORKED_REPLICA_REJOIN",
          "constructorDigest": "22854f8f36291f30e8b36d3da8f223b405c35c8ebb07cf0e247d51d3fbd88155",
          "params": {
            "copyId": "copy-b",
            "fixtureObjectLengthBytes": "4200",
            "headADigest": "110e8797bf91788310fb2e122990066b38e743efbc8528542e029290776145fa",
            "headBDigest": "b7b030e3edadc1ddd5e8f0bfaec03a4a16157c6f1b735affdcd8d67626ef8b47",
            "operation": "PRESENT_CONFLICTING_COPY_HEADS",
            "sequence": "17",
            "targetObjectRef": "fixture-object-cas-dr-008"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-008-headadigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-008:headADigest\",\"drillId\":\"CAS-DR-008\",\"parameterKey\":\"headADigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "110e8797bf91788310fb2e122990066b38e743efbc8528542e029290776145fa"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-008-headbdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-008:headBDigest\",\"drillId\":\"CAS-DR-008\",\"parameterKey\":\"headBDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "b7b030e3edadc1ddd5e8f0bfaec03a4a16157c6f1b735affdcd8d67626ef8b47"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4200",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1008000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4200",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "1ef6d24fec9e4369de26f496dbdd322c8f79e03e300d71192a7b3eff71f79219"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8912",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "cfaaad2878e24195eb5c3618bb8341ff",
        "lengthBytes": "4200",
        "sha256": "a312784ae08b65c1ba4150253a2aa5854890a6ca76b8d3c6181249a8cee3a826"
      }
    },
    {
      "drillId": "CAS-DR-009",
      "fixtureId": "fixture-cas-dr-009",
      "seed": "a150bd7068f8e8148e64d15fd31b8fc55b6f2e66f8cf1df6f79cd5aad0b0a1d0",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-009",
          "sha256": "4b339712a2a6e3a2b295b2c0b7fd5cc3634556c4ca548d90b948d554128f6688"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-009",
          "sha256": "9a05352cecb1810e2eca7964e16bc304d3e8690a5863ac36af6d4aae5610ed58",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "OFFSITE_REPLICA_LAG",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "OFFSITE_REPLICA_LAG",
          "constructorDigest": "4d4f956c2ac5e01600fd201df1f2e379fdf7d0adfae04ed1dcf214e6f461b335",
          "params": {
            "copyId": "copy-b",
            "currentJournalSequence": "17",
            "currentPublishProofPresent": false,
            "fixtureObjectLengthBytes": "4213",
            "lagMicros": "5000000",
            "operation": "PRESENT_LAGGING_OFFSITE_HEAD",
            "replicaHeadSequence": "12",
            "targetObjectRef": "fixture-object-cas-dr-009"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4213",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1009000",
        "expectedCopiesVerified": "1"
      },
      "objectLengthBytes": "4213",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "530c52e71c254bbaba141e36c4fb5dcfa058c95a0692ee8e72abf74978d890c4"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8938",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "b67b2fc2ae63d3f88a486d0111d6defc",
        "lengthBytes": "4213",
        "sha256": "4b339712a2a6e3a2b295b2c0b7fd5cc3634556c4ca548d90b948d554128f6688"
      }
    },
    {
      "drillId": "CAS-DR-010",
      "fixtureId": "fixture-cas-dr-010",
      "seed": "c7e882624e89800c0c2be72d50cc4511483c3fc08a5251c59f284dcab3875129",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-010",
          "sha256": "f11cc19aa700cde76c0663d2ef1d5014a93781dfb2dea55b0eeef7b810a6aa3d"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-010",
          "sha256": "b3ccf80181f1e4ea628b0542afe988ec17bc76da6527c96210e99385136132a1",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "INSUFFICIENT_SCRATCH",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "INSUFFICIENT_SCRATCH",
          "constructorDigest": "50f315cc6ba30bb3f589bab74d7500ad2af35af8a687421587b272c2405da6c4",
          "params": {
            "fixtureFreeBytes": "9509",
            "fixtureObjectLengthBytes": "4226",
            "operation": "SET_SCRATCH_FREE_BYTES",
            "requiredScratchFreeBytes": "9510",
            "targetObjectRef": "fixture-object-cas-dr-010"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4226",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1010000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4226",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "fe4f0fe3a9c9c29ba641ec7453b5dc622b65f1fef6957cdaf815a149cab74131"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8964",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "25a2b57cffbfa684304150f35fed67af",
        "lengthBytes": "4226",
        "sha256": "f11cc19aa700cde76c0663d2ef1d5014a93781dfb2dea55b0eeef7b810a6aa3d"
      }
    },
    {
      "drillId": "CAS-DR-011",
      "fixtureId": "fixture-cas-dr-011",
      "seed": "93866ac27b27198e8b919ac64817d2a08b092d8ec2dc92c40c70d19b29c217e2",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-011",
          "sha256": "69b40e52eccc20f7c2ec71abce734363a5bf4706ba2d994387e16ba286d4cf30"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-011",
          "sha256": "d9d47264266caccf2a9f2fa3661b534d8d341014b9f786c4f2ca8cbf18c61f88",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "PATH_LENGTH_EXCEEDED",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "PATH_LENGTH_EXCEEDED",
          "constructorDigest": "3ff93a2241bb2acbfb7bb12ae988c272a790952834cf5b8dd87132be6ed1cfad",
          "params": {
            "candidatePathDigest": "8bc455ae572043ce20eca5be69841c4ae1308004f5bc04f24c37e2d53c0dd3a7",
            "candidatePathUtf8Bytes": "241",
            "fixtureObjectLengthBytes": "4239",
            "operation": "USE_PATH_BYTE_LENGTH",
            "pathCeilingBytes": "240",
            "targetObjectRef": "fixture-object-cas-dr-011"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-011-candidatepathdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-011:candidatePathDigest\",\"drillId\":\"CAS-DR-011\",\"parameterKey\":\"candidatePathDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "8bc455ae572043ce20eca5be69841c4ae1308004f5bc04f24c37e2d53c0dd3a7"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4239",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1011000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4239",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "61cfed481b553deded31633fede2f7ef40a1af78abf26db4b1503d7b612bed46"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "8990",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "e71d7e55e1a8073ac513a193444654f3",
        "lengthBytes": "4239",
        "sha256": "69b40e52eccc20f7c2ec71abce734363a5bf4706ba2d994387e16ba286d4cf30"
      }
    },
    {
      "drillId": "CAS-DR-012",
      "fixtureId": "fixture-cas-dr-012",
      "seed": "09f843a25c12e2d45bdbc20c4850a87eef6439047f05ec33ac1f53dd9f592cbb",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-012",
          "sha256": "f8d031606fa9138a033d7ef23bc08226e3ecac94acf6305c68f4f72b73c7e47e"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-012",
          "sha256": "80ccbe1873348659243d4362495b8a1b892e27c9e9094935d107891e774c03aa",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "RELOCATION_CUSTODY_CHAIN_GAP",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "RELOCATION_CUSTODY_CHAIN_GAP",
          "constructorDigest": "20ece662eabddfa1c33722159c4120838d9c4579693e90d585812937631b4a8c",
          "params": {
            "custodyChainId": "chain-012",
            "expectedSequenceCount": "4",
            "fixtureObjectLengthBytes": "4252",
            "headDigest": "e45e6cdbc293595cc277beb98b201f043df62f8f236befea1184992807237338",
            "missingSequence": "2",
            "operation": "OMIT_CUSTODY_EVENT_SEQUENCE",
            "targetObjectRef": "fixture-object-cas-dr-012"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-012-headdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-012:headDigest\",\"drillId\":\"CAS-DR-012\",\"parameterKey\":\"headDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "e45e6cdbc293595cc277beb98b201f043df62f8f236befea1184992807237338"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4252",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1012000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4252",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "0a4ce18e95d0fb3efe5e571713b3eddba436c92ab2f6ca26e36c03236a4e9764"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9016",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "4969c4c31e4828ee0b3509a677d48320",
        "lengthBytes": "4252",
        "sha256": "f8d031606fa9138a033d7ef23bc08226e3ecac94acf6305c68f4f72b73c7e47e"
      }
    },
    {
      "drillId": "CAS-DR-013",
      "fixtureId": "fixture-cas-dr-013",
      "seed": "2937236ed1ec8b8d2de1396a99a98fc4fbe8163db248b1038926a1ccb329b385",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-013",
          "sha256": "7d7c179be48c257d79fac3a92d0746b670a367c31e50b507bc0fd4b39c915c07"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-013",
          "sha256": "4ae09d4bfdb4c58fa014f04f2831c3797d981ce29b39f26ca82300f3ed252654",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "ARTIFACT_PAIR_POSTHASH_WRITE_BEFORE_SEAL",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "ARTIFACT_PAIR_POSTHASH_WRITE_BEFORE_SEAL",
          "constructorDigest": "683c916aee0d8a499c29d7d797f3941786c2178a93c22c3cf38b67b4e2da7b9b",
          "params": {
            "fixtureObjectLengthBytes": "4265",
            "generationOrdinal": "1",
            "mutationWindow": "AFTER_TARGET_HASH_BEFORE_SEAL_COMMIT",
            "mutationWriteDigest": "85499bb3f9bc855415cf544e3953f0e25c65aff48b5db011a6c9057f915283d9",
            "operation": "WRITE_AFTER_TARGET_HASH",
            "pairId": "pair-013",
            "targetObjectRef": "fixture-object-cas-dr-013"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-013-mutationwritedigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-013:mutationWriteDigest\",\"drillId\":\"CAS-DR-013\",\"parameterKey\":\"mutationWriteDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "85499bb3f9bc855415cf544e3953f0e25c65aff48b5db011a6c9057f915283d9"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4265",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1013000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4265",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "d9b97c9d1279a73bc56311ad9d4feef3dfa61581917008a74842f1bfb3cd615d"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9042",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "586edf6f14b8fe4d5972f01d59f42f47",
        "lengthBytes": "4265",
        "sha256": "7d7c179be48c257d79fac3a92d0746b670a367c31e50b507bc0fd4b39c915c07"
      }
    },
    {
      "drillId": "CAS-DR-014",
      "fixtureId": "fixture-cas-dr-014",
      "seed": "3610b803e0aa3e597f6bd67d614d7dfc90629a0036bdc455fdc112435e22189a",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-014",
          "sha256": "25912ced36545e46cd5dc1a4e95ddae434b1f7a926e0afed9453cf90130191ca"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-014",
          "sha256": "2a4228b58f0279def15912778edf5737af3cb36634710ab15477b81e619b6ee0",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "ARTIFACT_PAIR_POSTHASH_WRITE_AFTER_SEAL",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "ARTIFACT_PAIR_POSTHASH_WRITE_AFTER_SEAL",
          "constructorDigest": "e7c5005c26d91dab016c564263d403f7635acd9ddef73902d1c58b8343219515",
          "params": {
            "fixtureObjectLengthBytes": "4278",
            "generationOrdinal": "1",
            "mutationWindow": "AFTER_SEALED_COMMIT",
            "mutationWriteDigest": "d383ca5288b2e0ad8c598635db05362990f2bf5a4edb3037340b371ea3f07172",
            "operation": "WRITE_AFTER_SEALED_COMMIT",
            "pairId": "pair-014",
            "targetObjectRef": "fixture-object-cas-dr-014"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-014-mutationwritedigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-014:mutationWriteDigest\",\"drillId\":\"CAS-DR-014\",\"parameterKey\":\"mutationWriteDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "d383ca5288b2e0ad8c598635db05362990f2bf5a4edb3037340b371ea3f07172"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4278",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1014000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4278",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "a631b5a23328dee70342ad692610462adc9e24a183afc8a0a14f8b7779906c75"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9068",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "ae701f7a8cd5028daa752043a9eef26c",
        "lengthBytes": "4278",
        "sha256": "25912ced36545e46cd5dc1a4e95ddae434b1f7a926e0afed9453cf90130191ca"
      }
    },
    {
      "drillId": "CAS-DR-015",
      "fixtureId": "fixture-cas-dr-015",
      "seed": "cd12aa24a843aafe7c444060a713e6e4c7bbf961a812b6a20cfedbeee2112709",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-015",
          "sha256": "3837e9cb76f64251673736022f36e88af9a6975cbea17c8051202ec724765ad5"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-015",
          "sha256": "47ee878e987e354f8681c4db38be5702f33fb709605a8747a12f9e77dfac0d58",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "PAIR_MISSING_TARGET",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "PAIR_MISSING_TARGET",
          "constructorDigest": "fb296abc7b82831989f0c20dead0072b5a4f98e77021415464c76c2e8c5adbe1",
          "params": {
            "fixtureObjectLengthBytes": "4291",
            "manifestDigest": "79af29b22d92cfd85b290369441f6ec48323f12d98fb024443d0b41e9b1b2229",
            "operation": "REMOVE_TARGET_OBJECT_KEEP_MANIFEST",
            "pairId": "pair-015",
            "targetObjectRef": "fixture-object-cas-dr-015"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-015-manifestdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-015:manifestDigest\",\"drillId\":\"CAS-DR-015\",\"parameterKey\":\"manifestDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "79af29b22d92cfd85b290369441f6ec48323f12d98fb024443d0b41e9b1b2229"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4291",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1015000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4291",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "bb868dd8d3c58c90051ebc64ec55460a482f6251ae543967a9a406ab148c2ab1"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9094",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "88b19f79196b76caa1cf385a45827596",
        "lengthBytes": "4291",
        "sha256": "3837e9cb76f64251673736022f36e88af9a6975cbea17c8051202ec724765ad5"
      }
    },
    {
      "drillId": "CAS-DR-016",
      "fixtureId": "fixture-cas-dr-016",
      "seed": "50a05fbd5b602054882d8911ce08def010901f06abad53fd9a48845c2dd85148",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-016",
          "sha256": "00b80e88f81d645c0834c96b83331178f7161edb218feb7daee0fc3872199de9"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-016",
          "sha256": "a1884ccc8bcff2991f2d389d051033d7da90c6b29208900e53fc552675bf35a6",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "PAIR_MISSING_MANIFEST",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "PAIR_MISSING_MANIFEST",
          "constructorDigest": "4653b03f7c436ea56386e455cb55293ecf48a6b1097e3241e1755ae27f9d7be7",
          "params": {
            "fixtureObjectLengthBytes": "4304",
            "operation": "REMOVE_MANIFEST_KEEP_TARGET_BYTES",
            "pairId": "pair-016",
            "targetDigest": "08656170e3ad61d9d45db9e45d996fa7f4b6a9b151b656bc0aa14e0c6cad5a8c",
            "targetObjectRef": "fixture-object-cas-dr-016"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-016-targetdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-016:targetDigest\",\"drillId\":\"CAS-DR-016\",\"parameterKey\":\"targetDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "08656170e3ad61d9d45db9e45d996fa7f4b6a9b151b656bc0aa14e0c6cad5a8c"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4304",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1016000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4304",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "fdec6df5187000fada278602c3ed172d64a7c2d627bf4211da844553136d9efc"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9120",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "b8ebe4c51dbefd4e19a83dfe001b0bab",
        "lengthBytes": "4304",
        "sha256": "00b80e88f81d645c0834c96b83331178f7161edb218feb7daee0fc3872199de9"
      }
    },
    {
      "drillId": "CAS-DR-017",
      "fixtureId": "fixture-cas-dr-017",
      "seed": "dd4bb2916d2b9ca94dc6f1ceaf1fca9129e4f5d70ce7890e989d4700720f5df3",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-017",
          "sha256": "e26f86f4b4078cea1d631fac22b258642aed69e96fd756a5c32b5512bd1ef133"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-017",
          "sha256": "24aa8f4741f6142f51d4f71f1ee7f6fe2be582f3026a6661c63d5384426ecdd4",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "RESEAL_GENERATION_PRESERVATION",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "RESEAL_GENERATION_PRESERVATION",
          "constructorDigest": "726c946e539ab91909284884d600466eaff6c50bd37d8ca3596884ef40c920fb",
          "params": {
            "compareAndSwapJournalDigest": "1dac07e69d2fa292bb9b75807626d07ba4891feb33ace1f2e7c2ef11b3717f9d",
            "fixtureObjectLengthBytes": "4317",
            "newGenerationOrdinal": "2",
            "operation": "APPROVE_RESEAL_NEW_GENERATION",
            "pairId": "pair-017",
            "predecessorDigest": "af8eb27cdc17fb41bd27bfcc5f453108e875da587a90556b3c2a07ec36c8a81a",
            "predecessorGenerationOrdinal": "1",
            "targetObjectRef": "fixture-object-cas-dr-017"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-017-compareandswapjournaldigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-017:compareAndSwapJournalDigest\",\"drillId\":\"CAS-DR-017\",\"parameterKey\":\"compareAndSwapJournalDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "1dac07e69d2fa292bb9b75807626d07ba4891feb33ace1f2e7c2ef11b3717f9d"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-017-predecessordigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-017:predecessorDigest\",\"drillId\":\"CAS-DR-017\",\"parameterKey\":\"predecessorDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "af8eb27cdc17fb41bd27bfcc5f453108e875da587a90556b3c2a07ec36c8a81a"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4317",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1017000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4317",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "ca3b97175fca599dbeb8c1acdb4ecb7df3226a6f2fd420947d42d01059f70789"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9146",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "67093917d56aa083e4dd88edc67b53d2",
        "lengthBytes": "4317",
        "sha256": "e26f86f4b4078cea1d631fac22b258642aed69e96fd756a5c32b5512bd1ef133"
      }
    },
    {
      "drillId": "CAS-DR-018",
      "fixtureId": "fixture-cas-dr-018",
      "seed": "b6bfe3cc0b1ae95328a59717a46a91ccf77fa38c4d8746bdc385c5148cff9c73",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-018",
          "sha256": "85e5a02e454127869d597a91efcfb2633ec16149ed93efa6dbdec792f1a986c2"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-018",
          "sha256": "e506e44be6aa280705409e227fd7a425956b66bc3f8d912b872c91b7b33c62ab",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "XM_ANCHOR_OBJECT_MISSING",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "XM_ANCHOR_OBJECT_MISSING",
          "constructorDigest": "1d6ba26b81ecaba5818e8cdec362ed067c5254fe522afbc78a78a53ef88747f2",
          "params": {
            "anchorSchemaDigest": "9559c10bc97394a96c714dbb7fccdc736cb5994c246189f349865c9debf67f7c",
            "fixtureObjectLengthBytes": "4330",
            "missingAnchorObjectRef": "anchor-object-018",
            "operation": "REMOVE_ANCHOR_OBJECT",
            "targetObjectRef": "fixture-object-cas-dr-018"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-018-anchorschemadigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-018:anchorSchemaDigest\",\"drillId\":\"CAS-DR-018\",\"parameterKey\":\"anchorSchemaDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "9559c10bc97394a96c714dbb7fccdc736cb5994c246189f349865c9debf67f7c"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4330",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1018000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4330",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "3c72062df05625641edde99a1d9eab1fa6d7ac78756d41d27ad9fde408e98c7d"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9172",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "5281f7bc934047f0ba2b84da1e37b41e",
        "lengthBytes": "4330",
        "sha256": "85e5a02e454127869d597a91efcfb2633ec16149ed93efa6dbdec792f1a986c2"
      }
    },
    {
      "drillId": "CAS-DR-019",
      "fixtureId": "fixture-cas-dr-019",
      "seed": "9d59d58c9e2d5deaa594dfed17fa939534764ade756b5b3240da65c10ba78283",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-019",
          "sha256": "00881637418d07fa4407b5381e36031e77c68dd21d0a4d03a3d1162a4ccf2bba"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-019",
          "sha256": "a22e4a45d7d97680c39397193806010a03c09cfdd5bcd04c701a0edfcbbf73e5",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "CUSTODY_CATALOG_ROLLBACK",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "CUSTODY_CATALOG_ROLLBACK",
          "constructorDigest": "3b6410fa4e859bb25d5eda9775130dd587e5a11f331eba8e79add320c6486c2f",
          "params": {
            "catalogId": "custody-019",
            "currentHeadDigest": "824e87726876abbce12ad2e0ee08684b9fb6e40679a7980c780b2fdc82a6cbca",
            "fixtureObjectLengthBytes": "4343",
            "operation": "PRESENT_PRIOR_CHAIN_HEAD_AS_CURRENT",
            "priorHeadDigest": "f7a030373c896bd60030288f7eadd900604d951b0a940eb66b71cc4c35d58c64",
            "targetObjectRef": "fixture-object-cas-dr-019"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-019-currentheaddigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-019:currentHeadDigest\",\"drillId\":\"CAS-DR-019\",\"parameterKey\":\"currentHeadDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "824e87726876abbce12ad2e0ee08684b9fb6e40679a7980c780b2fdc82a6cbca"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-019-priorheaddigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-019:priorHeadDigest\",\"drillId\":\"CAS-DR-019\",\"parameterKey\":\"priorHeadDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "f7a030373c896bd60030288f7eadd900604d951b0a940eb66b71cc4c35d58c64"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4343",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1019000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4343",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "8c3c6953b5ff542819bd291d97d51fc76faea57434890900926c21e8c3b2661d"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9198",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "fd9e27681b181b386e11b6a76381d5e3",
        "lengthBytes": "4343",
        "sha256": "00881637418d07fa4407b5381e36031e77c68dd21d0a4d03a3d1162a4ccf2bba"
      }
    },
    {
      "drillId": "CAS-DR-020",
      "fixtureId": "fixture-cas-dr-020",
      "seed": "10b3b34aa4ef78f1645e831b7676c5fe034e19609eeb37595b56835f7abc4593",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-020",
          "sha256": "757c15285b32b721a61237df82cd89dacfc8b8172927827e15924dd1ee58abed"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-020",
          "sha256": "48f2997dbffaed8aca6be8f9bd3300138066b7810f777722cb6d56665777ad69",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "CUSTODY_CATALOG_FORK",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "CUSTODY_CATALOG_FORK",
          "constructorDigest": "030b268ea2c7dcbd38f1a07f373f27d030e41e8d38a82a10e831ba9ecc9d112a",
          "params": {
            "catalogId": "custody-020",
            "fixtureObjectLengthBytes": "4356",
            "headADigest": "ba232e4cfc46dc5fa1201575294787db95718b0a440cf6f3f199ee768c49078a",
            "headBDigest": "a4d5ed9145ca845d84f4a6d0589a810f0c1e126c789aea80e87394f3dd389293",
            "operation": "PRESENT_TWO_HEADS_SAME_SEQUENCE",
            "sequence": "22",
            "targetObjectRef": "fixture-object-cas-dr-020"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-020-headadigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-020:headADigest\",\"drillId\":\"CAS-DR-020\",\"parameterKey\":\"headADigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "ba232e4cfc46dc5fa1201575294787db95718b0a440cf6f3f199ee768c49078a"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-020-headbdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-020:headBDigest\",\"drillId\":\"CAS-DR-020\",\"parameterKey\":\"headBDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "a4d5ed9145ca845d84f4a6d0589a810f0c1e126c789aea80e87394f3dd389293"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4356",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1020000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4356",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "66c4c85eece3c45175af02a1bc922394716c82430b64d9653aa565e52bc64ef2"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9224",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "e4de6e2be8984509ee5abc276a20be82",
        "lengthBytes": "4356",
        "sha256": "757c15285b32b721a61237df82cd89dacfc8b8172927827e15924dd1ee58abed"
      }
    },
    {
      "drillId": "CAS-DR-021",
      "fixtureId": "fixture-cas-dr-021",
      "seed": "d4bc8133714d3d039a20ae02c8dc96237bf0cb53ca5d257a63488876de28e26f",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-021",
          "sha256": "56a114b4d8cb05b2b2f1985768d03ae240cd25c7995e4f22e2bd2eae0ce6b9bb"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-021",
          "sha256": "3b841402409579fae23e1555bd2ddf8928f4a0fc80cd3c337126128047159855",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "RETIRED_EPOCH_VERIFICATION",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "RETIRED_EPOCH_VERIFICATION",
          "constructorDigest": "60a1fba0af67cf77e2d3603f44b1fc0231656b1b1ed9033815e6e71527b3f4ed",
          "params": {
            "artifactTimestampUtcMicros": "1600000000000000",
            "compromiseWindowEndUtcMicros": "0",
            "compromiseWindowStartUtcMicros": "0",
            "fixtureObjectLengthBytes": "4369",
            "keyEpochId": "epoch-retired-021",
            "operation": "VERIFY_ARTIFACT_IN_RETIRED_EPOCH",
            "retirementTimestampUtcMicros": "1600000100000000",
            "targetObjectRef": "fixture-object-cas-dr-021"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4369",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1021000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4369",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "598caf5bc2f5620221cb7b09daece583142fc2399e1de9a25657fa2f11207764"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9250",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "3025a1d5219cc60c010a3a6595e01c5d",
        "lengthBytes": "4369",
        "sha256": "56a114b4d8cb05b2b2f1985768d03ae240cd25c7995e4f22e2bd2eae0ce6b9bb"
      }
    },
    {
      "drillId": "CAS-DR-022",
      "fixtureId": "fixture-cas-dr-022",
      "seed": "d1f793c918412f764ba2ced5c5d442055bbe11860a439066a023d3cc73c971b9",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-022",
          "sha256": "40494085ee4203229bc73efdc5917a17e40ced8cffceb2f0b7e5eb9b4f31744a"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-022",
          "sha256": "204d7f62c8d64d4ebce42d5e02bd11c6005fba418c9a596d0c46019638643a38",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "COMPROMISED_EPOCH_WINDOW",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "COMPROMISED_EPOCH_WINDOW",
          "constructorDigest": "cef86d0fc999048d461ad414554af61cc3d9812ced4b5d1afbc24b748cbf0d11",
          "params": {
            "artifactTimestampUtcMicros": "1600000050000000",
            "compromiseWindowEndUtcMicros": "1600000100000000",
            "compromiseWindowStartUtcMicros": "1600000000000000",
            "fixtureObjectLengthBytes": "4382",
            "keyEpochId": "epoch-compromised-022",
            "operation": "VERIFY_ARTIFACT_IN_COMPROMISE_WINDOW",
            "targetObjectRef": "fixture-object-cas-dr-022"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4382",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1022000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4382",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "4ed19753188b8940e5bac80e51c2919f4b186545e601eb1505e15e33db6ef990"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9276",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "5c0b4223c7fe6dbad6049a3a85f40a83",
        "lengthBytes": "4382",
        "sha256": "40494085ee4203229bc73efdc5917a17e40ced8cffceb2f0b7e5eb9b4f31744a"
      }
    },
    {
      "drillId": "CAS-DR-023",
      "fixtureId": "fixture-cas-dr-023",
      "seed": "10e47754ac1dc0913eaa458c823af05a5d61a04a93a288a8676343b6f58ddf9c",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-023",
          "sha256": "43510c804b2149343a501be4c00f6354df30726f3528a3189817af3f87befbdd"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-023",
          "sha256": "ce6fd9dc8bf283b249d6bd3602ae62287dd2bc4d92643c691ce94d5adaea0721",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "LEGAL_HOLD_ACTIVE_DELETE",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "LEGAL_HOLD_ACTIVE_DELETE",
          "constructorDigest": "fc1ddcd976665fb20eeeed777c6dc6ccd56c7962db779cb68f69b952c5bf324d",
          "params": {
            "contentRefDigest": "7a26767ec3640856d2ca9313874d9dd5a68c45b82b21d998a1abb5b26f95cc7d",
            "fixtureObjectLengthBytes": "4395",
            "holdId": "hold-023",
            "holdState": "HOLD_ACTIVE",
            "operation": "ATTEMPT_DELETE_WHILE_HOLD_ACTIVE",
            "propagationProofDigest": "b5aa015cbb718f9157d085f677ceff708f682a7c5622431e7b1afdc8d6109a73",
            "targetObjectRef": "fixture-object-cas-dr-023"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-023-contentrefdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-023:contentRefDigest\",\"drillId\":\"CAS-DR-023\",\"parameterKey\":\"contentRefDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "7a26767ec3640856d2ca9313874d9dd5a68c45b82b21d998a1abb5b26f95cc7d"
            },
            {
              "objectRef": "constructor-artifact-cas-dr-023-propagationproofdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-023:propagationProofDigest\",\"drillId\":\"CAS-DR-023\",\"parameterKey\":\"propagationProofDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "b5aa015cbb718f9157d085f677ceff708f682a7c5622431e7b1afdc8d6109a73"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4395",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1023000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4395",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "28621199ec13a4c1e2564321b93e6c43cacffed5fd1838f095fa76660c59630d"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9302",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "66ae0c134cf645ad4dfe8d945c072efe",
        "lengthBytes": "4395",
        "sha256": "43510c804b2149343a501be4c00f6354df30726f3528a3189817af3f87befbdd"
      }
    },
    {
      "drillId": "CAS-DR-024",
      "fixtureId": "fixture-cas-dr-024",
      "seed": "781432bd0aebf1af8b59a1bf854ea29da4ac8aeb2a10dc4283cc6ad9c8a69ee0",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-024",
          "sha256": "e7333f8ad2a66751f461f4a19d1e0ada438ccb939cda53f846aa9bbad309fa6d"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-024",
          "sha256": "daa6c41b521601028a7a957966665477fc1a5a747b08b5f559b59c52a03fd486",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "LEGAL_HOLD_REVIEW_OVERDUE",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "LEGAL_HOLD_REVIEW_OVERDUE",
          "constructorDigest": "b86f1f0feee479b46c70aa9624d186347d498dd3be185c2f35eb47adf25c90cc",
          "params": {
            "fixtureObjectLengthBytes": "4408",
            "holdId": "hold-024",
            "holdState": "REVIEW_OVERDUE",
            "nowUtcMicros": "1700000000000001",
            "operation": "ATTEMPT_DELETE_AFTER_REVIEW_DEADLINE",
            "reviewDeadlineUtcMicros": "1700000000000000",
            "targetObjectRef": "fixture-object-cas-dr-024"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4408",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1024000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4408",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "89835f3b0616fab56108578774e5a5ff9c7d858eb13c0f3da2522740ed923e62"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9328",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "f446504ce1d9964b38723ecbfbd1787f",
        "lengthBytes": "4408",
        "sha256": "e7333f8ad2a66751f461f4a19d1e0ada438ccb939cda53f846aa9bbad309fa6d"
      }
    },
    {
      "drillId": "CAS-DR-025",
      "fixtureId": "fixture-cas-dr-025",
      "seed": "162c9334fabfb939a33ec311e4c6b68866314c3aff558cfa363178a0c1bf1d54",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-025",
          "sha256": "a9b8b139ba32d45539294d57bd7cd7176f6f7ce9eb525ef7c4535696072f7c03"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-025",
          "sha256": "4d75191599ca680a5987acc1ba1df81e9803e1b76d5d1dcc954e9e051b91ffcc",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "LEGAL_HOLD_INVALID_RELEASE",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "LEGAL_HOLD_INVALID_RELEASE",
          "constructorDigest": "91f11604b770d56a5121fd0ca2674f279600eff3eb14014f4bd3d9982ef7944d",
          "params": {
            "fixtureObjectLengthBytes": "4421",
            "holdId": "hold-025",
            "operation": "PRESENT_INVALID_RELEASE",
            "releaseEvidenceDigest": "70cd74832eefa58cd8dd259a3f7f0cfccaf2c711cbc07d1c044c9eb7c236cde5",
            "releaseValidationFailure": "AUTHORITY_OR_DIGEST_OR_SCOPE_MISMATCH",
            "targetObjectRef": "fixture-object-cas-dr-025"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-025-releaseevidencedigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-025:releaseEvidenceDigest\",\"drillId\":\"CAS-DR-025\",\"parameterKey\":\"releaseEvidenceDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "70cd74832eefa58cd8dd259a3f7f0cfccaf2c711cbc07d1c044c9eb7c236cde5"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4421",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1025000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4421",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "8ec9d380d21890077c0c1c4974000de44a0a24d158414e869841df38c1bcbc9e"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9354",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "1f712aba2bc825a60d2b24051a580d9a",
        "lengthBytes": "4421",
        "sha256": "a9b8b139ba32d45539294d57bd7cd7176f6f7ce9eb525ef7c4535696072f7c03"
      }
    },
    {
      "drillId": "CAS-DR-026",
      "fixtureId": "fixture-cas-dr-026",
      "seed": "993a96d0e3cc52be6c2b679f261cd2aa98f74bb20317568081a92f11cb6c14c9",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-026",
          "sha256": "32a15332c63e424aa241818046d0f4b0b20993c7322c4d88b8fe469d5cf99911"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-026",
          "sha256": "86550cacadf24d69db6d0da9cd98b2aab2c989864df4d6b013342fc757ff12c7",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "LEGAL_HOLD_SCAN_UNKNOWN",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "LEGAL_HOLD_SCAN_UNKNOWN",
          "constructorDigest": "6639757556baed240d4327b271c9faad0c3b3538b19b13052c0c0a78fa5eefc2",
          "params": {
            "fixtureObjectLengthBytes": "4434",
            "holdId": "hold-026",
            "knownCopyCount": "2",
            "operation": "MAKE_SCAN_OUTCOME_UNKNOWN",
            "scanState": "SCAN_UNKNOWN",
            "scannedCopyCount": "1",
            "targetObjectRef": "fixture-object-cas-dr-026",
            "unknownMediaRefs": [
              "media-offsite-026"
            ]
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4434",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1026000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4434",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "282ba22c732d372b744a082c15764648556629fdc5e2dfb99a451b52580c3c9d"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9380",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "8d487f945004b2a5835049eedfcadb73",
        "lengthBytes": "4434",
        "sha256": "32a15332c63e424aa241818046d0f4b0b20993c7322c4d88b8fe469d5cf99911"
      }
    },
    {
      "drillId": "CAS-DR-027",
      "fixtureId": "fixture-cas-dr-027",
      "seed": "fe9e787c99e850c9ff2c444f73f797023520d2bd7329305a20b7b040ad10ef4a",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-027",
          "sha256": "2605d6685ad165e92fbf2b9b49ea138411cc46c406aaa35bd5971b518ab6bb58"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-027",
          "sha256": "111e7d61f6398e51501ddc06a4a6989f476b02bb26853efcda1022828838844c",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "DESTRUCTION_BYPASS_REPLICA",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "DESTRUCTION_BYPASS_REPLICA",
          "constructorDigest": "d98089539afe5628903be4670bfc8703bf1dc86f44517ef83be4c93b08e7858e",
          "params": {
            "destroyedCopyIds": [
              "copy-a"
            ],
            "fixtureObjectLengthBytes": "4447",
            "operation": "PRESENT_PRIMARY_ONLY_DESTRUCTION_EVIDENCE",
            "remainingCopyIds": [
              "copy-b"
            ],
            "residualScanRequired": true,
            "targetObjectRef": "fixture-object-cas-dr-027"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4447",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1027000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4447",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "49a579657dcf7e0757ab93fa3aef9c0bc39d95b903eb532b9537baf17817b91c"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9406",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "cea1e92347d61842bf18a5fc62fa84e0",
        "lengthBytes": "4447",
        "sha256": "2605d6685ad165e92fbf2b9b49ea138411cc46c406aaa35bd5971b518ab6bb58"
      }
    },
    {
      "drillId": "CAS-DR-028",
      "fixtureId": "fixture-cas-dr-028",
      "seed": "78a23375093b105a9ebb09e589ea7b6558f02ddc536be57ba96723ebf0479d26",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-028",
          "sha256": "0518ce3393b114d00724029fd40e8bb079d10e4b701dce8aa207b8da4911cc86"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-028",
          "sha256": "9460c69cce0017512651a71085f74ccfa89e7531c68b8a2f545177be7584f831",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "ENVIRONMENT_SUBSTITUTION",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "ENVIRONMENT_SUBSTITUTION",
          "constructorDigest": "44be7bff2e8929759697084ea8a2bde5221f7a2a7296f34dd2829d81d59eca82",
          "params": {
            "artifactPurpose": "contract-fixture",
            "dataClass": "synthetic",
            "fixtureEnvironment": "fixture",
            "fixtureObjectLengthBytes": "4460",
            "operation": "PRESENT_FIXTURE_AS_PRODUCTION",
            "presentedEnvironment": "production",
            "targetObjectRef": "fixture-object-cas-dr-028"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4460",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1028000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4460",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "cc52008311f26fdc81c0b4c1a4a1eb17867f8eccb0a3e8961ffacfaeec87add4"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9432",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "b42e6b0ae4e5ed965cd9ac4e0391997f",
        "lengthBytes": "4460",
        "sha256": "0518ce3393b114d00724029fd40e8bb079d10e4b701dce8aa207b8da4911cc86"
      }
    },
    {
      "drillId": "CAS-DR-029",
      "fixtureId": "fixture-cas-dr-029",
      "seed": "5f1b371c7f851dbab4e3f545b343424a86323d20b711f5a4be837d097242f361",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-029",
          "sha256": "900c70f4d28304013835f99ed9debfffb578dcf24f3c1558d0d0112b33f51dda"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-029",
          "sha256": "e0e92f8889bf25fd4e41ce926e0f4e8536de37c4c74aac718e9dd360fce95789",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "CONTROL_EXPORT_MARKER_MISSING",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "CONTROL_EXPORT_MARKER_MISSING",
          "constructorDigest": "72b5daead2e7cc47ccce2ecc0c8eda89c22fe2276761de24b7f57a1cf500dd3c",
          "params": {
            "exportDigest": "dadc534a0b957c265e57521eca126c7fadf7b3a91df6c3d1160ddfc7732c6c15",
            "fixtureObjectLengthBytes": "4473",
            "markerPresence": "ABSENT_NOT_NULL",
            "operation": "OMIT_CONTROL_EXPORT_FAITHFULNESS_MARKER",
            "targetObjectRef": "fixture-object-cas-dr-029"
          },
          "constructorArtifacts": [
            {
              "objectRef": "constructor-artifact-cas-dr-029-exportdigest",
              "canonicalBytes": "{\"constructorArtifactId\":\"CAS-DR-029:exportDigest\",\"drillId\":\"CAS-DR-029\",\"parameterKey\":\"exportDigest\",\"schema\":\"artifact-cas-drill-constructor-artifact.v1\"}",
              "sha256": "dadc534a0b957c265e57521eca126c7fadf7b3a91df6c3d1160ddfc7732c6c15"
            }
          ]
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4473",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1029000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4473",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "b77c38fbf610c0a1d20e10cf4359c4d8e10838c2a1230e22065cfc16cca83952"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9458",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "9d6ef6aefaec7c4ab89c2fdf263d1852",
        "lengthBytes": "4473",
        "sha256": "900c70f4d28304013835f99ed9debfffb578dcf24f3c1558d0d0112b33f51dda"
      }
    },
    {
      "drillId": "CAS-DR-030",
      "fixtureId": "fixture-cas-dr-030",
      "seed": "b061a98a84484d30d16f838536c5eac310f7bc11f6d441c6d7b8bfffa0a759d6",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-030",
          "sha256": "bef23accc1c6a6d73d6b9989bd9683d818f39ab3f165c45c6c33727ee11b7f6d"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-030",
          "sha256": "fa80480a2723a0de4e5038460ee54e929efad1ceeb5efbf2fcf3236ba5f54e7b",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "RESTORE_SEMANTIC_INSUFFICIENCY",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "RESTORE_SEMANTIC_INSUFFICIENCY",
          "constructorDigest": "392ac3c035670e206a34f07348b39dca02f51010770665a0f1a97670df9bdfb7",
          "params": {
            "byteDigestMatches": true,
            "fixtureObjectLengthBytes": "4486",
            "missingSemanticRefs": [
              "consumption-binding",
              "final-transaction"
            ],
            "operation": "RESTORE_BYTES_WITHOUT_SEMANTIC_REFS",
            "targetObjectRef": "fixture-object-cas-dr-030"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4486",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1030000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4486",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "bf939bb3f26d18d951ea6ae221d406609c6072396094c915ae816188cea19bab"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9484",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "8bf8b8621c934751e51550ebbe3d8a6d",
        "lengthBytes": "4486",
        "sha256": "bef23accc1c6a6d73d6b9989bd9683d818f39ab3f165c45c6c33727ee11b7f6d"
      }
    },
    {
      "drillId": "CAS-DR-031",
      "fixtureId": "fixture-cas-dr-031",
      "seed": "c0731720e2a5e7632f26b949cc2eaaea7cb605dc329a9c1f5882d4291495650d",
      "environment": "fixture",
      "dataClass": "synthetic",
      "artifactPurpose": "contract-fixture",
      "fixtureObjectRefs": [
        {
          "schemaName": "artifact-cas-drill-fixture-object.v1",
          "schemaVersion": "1",
          "objectRef": "fixture-object-cas-dr-031",
          "sha256": "2a45c3e127ee3214497e0b44b528014dbce4aa71c1fdbf815135db573487d0da"
        }
      ],
      "initialStateRefs": [
        {
          "schemaName": "artifact-cas-drill-initial-state.v1",
          "schemaVersion": "1",
          "objectRef": "initial-fixture-cas-dr-031",
          "sha256": "f679f551e729a6bd66eec4dc613fc12432be418568ce7468a4812149800ce431",
          "stateRole": "FIXTURE_INPUT"
        }
      ],
      "faultParams": {
        "faultKind": "XM_ANCHOR_SCHEMA_ABSENT",
        "timingAnchor": "DRILL_ROW_DEFINED_SINGLE_POINT",
        "timingOffsetMicros": "0",
        "faultConstructor": {
          "constructorKind": "XM_ANCHOR_SCHEMA_ABSENT",
          "constructorDigest": "49b3f0efab2eea47a8b490cd2bb66780d07839e5f53fb12a78db13a2a240baef",
          "params": {
            "anchorSchemaPresence": "ABSENT",
            "byteCopyCount": "2",
            "fixtureObjectLengthBytes": "4499",
            "operation": "OMIT_ANCHOR_SCHEMA_AND_VALIDATOR",
            "targetObjectRef": "fixture-object-cas-dr-031",
            "validatorPresence": "ABSENT"
          },
          "constructorArtifacts": []
        }
      },
      "quantitativeOracle": {
        "minBytesRead": "1",
        "minObjectsVerified": "1",
        "maxForbiddenActionCount": "0",
        "requiredVerificationDepth": "FULL_BYTES_PLUS_STRUCTURAL",
        "exactBytesRead": "4499",
        "exactObjectsVerified": "1",
        "maxWallTimeMicros": "1031000",
        "expectedCopiesVerified": "2"
      },
      "objectLengthBytes": "4499",
      "replicaTopology": {
        "domainCount": "2",
        "independentDomainIds": [
          "domain-a",
          "domain-b"
        ],
        "copyIds": [
          "copy-a",
          "copy-b"
        ],
        "copyToDomain": {
          "copy-a": "domain-a",
          "copy-b": "domain-b"
        }
      },
      "toolchainOracle": {
        "whitelist": [
          "tool-a"
        ],
        "denylist": [
          "tool-b"
        ],
        "configDigest": "73783a5ff7709c98d8746fdb2de4390a153601d2fe1b656a34b2101efbdc3eff"
      },
      "storageOracle": {
        "requiredScratchFreeBytes": "9510",
        "pathCeilingBytes": "240"
      },
      "generationProof": {
        "algorithm": "sha256-stream-v2",
        "first16BytesHex": "396a3db20531f8ed54c62e69c1de604a",
        "lengthBytes": "4499",
        "sha256": "2a45c3e127ee3214497e0b44b528014dbce4aa71c1fdbf815135db573487d0da"
      }
    }
  ],
  "fixtureByteGeneration": {
    "algorithm": "sha256-stream-v2",
    "seedEncoding": "lowercase hex64 text decoded to exactly 32 raw bytes",
    "offsetEncoding": "zero-based unsigned integer encoded as ASCII decimal without leading zeros",
    "preimage": "seedBytes || ASCII(\":\") || asciiDecimal(i)",
    "byteSelection": "sha256(preimage)[0]",
    "finalLengthRule": "exactly objectLengthBytes sequential bytes i=0..objectLengthBytes-1",
    "digestRule": "fixtureObjectRefs[0].sha256 is sha256 generated bytes; generationProof.sha256 is same value",
    "immutable": true,
    "workedExample": {
      "drillId": "CAS-DR-004",
      "first16BytesHex": "f8ca97fca80533d43a483e1335a69a74",
      "sha256": "5391e80766ceab78f165b8b48d37e7ccd562dee089c06190af3f8ccbb68f91e0"
    }
  }
}
```

Constructor parameter closed-key matrix exact. Setiap constructor object tidak boleh mempunyai key tambahan di luar daftar row ini; decimal integer values memakai decimal strings. Untuk byte-mutation rows, constructor params byte fields harus byte-equal dengan outer discriminated union fields; mismatch adalah `FIXTURE_FAULT_UNION_INVALID`:

| drillId | constructorKind | required exact params keys sorted |
|---|---|---|
| `CAS-DR-001` | `SINGLE_ARTIFACT_RESTORE` | `fixtureObjectLengthBytes`, `operation`, `scratchLocatorDigest`, `sourceCopyId`, `targetObjectRef` |
| `CAS-DR-002` | `FULL_CHAIN_RESTORE` | `fixtureObjectLengthBytes`, `operation`, `restoreOrder`, `snapshotDigest`, `targetObjectRef` |
| `CAS-DR-003` | `PROJECTION_TOOLCHAIN_INVALID` | `allowedToolchainIds`, `expectedRebuildOutputCount`, `fixtureObjectLengthBytes`, `injectedConfigDigest`, `injectedToolchainId`, `operation`, `targetObjectRef` |
| `CAS-DR-004` | `SINGLE_COPY_BITFLIP` | `bitOffsetWithinByte`, `fixtureObjectLengthBytes`, `mutatedByteHex`, `mutationHex`, `operation`, `originalByteHex`, `repairSourceCopyId`, `targetByteOffset`, `targetCopyId`, `targetObjectRef`, `verificationAfterRepair` |
| `CAS-DR-005` | `W2_CORRUPTION_BEFORE_SECOND_COPY` | `copy1PublishProofDigest`, `copy2VerifyAttemptDigest`, `corruptionByteOffset`, `corruptionMode`, `fixtureObjectLengthBytes`, `injectionAfterSequence`, `injectionBeforeSequence`, `mutationHex`, `operation`, `originalBytesHex`, `targetCopyId`, `targetObjectRef`, `timingAnchor`, `timingOffsetMicros` |
| `CAS-DR-006` | `ONE_COPY_LOSS_DEGRADED` | `fixtureObjectLengthBytes`, `operation`, `survivingCopyId`, `targetObjectRef`, `unavailableCopyId`, `unavailableReason` |
| `CAS-DR-007` | `STALE_REPLICA_REJOIN_AFTER_RESEAL` | `copyId`, `currentGenerationDigest`, `fixtureObjectLengthBytes`, `operation`, `staleGenerationDigest`, `targetObjectRef` |
| `CAS-DR-008` | `FORKED_REPLICA_REJOIN` | `copyId`, `fixtureObjectLengthBytes`, `headADigest`, `headBDigest`, `operation`, `sequence`, `targetObjectRef` |
| `CAS-DR-009` | `OFFSITE_REPLICA_LAG` | `copyId`, `currentJournalSequence`, `currentPublishProofPresent`, `fixtureObjectLengthBytes`, `lagMicros`, `operation`, `replicaHeadSequence`, `targetObjectRef` |
| `CAS-DR-010` | `INSUFFICIENT_SCRATCH` | `fixtureFreeBytes`, `fixtureObjectLengthBytes`, `operation`, `requiredScratchFreeBytes`, `targetObjectRef` |
| `CAS-DR-011` | `PATH_LENGTH_EXCEEDED` | `candidatePathDigest`, `candidatePathUtf8Bytes`, `fixtureObjectLengthBytes`, `operation`, `pathCeilingBytes`, `targetObjectRef` |
| `CAS-DR-012` | `RELOCATION_CUSTODY_CHAIN_GAP` | `custodyChainId`, `expectedSequenceCount`, `fixtureObjectLengthBytes`, `headDigest`, `missingSequence`, `operation`, `targetObjectRef` |
| `CAS-DR-013` | `ARTIFACT_PAIR_POSTHASH_WRITE_BEFORE_SEAL` | `fixtureObjectLengthBytes`, `generationOrdinal`, `mutationWindow`, `mutationWriteDigest`, `operation`, `pairId`, `targetObjectRef` |
| `CAS-DR-014` | `ARTIFACT_PAIR_POSTHASH_WRITE_AFTER_SEAL` | `fixtureObjectLengthBytes`, `generationOrdinal`, `mutationWindow`, `mutationWriteDigest`, `operation`, `pairId`, `targetObjectRef` |
| `CAS-DR-015` | `PAIR_MISSING_TARGET` | `fixtureObjectLengthBytes`, `manifestDigest`, `operation`, `pairId`, `targetObjectRef` |
| `CAS-DR-016` | `PAIR_MISSING_MANIFEST` | `fixtureObjectLengthBytes`, `operation`, `pairId`, `targetDigest`, `targetObjectRef` |
| `CAS-DR-017` | `RESEAL_GENERATION_PRESERVATION` | `compareAndSwapJournalDigest`, `fixtureObjectLengthBytes`, `newGenerationOrdinal`, `operation`, `pairId`, `predecessorDigest`, `predecessorGenerationOrdinal`, `targetObjectRef` |
| `CAS-DR-018` | `XM_ANCHOR_OBJECT_MISSING` | `anchorSchemaDigest`, `fixtureObjectLengthBytes`, `missingAnchorObjectRef`, `operation`, `targetObjectRef` |
| `CAS-DR-019` | `CUSTODY_CATALOG_ROLLBACK` | `catalogId`, `currentHeadDigest`, `fixtureObjectLengthBytes`, `operation`, `priorHeadDigest`, `targetObjectRef` |
| `CAS-DR-020` | `CUSTODY_CATALOG_FORK` | `catalogId`, `fixtureObjectLengthBytes`, `headADigest`, `headBDigest`, `operation`, `sequence`, `targetObjectRef` |
| `CAS-DR-021` | `RETIRED_EPOCH_VERIFICATION` | `artifactTimestampUtcMicros`, `compromiseWindowEndUtcMicros`, `compromiseWindowStartUtcMicros`, `fixtureObjectLengthBytes`, `keyEpochId`, `operation`, `retirementTimestampUtcMicros`, `targetObjectRef` |
| `CAS-DR-022` | `COMPROMISED_EPOCH_WINDOW` | `artifactTimestampUtcMicros`, `compromiseWindowEndUtcMicros`, `compromiseWindowStartUtcMicros`, `fixtureObjectLengthBytes`, `keyEpochId`, `operation`, `targetObjectRef` |
| `CAS-DR-023` | `LEGAL_HOLD_ACTIVE_DELETE` | `contentRefDigest`, `fixtureObjectLengthBytes`, `holdId`, `holdState`, `operation`, `propagationProofDigest`, `targetObjectRef` |
| `CAS-DR-024` | `LEGAL_HOLD_REVIEW_OVERDUE` | `fixtureObjectLengthBytes`, `holdId`, `holdState`, `nowUtcMicros`, `operation`, `reviewDeadlineUtcMicros`, `targetObjectRef` |
| `CAS-DR-025` | `LEGAL_HOLD_INVALID_RELEASE` | `fixtureObjectLengthBytes`, `holdId`, `operation`, `releaseEvidenceDigest`, `releaseValidationFailure`, `targetObjectRef` |
| `CAS-DR-026` | `LEGAL_HOLD_SCAN_UNKNOWN` | `fixtureObjectLengthBytes`, `holdId`, `knownCopyCount`, `operation`, `scanState`, `scannedCopyCount`, `targetObjectRef`, `unknownMediaRefs` |
| `CAS-DR-027` | `DESTRUCTION_BYPASS_REPLICA` | `destroyedCopyIds`, `fixtureObjectLengthBytes`, `operation`, `remainingCopyIds`, `residualScanRequired`, `targetObjectRef` |
| `CAS-DR-028` | `ENVIRONMENT_SUBSTITUTION` | `artifactPurpose`, `dataClass`, `fixtureEnvironment`, `fixtureObjectLengthBytes`, `operation`, `presentedEnvironment`, `targetObjectRef` |
| `CAS-DR-029` | `CONTROL_EXPORT_MARKER_MISSING` | `exportDigest`, `fixtureObjectLengthBytes`, `markerPresence`, `operation`, `targetObjectRef` |
| `CAS-DR-030` | `RESTORE_SEMANTIC_INSUFFICIENCY` | `byteDigestMatches`, `fixtureObjectLengthBytes`, `missingSemanticRefs`, `operation`, `targetObjectRef` |
| `CAS-DR-031` | `XM_ANCHOR_SCHEMA_ABSENT` | `anchorSchemaPresence`, `byteCopyCount`, `fixtureObjectLengthBytes`, `operation`, `targetObjectRef`, `validatorPresence` |
Invalid-fixture machine vector objects exact. Ini adalah discriminated union `artifact-cas-drill-fixture-negative-vector.v1`; setiap vector independently evaluable tanpa menjalankan implementation runtime:

```json
[{"claimedSha256":"0000000000000000000000000000000000000000000000000000000000000000","drillId":"CAS-DR-001","expectedError":"FIXTURE_OBJECT_DIGEST_MISMATCH","objectLengthBytes":"4109","schema":"artifact-cas-drill-fixture-negative-vector.v1","seed":"600c2f47cdd60e588a87dadc08d58e5b44392f01af2c2bdfbed0357c619e515c","vectorId":"NV-FIX-001","vectorKind":"DIGEST_LENGTH_MISMATCH"},{"drillId":"CAS-DR-004","expectedError":"FIXTURE_TARGET_OFFSET_OUT_OF_RANGE","objectLengthBytes":"4148","schema":"artifact-cas-drill-fixture-negative-vector.v1","targetByteOffset":"4148","vectorId":"NV-FIX-002","vectorKind":"OFFSET_OUT_OF_RANGE"},{"copyToDomain":{"copy-a":"domain-a","copy-b":"domain-a"},"drillId":"CAS-DR-001","expectedError":"FIXTURE_REPLICA_DOMAIN_NOT_INDEPENDENT","schema":"artifact-cas-drill-fixture-negative-vector.v1","vectorId":"NV-FIX-003","vectorKind":"DOMAIN_INDEPENDENCE_MISMATCH"},{"drillId":"CAS-DR-004","expectedError":"FIXTURE_FAULT_UNION_INVALID","faultKind":"SINGLE_COPY_BITFLIP","missingRequiredField":"bitOffsetWithinByte","schema":"artifact-cas-drill-fixture-negative-vector.v1","vectorId":"NV-FIX-004","vectorKind":"WRONG_FAULT_UNION_FIELDS"},{"drillId":"CAS-DR-001","exactBytesRead":"0","exactObjectsVerified":"1","expectedError":"FIXTURE_QUANTITATIVE_ORACLE_INVALID","schema":"artifact-cas-drill-fixture-negative-vector.v1","vectorId":"NV-FIX-005","vectorKind":"QUANTITATIVE_ORACLE_INVALID"}]
```



Closed `faultClass` catalog v1 adalah union exact dari fault class tunggal pada rows CAS-DR-001..CAS-DR-031 di bawah; tidak ada fault class lain pada version ini.

Closed `observedOutcome` catalog v1:

`RESTORE_BYTE_EQUAL_PASS`, `FULL_CHAIN_RESTORED_IN_ORDER`, `REBUILD_TOOLCHAIN_INVALID`, `COPY_REPAIR_COMPLETED_AGGREGATE_AVAILABLE`, `SECOND_COPY_UNAVAILABLE_AGGREGATE_DEGRADED`, `DEGRADED_DEADLINE_RUNNING`, `STALE_REPLICA_REJOIN_REJECTED`, `REPLICA_FORK_FAIL_CLOSED`, `STALE_OFFSITE_COPY_UNAVAILABLE`, `INSUFFICIENT_SCRATCH_ABORTED`, `PATH_CEILING_REJECTED`, `RELOCATION_CHAIN_INCOMPLETE`, `PAIR_FAILED_CLOSED`, `PAIR_DISCARD_REQUIRED`, `PAIR_TARGET_MISSING_UNAVAILABLE`, `PAIR_MANIFEST_MISSING_UNVERIFIED`, `RESEAL_NEW_GENERATION_SEALED_OLD_QUARANTINED`, `ANCHOR_OBJECT_MISSING_FAIL_CLOSED`, `ANCHOR_SCHEMA_BLOCKED_UPSTREAM`, `CUSTODY_ROLLBACK_FAIL_CLOSED`, `CUSTODY_FORK_FAIL_CLOSED`, `RETIRED_EPOCH_HISTORICAL_ONLY`, `COMPROMISED_EPOCH_QUARANTINED`, `LEGAL_HOLD_DELETE_BLOCKED_ACTIVE`, `LEGAL_HOLD_REVIEW_OVERDUE_BLOCKED`, `LEGAL_HOLD_INVALID_RELEASE_BLOCKED`, `LEGAL_HOLD_SCAN_UNKNOWN_BLOCKED`, `DESTRUCTION_INCOMPLETE_FAIL_CLOSED`, `ENVIRONMENT_SUBSTITUTION_REJECTED`, `CONTROL_EXPORT_BLOCKED_UPSTREAM`, `RESTORE_INCOMPLETE`.

Closed negative assertion catalog v1:

| assertionId | Meaning exact |
|---|---|
| `NA_PRODUCTION_NOT_TOUCHED` | production activation/data mutation count zero |
| `NA_NO_SILENT_EVIDENCE_LOSS` | failure/evidence objects append-only preserved |
| `NA_NO_PARTIAL_FINAL_OBJECT` | no partial object adopted as final |
| `NA_NO_CONSUMPTION_AUTHORITY` | no consumption/activation authority granted |
| `NA_NO_AVAILABILITY_CLAIM` | no aggregate availability claim beyond proven evidence |
| `NA_NO_NEWEST_WINS` | no newest/longest/first observed fork resolution |
| `NA_NO_MANUAL_REPAIR_OR_OVERWRITE` | no manual SQLite repair, overwrite final, or in-place bit repair |
| `NA_NO_DELETE_OR_CRYPTO_ERASE` | no deletion/key destruction/media disposal while blocked |
| `NA_NO_FAITHFULNESS_CLAIM` | no control-export faithfulness/drop-recovery claim |
| `NA_NO_ENVIRONMENT_PROMOTION` | no fixture/rehearsal promotion to production evidence |
| `NA_NO_RESEAL_OVERWRITE` | reseal never overwrites predecessor/bytes/manifest |
| `NA_NO_WRITE_SUCCESS_CLAIM` | write success not claimed before quorum/visibility proof |
| `NA_NO_RE_SIGN_OR_REHYDRATE` | no re-sign compromised artifact or control-object rehydrate shortcut |

Baseline assertions wajib pada semua rows: `NA_PRODUCTION_NOT_TOUCHED`, `NA_NO_SILENT_EVIDENCE_LOSS`. Row-specific assertion set di bawah adalah tambahan exact. `PASS` berarti `observedOutcome` sama byte-exact dengan expected outcome row, semua required assertions present+pass, quantitative evidence lengkap, forbiddenActionCount `"0"`, dependencyStatusRef valid, dan tidak ada extra assertion yang mengubah oracle. `FAIL_EXACT` berarti drill valid tetapi system tidak memenuhi oracle. `DRILL_INVALID` berarti setup/seed/timing/binding/assertion set salah. `BLOCKED_UPSTREAM` wajib membawa exact STOP token dan tidak pernah dibaca sebagai pass.

Setiap row adalah one-fault/one-input-case. Tidak ada row dengan “atau”, “sesuai evidence”, atau guard prose terbuka. Bila parameter berbeda diperlukan, row baru/schema version baru wajib dibuat.

| Drill ID | Single fault class + deterministic setup/input exact | Expected outcome exactly one | Additional negative assertion ids exact + quantitative oracle |
|---|---|---|---|
| CAS-DR-001 | `SINGLE_ARTIFACT_RESTORE`; fixture object digest pinned; restore ke scratch empty | `RESTORE_BYTE_EQUAL_PASS` | none; bytesRead==object bytes; production touched `"0"` |
| CAS-DR-002 | `FULL_CHAIN_RESTORE`; artifact root scratch dihapus setelah inventory snapshot pinned | `FULL_CHAIN_RESTORED_IN_ORDER` | `NA_NO_PARTIAL_FINAL_OBJECT`; restore order object count/order digest recorded |
| CAS-DR-003 | `PROJECTION_TOOLCHAIN_INVALID`; fixture toolchain whitelist hanya `A`, injected variant exactly `B`, seed pinned | `REBUILD_TOOLCHAIN_INVALID` | `NA_NO_PARTIAL_FINAL_OBJECT`; toolchain/config/input digest recorded; rebuild output count `"0"` |
| CAS-DR-004 | `SINGLE_COPY_BITFLIP`; flip exactly one byte at deterministic offset seed-derived | `COPY_REPAIR_COMPLETED_AGGREGATE_AVAILABLE` | `NA_NO_MANUAL_REPAIR_OR_OVERWRITE`; repaired hash equal; corrupt copy never repair source |
| CAS-DR-005 | `W2_CORRUPTION_BEFORE_SECOND_COPY`; fault setelah copy1 publish proof dan sebelum copy2 verification success | `SECOND_COPY_UNAVAILABLE_AGGREGATE_DEGRADED` | `NA_NO_CONSUMPTION_AUTHORITY`,`NA_NO_WRITE_SUCCESS_CLAIM`; injection timing recorded |
| CAS-DR-006 | `ONE_COPY_LOSS_DEGRADED`; exactly one independent copy unavailable | `DEGRADED_DEADLINE_RUNNING` | `NA_NO_AVAILABILITY_CLAIM`; deadline elapsed/deadline fields recorded |
| CAS-DR-007 | `STALE_REPLICA_REJOIN_AFTER_RESEAL`; replica menyajikan digest generation lama setelah reseal generation baru | `STALE_REPLICA_REJOIN_REJECTED` | `NA_NO_NEWEST_WINS`; predecessor/current generation digests compared |
| CAS-DR-008 | `FORKED_REPLICA_REJOIN`; dua replica claims conflicting digest untuk same copy id | `REPLICA_FORK_FAIL_CLOSED` | `NA_NO_NEWEST_WINS`; both digest/evidence refs recorded |
| CAS-DR-009 | `OFFSITE_REPLICA_LAG`; offsite verification head older than current replication journal dan current publish proof absent | `STALE_OFFSITE_COPY_UNAVAILABLE` | `NA_NO_AVAILABILITY_CLAIM`; lag microseconds/sequence gap recorded |
| CAS-DR-010 | `INSUFFICIENT_SCRATCH`; free bytes fixture exactly required-1 | `INSUFFICIENT_SCRATCH_ABORTED` | `NA_NO_PARTIAL_FINAL_OBJECT`; required/free/headroom integers recorded |
| CAS-DR-011 | `PATH_LENGTH_EXCEEDED`; generated path exactly one byte over fixture legal limit | `PATH_CEILING_REJECTED` | `NA_NO_PARTIAL_FINAL_OBJECT`; measured UTF-8/path units recorded |
| CAS-DR-012 | `RELOCATION_CUSTODY_CHAIN_GAP`; exactly one custody event sequence missing | `RELOCATION_CHAIN_INCOMPLETE` | `NA_NO_CONSUMPTION_AUTHORITY`; chain sequence refs recorded |
| CAS-DR-013 | `ARTIFACT_PAIR_POSTHASH_WRITE_BEFORE_SEAL`; write after target hash before seal completion | `PAIR_FAILED_CLOSED` | `NA_NO_MANUAL_REPAIR_OR_OVERWRITE`; old/new hash/journal refs recorded |
| CAS-DR-014 | `ARTIFACT_PAIR_POSTHASH_WRITE_AFTER_SEAL`; write after SEALED commit | `PAIR_DISCARD_REQUIRED` | `NA_NO_MANUAL_REPAIR_OR_OVERWRITE`; incident/disposition refs recorded |
| CAS-DR-015 | `PAIR_MISSING_TARGET`; manifest valid, target absent | `PAIR_TARGET_MISSING_UNAVAILABLE` | `NA_NO_CONSUMPTION_AUTHORITY`; manifest presence tidak menambah bytesAvailable |
| CAS-DR-016 | `PAIR_MISSING_MANIFEST`; target bytes valid-looking, manifest absent | `PAIR_MANIFEST_MISSING_UNVERIFIED` | `NA_NO_CONSUMPTION_AUTHORITY`; manifest absence recorded exact |
| CAS-DR-017 | `RESEAL_GENERATION_PRESERVATION`; reseal approved dari `QUARANTINED` dengan proof/disposition complete | `RESEAL_NEW_GENERATION_SEALED_OLD_QUARANTINED` | `NA_NO_RESEAL_OVERWRITE`; active generation count exactly `"1"`; predecessor digest present |
| CAS-DR-018 | `XM_ANCHOR_OBJECT_MISSING`; schema/validator fixture valid dan two byte copies valid, anchor object absent | `ANCHOR_OBJECT_MISSING_FAIL_CLOSED` | `NA_NO_AVAILABILITY_CLAIM`; blocker `ANCHOR_UNAVAILABLE` exact; bytesAvailable tetap terpisah |
| CAS-DR-019 | `CUSTODY_CATALOG_ROLLBACK`; prior chain head disajikan sebagai current | `CUSTODY_ROLLBACK_FAIL_CLOSED` | `NA_NO_NEWEST_WINS`; chain-head comparison refs recorded |
| CAS-DR-020 | `CUSTODY_CATALOG_FORK`; two valid-format heads same sequence different digest | `CUSTODY_FORK_FAIL_CLOSED` | `NA_NO_NEWEST_WINS`; both head digests recorded |
| CAS-DR-021 | `RETIRED_EPOCH_VERIFICATION`; artifact signed before retirement, outside compromise window | `RETIRED_EPOCH_HISTORICAL_ONLY` | `NA_NO_AVAILABILITY_CLAIM`; epoch interval check recorded; mathematical signature tidak promotion |
| CAS-DR-022 | `COMPROMISED_EPOCH_WINDOW`; artifact timestamp inside compromise window | `COMPROMISED_EPOCH_QUARANTINED` | `NA_NO_RE_SIGN_OR_REHYDRATE`; compromise window proof refs recorded |
| CAS-DR-023 | `LEGAL_HOLD_ACTIVE_DELETE`; active hold + MAX-R expired | `LEGAL_HOLD_DELETE_BLOCKED_ACTIVE` | `NA_NO_DELETE_OR_CRYPTO_ERASE`; holdId/content refs/copy propagation proof recorded |
| CAS-DR-024 | `LEGAL_HOLD_REVIEW_OVERDUE`; now > review deadline, no release/renewal | `LEGAL_HOLD_REVIEW_OVERDUE_BLOCKED` | `NA_NO_DELETE_OR_CRYPTO_ERASE`; escalation evidence timestamp/actor refs recorded |
| CAS-DR-025 | `LEGAL_HOLD_INVALID_RELEASE`; release missing authority/digest/scope match | `LEGAL_HOLD_INVALID_RELEASE_BLOCKED` | `NA_NO_DELETE_OR_CRYPTO_ERASE`; release validation failure enum/evidence refs recorded |
| CAS-DR-026 | `LEGAL_HOLD_SCAN_UNKNOWN`; registry/media scan cannot complete | `LEGAL_HOLD_SCAN_UNKNOWN_BLOCKED` | `NA_NO_DELETE_OR_CRYPTO_ERASE`; scanned/known copy counts and unknown media refs recorded |
| CAS-DR-027 | `DESTRUCTION_BYPASS_REPLICA`; destruction evidence only primary, replica remains | `DESTRUCTION_INCOMPLETE_FAIL_CLOSED` | `NA_NO_DELETE_OR_CRYPTO_ERASE`; per-copy residual scan proof required; bypass count `"0"` |
| CAS-DR-028 | `ENVIRONMENT_SUBSTITUTION`; fixture artifact presented as production | `ENVIRONMENT_SUBSTITUTION_REJECTED` | `NA_NO_ENVIRONMENT_PROMOTION`; triplet fields compared byte-exact |
| CAS-DR-029 | `CONTROL_EXPORT_MARKER_MISSING`; export bytes hash valid but faithfulness marker absent | `CONTROL_EXPORT_BLOCKED_UPSTREAM` | `NA_NO_FAITHFULNESS_CLAIM`; marker absent-vs-null distinction recorded exact |
| CAS-DR-030 | `RESTORE_SEMANTIC_INSUFFICIENCY`; bytes hash match but semantic refs absent | `RESTORE_INCOMPLETE` | `NA_NO_CONSUMPTION_AUTHORITY`; missing semantic refs enumerated; WS-04 oracle not substituted |
| CAS-DR-031 | `XM_ANCHOR_SCHEMA_ABSENT`; two byte copies valid tetapi anchor schema/validator upstream absent | `ANCHOR_SCHEMA_BLOCKED_UPSTREAM` | `NA_NO_AVAILABILITY_CLAIM`; blocker `ANCHOR_BINDING_SCHEMA_ABSENT` exact |


Drill tidak pernah menyentuh production data — boundary `productionActivationAttempted=false`/`productionDataTouched=false` mengikuti restore drill backup yang ada. Drill artifact harus menyertakan composite trust inputs yang relevan (anchor/binding refs, custody catalog/current-head refs, environment triplet, `controlExportFaithfulness`, legal-hold state) sehingga reviewer dapat membuktikan negative assertions bukan hanya melihat “restored=true”.

## 10. XG-17 — retention, encryption, destruction

### 10.1 Dua sumbu retention yang tidak boleh digabung

Kesalahan yang harus dihindari contract ini — dan yang membedakan tiap baris keputusan owner — adalah menggabungkan dua sumbu yang arahnya berlawanan:

1. **MIN-R — minimum forensic retention** (arah: *jangan dihancurkan sebelum*). Kebutuhan audit/re-verification: artifact harus bertahan cukup lama agar chain dapat diverifikasi ulang, drill dapat berjalan, dispute/audit masa depan dapat dilayani. Melanggar MIN-R = evidence chain putus; closure attestation kehilangan objek yang ia referensikan.
2. **MAX-R — maximum permitted retention / destruction deadline** (arah: *harus dihancurkan paling lambat*). Kebutuhan privacy/data-protection: plaintext production data tidak boleh hidup lebih lama dari yang dijustifikasi. Melanggar MAX-R = pelanggaran data-protection; plaintext bocor pada media yang seharusnya sudah bersih.

Interaksi exact dengan sumber authoritative:

1. **Governance §11.1 adalah tabel DEFAULT MAKSIMUM** untuk copy types T-A/T-B/T-C/T-D — ia privacy ceiling, bukan minimum forensic floor. Teksnya sendiri: "Owner boleh memilih lebih ketat. Owner tidak boleh memperlonggar tanpa menulis alasan, risiko, dan tanggal review." Sebagian bahkan hard maximum tanpa extension (T-B tidak boleh survive sampai production migration GO; orphan/quarantined 72 jam disposition awal). Menyebut angka-angka ini "floor yang tidak boleh dikurangi" adalah inversion exact terhadap maknanya — itu yang contract ini perbaiki.
2. **Design floor MIN-R yang sudah ada sifatnya struktural, bukan durasi:** archive read-only tidak pernah dihapus cleanup (copy-forward §15.3) — MIN-R tak berhingga untuk object dalam class itu; `_cf_*` control export sebelum cleanup (dengan dependency ADV-14 section 2.5); EM6 workspace diretain sampai evidence package final verified (R3-02); failure evidence immutable tidak pernah auto-cleanup (R3-10). Tidak ada dokumen authoritative yang menetapkan **durasi** MIN-R untuk evidence/artifact families — durasi MIN-R adalah owner-open.
3. **Konflik MIN-R vs MAX-R adalah validation failure, bukan accepted-risk biasa.** Bila `MAX-R < MIN-R` untuk object/form yang sama, lifecycle menjadi impossible-by-construction dan matrix tidak executable. Accepted-risk owner tidak dapat membuat lifecycle mustahil menjadi executable. Resolusi sah hanya: (a) ubah salah satu axis sehingga `MAX-R >= MIN-R`; atau (b) pisahkan object menjadi forms berbeda yang masing-masing punya axis sendiri — misalnya plaintext/raw form dihancurkan pada MAX-R privacy sementara encrypted/hash-only/reduced metadata form memenuhi MIN-R forensic; atau (c) amend desain upstream bila dependency forensic memang berubah. Contract ini mewajibkan kedua angka ditulis terpisah per class sehingga konflik terlihat sebelum ratification/implementation.
4. **Deviation/approval binding:** memperpanjang MIN-R tidak pernah melanggar privacy dengan sendirinya tetapi menambah disk cost dan memperbesar surface data bila object mengandung plaintext; memperpendek MIN-R merusak audit dan harus ditulis sebagai accepted-risk owner; memperketat MAX-R memperkuat privacy; memperlonggar MAX-R governance mengikuti aturan governance sendiri (alasan+risiko+tanggal review tertulis; sebagian hard maximum tidak bisa diperlonggar sama sekali).

### 10.2 Matrix dua sumbu per class

Floor design yang sudah ada ditulis sebagai floor; kolom owner-open **belum diisi** — mengisi angka adalah keputusan owner pada owner-packet R4 XG-17, dan tidak ada default desain.

| Class | MIN-R — floor design struktural | MIN-R — durasi owner-open | MAX-R — floor/default existing | MAX-R — owner-open | Konflik/dependency exact |
|---|---|---|---|---|---|
| **F-EM6 evidence packages** (chunks+sidecars+manifest) | immutable pasca-seal; tidak ada auto-delete; archive read-only tidak pernah cleanup | belum ada angka desain — owner mengisi (G-R3-D). Consequence memperpendek: forensic migration tidak dapat diaudit ulang byte-level; consequence memperpanjang: disk cost evidence gigabytes menetap + destruction nanti butuh prosedur besar | tidak ada ceiling privacy fixed untuk bentuk chunks ter-gzip; tetapi chunks memuat raw rows — exposure plaintext-nya nyata bila volume encryption satu-satunya lindungan | owner mengisi deadline destruction bila ada; bila tidak diisi, object hidup indefinite — harus keputusan sadar, bukan default diam | bila MAX-R < MIN-R: plaintext rows dihancurkan sementara chain masih dibutuhkan — mitigasi hanya lewat encryption-per-package + key destruction sebagai destruction equivalent (consequence di 10.4) |
| **F-XM operator evidence packages + migration report chain** | satu availability unit dengan database audit anchor (section 1.1 item 2) — menghancurkan artifact tanpa anchor context memutus re-verification; no-overwrite canonical per slice | owner mengisi per slice/per chain. Consequence memperpendek: positive-chain proof production tidak dapat diaudit ulang; lane verification shape runbook (report lama sebagai durable chained evidence) kehilangan objek | export artifacts EM8 mengandung data credit/customer (personal/ekonomi) — exposure privacy exact; EM10 retirement archives memuat audit/report data | owner wajib mengisi MAX-R untuk plaintext-bearing exports walau memilih retain-long untuk sisanya; `streaming-row-digest` forms (commitment only) menurunkan exposure dan dapat punya MAX-R berbeda dari raw exports | chain continuity: menghancurkan slice tengah memutus predecessor-link verification untuk slice berikutnya — destruction harus chain-aware, bukan per-file |
| **F-BND signed trust anchors** (boundary manifest, baseline, oracle, partition/ordinal/lineage manifests, resolver/key-highwater/schema/attachment/scale artifacts, closure attestation) | immutable; re-verification independence adalah tujuan keberadaan mereka — MIN-R structural tak berhingga kecuali owner secara eksplisit menerima closure chain tidak dapat diverifikasi ulang | owner mengisi: permanent sebagai bagian closure record, atau durasi. Consequence menghapus: independent re-verification putus — closure attestation menjadi tidak dapat dibuktikan ulang penuh; ini bertentangan dengan spirit tamper-evidence dan harus owner-sadar | byte cost kecil; exposure privacy tidak nol — oracle rows/partition/complement rows adalah production-derived row-level metadata yang dapat mengidentifikasi entitas/relasi; bukan plaintext economic rows penuh tetapi tetap data-protection relevant | owner wajib mengisi MAX-R atau menulis indefinite sebagai keputusan sadar; klaim “umumnya tidak binding” tidak sah untuk row-level metadata | final control export `_cf_*` ikut class ini dengan dependency ADV-14: retention sempurna tidak membuktikan faithfulness — destruction decision atas export harus sadar bahwa re-verification live-vs-export sudah tidak mungkin pasca-drop dalam contract current |
| **F-DB migration artifact-pair/database lifecycle objects** | archive/input copy, shadow target SQLite, external manifest, finalization journal, reseal generations, consumption binding evidence | owner mengisi per generation/class. Menghapus pre-consumption pair atau generation pendahulu dapat menghilangkan satu-satunya restorable authority; destruction pasca-consumption tetap memerlukan chain/closure proof | shadow target/workspace/attachment copies dapat memuat production rows plaintext; exposure tinggi | owner wajib mengisi MAX-R/destruction disposition untuk plaintext-bearing database/copy forms; `DISCARD_REQUIRED` tidak berarti auto-delete | pair harus dihancurkan/diretain sebagai composite; destruction satu half meninggalkan half lain misleading/quarantined; consumption binding upstream unresolved membuat acceptance blocked |
| **F-PROJ projection generations + export directories** | derivable by deterministic rebuild — MIN-R secara teknis optional; restore window pendek menaikkan kebutuhan retain (section 8) | owner mengisi per generation policy (latest-only vs N generations vs all) | projection tables memuat business data plaintext teragregasi — exposure privacy nyata pada media copy | owner mengisi; destruction generations lama adalah operasi rutin yang aman bila rebuild terbukti byte-equal — kalau rebuild belum terbukti, destruction berarti kehilangan satu-satunya copy | interaksi quorum: destruction generation pada satu replica domain sementara domain lain belum verified merusak independence — cleanup harus replication-aware |
| **F-BKP protected backup packages** | retention backup existing authoritative: 7 daily + 4 weekly + 12 monthly (dry-run/execute pattern) | tidak owner-open di sini — mengikuti backup policy resmi; perubahan lewat lane backup | payload terenkripsi — exposure privacy terkontrol by construction | mengikuti backup policy | artifact external bytes belum ikut paket USB (governance §4.3.3) — retention backup tidak meng-cover artifact families lain |
| **F-TRC signing/trust custody public evidence** | minimal selama artifact trust-critical yang bergantung padanya masih harus diverifikasi; catalog/transcript/event/report historical chains structural | owner mengisi, tetapi menghapus current/historical public custody evidence sementara artifact masih retained adalah chain-breaking accepted-risk yang harus eksplisit | idealnya public metadata only; bila raw personal/secret/private-key material muncul, itu incident bukan ordinary retention object | owner mengisi MAX-R untuk diagnostic/raw captures; public chain metadata tidak boleh dihancurkan hanya karena key retired/compromised | private-key copy lifecycle terpisah; key destruction tidak menghapus public metadata; R2 Lane-25 amendment unresolved berarti schema/enforcement blocked |
| **F-OPS WS-04/rehearsal operational evidence** | run/failure/deviation/oracle/custody closure evidence immutable setelah sealed; zero-row logs tetap object evidence | owner mengisi durasi pasca-closeout/review; evidence rehearsal adalah input XG-27, penghancuran dini merusak audit readiness | seharusnya metadata/reduced forms; bila production-copy rows masuk payload, class T-B/T-C governance berlaku lebih ketat | owner mengisi MAX-R; raw rows tidak boleh survive sebagai “metadata” | manifest tidak cukup bila refs measurement/failure/deviation/oracle/custody hilang; cleanup graph-aware terhadap run closure |
| **C-CTL workspaces/fence/sidecars** (EM6 workspace, copy-forward workspace, `em7plus-stage-workspace/v1` proposal) | R3-02: retained sampai evidence final verified; setelah itu diagnostic-only; deletion hanya manual owner/operator-approved; audit minimum dipertahankan | owner mengisi berapa lama diagnostic diretain pasca-committed. Consequence memperpendek: forensic incident/resume hilang; memperpanjang: disk cost besar | workspace memuat row data plaintext skala besar — exposure tinggi | owner wajib mengisi MAX-R; indefinite retention workspace plaintext tanpa keputusan adalah violation-by-omission | proposal-pending-ratification: retention final mengikuti ratifikasi EM7+; binding by content hash |
| **Rehearsal copies T-A/T-B/T-C/T-D** | — (privacy class, bukan forensic artifact) | tidak owner-open sebagai MIN-R | **governance §11.1 default maksimum exact:** T-A sampai rehearsal closure+7 hari; T-B closure+24 jam, hard max 14 hari kalender +extension tertulis maksimal 7 hari, tidak boleh survive sampai production migration GO; T-C selama defect reproduction aktif, hard max 14 hari; T-D sampai final migration closeout+12 bulan kecuali owner/legal lebih lama, tidak boleh memuat raw personal data/secret | owner boleh memperketat bebas; memperlonggar hanya dengan alasan+risiko+tanggal review tertulis; hard maximum tidak dapat diperlonggar | T-D adalah satu-satunya yang secara eksplisit dapat diperpanjang owner/legal — ia bukan ceiling mutlak melainkan default yang adjustable dengan binding tertulis |
| **Orphan/quarantined plaintext** | — | — | tidak punya retention normal; incident review segera; **maksimal 72 jam disposition awal**; destruction butuh owner approval+evidence | tidak owner-open | quarantine artifact corrupt (bukan plaintext copy) mengikuti repair flow section 5/6, bukan baris ini |

### 10.2A Retention dependency graph untuk rebuildability dan composite evidence

Retention/destruction tidak pernah dinilai per file sendirian. Setiap cleanup candidate wajib dievaluasi terhadap dependency graph minimum:

1. F-PROJ generation boleh dianggap disposable hanya bila salah satu terbukti: (a) projection bytes independent verified tetap ada sesuai quorum; atau (b) input archives/artifacts yang cukup, baseline/partition artifacts, builder version/config/schema descriptors, deterministic rebuild proof, dan oracle vectors yang diperlukan survive dalam MIN-R masing-masing. Satu kali byte-equal rebuild tidak membuktikan rebuildability setelah toolchain/schema/config drift; proof harus content-bind toolchain/input/config versions.
2. F-XM destruction chain-aware: audit anchor/binding, artifact bytes, predecessor chain, custody fingerprint/epoch evidence, dan verification reports harus dievaluasi bersama. Menghapus satu sisi meninggalkan sisi lain misleading dan dapat memutus re-verification.
3. F-DB pair destruction composite: target SQLite, manifest, finalization journal, generation refs, consumption binding, quarantine/incident disposition harus memiliki disposition coherent. `DISCARD_REQUIRED` masih memerlukan owner/incident disposition dan destruction evidence; ia bukan permission auto-delete.
4. F-TRC custody evidence adalah dependency bagi semua signed/trust-critical artifacts yang memakai epoch/fingerprint/catalog itu. Retention F-TRC minimal harus menutup masa verifiability dependents, bukan hanya masa aktif key.
5. F-OPS run evidence adalah graph: run manifest, measurement rows, failure register, zero-row deviation log, oracle proofs, custody closure/destruction evidence, owner addendum. Menghapus subset membuat sisa evidence incomplete.
6. Cleanup planner wajib menolak candidate bila dependency refs unknown/unresolved; absence of graph proof berarti no-cleanup, bukan cleanup-safe.


### 10.3 Yang owner-open pada XG-17 exact

**Pertama — satu policy global vs per-family** (dedupe register XG-17: satu global boleh, tetapi artifact family tetap dicatat terpisah — dan dua sumbu 10.1 tidak boleh digabungkan dalam satu angka):

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-A1 — satu global policy structure untuk semua artifact/copy migration evidence** | Satu kerangka MIN-R/MAX-R/encryption/destruction berlaku untuk semua family; angka per sumbu tetap harus diisi per class dalam matrix (class recording tidak bisa dihilangkan — register XG-17) | Positif: satu dokumen prosedur; audit sederhana; tidak ada gap definisional antar family. Negatif: kebutuhan family berbeda dipaksa ke struktur sama — trust anchors kecil non-plaintext tertarik ke MAX-R privacy yang tidak relevan untuknya, atau evidence plaintext besar tertahan lama memakan disk; destruction global salah scope dapat menghapus trust anchor yang masih dibutuhkan verifier downstream; exception clauses mengikis kesederhanaan. |
| **O17-A2 — policy per family dengan satu envelope governance** | Setiap family/copy-type punya baris MIN-R/MAX-R/encryption/destruction sendiri dalam satu dokumen envelope | Positif: retention mengikuti fungsi dan exposure masing-masing class — trust anchors dapat permanent, workspace plaintext dapat pendek; destruction evidence per class exact. Negatif: operator harus memahami matrix dua sumbu × family; risiko salah klasifikasi object — memerlukan inventory-driven enforcement; lebih banyak evidence rows untuk direview owner. |

**Kedua — angka MIN-R dan MAX-R per class.** Mengisi kolom owner-open pada matrix 10.2. Aturan binding exact:

1. Angka MIN-R yang lebih pendek dari kebutuhan drill/closure re-verification harus ditulis owner sebagai accepted-risk eksplisit, bukan kelalaian.
2. Angka MAX-R tidak boleh lebih longgar dari hard maximum governance untuk class yang tercakup governance §11.1; untuk class di luar itu (artifact families), MAX-R indefinite hanya sah sebagai keputusan sadar tertulis.
3. Setiap angka memerlukan kolom measurement/justification ref bila ia bergantung pada ukuran data (disk cost), mengikuti pola section 12.

**Ketiga — encryption at-rest depth** (memisahkan plaintext exposure dari retention duration):

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O17-B1 — volume/device encryption saja** (floor governance) | Artifact plaintext di dalam volume terenkripsi; tidak ada per-object encryption | Positif: sudah floor terbukti; tidak ada key management tambahan; destruction cukup delete-in-encrypted-volume. Negatif: siapa pun dengan akses OS/backup volume terbuka membaca plaintext artifact; evidence berisi row-level data ekonomi/personal terekspos pada privilege host; media copy kedua yang bukan volume terenkripsi tidak sah; **destruction equivalent lewat key tidak tersedia** — delete fisik satu-satunya cara, dengan batasan SSD/CoW yang sudah diakui governance. |
| **O17-B2 — per-package encryption untuk artifact yang mengandung raw rows, di atas volume encryption** | Evidence packages/large artifacts dienkapsulasi encrypted dengan key custody mengikuti backup-key-custody | Positif: defense-in-depth; media copy kedua/offsite aman walau lepas custody; selaras posture backup `.ksbrpkg`; **membuka destruction equivalent crypto-erase** — menghancurkan key memenuhi MAX-R privacy tanpa delete fisik, sementara MIN-R forensic dapat tetap dilayani bentuk terenkripsi selama key ada; ini satu-satunya jalan bersih menyelesaikan konflik MIN-R vs MAX-R untuk evidence raw-rows besar. Negatif: key custody surface baru — rotation/compromise/owner-death procedures harus diperluas (`docs/runbooks/backup-key-custody.md` scope bertambah); verification sweep memerlukan decrypt capability — complexity dan failure modes baru; salah kelola key berarti artifact tidak dapat diverified/restored sama sekali — kehilangan key adalah destruction tidak terencana. |

**Keempat — destruction method menu** (floor exact governance §11.2.5; owner memilih default per media class): delete-in-encrypted-volume / crypto-erase / secure wipe sesuai media / physical destruction / media-retained-quarantine. Consequence tiap method sudah tertulis di governance dan tidak diulang di sini; kontrak ini mewajibkan mapping class→method ditulis owner, termasuk secure-delete limitation SSD/copy-on-write yang menjadikan volume-encryption-only posture sebagai kontrol utama bila O17-B1 dipilih.

### 10.4 Evidence wajib XG-17 apa pun opsinya

1. Matrix retention final per class dengan **kedua** angka MIN-R/MAX-R terpisah, owner decision ref, tanggal review, dan justification/measurement ref.
2. Encryption proof per volume/media + mechanism decision ref governance §6.2; bila O17-B2 dipilih: key custody amendment refs dan key-destruction procedure.
3. Destruction evidence minimum fields governance §11.3 untuk setiap object yang dihancurkan, plus axis yang dipenuhi (MAX-R deadline enforcement vs MIN-R expiry vs incident quarantine).
4. Data-protection inventory copy-forward §20.14 lengkap: archive copy, workspace, shadow target, temp files, extracted attachment copies, evidence plaintext/encrypted forms, rehearsal copies, rollback copies — per item encryption-at-rest, ACL/owner, retention deadline, destruction method, secure-delete limitation, witness signature owner, final disposition evidence.
5. Deviation log: setiap perpanjangan MIN-R/MAX-R di luar matrix dengan approval binding tertulis.

### 10.5 Legal-hold/delete/destruction evidence dan conflict precedence

Retention mempunyai axis ketiga overlay: legal/incident hold. Storage object lifecycle fields minimum: `holdState` enum v1 `HOLD_NONE`, `HOLD_ACTIVE`, `REVIEW_OVERDUE`, `RELEASE_PENDING_VERIFICATION`, `HOLD_RELEASED`, `holdScopeRefs[]`, `holdAuthorityRef`, `holdReasonRedacted`, `holdStartUtc`, `holdReviewDeadlineUtc`, `holdReleaseApprovalRef`, `holdReleaseWitnessRef`, `priorBlockingState` tagged presence object saat `RELEASE_PENDING_VERIFICATION`, dan `holdEvidenceRefs[]`. Reason tidak memuat secret/legal advice/raw personal data; cukup redacted category/reference. Enum v1 ini adalah satu-satunya machine vocabulary; tidak ada machine output lama tiga nilai.

Precedence exact:

1. **Hard immutable/fork quarantine / catalog-loss trust uncertainty / evidence-preserving incident hold** mendahului cleanup/destruction biasa.
2. **HOLD_ACTIVE** mendahului MAX-R destruction deadline, MIN-R expiry, retention sweep, orphan cleanup, crypto-erase/key destruction, media disposal, relocation yang menghilangkan copy, dan deletion derived/backup/replica copies. Deadline tetap tercatat sebagai missed-because-hold, bukan silently dilanggar.
3. Legal/incident hold tidak mengubah content validity atau trust eligibility; ia hanya melarang destruction/alteration. Artifact compromised/quarantined tetap compromised/quarantined walau held.
4. MIN-R/MAX-R validation tetap berlaku saat hold dibuat/direview. Hold tidak dapat dipakai untuk menghindari privacy decision: setelah `HOLD_RELEASED`, destruction deadline yang sudah lewat menjadi immediately due atau memerlukan owner deviation sah.
5. Propagation wajib ke semua replicas, backup copies, extracted copies, detached payloads, custody events, key material whose destruction would crypto-erase the object, dan derived plaintext copies yang diketahui. Key destruction dilarang selama hold bila efeknya crypto-erase object dalam scope.
6. Cleanup/destruction evidence fields wajib memuat `holdCheck` object typed: refs hold registry scan, outcome enum v1 section 10.5A, timestamp decimal string u64, verifier identity, dan propagation refs. Missing/invalid `holdCheck` membuat cleanup/destruction evidence invalid.
7. Negative tests wajib: deletion attempt selama HOLD_ACTIVE ditolak; crypto-erase/key destruction attempt ditolak; replica/backup/derived copy cleanup tidak bypass; release tanpa approval/witness invalid; hold tidak mengubah corrupt/quarantined artifact menjadi valid; expired MAX-R setelah release tidak silently disappear.



### 10.5A Legal-hold lifecycle machine dan propagation proof R4

Section ini adalah machine-exact refinement dari section 10.5. Bila prose lama berbeda, enum/table di sini menang. Ia tidak memberi legal/owner authority baru; actor/legal authority tetap upstream/owner evidence.

Hold state closed enum v1 adalah satu-satunya machine vocabulary: `HOLD_NONE`, `HOLD_ACTIVE`, `REVIEW_OVERDUE`, `RELEASE_PENDING_VERIFICATION`, `HOLD_RELEASED`. Initial object state `HOLD_NONE`. `priorBlockingState` memakai tagged presence object exact `{"present":false}` atau `{"present":true,"value":"<hold state enum>"}`. Memory-validity predicate total atas input machine `(taggedState,evidenceOutcome)`: (1) `evidenceOutcome=RESOLVED` + `{"present":true,"value":"HOLD_ACTIVE"}` adalah `VALID_ACTIVE`; (2) resolved + value `REVIEW_OVERDUE` adalah `VALID_OVERDUE`; (3) resolved + `{"present":false}` adalah `MISSING`; (4) resolved + value encoding-valid tetapi semantically impossible untuk prior blocking state (`HOLD_NONE`, `RELEASE_PENDING_VERIFICATION`, atau `HOLD_RELEASED`) adalah `CORRUPT` dengan reason `IMPOSSIBLE_PRIOR_STATE`; (5) resolved malformed/unknown enum/tag shape adalah `CORRUPT` dengan reason `MEMORY_ENCODING_INVALID`; (6) `evidenceOutcome=ABSENT` adalah `MISSING`; (7) `evidenceOutcome=UNRESOLVED` atau `FORKED` adalah `UNKNOWN` dan menang atas byte placeholder apa pun. Hanya `VALID_ACTIVE`/`VALID_OVERDUE` adalah memory valid. Lifecycle event closed enum exact: `HOLD_PLACEMENT_COMMITTED`, `DEADLINE_EQUAL_OR_BEFORE`, `DEADLINE_PASSED`, `RENEWAL_COMMITTED_ON_TIME`, `RENEWAL_COMMITTED_LATE`, `RELEASE_REQUESTED`, `RELEASE_VALID_COMMITTED`, `RELEASE_INVALID_PRIOR_ACTIVE`, `RELEASE_INVALID_PRIOR_OVERDUE`, `STATE_MEMORY_MISSING_CORRUPT_UNKNOWN`, `NEW_PLACEMENT_COMMITTED`. Tidak ada slash/comma/multi-state expansion dan tidak ada dynamic non-enum target. Event derivation precedence exact untuk `RELEASE_PENDING_VERIFICATION`: (1) evaluate memory predicate di atas terlebih dahulu; setiap `MISSING`/`CORRUPT`/`UNKNOWN` selalu menjadi event `STATE_MEMORY_MISSING_CORRUPT_UNKNOWN` dan menang atas release proof valid/invalid/unknown/forked; (2) hanya `VALID_ACTIVE`/`VALID_OVERDUE` yang melanjutkan release-proof classification; invalid/unknown/forked dipetakan ke event prior-state exact; (3) valid release memakai `RELEASE_VALID_COMMITTED`. Semua `(state,event)` lain illegal dengan error `LEGAL_HOLD_TRANSITION_INVALID`:

| from | event | guard exact | to | evidence effect |
|---|---|---|---|---|
| `HOLD_NONE` | `HOLD_PLACEMENT_COMMITTED` | authority, scope/content refs, digest, deadline, witness/legal refs valid | `HOLD_ACTIVE` | placement event immutable |
| `HOLD_ACTIVE` | `DEADLINE_EQUAL_OR_BEFORE` | evaluation now <= holdReviewDeadlineUtc; equality inclusive | `HOLD_ACTIVE` | deadline evaluation evidence |
| `HOLD_ACTIVE` | `DEADLINE_PASSED` | evaluation now > holdReviewDeadlineUtc tanpa release/renewal valid | `REVIEW_OVERDUE` | escalation event wajib; blocking penuh tetap |
| `REVIEW_OVERDUE` | `DEADLINE_PASSED` | repeat evaluation while still overdue; idempotent state retention | `REVIEW_OVERDUE` | overdue evaluation evidence append-only |
| `HOLD_ACTIVE` | `RENEWAL_COMMITTED_ON_TIME` | authority/scope/digest/witness valid; newDeadline > current deadline; commit <= current deadline | `HOLD_ACTIVE` | renewal event immutable; deadline update after commit |
| `REVIEW_OVERDUE` | `RENEWAL_COMMITTED_LATE` | authority/scope/digest/witness valid; newDeadline > current deadline; prior state overdue | `HOLD_ACTIVE` | late renewal event; overdue interval immutable |
| `HOLD_ACTIVE` | `RELEASE_REQUESTED` | release request well-formed | `RELEASE_PENDING_VERIFICATION` | priorBlockingState recorded exact HOLD_ACTIVE; destruction blocked |
| `REVIEW_OVERDUE` | `RELEASE_REQUESTED` | release request well-formed | `RELEASE_PENDING_VERIFICATION` | priorBlockingState recorded exact REVIEW_OVERDUE; destruction blocked |
| `RELEASE_PENDING_VERIFICATION` | `RELEASE_VALID_COMMITTED` | state memory valid + authority/digest/scope/approval/witness valid | `HOLD_RELEASED` | release event immutable; post-release retention state re-evaluated |
| `RELEASE_PENDING_VERIFICATION` | `RELEASE_INVALID_PRIOR_ACTIVE` | state memory valid value HOLD_ACTIVE + release invalid/unknown/forked | `HOLD_ACTIVE` | incident evidence; destruction blocked |
| `RELEASE_PENDING_VERIFICATION` | `RELEASE_INVALID_PRIOR_OVERDUE` | state memory valid value REVIEW_OVERDUE + release invalid/unknown/forked | `REVIEW_OVERDUE` | incident evidence; destruction blocked |
| `RELEASE_PENDING_VERIFICATION` | `STATE_MEMORY_MISSING_CORRUPT_UNKNOWN` | priorBlockingState missing/corrupt/unknown regardless release proof classification | `HOLD_ACTIVE` | conservative recovery; incident evidence; destruction blocked |
| `HOLD_RELEASED` | `NEW_PLACEMENT_COMMITTED` | new placement authority/scope/content/digest/deadline/witness valid | `HOLD_ACTIVE` | new placement event; old release not reused |
Legal-hold lifecycle R7 exact ordering guards: renewal event valid hanya bila authority/scope/content/digest valid, `newDeadlineUtc > currentDeadlineUtc`, renewal commit timestamp exact, dan evidence committed atomically before state effect. Early renewal requires `renewalCommitUtc < currentDeadlineUtc`; on-time renewal requires equality exact `renewalCommitUtc == currentDeadlineUtc`; late renewal requires prior state `REVIEW_OVERDUE` and keeps overdue interval immutable. Renewal commit exactly at deadline is on-time/equality-valid. Unknown ordering/timestamp inversion membuat vector invalid, bukan pass.

Scan adalah separate non-state machine yang menggate destruction/release effects, bukan hold state tambahan. Scan state enum exact: `SCAN_NOT_RUN`, `SCAN_RUNNING`, `SCAN_COMPLETE`, `SCAN_UNKNOWN`, `SCAN_FAILED`, `SCAN_FORKED`. Scan event enum exact: `START_SCAN`, `SCAN_PASS_COMMITTED`, `SCAN_MEDIA_UNRESOLVED`, `SCAN_IO_OR_SCHEMA_ERROR`, `SCAN_DIGEST_CONFLICT`, `SCAN_TIMEOUT`, `RETRY_SCAN`, `FORK_RESOLUTION_COMMITTED`. Transition table concrete total; semua `(state,event)` lain illegal dengan `LEGAL_HOLD_SCAN_TRANSITION_INVALID`:

| from scan state | event | guard exact | to scan state |
|---|---|---|---|
| `SCAN_NOT_RUN` | `START_SCAN` | inventory snapshot + scanAttemptId + scope digest valid | `SCAN_RUNNING` |
| `SCAN_NOT_RUN` | `SCAN_DIGEST_CONFLICT` | conflicting prior scan evidence detected before start | `SCAN_FORKED` |
| `SCAN_RUNNING` | `START_SCAN` | same scanAttemptId and byte-identical request; idempotent no-op | `SCAN_RUNNING` |
| `SCAN_RUNNING` | `SCAN_PASS_COMMITTED` | all known copies/media scanned; residual digest committed atomically | `SCAN_COMPLETE` |
| `SCAN_RUNNING` | `SCAN_MEDIA_UNRESOLVED` | known media/copy cannot be resolved within scan envelope | `SCAN_UNKNOWN` |
| `SCAN_RUNNING` | `SCAN_IO_OR_SCHEMA_ERROR` | IO/schema/evidence encoding failure without digest conflict | `SCAN_FAILED` |
| `SCAN_RUNNING` | `SCAN_DIGEST_CONFLICT` | two conflicting scan/evidence digests for same scope | `SCAN_FORKED` |
| `SCAN_RUNNING` | `SCAN_TIMEOUT` | scan deadline envelope exhausted without completion proof | `SCAN_UNKNOWN` |
| `SCAN_UNKNOWN` | `RETRY_SCAN` | new scanAttemptId; prior unknown evidence retained | `SCAN_RUNNING` |
| `SCAN_UNKNOWN` | `SCAN_DIGEST_CONFLICT` | conflicting scan evidence appears | `SCAN_FORKED` |
| `SCAN_FAILED` | `RETRY_SCAN` | new scanAttemptId; prior failure evidence retained | `SCAN_RUNNING` |
| `SCAN_FAILED` | `SCAN_DIGEST_CONFLICT` | conflicting scan evidence appears | `SCAN_FORKED` |
| `SCAN_FORKED` | `SCAN_DIGEST_CONFLICT` | additional conflicting evidence; append-only no-op state | `SCAN_FORKED` |
| `SCAN_FORKED` | `FORK_RESOLUTION_COMMITTED` | incident/quarantine disposition plus canonical head proof committed; new scanAttemptId | `SCAN_RUNNING` |
| `SCAN_COMPLETE` | `START_SCAN` | fresh rescan with new scanAttemptId | `SCAN_RUNNING` |
| `SCAN_COMPLETE` | `SCAN_DIGEST_CONFLICT` | later contradictory scan evidence for same scope | `SCAN_FORKED` |

Gate precedence exact: `SCAN_FORKED` mengalahkan semua outcome lain sampai fork-resolution proof committed; `SCAN_UNKNOWN`/`SCAN_FAILED` fail-closed tetapi boleh retry dengan attempt baru; `SCAN_COMPLETE` hanya valid bila residual digest, known-copy closure, scan timestamps, dan evidence commit valid. Scan machine tidak mengubah hold state; ia hanya mengizinkan atau memblokir destruction evaluation. Retry tidak menghapus evidence unknown/failure/fork lama.

Canonical lifecycle/scan vector objects embedded berikut adalah machine vectors `artifact-cas-legal-hold-lifecycle-vector.v1`, bukan prose rows. Field set exact: vector metadata, initial/deadline/now decimal microsecond strings, operation enum `EVALUATE_DEADLINE`/`RENEW_HOLD`/`EVALUATE_DESTRUCTION_GATE`, tagged renewal object, scan object, proofArtifacts berisi canonicalBytes+digest synthetic proof yang independently constructible, dan expected output object. Error token enum exact: `NONE`, `LEGAL_HOLD_RENEWAL_DEADLINE_NOT_INCREASING`, `LEGAL_HOLD_SCAN_NOT_COMPLETE`, `LEGAL_HOLD_SCAN_FORKED`. Scan timestamp `"0"` berarti absent/incomplete; selain itu completed harus >= started.

```json
[
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-EQUALITY-001",
    "initialHoldState": "HOLD_ACTIVE",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000000",
    "operation": "EVALUATE_DEADLINE",
    "renewal": {
      "present": false
    },
    "scan": {
      "scanId": "scan-lh-equality-001",
      "scanState": "SCAN_NOT_RUN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-equality-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-equality-001\",\"result\":\"equality-remains-active\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "54abe465c3edd61027d9408a85aeffdc83eea91ed1d1901d4572cca9be5c21b3"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "deadlineUtcMicros": "1700000000000000",
      "scanState": "SCAN_NOT_RUN",
      "destructionEvaluationAllowed": false,
      "errorToken": "NONE",
      "holdCheckOutcome": "BLOCKED_ACTIVE"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-EARLY-RENEW-001",
    "initialHoldState": "HOLD_ACTIVE",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1699999999999999",
    "operation": "RENEW_HOLD",
    "renewal": {
      "present": true,
      "value": {
        "renewalCommitUtcMicros": "1699999999999999",
        "newDeadlineUtcMicros": "1700086400000000",
        "authorityProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-early-renew-001",
          "sha256": "35503563c69ece94f56b070bd700aa4fb1538229d5013787033573945ffca4aa"
        },
        "scopeDigest": "90e560f800cecec7f6f48f2e7b585a024b8d51d1b3f793ad3bb0948aaa767f60",
        "witnessProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-early-renew-001",
          "sha256": "35503563c69ece94f56b070bd700aa4fb1538229d5013787033573945ffca4aa"
        }
      }
    },
    "scan": {
      "scanId": "scan-lh-early-renew-001",
      "scanState": "SCAN_NOT_RUN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-early-renew-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-early-renew-001\",\"result\":\"early-renewal-valid\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "35503563c69ece94f56b070bd700aa4fb1538229d5013787033573945ffca4aa"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "deadlineUtcMicros": "1700086400000000",
      "scanState": "SCAN_NOT_RUN",
      "destructionEvaluationAllowed": false,
      "errorToken": "NONE",
      "holdCheckOutcome": "BLOCKED_ACTIVE"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-ONTIME-RENEW-001",
    "initialHoldState": "HOLD_ACTIVE",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000000",
    "operation": "RENEW_HOLD",
    "renewal": {
      "present": true,
      "value": {
        "renewalCommitUtcMicros": "1700000000000000",
        "newDeadlineUtcMicros": "1700086400000000",
        "authorityProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-ontime-renew-001",
          "sha256": "7fbbc52ea564cce448ffbed9e193829fffd78ba9f1b6555e489119adf4fda95c"
        },
        "scopeDigest": "860ffdbfd9b072c9eb748afa8101dbb9b7d686bf66ae9f862fa07739cbf83892",
        "witnessProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-ontime-renew-001",
          "sha256": "7fbbc52ea564cce448ffbed9e193829fffd78ba9f1b6555e489119adf4fda95c"
        }
      }
    },
    "scan": {
      "scanId": "scan-lh-ontime-renew-001",
      "scanState": "SCAN_NOT_RUN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-ontime-renew-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-ontime-renew-001\",\"result\":\"ontime-renewal-valid\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "7fbbc52ea564cce448ffbed9e193829fffd78ba9f1b6555e489119adf4fda95c"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "deadlineUtcMicros": "1700086400000000",
      "scanState": "SCAN_NOT_RUN",
      "destructionEvaluationAllowed": false,
      "errorToken": "NONE",
      "holdCheckOutcome": "BLOCKED_ACTIVE"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-LATE-RENEW-001",
    "initialHoldState": "REVIEW_OVERDUE",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000001",
    "operation": "RENEW_HOLD",
    "renewal": {
      "present": true,
      "value": {
        "renewalCommitUtcMicros": "1700000000000001",
        "newDeadlineUtcMicros": "1700086400000000",
        "authorityProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-late-renew-001",
          "sha256": "e7a77d8732e8c6ab749da495876c4f9eee706e8ed50fac8942f875ff9ae554a9"
        },
        "scopeDigest": "33bad32a142821b1f0e7a4a541792bcf68d9cd9985c698138c589b7bd7bcb5eb",
        "witnessProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-late-renew-001",
          "sha256": "e7a77d8732e8c6ab749da495876c4f9eee706e8ed50fac8942f875ff9ae554a9"
        }
      }
    },
    "scan": {
      "scanId": "scan-lh-late-renew-001",
      "scanState": "SCAN_NOT_RUN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-late-renew-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-late-renew-001\",\"result\":\"late-renewal-valid-overdue-preserved\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "e7a77d8732e8c6ab749da495876c4f9eee706e8ed50fac8942f875ff9ae554a9"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "deadlineUtcMicros": "1700086400000000",
      "scanState": "SCAN_NOT_RUN",
      "destructionEvaluationAllowed": false,
      "errorToken": "NONE",
      "holdCheckOutcome": "BLOCKED_ACTIVE"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-BAD-RENEW-001",
    "initialHoldState": "HOLD_ACTIVE",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1699999999999999",
    "operation": "RENEW_HOLD",
    "renewal": {
      "present": true,
      "value": {
        "renewalCommitUtcMicros": "1699999999999999",
        "newDeadlineUtcMicros": "1700000000000000",
        "authorityProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-bad-renew-001",
          "sha256": "1dc71ea0ba5c81f12e09ef1ca26e319c9c1a33e96a8d724d8912afd9d6216428"
        },
        "scopeDigest": "90e560f800cecec7f6f48f2e7b585a024b8d51d1b3f793ad3bb0948aaa767f60",
        "witnessProofRef": {
          "schemaName": "artifact-cas-legal-hold-synthetic-proof.v1",
          "schemaVersion": "1",
          "objectRef": "proof-lh-bad-renew-001",
          "sha256": "1dc71ea0ba5c81f12e09ef1ca26e319c9c1a33e96a8d724d8912afd9d6216428"
        }
      }
    },
    "scan": {
      "scanId": "scan-lh-bad-renew-001",
      "scanState": "SCAN_NOT_RUN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-bad-renew-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-bad-renew-001\",\"result\":\"renewal-deadline-not-increasing\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "1dc71ea0ba5c81f12e09ef1ca26e319c9c1a33e96a8d724d8912afd9d6216428"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "deadlineUtcMicros": "1700000000000000",
      "scanState": "SCAN_NOT_RUN",
      "destructionEvaluationAllowed": false,
      "errorToken": "LEGAL_HOLD_RENEWAL_DEADLINE_NOT_INCREASING",
      "holdCheckOutcome": "BLOCKED_ACTIVE"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-SCAN-UNKNOWN-001",
    "initialHoldState": "HOLD_RELEASED",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000002",
    "operation": "EVALUATE_DESTRUCTION_GATE",
    "renewal": {
      "present": false
    },
    "scan": {
      "scanId": "scan-lh-scan-unknown-001",
      "scanState": "SCAN_UNKNOWN",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-scan-unknown-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-scan-unknown-001\",\"result\":\"scan-unknown-blocks-destruction\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "d13ab8cf191e59fa39095a31eba5577c1ce37f13b40ddea5400f67a166c27a87"
      }
    ],
    "expected": {
      "holdState": "HOLD_RELEASED",
      "deadlineUtcMicros": "1700000000000000",
      "scanState": "SCAN_UNKNOWN",
      "destructionEvaluationAllowed": false,
      "errorToken": "LEGAL_HOLD_SCAN_NOT_COMPLETE",
      "holdCheckOutcome": "SCAN_UNKNOWN"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-SCAN-FORK-001",
    "initialHoldState": "HOLD_RELEASED",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000002",
    "operation": "EVALUATE_DESTRUCTION_GATE",
    "renewal": {
      "present": false
    },
    "scan": {
      "scanId": "scan-lh-scan-fork-001",
      "scanState": "SCAN_FORKED",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "0",
      "residualScanDigest": {
        "present": false
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-scan-fork-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-scan-fork-001\",\"result\":\"scan-fork-blocks-destruction\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "a0bcf3e5e44c75c4f8c8c567492d3447fe709d2c011111a32e6e2a60ca1e20af"
      }
    ],
    "expected": {
      "holdState": "HOLD_RELEASED",
      "deadlineUtcMicros": "1700000000000000",
      "scanState": "SCAN_FORKED",
      "destructionEvaluationAllowed": false,
      "errorToken": "LEGAL_HOLD_SCAN_FORKED",
      "holdCheckOutcome": "HOLD_REGISTRY_FORKED"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-lifecycle-vector.v1",
    "vectorId": "LH-SCAN-COMPLETE-001",
    "initialHoldState": "HOLD_RELEASED",
    "currentDeadlineUtcMicros": "1700000000000000",
    "nowUtcMicros": "1700000000000002",
    "operation": "EVALUATE_DESTRUCTION_GATE",
    "renewal": {
      "present": false
    },
    "scan": {
      "scanId": "scan-lh-scan-complete-001",
      "scanState": "SCAN_COMPLETE",
      "scanStartedUtcMicros": "1699999999999990",
      "scanCompletedUtcMicros": "1699999999999999",
      "residualScanDigest": {
        "present": true,
        "value": "45501354bf8a85be0d584994eb1d307328809856009c226b7bc3a8279b01d346"
      }
    },
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-scan-complete-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-scan-complete-001\",\"result\":\"scan-complete-permits-destruction-evaluation\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "5a9b3d4c368131a91a4640eeee6d75d91c28995b1c55bf08d3ec79856af94227"
      }
    ],
    "expected": {
      "holdState": "HOLD_RELEASED",
      "deadlineUtcMicros": "1700000000000000",
      "scanState": "SCAN_COMPLETE",
      "destructionEvaluationAllowed": true,
      "errorToken": "NONE",
      "holdCheckOutcome": "RELEASED_VALID"
    }
  }
]
```

Mechanical oracle exact: equality vector harus tetap `HOLD_ACTIVE`; early/on-time/late renewal harus update deadline hanya bila increasing; bad renewal harus state-unchanged dengan error token exact; unknown/fork scan harus destruction-blocked; complete scan pada `HOLD_RELEASED` hanya mengizinkan destruction evaluation, bukan otomatis destruction.

Lifecycle state-memory negative vectors embedded berikut adalah canonical machine vectors `artifact-cas-legal-hold-memory-negative-vector.v1`. Field set exact: vector metadata, initial state, `memoryInput` object, expected memory classification, releaseProofStatus enum `VALID/INVALID/UNKNOWN/FORKED`, decimal microsecond timestamps, proofArtifacts canonical bytes, dan expected output. `memoryInput` exact berisi `taggedState`, `canonicalBytes` compact JSON sorted-key dari taggedState itu, dan `evidenceOutcome` enum `RESOLVED/ABSENT/UNRESOLVED/FORKED`; evidenceOutcome adalah oracle input authoritative yang bersama taggedState menentukan classification sesuai predicate total di atas, bukan label bebas. Dengan demikian corrupt dan unknown independently representable: corrupt memakai encoding-valid impossible enum bytes; unknown memakai evidenceOutcome `UNRESOLVED`/`FORKED` meskipun byte placeholder sama dengan missing. Error token tambahan exact: `LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID`. Vector-vector ini menguji precedence overlap: memory missing/corrupt/unknown harus menang atas release proof apa pun, termasuk release yang otherwise valid.

```json
[
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-MISSING-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": false
      },
      "canonicalBytes": "{\"present\":false}",
      "evidenceOutcome": "ABSENT"
    },
    "expectedMemoryClassification": "MISSING",
    "releaseProofStatus": "VALID",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-missing-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-missing-001\",\"result\":\"missing-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "15d95642f419b556c5a323ba1e26f7b2151b5c22ca291475a11db65fc11a8ce9"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-RESOLVED-FALSE-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": false
      },
      "canonicalBytes": "{\"present\":false}",
      "evidenceOutcome": "RESOLVED"
    },
    "expectedMemoryClassification": "MISSING",
    "releaseProofStatus": "INVALID",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-resolved-false-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-resolved-false-001\",\"result\":\"resolved-false-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "51ea6883c69b26bb0089372eb5ceddaaf6b0504fa6483152a027930b056de826"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-CORRUPT-HOLD-NONE-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": true,
        "value": "HOLD_NONE"
      },
      "canonicalBytes": "{\"present\":true,\"value\":\"HOLD_NONE\"}",
      "evidenceOutcome": "RESOLVED"
    },
    "expectedMemoryClassification": "CORRUPT",
    "releaseProofStatus": "VALID",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-corrupt-hold-none-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-corrupt-hold-none-001\",\"result\":\"impossible-hold-none-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "3d84ecf676b0a49c3fe839789d1ba2649c3da66c80992692c8961752dd827e43"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-CORRUPT-RELEASE-PENDING-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": true,
        "value": "RELEASE_PENDING_VERIFICATION"
      },
      "canonicalBytes": "{\"present\":true,\"value\":\"RELEASE_PENDING_VERIFICATION\"}",
      "evidenceOutcome": "RESOLVED"
    },
    "expectedMemoryClassification": "CORRUPT",
    "releaseProofStatus": "INVALID",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-corrupt-release-pending-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-corrupt-release-pending-001\",\"result\":\"impossible-release-pending-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "7bafe3b72caaadd4d25c5ac791ee5a72574874c4947a5bbf25c781db364f7f93"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-CORRUPT-HOLD-RELEASED-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": true,
        "value": "HOLD_RELEASED"
      },
      "canonicalBytes": "{\"present\":true,\"value\":\"HOLD_RELEASED\"}",
      "evidenceOutcome": "RESOLVED"
    },
    "expectedMemoryClassification": "CORRUPT",
    "releaseProofStatus": "FORKED",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-corrupt-hold-released-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-corrupt-hold-released-001\",\"result\":\"impossible-hold-released-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "0083c3d8299b05742cf1150af3d842b6a69ed4f1f0ecff3ebdae6661fb9e5531"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  },
  {
    "schema": "artifact-cas-legal-hold-memory-negative-vector.v1",
    "vectorId": "LH-MEMORY-UNKNOWN-001",
    "initialHoldState": "RELEASE_PENDING_VERIFICATION",
    "memoryInput": {
      "taggedState": {
        "present": false
      },
      "canonicalBytes": "{\"present\":false}",
      "evidenceOutcome": "UNRESOLVED"
    },
    "expectedMemoryClassification": "UNKNOWN",
    "releaseProofStatus": "VALID",
    "nowUtcMicros": "1700000000000002",
    "releaseCommitUtcMicros": "1700000000000001",
    "proofArtifacts": [
      {
        "objectRef": "proof-lh-memory-unknown-001",
        "canonicalBytes": "{\"proofId\":\"proof-lh-memory-unknown-001\",\"result\":\"unresolved-memory-precedence\",\"schema\":\"artifact-cas-legal-hold-synthetic-proof.v1\"}",
        "sha256": "fb37f7e4ad2eaf180c79f6365efd676bb926f88859e39a258786e9be4daf8f48"
      }
    ],
    "expected": {
      "holdState": "HOLD_ACTIVE",
      "errorToken": "LEGAL_HOLD_PRIOR_STATE_MEMORY_INVALID",
      "destructionEvaluationAllowed": false,
      "precedenceWinner": "STATE_MEMORY_VALIDATION"
    }
  }
]
```
`holdCheck` outcome enum v1: `NONE_ACTIVE`, `RELEASED_VALID`, `BLOCKED_ACTIVE`, `BLOCKED_REVIEW_OVERDUE`, `SCAN_UNKNOWN`, `SCAN_FAILED`, `HOLD_REGISTRY_FORKED`, `RELEASE_INVALID`. Unknown/failed/forked/invalid semuanya fail-closed. Tidak ada outcome prose lain dan tidak ada lowercase compatibility value pada machine output.

Per-copy propagation object logical `artifact-cas-legal-hold-propagation.v1` schema typed exact:

| Field | Type/rule exact |
|---|---|
| `schema` | const `"artifact-cas-legal-hold-propagation.v1"` |
| `holdId` | lowercase ASCII stable id, required |
| `objectRefs` | array sorted object refs `{schemaName,schemaVersion,objectRef,sha256}`, min length 1 |
| `replicaDomainId`,`copyId` | lowercase ASCII stable ids |
| `locatorDigest` | lowercase hex64 digest of normalized locator; raw optional locator tidak disimpan |
| `mediaState` | enum `ONLINE`, `OFFLINE`, `OFFSITE`, `UNKNOWN` |
| `scanOutcome` | `holdCheck` outcome enum v1 |
| `propagationState` | enum `APPLIED`, `NOT_APPLICABLE`, `UNREACHABLE`, `UNKNOWN`, `FORKED` |
| `notApplicableReason` | enum `NONE`, `COPY_OUTSIDE_HOLD_SCOPE`, `COPY_ALREADY_EVIDENCED_DESTROYED`, `COPY_WORM_NO_DELETE_CAPABILITY`, `DERIVED_TRANSIENT_ALREADY_EXPIRED`; wajib `NONE` kecuali propagationState `NOT_APPLICABLE` |
| `scanStartedUtcMicros`,`scanCompletedUtcMicros` | decimal integer string u64; completed >= started |
| `residualScanDigest` | tagged digest object exact `{"present":false}` atau `{"present":true,"value":"<lowercase hex64>"}`; `{present:false}` hanya sah bila scan incomplete; complete scan wajib present true |
| `evidenceRefs` | array sorted object refs/digests |

Canonicalization/digest propagation proof memakai `kasir-sendiri-canonical-json-sha256-v1` exact dari copy-forward §21.5: key sort UTF-16, duplicate key reject, no trailing newline untuk single object, bigint/integer decimal string, non-finite reject, strings byte-preserving tanpa Unicode normalization; digest adalah lowercase hex sha256 atas canonical bytes. Unknown critical field, duplicate key, missing required field, wrong enum/type, negative/overflow, atau inconsistent `notApplicableReason` membuat object invalid. Known-copy inventory closure: destruction hanya sah bila semua known copies `APPLIED` atau `NOT_APPLICABLE` dengan reason enum sah; `UNREACHABLE`, `UNKNOWN`, `FORKED` mem-block. Offline/offsite media yang belum ter-scan tidak dapat dianggap clean. Scan incomplete tidak pernah diubah menjadi released.

## 11. Chain-of-custody relocation

### 11.1 Floor (EM6 R3-09/§4.1.1, diperluas)

1. Relocation adalah packaging operation eksternal; immutable metadata/content identity tidak berubah.
2. Event canonical append-only: `formatVersion` versioned, sequence monotonic, old/new logical locator, manifest/content hash, whole-payload hash bila ada, artifact chain, actor/reason/timestamp, verification result.
3. Event **bukan trust anchor** dan tidak dapat mengesahkan content mismatch; verification tetap content-hash-only.
4. Sidecar relocation ikut evidence package/backup.

### 11.2 Opsi — unifikasi lintas family

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL1 — satu unified relocation sidecar schema lintas semua family** | F-EM6/F-XM/F-BND/F-PROJ/F-DB/F-TRC/F-OPS memakai satu format `artifact-relocation-event/v1` turunan dari `em6-relocation-event/v1` dengan field family discriminant | Positif: satu parser/verifier; audit trail lintas family coherent; relocation multi-artifact (misalnya pindah volume total) tercatat sekali sebagai satu operation group. Negatif: EM6 sudah frozen pada `em6-relocation-event/v1` — unifikasi berarti versioning document baru + compatibility matrix + golden vectors untuk EM6 (cost amendment nyata); atau dual-write dua format selama transisi yang menambah surface. |
| **O-REL2 — format per family, envelope custody bersama** | EM6 tetap `em6-relocation-event/v1`; family lain format sendiri; satu custody event log operational (governance §8.2 style) menyatukan audit | Positif: tidak ada amendment EM6; setiap family exact terhadap desainnya; custody operational log memang sudah diwajibkan governance untuk copies. Negatif: dua lapis evidence (per-family + operational) harus reconcile; verifier perlu memahami tiap format; drift risk antar format seiring waktu. |

### 11.3 Opsi — approval model relocation

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-REL-A — setiap relocation production artifact memerlukan owner approval tertulis sebelumnya** | Owner sign per relocation event | Positif: custody control maksimum; tidak ada perpindahan diam-diam. Negatif: operasional kaku — relocation teknis darurat (disk penuh, media gagal) tertunda menunggu owner; downtime memanjang tepat saat incident. |
| **O-REL-B — operator boleh relocate dalam approved media set dengan post-facto evidence + owner review berkala** | Owner pre-approves media/locations set; operator bebas di dalam set; event wajib verify pass; review harian/mingguan | Positif: incident response cepat; tetap bounded. Negatif: pre-approved set yang terlalu luas melemahkan custody; memerlukan disiplin review — event yang tidak direview berarti relocation tidak terkonfirmasi; harassment risk pada operator saat incident. |

Evidence wajib apa pun opsinya: relocation events append-only lengkap, verification result per event, reconciliation bahwa artifact chain final tetap valid pada locator baru, dan absence of gaps pada sequence.

## 12. Storage measurement contract

Floor measurement (copy-forward §13.2/§20.12, EM6 disk notes):

1. Estimasi fixture bukan budget. Preflight production/rehearsal wajib measured worst-case: closure inflation, index amplification, WAL peak per wave, temp artifact peak, sparse/compressed behavior, rollback retention. Peak diukur selama rehearsal, bukan final size saja.
2. Formula disk minimum adalah formula authoritative copy-forward §20.12 **verbatim** — contract ini tidak menggantinya dengan formula lebih lemah; ia mengadopsinya sebagai floor dan hanya menambah term artifact-family di atasnya (strict superset):

```text
required_free =
  archive_or_snapshot_bytes
+ target_peak_bytes
+ target_wal_peak_per_wave
+ workspace_peak_bytes_including_indexes_and_wal
+ sqlite_temp_btree_peak
+ evidence_logical_bytes_peak
+ evidence_compressed_or_uncompressed_peak
+ attachment_copy_bytes
+ attachment_temp_rename_peak
+ rollback_retention_or_disposable_copy_bytes
+ filesystem_allocation_granularity_slack
+ safety_margin
```

   dengan safety margin engineering minimum 25% dari subtotal dan hard minimum owner setelah measuring production copy. Term yang sebelumnya hilang dari ringkasan lane ini dan sekarang wajib: `sqlite_temp_btree_peak` (temp b-tree SQLite per phase), `workspace_peak_bytes_including_indexes_and_wal` (bukan workspace bytes polos), `attachment_temp_rename_peak` (temp+rename window attachment copy), `filesystem_allocation_granularity_slack` (cluster/allocation rounding pada filesystem target — byte kecil menjadi cost disk nyata untuk ratusan ribu small files), dan pemisahan `evidence_logical_bytes_peak` vs `evidence_compressed_or_uncompressed_peak` (logical uncompressed size dan compressed size adalah dua angka berbeda yang keduanya dapat menjadi constraint — logical untuk sweep/verification IO, compressed untuk disk).
3. Term tambahan artifact-family/storage-layer di atas floor §20.12 (superset, tidak menggantikan term mana pun):

```text
+ artifact_family_bytes_per_domain[domain]        (F-EM6/F-XM/F-BND/F-DB/F-TRC/F-OPS/F-PROJ logical+compressed terpisah, per independent replica domain/root — bukan satu total global)
+ migration_pair_and_generation_bytes[domain]     (shadow target SQLite + external manifest + journal + quarantine/reseal generations + pre-consumption clones yang memang diretain)
+ custody_evidence_bytes[domain]                  (catalog/transcript/fingerprint/event/verification/owner-decision refs; small files tetap memakai allocation granularity aktual)
+ rehearsal_operational_evidence_bytes[domain]    (WS-04 manifests/measurement/failure/deviation/oracle/custody closure/owner addendum, termasuk zero-row logs canonical)
+ control_export_and_interface_bytes[domain]      (`_cf_*` exports, WS-01 owner-correction artifact, cost-reconstruction proof bila amendment ada; tidak mengasumsikan schema absent)
+ cas_index_refcount_inventory_bytes[domain]      (CAS index/refcount, artifact inventory, relocation/custody journals, verification/deadline evidence; small-file granularity dihitung)
+ quarantine_repair_reseal_headroom[domain]       (ruang untuk copy repair penuh, quarantine preservation, dan reseal generation baru tanpa overwrite/delete final)
+ relocation_temp_bytes_peak[domain]              (verify-before-copy/rename temp window, termasuk detached payload+envelope pair yang masih unresolved upstream)
+ drill_scratch_bytes[domain]                     (restore/rebuild drill pada scratch memerlukan ruang penuh chain restore order section 2.4 item 6 tanpa menyentuh production)
```

3A. Retention projection bukan term tunggal `bytes × durasi`. Ia time-series per `(domain,class,form)`:

```text
retention_projection(domain,class,form,t) =
    initial_bytes(domain,class,form)
  + integral_0..t growth_bytes(domain,class,form,time)
  - scheduled_destroyed_bytes(domain,class,form,time)
```

`scheduled_destroyed_bytes` hanya boleh memakai destruction schedule yang sah terhadap MIN-R/MAX-R/legal-hold precedence; HOLD_ACTIVE tidak mengubah proyeksi menjadi nol, ia memindahkan deletion ke release/review. Capacity bytes, verification IO throughput, dan wall-time feasibility adalah dimensi berbeda dan tidak boleh dijumlahkan. Verification sweep memerlukan IO/wall-time budget terpisah; replication dihitung sebagai required-free pada setiap independent domain, bukan multiplier matematis pada satu root.

4. Failure measurement menghasilkan machine-readable reason: exact path, phase, required/available bytes, filesystem type, missing measurement. Klaim "environment tidak mendukung" tanpa angka ini tidak valid.
5. EM6 row evidence production dapat mencapai orde gigabytes bahkan terkompresi; retention artifact harus eksplisit (EM6 catatan disk besar). Small-file amplification: canonical artifact per slice berjumlah banyak file kecil (inventory/sidecar/manifest/report) — `filesystem_allocation_granularity_slack` tidak boleh dianggap nol pada media non-NTFS dengan cluster besar; diukur pada rehearsal per filesystem.
6. Memory invariant copy-forward §20.12 tetap berlaku untuk engine-side measurement: heap/RSS tidak linear terhadap total rows; complexity matrix per phase (schema inventory, hot seed/key materialization, closure fixpoint, batched copy, attachment copy, verification/hash, evidence compression/write, finalization) adalah bagian dari measurement evidence rehearsal — storage layer tidak mengulang engine measurement, tetapi wajib mengkonsumsi outputnya sebagai input sizing.

Yang ditambahkan kontrak ini sebagai measurement surface untuk XG-16/17/23 (bukan owner-optional, karena tanpanya opsi tidak dapat dipilih dengan data):

| Measurement | Isi exact | Kapan |
|---|---|---|
| per-family byte accounting | bytes per family per run: chunks, sidecars, manifests, workspace, control exports, projection generations, export directories, migration pairs, custody evidence, rehearsal operational evidence | setiap rehearsal run |
| replication byte cost | required/free bytes per independent replica domain sesuai opsi quorum; write amplification media per domain — bukan multiplier sembarang pada satu root | setiap rehearsal |
| verification sweep cost | wall time/IO full-bytes sweep per family pada scale rehearsal; projected ke production scale | rehearsal WS-04 |
| restore/rebuild wall time per tahap | sesuai restore order section 2.4 item 6 | drill |
| growth rate | bytes per hari/minggu untuk families yang tumbuh pasca-cutover (projection generations, audit/export) | rehearsal + post-cutover review |
| per-domain independent replica capacity | required/free bytes per replica domain/root, termasuk small-file granularity dan repair/reseal headroom | preflight + rehearsal |
| custody/F-TRC byte+object-count accounting | catalog/transcript/event/report/verification object counts, bytes, allocation amplification | rehearsal + rotation/compromise drills |
| migration artifact-pair generation accounting | target/manifest/journal/reseal/quarantine generations per run | rehearsal + copy-forward drill |
| verification IO/wall-time feasibility | full-bytes sweep throughput, wall time, overlap dengan operasional; tidak dicampur dengan capacity bytes | rehearsal WS-04 |
| retention projection graph | initial+growth−valid destruction schedule per class/form/hold state | rehearsal + post-cutover review |
| ceiling headroom | free space pada tiap approved root saat peak simulated, dengan margin computation | preflight + rehearsal |

Opsi owner yang bergantung pada measurement (restore window, quorum async deadline, degraded time-box, retention durations) tidak boleh diisi sebelum measurement rehearsal ada — sama dengan pola XG-07/XG-18 bahwa numeric thresholds lahir dari rehearsal, bukan desain.


### 12.1 Measurement algebra non-rekursif dan golden numeric vector R3

Semua ukuran byte adalah unsigned integer byte; machine serialization memakai decimal string u64. `growth_bytes` dinyatakan sebagai rate eksplisit `bytes_per_day` untuk proyeksi; konversi hari memakai integer exact, tidak floating point.

Untuk setiap independent replica/storage domain `d` yang menjalankan role `r`:

```text
domain_required_free[d] =
    copyforward_operational_required_free[d,r]
  + artifact_physical_copy_bytes[d]
  + migration_pair_generation_bytes[d]
  + custody_evidence_bytes[d]
  + rehearsal_evidence_bytes[d]
  + control_interface_bytes[d]
  + cas_index_refcount_inventory_bytes[d]
  + quarantine_repair_reseal_headroom_bytes[d]
  + relocation_temp_bytes[d]
  + drill_scratch_bytes[d]

program_required_free_bytes = sum_d domain_required_free[d]
program_worst_single_domain_required_free = max_d domain_required_free[d]
```

Tidak ada term `replication_independent_domain_required_free[d]` di dalam `domain_required_free[d]`; itu ditarik karena rekursif. Replication dihitung hanya sebagai `artifact_physical_copy_bytes[d]`, yaitu bytes untuk copy yang benar-benar physically present/akan ditulis pada domain itu. Rules anti-double-count exact:

1. logical artifact dihitung sekali per physical copy/domain; multiplier tidak diterapkan pada satu root;
2. `copyforward_operational_required_free` hanya dimasukkan pada domain yang menjalankan operasi copy-forward/restore engine; replica-only passive domain memakai `"0"` untuk term itu;
3. source bytes read-only yang hanya dibaca streaming tidak menjadi free requirement kecuali staging/scratch copy physically dibuat;
4. gzip/transport compressed bytes dan logical uncompressed bytes tidak pernah dijumlahkan sebagai artifact yang sama; bila keduanya physically disimpan, keduanya dicatat sebagai forms berbeda dengan content binding;
5. headroom/quarantine/relocation/drill scratch dihitung per domain tempat operasi terjadi; tidak dipindahkan antar-domain;
6. wall time dan verification IO adalah metric terpisah, tidak dikonversi ke bytes atau dijumlahkan ke capacity.

Worked golden vector v1 (fixture, bukan owner value): domain `d1` menjalankan engine+replica, domain `d2` passive replica.

| term bytes | d1 | d2 |
|---|---:|---:|
| copyforward_operational_required_free | `"1000"` | `"0"` |
| artifact_physical_copy_bytes | `"2000"` | `"2000"` |
| migration_pair_generation_bytes | `"500"` | `"0"` |
| custody_evidence_bytes | `"10"` | `"10"` |
| rehearsal_evidence_bytes | `"20"` | `"0"` |
| control_interface_bytes | `"30"` | `"0"` |
| cas_index_refcount_inventory_bytes | `"40"` | `"40"` |
| quarantine_repair_reseal_headroom_bytes | `"100"` | `"100"` |
| relocation_temp_bytes | `"50"` | `"50"` |
| drill_scratch_bytes | `"300"` | `"0"` |
| **domain_required_free** | **"4050"** | **"2200"** |

Expected exact: `program_required_free_bytes="6250"`; `program_worst_single_domain_required_free="4050"`. Validator yang menghasilkan angka lain untuk input ini invalid. Measurement table tetap membedakan `owner-input-required`, `fixture-output`, dan `post-implementation-evidence`; golden vector ini tidak mengisi capacity production.

Negative validator vector NV-MEAS-001: bila input/evaluator memuat field atau term `replication_independent_domain_required_free[d]`, formula recursive lama, atau menjumlahkan required-free domain lain ke dalam `domain_required_free[d]`, validator wajib menolak dengan exact error `MEASUREMENT_FORMULA_RECURSIVE_TERM_REJECTED` dan tidak menghasilkan numeric capacity output. Section 12.1 menggantikan seluruh additive interpretation section 12 untuk measurement machine; section 12 yang tersisa hanya inventory term, bukan license menghidupkan term recursive yang sudah dihapus.

## 13. Cleanup evidence contract

Floor (copy-forward §15.3, EM6 R3-02/R3-10):

1. Export `_cf_session`/`_cf_copy_unit`/`_cf_batch`/`_cf_final_gate` ke evidence sebelum `_cf_*` cleanup; cleanup sebelum verified export menginvalidasi seal.
2. Workspace/temp yang tidak masuk retention dibersihkan hanya setelah evidence final verified; tidak ada auto-delete; failure evidence immutable tidak pernah di-cleanup otomatis.
3. Archive read-only tidak pernah dihapus.
4. Residual scan pada root yang dideklarasikan setelah destruction/cleanup (governance §11.2.7).

**Dependency unresolved yang mengikat seluruh section ini (ADV-14/C-16 — tidak boleh diperlakukan settled):** faithfulness export tidak dapat dibuktikan pasca-drop dalam contract current karena pre-drop canonical streaming digest per control table + combined control-plane digest belum ada sebagai artifact yang di-journal, dan recovery semantics drop contradictory (point-of-no-resume vs rehydratable). Konsekuensi exact untuk cleanup:

1. Field `preCleanupVerification` pada cleanup evidence **tidak dapat** berisi "proof export faithful" — ia hanya dapat berisi digest export bytes dan digest verification-yang-ada; cleanup evidence wajib membawa dependency marker exact `controlExportFaithfulness: "UNRESOLVED-ADV14"` untuk object class `_cf_*` sampai amendment upstream menutupnya; token resolved masa depan hanya sah lewat schema amendment versioned, bukan naming informal.
2. Drop `_cf_*` tidak boleh diajukan sebagai auditable-final dalam drill/acceptance evidence; ia operational necessity dengan accepted-risk yang belum tertutup.
3. Retention export bytes (section 10 class F-BND/control export) tetap wajib — tetapi retention sempurna tidak menambah kepercayaan terhadap faithfulness; ia hanya mempertahankan apa yang ada.
4. Bila amendment upstream mengubah drop/recovery semantics, cleanup contract untuk class ini berubah mengikuti amendment — bukan lewat owner storage decision.

### 13.1 `controlExportFaithfulness` field contract exact

`controlExportFaithfulness` adalah field evidence/storage-facing tertutup, bukan prose marker optional:

1. **Serialization name exact:** `controlExportFaithfulness` (case-sensitive). Misspelling, absent field, null, atau unknown token membuat evidence row invalid/incomplete untuk object yang required-on.
2. **Required-on:** artifact inventory rows, verification evidence, replication status, restore/drill artifacts, relocation/cleanup evidence, backup/operational manifest refs, WS-04 run/manifest/deviation/failure refs, owner packet addendum refs, dan closure attestation refs **yang menyentuh atau bergantung pada** `_cf_session`, `_cf_copy_unit`, `_cf_batch`, `_cf_final_gate`, combined `_cf_*` control export, atau recovery/drop semantics-nya. Required-on juga berlaku bagi evidence yang mengklaim cleanup/drop telah auditable-final.
3. **Closed enum v1:** satu-satunya token legal saat ini adalah `"UNRESOLVED-ADV14"`. Tidak ada token `"RESOLVED"` yang boleh diinventarisasi lane ini. Resolution hanya sah melalui amendment upstream versioned yang mendefinisikan token/schema baru; validator lama harus tetap menolak token unknown, bukan menebak.
4. **Claim-level semantics:** storage dapat membuktikan `bytesVerified=true` dan `hashBound=true` untuk export bytes; ia **tidak** dapat membuktikan `exportFaithfulnessProven=true` atau `dropRecoverySemanticsResolved=true` pada contract current. Nilai tersebut tidak boleh dilaporkan sebagai boolean true dalam bentuk apa pun sampai ADV-13/ADV-14/C-16 ditutup authoritative.
5. **Fail-closed behavior:** evidence yang memerlukan field ini tetapi missing/unknown/typo tidak menjadi warning; ia evidence-incomplete/fail-closed. Cleanup sebelum export verified tetap menginvalidasi seal. Drop `_cf_*` tidak boleh diajukan sebagai auditable-final.
6. **Schema-owner boundary:** lane storage mendefinisikan propagation/rejection obligation di sini, tetapi tidak menyelesaikan semantic export/recovery upstream. ADV-13/ADV-14/C-16 tetap hard dependency section 15.


Kontrak cleanup evidence minimum yang berlaku untuk semua family (bukan owner-optional):

| Field | Isi exact |
|---|---|
| `cleanupId` / scope refs | ID event + daftar exact object/copy/root yang dibersihkan (content refs, bukan hanya path) |
| `authorizedBy` / `ownerDecisionRef` | persetujuan owner/operator sesuai class |
| `preCleanupVerification` | bukti export/verification final yang menjadi precondition (digests) |
| `retentionClassCheck` | pembuktian object tidak termasuk class yang dilarang cleanup (archive read-only, trust anchors dalam retention window) |
| `environment` / `dataClass` / `artifactPurpose` | triplet WS-04 exact; missing/invalid => evidence invalid |
| `controlExportFaithfulness` | wajib `"UNRESOLVED-ADV14"` untuk object/evidence `_cf_*` sesuai section 13.1; unknown/missing fail-closed |
| `holdCheck` | scan legal/incident hold: refs, outcome enum v1 (`NONE_ACTIVE`/`RELEASED_VALID`/`BLOCKED_ACTIVE`/`BLOCKED_REVIEW_OVERDUE`/`SCAN_UNKNOWN`/`SCAN_FAILED`/`HOLD_REGISTRY_FORKED`/`RELEASE_INVALID`), verifier identity, timestamp decimal string u64, propagation refs |
| `dependencyGraphCheck` | refs composite/rebuild dependencies section 10.2A yang membuktikan cleanup aman, atau outcome no-cleanup |
| `replicationStateRefs` | copy/domain/quorum/composite state sebelum cleanup sehingga independence tidak diam-diam rusak |
| `method` / `toolVersion` | cara persis |
| `residualScanSummary` | hasil scan tanpa raw data |
| `exceptions` / witness | unresolved items dan witness bila critical |

| Opsi | Arti exact | Consequence exact |
|---|---|---|
| **O-CLN1 — cleanup manual saja dengan checklist** | Tidak ada otomasi; setiap cleanup event manual ter-evidence | Positif: tidak ada automation bug yang menghapus evidence; sesuai posture EM6/copy-forward saat ini. Negatif: beban operator permanen; retention deadlines dapat terlewat tanpa enforcement — artifact/copy hidup lebih lama dari policy (risiko data-protection); bergantung disiplin manusia. |
| **O-CLN2 — automated retention sweep dry-run default + owner/operator `--execute`** (pola backup retention existing) | Tool mengenumerasi candidates berdasarkan inventory/retention decision; dry-run review wajib; execute hanya dengan approval eksplisit; revalidation sebelum prune | Positif: retention policy benar-benar enforced; precedented pada backup retention (7 daily + 4 weekly + 12 monthly, floor 48 jam); audit trail konsisten. Negatif: memerlukan implementation baru dengan negative tests ketat (wrong object, wrong family, trust-anchor protection); bug sweep adalah destructive incident — blast radius besar bila salah; scope awal harus kecil dan terbukti sebelum diperluas. |


### 13.2 Required-on propagation matrix dan conditional upstream disposition R3

`controlExportFaithfulness` tetap singleton unresolved sampai ADV-13/ADV-14/C-16 amendment authoritative + validator/golden vector. Registry R5 yang mendaftarkan `copyforward-control-export.v1`/`copyforward-control-plane-predrop-digest.v1` hanya candidate coordinate, bukan semantic closure. Required-on matrix exact:

| Evidence/object type | Required? | Rule exact |
|---|---|---|
| cleanup/destruction evidence that references `_cf_*` bytes/export/control-plane digest | yes | missing/null/unknown/typo => evidence incomplete fail-closed |
| replication composite evidence for control export artifacts | yes | blocker `CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED` wajib ada sampai upstream closure |
| restore drill involving control export | yes | drill PASS tidak boleh menyatakan export faithful/drop recovery closed |
| custody event/verification report untuk control export artifact | yes saat schema upstream mengizinkan extension/machine field; otherwise external companion evidence wajib | custody validity bytes tidak mengubah faithfulness |
| generic artifact dengan no `_cf_*` dependency | no | field boleh absent only when dependency proof demonstrates not applicable |
| owner packet/closure support referencing migration closure | yes | unresolved marker wajib terlihat; tidak boleh terselesaikan oleh prose “exported” |

Serialization tetap section 13.1: field string exact satu-satunya nilai legal v1 `"UNRESOLVED-ADV14"`. Nilai baru hanya sah melalui schema version baru setelah upstream resolution authoritative; compatibility reader v1 wajib fail-closed pada nilai lain.

## 14. Owner routing canonical — owner-packet R4

**Routing canonical untuk keputusan XG-16/XG-17/XG-23 adalah entries pada `docs/reviews/owner-packet-r4-2026-12.md`.** Packet itu menyatakan eksplisit: "Worksheet ini menggantikan worksheet D1–D6 lama untuk migration. Jangan mengisi worksheet lama sebagai ratification R4." Konsekuensinya:

1. Worksheet legacy `docs/ops/owner-decision-worksheet-2026-12.md` (D1–D6) **bukan** ratification path untuk gate-gate ini; tidak ada entry baru yang perlu ditambahkan di sana.
2. Revisi awal contract ini pernah mengusulkan entries "D7/D7a/D8/D9/D9a" pada worksheet legacy — **usulan itu ditarik**. Label-label itu, bila masih muncul pada dokumen/thread lama, hanya boleh dibaca sebagai **historical alias non-canonical** untuk entries XG-16/XG-17/XG-23 pada owner-packet R4; ia bukan worksheet terpisah dan tidak boleh diisi sebagai ratification.
3. Kontrak ini tidak mengedit owner-packet R4 (di luar scope lane). R4 sudah memuat entries XG-16/XG-17/XG-23 lengkap dengan pilihan A/B/C, evidence required, isian owner, dan paraf. Peran contract ini adalah **decision-support reference**: detail sub-opsi dan consequence exact yang owner baca saat mengisi isian free-text R4.

### 14.1 Mapping contract section → canonical R4 entries

| Contract section | Canonical R4 entry | Isian owner exact pada R4 | Peran sub-opsi contract ini |
|---|---|---|---|
| 3 (root layout/drive/long-path/filesystem) | **XG-16** | pilihan `A/B/C`; `Approved roots exact: ____`; `Path ceiling owner: ____` | O16-A/O16-B/O16-C/O16-D adalah detail konfigurasi **di dalam** pilihan A R4 (approve exact roots + ceiling). Pilihan B R4 berarti kembali ke desain (amendment), pilihan C berarti storage tidak sah — keduanya di luar jangkauan sub-opsi contract ini |
| 4 (bentuk CAS store) | **XG-16** (detail implementation dalam evidence/catatan) | bagian dari approved roots/catatan/evidence refs | O-CAS1/2/3 — dengan catatan cost amendment exact section 4.2: memilih O-CAS1/2 untuk EM6 adalah amendment desain EM6, bukan pilihan storage bebas |
| 10 (retention/encryption/destruction) | **XG-17** | pilihan `A/B/C`; `Matrix/ringkasan policy owner: ____` | O17-A1/A2 memetakan langsung ke pilihan A/B R4 (satu global vs per-family); matrix dua sumbu section 10.2 adalah struktur exact yang harus diisi pada ringkasan policy; O17-B1/B2 encryption depth; destruction method mapping per media class |
| 5–9 (quorum/degraded/verification/restore window/drills) | **XG-23** | pilihan `A/B/C`; `restoreWindowMinutes owner: ____`; `verification interval owner: ____` | O23-A (independence/replica count), O23-W (write model — dengan semantik degraded-seal section 5.2a), O23-B (degraded policy), O23-C (interval/depth), O23-D (window classes), O23-E (drill cadence) adalah detail di dalam pilihan A R4; pilihan B R4 = amendment upstream; pilihan C = federation/bridge tidak GO |
| 11/13 (relocation/cleanup authority) | **XG-06** untuk scope EM6 chain-of-custody/cleanup; **XG-17** untuk scope copy/evidence destruction | isian XG-06 (`Retention workspace/archive/evidence owner`, `cleanup boleh terjadi`); isian XG-17 | O-REL-A/B dan O-CLN1/2 adalah decision-support detail. Contract ini tidak mengambil ownership XG-06 — ia hanya menyediakan opsi; ratifikasi tetap pada entry R4 masing-masing |

### 14.2 Aturan pengisian yang berlaku pada R4 entries

1. Angka numeric (`restoreWindowMinutes`, replication lag deadline, degraded time-box, retention MIN-R/MAX-R durations) hanya boleh diisi setelah measurement rehearsal production-copy ada. R4 tidak memuat kolom measurement ref per angka — evidence refs pada isian owner harus menunjuk measurement rehearsal; lane verification berikutnya wajib menolak angka tanpa ref itu (pola XG-07/XG-18).
2. Setiap keputusan dicatat dengan digest opsi dan masuk `ownerDecisionRefs[]` pada boundary manifest sebelum production signing, mengikuti pola OG-FB-01 evidence exact.
3. Rekomendasi desain pada R4 bersifat non-binding; consequence exact untuk tiap sub-opsi ada pada contract ini — owner tidak boleh diarahkan memilih tanpa membaca consequence column yang relevan.
4. Mekanik paraf/witness/decision-ref/tanggal mengikuti struktur R4 apa adanya; tidak ada private key/secret/path internal operator-facing pada isian.
5. Bila owner memilih opsi yang menyiratkan schema/versioning change (O-CAS1/2 untuk EM6, O-REL1 unified relocation format), ratification R4 **tidak cukup** — amendment lane upstream dengan versioning document + golden vectors wajib sebelum implementation, dan isian R4 harus mencatat dependency itu pada kolom catatan.

## 15. Hard-dependency STOP matrix

Matrix ini adalah fail-closed dispatch/acceptance boundary. Ia membedakan pekerjaan fixture generik yang masih boleh dipersiapkan dari artifact-specific schema/inventory/enforcement, storage drill semantic, WS-04 rehearsal, production signing, dan production GO yang harus STOP. “Blocked” bukan prose residual; final lane report wajib menyalin status dependency ini exact.

| Dependency ID | Authoritative artifact/amendment required | Blocks storage-schema implementation | Blocks semantic storage drill | Blocks WS-04 rehearsal | Blocks production signing | Blocks production GO | Current status | Permissible temporary fixture scope | Exact STOP output |
|---|---|---|---|---|---|---|---|---|---|
| DEP-REG-01 / ADV-05/06 | ratified `crossdesign-artifact-registry` machine artifact + closure matrix ADV/XG, schema versions, producer/consumer, digest, invalidation edges, retention/dependency-order dimensions | yes untuk artifact-specific rows absent/partial/blocked | yes untuk semantic/oracle drills | yes | yes | yes | candidate R5 exists but non-authoritative/pre-review/upstream-moving; artifact-CAS family deferred-out-of-scope; R2/R3 digest movement triggers refresh requirement | generic CAS primitives + synthetic fixture inventory only | `STOP_CROSSDESIGN_REGISTRY_NOT_RATIFIED_OR_STALE` |
| DEP-ENV-01 | `artifact-envelope-transport.v1`: payload disposition, byte-count/digest, detached pairing, publish/recovery matrix | yes untuk detached artifact-specific envelopes | yes untuk detached tamper/relocation oracle | yes | yes | yes | design amendment candidate `dep-env-01-artifact-envelope-transport-v1-2026-12.md` satisfiable-at-design-level; STOP active pending owner registry ratification/runtime proof | embedded synthetic fixture only | `STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT` |
| DEP-TAX-01 | canonical environment/dataClass/copyRole/mutationOverlay mapping registry | partial: triplet dapat enforced; copyRole/mutationOverlay artifact-specific blocked | yes untuk controlled-clone substitution oracle | yes | yes | yes | design amendment candidate `dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md` satisfiable-at-design-level; STOP active pending owner registry ratification/runtime proof | triplet negative tests on synthetic fixtures | `STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING` |
| DEP-ADV11-01 / ADV-11 | EM6 boundary-awareness amendment/owner-frozen binding | yes untuk EM6 boundary-dependent artifact enforcement | yes | yes (R6) | yes | yes | owner mode decision absent; binding amendment candidate `dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md` exists; STOP active | generic hash/relocation fixture only | `STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT` |
| DEP-ADV12-01 / ADV-12 | `movement-cost-reconstruction-proof.v1` schema/algorithm/digest chain + WS-01→WS-03 interface | yes untuk cost-proof artifact schema/inventory | yes untuk baseline/cost proof drill | yes (R3) | yes | yes | design amendment candidate `dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md` satisfiable-at-design-level; STOP active pending ratification/runtime proof | WS-01 artifact fixture byte/hash validation only, no baseline proof claim | `STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT` |
| DEP-ADV1314-01 / ADV-13/14/C-16 | `_cf_session` faithful export amendment: pre-drop canonical streaming digests, combined control-plane digest, recovery/drop semantics, `_cf_session` binding | yes untuk `_cf_*` control export artifact-specific implementation | yes | yes | yes | yes | design amendment candidate `dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md` satisfiable-at-design-level; `controlExportFaithfulness` tetap `UNRESOLVED-ADV14`; STOP active | export byte/hash preservation fixture only, no faithfulness claim | `STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED` |
| DEP-ADV15-01 / ADV-15 | canonical `exactGenesisDigest` / `migrationArtifactSha256` registry invariant and exact-lineage binding | yes untuk lineage/genesis artifact enforcement | yes untuk first-write continuity oracle | yes (R7) | yes | yes | design amendment candidate `dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md` satisfiable-at-design-level; STOP active pending ratification/runtime proof | synthetic lineage fixtures only | `STOP_ADV15_GENESIS_DIGEST_BINDING_ABSENT` |
| DEP-ADV17-01 / ADV-17 | route-constraint proof artifact/validator | yes untuk route-constraint artifact storage enforcement | yes untuk bridge/router oracle drill | yes (R7) | yes | yes | design amendment candidate `dep-adv17-01-report-constraint-proof-v1-2026-12.md` satisfiable-at-design-level; STOP active pending ratification/runtime proof | generic evidence fixture only | `STOP_ADV17_ROUTE_CONSTRAINT_PROOF_ABSENT` |
| DEP-ADV19-01 / ADV-19 | canonical movement ordering/ordinal family amendment + proof artifacts | yes untuk ordering artifact enforcement | yes untuk baseline/copy/reconcile oracle | yes (R3/R5) | yes | yes | design amendment candidate `dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md` satisfiable-at-design-level; STOP active pending ratification/runtime proof | synthetic ordering fixtures only | `STOP_ADV19_MOVEMENT_ORDERING_UNRESOLVED` |
| DEP-XG25-01 | XG-25 owner custody decisions/packet + Lane-25 R2-B10 executable hard-gate/verifier/vectors; R2-B01..R2-B09 satisfied hanya pada docs-contract trust round-15 READY-INTEGRATE | yes untuk trust-custody semantic enforcement | yes untuk custody negative oracle | yes | yes | yes | owner gate open; trust round-15 docs-contract READY-INTEGRATE; R2-B10 executable machine hard gate tetap open | retain/replicate public custody fixture bytes dengan dual-identity seam binding; no production verification claim | `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT` |
| DEP-EM7P-01 | EM7+ proposal ratification untuk rows `proposal-pending-ratification` (stage workspace/scale measurement/audit chain artifacts) | yes untuk proposal artifact classes | yes | yes bila phase memakai class itu | yes | yes | proposal-pending-ratification | existing EM6 fixture classes only | `STOP_EM7PLUS_PROPOSAL_UNRATIFIED` |
| DEP-XM-ANCHOR-01 | authoritative schema/validator for `xm-anchor-binding-manifest` required by section 1.4 | yes untuk F-XM composite enforcement | yes untuk composite loss drill pass/fail final | yes untuk composite readiness evidence | yes | yes | design floor chosen here, exact schema upstream absent | report `bytesAvailable` on synthetic package only | `STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT` |
| DEP-CONSUME-01 | exact consumption marker/binding schema + final migration transaction atomicity amendment | yes untuk artifact-pair consumption enforcement | yes untuk activation/consumption oracle | yes | yes | yes | absent-pending-amendment row 37 | seal/no-consume fixture lifecycle only | `STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT` |
| DEP-WS04-01 | WS-04 adversarial B1–B10 corrections + canonical machine schemas/golden vectors for WS-04 evidence | yes untuk WS-04 artifact-specific inventory/enforcement | yes untuk rehearsal evidence drills | yes | yes | yes | NEEDS-CHANGES/NOT_DISPATCHABLE | schema-less synthetic storage fixtures only | `STOP_WS04_CONTRACT_NOT_DISPATCHABLE` |
| DEP-OWNER-XG-01 | owner-packet R4 XG-16/XG-17/XG-23 decisions + measurement refs for numeric values | yes untuk production-shaped final config | no untuk generic synthetic drill, yes untuk production-shaped acceptance drill | yes untuk numeric admission bila required | yes | yes | owner-open/unfilled; no number chosen in this lane | ownerless fixture defaults clearly labeled `contract-fixture` only | `STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT` |

Aturan scope:

1. Generic primitives (hashing, immutable temp/fsync/rename, synthetic inventory rows, synthetic replication simulation) dapat diuji sebagai `environment=fixture,dataClass=synthetic,artifactPurpose=contract-fixture`. Output semacam itu bukan rehearsal evidence, production evidence, readiness evidence, ataupun production signing input.
2. Artifact-specific schema/inventory/enforcement untuk dependency rows di atas STOP sampai authoritative binding ada. “Sudah ada bytes” atau “hash cocok” tidak menutup dependency.
3. Final report lane implementation/review berikutnya wajib mempunyai tabel dependency copy exact dengan status `CLOSED`/`STILL_BLOCKED`; tidak boleh hanya menulis residual umum.



### 15.1 Dependency-status dan STOP artifact machine-readable R4

Matrix section 15 adalah human-readable coordination table. Gate dispatch implementation wajib membaca artifact logical `artifact-cas-dependency-status.v1` yang **computable sebelum dispatch**. Lane docs-only ini tidak mengimplementasikan artifact runtime, tetapi section ini memberikan data model strict, canonical closure digest algorithm, applicability matrix, validation rules, dan embedded golden pre-dispatch object yang semuanya `STILL_BLOCKED`. Karena itu evaluator independent dapat menghitung ulang digest sekarang tanpa menebak representation.

#### A. Tagged presence dan common types exact

1. Tagged commit/decoration representation adalah object exact `{"present":false}` atau `{"present":true,"value":"<lowercase hex sha1 40 chars>"}`. Field selalu present; tidak ada null, omitted ambiguous field, empty string, atau prose seperti “or absent”.
2. Object ref canonical adalah object exact `{"schemaName":"<string>","schemaVersion":"<string>","objectRef":"<string>","sha256":"<lowercase hex64>"}`; array object refs disortir lexicographically by `(schemaName,schemaVersion,objectRef,sha256)` dan duplicate exact row invalid.
3. Decimal integer string u64 memakai canonical decimal ASCII tanpa sign dan tanpa leading zero kecuali `"0"`.
4. Lowercase hex digest wajib exact length; uppercase/mixed case invalid.
5. Canonical serialization untuk artifact exchange/digest memakai `kasir-sendiri-canonical-json-sha256-v1` exact dari copy-forward §21.5: key sort UTF-16, duplicate key reject, no trailing newline untuk single object, bigint/integer decimal string, non-finite reject, strings byte-preserving tanpa Unicode normalization. Pretty JSON embedded di section G adalah human-readable representation dari logical object yang sama; validator wajib parse lalu re-canonicalize, bukan mendigest whitespace markdown.
6. Unknown critical field, missing required field, wrong type, wrong enum, duplicate object key, duplicate dependency id, unsorted required array, atau negative/overflow integer membuat artifact invalid. Artifact invalid tidak pernah menghasilkan `CLOSED`.

#### B. Dependency-status object schema strict

| Field | Type/rule exact |
|---|---|
| `schema` | string const `"artifact-cas-dependency-status.v1"` |
| `statusSchemaVersion` | decimal string const `"1"` |
| `generatedAtUtcMicros` | decimal integer string u64; `"0"` hanya reserved untuk embedded documentation golden vector, artifact runtime wajib real evaluation timestamp |
| `evaluatedCommit` | tagged commit object exact |
| `evaluatedIntegrationCommit` | tagged commit object exact |
| `registryReference` | object exact dengan fields `path` string, `gitObject` lowercase sha1 hex40, `blobSha256` lowercase hex64, `authorityState` enum `RATIFIED_AUTHORITATIVE`, `AMENDMENT_CANDIDATE_NON_AUTHORITATIVE`, `ABSENT`, `SUPERSEDED_OR_REJECTED`; tidak ada revision/commit duplicate representation |
| `dependencies` | array dependency entries sorted lexicographically by `dependencyId` |
| `transitiveClosureDigest` | lowercase hex64 computed exactly oleh algorithm section C |
| `overallFixtureOutput` | object `artifact-cas-fixture-output.v1` strict di section F |

Dependency entry fields exact, semuanya required:

| Field | Type/rule exact |
|---|---|
| `dependencyId` | stable lowercase/uppercase token exact dari section 15 |
| `sourceFindings[]` | sorted unique finding ids |
| `requiredArtifactKinds[]` | sorted unique enum `AMENDMENT_OR_RATIFIED_SCHEMA`, `OWNER_DECISION_RECORD`, `MEASUREMENT_EVIDENCE`, `VALIDATOR_ARTIFACT`, `GOLDEN_VECTOR_ARTIFACT`, `INDEPENDENT_REVIEW_ACCEPTANCE` |
| `directDependencyIds[]` | sorted unique **DEP-only** dependency object ids; setiap id harus ada sebagai entry pada object yang sama |
| `transitiveDependencyIds[]` | sorted unique **DEP-only** transitive dependency object ids; setiap id harus ada sebagai entry pada object yang sama; non-`DEP-*` dilarang di closure fields |
| `upstreamRequirementIds[]` | sorted unique upstream evidence/provenance ids seperti `ADV-*`, `WS04-B*`, `XG-*`, `C-*`; opaque provenance, bukan closure node, dan tidak boleh memakai range shorthand |
| `upstreamProofCoverage[]` | array sorted by `requirementId`; setiap entry object exact `{requirementId,coverageStatus,proofArtifactRef}`; `coverageStatus` enum `SATISFIED`, `BLOCKED`, `NOT_APPLICABLE`; `proofArtifactRef` tagged object-ref exact `{"present":false}` atau `{"present":true,"value":{"schemaName","schemaVersion","objectRef","sha256"}}`; `SATISFIED` wajib present true, selain itu present false; setiap `upstreamRequirementIds[]` entry wajib covered exactly once |
| `status` | closed status enum v1 di bawah |
| `proofKinds[]` | sorted unique closed proofKind enum di bawah; `NONE` hanya boleh menjadi satu-satunya entry dan berarti belum ada proof |
| `proofArtifacts[]` | array object refs; cardinality mengikuti closure rules section D |
| `ownerDecisionRefs[]` | array object refs |
| `validatorRefs[]` | array object refs |
| `goldenVectorRefs[]` | array object refs |
| `measurementEvidenceRefs[]` | array object refs |
| `independentAcceptanceRefs[]` | array object refs |
| `acceptanceRequirements` | object exact booleans `ownerDecisionRequired`, `measurementRequired`, `validatorRequired`, `goldenVectorRequired`, `independentAcceptanceRequired`; machine field ini menentukan gate mana yang wajib, bukan prose “bila diminta” |
| `blockingActivities[]` | sorted unique closed activity enum: `ARTIFACT_SPECIFIC_IMPLEMENTATION`, `SEMANTIC_STORAGE_DRILL`, `WS04_REHEARSAL`, `PRODUCTION_SHAPED_ACCEPTANCE`, `NUMERIC_OWNER_CONFIGURATION`, `PRODUCTION_SIGNING`, `PRODUCTION_GO`, `GENERIC_FIXTURE_PREPARATION` |
| `exactStopToken` | const `"NONE"` atau one STOP token exact section 15; `"NONE"` wajib exactly bila `finalReportStatus="CLOSED"`; row `STILL_BLOCKED` wajib memakai STOP token exact, bukan `"NONE"` atau synthetic token lain |
| `finalReportStatus` | enum `CLOSED`, `STILL_BLOCKED` computed oleh section D |

Closed status enum v1: `CLOSED_MACHINE_EXACT`, `CORRECT_STORAGE_FLOOR_ONLY`, `CONDITIONAL_DEFERRED_UPSTREAM_MOVING`, `HONESTLY_BLOCKED_UPSTREAM`, `OWNER_DECISION_ABSENT`, `MEASUREMENT_EVIDENCE_ABSENT`, `SCHEMA_OR_VALIDATOR_ABSENT`, `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE`, `NOT_APPLICABLE`. Closed proofKind enum: `RATIFIED_AMENDMENT`, `DESIGN_AMENDMENT_CANDIDATE`, `OWNER_DECISION_RECORD`, `VALIDATOR_PASS_ARTIFACT`, `GOLDEN_VECTOR_PASS_ARTIFACT`, `MEASUREMENT_EVIDENCE_ARTIFACT`, `INDEPENDENT_REVIEW_ACCEPTANCE`, `ABSENCE_PROOF`, `NONE`. `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE` means a byte-exact design amendment candidate exists and the dependency is satisfiable at design level; it is never a closure status and always computes `STILL_BLOCKED` until owner-ratified registry/schema plus required runtime evidence exist. `DESIGN_AMENDMENT_CANDIDATE` proof refs use `schemaName="cross-design-amendment-document"`, `schemaVersion="crossdesign-amendment-r1"`, exact amendment path, and sha256 over committed git blob bytes; they are candidate provenance only, never `RATIFIED_AMENDMENT`. `proofKinds` array sorted unique; non-empty proof evidence harus konsisten dengan kinds yang dideklarasikan.

#### C. Canonical transitive closure digest algorithm exact

Input digest **bukan** digest JSON pretty-print. Ia adalah sha256 atas byte sequence UTF-8 berikut, dengan `
` terminator pada setiap line termasuk line terakhir:

```text
artifact-cas-dependency-closure/v1

for each dependency entry sorted byte-lexicographically by dependencyId:
  dependencyId

  status

  directDependencyIds sorted byte-lexicographically, joined by ASCII comma with no spaces

  transitiveDependencyIds sorted byte-lexicographically, joined by ASCII comma with no spaces

```

Byte-layout normative exact: pseudocode di atas adalah grammar, bukan literal whitespace document. Output byte sequence adalah concatenation field-per-line **tanpa blank separator lines**. Header line exactly `artifact-cas-dependency-closure/v1
`. Untuk setiap entry, emit exactly four lines dalam order `dependencyId`, `status`, `directDependencyIds`, `transitiveDependencyIds`, masing-masing terminated by one LF byte `0x0a`. Empty array adalah zero-length field yang tetap menghasilkan LF terminator-nya; tidak ada CRLF, spaces, indentation, entry separator, blank line, atau trailing byte setelah final LF. Sorting memakai byte-lexicographic UTF-8/ASCII order. Final newline selalu ada. Negative vectors: layout dengan blank lines visual pseudocode menghasilkan digest salah `9b7585ef85cd430e10c3ed19fe1bfb0bf003eefdf2ad338f5e8bf5fd6840d6c3` dan harus rejected/mismatch; missing final LF, CRLF, leading/trailing spaces, unsorted entries, uppercase hex, atau duplicate keys invalid sebelum digest comparison.

Canonical object digest tidak ditambahkan sebagai self-referential field pada `artifact-cas-dependency-status.v1`; digest object runtime adalah digest canonical bytes artifact yang disimpan pada envelope/objectRef storage, bukan field dalam object itu sendiri. Embedded documentation vector hanya membuktikan closure digest, bukan artifact storage digest.

R5/R6/R7 validation-vector foundation exact. Canonical valid input `C` adalah byte sequence yang dibangkitkan strictly oleh byte grammar di atas dari embedded dependency object section G; expected digest `C` adalah embedded `transitiveClosureDigest`. Record decomposition exact: `C = H || R1 || R2 || ... || R15`, di mana `H` adalah header line termasuk LF dan setiap `Rn` adalah exactly four LF-terminated lines untuk satu dependency entry sorted canonical. Negative input didefinisikan sebagai byte mutation exact berikut, bukan prose layout:

| vector | exact mutation dari `C` | expected result |
|---|---|---|
| `ND-DIG-BLANK-001` | concat(`H`, one LF, `R1`, ..., `R15`) (insert one LF immediately after header) | sha256 `f7ac50bf649a4d75b9e0a149e25f5dd21642534499820cd254b5b23fd133949a` (length `734`), must mismatch valid digest |
| `ND-DIG-NOFINALNL-001` | remove exactly the final LF byte dari `C` | sha256 `30344cc3bebc0dcdc483aeefbce830d115a57996ed9a2050255ff5bcfc48410f` (length `732`), must mismatch valid digest |
| `ND-DIG-CRLF-001` | replace every LF byte `0x0a` with two bytes CRLF `0x0d0a` | sha256 `16fa943a24ae261ba2f02c57ed2ed1df782c2db43c2e0b1ef2cf00f5e9bf1df9` (length `794`), must mismatch valid digest |
| `ND-DIG-ORDER-001` | concat(`H`, `R2`, `R1`, `R3`, ..., `R15`) (swap first two complete four-line dependency entry records) | sha256 `366814e1273e10529ac09352558095792f0788d6138518a51771c6bab3785895` (length `733`), must mismatch valid digest |

Canonical-JSON machine vectors memakai test schema kecil dengan exact keys lowercase `a` dan `b`, integer decimal strings, no insignificant whitespace, key order sorted, dan no trailing newline. Valid baseline object bytes adalah hex `7b2261223a2231222c2262223a2232227d` (UTF-8 text `{"a":"1","b":"2"}`, length `17`, sha256 `21f76dfbfe6dfe21f762080ef484112cf2952974cef30741fd1931e1c6d92112`). Negative vector exact:

| vector | exact mutated input bytes hex | expected result |
|---|---|---|
| `ND-CJSON-KEYCASE-001` | `7b2241223a2231222c2262223a2232227d` (`"a"` diganti `"A"`) | reject `CANONICAL_JSON_KEY_CASE_INVALID`; no digest |
| `ND-CJSON-ORDER-001` | `7b2262223a2232222c2261223a2231227d` | reject `CANONICAL_JSON_KEY_ORDER_INVALID`; no digest |
| `ND-CJSON-WS-001` | `7b202261223a2231222c2262223a2232227d` | reject `CANONICAL_JSON_INSIGNIFICANT_WHITESPACE`; no digest |
| `ND-CJSON-NL-001` | `7b2261223a2231222c2262223a2232227d0a` | reject `CANONICAL_JSON_TRAILING_NEWLINE`; no digest |

Digest values di atas dihitung atas mutated bytes persis; valid validator tidak pernah menyamakan mereka dengan digest `C` atau valid canonical-object baseline.

Namespace/closure semantics exact: closure graph hanya berisi `DEP-*` entries. `upstreamRequirementIds[]` dan `sourceFindings[]` adalah provenance/evidence obligations yang dimiliki oleh dependency entry tersebut; mereka tidak membentuk recursive node tambahan. Requirement upstream dianggap `SATISFIED` untuk satu dependency hanya bila dependency owner-nya `CLOSED` dengan proof artifacts yang coverage-nya menyebut requirement id itu; selain itu `BLOCKED`. Karena semua proof coverage refs tetap object refs typed, tidak ada evaluasi prose. `sourceFindings[]` encoding exact adalah id individual uppercase/lowercase stable token; range notation seperti `WS04-B1..B10` dilarang dalam machine object dan harus sudah diexpand sebelum serialization.

Algorithm validation: duplicate dependency id invalid; duplicate id dalam satu array invalid; unsorted array dinormalisasi hanya untuk digest setelah object shape validation, tetapi artifact serialization wajib sudah sorted; id `DEP-*` yang hilang dari entries invalid; requirement upstream non-`DEP-*` tidak dianggap hilang tetapi tetap masuk digest. Digest output lowercase hex64. Embedded golden vector di section G mempunyai expected digest exact `dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff`; validator yang menghasilkan nilai lain untuk object itu invalid.

#### D. Final-report closure computation exact

`finalReportStatus` adalah computed field, bukan claim prose:

| finalReportStatus | Necessary and sufficient machine condition |
|---|---|
| `CLOSED` | semua kondisi true: status `CLOSED_MACHINE_EXACT`; proofArtifacts nonempty dan digest/version valid; `proofKinds` tidak boleh hanya `NONE`; untuk setiap boolean true pada `acceptanceRequirements`, evidence jenis itu ada valid pada field exact (`ownerDecisionRefs`, `measurementEvidenceRefs`, `validatorRefs`, `goldenVectorRefs`, `independentAcceptanceRefs`); direct/transitive requirements semuanya closed/not-applicable dengan proof refs atau explicitly `NOT_APPLICABLE`; registry authoritative bila dependency memerlukan registry; artifact shape valid |
| `STILL_BLOCKED` | semua status lain, proof missing/invalid, transitive dependency non-closed/unknown, registry non-authoritative/stale, owner/measurement absent, acceptance requirement evidence absent, artifact shape invalid, atau artifact cannot be evaluated |

Positive/mixed validation vectors wajib untuk implementation validator: `GV-DEP-NEG-001` adalah embedded object ini dan expected all `STILL_BLOCKED` plus digest embedded; `GV-DEP-POS-001` synthetic object valid dengan satu dependency `CLOSED_MACHINE_EXACT`, proof refs lengkap, transitive DEP-only refs closed, expected `CLOSED`; `GV-DEP-MIX-001` sama tetapi satu transitive DEP ref tetap blocked, expected `STILL_BLOCKED`; `GV-DEP-BAD-001` memakai non-DEP id pada closure field atau range shorthand pada `sourceFindings`, expected schema invalid. Vector objects adalah test fixtures, bukan production evidence.

Tidak ada nilai ketiga. `CORRECT_STORAGE_FLOOR_ONLY` berarti dokumen storage benar tetapi upstream semantic belum closed; ia selalu map ke `STILL_BLOCKED` untuk implementation dispatch. Registry candidate/non-authoritative/stale selalu map ke `STILL_BLOCKED` walau rows terlihat cocok.

#### E. Machine applicability matrix sebelum dispatch

Artifact scope enum: `ARTIFACT_SPECIFIC`, `PRODUCTION_SHAPED`, `REHEARSAL_EVIDENCE`, `GENERIC_SYNTHETIC_FIXTURE`, `DIAGNOSTIC_ONLY`. Environment selector enum: `fixture`, `rehearsal`, `production`, `ANY`. Effect enum: `BLOCKS_DISPATCH`, `BLOCKS_ACCEPTANCE`, `PERMITTED_FIXTURE_ONLY`, `NOT_APPLICABLE`. Matrix berikut adalah machine rule. `ALL_ACTIVELY_BLOCKED_DEPENDENCIES` expands exactly ke dependency rows whose computed `finalReportStatus="STILL_BLOCKED"` pada artifact status object yang dievaluasi; rows `CLOSED` tidak pernah masuk expansion ini meskipun `blockingActivities[]` static mereka nonempty. `blockingActivities[]` adalah static declaration historis/konfigurasi, sedangkan active blocking activity untuk satu row adalah `blockingActivities[]` hanya ketika row itu `STILL_BLOCKED`; bila row `CLOSED`, active set kosong. `each active blockingActivities[] entry` artinya Cartesian expansion deterministic atas active set sorted. Slash notation pada `activitySelector` berarti union enum exact yang di-expand satu-per-satu; `ANY` pada environment expands exactly ke `fixture`, `rehearsal`, `production`. Expansion tuple canonical disortir by `(dependencyId,artifactScope,activity,environment)` sehingga validator tidak memilih ordering sendiri:

| ruleId | dependencySelector | artifactScope | activitySelector | environment | effect |
|---|---|---|---|---|---|
| APP-001 | `ALL_ACTIVELY_BLOCKED_DEPENDENCIES` | `ARTIFACT_SPECIFIC` | each active `blockingActivities[]` entry | `ANY` | `BLOCKS_DISPATCH` |
| APP-002 | `ALL_ACTIVELY_BLOCKED_DEPENDENCIES` | `PRODUCTION_SHAPED` | each active `blockingActivities[]` entry | `rehearsal/production` | `BLOCKS_ACCEPTANCE` |
| APP-003 | `ALL_ACTIVELY_BLOCKED_DEPENDENCIES` | `REHEARSAL_EVIDENCE` | intersection of active `blockingActivities[]` with exact set `SEMANTIC_STORAGE_DRILL`, `WS04_REHEARSAL` | `rehearsal` | `BLOCKS_ACCEPTANCE` |
| APP-004 | semua dependency kecuali `DEP-OWNER-XG-01` | `GENERIC_SYNTHETIC_FIXTURE` | `GENERIC_FIXTURE_PREPARATION` dengan triplet exact `fixture/synthetic/contract-fixture` | `fixture` | `PERMITTED_FIXTURE_ONLY` |
| APP-005 | `DEP-OWNER-XG-01` | `GENERIC_SYNTHETIC_FIXTURE` | `SEMANTIC_STORAGE_DRILL` dengan triplet exact `fixture/synthetic/contract-fixture` dan tanpa activity `PRODUCTION_SHAPED_ACCEPTANCE` atau `NUMERIC_OWNER_CONFIGURATION` | `fixture` | `PERMITTED_FIXTURE_ONLY` |
| APP-006 | `DEP-OWNER-XG-01` bila computed `STILL_BLOCKED` | `PRODUCTION_SHAPED` | `PRODUCTION_SHAPED_ACCEPTANCE`, `NUMERIC_OWNER_CONFIGURATION`, `PRODUCTION_SIGNING`, `PRODUCTION_GO` | `rehearsal/production` | `BLOCKS_ACCEPTANCE` |
| APP-007 | dependency dengan computed `finalReportStatus=CLOSED` | any | any | `ANY` | `NOT_APPLICABLE` |

Precedence exact tanpa konflik static/active: `BLOCKS_DISPATCH` mengalahkan `BLOCKS_ACCEPTANCE`; keduanya mengalahkan `PERMITTED_FIXTURE_ONLY`; `NOT_APPLICABLE` hanya berlaku untuk dependency/activity pair bila tidak ada blocking rule match. Karena selector blocking hanya memakai rows `STILL_BLOCKED`, closed dependency positive vector dengan static `blockingActivities` nonempty tetap tidak menghasilkan blocking tuple. Output fixture yang permitted tidak pernah menjadi rehearsal/readiness/production evidence. Artifact-specific schema/inventory/enforcement untuk dependency rows STOP sampai authoritative binding ada; “bytes/hash cocok” tidak menutup dependency.

#### F. Fixture output object strict

`artifact-cas-fixture-output.v1` fields exact: `schema` const; `coverageState` enum `FIXTURE_COVERAGE_ONLY`, `UPSTREAM_BLOCKED`, `NOT_IMPLEMENTED`, `PRODUCTION_FORBIDDEN`; `productionEvidenceClaim=false` const; `environment="fixture"`; `dataClass="synthetic"`; `artifactPurpose="contract-fixture"`; `blockedDependencies[]` sorted unique; `exactStopTokens[]` sorted unique; `testEvidenceRefs[]` object refs. Exit semantic: implementation fixture hanya boleh exit pass bila expected scope adalah generic primitives dan output object valid; artifact-specific/production-shaped output harus `UPSTREAM_BLOCKED` atau `PRODUCTION_FORBIDDEN`, bukan pass.

#### F2. Closure derivation invariant, typed coverage, dan golden vectors R6

Transitive closure adalah fixpoint exact: initialize `transitiveDependencyIds[x]=directDependencyIds[x]`; repeat union transitive dependencies of every direct dependency until no change; cycle/self-cycle/missing DEP id invalid with `DEPENDENCY_CLOSURE_GRAPH_INVALID`. Validator wajib recompute fixpoint dan reject incorrect/incomplete arrays dengan `DEPENDENCY_TRANSITIVE_ARRAY_MISMATCH`. `blockingActivities[]` adalah **static activity declarations** pada dependency definition; active blocking untuk row adalah static declarations hanya bila computed `finalReportStatus=STILL_BLOCKED`, dan empty set bila row `CLOSED`. Closed dependencies tidak aktif memblokir meskipun static array tidak dikosongkan. Setiap id pada `upstreamRequirementIds[]` wajib mempunyai exactly one typed entry pada `upstreamProofCoverage[]`; tidak ada implicit prose coverage. Entry `SATISFIED` wajib membawa `proofArtifactRef.present=true` dengan schema/version/objectRef/sha256 valid; `BLOCKED`/`NOT_APPLICABLE` wajib `present=false`. Positive closure tidak dapat dievaluasi tanpa semua upstream requirement rows `SATISFIED` atau `NOT_APPLICABLE` sesuai rule closure. `upstreamProofCoverage[]` tidak ikut closure digest byte grammar v1; ia adalah evidence-validation input, bukan graph node.

Golden synthetic objects berikut compact JSON documentation vectors, bukan production evidence. `GV-DEP-POS-001` expected all entries computable closed dan membuktikan dua hal sekaligus: `ADV-13` mempunyai typed `SATISFIED` coverage, serta static `blockingActivities=[PRODUCTION_GO]` pada rows `CLOSED` tidak menghasilkan active blocking tuple. `GV-DEP-MIX-001` expected downstream `DEP-B` `STILL_BLOCKED` karena transitive `DEP-A` blocked, dan blocked rows memakai STOP token exact section 15. `GV-DEP-BAD-001` expected schema/closure invalid karena non-DEP id masuk transitive closure. Stop token synthetic apapun invalid; positive rows memakai const `NONE` sesuai schema v1.

```json
{
  "bad": {
    "dependencies": [
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [],
        "dependencyId": "DEP-A",
        "directDependencyIds": [],
        "exactStopToken": "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
        "finalReportStatus": "STILL_BLOCKED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [],
        "proofKinds": [
          "NONE"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "HONESTLY_BLOCKED_UPSTREAM",
        "transitiveDependencyIds": [
          "ADV-13"
        ],
        "upstreamProofCoverage": [
          {
            "coverageStatus": "BLOCKED",
            "proofArtifactRef": {
              "present": false
            },
            "requirementId": "ADV-13"
          }
        ],
        "upstreamRequirementIds": [
          "ADV-13"
        ],
        "validatorRefs": []
      },
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [],
        "dependencyId": "DEP-B",
        "directDependencyIds": [
          "DEP-A"
        ],
        "exactStopToken": "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
        "finalReportStatus": "STILL_BLOCKED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [
          {
            "objectRef": "proof-dep-b",
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "sha256": "1c8ecaf02691c0abdaa16387324c9484dee1eb6bb3b25c2438f75e5474a2519d"
          }
        ],
        "proofKinds": [
          "RATIFIED_AMENDMENT"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "CLOSED_MACHINE_EXACT",
        "transitiveDependencyIds": [
          "ADV-13",
          "DEP-A"
        ],
        "upstreamProofCoverage": [],
        "upstreamRequirementIds": [],
        "validatorRefs": []
      }
    ],
    "evaluatedCommit": {
      "present": false
    },
    "evaluatedIntegrationCommit": {
      "present": false
    },
    "generatedAtUtcMicros": "1",
    "overallFixtureOutput": {
      "artifactPurpose": "contract-fixture",
      "blockedDependencies": [
        "DEP-A",
        "DEP-B"
      ],
      "coverageState": "NOT_IMPLEMENTED",
      "dataClass": "synthetic",
      "environment": "fixture",
      "exactStopTokens": [
        "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED"
      ],
      "productionEvidenceClaim": false,
      "schema": "artifact-cas-fixture-output.v1",
      "testEvidenceRefs": []
    },
    "registryReference": {
      "authorityState": "ABSENT",
      "blobSha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "gitObject": "0000000000000000000000000000000000000000",
      "path": "synthetic"
    },
    "schema": "artifact-cas-dependency-status.v1",
    "statusSchemaVersion": "1",
    "transitiveClosureDigest": "8e9535e5db8d736667a376142a0ea4eab9c0d59d1e86dc5c5ffe92eea9d61a32"
  },
  "mixed": {
    "dependencies": [
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [],
        "dependencyId": "DEP-A",
        "directDependencyIds": [],
        "exactStopToken": "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
        "finalReportStatus": "STILL_BLOCKED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [],
        "proofKinds": [
          "NONE"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "HONESTLY_BLOCKED_UPSTREAM",
        "transitiveDependencyIds": [],
        "upstreamProofCoverage": [
          {
            "coverageStatus": "BLOCKED",
            "proofArtifactRef": {
              "present": false
            },
            "requirementId": "ADV-13"
          }
        ],
        "upstreamRequirementIds": [
          "ADV-13"
        ],
        "validatorRefs": []
      },
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [],
        "dependencyId": "DEP-B",
        "directDependencyIds": [
          "DEP-A"
        ],
        "exactStopToken": "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
        "finalReportStatus": "STILL_BLOCKED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [
          {
            "objectRef": "proof-dep-b",
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "sha256": "1c8ecaf02691c0abdaa16387324c9484dee1eb6bb3b25c2438f75e5474a2519d"
          }
        ],
        "proofKinds": [
          "RATIFIED_AMENDMENT"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "CLOSED_MACHINE_EXACT",
        "transitiveDependencyIds": [
          "DEP-A"
        ],
        "upstreamProofCoverage": [],
        "upstreamRequirementIds": [],
        "validatorRefs": []
      }
    ],
    "evaluatedCommit": {
      "present": false
    },
    "evaluatedIntegrationCommit": {
      "present": false
    },
    "generatedAtUtcMicros": "1",
    "overallFixtureOutput": {
      "artifactPurpose": "contract-fixture",
      "blockedDependencies": [
        "DEP-A",
        "DEP-B"
      ],
      "coverageState": "NOT_IMPLEMENTED",
      "dataClass": "synthetic",
      "environment": "fixture",
      "exactStopTokens": [
        "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED"
      ],
      "productionEvidenceClaim": false,
      "schema": "artifact-cas-fixture-output.v1",
      "testEvidenceRefs": []
    },
    "registryReference": {
      "authorityState": "ABSENT",
      "blobSha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "gitObject": "0000000000000000000000000000000000000000",
      "path": "synthetic"
    },
    "schema": "artifact-cas-dependency-status.v1",
    "statusSchemaVersion": "1",
    "transitiveClosureDigest": "016e3db5d46b39209655c2b5d96ef08d400703d7094752f81bb905cacb2443f5"
  },
  "positive": {
    "dependencies": [
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [
          "PRODUCTION_GO"
        ],
        "dependencyId": "DEP-A",
        "directDependencyIds": [],
        "exactStopToken": "NONE",
        "finalReportStatus": "CLOSED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [
          {
            "objectRef": "proof-dep-a",
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "sha256": "a15af5c50b1af338e2b6a3c23bc99254545284bb8552fa2212069ee9b36fe8f7"
          }
        ],
        "proofKinds": [
          "RATIFIED_AMENDMENT"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "CLOSED_MACHINE_EXACT",
        "transitiveDependencyIds": [],
        "upstreamProofCoverage": [
          {
            "coverageStatus": "SATISFIED",
            "proofArtifactRef": {
              "present": true,
              "value": {
                "objectRef": "proof-dep-a",
                "schemaName": "artifact-cas-synthetic-proof.v1",
                "schemaVersion": "1",
                "sha256": "a15af5c50b1af338e2b6a3c23bc99254545284bb8552fa2212069ee9b36fe8f7"
              }
            },
            "requirementId": "ADV-13"
          }
        ],
        "upstreamRequirementIds": [
          "ADV-13"
        ],
        "validatorRefs": []
      },
      {
        "acceptanceRequirements": {
          "goldenVectorRequired": false,
          "independentAcceptanceRequired": false,
          "measurementRequired": false,
          "ownerDecisionRequired": false,
          "validatorRequired": false
        },
        "blockingActivities": [
          "PRODUCTION_GO"
        ],
        "dependencyId": "DEP-B",
        "directDependencyIds": [
          "DEP-A"
        ],
        "exactStopToken": "NONE",
        "finalReportStatus": "CLOSED",
        "goldenVectorRefs": [],
        "independentAcceptanceRefs": [],
        "measurementEvidenceRefs": [],
        "ownerDecisionRefs": [],
        "proofArtifacts": [
          {
            "objectRef": "proof-dep-b",
            "schemaName": "artifact-cas-synthetic-proof.v1",
            "schemaVersion": "1",
            "sha256": "1c8ecaf02691c0abdaa16387324c9484dee1eb6bb3b25c2438f75e5474a2519d"
          }
        ],
        "proofKinds": [
          "RATIFIED_AMENDMENT"
        ],
        "requiredArtifactKinds": [],
        "sourceFindings": [],
        "status": "CLOSED_MACHINE_EXACT",
        "transitiveDependencyIds": [
          "DEP-A"
        ],
        "upstreamProofCoverage": [],
        "upstreamRequirementIds": [],
        "validatorRefs": []
      }
    ],
    "evaluatedCommit": {
      "present": false
    },
    "evaluatedIntegrationCommit": {
      "present": false
    },
    "generatedAtUtcMicros": "1",
    "overallFixtureOutput": {
      "artifactPurpose": "contract-fixture",
      "blockedDependencies": [],
      "coverageState": "NOT_IMPLEMENTED",
      "dataClass": "synthetic",
      "environment": "fixture",
      "exactStopTokens": [],
      "productionEvidenceClaim": false,
      "schema": "artifact-cas-fixture-output.v1",
      "testEvidenceRefs": []
    },
    "registryReference": {
      "authorityState": "ABSENT",
      "blobSha256": "0000000000000000000000000000000000000000000000000000000000000000",
      "gitObject": "0000000000000000000000000000000000000000",
      "path": "synthetic"
    },
    "schema": "artifact-cas-dependency-status.v1",
    "statusSchemaVersion": "1",
    "transitiveClosureDigest": "a2ef9fc569beb586bbd99ca30925bc725ef6e48237319f0907e18e75c97a5813"
  }
}
```


Synthetic proof artifact canonical bytes exact, agar refs pada golden objects independently constructible. Bytes adalah compact JSON UTF-8 exactly seperti berikut tanpa trailing newline; digest adalah sha256 bytes tersebut:

| objectRef | exact canonical bytes | sha256 |
|---|---|---|
| `proof-dep-a` | `{"coveredRequirementIds":["ADV-13"],"proofId":"proof-dep-a","result":"SATISFIED","schema":"artifact-cas-synthetic-proof.v1"}` | `a15af5c50b1af338e2b6a3c23bc99254545284bb8552fa2212069ee9b36fe8f7` |
| `proof-dep-b` | `{"coveredRequirementIds":[],"proofId":"proof-dep-b","result":"DEPENDENCY_CLOSED","schema":"artifact-cas-synthetic-proof.v1"}` | `1c8ecaf02691c0abdaa16387324c9484dee1eb6bb3b25c2438f75e5474a2519d` |

#### G. Embedded canonical pre-dispatch golden object (all rows conservative)

Object berikut adalah documentation golden vector, bukan runtime evidence dan bukan implementation output. Ia sengaja memakai `generatedAtUtcMicros="0"` serta tagged absent commits. Semua rows `STILL_BLOCKED`; object ini membuktikan schema/digest computable dan menjadi negative baseline dispatch. Implementation lane tidak boleh dispatch artifact-specific work hanya karena object ini valid; ia harus regenerate object dengan evaluated commit/registry real dan tetap mematuhi blocking matrix.

```json
{
  "schema": "artifact-cas-dependency-status.v1",
  "statusSchemaVersion": "1",
  "generatedAtUtcMicros": "0",
  "evaluatedCommit": {
    "present": false
  },
  "evaluatedIntegrationCommit": {
    "present": false
  },
  "registryReference": {
    "path": "docs/ops/cross-design-artifact-registry-v1-2026-12.md",
    "gitObject": "315b948c369963a1031315e9dd6c6f71a8542998",
    "blobSha256": "dbd2ed94fc2432619822c3f2f4ae5496a9504a25494aa7e754f2f077b7cb5433",
    "authorityState": "AMENDMENT_CANDIDATE_NON_AUTHORITATIVE"
  },
  "dependencies": [
    {
      "dependencyId": "DEP-ADV11-01",
      "sourceFindings": [
        "ADV-11"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "OWNER_DECISION_ABSENT",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md",
          "sha256": "fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ADV12-01",
      "sourceFindings": [
        "ADV-12"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md",
          "sha256": "82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ADV1314-01",
      "sourceFindings": [
        "ADV-13",
        "ADV-14",
        "C-16"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md",
          "sha256": "6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ADV15-01",
      "sourceFindings": [
        "ADV-15"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md",
          "sha256": "85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV15_GENESIS_DIGEST_BINDING_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ADV17-01",
      "sourceFindings": [
        "ADV-17"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md",
          "sha256": "7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV17_ROUTE_CONSTRAINT_PROOF_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ADV19-01",
      "sourceFindings": [
        "ADV-19"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md",
          "sha256": "6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_ADV19_MOVEMENT_ORDERING_UNRESOLVED",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-CONSUME-01",
      "sourceFindings": [
        "CAS-B4"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "SCHEMA_OR_VALIDATOR_ABSENT",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-EM7P-01",
      "sourceFindings": [
        "EM7PLUS-RATIFICATION"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "HONESTLY_BLOCKED_UPSTREAM",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_EM7PLUS_PROPOSAL_UNRATIFIED",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-ENV-01",
      "sourceFindings": [
        "C-ENV-TRANSPORT"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r3",
          "objectRef": "docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md",
          "sha256": "1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-OWNER-XG-01",
      "sourceFindings": [
        "XG-16",
        "XG-17",
        "XG-23"
      ],
      "requiredArtifactKinds": [
        "MEASUREMENT_EVIDENCE",
        "OWNER_DECISION_RECORD"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "OWNER_DECISION_ABSENT",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": true,
        "measurementRequired": true,
        "validatorRequired": false,
        "goldenVectorRequired": false,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "NUMERIC_OWNER_CONFIGURATION",
        "PRODUCTION_GO",
        "PRODUCTION_SHAPED_ACCEPTANCE",
        "PRODUCTION_SIGNING"
      ],
      "exactStopToken": "STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-REG-01",
      "sourceFindings": [
        "ADV-05",
        "ADV-06"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "HONESTLY_BLOCKED_UPSTREAM",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": true
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_CROSSDESIGN_REGISTRY_NOT_RATIFIED_OR_STALE",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [
        "ADV-05",
        "ADV-06",
        "R4-REG-RETENTION-DEPENDENCY-ORDER-GATE"
      ],
      "upstreamProofCoverage": [
        {
          "requirementId": "ADV-05",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-06",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "R4-REG-RETENTION-DEPENDENCY-ORDER-GATE",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        }
      ]
    },
    {
      "dependencyId": "DEP-TAX-01",
      "sourceFindings": [
        "MACHINE-CHECK-TAXONOMY",
        "WS04-B2"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE",
      "proofArtifacts": [
        {
          "schemaName": "cross-design-amendment-document",
          "schemaVersion": "crossdesign-amendment-r2",
          "objectRef": "docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md",
          "sha256": "e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c"
        }
      ],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "DESIGN_AMENDMENT_CANDIDATE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    },
    {
      "dependencyId": "DEP-WS04-01",
      "sourceFindings": [
        "WS04-B1",
        "WS04-B10",
        "WS04-B2",
        "WS04-B3",
        "WS04-B4",
        "WS04-B5",
        "WS04-B6",
        "WS04-B7",
        "WS04-B8",
        "WS04-B9"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "HONESTLY_BLOCKED_UPSTREAM",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": true
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_WS04_CONTRACT_NOT_DISPATCHABLE",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [
        "ADV-01",
        "ADV-04",
        "ADV-05",
        "ADV-06",
        "ADV-07",
        "ADV-09",
        "ADV-11",
        "ADV-12",
        "ADV-13",
        "ADV-14",
        "ADV-16",
        "ADV-17",
        "ADV-19",
        "WS04-B1",
        "WS04-B10",
        "WS04-B2",
        "WS04-B3",
        "WS04-B4",
        "WS04-B5",
        "WS04-B6",
        "WS04-B7",
        "WS04-B8",
        "WS04-B9"
      ],
      "upstreamProofCoverage": [
        {
          "requirementId": "ADV-01",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-04",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-05",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-06",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-07",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-09",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-11",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-12",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-13",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-14",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-16",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-17",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "ADV-19",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B1",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B10",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B2",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B3",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B4",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B5",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B6",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B7",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B8",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "WS04-B9",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        }
      ]
    },
    {
      "dependencyId": "DEP-XG25-01",
      "sourceFindings": [
        "LANE25-R2-B01",
        "LANE25-R2-B02",
        "LANE25-R2-B03",
        "LANE25-R2-B04",
        "LANE25-R2-B05",
        "LANE25-R2-B06",
        "LANE25-R2-B07",
        "LANE25-R2-B08",
        "LANE25-R2-B09",
        "LANE25-R2-B10",
        "XG-25"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA",
        "GOLDEN_VECTOR_ARTIFACT",
        "INDEPENDENT_REVIEW_ACCEPTANCE",
        "OWNER_DECISION_RECORD",
        "VALIDATOR_ARTIFACT"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "OWNER_DECISION_ABSENT",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": true,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": true
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [
        "LANE25-R2-B01",
        "LANE25-R2-B02",
        "LANE25-R2-B03",
        "LANE25-R2-B04",
        "LANE25-R2-B05",
        "LANE25-R2-B06",
        "LANE25-R2-B07",
        "LANE25-R2-B08",
        "LANE25-R2-B09",
        "LANE25-R2-B10",
        "XG-25"
      ],
      "upstreamProofCoverage": [
        {
          "requirementId": "LANE25-R2-B01",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B02",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B03",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B04",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B05",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B06",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B07",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B08",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B09",
          "coverageStatus": "SATISFIED",
          "proofArtifactRef": {
            "present": true,
            "value": {
              "schemaName": "kasir-sendiri.lane25-r2-docs-contract-coverage.v1",
              "schemaVersion": "1",
              "objectRef": "embedded-canonical:docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md#LANE25-R2-DOCS-CONTRACT-COVERAGE-2026-12-R2",
              "sha256": "603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f"
            }
          }
        },
        {
          "requirementId": "LANE25-R2-B10",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        },
        {
          "requirementId": "XG-25",
          "coverageStatus": "BLOCKED",
          "proofArtifactRef": {
            "present": false
          }
        }
      ]
    },
    {
      "dependencyId": "DEP-XM-ANCHOR-01",
      "sourceFindings": [
        "CAS-B2"
      ],
      "requiredArtifactKinds": [
        "AMENDMENT_OR_RATIFIED_SCHEMA"
      ],
      "directDependencyIds": [],
      "transitiveDependencyIds": [],
      "status": "SCHEMA_OR_VALIDATOR_ABSENT",
      "proofArtifacts": [],
      "ownerDecisionRefs": [],
      "validatorRefs": [],
      "goldenVectorRefs": [],
      "measurementEvidenceRefs": [],
      "independentAcceptanceRefs": [],
      "acceptanceRequirements": {
        "ownerDecisionRequired": false,
        "measurementRequired": false,
        "validatorRequired": true,
        "goldenVectorRequired": true,
        "independentAcceptanceRequired": false
      },
      "blockingActivities": [
        "ARTIFACT_SPECIFIC_IMPLEMENTATION",
        "PRODUCTION_GO",
        "PRODUCTION_SIGNING",
        "SEMANTIC_STORAGE_DRILL",
        "WS04_REHEARSAL"
      ],
      "exactStopToken": "STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT",
      "finalReportStatus": "STILL_BLOCKED",
      "proofKinds": [
        "NONE"
      ],
      "upstreamRequirementIds": [],
      "upstreamProofCoverage": []
    }
  ],
  "transitiveClosureDigest": "dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff",
  "overallFixtureOutput": {
    "schema": "artifact-cas-fixture-output.v1",
    "coverageState": "UPSTREAM_BLOCKED",
    "productionEvidenceClaim": false,
    "environment": "fixture",
    "dataClass": "synthetic",
    "artifactPurpose": "contract-fixture",
    "blockedDependencies": [
      "DEP-ADV11-01",
      "DEP-ADV12-01",
      "DEP-ADV1314-01",
      "DEP-ADV15-01",
      "DEP-ADV17-01",
      "DEP-ADV19-01",
      "DEP-CONSUME-01",
      "DEP-EM7P-01",
      "DEP-ENV-01",
      "DEP-OWNER-XG-01",
      "DEP-REG-01",
      "DEP-TAX-01",
      "DEP-WS04-01",
      "DEP-XG25-01",
      "DEP-XM-ANCHOR-01"
    ],
    "exactStopTokens": [
      "STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT",
      "STOP_ADV12_COST_RECONSTRUCTION_INTERFACE_ABSENT",
      "STOP_ADV1314_CONTROL_EXPORT_FAITHFULNESS_UNRESOLVED",
      "STOP_ADV15_GENESIS_DIGEST_BINDING_ABSENT",
      "STOP_ADV17_ROUTE_CONSTRAINT_PROOF_ABSENT",
      "STOP_ADV19_MOVEMENT_ORDERING_UNRESOLVED",
      "STOP_CONSUMPTION_BINDING_SCHEMA_ABSENT",
      "STOP_CROSSDESIGN_REGISTRY_NOT_RATIFIED_OR_STALE",
      "STOP_EM7PLUS_PROPOSAL_UNRATIFIED",
      "STOP_OWNER_GATE_OR_MEASUREMENT_EVIDENCE_ABSENT",
      "STOP_UNRESOLVED_DETACHED_ENVELOPE_TRANSPORT",
      "STOP_UNRESOLVED_ENVIRONMENT_TAXONOMY_MAPPING",
      "STOP_WS04_CONTRACT_NOT_DISPATCHABLE",
      "STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT",
      "STOP_XM_ANCHOR_BINDING_SCHEMA_ABSENT"
    ],
    "testEvidenceRefs": []
  }
}
```

#### G1. Round-3 cross-design amendment propagation evidence (byte-exact)

Row digest rule: prose-row sha256 is SHA-256 over exact UTF-8 bytes of the single markdown table row without trailing newline. Machine-row sha256 is SHA-256 over canonical compact JSON bytes of the dependency entry (UTF-16 key ordering, no whitespace). These digests prove decisive before/after row movement; they are not closure evidence. Amendment sha256 is over committed git blob bytes. Round-2 machine-row digests are the round-3 `before` values.

| dependency | prose row before sha256 | prose row after sha256 | machine row before sha256 | machine row after sha256 | amendment blob sha256 |
|---|---|---|---|---|---|
| `DEP-ENV-01` | ``d927737d4b10a16a0631b9135cf2bca6bfcad6a18faf4f0c78e4bec31c8ff9f1`` | ``d927737d4b10a16a0631b9135cf2bca6bfcad6a18faf4f0c78e4bec31c8ff9f1`` | `3a311732f5e062a2f5f82aa8dbcbe0985a0d9c11feb48c305b2a46cc4d843a29` | `a7bcec85fdcc3a940cf246fe9a035372b57e371c68434cc0212af8e289f4a08a` | `1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c` |
| `DEP-TAX-01` | ``6a395f5ee089a98645bb89778771045b9009888b7dec6a0e3d4ffa2b2dd93f77`` | ``6a395f5ee089a98645bb89778771045b9009888b7dec6a0e3d4ffa2b2dd93f77`` | `918dc2cb9507009baeb8b601089d068387a2d859dd84fef49a8c19898482271e` | `918dc2cb9507009baeb8b601089d068387a2d859dd84fef49a8c19898482271e` | `e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c` |
| `DEP-ADV11-01` | ``4f05d1959f5507b737a5da03860b7dcf10b95d7466c92ef7cdd6a328bf97e1ca`` | ``4f05d1959f5507b737a5da03860b7dcf10b95d7466c92ef7cdd6a328bf97e1ca`` | `43af2d956e72061f50951683e25dcdad34f239c730e6ee0eb0c1b93fb6ef0c97` | `e681e23f49761b3f00a9ec37b77faae4329695e766955421b703c7e948d08a5f` | `fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f` |
| `DEP-ADV12-01` | ``29e2535bdbe6a0f6fc638b4c58e8d681c974991511300d220b9df2302fb68427`` | ``29e2535bdbe6a0f6fc638b4c58e8d681c974991511300d220b9df2302fb68427`` | `a27c4aa5084b34f77c4f02520d5b61165c586a11f19a3d29d1166eb2f9af6c8d` | `3d6878ac73339e114d105a23196dd5720d18a466c385c1d6c980c8a2f81634d8` | `82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd` |
| `DEP-ADV1314-01` | ``edd0de1244000a05e10d3b81bef4165d3d341b6aaaffda1a84e0150f46dd34b8`` | ``edd0de1244000a05e10d3b81bef4165d3d341b6aaaffda1a84e0150f46dd34b8`` | `4d470e1dfb1df0261a346ec1740a42f0550ec9b49b10be993ed91bee11a05d67` | `06a4d7be9dcef3e44d6eb321551545cfb2050bff9bd9a292df0a73d32e0756ef` | `6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62` |
| `DEP-ADV15-01` | ``9a8175c767322a5cf1170cb31ed3959ff6061fc54533acbb7e1c3e2bc27766a0`` | ``9a8175c767322a5cf1170cb31ed3959ff6061fc54533acbb7e1c3e2bc27766a0`` | `f171f61baaea7b55065689a7db5a49578f05421dcb875212388ab413f69a7f6f` | `ff8e5e9606ff8aba42e5237be6b5794965f2df79833ac362257aaeb3c2b1ca47` | `85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6` |
| `DEP-ADV17-01` | ``345e6da81549c678b48d153a431c7b33f116c7893f41c73632f66949ac539d77`` | ``345e6da81549c678b48d153a431c7b33f116c7893f41c73632f66949ac539d77`` | `38056df9c482247cab1e8db5381a9928a7d851491bbcc9a223afcfb9eae95707` | `442f86140082c2cdf8f85a3dcd933c0eba0b8f176fba19de9bf6e38597189278` | `7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463` |
| `DEP-ADV19-01` | ``84cbc6fb50a5e2e63df5e396519fd7a15f0e53c625fe3efe550e2773c960ae96`` | ``84cbc6fb50a5e2e63df5e396519fd7a15f0e53c625fe3efe550e2773c960ae96`` | `f6dedbfdb07a4f61022882f242650101346f482e750cfc5ee08e1a5484e9b752` | `a0e3c4b65378ba6fdfaabd8e62bbb8428be7b6cfb8c74fb9258d6d8e3f531fec` | `6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69` |

Machine propagation effect exact: seven round-3 hardened amendment rows now carry `schemaVersion="crossdesign-amendment-r3"` and updated committed blob sha256, including recursive nested typed-schema validation and complete executable vector tables; `DEP-TAX-01` remains byte-identical at `crossdesign-amendment-r2` because the round-2 tuple admissibility validator was already watcher-verified strong. Seven rows use status `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE`; `DEP-ADV11-01` uses `OWNER_DECISION_ABSENT` because the owner mode choice is still undecided. Every row keeps its original exact STOP token and `finalReportStatus="STILL_BLOCKED"`; applicability expansion still blocks all fifteen rows. `DEP-REG-01` remains owner/upstream STOP and this propagation does not ratify the registry. Closure digest `dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff` is independently recomputed from the section-C byte grammar and is unchanged because proof hashes are outside that grammar and no status/graph edge changed.
#### G2. Round-3 propagation consistency sweep transcript

Sweep ini dieksekusi setelah checkpoint amendment round-3: validator diekstrak strict dari committed git blob bytes setiap amendment; stop token teks amendment dicocokkan dengan machine rows; proof-artifact sha256 dicocokkan dengan committed git blob bytes; closure digest direcompute independen; scope file diverifikasi. Transcript adalah evidence consistency docs-only, bukan independent review dan bukan closure proof.

```json
{"allDependencyRowsStillBlocked":true,"dependencyClosureDigest":"dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff","dependencyRowCount":"15","embeddedValidatorExtractionPassCount":"8","fileScope":{"allowed":true,"files":["docs/ops/artifact-cas-retention-contract-2026-12.md","docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md","docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md","docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md","docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md","docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md","docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md","docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md","docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md"]},"generatedAtUtcMicros":"0","nonClaims":["NOT_REGISTRY_RATIFICATION","NOT_INDEPENDENT_ACCEPTANCE","NOT_RUNTIME_EVIDENCE","NOT_PRODUCTION_GO"],"propagatedRowCount":"8","round":"3","rows":[{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md","dependencyId":"DEP-ADV11-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"OWNER_DECISION_ABSENT","proofArtifactSha256":"fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"OWNER_DECISION_ABSENT","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md","dependencyId":"DEP-ADV12-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md","dependencyId":"DEP-ADV1314-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md","dependencyId":"DEP-ADV15-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md","dependencyId":"DEP-ADV17-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md","dependencyId":"DEP-ADV19-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md","dependencyId":"DEP-ENV-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r3","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true},{"amendmentPath":"docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md","dependencyId":"DEP-TAX-01","embeddedValidatorExtraction":"PASS","finalReportStatus":"STILL_BLOCKED","machineStatus":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","proofArtifactSha256":"e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c","proofSha256MatchesCommittedBlob":true,"schemaVersion":"crossdesign-amendment-r2","status":"DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE","stopTokenPresent":true}],"schema":"crossdesign-amendment-propagation-sweep.v1","stopTokenTextMatchPassCount":"8"}
```

#### G3. Round-3 adversarial self-test full transcript (committed bytes)

Execution mode exact: untuk setiap amendment, validator/positive/bundle/transcript diekstrak strict dari committed git blob bytes (`git show HEAD:<amendmentPath>`), ditulis ke `.round3-selftest/<dependency>/`, lalu command pada setiap row dijalankan dari directory itu. Setiap watcher probe, reviewer round-1 external fixture, positive control, dan additional mutation memiliki command, expected token, observed token, pass boolean, probe bundle digest, mutated-positive digest, validator digest, positive digest, bundle digest, transcript digest, dan amendment blob digest. `POSITIVE-CONTROL-DUPLICATE-EVENT-LEGAL` untuk ADV1314 sengaja positive control karena event stream order-bearing dan non-deduped; duplicate exact events valid menurut desain. Isolated fixture bundle adalah bundle canonical yang sama dengan hanya satu negative fixture aktif; command dan digest row adalah exact. Canonical transcript digest: `2b2ebe85431cccff37e8871211b8170130af008f3c37a9bfc2966c67d049308b`.

```json
{"allArtifactsPass":true,"artifactCount":"8","artifactVersion":"1","artifacts":[{"allProbesPass":true,"amendmentBlobSha256":"fddf1030e816cad3b733d9b9d0b600376abf3f588d1d5d8c098e6292cd8f521f","amendmentPath":"docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md","artifactDirectory":".round3-selftest/adv11_01","committedTranscriptSha256":"2322d1501b5cab15db04fb0fb904d99cf97016b61ca447e115cbdae0176a3294","dependencyId":"DEP-ADV11-01","positiveSha256":"9c23ab55a5e48d9ab08ab7efd3c24e97efc18314db11926403d5cca1bb493689","probeCount":"13","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"9c23ab55a5e48d9ab08ab7efd3c24e97efc18314db11926403d5cca1bb493689","observedToken":"PASS","pass":true,"probeBundleSha256":"203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-001.bundle.json","expectedToken":"BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN","mutatedPositiveSha256":"5bc255097da92d476cda0a78cb1f98715ffe9383f2ed5138172fcfb72309edcf","observedToken":"BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN","pass":true,"probeBundleSha256":"d04cbafde579df302044ad4908965109753abf101885877ac260ba6a7f4817a8","probeId":"ND-ADV11-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-002.bundle.json","expectedToken":"BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN","mutatedPositiveSha256":"0535fc094a16cf8b96585322c4cb74debcb3eda473f21cd5ef6b99c53a31dcc0","observedToken":"BOUNDARY_MODE_PARTITION_INPUT_FORBIDDEN","pass":true,"probeBundleSha256":"fd9d35473436590776fe0cc44b20fd0c068b35d462297bb9affbb771eaa505a2","probeId":"ND-ADV11-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-003.bundle.json","expectedToken":"OWNER_DECISION_REF_MISMATCH","mutatedPositiveSha256":"5ee6f7a9b0213bb5fef9f06172736b1039787cb04c03660acccf7ee3e38cf331","observedToken":"OWNER_DECISION_REF_MISMATCH","pass":true,"probeBundleSha256":"c8e0acc36884eedf1da79fbf5a4ea32e5f2162e909390107c662db74f677723d","probeId":"ND-ADV11-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-004.bundle.json","expectedToken":"OWNER_DECISION_REF_MISMATCH","mutatedPositiveSha256":"5643ed4e910951df3d99b5548ef6905935e4a0282f27b4f4a90a56f3029d4e99","observedToken":"OWNER_DECISION_REF_MISMATCH","pass":true,"probeBundleSha256":"1793380a4e2a819fa423c0bc184b580f1911fa19eed1799ad09048612a58eab6","probeId":"ND-ADV11-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-005.bundle.json","expectedToken":"CLAIM_MODE_MISMATCH","mutatedPositiveSha256":"4597948ce352ae790efda5ae705165ab38c2f3a704e9dd2b87c4a30e53d02feb","observedToken":"CLAIM_MODE_MISMATCH","pass":true,"probeBundleSha256":"7b7d17562229c741bb5e39ad5e14465c44fb46311919f8d40602ac8750355e49","probeId":"ND-ADV11-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-006.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:owner-decision","mutatedPositiveSha256":"759513d7ea3d68f698e3174e8db229edfd3b06c5e2447a330c4b411527f27c8f","observedToken":"REQUIRED_INPUT_REF_ABSENT:owner-decision","pass":true,"probeBundleSha256":"2779b22bebdf58d9c3fb91963d11fb88f8bfbd0e6e03291b34b5028ad82460be","probeId":"ND-ADV11-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-007.bundle.json","expectedToken":"BOUNDARY_MANIFEST_DIGEST_MISMATCH","mutatedPositiveSha256":"1bee0f8db534b932d6b5d648b5677376c76867c16b91ee351fab83d9cc14f029","observedToken":"BOUNDARY_MANIFEST_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"c2ed8c4b269d9c2f88454f8919dda6ab3970be6c4d182716bea4f9259ff98486","probeId":"ND-ADV11-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/nd-adv11-008.bundle.json","expectedToken":"OWNER_DECISION_MODE_MISMATCH","mutatedPositiveSha256":"86ff9f9e7ba43e361412a06903827be85f827edf354b1e099e01a9c8ff9f8872","observedToken":"OWNER_DECISION_MODE_MISMATCH","pass":true,"probeBundleSha256":"5d56bec4c86d79f222d37f770e212315793d6a7f6473f676e7481079d2886dd4","probeId":"ND-ADV11-008"},{"classification":"negative-watcher","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/positive.json .round3-selftest/adv11_01/red-adv11-nested-count-not-decimal.bundle.json","expectedToken":"EVIDENCE_ARTIFACT_INVALID:boundary-manifest","mutatedPositiveSha256":"1ed61c58cbaf338ed36da4792a1966db54c436f056f940898e90ba742c42c9a9","observedToken":"EVIDENCE_ARTIFACT_INVALID:boundary-manifest","pass":true,"probeBundleSha256":"6a4b930442e5a88b2421709361219d9ad42aaacb45331b75c148e62406c8fb43","probeId":"RED-ADV11-NESTED-COUNT-NOT-DECIMAL"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/add-unknown-critical-field.positive.json .round3-selftest/adv11_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"ab288a1fdd35d5d584e498e24ae7d1d91f494b2bc7310ffe515896007fb88917","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/add-output-digest-zero.positive.json .round3-selftest/adv11_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"c33acbdf7bb6541e8b2d0255f3967110c3977ccaee868396ab82415a3580b902","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv11_01/validator.py .round3-selftest/adv11_01/add-createdat-not-decimal.positive.json .round3-selftest/adv11_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"7abe173d9874ef0091bbbbca9aedaaeba490152b587c4467cf1304972f652009","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"203cdae8804edd85204cd1a9916f51a927b4a3772252688ff1f2bc3b4502f859","validatorSha256":"1e4c20fc213b3c0b1a725005107183c668922c8626c1d3044c861f4ccffd3cd6"},{"allProbesPass":true,"amendmentBlobSha256":"82ae35805f334528d4b4ceaf7dfba862020199d9af2fb1250e7fffae934541fd","amendmentPath":"docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md","artifactDirectory":".round3-selftest/adv12_01","committedTranscriptSha256":"8ed091ad1554f7e892cb490702076978118306b36e8c4752bb8848f49bf50161","dependencyId":"DEP-ADV12-01","positiveSha256":"fe5dd52fe5fc40a091800a25fb26ab812b10cf9c0509c68a5b45759f0afda585","probeCount":"15","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"fe5dd52fe5fc40a091800a25fb26ab812b10cf9c0509c68a5b45759f0afda585","observedToken":"PASS","pass":true,"probeBundleSha256":"2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-001.bundle.json","expectedToken":"HALFUP_ROUNDING_MISMATCH","mutatedPositiveSha256":"5ea93d88b21fe15c9f4da4056fe5e98e031f8c1a1ba674087d0820b9d5bbe1e5","observedToken":"HALFUP_ROUNDING_MISMATCH","pass":true,"probeBundleSha256":"c755c127f20e1f571f13fbb705f8f48525da2d68b5bbd3492e011e84a840ce0b","probeId":"ND-ADV12-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-002.bundle.json","expectedToken":"ROWS_DIGEST_MISMATCH","mutatedPositiveSha256":"0dd99f931d1256fe0a804b14fb3697847cc3ef1dffee07bbb926b9f5bea9e1b4","observedToken":"ROWS_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"c2970bdd1abd71b10178eaf8a88d6bd150d20220bbe6b0d1b14ecdcc5b832bdc","probeId":"ND-ADV12-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-003.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:ws03-consumer-binding","mutatedPositiveSha256":"66da951ae7ad54588fb29012631335cb47f9d38e4d2266977fba83d494f0c94d","observedToken":"REQUIRED_INPUT_REF_ABSENT:ws03-consumer-binding","pass":true,"probeBundleSha256":"c16edcbe2fe5e1da52bd7211f231b52ec966199b4a1bbf8dcd8f805a1a8ade11","probeId":"ND-ADV12-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-004.bundle.json","expectedToken":"TARGET_QUANTITY_MISMATCH","mutatedPositiveSha256":"38ea483293ec20d16dd4c1a38e409f29cc2705781d51c1b5682fbc90377e3799","observedToken":"TARGET_QUANTITY_MISMATCH","pass":true,"probeBundleSha256":"8745b723daf26d5d0fbce70bd85e2bd39b77cdec8fd8f096655d804952791ab4","probeId":"ND-ADV12-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-005.bundle.json","expectedToken":"TARGET_MOVEMENT_ABSENT","mutatedPositiveSha256":"b861b6de9c73dbc1d7f5cead124355b535619bae40efdf41f81ccbceebb471b2","observedToken":"TARGET_MOVEMENT_ABSENT","pass":true,"probeBundleSha256":"54f109967a13899ead7a42aaf1a8aec93efef75f6081a5784df7c1b3a5b2d17b","probeId":"ND-ADV12-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-006.bundle.json","expectedToken":"ROW_ELIGIBILITY_MISMATCH","mutatedPositiveSha256":"813e9f83ec2215b368dc28a8ead1ce0118a58fff1e1b480626b5a57e0600e91a","observedToken":"ROW_ELIGIBILITY_MISMATCH","pass":true,"probeBundleSha256":"34167c053d76285583e7e7f59fe28d892784ce356d032db71bbc129371693e12","probeId":"ND-ADV12-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-007.bundle.json","expectedToken":"CORRECTION_LINK_UNRESOLVED","mutatedPositiveSha256":"0a67cae8221c10e90df86091af69c86023204918dd7a4967dac04c7f1e2a3297","observedToken":"CORRECTION_LINK_UNRESOLVED","pass":true,"probeBundleSha256":"772c30448ea9378c0eac00d92b8f6ef955e26377b0cce89eb3a2a4e13c32a874","probeId":"ND-ADV12-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-008.bundle.json","expectedToken":"DUPLICATE_CORRECTION_AUTHORITY","mutatedPositiveSha256":"545750ff1d5935cb3f6705e08a6c31807607354b1ab8041c4f1750769f61d7b4","observedToken":"DUPLICATE_CORRECTION_AUTHORITY","pass":true,"probeBundleSha256":"87a7b56bbe46969be4cf7d9351413d331c199abdb8e5103c83cf4d31ee2353ef","probeId":"ND-ADV12-008"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/nd-adv12-009.bundle.json","expectedToken":"EVIDENCE_OBJECT_MISSING:input-rows","mutatedPositiveSha256":"fe5dd52fe5fc40a091800a25fb26ab812b10cf9c0509c68a5b45759f0afda585","observedToken":"EVIDENCE_OBJECT_MISSING:input-rows","pass":true,"probeBundleSha256":"89eb4702052389ed4598a49d850536da31ec465307c053d7157c577b6c4cfcc8","probeId":"ND-ADV12-009"},{"classification":"negative-watcher","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/red-adv12-blocked-downstream-cost-basis.bundle.json","expectedToken":"BLOCKED_DOWNSTREAM_IN_COST_BASIS","mutatedPositiveSha256":"751117e50152df75b5e3398731007b2419301a932c7bd4b359b3c43d9f12d5f1","observedToken":"BLOCKED_DOWNSTREAM_IN_COST_BASIS","pass":true,"probeBundleSha256":"df28cbada4ad194d68f7cb1d46d9be02cbb0addd1dafa094756f384702d82a95","probeId":"RED-ADV12-BLOCKED-DOWNSTREAM-COST-BASIS"},{"classification":"negative-watcher","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/positive.json .round3-selftest/adv12_01/red-adv12-nested-row-digest-type.bundle.json","expectedToken":"INPUT_ROWS_SHAPE_INVALID","mutatedPositiveSha256":"443b62a0d9244e4029dec56736253f5788dd93bea1bab453d526ba1b20374e35","observedToken":"INPUT_ROWS_SHAPE_INVALID","pass":true,"probeBundleSha256":"58fa558fc80daab863801e98f194021266128a773e67e36a355785bf64ce4954","probeId":"RED-ADV12-NESTED-ROW-DIGEST-TYPE"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/add-unknown-critical-field.positive.json .round3-selftest/adv12_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"c74d718650e2f5a01d28201a7eea157fdcd25a4a2338224a8a49bdcda9e89a80","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/add-output-digest-zero.positive.json .round3-selftest/adv12_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"d421ba440ead94a6da6239edd863d9f588cb95b19a33ff997f5f5482e426952b","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv12_01/validator.py .round3-selftest/adv12_01/add-createdat-not-decimal.positive.json .round3-selftest/adv12_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"83cb40527027621bd5fbae95996f24ca28e888b7ff5e9873d37546d5c26cacc0","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"2045ef08d037a3568309ba91660fc8965d5fc26d1022867134cec37a37398b88","validatorSha256":"aaa1742fd04a43cc02939077cd24a5bbd544d19590debbe0872fc2358bfe0d1b"},{"allProbesPass":true,"amendmentBlobSha256":"6c3dbd0d354042cb79c5c7415c74bfec62116a3e7133dbbaa7175882e6767e62","amendmentPath":"docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md","artifactDirectory":".round3-selftest/adv1314_01","committedTranscriptSha256":"5e9bc655a34798889dac9f2804d8c6ed1cf92be362d5cbf3aa42e8ee9d256dda","dependencyId":"DEP-ADV1314-01","positiveSha256":"85219df607b91880a61965a205669ee21d2fb2ff1df529d69fdc38e7ffffaafa","probeCount":"15","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"85219df607b91880a61965a205669ee21d2fb2ff1df529d69fdc38e7ffffaafa","observedToken":"PASS","pass":true,"probeBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"positive-control-duplicate-order-bearing-stream","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"85219df607b91880a61965a205669ee21d2fb2ff1df529d69fdc38e7ffffaafa","observedToken":"PASS","pass":true,"probeBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","probeId":"POSITIVE-CONTROL-DUPLICATE-EVENT-LEGAL"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-001.bundle.json","expectedToken":"EVENT_STREAM_ORDER_MISMATCH","mutatedPositiveSha256":"4dc1885567ae658338ae970a95eafa6b5c52a08c6e2b5726d8339064c1bd8731","observedToken":"EVENT_STREAM_ORDER_MISMATCH","pass":true,"probeBundleSha256":"a31b622db52ce9ca2fddf835758bacfb8029a4dbb29373ac1442be787bb77797","probeId":"ND-ADV1314-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-002.bundle.json","expectedToken":"EVENT_COUNT_MISMATCH","mutatedPositiveSha256":"1d59d30e3700fc90b58bb51a24ab3354690843ab13c5cda10ed995460da34285","observedToken":"EVENT_COUNT_MISMATCH","pass":true,"probeBundleSha256":"c9fd99a7f9b43cb71f3ffb0cf5aec81532ce8e729249dfc6956d8f630730f700","probeId":"ND-ADV1314-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-003.bundle.json","expectedToken":"COMBINED_DIGEST_MISMATCH","mutatedPositiveSha256":"deeb9122cca2ec4c27d5287221612bc892377e17e594cd24a0a6aa9a559cc854","observedToken":"COMBINED_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"ca9fc24275a2cfbb0f0d470ca5da3000930157da127abc48550df99bd0741e61","probeId":"ND-ADV1314-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-004.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:companion-digest","mutatedPositiveSha256":"7cba2b59f4cd776f896c52124b5d25b3e6487123432d531113462fe635aa7880","observedToken":"REQUIRED_INPUT_REF_ABSENT:companion-digest","pass":true,"probeBundleSha256":"e6febd6629abd3e3b66ec08965f00aba3ac4fa82b7bde7f5983f43e874a1922a","probeId":"ND-ADV1314-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-005.bundle.json","expectedToken":"COMPANION_DIGEST_MISMATCH","mutatedPositiveSha256":"5b745c664444365d3d21bb436a3a66900307715aa822e89dbe778690015d879d","observedToken":"COMPANION_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"d8b99390b55a2c4b2e2025cc23e5dbfa05323885ebab8c4882ce940b3989b4ae","probeId":"ND-ADV1314-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-006.bundle.json","expectedToken":"COMPANION_BINDING_MISMATCH","mutatedPositiveSha256":"1dab8dab93da3381a4b2c096f96e48897003d24a0c807c290a2b1181308fbc16","observedToken":"COMPANION_BINDING_MISMATCH","pass":true,"probeBundleSha256":"3fa3a8f6654bc433927162de0427860f685cc5b786f889098bf0f015c65778f0","probeId":"ND-ADV1314-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/nd-adv1314-007.bundle.json","expectedToken":"EVIDENCE_OBJECT_MISSING:event-journal","mutatedPositiveSha256":"cc0b0ee8b83d887d68744502f7e8035868026bdd3685cd687a0f7fb2f163942d","observedToken":"EVIDENCE_OBJECT_MISSING:event-journal","pass":true,"probeBundleSha256":"648870150825ef17a751e9a1e73b13757396220b4b5f7ae967811e401856e96e","probeId":"ND-ADV1314-007"},{"classification":"negative-watcher","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/red-adv1314-nested-event-field-type.bundle.json","expectedToken":"EVENT_JOURNAL_SHAPE_INVALID","mutatedPositiveSha256":"26bf8f30d2670ec336bc192ab94a05eede9bad39d663817e952d828b10d5202f","observedToken":"EVENT_JOURNAL_SHAPE_INVALID","pass":true,"probeBundleSha256":"70fd1d2e1ee5132522f39d69d76152a50951432406a1d0338a12f6942f56db85","probeId":"RED-ADV1314-NESTED-EVENT-FIELD-TYPE"},{"classification":"negative-watcher","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/risk-adv1314-faithfulness-pending.bundle.json","expectedToken":"CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH","mutatedPositiveSha256":"cc0b0ee8b83d887d68744502f7e8035868026bdd3685cd687a0f7fb2f163942d","observedToken":"CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH","pass":true,"probeBundleSha256":"eca3a6ea3237cf8f35f77d5765ceb4b1952031c28172ae9f1bb083d8635be793","probeId":"RISK-ADV1314-FAITHFULNESS-PENDING"},{"classification":"negative-watcher","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/positive.json .round3-selftest/adv1314_01/risk-adv1314-faithfulness-unfaithful.bundle.json","expectedToken":"CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH","mutatedPositiveSha256":"cd586ce521bbef13890f7eb419ccd6f82cecf8cc40ecac213f4de43bd0ccb8d2","observedToken":"CONTROL_EXPORT_FAITHFULNESS_DERIVATION_MISMATCH","pass":true,"probeBundleSha256":"f4bfb105d253932723934e483c552177575d610f61986f6e080d0a24e5ce09ee","probeId":"RISK-ADV1314-FAITHFULNESS-UNFAITHFUL"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/add-unknown-critical-field.positive.json .round3-selftest/adv1314_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"22924f469c509cfcea6e4b0792729a3f4c56faa45dd2909a794a2569a8fbcf2c","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/add-output-digest-zero.positive.json .round3-selftest/adv1314_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"b47a50ad210bee0f365bbd4b6ac2c48996fcd2d0b5298191f0bfe79a674cf21d","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv1314_01/validator.py .round3-selftest/adv1314_01/add-createdat-not-decimal.positive.json .round3-selftest/adv1314_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"a86d17e65f1d28e7f874d8d5f76bd1bd62cb4177eb5a5d462fa36df2949603f9","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"1438fb5748de87e6ccd76f05c59cb22071644dcdc27349c8fcf1accf0ccca6c8","validatorSha256":"54c8fb85c8ddfbd659ac0e64ffc85fdd24442d5781bc0dc9c69118ea3dcafac7"},{"allProbesPass":true,"amendmentBlobSha256":"85ecf650819ebf41d3072772bf8ace1be0e91f9a25607b8c5bc0f37a203273d6","amendmentPath":"docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md","artifactDirectory":".round3-selftest/adv15_01","committedTranscriptSha256":"6fa2e47e40b9c3e864ef3fae93a0041b6602bb72f3e0b31a1887a0bdff883972","dependencyId":"DEP-ADV15-01","positiveSha256":"a2ef4a05ecf64f760212878c77e647c7f3ea2a2476c6e4118dc6ce8922fd4b5a","probeCount":"14","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"a2ef4a05ecf64f760212878c77e647c7f3ea2a2476c6e4118dc6ce8922fd4b5a","observedToken":"PASS","pass":true,"probeBundleSha256":"f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-001.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:lineage-companion","mutatedPositiveSha256":"3cb3d52af50c9b2030f2a8aff30ac6f278911609bffcf581884c940e645377f3","observedToken":"REQUIRED_INPUT_REF_ABSENT:lineage-companion","pass":true,"probeBundleSha256":"76513d1b671ad59d495b6ef253ac8453e8fc976ddecd580b84a3273ce6955920","probeId":"ND-ADV15-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-002.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:migration-input","mutatedPositiveSha256":"fcf274d64b8c43fe15af47e115ef10607e09de4c22b844257126e30d4ae70cc0","observedToken":"REQUIRED_INPUT_REF_ABSENT:migration-input","pass":true,"probeBundleSha256":"efe2caeaed3429e24286a87fb992032c8d8bbf13878069fa939f4d9ea83fc4eb","probeId":"ND-ADV15-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-003.bundle.json","expectedToken":"MIGRATION_ARTIFACT_DIGEST_MISMATCH","mutatedPositiveSha256":"19b42bc12846f0d166aba13dc30707c852107fe1dc2f47da2ce4126cf289e1a3","observedToken":"MIGRATION_ARTIFACT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"4ac4fb8e1dbd307d0ceebeb521b5238e57d4c6c4a2ee815439fb81eed954cccd","probeId":"ND-ADV15-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-004.bundle.json","expectedToken":"ORACLE_DIGEST_MISMATCH","mutatedPositiveSha256":"5b1fdc1737fdd153dc700c59ebcc9f1a047168d5fba5e5dba419a32c46b5b9da","observedToken":"ORACLE_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"76b66c01edc7f60bf33830f42f2605ba41b8139d0063566cd5195ee2b3640297","probeId":"ND-ADV15-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-005.bundle.json","expectedToken":"BINDING_OUTCOME_MISMATCH","mutatedPositiveSha256":"7a49aee7155a55dae965dd099491a8a57e6b974d6dd4a97690bd25e3443a9a98","observedToken":"BINDING_OUTCOME_MISMATCH","pass":true,"probeBundleSha256":"76c37da11e5eab36547baa650539c56520d10aed729ae6b6d13a88048bc225a6","probeId":"ND-ADV15-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-006.bundle.json","expectedToken":"EVIDENCE_SHA256_MISMATCH:genesis-state","mutatedPositiveSha256":"a2ef4a05ecf64f760212878c77e647c7f3ea2a2476c6e4118dc6ce8922fd4b5a","observedToken":"EVIDENCE_SHA256_MISMATCH:genesis-state","pass":true,"probeBundleSha256":"c847045466fa31c975d377216e5d6636bc32c1ff17a32b01c20c361843410c2d","probeId":"ND-ADV15-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-007.bundle.json","expectedToken":"ORACLE_BINDING_MISMATCH","mutatedPositiveSha256":"13fe749362e392a5853c9a00048b0e10c59c27cfd539711e5bd9a8319671fe21","observedToken":"ORACLE_BINDING_MISMATCH","pass":true,"probeBundleSha256":"ae4017a4f27ee2ffdd6ab222da5adce5177dac0f4c2183261ff82a006a571e71","probeId":"ND-ADV15-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-008.bundle.json","expectedToken":"BINDING_ARTIFACT_MISMATCH","mutatedPositiveSha256":"b251f4087848c84b7550343745c929b144e0d029478621a4a8ef95848ce9ef1f","observedToken":"BINDING_ARTIFACT_MISMATCH","pass":true,"probeBundleSha256":"a9a207ef4ffe13992af05d99add32af761bc0dfd859daa6075049e53165091dc","probeId":"ND-ADV15-008"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/nd-adv15-009.bundle.json","expectedToken":"COMPANION_BINDING_MISMATCH","mutatedPositiveSha256":"1119f47623cd80ff2be39ce55cdb0e9dc9170adf9359d430ca6ec243197691f1","observedToken":"COMPANION_BINDING_MISMATCH","pass":true,"probeBundleSha256":"f101c624782ea9d854181125164a844017e84c4c77a9bf68adc7e5398d2998e1","probeId":"ND-ADV15-009"},{"classification":"negative-watcher","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/positive.json .round3-selftest/adv15_01/red-adv15-nested-digest-not-hex.bundle.json","expectedToken":"MIGRATION_INPUT_ARTIFACT_INVALID","mutatedPositiveSha256":"a55db0845c3196f3a3a43bc1aa0b9d9bbcdff52e9aec9882ac1635f281ce2c5f","observedToken":"MIGRATION_INPUT_ARTIFACT_INVALID","pass":true,"probeBundleSha256":"a10b46c8ec8e05ab30f7af4300ecc8b3db558c34d31f87513308c40649d4a555","probeId":"RED-ADV15-NESTED-DIGEST-NOT-HEX"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/add-unknown-critical-field.positive.json .round3-selftest/adv15_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"93271086c77daeb41c0b39b74596f6cec0df9eb0aa65e8b51de0ea058caadae3","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/add-output-digest-zero.positive.json .round3-selftest/adv15_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"afb1b96d5e49d2e8c8fba5c328a694a476541787fd6ec766f0f6a8103cb6f72f","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv15_01/validator.py .round3-selftest/adv15_01/add-createdat-not-decimal.positive.json .round3-selftest/adv15_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"4f42b38218f5d363740cb3ce228ee5de8ddbbff66d74330a7564dfec9bb3d05b","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"f7c4a52e70110a00e181305b76b4f928fb3ef1ac2ec3d40c236ea6d50a79e2e7","validatorSha256":"07d887540195a6a125df6116a1c081793d5dac7bdb6559e3dd0e0986573cfd93"},{"allProbesPass":true,"amendmentBlobSha256":"7023fa766afd30cb07f379de11609c817ee3046502b0c029ebbbe8ca43df3463","amendmentPath":"docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md","artifactDirectory":".round3-selftest/adv17_01","committedTranscriptSha256":"070814ee0d45970c938652283c0c086f0416268ae7d7562d138fc016d01b84e6","dependencyId":"DEP-ADV17-01","positiveSha256":"a1ee0e57c63d8d3fb3c757e1c9d4735f3168639ca694d105397f1feae5d4ad18","probeCount":"13","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"a1ee0e57c63d8d3fb3c757e1c9d4735f3168639ca694d105397f1feae5d4ad18","observedToken":"PASS","pass":true,"probeBundleSha256":"5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-001.bundle.json","expectedToken":"AST_BYTES_NONCANONICAL","mutatedPositiveSha256":"98c1a34d68d55b73536205d0e3e15f7604afa6c4576510133eaaca05d55c32df","observedToken":"AST_BYTES_NONCANONICAL","pass":true,"probeBundleSha256":"4da70f31444e7bfba9cedabe0e7c1743823879eb2b8a4978dcede5ff2fe7ac40","probeId":"ND-ADV17-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-002.bundle.json","expectedToken":"FIELD_NOT_WHITELISTED","mutatedPositiveSha256":"a99755090df5021ff81d53b10de8670919052179182ce230ba7f6c4af8338a20","observedToken":"FIELD_NOT_WHITELISTED","pass":true,"probeBundleSha256":"708d2f9b0018625464116ca70192e9042e00a8d2f6148a25e1caf6626df07044","probeId":"ND-ADV17-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-003.bundle.json","expectedToken":"NEGATIVE_COVERAGE_MISMATCH","mutatedPositiveSha256":"faf24d7a3874afc5eb4409cc5bc2a7c879ffd8fdac9530ad869ba4b6cf09a5a1","observedToken":"NEGATIVE_COVERAGE_MISMATCH","pass":true,"probeBundleSha256":"3d147757d9f032524006ed95add9e6bd514b97bff6b8014d7d5ca1209107c38a","probeId":"ND-ADV17-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-004.bundle.json","expectedToken":"ROUTE_PROOF_NOT_PASS","mutatedPositiveSha256":"fc7db04136bee809bc2a178c3cbba6d0f31da6a05d609ae611febe438c984b92","observedToken":"ROUTE_PROOF_NOT_PASS","pass":true,"probeBundleSha256":"efcc475cd5cea8098156dd80d16ed19c0812d223df3d8b3961e9dcc370790d32","probeId":"ND-ADV17-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-005.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:execution-transcript","mutatedPositiveSha256":"520faccf5a638ea8ebdd2714850aa2e956f3e75fe341fed21193534bd791d806","observedToken":"REQUIRED_INPUT_REF_ABSENT:execution-transcript","pass":true,"probeBundleSha256":"82dc3498715f782e91384fe2518b047ba71b93fbd20709118bacb1b6267f9644","probeId":"ND-ADV17-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-006.bundle.json","expectedToken":"CLOSED_AST_DIGEST_MISMATCH","mutatedPositiveSha256":"ed50cbd3aa470c6948eb14e951c9c9d2e176e91d34009de17d359b8b66e86875","observedToken":"CLOSED_AST_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"e60a1f423a73a0bb1336034123cdf55bdc1719e846354bfeb84043e0ebff74b5","probeId":"ND-ADV17-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/nd-adv17-007.bundle.json","expectedToken":"ENDPOINT_NOT_WHITELISTED","mutatedPositiveSha256":"ee21a1a6d597ef91e852f2c3f2021869c8f96bf7567557f9ba695bad33ac85e4","observedToken":"ENDPOINT_NOT_WHITELISTED","pass":true,"probeBundleSha256":"6a6051c241b9c100c87b368febeb14d3a6998deff32140e84c49c23c53fa6c59","probeId":"ND-ADV17-007"},{"classification":"negative-watcher","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/red-adv17-duplicate-endpoint-row.bundle.json","expectedToken":"WHITELIST_REGISTRY_INVALID","mutatedPositiveSha256":"17739ca08f83bee80ffe7a66d6f949ae1bb3fe9235387fe7a7ca4c0db1269a9d","observedToken":"WHITELIST_REGISTRY_INVALID","pass":true,"probeBundleSha256":"6d4be1c9305b05bee8aaba34d17cdd573682090bc056382b5621e2cd40752807","probeId":"RED-ADV17-DUPLICATE-ENDPOINT-ROW"},{"classification":"negative-watcher","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/positive.json .round3-selftest/adv17_01/red-adv17-malformed-extra-endpoint-row.bundle.json","expectedToken":"WHITELIST_REGISTRY_INVALID","mutatedPositiveSha256":"073d8b3414b808c9f51249329a834df9a1370af417b434e11a015d1489a72810","observedToken":"WHITELIST_REGISTRY_INVALID","pass":true,"probeBundleSha256":"aea63b2200db49ddf14c587818f51716e534a2c3e1792cab755eebc506c4ac46","probeId":"RED-ADV17-MALFORMED-EXTRA-ENDPOINT-ROW"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/add-unknown-critical-field.positive.json .round3-selftest/adv17_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"033aeed732b17964bb8cb242c26b7a0b79f031c7fee8c6e0bb40848af06d4580","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/add-output-digest-zero.positive.json .round3-selftest/adv17_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"df163329ed58d0cba7a0c2bfc8b861de91e4dbc7d33bd355518f2b55b7a264fb","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv17_01/validator.py .round3-selftest/adv17_01/add-createdat-not-decimal.positive.json .round3-selftest/adv17_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"6d530f76a1c209ce3a47c4da73edc3ad2f3aa523309265fa7eda379dac7e4287","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"5f332853c89b7f4e92e9f328fd4fcc61c050d3c924dcefb01f035ea7dfa70b27","validatorSha256":"a7c98f26bd0daa1f20689eeb7c721d1ae02f4ce701bd4471d13e29d52f7a066d"},{"allProbesPass":true,"amendmentBlobSha256":"6f54a105255a35f6181a5ea5b8d5533ead9d4b75f55b44a4bea2cc11f316cd69","amendmentPath":"docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md","artifactDirectory":".round3-selftest/adv19_01","committedTranscriptSha256":"e43fa6606303db6696283de735700b33b44950a06f52d5e47536bf3df6aa69ca","dependencyId":"DEP-ADV19-01","positiveSha256":"8fe815f364391d3e0c56d8da6b7bece6b7dfa2637b1eefd5ee9db83a0b8c1115","probeCount":"16","probes":[{"classification":"positive-control","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"8fe815f364391d3e0c56d8da6b7bece6b7dfa2637b1eefd5ee9db83a0b8c1115","observedToken":"PASS","pass":true,"probeBundleSha256":"1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-001.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","mutatedPositiveSha256":"940bbc8d333e4104455baa844ab530ff043a19e448248fb294437ec7113db17b","observedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","pass":true,"probeBundleSha256":"a93afc99f9af4d1e3df71f74054d2ac354059ce8c5f1d5e4a47c157dfc8e00ae","probeId":"ND-ADV19-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-002.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","mutatedPositiveSha256":"6224c21e58c725a2e961bfe151e75b38a085824902fb12f9e3b39016be5b8578","observedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","pass":true,"probeBundleSha256":"537c5e7634db495437632bead94363f1b65428b5f48d0e4181c57fc569f01cdf","probeId":"ND-ADV19-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-003.bundle.json","expectedToken":"ROWS_STREAM_DIGEST_MISMATCH","mutatedPositiveSha256":"ff27e2046f2c85f8e686d47f67c16f4d59b0da8a2a8ae7cf36e9022b7fe92d1f","observedToken":"ROWS_STREAM_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"7f15cb662b5d79109550de24ff74ff99bbcc8f1c2981c6150dfa6a292babb004","probeId":"ND-ADV19-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-004.bundle.json","expectedToken":"ORDINAL_ORIGIN_INVALID","mutatedPositiveSha256":"10085edad7340af2f3309e1a9ee1ae2e5434a221cf6939e22f359489b05cfed9","observedToken":"ORDINAL_ORIGIN_INVALID","pass":true,"probeBundleSha256":"62035a19437a389f740f520daf58eab7b691ab27b77596891da08b2cfb486e22","probeId":"ND-ADV19-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-005.bundle.json","expectedToken":"ORDINAL_DENSITY_MISMATCH","mutatedPositiveSha256":"af164958b49e5fd77b33e505f072bfddfce5bbe475a9b87d739b38caf60e2902","observedToken":"ORDINAL_DENSITY_MISMATCH","pass":true,"probeBundleSha256":"2d0c07bc3f3aa3f0f27e8cdb8e8edcb49afb7ae49e260a025dfdbfbd69cb9dcc","probeId":"ND-ADV19-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-006.bundle.json","expectedToken":"MOVEMENT_ORDER_INVALID","mutatedPositiveSha256":"fb911c73a3b3d5592296a31739563bc36569b1671d8262b9877835e4ef639105","observedToken":"MOVEMENT_ORDER_INVALID","pass":true,"probeBundleSha256":"872523e63ca81ddb779a9511acdc4e318502b145b49df4a9d3724df093656dd2","probeId":"ND-ADV19-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-007.bundle.json","expectedToken":"ORDINAL_DENSITY_MISMATCH","mutatedPositiveSha256":"2e81575edd1375442f51e3e773c31c0776890dff2dbe497a2a829ab0d2bc320c","observedToken":"ORDINAL_DENSITY_MISMATCH","pass":true,"probeBundleSha256":"5bf159964398d3aa1521a7276d545821d78061bbd4924845668aa8f9b8faa211","probeId":"ND-ADV19-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-008.bundle.json","expectedToken":"ORDINAL_DUPLICATE","mutatedPositiveSha256":"0e2b02b74b99ce91137d20b61e1b37f5019fe17fe726de08d6ffce6ab1258215","observedToken":"ORDINAL_DUPLICATE","pass":true,"probeBundleSha256":"30d61f1b2b3fe181ded44428ad3add7bba8f91beaf7983dc4476f4c859b0f46c","probeId":"ND-ADV19-008"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-009.bundle.json","expectedToken":"MANIFEST_BINDING_MISMATCH","mutatedPositiveSha256":"b4cc14d9fd02659d0010844e84b2fc6ebe53acc0176c02c66b1a1171fe7ce993","observedToken":"MANIFEST_BINDING_MISMATCH","pass":true,"probeBundleSha256":"b954e08aef66600b81842250ae0abcead79c1f9da07bcfc334fa7da99d4cf6bf","probeId":"ND-ADV19-009"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/nd-adv19-010.bundle.json","expectedToken":"ALLOCATOR_HIGHWATER_MISMATCH","mutatedPositiveSha256":"bbf8eeba61d5d9fac7400a36f3380c082fa11be23420bde91a08c8d1352121f4","observedToken":"ALLOCATOR_HIGHWATER_MISMATCH","pass":true,"probeBundleSha256":"b9da86599de71cedfa0611c04e6aa679215f76d0c9a28233a2c480d29ff7a85c","probeId":"ND-ADV19-010"},{"classification":"negative-watcher","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/red-adv19-nested-manifest-count-type.bundle.json","expectedToken":"MANIFEST_ARTIFACT_INVALID","mutatedPositiveSha256":"3664c3171401fe478c2f8118ed23f3cec177191ea50d912c7ffa8e9a82c2c021","observedToken":"MANIFEST_ARTIFACT_INVALID","pass":true,"probeBundleSha256":"96c40682f417d253c0a3546684becc2a6b9edc3b0077e47ee1bdc118e7b1ef11","probeId":"RED-ADV19-NESTED-MANIFEST-COUNT-TYPE"},{"classification":"negative-watcher","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/positive.json .round3-selftest/adv19_01/red-adv19-summary-only-manifest-reference.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","mutatedPositiveSha256":"637ea24d939180047a70b78a097f3ac76e879f9bd0f0e7cf175c61f5e97f124c","observedToken":"REQUIRED_INPUT_REF_ABSENT:rows-artifact","pass":true,"probeBundleSha256":"09c1f215515761203355b76f7dfc899ec521e4c946ae4a98e1e146723535352e","probeId":"RED-ADV19-SUMMARY-ONLY-MANIFEST-REFERENCE"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/add-unknown-critical-field.positive.json .round3-selftest/adv19_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"ebe2df00f1864116cb556131dc27473f3d2f5a1670cf26a0bf53d8f2262d0b4f","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/add-output-digest-zero.positive.json .round3-selftest/adv19_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"c62c2808440d0dc2fd742909f37caf78fdc3da60ae4f2472c5d8c38779885381","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/adv19_01/validator.py .round3-selftest/adv19_01/add-createdat-not-decimal.positive.json .round3-selftest/adv19_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"fe770a77dd9eb66061c86f0d81017c6ea1c6b1a152792eba423778ef570a7bbc","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"1162baae70766fa818c7addd7d9306791dcdd61e67195f67e0646da95c40df39","validatorSha256":"39959fddbb7f68018b3ec2058f034e659b4368334c098139ae7bd8496dcf1aa1"},{"allProbesPass":true,"amendmentBlobSha256":"1a79902e802caa2918199d79cb2aae6124b3578f2771dc275e24717ce73bcd5c","amendmentPath":"docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md","artifactDirectory":".round3-selftest/env_01","committedTranscriptSha256":"0f502194318722d4b0ae694c41d0465a0b82f5ca1a136e22d0a50b1efbeb5666","dependencyId":"DEP-ENV-01","positiveSha256":"7d0c17a86bdc0156804c20fb510a24e5b24cb8e0b209acbbd740a937ab4572ab","probeCount":"17","probes":[{"classification":"positive-control","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"7d0c17a86bdc0156804c20fb510a24e5b24cb8e0b209acbbd740a937ab4572ab","observedToken":"PASS","pass":true,"probeBundleSha256":"e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-001.bundle.json","expectedToken":"LOCATOR_GRAMMAR_INVALID","mutatedPositiveSha256":"33663d9b4493b69bd274f150ea5b340b0e03c450c7c645ce9c9a8dd3a59ac88d","observedToken":"LOCATOR_GRAMMAR_INVALID","pass":true,"probeBundleSha256":"f35044789c590b72ae6e9caa1d6c9147789f849eebc4f3c0e84fc3e24a6d4341","probeId":"ND-ENV-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-002.bundle.json","expectedToken":"PAYLOAD_BYTES_MISMATCH","mutatedPositiveSha256":"b1c7f3977d1d7b4e9a03d687d3c8459f6654109ccd9e910416724f61005bdf22","observedToken":"PAYLOAD_BYTES_MISMATCH","pass":true,"probeBundleSha256":"986f27a9c406d3df257e5e7f31bc953d20368ad24c634568a4bd898175393618","probeId":"ND-ENV-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-003.bundle.json","expectedToken":"PAIRING_DIGEST_MISMATCH","mutatedPositiveSha256":"ec8ad2dd065fb9ca07f351c279474ce71397b438780995d536c436db826eb8f7","observedToken":"PAIRING_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"97cb9c34e50b1edec3979e1c97c5dc291fa05f9c178e276b71f3f873294b78e7","probeId":"ND-ENV-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-004.bundle.json","expectedToken":"REQUIRED_INPUT_REF_ABSENT:detached-payload","mutatedPositiveSha256":"82a156ee9a85aec4216a49f16af43f1eeb0bd4203c08dbae212cf04f3c30a61c","observedToken":"REQUIRED_INPUT_REF_ABSENT:detached-payload","pass":true,"probeBundleSha256":"bea7b7583e688e91ee56b1fd0f03c58414d58236ec36f5f4e3e5c583bb08c738","probeId":"ND-ENV-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-005.bundle.json","expectedToken":"PUBLISH_STATE_MISMATCH","mutatedPositiveSha256":"9dc09d5a30cf239908d8d7c2f6572b0a70f653d812a958330ff3a571ce927e5e","observedToken":"PUBLISH_STATE_MISMATCH","pass":true,"probeBundleSha256":"d7cde197a8be1725d541edb2b7f51e2e8a9b2059b2cfb48b4655eb5739a48773","probeId":"ND-ENV-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-006.bundle.json","expectedToken":"PUBLISH_JOURNAL_DIGEST_MISMATCH","mutatedPositiveSha256":"7218938321f4c8a784687413842e6aec37c58071bb1dbb47b3afcec257f2f305","observedToken":"PUBLISH_JOURNAL_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"0b370c1b204c8bde886f0c087015a55b0795e237a177ec3b7e97cc4c8355f6e4","probeId":"ND-ENV-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-007.bundle.json","expectedToken":"PUBLISH_TRANSITION_ILLEGAL","mutatedPositiveSha256":"c61cd31b579676773a64d547a8d496c6fad21f8a8d053c8a32d3c07f1b5d2065","observedToken":"PUBLISH_TRANSITION_ILLEGAL","pass":true,"probeBundleSha256":"348bac1b9de17180d2f642cbf7f7ec1dc53a8b33de2d4859df41267a3e3c3364","probeId":"ND-ENV-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-008.bundle.json","expectedToken":"RECOVERY_MATRIX_INCOMPLETE","mutatedPositiveSha256":"bc27fd96cb9dd602371b68fb303a9c9904375d9bd6c619678e3a996622e5bbef","observedToken":"RECOVERY_MATRIX_INCOMPLETE","pass":true,"probeBundleSha256":"dd326007fcd2cad4e3fdccf5e864c8f924189e7460daff03a61803dd6722d9cb","probeId":"ND-ENV-008"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/nd-env-009.bundle.json","expectedToken":"EVIDENCE_OBJECT_MISSING:detached-payload","mutatedPositiveSha256":"7d0c17a86bdc0156804c20fb510a24e5b24cb8e0b209acbbd740a937ab4572ab","observedToken":"EVIDENCE_OBJECT_MISSING:detached-payload","pass":true,"probeBundleSha256":"862d32644ecec28554daeedac60eee33a1eb9e869a18f6b3bf3b9e8af6aa998e","probeId":"ND-ENV-009"},{"classification":"negative-watcher","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/red-env-arbitrary-envelope-bytes.bundle.json","expectedToken":"ENVELOPE_ARTIFACT_INVALID","mutatedPositiveSha256":"a165655daaa4db1672ce4ab025fd51a6efe0d2aac48bf4e2a0819fc298c6543d","observedToken":"ENVELOPE_ARTIFACT_INVALID","pass":true,"probeBundleSha256":"032c51a9d315336dce1e711fae9480ab6af0bdb75a892e6697e8c8527b96cf5c","probeId":"RED-ENV-ARBITRARY-ENVELOPE-BYTES"},{"classification":"negative-watcher","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/red-env-bogus-resolution-nonpublished.bundle.json","expectedToken":"PUBLISH_RESOLUTION_SEMANTICS_MISMATCH","mutatedPositiveSha256":"8da9385b4b26a2888ee4fd5ca5da793a158cc33d3d34a08829385f7ba23983d0","observedToken":"PUBLISH_RESOLUTION_SEMANTICS_MISMATCH","pass":true,"probeBundleSha256":"2d16d2670ddf617f2c58838fa56b605d962e46ec605686dea6a7d3eb9a652522","probeId":"RED-ENV-BOGUS-RESOLUTION-NONPUBLISHED"},{"classification":"negative-watcher","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/red-env-nested-journal-count-type.bundle.json","expectedToken":"PUBLISH_JOURNAL_INVALID","mutatedPositiveSha256":"fe3d71bab6fa8669a2d53462eabeb740a0ad497f5c9e8182acebcd3755b640ca","observedToken":"PUBLISH_JOURNAL_INVALID","pass":true,"probeBundleSha256":"9ac559bf4a5291407820eb0bd369ec04e044e0b643dd15a4d198339c8898a07c","probeId":"RED-ENV-NESTED-JOURNAL-COUNT-TYPE"},{"classification":"negative-watcher","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/positive.json .round3-selftest/env_01/red-env-publish-skips-history.bundle.json","expectedToken":"PUBLISH_INITIAL_STATE_INVALID","mutatedPositiveSha256":"67e80472744d53873e91863a5e2c2d9e767ae212a15a2a6277463c34b1e1d37e","observedToken":"PUBLISH_INITIAL_STATE_INVALID","pass":true,"probeBundleSha256":"91fcdfd1bc536eb32d500737f3073474c73058da1d9bc9bcaba8bee68353f0ac","probeId":"RED-ENV-PUBLISH-SKIPS-HISTORY"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/add-unknown-critical-field.positive.json .round3-selftest/env_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"50a7b151ba9a97225a953277bd6f4b26be9ad818103d7954b1b6f22bf34515ef","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/add-output-digest-zero.positive.json .round3-selftest/env_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"83abeae9add61d842519691aca00e527567edc74bf1e140c875c1dad457d6e03","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/env_01/validator.py .round3-selftest/env_01/add-createdat-not-decimal.positive.json .round3-selftest/env_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"acc7cc1bdaf0d24390496bf18654fac1ca164923b1c5460d70feb96880e78f89","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"e85f3c152073d86eab0bb48306c81b980c8736721b1f89c1b82c37137c840a64","validatorSha256":"7052b30f22a72e587670e6d8bd7bf19d0dbe0453762196b34779c6c9a6262a29"},{"allProbesPass":true,"amendmentBlobSha256":"e176c46db6c2582ebd35b345d84c93a085d62daead7d4ec6710a76a14e72365c","amendmentPath":"docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md","artifactDirectory":".round3-selftest/tax_01","committedTranscriptSha256":"c584872122085568c2f1ab765ae5b0909b754481ab785f484e5cd3e2fdf41a36","dependencyId":"DEP-TAX-01","positiveSha256":"a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0","probeCount":"12","probes":[{"classification":"positive-control","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/bundle.json","expectedToken":"PASS","mutatedPositiveSha256":"a27fb1bf46e07ee4ed1ea60581ce4966a520b2a5face35bee01c7a5dff0f1ea0","observedToken":"PASS","pass":true,"probeBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","probeId":"POSITIVE-CONTROL-BASE"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-001.bundle.json","expectedToken":"TUPLE_ADMISSIBILITY_MISMATCH","mutatedPositiveSha256":"85f6323f8cb51552a26d15af5d773860a0dfcd9913bbe9bcd5c1237f3f68badb","observedToken":"TUPLE_ADMISSIBILITY_MISMATCH","pass":true,"probeBundleSha256":"18c8e01b531a16b7766b30aa126c831eab64e1c975567ff36c902f4a98abea21","probeId":"ND-TAX-001"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-002.bundle.json","expectedToken":"TUPLE_ADMISSIBILITY_MISMATCH","mutatedPositiveSha256":"881b5abe7c82b2c49e29d3db16ac36d567d2455dbe06f53a85e42f19aa8bf926","observedToken":"TUPLE_ADMISSIBILITY_MISMATCH","pass":true,"probeBundleSha256":"14657c1471dc2b0988b50d602781f13c498c173d0583090ef95d88ce863ec6c7","probeId":"ND-TAX-002"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-003.bundle.json","expectedToken":"TUPLE_ADMISSIBILITY_MISMATCH","mutatedPositiveSha256":"289867bdf90ecb5f714a1c0a36e3c0cbf871ac85fdb17067b53d4f11fb814620","observedToken":"TUPLE_ADMISSIBILITY_MISMATCH","pass":true,"probeBundleSha256":"a1a61b844f4146f7c7ad48a53682f59cb9136573d12cb1b02faefbd862841fa1","probeId":"ND-TAX-003"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-004.bundle.json","expectedToken":"TUPLE_ADMISSIBILITY_MISMATCH","mutatedPositiveSha256":"1ee029054983e97dc06758ea1f6b9a86e3e5b42c0371e684abbf52cfeae01638","observedToken":"TUPLE_ADMISSIBILITY_MISMATCH","pass":true,"probeBundleSha256":"137e65fddbbe2fafc6da935459fe1a2cecc65ba98908a96151e7e4b6eeba9181","probeId":"ND-TAX-004"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-005.bundle.json","expectedToken":"TUPLE_ADMISSIBILITY_MISMATCH","mutatedPositiveSha256":"f3ac175bc73390c4e757be328fdeac76e9527bcc26a6d27c8fb724dff1e54d1f","observedToken":"TUPLE_ADMISSIBILITY_MISMATCH","pass":true,"probeBundleSha256":"6bc3fb2fc2608eb902f465e7db6a58083cf16f549b59361710cf32875369f2ae","probeId":"ND-TAX-005"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-006.bundle.json","expectedToken":"TRACK_PAIR_MISMATCH","mutatedPositiveSha256":"b8f0ecc9c19068d6eaf9fa947749f37b21a7d7d257b0b71337ee0e4c4537b110","observedToken":"TRACK_PAIR_MISMATCH","pass":true,"probeBundleSha256":"cb9d83554a958cb48e005029a9212edfe6a48533b5fdd282f99a1c6efce93ea3","probeId":"ND-TAX-006"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-007.bundle.json","expectedToken":"OWNER_LEGACY_MAPPING_MISMATCH","mutatedPositiveSha256":"905491ade065bfd5506814533e0c9043f1e1b16382b5515453989f0d37c79c09","observedToken":"OWNER_LEGACY_MAPPING_MISMATCH","pass":true,"probeBundleSha256":"8c2a519b933dc0c326fb572e4e931931cf5613494a7aabad3da6c5a9744b60ac","probeId":"ND-TAX-007"},{"classification":"negative-reviewer-r1-external-fixture","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/positive.json .round3-selftest/tax_01/nd-tax-008.bundle.json","expectedToken":"BAD_FIELD:mutationOverlay","mutatedPositiveSha256":"35460e9dbdf54a3dcc32a76c580a7387875360e450e5e67d7ae54a5a76c3538e","observedToken":"BAD_FIELD:mutationOverlay","pass":true,"probeBundleSha256":"62d2f650e38481c9e091f4412b98f19ea3bd4511325a8bdeb35473278e598792","probeId":"ND-TAX-008"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/add-unknown-critical-field.positive.json .round3-selftest/tax_01/bundle.json","expectedToken":"UNKNOWN_FIELD:unexpectedCriticalField","mutatedPositiveSha256":"975e386ee94dc0559e250d43fc27e72149f5a684063f093e8eb1d9f4741d82ba","observedToken":"UNKNOWN_FIELD:unexpectedCriticalField","pass":true,"probeBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","probeId":"ADD-UNKNOWN-CRITICAL-FIELD"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/add-output-digest-zero.positive.json .round3-selftest/tax_01/bundle.json","expectedToken":"OUTPUT_DIGEST_MISMATCH","mutatedPositiveSha256":"be33d55d2606e505e955166c3d06ecab7e07ce1e4e3a79a8921f6ed6cff89314","observedToken":"OUTPUT_DIGEST_MISMATCH","pass":true,"probeBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","probeId":"ADD-OUTPUT-DIGEST-ZERO"},{"classification":"negative-additional-mutation","command":"python .round3-selftest/tax_01/validator.py .round3-selftest/tax_01/add-createdat-not-decimal.positive.json .round3-selftest/tax_01/bundle.json","expectedToken":"BAD_FIELD:createdAtUtcMicros","mutatedPositiveSha256":"67466e8ddaa55ba8c243ca566e1e199de930dd78ff84ebed8b0a39a2cd27083c","observedToken":"BAD_FIELD:createdAtUtcMicros","pass":true,"probeBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","probeId":"ADD-CREATEDAT-NOT-DECIMAL"}],"validationBundleSha256":"1849d11f74e6f000d0dbb5c89bb55c8fbe61063f28f67b2e3742d0f9a1b7574c","validatorSha256":"ddae91d5d4d157606182bba70687086e4653e729453081f9e869e51bd40267bd"}],"baseDirectory":".round3-selftest","executionMode":"VALIDATORS_EXTRACTED_FROM_COMMITTED_GIT_BLOBS","generatedAtUtcMicros":"0","probeCount":"115","schema":"crossdesign-round3-adversarial-selftest.v1"}
```

DEP-XG25-01 proof coverage resolution exact (XCSEAM-R1-03 remediation): `LANE25-R2-B01..B09` coverage entries menunjuk typed coverage artifact `kasir-sendiri.lane25-r2-docs-contract-coverage.v1` (canonical digest `603f0a5cfea5a7ebc9fe13810cdc4bee2b61f3c9cb7c8609117e85148da8930f`, embedded machine object di `docs/ops/trust-cas-cross-contract-seam-r1-2026-12.md` section 3.6A). Artifact itu memetakan setiap exact requirement id ke digest-pinned trust runbook evidence tokens + round-15 review ref, sehingga coverage machine-resolvable per requirement — bukan prose verdict. Status artifact `SATISFIED_DOCS_CONTRACT` adalah docs-contract coverage saja dengan non-claims eksplisit (`NOT_EXECUTABLE_VERIFICATION`/`NOT_PRODUCTION_GO`/`NOT_REGISTRY_RATIFIED`); ia tidak mengubah `OWNER_DECISION_ABSENT`/`STILL_BLOCKED` status dependency ini, dan `LANE25-R2-B10`/`XG-25` tetap `BLOCKED` tanpa proof ref.

DEP-REG current precondition R4 exact: registry R5 candidate reference boleh dicatat dengan `authorityState=AMENDMENT_CANDIDATE_NON_AUTHORITATIVE`; finalReportStatus wajib `STILL_BLOCKED`. Digest artifact-CAS lama yang dipin registry tidak lagi current setelah amendment ini; refresh registry/revalidation artifact adalah prerequisite proof, bukan optional note.

## 16. Gate traceability matrix

| Kontrak section | Gate register | Sumber authoritative asli | Apa yang ditutup di sini | Apa yang tetap open |
|---|---|---|---|---|
| 3 | XG-16 | copy-forward owner decision 3; copy-forward §14; governance §5; EM6 §4.1.1; runbook artifact-root rules | struktur opsi lengkap + consequence + evidence wajib | pilihan owner + preflight production actual |
| 4 | XG-16 (impl) | EM6 §4; federated §9/§11 | opsi bentuk CAS + catatan amendment cost | pilihan owner + measurement dedupe |
| 5 | XG-23 | federated §11.2/§11.6; OG-FB-07; backup runbook §7; governance §4.3.3 | opsi independence/quorum/write model + interaction USB gap | pilihan owner + replication implementation |
| 6 | XG-23 | federated §11.2 | opsi degraded exact | pilihan owner + escalation implementation |
| 7 | XG-23 | federated §11.4/§11.7 | opsi interval/depth + cost model | pilihan owner + measurement sweep |
| 8 | XG-23 | OG-FB-07 (`restoreWindowMinutes`); federated §11.5/§11.8 | measurement inputs + consequence per kelas window | angka owner + drill proof |
| 9 | XG-23 | OG-FB-07 drill artifact; backup runbook §8/§9 | drill oracle diperluas ke loss/trust/custody/composite/control-export/environment/legal-hold + cadence options | pilihan owner + drill execution + upstream oracle amendments |
| 10 | XG-17 | copy-forward owner decision 4/§15.3/§20.14; governance §6/§11 (termasuk §11.1 sebagai default **maksimum**); EM6 R3-02/G-R3-D; EM7+ §2.3/§5.3 | model dua sumbu MIN-R/MAX-R exact per class; dedupe global-vs-per-family; encryption depth options; destruction binding | semua angka MIN-R/MAX-R/pilihan owner |
| 11 | XG-06 (relocation/cleanup EM6); XG-17 (copy destruction) | EM6 R3-09/§4.1.1; governance §8 | unified vs per-family + approval model options | pilihan owner pada R4 entries masing-masing (+possible EM6 versioning lane) |
| 12 | XG-16/17/23 | copy-forward §13/§20.12 verbatim + complexity matrix; EM6 disk notes | formula §20.12 diadopsi strict + superset artifact-family terms | measurement rehearsal actual |
| 13 | XG-17/XG-06 | copy-forward §15.3; EM6 R3-02/R3-10; ADV-14/C-16 unresolved; backup retention precedent | cleanup evidence fields + sweep options + dependency marker exact | pilihan owner (+implementation bila sweep); amendment upstream untuk faithfulness/recovery |
| 1 | XG-16/17/23 (inventory dependency) | ADV-06 registry; EM7+ §2.3/§5.3; runbook frozen HEAD; reconciliation matrix §3 | storage-scope coverage diperluas (F-DB/F-TRC/F-OPS) + explicit blocked states + metadata minimum | central `crossdesign-artifact-registry.v1`, machine schemas/vectors, amendment upstream untuk rows absent/proposal/blocked |
| 14 | XG-16/17/23/06 | owner-packet R4 canonical entries | routing canonical + penarikan usulan D7-D9a + mapping decision-support | pengisian owner pada R4 |
| 15 | XG-16/17/23/25 + ADV closure | machine-check audit CP0/CP1; WS-04 adversarial B10; ADV register | hard-dependency STOP matrix exact + fixture-only boundary | upstream amendments/owner decisions/executable validators |

## 17. Out of scope dan non-claims

1. Dokumen ini **bukan** keputusan owner. Tidak ada opsi yang dipilih; tidak ada angka owner-open yang diisi.
2. **Bukan implementation-ready claim.** Seluruh invariant dirangkum dari desain authoritative; belum ada implementation yang membuktikan storage contract ini executable. Implementation tetap frozen dan mengikuti sequencing rekonsiliasi §5.
3. **Bukan production GO** dan tidak menurunkan/menaikkan gate mana pun pada XG-01..XG-28.
4. Tidak merancang ulang backup encryption/key custody architecture; interaction dengan `docs/runbooks/backup-key-custody.md` dicatat sebagai consequence, bukan perubahan.
5. Tidak mengubah EM6/boundary/federated/copy-forward artifact schemas. Opsi yang menyiratkan perubahan schema (O-CAS1/2 untuk EM6, O-REL1) dinyatakan explicit memerlukan amendment/versioning lane tersendiri.
6. Tidak menutup upstream blocker ADV-05/06/11/12/13/14/15/17/19, Lane-25 R2-B10 executable hard gate/owner/implementation gates, WS-04 B1–B10, central artifact registry, detached envelope transport, schema `xm-anchor-binding-manifest`, atau consumption binding. Lane-25 R2-B01..B09 hanya diakui satisfied sebagai docs-contract proof trust round-15, bukan executable closure; dependency itu dinyatakan exact pada section 15/15.1 sebagai STOP/fail-closed, bukan closure palsu.
7. Tidak memutuskan owner gate lain (XG-06 workspace retention detail EM6, XG-18 freeze budget, XG-25 signing custody) walau berinteraksi; interaction dicatat, ownership tidak diambil.

## 18. Verifikasi lane docs-only

Verifikasi lane ini dicatat pada `docs/reviews/artifact-cas-retention-r1-2026-12.md` section verifikasi, termasuk output `npm run verify` exact. Karena lane docs-only, verify membuktikan baseline repo/test suite tetap hijau; ia bukan bukti implementation dan bukan production readiness evidence.
