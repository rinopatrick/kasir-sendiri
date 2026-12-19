# Independent review round-20 — WS-03 cross-design artifact registry — 2026-12

Lane review: `x/review-ws03-r20-independent`
Status: **independent adversarial review docs-only; read-only terhadap kontrak; bukan owner decision, bukan ratification, bukan implementation authorization, bukan implementation readiness, dan bukan production GO**

## 0. Verdict exact

**Verdict exact: NEEDS-CHANGES — bukan READY-INTEGRATE.**

Round-20 memang memperbaiki sebagian permukaan round-19: laneAttributionRule kini memuat transformasi fallback exact dan field `roundExtractionFailure` yang distinct dari round-0; withdrawal scan atas extraction v3/v4 bersih (tidak ada dual authority v3/v4 pada pointer — pointer tunggal `verdict-extraction.v5`); universe regeneration factual at `fff2516` benar (50/50 entries, 99/99 digest cocok, zero UNKNOWN verdict di bawah charitable extraction); regression vectors XV-P1/DV/RV recompute byte-exact; dan machine revision r12 coherent di dalam currency block itu sendiri.

Tetapi keempat closure condition r19 belum terpenuhi AT-PIN, dan satu di antaranya justru memburuk menjadi kontradiksi internal baru. Schema revalidation tetap unsatisfiable — root `addedPaths` masih wajib sekaligus presence-rejected, dan remediation menambahkan kontradiksi kedua pada `lagWindow.addedPaths` yang dinyatakan sole authority sekaligus "withdrawn-machine — presence rejected" dalam satu baris tabel yang sama. Extraction v5 memuat dua regex yang saling bertentangan di dalam satu authority text (dual authority internal), coverage counts tidak reproducible di bawah literal grammar, dan seluruh proof machinery (`r20_impl.py`, probe input bytes) tidak committed sehingga tidak machine-executable from committed evidence. Pin coherence rusak: enumeration/digest/manifest/proofs semuanya dihitung pada `fff2516` tetapi `provenancePin.integrationCommit` tetap `70a67d6`, menghasilkan dokumen yang internally mixed-pin, kontradiksi "47-universe" vs `pathCount=50` dalam satu machine block, dan positive currency block yang gagal step-9 pada pin yang dideklarasikan dirinya sendiri. Companion propagation addendum R20 membuat klaim machine-checkable yang false — sweep yang diklaim sudah dilakukan manifestly tidak dilakukan.

Empat blocker exact:

1. **R20-01 — schema revalidation tetap unsatisfiable, kini dengan dua kontradiksi simultan: root `addedPaths` wajib+forbidden (tidak berubah dari r19) DAN `lagWindow.addedPaths` sole-authority+presence-rejected dalam baris yang sama; positive controls gagal shape-validation di semua empat kombinasi.**
2. **R20-02 — extraction v5 tidak uniquely determined: regex utama dan regex parenthetical "(form TOKEN. valid…)" dalam authority text yang sama saling bertentangan pada input nyata (`**NEEDS-CHANGES.**`); coverage counts 42/5/3/0 tidak reproducible di bawah literal grammar (21/50 universe files diverge); probes tidak machine-executable karena executor `r20_impl.py` dan probe input bytes tidak committed.**
3. **R20-03 — pin coherence rusak: enumeration, digest, evidence manifest, dan ketiga machine proofs dihitung at `fff2516` tetapi `provenancePin.integrationCommit` tetap `70a67d6`; `inputBytesReference` menyebut "47-universe" sedangkan `pathCount=50`; step-9 gagal pada declared pin (digest mismatch + 3 extraneous entries yang mereferensikan blob yang tidak exist at `70a67d6`); pin-sequencing.v1 dilanggar oleh dokumen itu sendiri.**
4. **R20-04 — companion propagation addendum R20 membuat klaim machine-checkable yang false: status lines ketiga dokumen masih menyebut "koreksi R11" sedangkan machine revision r12 dan title "koreksi R12"; schema example 0B.2 masih "misal `r11`"; sweep yang diklaim tidak terjadi.**

Verdict ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.

## 1. Evidence doctrine, target, dan object identity

Review ini tidak memakai working tree lane implementasi atau lane final report sebagai semantic evidence. Evidence dibaca langsung dari git object pada branch `x/plan-ws03-reconciliation-r5` range yang ditugaskan. Working copy cabang review hanya dipakai untuk menulis dokumen ini setelah verification selesai. Seluruh re-execution dilakukan dengan script independent reviewer (Python + `git cat-file` batch), bukan dengan mempercayai boolean assertion di dalam artifact.

