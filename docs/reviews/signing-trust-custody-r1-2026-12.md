# Review R1 — signing/trust custody evidence packet — 2026-12

Tanggal: 2026-12
Lane: `x/plan-trust-custody-evidence`
Status: **design review/changelog docs-only; bukan owner approval; bukan implementation-ready claim; bukan production GO**

## 1. Ringkasan

Lane ini membuat paket desain operational evidence contract untuk XG-25 dan boundary trust bundle dalam dua deliverable utama:

1. `docs/ops/signing-trust-custody-runbook-2026-12.md` — operational runbook/kontrak evidence machine-checkable;
2. `lane-prompts/post-migration/25-signing-trust-custody.md` — dispatch prompt untuk lane implementation masa depan.

Dokumen ketiga ini adalah review/changelog lane. Tidak ada implementation code yang diubah.

## 2. Verifikasi repo, HEAD, dan anchor

Sebelum penulisan, lane memverifikasi:

```text
pwd                    C:/Users/patri/.t3/worktrees/kasir-sendiri/x-plan-trust-custody-ev-8a15efa1ed25695e
git rev-parse HEAD     5c9cc5f7d8c181d621c17f584081702105c21aa3
expected base          5c9cc5f7d8c181d621c17f584081702105c21aa3
git remote             origin https://github.com/rinopatrick/kasir-sendiri.git
branch                 x/plan-trust-custody-evidence
merge-base check       base adalah ancestor HEAD / HEAD tepat pada base
```

Karena repo, remote, HEAD, dan anchor cocok, lane dilanjutkan. Ketiga target file awalnya tidak ada, sehingga tidak ada overwrite dokumen existing.

## 3. Authority yang dibaca dan dipakai

Dokumen berikut dipakai sebagai authority/konteks, bukan disalin sebagai semantic authority baru:

1. `docs/reviews/ws03-cross-design-reconciliation-2026-12.md` — terutama artifact matrix, sequencing non-circular §5, register XG-25, C-17, residual risk signing custody;
2. `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` section 9 — `archive-cutoff-trust-bundle.v1`, signature payload exact, key epoch/custody/witness validation, verifier pipeline;
3. `docs/reviews/archive-boundary-amendments-r2-2026-12.md` ABR2-09;
4. `docs/decisions/0021-exact-money-evidence-signing-boundary.md`;
5. `docs/runbooks/backup-key-custody.md`;
6. `docs/reviews/key-custody-validation-2026-12.md`;
7. `docs/reviews/trust-anchor-key-substitution-fix-2026-12.md`;
8. `docs/ops/production-copy-governance-2026-12.md`;
9. `docs/ops/em6-streaming-redesign-2026-12.md` R3-09;
10. `docs/ops/copy-forward-engine-design-2026-12.md` terutama artifact root/data protection/retention/destruction context;
11. `docs/ops/owner-decision-packet-2026-12.md` D3 dan `docs/ops/owner-execution-playbook.md` custody guidance;
12. lane prompts 20/21 sebagai konvensi precondition, STOP conditions, acceptance, dan implementation dispatch.

## 4. Design positions utama

### 4.1 External trusted fingerprint tetap root operational terkecil

Runbook menegaskan bahwa fingerprint trusted harus dibaca dari owner-controlled custody evidence/write-protected/offsite catalog, bukan database atau artifact root yang sedang diverifikasi. Ini mengikuti ADR 0021 dan fix key-substitution: fingerprint direcompute dari SPKI DER public key sebelum signature diverifikasi. `sourceClass` dibuat controlled/exact: hanya `owner-controlled-custody-record`, `write-protected-catalog`, `offsite-catalog`, atau `owner-controlled-other-approved` yang production-valid; `artifact-root`/`database-under-verify` dapat dicatat sebagai diagnostic incident tetapi tidak pernah pass.

Konsekuensi penting: signature pada custody catalog/transcript hanya tamper-evidence operational. Self-signed catalog tidak dapat menjadi root yang mengangkat fingerprint attacker menjadi trusted.

### 4.2 Custody catalog external melengkapi registry database

Catalog baru `kasir-sendiri.signing-key-custody-catalog.v1` dirancang sebagai external append-only/versioned record dengan:

- `catalogSequence` + `previousCatalogDigest`;
- `epochOrdinal` monotonic;
- exactly-one-active per `(installationId,environment,evidence-signing)` untuk operational-pass/production signing; zero-active hanya incident/maintenance state yang blocking;
- public key PEM + fingerprint recompute;
- valid-from/until transcript digests, dengan activation/registration transcript wajib menautkan generation/capture evidence atau owner-approved generation-provenance deviation;
- rotation/compromise witness digests;
- environment separation dan no fingerprint reuse.

Ini tidak mengubah `backup_key_epochs` implementation existing. `epochOrdinal` adalah external monotonic ordering yang harus diadaptasi implementation lane; database epoch id tetap opaque identifier.

### 4.3 Fixture/rehearsal/production dipisahkan sebagai trust boundary

Desain melarang reuse fingerprint/key lintas environment. Fixture boleh ephemeral; rehearsal boleh production-shaped tetapi tetap non-production authority; production memerlukan owner custody ceremony nyata. Evidence rehearsal tidak pernah dapat upgrade silent menjadi production.

### 4.4 Witness transcript adalah operational evidence, bukan bukti fisik magical

Schema `kasir-sendiri.signing-key-ceremony-transcript.v1` mengikat transcript sequence/previous digest, ceremony kind, participants, procedure digest, execution context, ordered checks, artifact refs, deviations, secret scan, controlled witness mode/method, attestation artifact ref, dan chain digest. Bare participant label tidak cukup untuk production independent witness. Ini membuat transcript machine-checkable, tetapi dokumen tetap jujur bahwa JSON tidak dapat membuktikan kehadiran fisik atau niat manusia.

Default production adalah independent witness. Solo-owner custody hanya sah bila owner membuat approved deviation tertulis; lane tidak memutuskan itu.

### 4.5 Domain separation dibuat eksplisit untuk evidence baru

Evidence family baru memakai preimage exact:

```text
utf8(domainLabel) || 0x00 || raw32(contentDigest)
```

Domain labels dipisah untuk catalog, transcript, artifact custody event, dan verification report. Boundary manifest/closure labels authoritative tetap tidak diubah.

Exact-money operator evidence pada HEAD tidak ditulis ulang atau diklaim ulang sebagai boundary artifact. Ia diperlakukan sebagai legacy logical domain tersendiri yang hanya boleh diadaptasi read-only/compatibility oleh implementation lane.

Canonicalization operational sengaja dikunci ke `kasir-sendiri-canonical-json-sha256-v1` exact dari archive authority, bukan “mirip secara konsep”. Notation binary juga dikunci: `raw32` adalah 32 byte digest binary/hasil hex decode, `\0` adalah satu byte NUL, dan JSONL newline hanya transport framing yang tidak ikut object digest. Ini menutup ambiguity implementasi yang dapat membuat verifier/generator tidak byte-compatible.

### 4.6 Artifact custody ledger melengkapi native sidecars

Schema `kasir-sendiri.artifact-custody-event.v1` memakai JSONL canonical events dengan sequence, previous digest, artifact content binding, critical action witness refs, owner decision refs, native evidence refs, dan chain-head recompute.

