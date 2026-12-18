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

## 11. Kesimpulan R1

Paket ini memberi kontrak operational/machine-checkable yang cukup untuk direview owner dan dipakai sebagai dasar implementation lane XG-25. Ia sengaja konservatif: fingerprint external tetap root operational, catalog/transcript/ledger hanya evidence, artifact native contracts tidak digandakan, dan owner policy tidak diputuskan agent.

Status tetap: **bukan implementation-ready claim, bukan owner approval, bukan production GO**.
