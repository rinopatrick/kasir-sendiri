# Cross-contract integration audit R1 — 2026-12

Tanggal audit: 2026-12-19
Lane audit: `x/audit-cross-contract-r1`
Status: **docs-only adversarial integration audit; read-only terhadap kontrak; bukan owner decision; bukan implementation authorization; bukan production readiness claim; bukan production GO**

## 0. Pin exact dan evidence doctrine

Pin direkam sebelum audit dimulai. Seluruh evidence semantic di bawah dibaca sebagai git object pada pin ini, bukan dari mutable worktree:

```text
integrate/keeper tip = ed41802191f988a980bab7a64b98fcb17fa516ba
tree                  = 0f4d8542cf5f9cee327fd258cd47ec248923c383
parent                = a8c2344bd44f7a07eb9fd2699a56e27a9361de79
commit time           = 2026-12-19 14:49:04 +0700
subject               = docs(plan): catat dispatch cross-contract integration audit r1
capture UTC           = 2026-12-19T07:53:20Z
```

`ed41802191f988a980bab7a64b98fcb17fa516ba` adalah ancestor exact dari `integrate/keeper` saat audit dimulai. Branch audit awal berada pada parent `a8c2344bd44f7a07eb9fd2699a56e27a9361de79`; ini tidak mengubah evidence karena semua dokumen dibaca dengan `git show ed418...:<path>`.

Blob primary pada pin:

| surface | path | git blob | bytes/lines |
|---|---|---|---:|
| trust | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `ef7c66f8f71c3177f8f8277178692c115004a736` | 351537 bytes / 3182 lines |
| CAS | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `c803865dbe3da483c1c24ad835b6317674383cca` | 444814 bytes / 6949 lines |
| registry | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` | 55494 bytes / 386 lines |
| WS-04 | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` | 747 lines |
| copy-forward | `docs/ops/copy-forward-engine-design-2026-12.md` | `86176d30d2c7b4da108c131ac43fdc41dbff2009` | 1523 lines |
| archive baseline | `docs/ops/archive-cutoff-boundary-baseline-design-2026-12.md` | `38b23a52fddcecf1b3f96b0a949fb1c373d4aa59` | 1284 lines |

Metode: semantic extraction memakai `git show`/`git ls-tree`/`git grep` pada pin. Digest recompute memakai SHA-256 atas exact git blob bytes atau exact printed canonical JSON bytes sesuai label evidence. Tidak ada kontrak yang dimodifikasi.

## 1. Ringkasan verdict seam

| Seam | Finding | Severity exact | Rekomendasi |
|---|---|---|---|
| TRUST↔CAS identity | Dua identity model masih divergen untuk Lane-25 root objects: trust authoritative root digest hasil strip, sedangkan CAS floor content-hash atas immutable stored bytes; canonicalization profile juga berbeda (`xg25-v1` vs archive/copy-forward `v1`) | **SEAM-DEFECT** | Perlu remediation lane cross-contract yang mendefinisikan dual-identity mapping explicit atau satu identity envelope authoritative |
| TRUST↔CAS storage policy | Retention/legal-hold directionally selaras: CAS melindungi F-TRC sebagai dependency verifiability dan legal hold mendahului deletion; tidak ditemukan konflik policy langsung | **SEAM-CONSISTENT** | Pertahankan invariant ini, tetapi jangan dibaca sebagai closure machine integration |
| TRUST↔CAS storage machine integration | CAS round-9 masih memodelkan Lane-25 sebagai R2/currentness unresolved dan tidak ada binding exact antara CAS destruction/replication evidence dengan `artifact-custody-event.v2`/verification report final round-15 | **SEAM-DEFECT** | Refresh CAS dependency model terhadap trust round-15, tanpa fake-closing R2-B10/executable hard gate |
| REGISTRY | Registry yang benar-benar ada pada pin bukan machine-generated manifest R13/R14; currency block point-in-time stale, 9/17 digest current mismatch, final trust round-15/CAS round-9 absent, dan input set tidak konsisten dengan review tree | **SEAM-DEFECT** | Wajib remediation lane registry/cross-contract sebelum registry dipakai sebagai coordination authority apa pun |
| WS-04 upstream | Integrated WS-04 design tidak memuat U1/U2 sama sekali; beberapa artifact references resolvable byte-exact tetapi schema spelling `.jsonl` type-confusing/ambiguous, trust anchor references tidak exact, dan upstream copy identity/inventory tetap blocked | **SEAM-DEFECT** | Perlu upstream remediation input untuk U1/U2, copy output identity, inventory schema, dan trust-anchor binding sebelum WS-04 dispatch |