Ledger ini sengaja tidak menggantikan `em6-relocation-event/v1`, copy governance forms, backup verification evidence, atau copy-forward artifact contracts. Ia adalah cross-artifact custody companion yang mereferensikan native evidence by digest. Event tidak dapat mengesahkan content mismatch; bytes/content digest tetap authority.

### 4.7 Key-copy custody mendapat aturan terpisah dari artifact custody

Private-key copy movement, duplication, in-use window, destruction, dan unaccounted-copy response diatur tanpa pernah mencatat private key atau hash private key. Hash private key sengaja dilarang karena unnecessary secret-derived evidence.

### 4.8 Owner policy tidak diputuskan agent

Desain tidak memilih media production, holder, rotation cadence, independent-vs-solo witness final, copy count, retention deadline, encryption policy, artifact root, atau destruction method. Machine schema membawa policy refs/digests agar verifier dapat menilai compliance setelah owner memutuskan.

## 5. Coverage matrix atas permintaan lane

| Requirement | Lokasi kontrak |
|---|---|
| signing key generation/custody | runbook §6, §7.2, §6.3; lane prompt workstreams B/C |
| external trusted fingerprint | runbook §4, §5.4, §7.3–7.4; lane prompt workstream D/F |
| witness transcript | runbook §5.5, §7; lane prompt workstream C |
| key epoch monotonicity | runbook §5.4, §6.1–6.2; lane prompt workstream B |
| rotation/compromise handling | runbook §7.5–7.6; lane prompt workstreams B/C/D |
| domain separation | runbook §5.3; lane prompt workstream D |
| signer ceremony | runbook §7.3; lane prompt workstream D |
| verifier ceremony | runbook §7.4; lane prompt workstream F |
| artifact custody | runbook §5.6, §7.7–7.9; lane prompt workstream E |
| relocation | runbook §7.7; lane prompt workstream E |
| backup | runbook §7.8; lane prompt workstream E |
| destruction | runbook §7.9 dan §6.3; lane prompt workstream E |
| owner/operator roles | runbook §2; lane prompt preconditions/non-goals |
| machine-checkable evidence schema | runbook §5.2–5.8; lane prompt workstreams A/B/C/E/F |
| negative drills | runbook §8 ND-01..ND-30; lane prompt workstream G/test plan |
| STOP conditions | runbook §9; lane prompt STOP CONDITIONS |
| fixture/rehearsal/production separation | runbook §3.2; lane prompt dependency contract/test plan |
| no secrets in repo | runbook §1.2/§10; lane prompt preconditions/workstream G/acceptance |

## 6. Deliberate non-decisions dan residual gaps

Lane ini sengaja tidak memutuskan atau mengklaim hal berikut:

1. owner D3 production custody: media, holder, rotation cadence, fingerprint distribution, loss/theft response;
2. independent witness vs solo-owner deviation production;
3. XG-15 backup key epochs/config reuse vs rotation post-cutover;
4. XG-16 approved artifact root/path ceiling/filesystem behavior;
5. XG-17 retention/encryption/destruction policy;
6. production migration/cutover GO/XG-28;
7. implementation readiness — lane prompt adalah dispatch draft/contract, tetapi implementation belum ada dan owner dispatch belum diberikan;
8. production key ceremony/evidence — belum dilakukan;
9. physical custody proof — schema merekam attestations tetapi tidak membuktikan realitas fisik;
10. host/binary/operator invocation compromise — tetap residual threat boundary.

Gap existing yang tetap relevan dari `docs/reviews/key-custody-validation-2026-12.md`: lifecycle variables uninitialized, external replacement key prerequisites incomplete, rotation custody template missing, non-linear runbook ambiguity, dan external generation overwrite/ACL hygiene. Lane implementation 25 tidak boleh menganggap gap itu tertutup hanya karena contract baru ada.

## 7. Self-review terhadap failure modes desain

| Risiko desain | Mitigasi dalam dokumen | Residual |
|---|---|---|
| Catalog self-trust circularity | Self-signature bukan root; external fingerprint input tetap wajib | physical custody substitution tetap mungkin |
| Epoch database tidak punya ordinal | Catalog external menambah ordinal monotonic dan adapter contract | implementation harus membuktikan mapping tidak fork/drift |
| Witness unavailable pada solo owner | default independent witness + explicit owner deviation path | owner belum memutuskan mode final |
| Copy/retention policy belum ada | schema memakai policy refs dan STOP tanpa production policy | tidak ada numeric default; owner gate tetap terbuka |
| Exact-money signature lama tidak memakai label domain baru | compatibility adapter read-only; tidak rewrite/retro-claim | consumer harus menjaga separation legacy vs boundary |
| Artifact event menjadi trust anchor palsu | event tidak dapat mengesahkan content mismatch; content digest tetap authority | operator masih harus menjalankan verify bytes |
| Secret-derived evidence | private-key hash/bytes dilarang; secret scan canary required | scanner tidak dapat membuktikan semua possible secret natural-language |

## 8. Scope write audit

Lane hanya menulis tiga file baru berikut:

```text
docs/ops/signing-trust-custody-runbook-2026-12.md
lane-prompts/post-migration/25-signing-trust-custody.md
docs/reviews/signing-trust-custody-r1-2026-12.md
```

Tidak ada perubahan yang disengaja pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 9. Verifikasi lane

Worktree awal tidak memiliki `node_modules`; tanpa dependency install lokal, `npm run verify` akan gagal karena toolchain absent. Mengikuti precedent docs-only lane WS-03, dependencies lokal dipasang tanpa mengubah package files:

```text
npm ci --ignore-scripts
added 27 packages, and audited 28 packages in 7s
found 0 vulnerabilities
```

Verify pertama setelah install:

```text
npm run verify
typecheck: PASS / exit 0
check:exact-money-static: PASS / exit 0, dengan baselined debt warnings existing
npm test: tests 1941; pass 1941; fail 0; cancelled 0; skipped 0; todo 0; duration_ms 111770.5721
overall: PASS / exit 0
```

Verify fresh kedua setelah polishing dokumentasi terakhir **tidak hijau**. Typecheck dan static check tetap berjalan, tetapi test runner melaporkan resource/environment-sensitive failures pada host yang sedang memiliki banyak node processes dan memory pressure. Ringkasan exact:

```text
npm run verify
typecheck: completed before test phase; no type error reported
check:exact-money-static: completed before test phase; baselined debt warnings existing
npm test:
  tests 1939
  pass 1934
  fail 5
  cancelled 0
  skipped 0
  todo 0
  duration_ms 112998.4626
overall: FAIL / exit 1

additional allocator evidence:
[low_level_alloc.cc : 584] RAW: Check new_pages != nullptr failed: VirtualAlloc failed

failing tests:
1. tests/approval-sale-integration.test.ts:421:1
   approved sale writes atomic consume and approval-use audit rows linked to the sale
   authenticate expected 200, actual 500
2. tests/customer-credit-http.test.ts:201:1
   customer credit policy write APIs return 403 without sensitive permission
   ownerAuth expected 201, actual 400
3. tests/edge-operational-r2.test.ts:285:1
   concurrent sale and drawer close serialize to either pre-close rejection or an exact close variance, never partial state
   drawer race child barrier timed out; child exit 1 versus expected 0
4. tests/exact-money-api-contract.test.ts:118:1
   P1 exact response fields are additive beside legacy fields and mutually consistent
   loginTestUser expected 200, actual 500
5. tests/exact-money-positive-chain-probe.test.ts:1:1
   test file failed after VirtualAlloc failure
```