| label | object/commit | fakta exact |
|---|---|---|
| `BASE` | `93a21a76e810c1c19c1db7f1c277f3dbea9f26cf` | base range; subject `docs(reviews): R18-03 companion propagation r12 + false-history correction`; commit time `2026-12-19T19:40:38+07:00` |
| `C1` | `44494b21149f5fbf9d948b6370f19a974d47e4f9` | commit round-20 pertama; parent `93a21a76`; subject `docs(reviews): R20 — schema satisfiability + extraction v5 + closure versioning`; commit time `2026-12-19T20:18:38+07:00` |
| `TIP` | `4bfff76e76e5fcbd35efbeb6d910de535e165b7d` | review target / tip; parent `44494b2`; subject `docs(reviews): R19-02/03 grammar punctuation exact + companion coherence sweep`; commit time `2026-12-19T20:18:55+07:00` |
| `R20REG` | git blob `18038d189b4d36874f277f2318e8605dbdf6dc47` | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` at `TIP`; 230519 bytes; 3147 lines; blob-content sha256 `1d951912a385830f3316c0d3569ea55525b31cd00a9780fb83406bf0d0819a08` |
| `R20REC` | git blob `bdff7065a2028c2370af13c864d9f7c91959e8f1` | `docs/reviews/ws03-cross-design-reconciliation-r4-2026-12.md` at `TIP`; 70105 bytes; sha256 `b897618a418500734b066a61987d7de2e75e3110b2902130ea132689e317d5cd` |
| `R20SELF` | git blob `f37b4a8f2591cf923c4d053f3e185ee471379619` | `docs/reviews/ws03-r4-amendment-review-2026-12.md` at `TIP`; 36039 bytes; sha256 `f5a17aa54b2539a36688bf0fc2ee64a6a177114fd9af8775761f39f391488529` |
| `DECLARED-PIN` | `70a67d6abccc269916f99816f3e25e172053d9f0` | `provenancePin.integrationCommit` dalam `R20REG:L49`; subject `docs(plan): catat integrasi seam-r2/ws03-r18 reviews + dispatch corrections`; commit time `2026-12-19T19:38:58+07:00` |
| `PROOF-PIN` | `fff25166c94d23b82cd24d36b731e05d93c34852` | `computedAtPin`/`observationAt` yang dipakai ketiga machine proofs dan postPinObservations (`R20REG:L2023,L2025,L2509,L2521,L2538`); subject `docs(plan): catat integrasi ws03-r19 + dispatch r20`; commit time `2026-12-19T20:16:43+07:00` |

Diff `BASE..TIP` menyentuh tepat tiga file markdown: registry (+111/−50 net), reconciliation companion (+4), amendment self-review companion (+4). **Tidak ada executable generator, validator harness, fixture machine, atau probe-input file dalam diff** — padahal ketiga machine proofs menyebut executor `r20_impl.py` dan probe input hashes. `git grep r20_impl.py 4bfff76` hanya menemukan string di dalam registry markdown itu sendiri; tidak ada path `r20_impl.py` di tree. `git diff --check 93a21a76..4bfff76` bersih.

First-parent chain `DECLARED-PIN..PROOF-PIN` menambahkan tepat tiga independent-review universe members: `cross-contract-seam-r3`, `ws03-r19`, `ws04-remediation-r15` — yaitu universe 47@`DECLARED-PIN` → 50@`PROOF-PIN`.

Line references `R20REG:L…` di bawah merujuk line number blob `R20REG`, bukan mutable checkout.

## 2. Mechanical verification results per assigned item

| assignment | result | mechanical evidence ringkas |
|---|---|---|
| 1. satisfiability: positive controls VALID lagi; addedPaths single-authority; validation order total; truth-table sweep | **FAIL** | Root satisfiability truth-table atas 4 kombinasi (same-pin/post-pin × include/omit root `addedPaths`): semua gagal shape-validation — include → `schema-violation: root-addedPaths-present`; omit → `schema-violation: missing-root-field: addedPaths`. Tidak ada artifact yang dapat lolos shape. R20-01. |
| 2. extraction v5: assertion grammar exact; mention/history tidak false-positive; tokenization uniquely determined; pointer single-authority; adversarial probes | **FAIL** | Pointer tunggal v5 PASS; withdrawal scan v3/v4 PASS. Tetapi grammar memuat dua regex yang disagree pada input nyata; 21/50 universe files diverge antara literal-main-regex dan charitable extraction; probe proof tidak recomputable (executor+input bytes absent). R20-02. |
| 3. propagation: coherence sweep zero status/title/example merujuk revision lebih tua | **FAIL** | Status line ketiga dokumen masih "koreksi R11" vs machine revision r12; schema example masih "misal `r11`"; addendum R20 mengklaim sweep yang tidak terjadi. R20-04. |
| 4. closure versioning: machineCoverageProof v-current pada pin final; pinSequencing mendaftar proof+pointer; probe proof dengan input bytes/executor reference; failure outcome distinct dari round-0 | **MIXED/FAIL** | `roundExtractionFailure: true` distinct field PASS. pinSequencing mendaftar proof+pointer PASS-nominal (tetapi list terduplikat verbatim 2× dalam string yang sama, `R20REG:L2519`). Probe proof punya `inputBytesSha256` per probe tetapi input bytes tidak committed; executor `r20_impl.py` tidak ada di tree. machineCoverageProof **bukan** pada pin yang dideklarasikan registry — computedAtPin `fff2516` ≠ provenancePin `70a67d6`. R20-02/R20-03. |
| 5. regression: closure proof current pin, universe enumeration, digests, rows/vectors, withdrawal scan, pin-loop | **PASS-factual at PROOF-PIN / FAIL at DECLARED-PIN** | At `fff2516`: universe 50 digest `0b5f6be9…` cocok model; 99/99 blobSha256 digest recompute match; 50/50 lane-state entries byte-equal; zero UNKNOWN. At `70a67d6` (pin yang dideklarasikan): universe hanya 47 digest `91708120…` ≠ model; 3 evidence entries missing blobs. Rows 72/72; XV-P1/DV-P1/DV-P0/RV-P1 recompute byte-exact. R20-03. |
| 6. meta-treadmill simulation: apakah omission classes r17/r18/r19 machine-prevented | **FAIL** | Lihat section 7 — semua omission classes utama masih reproduksi atau bermutasi, bukan ter-cegah machine. |

## 3. Positif yang dipertahankan (jangan diregressi)

Positif berikut diverifikasi independent dari git objects dan **harus dipertahankan** dalam remediation berikutnya:

1. **Universe regeneration factual at `fff2516` benar.** Independent enumeration memakai generic regex menghasilkan 50 paths, digest input set `0b5f6be9a7c1121a922bf57c5d2ac579f921966cfcbd6c72715f3e8c7376e091`, byte-equal `enumeratedInputSetDigest.value` dan `pathCount=50`. Lane-state machine object at `fff2516`: 7 lanes, 50 entries, lane counts artifact-cas 8 / cross-contract-seam 3 / owner-surface 4 / trust-custody 5 / ws01 2 / ws03 14 / ws04 14 — byte-equal dengan re-ekstraksi charitable; zero `roundExtractionFailure`; zero UNKNOWN verdicts.
2. **Digest regression pass at PROOF-PIN.** 99/99 `blobSha256` recompute match sha256 atas exact git blob bytes at `fff2516`; zero missing; zero mismatch. Transisi 96→99 adalah murni penambahan tiga review baru; zero removals.
3. **Golden vectors byte-exact.** XV-P1 first-write payload 226 bytes sha256 `1b6d0d62625439e9049e2d7654f27415ab9525a0104fce6255ea04cfc2859fc4`; DV-P1 canonical row 896 bytes rowsDigest `b74ee34b5f74d06a84afd780449f2e74fc994b22d54f6924f49d2cf613f8130c`; DV-P0 zero-row digest `f23c06057f12b1030245e490cea8312d5e1183af951c01c4bfb34f912572d080`; RV-P1 two-entry preimage 548 bytes dependencySetDigest `065c097db5aaecaf05b092aeecda925e2ca47a49e1f969e14e8e94ef0229d349` — semua reproduce independent.
4. **Artifact row model konsisten.** rowCount field 72 = actual 72; 72 unique rowId; 72 unique artifactSchema; zero missing required fields; zero family-state mismatches; zero blank custodyFamily/artifactRole.
5. **Withdrawal scan bersih untuk extraction.** `verdict-extraction.v3`/`.v4` dan `moving-lane-states.v3`/`.v4` tidak muncul sebagai active machine contract; satu-satunya hit `verdict-extraction.v2`/`moving-lane-states.v2` adalah historical prose non-normative. Pointer extraction tunggal `moving-lane-states.v5-extraction-v5` — dual authority v3/v4 round-19 tertutup pada permukaan pointer.
6. **laneAttributionRule improvement.** Fallback transformation kini exact dan `roundExtractionFailure` distinct dari round-0 — satu sub-point R19-04 tertutup.
7. **False-history correction doctrine tetap ada** di companion documents (blind substitution dilarang, addendum-only).

## 4. R20-01 — schema revalidation tetap unsatisfiable: dua kontradiksi simultan — **critical**

Ini blocker utama dan cukup sendiri untuk NEEDS-CHANGES. R19-01 tidak tertutup; ia bermutasi dari satu kontradiksi menjadi dua.

### 4.1 Kontradiksi pertama (tidak berubah dari r19): root `addedPaths` wajib + forbidden

Mechanical facts:

1. `R20REG:L2615` — "Root object wajib memuat tepat fields berikut — tidak boleh missing, tidak boleh ada unknown field" (closed schema).
2. `R20REG:L2634` — baris tabel 0B.2 masih memuat `` `addedPaths` | array (boleh kosong) | closed objects `{path, currentSha256, note}` … sorted ascending UTF-16 by `path` `` sebagai field biasa dalam daftar fields wajib.
3. Withdrawal rule machine (validation-order/failure enum, `R20REG:L2503`) memuat failure literal `schema-violation: root-addedPaths-present` dan `revalidationRootSchemaExtension.addedPathsOverlapResolution` menyatakan root-level `addedPaths` field DILARANG present.
4. Akibatnya di bawah closed-schema reading literal: artifact yang memuat root `addedPaths` invalid (forbidden); artifact yang tidak memuatnya invalid (missing required field dalam tabel "wajib memuat tepat fields berikut"). **Tidak ada root shape yang valid.**

### 4.2 Kontradiksi kedua (baru di round-20): `lagWindow.addedPaths` sole-authority + presence-rejected

Mechanical facts:

1. `R20REG:L2627` — baris tabel 0B.2 untuk `` `lagWindow.addedPaths` `` berbunyi (truncated quote exact): "sorted ascending; **withdrawn-machine — presence rejected** byte-equal set-difference(enumerated universe at evaluatedCommit, at pinnedCommit); undisclosed post-pin addition invalidating `lag-window-violation…`". Dalam satu baris yang sama field ini (a) harus byte-equal set-difference universe — yaitu harus ada dengan isi benar, dan (b) "withdrawn-machine — presence rejected" — yaitu kehadirannya sendiri ditolak. Search-and-replace withdrawal marker round-20 mengenai baris yang salah: marker yang dimaksudkan untuk root `addedPaths` menimpa/mencemari nested `lagWindow.addedPaths` yang justru dinyatakan sole authority.
2. `revalidationRootSchemaExtension.addedPathsOverlapResolution` menyatakan "sole authority lagWindow.addedPaths" — field nested ini adalah satu-satunya authority untuk post-pin additions.
3. Nested lag truth-table reviewer (10 variants): correct-sorted disclosure pass hanya jika frasa "presence rejected" dibaca tidak literal; omission/extra/binding-mismatch variants reject dengan literal yang tepat. Tetapi karena requiredness nested `lagWindow.addedPaths` tidak pernah dinyatakan terpisah dari frasa kontradiktif itu, **tidak ada reading coherent** di mana field ini simultaneously sole-authority dan presence-rejected.
4. Truth table juga menunjukkan ordering rule tetap tidak machine-exact: correct-set-unsorted tidak punya exact failure literal (`NO-EXACT-FAILURE-LITERAL` pada probe reviewer) — sortedness dinyatakan dalam prose tetapi tidak ada validation-order step atau failure enum entry untuk unsorted `lagWindow.addedPaths`.

### 4.3 Positive-control constructive test (diminta assignment 1)

Reviewer membangun empat positive-control artifacts dari git objects nyata — canonical JSON valid, entries lengkap 99/99, dependencySetDigest dihitung ulang exact, familyEffects lengkap — dalam semua kombinasi:

| control | shape result |
|---|---|
| same-pin / no-lag / include root `addedPaths` | FAIL — `schema-violation: root-addedPaths-present` |
| same-pin / no-lag / omit root `addedPaths` | FAIL — `schema-violation: missing-root-field: addedPaths` |
| post-pin / correct-lag / include root `addedPaths` | FAIL — `schema-violation: root-addedPaths-present` |
| post-pin / correct-lag / omit root `addedPaths` | FAIL — `schema-violation: missing-root-field: addedPaths` |

Positive controls **tidak VALID lagi** — pertanyaan assignment (1) terjawab negatif. Schema tetap unsatisfiable.

**Closure condition exact untuk R20-01:** (a) root `addedPaths` dihapus dari tabel 0B.2 ATAU withdrawal-nya dicabut — satu authority tunggal, tidak keduanya; (b) baris `lagWindow.addedPaths` dibersihkan dari marker "withdrawn-machine — presence rejected" yang salah tempat, dengan requirement exact (sorted ascending UTF-16, byte-equal set-difference, presence wajib bila set-difference non-empty atau selalu wajib — pilih satu dan tulis exact); (c) sortedness violation punya exact failure literal dalam validation order; (d) positive-control artifact valid dibangun dan divalidasi machine end-to-end sebagai regression fixture committed.

## 5. R20-02 — extraction v5 tidak uniquely determined; probes tidak machine-executable dari committed evidence — **critical**

### 5.1 Dual regex internal dalam satu authority text

Commit `4bfff76` (grammar punctuation exact) memasukkan parenthetical "(form **TOKEN.** valid, regex `(TOKEN)[.:]?(?:\*\*|__)?`)" ke dalam form-(i), tetapi mempertahankan regex utama form-(i) `^\s*(?:[-*]\s*)?(?:\*\*)?(TOKEN)(?:\*\*)?\s*[.:]?\s*$`. Kedua regex ini berada dalam satu authority text tunggal (`verdict-extraction.v5`) dan **saling bertentangan pada input nyata**:

Probe reviewer `punct_inside_bold` — input line `**NEEDS-CHANGES.**` (bold dengan punctuation di dalam bold markers, persis pola yang dipakai banyak review file nyata):

- regex utama: tidak match apa pun — punctuation `.` berada sebelum closing `**`, sehingga `(TOKEN)(?:\*\*)?\s*[.:]?\s*$` gagal (setelah token langsung ada `.` bukan `**` atau akhir);
- regex parenthetical: match — `(TOKEN)[.:]?(?:\*\*|__)?` menerima token lalu `.` lalu `**`.

Dua regex dalam authority text yang sama memberikan jawaban berbeda untuk input yang sama. Ini adalah dual authority **internal** — persis kelas cacat yang commit message `4bfff76` klaim eliminasi. Grammar tidak uniquely determines extraction.

### 5.2 Coverage counts tidak reproducible di bawah literal grammar

machineCoverageProof (`R20REG:L2507-L2517`) mengklaim `formAOnly 42, formBOnly 5, bothForms 3, neitherForm 0, unknownAfterV5 0` atas 50 universe paths. Re-ekstraksi independent reviewer menunjukkan:

- Di bawah **charitable** extraction (menerima verdict-label lines dengan trailing text, bold-with-punctuation, dst.), seluruh 50/50 files mengekstrak verdict non-UNKNOWN — konsisten dengan klaim.
- Di bawah **literal** main-regex extraction, **21/50 universe files diverge** — mayoritas mengekstrak UNKNOWN karena verdict lines mereka adalah bold-with-trailing-text atau punctuation-inside-bold yang tidak match strict whole-line/label forms.

Karena grammar tidak menyatakan reading mana yang authoritative (lihat 5.1), coverage counts 42/5/3/0 tidak reproducible dari text yang committed — ia hanya reproducible di bawah interpretasi charitable yang tidak tertulis. Ini melanggar closure condition r19 bahwa extraction grammar "uniquely determines" assertion-vs-mention.

### 5.3 Interaksi verdict-label × historical-exclusion

Probe `current_round_label` reviewer: verdict-label line dalam segmen yang juga menyebut round reference (misal "round r19") mengekstrak UNKNOWN karena historical-mention exclusion `\br\d+\b` fires. Banyak verdict sections nyata menyebut round numbers. Interaction antara verdict-label form dan historical-exclusion tidak dispesifikasi exact — apakah exclusion hanya berlaku untuk historical lines atau juga men-suppress verdict-label lines dalam segmen yang sama — sehingga extraction lagi-lagi reviewer-dependent.

### 5.4 Probe machinery tidak machine-executable dari committed evidence

`extractionProbesProof` (`R20REG:L2536-L2590`) memuat 8 probes dengan `inputBytesSha256` per probe dan `executorReference: "r20_impl.py lane generator machine-executed"`. Mechanical facts:

1. `git ls-tree -r 4bfff76` tidak memuat path `r20_impl.py` — executor tidak committed. `git grep r20_impl.py 4bfff76` hanya menemukan references di dalam registry markdown.
2. Probe input bytes tidak committed di mana pun — hanya sha256 digests. Probe tidak dapat di-recompute independent: reviewer tidak dapat memverifikasi bahwa input dengan hash `b838a24d…` benar-benar input yang dimaksud, apalagi bahwa executor menghasilkan `got` yang diklaim.
3. `machineCoverageProof.executorReference` dan `closureProof.inputBytesReference` juga menyebut executor yang sama (`R20REG:L2517,L2533-L2534`).

Ini persis melanggar r19 closure condition (2) dan (4): "probes machine-executable **from committed evidence**" dan "regenerated at final pin **by committed executable machinery or machine transcript**". Boolean assertions `pass: true` / `allPass: true` tanpa machinery adalah exactly kelas proof-by-assertion yang r19 tolak.

**Closure condition exact untuk R20-02:** (a) satu regex tunggal per form, atau precedence rule exact antar alternatif, dengan punctuation-inside-bold dan trailing-text cases dispesifikasi; (b) verdict-label × historical-exclusion interaction exact (scope exclusion per-line, bukan per-segment, atau sebaliknya — tulis); (c) coverage counts diregenerate dan reproducible di bawah grammar literal yang committed; (d) executor (script atau machine transcript dengan input bytes lengkap) committed di repo sehingga setiap probe recomputable independent.

## 6. R20-03 — pin coherence rusak: dokumen internally mixed-pin — **critical**

### 6.1 Mechanical facts

1. `R20REG:L49` — `provenancePin.integrationCommit = 70a67d6abccc269916f99816f3e25e172053d9f0` dengan refreshNote "r19 refresh … (regenerasi total per pin-sequencing.v1)".
2. `R20REG:L2023-L2025` — `postPinObservations.note`/`observationAt = fff25166c94d23b82cd24d36b731e05d93c34852`.
3. `R20REG:L2509,L2521,L2538` — ketiga machine proofs (`machineCoverageProof`, `closureProof`, `extractionProbesProof`) `computedAtPin = fff2516…`.
4. `completenessModel.enumeratedInputSetDigest` = `0b5f6be9a7c1121a922bf57c5d2ac579f921966cfcbd6c72715f3e8c7376e091` dengan `pathCount 50` dan pinSemantics "enumerasi exactly at provenancePin.integrationCommit".
5. `machineCoverageProof.inputBytesReference` (`R20REG:L2516`) — "enumeratedInputSetDigest 0b5f6be9… atas **47-universe** pinned paths" — secara literal mengklaim digest yang sama atas universe 47, sedangkan pathCount model 50. Kontradiksi dalam satu machine block.

Independent re-execution:

| check | at `70a67d6` (DECLARED) | at `fff2516` (PROOF) |
|---|---|---|
| universe count | **47** | **50** |
| universe digest | `91708120e72f5c100cb7b06309b3482b0c3024b30fa0fab5669f7e3448a92e05` | `0b5f6be9a7c1121a922bf57c5d2ac579f921966cfcbd6c72715f3e8c7376e091` |
| digest == model value | **TIDAK** | YA |
| blobSha256 recompute | 96 ok / **3 missing blobs** | 99/99 ok |

Tiga evidence entries (`cross-contract-seam-r3`, `ws03-r19`, `ws04-remediation-r15`) mereferensikan blobs yang **tidak exist** di tree `70a67d6`. Step-9 pada declared pin gagal dengan exact literals yang ditulis registry sendiri: `completeness-violation: enumerated-input-set-digest-mismatch` plus tiga `completeness-violation: extraneous-lane-review-entry-not-in-universe: …`.

### 6.2 Mengapa ini violation, bukan defensible pinning

Registry bisa saja legitimate memilih pin-before-review-additions (`70a67d6`) plus lagWindow disclosure — alternatif (a) diakui pin-sequencing.v1. Tetapi itu bukan yang terjadi: enumeration, digest, evidence manifest, movingLaneStates, dan ketiga proofs semuanya merefleksikan `fff2516`. Dokumen tidak memilih satu pin; ia mencampur dua pin dalam machine surfaces yang saling terikat. PinSemantics model sendiri menyatakan enumerasi "exactly at provenancePin.integrationCommit" — dilanggar byte-level. pinSequencingProcedure (`R20REG:L2519`) mewajibkan regenerasi total "setiap pin advance" dan melarang memajukan pin ke commit yang menambah universe members tanpa regenerasi; di sini inverse-nya terjadi — regenerasi dilakukan ke tip baru tetapi `provenancePin` tidak ikut advance, dan procedure tidak mendaftar `provenancePin.integrationCommit` sendiri dalam regeneration list, sehingga omission class ini tidak machine-prevented (lihat section 7).

Dampaknya konkret: positive currency block gagal step-9/step-10 pada pin yang dideklarasikan dokumen itu sendiri. Setiap consumer yang memverifikasi "enumerasi exactly at provenancePin.integrationCommit" memperoleh invalid. Registry gagal oleh rulenya sendiri sebelum revalidation artifact apa pun dapat valid — persis kelas R17-01/R19-04 yang seharusnya sudah tertutup.

**Closure condition exact untuk R20-03:** (a) satu pin tunggal: `provenancePin.integrationCommit` byte-equal commit tempat enumeration/digest/manifest/proofs benar-benar dihitung, ATAU regenerasi total diulang pada pin yang dideklarasikan — tidak boleh mixed; (b) `inputBytesReference` diperbaiki sehingga universe count konsisten dengan pathCount model; (c) `pinSequencingProcedure` regeneration list diperluas explicit mencakup `provenancePin.integrationCommit` + `refreshNote` sebagai fields yang wajib atomik-consistent dengan enumeration outputs; (d) closure proof re-executed pada final declared pin dengan step-9/10 pass.

## 7. R20-04 — companion propagation addendum R20 false machine-checkable claims — **high**

Kedua companion documents menerima "## Addendum propagation R20" yang mengklaim (substance): status lines + title sudah disapu merujuk revision tidak lebih tua dari r12, dan schema example "misal r12" sinkron machine. Mechanical scan AT-PIN:

| surface | expected per claim | actual AT-PIN | evidence |
|---|---|---|---|
| registry title L1 | koreksi R12 | "koreksi R12" ✓ | `R20REG:L1` |
| registry status L4 | konsisten r12 | "**amendment candidate koreksi R11;** …" ✗ | `R20REG:L4` |
| reconciliation companion status L4 | konsisten r12 | "koreksi R11" ✗ (sama R11-vs-R12 split dengan title) | `R20REC` line 4 |
| amendment self-review status L4 | konsisten r12 | "self-review lane koreksi R11" ✗ | `R20SELF` line 4 |
| schema example 0B.2 | "misal `r12`" | "byte-equal `registryCandidateRevision` … (current-exact untuk revision berlaku, **misal `r11`**)" ✗ | `R20REG:L2622` |

Machine revision adalah `r12` (`R20REG:L45,L55`). revisionPolicy (`R20REG:L2038`) mewajibkan "setiap increment wajib menyelaraskan machine revision, document title, status line, dan companion documents dalam satu kesatuan". Status lines menyebut R11 — revision lebih tua dari machine revision, bukan historical-marked. Sweep yang addendum R20 klaim selesai manifestly tidak terjadi; title/status split R11-vs-R12 persis pola yang dikoreksi di r18/r19 masih ada. Karena addendum membuat klaim yang machine-checkable false, ini lebih buruk dari omission biasa: ia mengajari future lane bahwa propagation "sudah dilakukan" ketika belum.

Catatan scope: reviewer tidak menghitung historical revision references di correction-chain prose (L20/L26 dst.) sebagai violation — itu histori marked legitimate. Violation terbatas pada status lines, dan schema example yang seharusnya current-exact.

**Closure condition exact untuk R20-04:** (a) status lines ketiga dokumen byte-coherent dengan machine revision current (atau revision di-increment lagi sesuai policy bila round berikutnya substantive — lalu diselaraskan); (b) schema example diperbarui ke revision current atau ditulis revision-agnostic exact; (c) propagation addendum hanya boleh mengklaim sweep setelah scan machine atas status/title/example pass, dengan scan output committed.

## 8. Meta-treadmill simulation (assignment 6)

Simulasi satu round ke depan: bayangkan round-21 menambah independent review baru (`ws03-r20` ini) ke keeper dan lane membuat artifact baru. Apakah omission classes r17/r18/r19 kini machine-prevented?

| omission class | status round-20 | analisis |
|---|---|---|
| R17-01 pin maju tanpa regenerasi universe/evidence/lane states | **TIDAK ter-cegah — bermutasi** | Regenerasi factual kini benar, tetapi provenancePin sendiri tidak dalam regeneration list, sehingga stale-pin inverse muncul (R20-03). Validator step-9 memang akan menangkapnya *bila dijalankan*, tetapi tidak ada executable validator committed — yang menangkap tetap reviewer manusia. Detection-by-reviewer bukan machine-prevention. |
| R17-02/R18-01/R19-01 lagWindow/schema unsatisfiable | **TIDAK ter-cegah — memburuk** | Kontradiksi kini ganda (R20-01). Positive control mustahil dibangun. |
| R17-03 withdrawal dangling refs | **ter-cegah untuk extraction** | Scan bersih; pointer tunggal. Tetapi withdrawal marker kini disemprotkan search-and-replace ke baris yang salah (R20-01.4.2) — machinery withdrawal tidak punya target-validation. |
| R17-04/R18-02/R19-02 extraction mention/negation/tie | **TIDAK ter-cegah** | Grammar masih tidak uniquely determined (R20-02); probes tidak recomputable. |
| R17-05/R18-03/R19-03 revision/companion propagation | **TIDAK ter-cegah — berulang ketiga kalinya** | Status lines masih stale; kini dengan false-completion claim di atasnya (R20-04). |
| R18-04/R19-04 closure proof machine-exact, round extraction, lane attribution | **sebagian membaik, tetap TIDAK ter-cegah** | `roundExtractionFailure` distinct PASS; seam lane attributed PASS. Tetapi executor/proof input bytes absent berarti closureProof tetap assertion-only; pin final mismatch membuktikan proof regeneration tidak atomik dengan pin. |

Kesimpulan simulasi: treadmill belum berhenti structurally. Lima dari enam omission classes masih reproduksi atau bermutasi. Root cause transversal yang sama dengan r18/r19: machine claims diregenerasi oleh lane-authored prose tanpa committed executable generator/validator, sehingga setiap round bergantung pada reviewer manusia untuk menemukan drift — dan setiap remediation menambahkan machine surface baru yang sendirinya tidak tervalidasi.

## 9. Review-local verification summary

Semua angka di atas dieksekusi ulang dari git objects dalam worktree review ini:

1. Universe enumeration via `git ls-tree -r` + generic regex pada `70a67d6` dan `fff2516`; digest sha256 atas sorted LF-terminated paths.
2. 99 manifest blob digests diverifikasi via `git cat-file --batch` pada kedua pins.
3. Lane-state machine object dibandingkan byte-level dengan independent re-extraction atas 50 review blobs (7 lanes, counts, verdict distribution, round failures).
4. Schema truth tables: 4 positive-control root combinations + 10 nested lagWindow variants, artifacts dibangun constructive dengan canonical JSON `crossdesign-canonical-json.v1` independent implementation (UTF-16BE key sort verified against spec).
5. Dependency-set digest, XV-P1/DV-P1/DV-P0/RV-P1 vectors dihitung ulang dari spec text, bukan dari artifact claims.
6. Propagation scan atas status/title/example surfaces ketiga dokumen at `TIP`.
7. Withdrawal scan regex atas v1/v2/v3/v4 extraction/lane-state/state-manifest version strings.
8. `git grep`/`git ls-tree` membuktikan `r20_impl.py` dan probe input bytes absent dari tree `4bfff76`.

## 10. Verification boundary

Sesuai precedent r18/r19, boundary review ini docs-only/git-mechanical: tidak ada `npm run verify`, tidak ada eksekusi kode produksi, tidak ada mutation atas artifact yang direview. Semua klaim di atas dapat diverifikasi ulang oleh siapa pun dengan akses read ke object store: commit range `93a21a76e810c1c19c1db7f1c277f3dbea9f26cf..4bfff76`, blob registry `18038d189b4d36874f277f2318e8605dbdf6dc47`, dan pins `70a67d6`/`fff2516` seperti tabel section 1.

Review ini tidak membuka Lane 28, tidak membuat registry authoritative, tidak memberi implementation authorization, bukan owner decision, dan bukan production GO.