Rekomendasi audit: **perlu cross-contract remediation lane**. Lane itu harus docs-only/versioned, tetapi scope-nya bukan sekadar refresh pin: ia harus menyelesaikan identity mapping Lane-25↔CAS, refresh CAS dependency state terhadap trust round-15, membuat registry machine-generated dengan enumerated-input-set digest, dan menutup/menolak explicitly upstream operands WS-04. Tanpa lane itu, integrated state fail-closed pada beberapa seam tetapi tidak memiliki satu machine-consistent contract lintas kontrak.

## 2. Seam 1 — TRUST↔CAS identity

### 2.1 Mechanical evidence

Trust Lane-25 final pada pin:

1. `signing-trust-custody-runbook-2026-12.md:129` menetapkan canonicalization suite `kasir-sendiri-canonical-json-sha256-xg25-v1` dan menyatakan suite itu **tidak** mengubah archive `kasir-sendiri-canonical-json-sha256-v1`; integrasi cross-artifact tetap fail-closed sampai upstream diamendemen.
2. Lines 145-150 menetapkan identity authoritative:
   - root object Lane-25 (`catalog`, `transcript`, `artifact event`, `verification report`) memakai root digest dari `stripForRootDigest`;
   - small JSON non-Lane-25 memakai SHA-256 exact canonical file bytes;
   - native/binary artifact memakai SHA-256 final immutable bytes;
   - hash serialized signed container **tidak pernah identity**.
3. Lines 580-597 mendefinisikan `stripForRootDigest`: hanya root digest property dan root `signature` dihilangkan, tanpa recursive stripping.

CAS pada pin:

1. `artifact-cas-retention-contract-2026-12.md:385` menyatakan seluruh artifact immutable di-address oleh content hash SHA-256 lowercase hex; referensi lintas artifact memakai content id/digest, bukan path.
2. Lines 5238 dan 5521 memakai canonicalization `kasir-sendiri-canonical-json-sha256-v1` dari copy-forward §21.5 untuk artifact exchange/digest.
3. F-TRC row line 38 menyebut identity hanya sebagai “content digest per object + catalog/event/epoch chain refs” dan masih menyatakan “R2 crypto/currentness amendment upstream masih pending”.
4. Tidak ada occurrence `stripForRootDigest`, `kasir-sendiri-canonical-json-sha256-xg25-v1`, atau exception F-TRC pada CAS floor yang menyatakan bahwa untuk Lane-25 signed root objects, CAS object id harus root digest hasil strip daripada hash serialized signed container.

### 2.2 Byte-exact counterexample dari baseline bundle 5.2D.18

Audit merecompute langsung 29 object JSON yang dicetak pada §5.2D.18:

```text
sections found                         29/29
printed container length+sha256 exact 29/29
terminal digest objects exact          10/10
contentId/digest occurrences           159 occurrences each; 26 unique tuples
```

Contoh paling tajam:

| object | final printed container | trust terminal/root identity |
|---|---|---|
| `XG25-BASELINE-VERIFICATION-REPORT` | 20193 bytes, SHA-256 `e34d501b6ab7501291dca99234ed68e9649e9e943199178169dac74ee07b49d6` | `reportDigest` `0da20e84417c48b92ac6f2fd48844b7268dcbb182a45f9c5a7f0e8c3c9e232c1` setelah stripping |
| `XG25-BASELINE-CATALOG` | 3361 bytes, SHA-256 `8dacd4c879dacb771a571518b7fb2250fa3a3337e4f7e5a860993e4f8c6dd330` | `catalogDigest` `32143df12c3512c6ff0109a2b61b96ed8067ee8345b19e9c89a3e4b3990a9118` |
| `XG25-BASELINE-TRANSCRIPT` | 7202 bytes, SHA-256 `522f07da5e8eabfd80d1a3a5d904456bd8746d707e02062d5ac44676dea7fdd2` | `transcriptDigest` `0051fec997d64538f444e2b430e6b0fa94444a170fde6edf8d02216428538105` |