Host check setelah failure menunjukkan banyak `node.exe` processes pre-existing/parallel dan output `systeminfo` menunjukkan `Available Physical Memory: 9.613 MB` dan `Total Physical Memory: 56.984 MB` (format angka host memakai titik sebagai pemisah ribuan; sekitar 9,6 GiB tersedia dari sekitar 57 GiB total). Ini konsisten dengan resource exhaustion/flaky host contention, tetapi lane ini **tidak** membuktikan root cause test failure dan tidak mengklaim failure itu aman/diakui baseline. Status verify akhir lane: **tidak reproducibly green** — satu run pass, satu fresh run fail. Karena lane docs-only dan tidak mengubah executable surface, failure tidak dapat disebabkan oleh diff lane, tetapi itu bukan pembuktian ulang; failure harus dilaporkan apa adanya.

Scope/whitespace audit setelah verify:

```text
git status --short --branch
## x/plan-trust-custody-evidence
?? docs/ops/signing-trust-custody-runbook-2026-12.md
?? docs/reviews/signing-trust-custody-r1-2026-12.md
?? lane-prompts/post-migration/25-signing-trust-custody.md

git diff --name-only
<empty>

git status --short -- package.json package-lock.json src scripts
<empty>

python whitespace/secret scan atas tiga file target:
  private-key armor marker: false pada ketiga file
  NUL byte: false pada ketiga file
  trailing whitespace: 0 setelah normalisasi metadata
```

`git diff --check` pada tree sebelum staging tidak membaca untracked files; karena itu audit whitespace dilakukan langsung pada tiga file target. Final staged diff check dicatat oleh commit evidence di luar dokumen ini bila diperlukan.

Interpretasi verify untuk lane docs-only: PASS pada run pertama berarti baseline typecheck/static/tests sempat hijau pada executable surface yang sama. FAIL pada fresh run kedua berarti lane tidak boleh melaporkan verify final sebagai hijau. Tidak ada satupun hasil ini yang menjadi bukti implementation contract, custody production, rehearsal evidence, atau production readiness/GO.

## 10. Post-merge remediation R1.1 — contract defects corrected

Setelah commit lane awal `a7737dc67a8b8b8649828006afb5e3b1bd6c33db` diintegrasikan, independent review yang lebih ketat menemukan substantive contract defects. Remediation docs-only ini mengoreksi tiga file yang sama tanpa mengubah implementation surface.

### 10.1 Koreksi schema implementation-exact

Runbook sekarang mempunyai §5.2A sebagai schema contract normatif v1, bukan hanya requirement tables:

- type notation exact untuk required vs nullable vs optional-absent, bounded strings, arrays, integer/time/digest/base64, closed objects, duplicate logical identity, dan enum byte-exact;
- nested object shapes untuk `issuer`, `ownerDecisionRefs`, `externallyCapturedFingerprint`, `policyRefs`, `participants`, `subject`, `procedure`, `executionContext`, `artifacts`, `deviations`, `secretScan`, `witness`, `artifactObject`, `custodyEndpoint`/`fromCustody`/`toCustody`, `verification`, `nativeEvidenceRefs`, `trustedFingerprintSource`, `checks`, `signature`, `custodyCopies`, dan `keyEpochEntry`;
- root object shapes exact untuk catalog, transcript, artifact custody event, dan verification report;
- signature object exact (`algorithm`, domain-label payload encoding, fingerprint/key epoch, canonical payload hash, strict base64 signature);
- severity/result/outcome enums exact. Report machine outcome tetap hanya `pass`/`fail-closed`/`quarantined`; `pass-with-gaps` tetap invalid;
- failure-code closed registry `XG25_*` plus additive versioning rule dan deterministic ordering berdasarkan first occurrence dalam `checks[]`;
- root digest input bytes exact: strip hanya root digest property dan root `signature`, tanpa recursive stripping;
- `previousCatalogDigest`/`previousTranscriptDigest`/`previousEventDigest` sebagai exact-copy digest sequence sebelumnya yang direcompute verifier;
- `previousEpochDigest` canonical input bytes exact: domain-separated SHA-256 atas canonical bytes `keyEpochEntry` historical lengkap sebagaimana pertama kali dipublikasikan, bukan hash fingerprint dan bukan entry yang diedit ulang;
- artifact custody chain head exact memakai domain-separated genesis/link labels dan `raw32` byte decoding;
- action endpoint matrix exact untuk `create`, `verify`, `relocate`, `backup`, `restore-verify`, `approve-destruction`, `destroy`, `quarantine`.

Action enum v1 sengaja ditutup ke delapan action tersebut. `seal` adalah signing/boundary ceremony concern, bukan custody movement; loss/incident/closure direpresentasikan lewat `quarantine` plus incident transcript/report/owner evidence, bukan artifact-action tambahan. Ini menghilangkan dialect lama `transfer/replicate/access/seal/loss/incident/closure` yang dapat diimplementasikan berbeda.

### 10.2 Koreksi private-key-copy representation

Ambiguity private-key-copy sekarang diputuskan secara canonical: private-key copies **dikecualikan** dari `artifact-custody-event.v1`. Copy tidak memiliki `contentDigest`/`byteSize`; public fingerprint tidak pernah boleh menjadi fake content digest. Movement/backup/destruction copy hanya direpresentasikan melalui transcript `subject.kind:"signing-key"` plus `copyLabel` dan `keyEpochEntry.custodyCopies[]` catalog dengan `lastCustodyTranscriptDigest`.

Konsekuensi sudah dipropagasikan: transcript `artifacts[]` tidak boleh memuat key copy; destruction ceremony membedakan content-bearing artifact event dari key-copy transcript/catalog evidence; lane prompt mewajibkan validator menolak artifact-event key-copy/private-key hash/fingerprint-as-content-digest; ND-18/ND-22 diperjelas; larangan retention kini melarang hash atau encrypted blob private key tanpa loophole “diperlukan”.

### 10.3 Koreksi dependency WS-03/R4/artifact registry

Runbook dan lane prompt tidak lagi memperlakukan WS-03 R3 sequencing/artifact registry/XG closure sebagai settled. `docs/reviews/ws03-reconciliation-adversarial-2026-12.md` dicatat sebagai required dependency warning, bukan amendment authority. Downstream boundary/copy/federated adapters yang kelak dibangun Lane 25 hanyalah contract fixture/provisional sampai pending R4 amendment dan artifact-registry contract owner-approved menyelesaikan schema identity, artifact roles, sequencing, dan closure matrix. STOP condition prompt kini explicit bila lane diminta mengklaim integration tanpa contract itu.

### 10.4 Verification remediation

Riwayat verify lane awal di §9 tetap dipertahankan exact: satu run pass 1941/1941 dan satu fresh run fail 1934/1939 dengan allocator/resource evidence. Fakta post-merge baru dari parent integration: `npm run verify` pada integration merge `c3d0438` dilaporkan parent dispatcher PASS 1941/1941. Karena executable surface yang diintegrasikan sama, environmental-flake concern pada baseline integration dianggap satisfied oleh evidence parent tersebut; lane ini tetap tidak memakai fakta itu untuk menghapus riwayat failure lokal awal.

Fresh lane verify setelah remediation docs-only ini dijalankan ulang pada worktree yang sama:

```text
npm run verify
typecheck: PASS / exit 0
check:exact-money-static: PASS / exit 0, dengan baselined debt warnings existing
npm test: tests 1941; pass 1941; fail 0; cancelled 0; skipped 0; todo 0; duration_ms 52917.0868
overall: PASS / exit 0
```

PASS ini hanya memverifikasi executable baseline repo saat ini. Ia bukan bukti schema Lane 25 sudah diimplementasikan, bukan owner approval, bukan rehearsal/production evidence, dan bukan production GO.

### 10.5 Residual gaps setelah remediation

1. §5.2A adalah normative schema notation dalam dokumen, belum executable JSON Schema/golden vectors; implementasi Lane 25 tetap harus membuktikan dua-path byte compatibility lewat vectors.
2. Artifact family/kind upstream tetap menunggu WS-03/R4 artifact registry; shape v1 exact, tetapi production acceptance registry belum ada.
3. Boundary/copy integration belum settled dan tidak boleh diklaim production integration.
4. Tidak ada implementation code, golden vectors, independent verifier, negative-drill harness, atau fixture evidence nyata pada lane docs-only ini.
5. Owner gates/policies tetap terbuka: D3 custody, witness mode production, XG-15/XG-16/XG-17/XG-28, copy count, retention, encryption, destruction method, artifact root, dan incident disposition.
6. Physical custody, host/binary integrity, dan witness truth tetap residual operational trust boundary.
7. Outcome aggregation semantic detail untuk setiap consumer check masih harus diuji dalam implementation Lane 25; contract hanya mengunci enum, failure registry, dan larangan downgrade/pass-with-gaps.

## 11. Post-merge remediation round 2 — blocker B1–B5 closure

Independent re-review terhadap remediation pertama menilai kontrak sudah substantif tetapi masih `NEEDS-CHANGES` karena beberapa shapes belum property-exact. Round 2 ini tetap docs-only pada tiga file lane yang sama; tidak ada implementation, owner decision, freeze change, atau production claim.

### 11.1 B1 — signature object ditutup property-exact

`signature` tidak lagi shape longgar yang hanya menyebut fingerprint/keyEpoch/signature string. Runbook §5.2A.2, §5.2B.1, dan §5.2B.4 sekarang mendefinisikan sembilan property exact:

- `algorithm` exact `"Ed25519"`, tanpa alias provider/curve;
- `domainLabel` closed enum per root artifact;
- `keyEpochId`, `publicKeyFingerprint`, dan `trustedFingerprint` sebagai binding epoch/public-key/trusted-external-fingerprint; untuk verification pass ketiganya harus konsisten pada epoch yang sama, sedangkan mismatch tetap parseable tetapi menghasilkan `XG25_FINGERPRINT_MISMATCH`;
- `signerLabel` serta `signerIdentityAssertionDigest` sebagai representasi identitas signer non-secret, dengan null rules production/rehearsal/fixture;
- `canonicalPayloadHash` sebagai root digest exact;
- `signatureBase64` sebagai standard base64 RFC4648 tepat 88 karakter dengan regex `^[A-Za-z0-9+/]{86}==$`, decode 64 byte, padding wajib, dan base64url/hex/whitespace invalid.

Semua property dalam object signature required sesuai presence marker; root `signature` tetap optional-absent. Unknown field fail-closed. Canonical ordering explicit: JSON object keys disortir UTF-16 code unit sesuai canonicalization contract, bukan table/property order dokumentasi. Preimage dikunci ulang sebagai `utf8(domainLabel) || 0x00 || raw32(canonicalPayloadHash)`. Nama field normatif v1 adalah `domainLabel`; tidak ada alias `payloadEncoding` atau `signature`/`sig`.

### 11.2 B2 — `ownerDecisionRefs[]` ditutup property-exact

`ownerDecisionRef` sekarang mempunyai schema object exact di §5.2A.2/§5.2B.1/§5.2B.2:

- `decisionId` machine-stable dan `decisionRef` locator non-secret;
- `documentRef` content-addressed final decision document plus `decisionDigestSha256` yang harus exact copy `documentRef.digest`; digest input bytes adalah final canonical/native artifact bytes sesuai artifact class, bukan prose pilihan bebas;
- `chosenOptionId` dan/atau `chosenOptionDigestSha256` dengan null rules explicit; text hash input adalah UTF-8 exact option text tanpa trailing newline tambahan/normalisasi;
- `witnessTranscriptRef` nullable dengan applicability rule;
- `applicabilityScope` closed enum `global|environment|installation|artifact|ceremony` plus matrix exact untuk `scopeEnvironment`, `scopeInstallationId`, `scopeArtifactKind`, dan `scopeCeremonyKind`;
- `artifactRefs[]` supporting exhibits only, deterministic ordering, no duplicate `documentRef`.

Dengan matrix null-vs-non-null ini implementer tidak lagi memilih sendiri scope atau digest semantics.

### 11.3 B3 — `checks[]`, checkId registry, outcome, dan failure codes distabilkan

`check` sekarang terikat pada closed checkId registry §5.2B.3. Registry mendefinisikan 17 checkId canonical-order (`canonical-schema` sampai `boundary-semantic-input`), severity fixed per check, meaning authoritative, dan larangan consumer downgrade/upgrade severity. `checks[]` harus mengikuti canonical registry order, bukan execution order.

Outcome aggregation sekarang deterministic:

1. critical failure => `fail-closed`;
2. tanpa critical failure, major/info failure => `quarantined`;
3. tanpa failure => `pass`;
4. `failureReasons[]` ordered unique dalam canonical check order; `pass` empty dan non-pass non-empty.

Failure-code registry diperluas agar drill dan check mapping tidak memakai kategori loose. Selain code round 1, v1 kini juga memiliki `XG25_OWNER_DECISION_INVALID`, `XG25_CATALOG_CHAIN_FAIL`, `XG25_POLICY_VIOLATED`, `XG25_KEY_COPY_REPRESENTATION_INVALID`, dan `XG25_TRUST_BUNDLE_BINDING_INVALID`. Setiap code diberi normative meaning dan canonical checkId mapping; audit konsistensi round 2 memastikan semua 17 checkId mempunyai minimal satu failureCode yang valid, termasuk `artifact-existence-sidecars` melalui `XG25_ARTIFACT_CONTENT_MISMATCH`. Negative drill matrix ND-01..ND-30 kini mencantumkan primary expected `failureCode` machine-readable. Lane prompt Workstream F sekarang membedakan execution ordering konseptual §7.4 dari serialisasi `checks[]` canonical registry order; F.5 menyebut registry exact dan negative tests untuk unknown checkId/failureCode/severity, wrong canonical ordering, serta non-null failureCode pada passing check.

### 11.4 B4 — nested object registry normatif ditambahkan

Runbook §5.2B sekarang adalah property-level object-shape registry untuk semua nested objects yang dinamai schema: `digestRef`, `evidenceRef`, `issuer`, `ownerDecisionRef`, `externallyCapturedFingerprint`, `policyRefs`, `participant`, `artifactObject`, `subject` discriminated union, `procedure`, `executionContext`, `step`, `deviation`, `secretScan`, `witness`, `custodyEndpoint`/`fromCustody`/`toCustody`, `verification`, `trustedFingerprintSource`, `check`, `signature`, `custodyCopy`, `keyEpochEntry`, `witnessTranscriptRef`, `catalogSnapshotRef`, dan `verifier`.