Bila CAS menyimpan final signed canonical container bytes apa adanya, content-address CAS adalah hash container (misalnya `e34d501b...`). Tetapi trust authoritative identity untuk report adalah root digest hasil strip (`0da20e84...`), dan trust eksplisit melarang hash serialized signed container menjadi identity. Bila CAS sebaliknya menyimpan stripped canonical object agar identity cocok dengan trust root digest, maka bytes final bertanda tangan tidak lagi menjadi object immutable yang sama dan signature container tidak dapat diverifikasi sebagai stored artifact. Pada pin tidak ada mapping versioned yang menyatakan dua level ini sebagai first-class pair (`storageObjectDigest` vs `trustRootDigest`) dengan rules authoritative.

### 2.3 Verdict seam identity

**SEAM-DEFECT.**

Alasan exact: digest algorithm sama-sama SHA-256, tetapi canonicalization profile dan identity namespace tidak interoperable exact untuk object yang paling penting pada seam ini. Ini bukan sekadar perbedaan domain yang harmless karena CAS mengklaim satu floor content-address untuk seluruh artifact sedangkan trust mendefinisikan identity root Lane-25 yang berbeda dari hash bytes yang akan disimpan CAS. Divergence ini tidak “terselubung” sepenuhnya — trust line 129 dan registry digest note sudah memperingatkan — tetapi pada integrated state pin ia tetap unresolved dan tidak machine-mapped.

## 3. Seam 2 — TRUST↔CAS storage/retention/legal-hold

### 3.1 Policy alignment yang konsisten

Evidence trust:

- `signing-trust-custody-runbook-2026-12.md:2904` — destruction private-key copy tidak menghapus public key metadata; public metadata tetap diretain untuk verification historis.
- Lines 3047-3053 — destruction memerlukan owner approval, final digest untuk artifact non-secret, witness, residual scan, event `destroy` untuk content-bearing artifact, dan tidak menghapus public metadata/evidence historis/catalog/audit events/verification reports.
- Lines 3140-3151 — evidence yang harus diretain mencakup public key/fingerprint, catalog sequences/digests, transcript ids/digests, verification reports, owner decision refs/digests, artifact custody events, relocation/backup/destruction refs, drill reports; private key/secret/hash private key dilarang.

Evidence CAS:

- `artifact-cas-retention-contract-2026-12.md:193-197` — retention/replication floor public custody evidence minimal sama dengan artifact trust-critical yang bergantung padanya; catalog loss/fork/gap fail-closed/quarantine; rotation/compromise/destruction tidak menghapus evidence lama.
- Line 4566 — F-TRC minimal selama artifact trust-critical yang bergantung padanya masih harus diverifikasi; public chain metadata tidak boleh dihancurkan hanya karena key retired/compromised.
- Lines 4577-4581 — destruction harus chain/dependency-aware; F-TRC retention minimal menutup masa verifiability dependents.
- Lines 4622-4628 — `HOLD_ACTIVE` mendahului MAX-R destruction deadline, MIN-R expiry, retention sweep, orphan cleanup, crypto-erase/key destruction, media disposal, relocation yang menghilangkan copy, dan deletion replica/backup/derived copies; missing/invalid `holdCheck` membuat cleanup/destruction evidence invalid.

Untuk pertanyaan deletion proof vs custody retention dan legal-hold precedence vs signing evidence retention, tidak ditemukan konflik semantic langsung: keduanya menolak deletion yang memutus verifiability, keduanya membedakan destruction object dari deletion metadata public, dan legal-hold CAS adalah overlay lebih konservatif, bukan izin menghapus trust evidence.

**Sub-verdict policy:** **SEAM-CONSISTENT**.

### 3.2 Machine integration storage tetap defective

Namun policy alignment bukan machine integration. Evidence adversarial:

1. CAS rows 40-45 (lines 101-106) masih menandai catalog/transcripts/fingerprint/custody event/verification reports sebagai `blocked-upstream-amendment` berdasar R2-B01..B09/B10.
2. CAS line 198 menyatakan R2-B01..B10 unresolved secara agregat. Pada pin, trust round-15 review (`docs/reviews/trust-custody-round15-independent-review-2026-12.md`) ber-verdict **READY-INTEGRATE** dan menyatakan 29/29 baseline bundle exact, 10/10 terminal digest exact, 5/5 Ed25519 valid; hanya R2-B10 executable machine hard gate yang tetap open. Jadi statement CAS terlalu stale/coarse walau residu R2-B10 benar.
3. CAS section 15 `DEP-XG25-01` tetap memakai source findings `LANE25-R2-B01`..`LANE25-R2-B10` dan `exactStopToken` `STOP_XG25_CUSTODY_CONTRACT_OR_DECISION_ABSENT`/`STILL_BLOCKED`; tidak ada refresh machine-readable terhadap final round-15 state.
4. Trust mensyaratkan event `destroy` pada `artifact-custody-event.v2` untuk content-bearing artifact (trust lines 3051-3053). CAS mempunyai `artifact-cas-pair-destruction-evidence.v1` dan legal-hold propagation evidence, tetapi pada pin tidak ada field/versioned mapping yang byte-binding CAS destruction evidence ke trust custody `destroy` event atau verification report. Mereka dapat menjadi dua evidence stream paralel yang masing-masing valid tetapi tidak saling menutup.
5. Replication trust round-15 memiliki machine predicates/exact failure literals (`XG25_REPLICATION_DEGRADED`, `XG25_REPLICATION_QUORUM_FAIL`, independent proof schema). CAS mempunyai extended availability-unit/replication machine besar. Tidak ada profile mapping exact yang menyatakan kapan CAS `AVAILABLE/DEGRADED/FAIL_CLOSED` memenuhi atau tidak memenuhi trust replication quorum untuk F-TRC object tertentu.

**Sub-verdict machine integration:** **SEAM-DEFECT**.

Ini tidak berarti CAS sembarangan menghapus evidence; sebaliknya CAS gagal konservatif/fail-closed. Defectnya adalah integrated state tidak machine-coherent: final trust round-15 dan CAS round-9 tidak saling mengenali pada level schema/evidence/dependency state.

## 4. Seam 3 — REGISTRY / machine manifest

### 4.1 Object yang benar-benar ada pada pin

Registry pada pin adalah blob `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2`, 55494 bytes/386 lines. Ia bukan machine-generated manifest R13/R14 yang dibahas review WS-03 lanjutan:

- commit `01d732edd103c1887f09cf0ca9d78fa7533ecaa8` (R13 tip) **bukan** ancestor pin;
- commit `f7ee04c` (R14 tip, sebagaimana direview) juga **bukan** ancestor pin;
- `docs/reviews/ws03-r14-independent-review-2026-12.md` pada pin ber-verdict **NEEDS-CHANGES — bukan READY-INTEGRATE**;
- review itu menyatakan round-14 tetap tidak memasang machine-generated manifest, input-set digest independent, exact universe, temporal lag semantics, atau executable negative completeness vector.

Dengan demikian premis “machine-generated manifest” tidak terpenuhi pada keeper tip: yang ada hanyalah JSON currency/invalidation block dalam amendment candidate lama.

### 4.2 Currency block stale terhadap pin

`docs/ops/cross-design-artifact-registry-v1-2026-12.md:16-47` menyatakan:

```text
observedIntegrationCommit = bf9a3f62a2c5d0dba1013c8f339547a642cd7f30
digest algorithm             = sha256-over-git-blob-bytes
observedUpstreamDocuments    = 17
```

Audit merecompute seluruh 17 entries pada pin:

| result | count |
|---|---:|
| digest match | 8/17 |
| digest mismatch | 9/17 |
| missing file | 0/17 |

Mismatch exact:

| path | declared sha256 | actual sha256 at pin |
|---|---|---|
| `docs/ops/signing-trust-custody-runbook-2026-12.md` | `16dabed3ceece4387965e134835de0f4f5e1e44886730d90dd933ef7a853dbe6` | `74202eb89b1fd3d7961d267bb6442160faa37a241e883b738c8866b9c3d294a5` |
| `docs/reviews/signing-trust-custody-r1-2026-12.md` | `1106d138cc5a163a36b8006c9d78fe091664660ac440045727c0392cd14fd2ea` | `fd2c1a1a3f4aa93a559a03a6c51381eb6488c806a3fff15f39e7d8592f0f30c8` |
| `docs/ops/ws01-scale-cost-fix-design-2026-12.md` | `25781e0e9cc49c9694ff2c871f52876961dfdb9e9d7c7d757030e50bcacfc2e1` | `bd04a8e575e2a713077fb9d147b0c592d6b4e476e9ba718ff6f4c6fd35b3d55a` |
| `docs/reviews/ws01-streaming-contract-r1-2026-12.md` | `be4cf500b7620ea8117c2b1d916f51c44dac535025fd37a326492ff559ed4d7e` | `9e6e96417c3f651e642b037f0f5fa51fec5198a819b181c7999e0d570fc49915` |
| `docs/ops/em6-streaming-redesign-2026-12.md` | `ba5daf774b1bb2ff7985f8ac654ce2902f54bcff03409a7f7367c197e076b256` | `d7c29d3a93cfd3a0b03187865bc939e30812f214f11ac18cb8046478333fd783` |
| `docs/ops/artifact-cas-retention-contract-2026-12.md` | `02ed6a26a523fcad5cfe1fed25b3ea6a1f27b7f4b82e133da21cd0f893af4576` | `d9ee922fc25e593c06e635879a86e14e6d5c1461d698a2e93ef9ec6981b46884` |
| `docs/reviews/artifact-cas-retention-r1-2026-12.md` | `cb06c536031815069d8d216c14175198f293553ac9cc019dabb0618c82eb27bc` | `411672df421fcee5a0033b02312045d5b26bd3ced4a8f375c387a3883abea599` |
| `docs/reviews/owner-packet-r4-2026-12.md` | `1f2907765bdd210cd2f47021043a40c2dfd8740372d7d63d07c01a332d714890` | `f1e1ab530e0fba2ece70b9254580bf82c25b5fa2e9a759fd254584df5a4202b2` |
| `docs/reviews/migration-test-contract-coverage-2026-12.md` | `7f302bd1660d72b9c136b8b0c029a14ab2a75c5628ba71602259c7aac8a1e055` | `fd551dd592bda55b1986b993166ab8a53b364c2dd7ba4af846032ee9c428a081` |

8 entries yang masih match adalah exact-lineage design/review, WS-04 design/review, partition spec/review, dan EM7+ design/review.

### 4.3 Final verdict extraction/input set inconsistent

Pada pin, review final yang benar-benar ada:

| lane family | files at pin | final relevant verdict |
|---|---:|---|
| WS-03 independent reviews | 9 | round-14 **NEEDS-CHANGES** |
| WS-01 streaming independent reviews | 2 | round-4 **READY-INTEGRATE** |
| owner surface independent reviews | 4 | round-4 **READY-INTEGRATE** |
| trust custody independent reviews | 5 | round-15 **READY-INTEGRATE** |
| artifact CAS independent reviews | 8 | round-9 **READY-INTEGRATE** |
| WS-04 remediation independent reviews | 10 | round-11 **NEEDS-CHANGES** / WS-04 **NOT_DISPATCHABLE** |

Total `docs/reviews` files at pin: 182; file dengan substring `independent-review`: 38.

Registry currency block tidak memuat final review evidence berikut sebagai input:

- `docs/reviews/trust-custody-round15-independent-review-2026-12.md` — sha256 `9135d8de7c6260dad8ca253039fee6e0061db5e345822b00cb915145f13f0fdd`, verdict **READY-INTEGRATE**;
- `docs/reviews/artifact-cas-round9-independent-review-2026-12.md` — sha256 `59d7c39a2552b62a1b857f40826c7daede4e53cc2bac2675a0f8f5f0b371030d`, verdict **READY-INTEGRATE**;
- `docs/reviews/ws01-streaming-round3-independent-review-2026-12.md` dan round-4;
- `docs/reviews/owner-surface-round4-independent-review-2026-12.md`;
- seluruh review sequence WS-04 remediation r2-r11.

Sebaliknya registry masih mengobservasi `signing-trust-custody-r1` dan `artifact-cas-retention-r1`, yaitu evidence awal yang bukan final round-15/round-9. Oleh karena itu verdict extraction final integrated states tidak terjadi: tidak ada machine field pada registry pin yang mengekstrak verdict trust round-15 atau CAS round-9; registry bahkan tidak memiliki entries untuk file-file itu.

**Registry verdict:** **SEAM-DEFECT**.

## 5. Seam 4 — WS-04 upstream references

### 5.1 U1/U2 dan inventory/copy identity

Mechanical probe pada integrated WS-04 design blob `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab`:

```text
U1                              0 occurrences
U2                              0 occurrences
inventory machine-readable      0 occurrences
outputTargetCopyInventoryId     0 occurrences
archive-cutoff-trust-bundle.v1  0 occurrences
trusted fingerprint             0 occurrences (exact lowercase phrase)
trust/key epoch                 2 occurrences
```

Ini berarti integrated WS-04 design pada pin tidak menyatakan dependency U1/U2 sama sekali. U1/U2 hanya muncul pada review remediation round-9/10/11 yang terintegrasi sebagai evidence, tetapi design remediation yang mereka nilai tidak terintegrasi: review round-11 mencatat final remediation design blob `24a44a0f853d3c50ee962eb90317f3a22a9730eb`, sedangkan pin masih memakai blob `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab`.