Registry menetapkan marker `R`/`RN`/`O`, scalar type exact, enum reference, array cardinality, deterministic array ordering, null-vs-absent semantics, closed-object unknown-field rejection, serta custody endpoint matrix sebagai satu-satunya transition representation. Digest taxonomy juga dipin: content/document/assertion digests adalah SHA-256 final immutable bytes, root transcript/catalog/event/report digests mengikuti §5.2A.4, dan `evidenceRef` kini content-addressed penuh dengan `contentId`/`digest`/`byteSize` non-null; native artifact boleh menyimpan identity internal/schemaRef sendiri, tetapi Lane-25 reference digest selalu SHA-256 atas final file bytes dengan prefix `sha256:`. Canonicalization budget object evidence v1 juga exact (depth 16, breadth 500, nodes 10000, key length 256 byte, total key bytes 8192, string 2048 byte, serialized 65536 byte), dan `publicKeyPem` Ed25519 dipin sebagai PEM SPKI exact 113 byte LF-only. Blok type §5.2A.2 tetap ada sebagai indeks ringkas; bila ada mismatch, implementer STOP sebagai documentation defect, bukan memilih interpretasi.

### 11.5 B5 — `previousEpochDigest` referent dan golden vector dipin

§5.2A.4/§5.2B.5 sekarang menyatakan exact bahwa input adalah canonical bytes nested `keyEpochEntry` lengkap exactly-as-first-published, termasuk semua digest fields entry tersebut dan `previousEpochDigest` historical-nya. Tidak ada stripping recursive dan tidak ada digest field yang di-exclude. Genesis adalah JSON literal `null`, bukan string/zero digest/absent/digest object kosong.

Golden vector fixture sekarang memberikan object input logical, canonical object bytes exact, panjang bytes canonical/preimage, dan expected digest:

```text
canonical object bytes length: 582
preimage length: 636 = 53-byte domain label + 0x00 + 582-byte object
previousEpochDigest: bf780e764fb2da3105f83368dcf755db63d21e069b620e1ddcfde2b4aaeda23a
```

Vector itu sengaja memakai placeholder transcript digest `1111...` dan hanya menguji canonical bytes/digest formula; ia bukan evidence chain lengkap atau production-valid evidence.

### 11.6 Verification round 2

Fresh `npm run verify` round 2 dijalankan pada executable baseline yang tidak berubah:

```text
npm run verify
typecheck: PASS / exit 0
check:exact-money-static: PASS / exit 0, dengan baselined debt warnings existing
npm test: tests 1941; pass 1941; fail 0; cancelled 0; skipped 0; todo 0; duration_ms 73103.9065
overall: PASS / exit 0
```

PASS ini tetap hanya baseline verification. Ia bukan bukti schema Lane 25 sudah executable, bukan owner approval, bukan rehearsal/production custody evidence, dan bukan production GO.

### 11.7 Residual gaps setelah round 2

1. Object-shape registry tetap dokumen normatif, belum executable JSON Schema/type package; Lane 25 harus mengimplementasikan validators dan independent golden-vector verification.
2. Golden vector `previousEpochDigest` baru satu vector utama; implementation tetap memerlukan negative/edge vectors untuk canonical ordering, Unicode, absent-vs-null, mutation, wrong domain/NUL/trailing newline, dan digest-field exclusion attempts.
3. Artifact family/kind, boundary/copy sequencing, dan artifact registry tetap menunggu WS-03/R4 owner-approved contract; tidak ada production integration claim.
4. Tidak ada implementation code, independent verifier, negative-drill harness, fixture evidence nyata, rehearsal evidence, atau production ceremony.
5. Owner gates tetap terbuka: D3 custody, witness mode production, XG-15/XG-16/XG-17/XG-28, copy count, retention, encryption, destruction method, artifact root, dan incident disposition.
6. Physical custody truth, host/binary integrity, witness truth, dan owner/key compromise tetap operational trust boundary yang tidak dapat dibuktikan oleh schema JSON.
7. Consumer semantic checks boundary/copy/EM6 tetap harus diadaptasi sebagai evidence input sesuai registry; lane docs ini tidak menyelesaikan semantic upstream itu.

## 12. Post-merge remediation round 3 — crypto-adversarial R2 correction lane

Round 3 ini menanggapi audit canonical `docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` (NEEDS-CHANGES). Round 1/2 di atas tetap historis; bila shape/semantics v1 di sana bertentangan dengan runbook §5.2C, §5.2C v2 yang authoritative. Tidak ada implementation code, owner gate decision, production evidence, atau production GO dalam lane ini.

### 12.1 Closure map per blocker

| Blocker | Status round 3 | Koreksi kontrak exact |
|---|---|---|
| R2-B01 digest identity circular | **closed at contract level** | Runbook §5.2/§5.2C.3-4 memaksa root object Lane-25 memakai root digest `stripForRootDigest` sebagai satu-satunya `evidenceRef.digest/contentId/contentDigest`; small JSON non-Lane memakai exact canonical file bytes; native artifact memakai final immutable bytes; serialized signed container hash hanya diagnostik. §5.2C.4 kini memuat full unsigned canonical bytes, root digest, full signed serialized canonical bytes, serialization hash diagnostik, dan authoritative `evidenceRef` fixture. |
| R2-B02 canonical JSON not byte-exact | **closed for Lane-25 contract; upstream reconciliation blocked** | Runbook §5.2 mendefinisikan `kasir-sendiri-canonical-json-sha256-xg25-v1`: Unicode scalar validity, UTF-16 key ordering, duplicate-preserving lexical parser, escape table exact, integer-only number grammar/range, bigint rejection, resource budgets, JSONL framing, byte-compare validation, dan golden accept/reject vectors. Ia tidak mengklaim amend archive canonicalization; interoperabilitas archive/R4 tetap dependency fail-closed sampai upstream amendment. Helper `src/lib/canonical-json.ts` tetap non-authoritative. |
| R2-B03 signature strippable / metadata unbound | **closed at contract level** | §5.2C.3-4: signature wajib pada final evidence semua environment; absent hanya draft pre-signing dan selalu `XG25_SIGNATURE_INVALID`; strip test ND-31. Signer label, key epoch, trusted/public fingerprint, signing time, transcript ref, payload hash masuk protected metadata digest dan preimage v2; ceremony binding memakai transcript step `xg25-signature-binding`. |
| R2-B04 ownerDecisionRef forgeable/replayable | **closed at contract level** | §5.2C.2/5 menambahkan `xg-decision-closure-v1` extract digest-bound dengan nama field R4 exact (`decisionDigestSha256`, `artifactDigestsSha256`, `ratifierName`, `ratifiedAtUtc`, `decisionScope/Expiry/Binding`, `blockingExceptions`, `closedAtUtc`), gate id, closure state/evidence, ratifier/time validity, incarnation/branch scope, artifact refs, witness transcript requirement, dan exact invalid/replayed/missing codes. Format civil-date ambigu tetap invalid untuk machine use sampai R4 amendment. |
| R2-B05 rollback/truncation resistance | **closed at contract level** | §5.2C.1/3/6 menambahkan incarnation/branch scope, presented-vs-external chain head assertions, digest-bound checkpoint, current-production equality requirement, historical prefix rule, stale/fork failure semantics, dan ND-34. Tidak ada automatic winner. |
| R2-B06 key-copy lifecycle inconsistent/not machine-checkable | **closed at contract level** | §5.2C.2/7 menambahkan `backup-copied`, exact custodyCopy fields, creation-method mapping, transition matrix, evidence digest requirements, terminal incident states, duplicate/same-custodian invalidity, dan larangan private-key bytes/hash tetap. ND-37 ditambahkan. |
| R2-B07 secret scan vacuous | **closed at contract level** | §5.2C.2/8 menambahkan scanner/version/implementation/ruleset digest, exact coverage closure over required refs, positive/negative controls, canary drill, recursive archive/depth/size rules, opaque-binary boundary, no-skip floor, dan `XG25_SECRET_SCAN_INCOMPLETE`. ND-36 ditambahkan. |
| R2-B08 replication quorum/degraded floor absent | **closed at contract level** | §5.2C.2/9 menambahkan replication quorum objects, minimum two independent verified copies, degraded one-copy semantics, zero-copy fail-closed, quarantine/repair/full-hash restore, owner restore window, independence classes, dan check `replication-quorum`. ND-35 plus ND-38..ND-40 untuk zero-copy, independence misclassification, corrupt replica, dan premature repair ditambahkan. |
| R2-B09 failure precedence / not-applicable nondeterministic | **closed at contract level** | §5.2C.10 menambahkan applicability proof rules, cascade suppressor tunggal `canonical-schema`, per-check ordered precedence, deterministic `failureReasons`, new failure codes, dan multi-defect golden scenarios. Missing signature final evidence never not-applicable. |
| R2-B10 XG-25 not machine-hard-gated executable | **honestly blocked dependency** | Tidak dapat ditutup dalam docs-only 3-file scope karena lane dilarang mengedit `src/`, `scripts/`, `package.json`, `package-lock.json`. §5.2C.12 menulis fail-closed requirement exact: executable release/verify harus load registry v2, exit non-zero pada critical failure/applicability invalid, tidak ada production bypass, dan sampai itu ada setiap production signing/sealing/GO invalid. Ini bukan closure executable. |

### 12.2 Residual dependencies setelah round 3

1. **Implementation executable hard-gate XG-25** pada `src/`/`scripts/`/release surface — blocked dependency exact R2-B10.
2. **Upstream archive/R4 canonicalization amendment** untuk interoperabilitas suite Lane-25 dengan `kasir-sendiri-canonical-json-sha256-v1` cross-artifact.
3. **WS-03/R4 artifact registry/boundary sequencing** tetap unsettled; mapping Lane-25 tetap provisional dan tidak boleh diklaim production integration.
4. Owner gates tetap terbuka: custody decision XG-25/D3 (dengan terminologi owner-approved, bukan legacy packet ambiguity), witness mode production, XG-15/XG-16/XG-17/XG-28, replication restore window, artifact root, retention/encryption/destruction, dan incident disposition.
5. Physical custody truth, host/binary integrity, witness truth, dan owner/key compromise tetap operational trust boundary yang tidak dapat dibuktikan schema JSON.
6. Belum ada implementation, executable negative-drill harness, fixture/rehearsal evidence nyata, independent verifier, production ceremony, owner approval, atau production GO.

### 12.3 Verification round 3

Lane ini docs-only dan tidak menjalankan `npm run verify` penuh sesuai batas dispatch. Verification lane adalah exact file-scope check dan `git diff --check` sebelum commit; hasilnya dilaporkan pada final lane report/commit evidence, bukan dianggap executable verification.

### 12.4 Round-4 correction terhadap independent review R3

Independent review R3 (`docs/reviews/trust-custody-remediation-r3-independent-review-2026-12.md`, git object `d99f2cfe6201ba4a108fea329edfe6ac92020138`) menilai klaim round-3 overbroad. Round-4 tidak mempertahankan klaim closure broad itu. Koreksi dipindahkan ke runbook §5.2D sebagai complete machine contract self-contained: full shape registry, closed enum/types, one budget profile, ordering arrays, evidence predicates, transition function total key-copy, owner-decision attestation schema, lineage/checkpoint/prefix proof, scan attestation, replication freshness/state proof, closed failure oracle, dan upstream registry stale disposition machine-readable.

Status per blocker R3 pada level dokumen: R3-B01..B08 diberi correction contract dalam §5.2D; tidak satupun dianggap executable-closed. R2-B10 tetap blocked dependency exact. Golden byte vectors yang bergantung shape lama dinyatakan stale-non-authoritative; vector final harus diregenerasi implementation lane dari final bytes dan direview independent. Tidak ada implementation, owner decision, production evidence, atau production GO.

### 12.5 Round-5 authority freeze

Round-5 membaca independent review round-4 dan membekukan authority map: §5.2D sole normative oracle; historical sections tidak merge-by-delta; implementation/R2-B10 hard gate tetap blocked sampai independent READY-INTEGRATE. Digest construction proof/attestation dan vector construction recipe anti-self-certification ditulis di §5.2D.9. Semua full-object vector lama stale-non-authoritative dan absence vector adalah fail-closed defect, bukan pass. Ini tetap docs-only dan bukan production GO.

### 12.6 Round-6 schema/oracle checkpoints

Round-6 melanjutkan correction order review round-4: schema primitive/enum/ordering dipindahkan fisik ke §5.2D, ceremony→step registry dibuat constructible, failure/check union dicetak, serta lifecycle/witness/lineage/scan/replication predicates dilengkapi. Vector byte-exact tetap bukan self-certification: admissibility protocol memerlukan canonical input bytes, digest, mutation list, expected output bytes, dan independent recompute identity. Tidak ada implementation/R2-B10 sebelum independent READY-INTEGRATE.

### 12.7 Round-7 candidate vector publication

Round-7 menerbitkan candidate byte-exact vectors untuk owner attestation, scan attestation, historical prefix proof, dan multi-defect oracle di runbook §5.2D.11, dengan construction recipe exact. Statusnya candidate, bukan oracle final: independent verifier wajib recompute bytes/digests sesuai §5.2D.9. Kontradiksi failure-count dikoreksi menjadi 25 literal v1 plus 6 literal baru = 31 union. ND-01..ND-40 dipetakan ke fixture families; upstream-dependent replication/artifact fixtures yang belum ada tetap provisional-blocked/fail-closed. Ini menyiapkan independent re-review round-5, bukan READY-INTEGRATE.

### 12.8 Round-8 root vector completion checkpoint

Round-8 menerbitkan candidate unsigned+signed root-family byte vectors untuk catalog, transcript, artifact custody event, dan verification report, termasuk signature preimage recipe recomputable. Per-ND binding registry menambahkan vector IDs atau `provisional-blocked` exact. Namun replication quorum byte suite, key-copy transition byte vectors, mutation-byte packages owner/scan/lineage, dan full serialized checks/failureReasons baselines masih belum complete; semuanya fail-closed untuk independent re-review. Tidak ada implementation atau production GO.

### 12.9 Round-9 protected-metadata correction

Round-9 mengoreksi defect recompute baru: `signerIdentityAssertionDigest` sekarang eksplisit termasuk authoritative protected-metadata field set, dan keempat root signature/digest vectors diregenerate serta self-recompute-verified. Replication quorum candidate byte vectors untuk recovered/degraded/zero/same-domain/stale/repair-expired diterbitkan. Gap tersisa tetap fail-closed: baseline cross-linked, key-copy transition bytes, owner/scan/lineage mutation byte packages, scan topology meaningful, serialized full checks/failureReasons, dan per-ND fixture expansion. Tidak ada implementation/production GO.

### 12.10 Round-10 vector expansion checkpoint