Review round-11 pada pin ber-verdict **NEEDS-CHANGES** dan menyatakan WS-04 tetap **NOT_DISPATCHABLE**. Evidence yang relevan dari review itu: U1/U2 honest `BLOCKED-UPSTREAM`, tetapi adapter tetap tidak machine-exact; canonical inventory row tidak constructible karena WS-00 inventory boleh JSON/markdown/printed; `outputTargetCopyInventoryId` bukan operand upstream yang machine-resolvable; acceptance evidence refs tidak masuk exact field list/digest.

### 5.2 Artifact-token cross-reference map

Audit mengekstrak 11 token artifact/upstream unik (21 occurrences) dari integrated WS-04 design dan membandingkannya byte-exact dengan copy-forward engine dan archive baseline:

| token | WS-04 lines | resolution |
|---|---|---|
| `copyforward-archive-only-complement.v1` | 204,359 | byte-resolvable in copy-forward line 1402 |
| `copyforward-baseline-artifact.v1` | 201,317 | byte-resolvable in copy-forward/archive |
| `copyforward-baseline-membership-oracle-manifest.v1` | 201,318 | byte-resolvable in archive baseline line 16 |
| `copyforward-baseline-membership-oracle-rows.v1.jsonl` | 201 | byte-resolvable in archive baseline line 16 |
| `copyforward-finalization-journal.v1.jsonl` | 204,359 | byte-resolvable in copy-forward lines 1074/1404 tetapi **ambiguous/type-confusing** sebagai logical schema identifier |
| `copyforward-logical-lineage-companion.v1` | 204,359 | byte-resolvable in copy-forward |
| `copyforward-movement-ordinal-manifest.v1` | 204,359 | byte-resolvable in copy-forward |
| `copyforward-row-partition-manifest.v1.jsonl` | 204,359 | byte-resolvable in copy-forward line 1401 tetapi **ambiguous**: copy-forward line 1033 memakai logical `copyforward-row-partition-manifest.v1`, dan R4 registry mendefinisikan pair summary+rows terpisah |
| `copyforward-selection-matrix.v1` | 203,359 | byte-resolvable in copy-forward/archive |
| `copyforward_archive_cutoff` | 163,399,403 | absent dari copy-forward/archive; resolvable hanya di EM7+ (2 occurrences), sesuai WS-04 line 403 yang memang menyebut EM7+ §7.1 |
| `kasir-sendiri.archive-cutoff-boundary-manifest.v1` | 202 | byte-resolvable in archive baseline line 37 |

Klasifikasi:

- **resolvable-exact (limited byte-level):** 8/11 token tidak type-confusing pada probe byte-level;
- **ambiguous:** `copyforward-finalization-journal.v1.jsonl` dan `copyforward-row-partition-manifest.v1.jsonl`, karena spelling `.jsonl` dipakai sebagai seolah-olah logical schema padahal storage/registry amendments menyatakan logical schema identifier tidak memakai suffix filename/media; `copyforward-finalization-journal.v1.jsonl` bahkan disebut CAS section 1.2.2 sebagai spelling lama type-confusing, bukan alias schema;
- **dangling terhadap dua upstream yang diminta:** literal mode `copyforward_archive_cutoff` tidak ada dalam copy-forward/archive baseline, walau ada di EM7+;
- **ambiguous trust anchor:** WS-04 line 337/339 meminta “trust fingerprint/key epoch rehearsal” tetapi tidak menyebut `archive-cutoff-trust-bundle.v1`, tidak menyebut runbook signing/trust custody final, dan tidak menyatakan canonicalization/signature domain/custody reference exact. Archive baseline line 803 justru mendefinisikan `archive-cutoff-trust-bundle.v1` sebagai external trust input.

**WS-04 verdict:** **SEAM-DEFECT**. Masalah utamanya bukan hanya upstream belum ada; integrated design juga tidak merepresentasikan dependency U1/U2 yang oleh review remediation dianggap blocker. Ini input kuat untuk upstream remediation decision: jangan dispatch WS-04; remediasi upstream inventory schema/copy identity/trust anchor lebih dulu.

## 6. Digest cross-reference sweep

### 6.1 Scope dan extraction rule exact

Sweep dilakukan atas primary integrated contract surfaces berikut:

- `docs/reviews/ws01-streaming-contract-r1-2026-12.md` dan `docs/ops/ws01-scale-cost-fix-design-2026-12.md` untuk WS-01;
- `docs/reviews/owner-packet-r4-2026-12.md`, `docs/ops/owner-decision-packet-2026-12.md`, dan `docs/ops/owner-decision-worksheet-2026-12.md` untuk owner surface;
- `docs/ops/signing-trust-custody-runbook-2026-12.md` untuk trust;
- `docs/ops/artifact-cas-retention-contract-2026-12.md` untuk CAS;
- `docs/ops/cross-design-artifact-registry-v1-2026-12.md` dan `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` karena seam registry/WS-04 secara eksplisit diminta.

Extraction cross-contract menghitung hanya direct document/object digest references: path/object plus hex64 yang mengikat dokumen/artifact lain atau pinned historical object yang dipakai untuk cross-contract invalidation. Hex pada fixture vectors internal trust/CAS tidak dihitung sebagai cross-contract karena tidak mereferensikan kontrak/dokumen lain; volume mentahnya tetap dicatat di sini untuk transparansi:

| surface | hex occurrences | unique hex |
|---|---:|---:|
| WS-01 contract | 1 | 1 |
| WS-01 design | 0 | 0 |
| owner packet R4 | 44 | 13 |
| owner decision packet/worksheet | 0 | 0 |
| trust runbook | 822 | 130 |
| CAS contract | 374 | 250 |
| registry candidate | 17 | 17 |
| WS-04 integrated design | 0 | 0 |

Sebagai control independent terhadap extraction path-based, audit juga membandingkan setiap unique hex64 lintas scoped surfaces tanpa memandang nearby path. Hanya 4 nilai hex64 muncul di lebih dari satu surface:

```text
000000...0000  trust x6, CAS x4   sentinel/zero test vector, bukan cross-contract reference
111111...1111  trust x4, CAS x14  repeated fixture/sentinel vector, bukan document/object reference
02ed6a26...57  CAS x1, registry x1  stale artifact-CAS pin lama yang memang dibahas section 6.2
cb06c536...bc  CAS x1, registry x1  stale artifact-CAS-r1 pin lama yang memang dibahas section 6.2
```

Tidak ada baseline object digest Lane-25 non-sentinel yang muncul byte-identical di CAS/owner/WS-01/WS-04 surfaces. Ini konsisten dengan finding seam identity: tidak ada object-level cross-reference runtime yang benar-benar menghubungkan trust baseline bundle ke CAS; cross-reference yang ada masih pada level dokumen/pin historis.

### 6.2 Recompute results

Total direct cross-contract references extracted: **47**.

Semua 47 diuji; tidak ada missing/untested reference:

| class | count | byte verification |
|---|---:|---|
| owner packet R4 ADR/design source rows | 26 | **26/26 pass** — 24 pass sebagai current path blob bytes at pin; 2 PCG rows pass terhadap explicit historical blob `a907089e868d70ba3626508f600b62df6379c34f` dengan sha256 `09ad7cff1b49332b7116f861c3d24dc350f3dbb9704337961de481569eb2a97d` |
| registry `observedUpstreamDocuments` | 17 | **8/17 pass, 9/17 fail** sesuai tabel mismatch section 4.2 |
| CAS explicit historical registry-review pin | 1 | **1/1 pass** — blob `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` recompute exact `0ef71d3826f0596b24ff36fb7d02b73eb05c4964d4bb2566bdef6b75d95cdf52` |
| CAS declared stale old pins | 3 | **3/3 pass sebagai historical pins** — masing-masing ditemukan pada blob historical commit `ef3799f69064b64e17ab672a367f041486446f04`; semuanya mismatch bila salah dibaca sebagai current pin, dan memang dilabeli stale/invalidating oleh CAS |

Ringkasan jawaban yang diminta:

```text
cross-references total             47
references byte-verified accurate  38
references failed byte-exact        9
references missing/untested         0
```

Catatan interpretasi penting: 3 CAS stale old pins tidak dihitung failed karena dokumen secara eksplisit menyatakannya digest pin lama/invalidation trigger; recompute menemukan blob historical exact untuk ketiganya. Sebaliknya 9 failures adalah failure nyata karena registry menyajikannya sebagai observed current upstream documents pada `integrate/keeper`, tetapi digestnya tidak cocok dengan blob pada pin audit.