Round-10 menerbitkan candidate byte vectors tambahan: key-copy lifecycle create/open/close/backup, machine-scope extraction input, non-empty scan topology, owner mutation descriptors, dan serialized failure outputs. Sebagian editorial stale replication/ND text dikoreksi; sisanya tetap fail-closed sampai independent review. Namun valid baseline bundle cross-linked non-placeholder belum selesai; owner/scan/lineage mutation packages masih descriptor-level; dan per-ND expansion belum byte-package per drill. Semua gap tersebut tetap fail-closed. Tidak ada implementation/production GO.

### 12.11 Round-11/12 semantic vector correction

Round-11/12 memperbaiki semantic vector defects: scan coverage closure memakai object wrapper versioned authoritative, backup-copied nullability dan transition rows direkonsiliasi, terminal digest mutated targets direcompute, dan serialized failure output ditambahkan. Descriptor mutation lama ditandai superseded. Namun baseline bundle cross-linked non-placeholder, per-ND byte-package expansion penuh, dan full verification-report integration tetap terbuka/fail-closed. Tidak ada implementation atau production GO.


### 12.12 Round-13 cross-linked baseline bundle

Round-13 menerbitkan runbook §5.2D.18 sebagai baseline bundle candidate byte-exact yang cross-linked: catalog/transcript/verification-report signed, scan attestation, replication quorum, chain-head checkpoint, artifact payload, inventory evidence, lineage/upstream evidence, dan seluruh side evidence scan/replication yang direferensikan. Bundle memuat 25 canonical object. Self-recompute semantic sebelum commit memverifikasi closed root shapes, terminal digest catalog/transcript/report/attestation/proof, canonical bytes exact, cross-reference catalog/transcript/scan/quorum, scan coverage closure object wrapper versioned, replication independence/write-outcome proof schema, freshness linkage, protected metadata 10-field, dan Ed25519 signature verification. Tidak ada placeholder single-char/repeating-char digest di dalam §5.2D.18.

Bundle ini tetap candidate published-by-lane, bukan oracle final; independent verifier wajib recompute end-to-end sesuai recipe §5.2D.18. Placeholder-backed vectors pra-R13 di luar §5.2D.18 tidak memenuhi baseline cross-link requirement dan tidak boleh dipakai sebagai bukti baseline terintegrasi. Deferred eksplisit ke round berikut: per-ND exact binding satu byte-package per drill, exhaustive owner/scan/lineage negative mutation matrix, dan full key-copy transition matrix termasuk incident/destruction. Round-13 tidak mengklaim item tersebut. Bundle adalah fixture-only candidate, bukan implementation readiness, owner decision, production evidence, atau production GO.


### 12.13 Round-14 independent-review correction checkpoint

Round-14 menanggapi canonical independent review round-13 (`docs/reviews/trust-custody-round13-independent-review-2026-12.md`, commit reviewer `bfa72df`) tanpa mengubah file keeper review itu. Koreksi diregenerasi atomically di runbook §5.2D.18; piecemeal digest patching tidak dipakai. Status berikut adalah **candidate correction published-by-lane**, bukan konfirmasi closure: closure substantif hanya dapat diberikan independent re-review.

| Finding review | Status round-14 jujur | Koreksi/batas exact |
|---|---|---|
| R13-B01 signature-ceremony binding | **corrected candidate** | Transcript roots sekarang memakai `signingTranscriptRef:null`. Catalog dan verification report masing-masing memakai transcript `sign-artifact` terpisah (`transcript-sign-catalog-001`, `transcript-sign-report-001`) dengan steps `sign-artifact-operation` lalu `xg25-signature-binding`; `expectedDigest == observedDigest == canonicalPayloadHash`; participant owner berlabel exact `owner`; `signedAt` berada dalam start/completion transcript. Transcript report adalah sequence 3 post-evaluation dan sengaja tidak self-embedded dalam report. Binding ini fixture-witness (`not-required-fixture`), bukan operational witness truth. |
| R13-B02 transcript scan pass invalid | **corrected candidate** | Semua scan `pass` pada transcript/report/attestations sekarang membawa scanner/version/implementation/ruleset/coverage/positive control/negative control/canary drill non-null. `scannedRefs` dibangun recursive schema-aware dari unsigned owner object setelah mengeluarkan hanya root digest, signature, dan subtree scan itu sendiri; scanner/ruleset/control/canary evidence yang membenarkan pass dimasukkan sebagai coverage input. Evidence control tetap fixture-shaped, bukan bukti scanner operasional nyata. |
| R13-B03 check registry/order invalid | **corrected candidate** | Report baseline sekarang memakai tepat 18 check registry canonical dalam order exact: `canonical-schema` sampai `replication-quorum`; tidak ada ID lama di luar registry. Check `not-applicable` memakai `applicabilityProof` dengan rule id closed enum. §5.2D.10 juga diselaraskan ke order canonical yang sama. |
| R13-B04 report scan coverage incomplete | **corrected candidate** | Report scan sekarang memuat semua refs hasil recursive projection, termasuk independence proof A/B, write outcome, scan attestation, chain-head checkpoint, restore policy, checkpoint custody proof, quorum/copy native evidence, catalog/transcript signing evidence, lineage/upstream evidence, scanner/ruleset/control/canary evidence. Self-check recursive projection menemukan zero missing refs. |
| R13-B05 final-report scan boundary | **corrected candidate** | Bundle menambahkan `XG25-BASELINE-FINAL-REPORT-SCAN-ATTESTATION` sebagai object external non-circular. Subject memakai root digest verification report, dan scan coverage juga memuat digest exact canonical signed report bytes. Attestation ini tidak embedded dalam `reportDigest`; `consumerIntakeRef` null karena scan-before-publication attestation ada. Ini menutup boundary pada level fixture contract, bukan production reliance. |
| R13-B06 malformed/stale scan mutation vector | **corrected candidate** | `XG25-V-FULLMUT-SCANATTESTATION-SCAN-RESULT` sekarang valid JSON, canonical length 2885, canonical SHA-256 `06a7489d1fe9298d453cef9f30b2ca570618b17505494e38e0b4b4efb1fe504f`, closure object-wrapper `90feb2e5095bb7a903e0820baeb05ee125a0a56a2bae0b83927745ca266bf3da`, dan mutated terminal attestation digest `b3e0b760f14fe7725136d72b1349cae58087c6fec4c3363c7184117d1162427b`. |
| R13-B07 key-copy creation-method binding | **corrected candidate** | Create/open/close key-copy vectors sekarang konsisten memakai `creationMethod:"generated-inline"` untuk copy yang dibuat dalam `generate-key`; open/close mempertahankan creation method historical itu. Vector digests hasil recompute: create `4284953ca8ef382c97c347cb0af107d60695c07e6b51b318b0ca6b788bd5fc1c`, open `697b147f161f2bea69476b075b80d968cdf9ac666769040415805467c213d98d`, close `500017c05bff04a42d27c80d7b4b4820acb09c7a5c8fbcfe1366b5f090f843f0`. |
| R13-B08 shallow fixture evidence | **honestly still limited** | Replication, checkpoint, scanner, control, dan custody proof objects adalah canonical real-byte fixture assertions, bukan evidence operasional dua copy nyata, independent read path nyata, scanner behavior nyata, atau checkpoint custody nyata. Mereka hanya cukup sebagai fixture-shaped oracle topology. Tidak ada klaim operational truth. |

Self-recompute semantic sebelum commit melaporkan zero failures untuk: canonical serialization/metadata 29 object; terminal root/attestation/proof digest; zero repeating-placeholder digest dalam §5.2D.18; scan non-null/pass shape; object-wrapper closure; sorted unique refs; recursive projection coverage; 18-check registry/order; protected metadata 10-field; Ed25519 cryptographic verification; ceremony binding; transcript chain links; final-report scan subject/exact signed bytes; mutation vector JSON/closure; replication artifact/write-outcome/independence links. Resolver reference tambahan memeriksa 165 `digestRef`/`evidenceRef`/`artifactObject` projections dan menemukan zero unresolved/byteSize mismatch. Scratch verifier tidak di-commit.

Digest utama hasil regenerasi round-14: catalog `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118`; generate transcript `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105`; catalog signing transcript `8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031`; report signing transcript `4bf4ece9939066cc5653a011060631a1c2afee91defe497158fdad3b06e89cdf`; verification report `3a684f3704956a3dfb27100fbb59559b127f948ca215327b165e2d97e34509a8`; artifact scan attestation `1c94277cbabb4c776667fae16a43848a21e59c6ff871435c3fd08c6973b72070`; final report scan attestation `6f127909db09c4261297329f2f6847b4bea441320df20aa593bd47833525819c`.

Deferred eksplisit round-13 tetap deferred dan tidak dikerjakan: per-ND exact binding satu byte-package per drill, exhaustive owner/scan/lineage negative mutation matrix, dan full key-copy transition matrix termasuk incident/destruction. `npm run verify` tidak dijalankan sesuai batas lane docs-only. Status tetap **candidate, bukan READY-INTEGRATE**, bukan implementation, bukan owner decision, bukan production evidence, dan bukan production GO.


### 12.14 Round-15 scan-projection correction checkpoint

Round-15 menanggapi canonical independent review round-14 (`docs/reviews/trust-custody-round14-independent-review-2026-12.md`, reviewer commit/object `abacab2` pada review branch) tanpa mengubah file keeper review itu. Koreksi sengaja sempit: hanya scan-attestation projection semantics, regenerasi chain yang tersentuh, dan stale prose scan-topology. Status berikut tetap **candidate correction published-by-lane**, bukan konfirmasi closure; closure substantif hanya dapat diberikan independent re-review.

| Finding review | Status round-15 jujur | Koreksi/batas exact |
|---|---|---|
| R14-B01 artifact scan attestation coverage invalid | **corrected candidate** | §5.2D.5/§5.2D.10 sekarang mendefinisikan satu closed scan-attestation projection function. Untuk subject non-verification-report, coverage adalah direct/non-transitive: `subjectRef`, `consumerIntakeRef` bila non-null, typed refs lain di luar scan execution object, plus pass-validity scanner/ruleset/positive/negative/canary refs. Tidak ada transitive expansion melalui `subjectRef`, dan plain hex digest strings dalam artifact payload tidak menjadi refs. `XG25-BASELINE-SCAN-ATTESTATION` diregenerate dari 12 refs ad hoc menjadi exact 6 refs: artifact payload subject plus lima scan-validity evidence refs. Enam extras lama (catalog, inventory, lineage, generation observation, generation procedure, upstream snapshot) dihapus. Coverage closure baru `123772d30186c7e337739bd8d71a90ecfd40e8a8d2cba573b79b367b1fdbb1d7`; canonical exact bytes length 3001, SHA-256 `7aa8c898354431c46af6a04a892fdc61ee7e5d9356719f9decd7bc36e1654a2b`; terminal attestation digest `d8151bf4aa7a3e1711b6cf36ddb77b07576658ac35660651e48604d9596af5a3`. ||
| Final-report scan projection consistency | **preserved/explicit candidate** | Final-report closure dinyatakan sebagai case eksplisit dalam projection function yang sama: untuk subject root verification report, required set adalah union deduplicated-sorted dari subject root ref, exact signed canonical report bytes ref, seluruh `secretScan.scannedRefs` report unsigned yang exact, typed refs attestation lain, dan pass-validity refs final scan. Ini menjaga boundary round-13/14 tanpa memasukkan final scan attestation ke `reportDigest`. ||
| R14-B02 stale scan-topology prose | **corrected candidate** | Prose `XG25-V-SCAN-TOPOLOGY-001` tidak lagi menyebut closure sebagai hash canonical array. Sekarang menyebut exact versioned object wrapper `{scanCoverageVersion:"xg25-secret-scan-coverage/v1",requiredRefs:scannedRefs}` dan menandai plain-array construction sebagai superseded. ||

Chain yang tersentuh diregenerate, bukan hanya wrapper digest ditambal: verification report memakai artifact scan attestation exact-bytes baru; report scan coverage dan `reportDigest` direcompute; report signing transcript dan signature report diregenerate; final-report scan attestation ikut direcompute. Digest baru: report signing transcript `47455dbf1f2f728581c6b957328253be967ec482c529c6a5078c03386b4e12de`; verification report `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1`; final report scan attestation `291631ed222911b174b5f034f5bfefceec1480dd75b3b136939e9fdf4a9810ea`. Report scan closure `2ecb8b4bfcaa9cd7779c0c3d23a9ae37975ec6f1c5f6aacd1eb760728fb75b73`; final scan closure `9092a827a8b703f6dc8d28310ae802edc14e9cb120611df969779b837b18253f`. Catalog `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118`, generation transcript `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105`, dan catalog signing transcript `8365a5c9a85c351a70a5d8911ea450fba151521c02f6c0fb3e099901edc0b031` regression-unchanged.

Self-recompute semantic pada tip runbook round-15 melaporkan zero failures untuk 29/29 object canonical/metadata/terminal digest, zero D18 repeating placeholders, exact projection scan transcript/report, exact six-ref artifact scan, exact final-report scan case, 5/5 protected metadata + Ed25519 verification, signature-ceremony binding, 18-check registry/order, dan 159 reference projections tanpa unresolved/contentId/byteSize mismatch. Scratch verifier tidak di-commit. Ini bukan independent verification dan bukan full production schema validation.

Deferred eksplisit tetap tidak dikerjakan: per-ND exact binding satu byte-package per drill, exhaustive owner/scan/lineage negative mutation matrix, dan full key-copy transition matrix termasuk incident/destruction. Fixture-quality limitation R13-B08 tetap berlaku: scanner/ruleset/control/replication/checkpoint objects adalah canonical fixture assertions, bukan operational evidence nyata. `npm run verify` tidak dijalankan sesuai batas lane docs-only. Status tetap **candidate, bukan READY-INTEGRATE**, bukan implementation, bukan owner decision, bukan production evidence, dan bukan production GO.

## 13. Kesimpulan R1

Paket ini memberi kontrak operational/machine-checkable yang cukup untuk direview owner dan dipakai sebagai dasar implementation lane XG-25. Ia sengaja konservatif: fingerprint external tetap root operational, catalog/transcript/ledger hanya evidence, artifact native contracts tidak digandakan, dan owner policy tidak diputuskan agent.

Status tetap: **bukan implementation-ready claim, bukan owner approval, bukan production GO**. Round 4 mengoreksi overclaim round-3: R2-B01/canonicalization/signature memiliki kemajuan kuat, tetapi closure final sekarang bergantung pada §5.2D dan independent review ulang; R2-B10 tetap blocked sampai executable hard-gate implementation ada. Status ini tetap bukan implementation-ready claim.