Selain sweep cross-contract, audit merecompute baseline fixture trust 5.2D.18 sebagai control mekanis: 29/29 printed container hashes exact dan 10/10 terminal digest objects exact. Ini memperkuat bahwa defect identity bukan karena baseline trust salah hitung, melainkan karena model identity CAS/trust tidak dipetakan.

## 7. Inventory findings final

| ID | Severity exact | Finding |
|---|---|---|
| CC-01 | **SEAM-DEFECT** | Lane-25 root identity vs CAS object identity divergen; tidak ada dual-digest mapping authoritative |
| CC-02 | **SEAM-DEFECT** | Canonicalization suite `xg25-v1` vs copy-forward/archive `v1` tidak dinyatakan interoperable; trust sendiri mempertahankan fail-closed boundary |
| CC-03 | **SEAM-CONSISTENT** | Retention/destruction/legal-hold policy directionally aligned: evidence historis tidak dihapus, hold mendahului deletion, dependency graph menolak cleanup unsafe |
| CC-04 | **SEAM-DEFECT** | CAS round-9 machine dependency state stale/coarse terhadap trust round-15; tidak ada schema/evidence mapping untuk custody destruction dan replication quorum |
| CC-05 | **SEAM-DEFECT** | Registry at pin bukan machine-generated R13/R14 manifest; currency block stale, 9/17 digest mismatch, final verdict trust r15/CAS r9 tidak terepresentasikan |
| CC-06 | **SEAM-DEFECT** | WS-04 integrated design tidak memuat U1/U2; upstream inventory machine-readable schema dan output copy identity tetap unresolved; WS-04 NOT_DISPATCHABLE menurut review round-11 |
| CC-07 | **SEAM-DEFECT** | Beberapa WS-04 artifact schema references byte-resolvable tetapi semantically ambiguous/type-confusing karena `.jsonl` suffix dipakai sebagai logical schema identifier |
| CC-08 | **SEAM-DEFECT** | WS-04 trust-anchor references (“trust fingerprint/key epoch rehearsal”) tidak exact terhadap `archive-cutoff-trust-bundle.v1` atau signing/trust custody final |

Tidak ada finding **SEAM-CONSISTENT** selain CC-03 pada lima seam utama. Namun CC-03 tidak boleh dibaca sebagai readiness atau closure; ia hanya menyatakan tidak ada kontradiksi policy langsung pada storage retention/legal-hold.

## 8. Rekomendasi cross-contract remediation lane

**Rekomendasi: YA, perlu cross-contract remediation lane.** Lane tersebut minimum harus:

1. Mendefinisikan identity bridge versioned untuk F-TRC/Lane-25:
   - `storageObjectDigest` atas final immutable stored bytes;
   - `trustRootDigest` dari `stripForRootDigest`;
   - rules kapan keduanya wajib disimpan berdampingan, field names exact, dan verifier behavior saat salah satu absent/mismatch.
2. Menyatakan interoperability atau intentional separation canonicalization `kasir-sendiri-canonical-json-sha256-xg25-v1` vs `kasir-sendiri-canonical-json-sha256-v1` dalam registry authoritative, dengan negative vectors type-confusion.
3. Refresh CAS dependency model terhadap trust round-15 secara exact: pisahkan R2-B10 executable hard-gate residual dari blocker R2 lama yang sudah tertutup; jangan menghapus STOP owner/implementation gates.
4. Membuat binding lintas destruction/replication evidence: CAS destruction evidence ↔ `artifact-custody-event.v2` destroy event ↔ verification report checks, dengan digest refs dan applicability rules exact.
5. Mengganti registry candidate stale dengan machine-generated manifest yang memiliki generator version, exact enumeration universe, input-set digest independent, pin-vs-evaluated semantics, declared lag bila memang diizinkan, serta omission negative vector. Input minimum pada refresh berikutnya harus mencakup trust round-15, CAS round-9, owner round-4, WS-01 round-3/4, WS-03 round-14, dan WS-04 round-11.
6. Menutup upstream operands WS-04 sebelum dispatch: U1 inventory machine-readable schema, U2 copy-forward output copy identity, exact trust anchor reference, dan cleanup spelling logical schema versus filename/media suffix.

Sampai lane itu selesai dan direview independen pada pin baru, integrated keeper state harus diperlakukan **fail-closed untuk cross-contract machine consumption**. Ini bukan production NO-GO/GO dan bukan owner decision; ini strictly audit integration lintas kontrak pada pin yang tercatat di atas.
