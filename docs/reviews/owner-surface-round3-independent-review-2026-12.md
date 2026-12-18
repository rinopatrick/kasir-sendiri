# Independent review owner surface remediation R1 round 3 — 2026-12

Tanggal: 2026-12-18
Lane review: `x/review-owner-surface-round3-independent`
Target lane yang dinilai: `x/plan-owner-surface-remediation-r1`
Status: **independent read-only docs-only review; bukan owner approval; bukan implementation dispatch; bukan production GO**

## 0. Verdict exact

**Verdict: NEEDS-CHANGES.**

Round 3 menutup tiga dari empat blocker round-2 secara structural:

- register canonical sekarang benar-benar satu markdown table contiguous 93/93 rows dengan controlled vocabulary exact dan alias OPR yang resolvable;
- PCG matrix sekarang memakai union type explicit per parent binding, tanpa singular top-level canonical digest field dan tanpa sentinel `NOT_APPLICABLE-*` pada kolom value;
- dead reference `OP-D6-MIGRATION` diperbaiki melalui section arsip `OP-D6` yang nyata, dan duplicate imperative OP-D2d sudah dihapus.

Namun **R2-B-01 belum closed** pada standar machine-exactness yang sama. Golden vector structured pair memang benar, dan shape `numericMeasurements` jauh lebih exact; tetapi input `decisionDigestSha256` masih belum memiliki satu representation canonical yang dapat diimplementasikan dua verifier secara bit-identik. Masalah utamanya bukan lagi absence of schema, melainkan value representation yang belum dipin untuk field wajib digest input.

Lane tetap aman secara authority posture: saya tidak menemukan hidden implementation authorization, owner decision yang diisi, checkbox owner tercentang, atau production GO. Verdict ini adalah **false machine precision residual**, bukan authority escalation.

## 1. Evidence discipline dan verification scope

Semantic evidence hanya dibaca dari git object/diff exact berikut pada `x/plan-owner-surface-remediation-r1`:

- base: `f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba`
- intermediate commit: `50b091df9863e17f7b8f8bec05d8bbd8451df1a1` (`docs(ops): koreksi owner surface R1 round 3`)
- tip: `0327397c5fafe76599cb350756ff2d6437258746` (`docs(ops): hapus ambiguitas binding PCG round 3`)
- reviewed commit range: `f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba..0327397c5fafe76599cb350756ff2d6437258746`
- commit count independent: `2`
- round-2 canonical review: `integrate/keeper:docs/reviews/owner-surface-round2-independent-review-2026-12.md`
- round-2 canonical review blob: `56dd6aa77491b0148befb413ac2cf92a1cfd8941`

Main worktree tidak dipakai sebagai semantic evidence. Isi tip/base dibaca melalui `git show`/`git cat-file` dari object git; parsing/scratch computation hanya alat inspection, bukan sumber semantic independen.

Exact scope check yang dijalankan:

```text
git diff --name-status f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba..0327397c5fafe76599cb350756ff2d6437258746
```

Hasil: **4 file docs owner-facing**, tidak menyentuh implementation/config:

1. `docs/ops/README.md`
2. `docs/ops/owner-decision-worksheet-2026-12.md`
3. `docs/ops/production-copy-governance-2026-12.md`
4. `docs/reviews/owner-packet-r4-2026-12.md`

`git diff --check f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba..0327397c5fafe76599cb350756ff2d6437258746` exit `0`. `npm run verify` penuh tidak dijalankan sesuai batas lane.

### Evidence blob hashes

| file | base blob | tip blob |
|---|---|---|
| `docs/ops/README.md` | `b7021127514f7e32254cb35e9f9ff97ba782b1cf` | `e6691555df9572f5f0d5a391739e49ed17d23cac` |
| `docs/ops/owner-decision-worksheet-2026-12.md` | `acfaafd811d048a0d620a27ed7082c201362531e` | `59ea5fabd87eef3234a96f11ef18c238adeae23f` |
| `docs/ops/production-copy-governance-2026-12.md` | `a907089e868d70ba3626508f600b62df6379c34f` | `3183cf73e005f6ffd13bb271494f809f41ad403f` |
| `docs/reviews/owner-packet-r4-2026-12.md` | `3d4acc8e56f1d1db76146317c2aa41993c9b22b7` | `9827b104d3314c5535cb30351bde1482eaee1c11` |

Boundary object tambahan: `docs/ops/production-readiness-final-report-2026-12.md` tetap blob `3a1c7cbadcaccf35c8e84cb983401619912a0822` dan identik base/tip; SHA-256 content independent `e2e3a3898424bc8b7caa2edb431b43b8d21d46457d32d48627abac8bb2f304f9`. CP-01 memang tidak diamendemen di lane ini.

## 2. Recomputation independent

| claim/metric | independent result | disposition |
|---|---:|---|
| register rows contiguous dalam satu markdown table | **93** rows, lines 123–215; zero blank/interruption dalam span | pass |
| register unique IDs | **93/93** unique | pass |
| register malformed cell-count rows | **0**; semua rows 11 cells | pass |
| `environmentRule` controlled-vocabulary violations | **0** | pass |
| `expiryBindingRule` controlled-vocabulary violations | **0** | pass |
| README decision-level index rows/unique | **93/93**, set ID sama persis dengan register | pass |
| closure blocks `xg-decision-closure-v2` | **35**, semua `UNDECIDED` | pass |
| closure block field-key sequences | **1** uniform sequence across 35 blocks | pass |
| template `structuredAnswers`/`numericMeasurements`/`artifactRefs`/`artifactDigestsSha256` | semua `[]` pada 35 blocks | pass |
| golden vector XG-20 temporal A | `33edfc0e8e0b78665527a4e638bbe6fa9aa0a0acb983a3bb0e2a3c6f8226353e` | hash benar untuk input LF exact |
| golden vector XG-20 attachment E | `ea6b2af1f051b42c6c9cc4156e05917d2247f6eb4bd3643e534fb829097a0844` | hash benar untuk input LF exact |
| golden vector XG-20 structured pair A+E | `04394c807a40559f2f8b42e5cd34cfc449f91fa000bc35ccb46248a56e8cea12` | hash benar; displayed canonical bytes sama dengan independent recomputation + tepat satu LF |
| PCG per-binding matrix | **14 rows** / 12 binding IDs, lines 490–503; 6 columns per row | count benar |
| PCG `parentRefType` values | hanya `XG_DECISION`/`NON_DECISION_RULE` pada matrix template | pass |
| fillable singular `canonicalDecisionRef`/`canonicalDecisionDigestSha256` pada PCG-00-A | **0**; kata itu hanya tersisa dalam kalimat negasi/pointer explanatory | pass |
| sentinel lama `NOT_APPLICABLE-NON-DECISION`/`NOT_APPLICABLE-NO-DEVIATION` | **0** | pass |
| OP-D2d underscores/`- [ ]`/`BELUM ADA` pada lines 383–411 | **0/0/0** | pass |
| checkbox `- [x]`/`- [X]` pada 4 file berubah | **0** | pass |
| file-path refs `docs/...`/`lane-prompts/...` pada 4 file | **0 missing file path** | pass |
| targeted canonicalHome file/section resolver | **0 unresolved** pada explicit refs yang diuji | pass |
| exact scope | 4 docs files | pass |
| `git diff --check` | exit `0` | pass |

### Source hash recomputation

| source | blob id independent | SHA-256 exact blob content independent | disposition |
|---|---|---|---|
| ADR 0017 | `18db3b6ca344f06121f3c6acf38317c487abd41b` | `b4c66d14df62ed57d6d6cb906abb16febb22e576387a165f7ad2e5eb368b1d22` | cocok dengan register dan target tree |
| ADR 0019 | `6006bc5263a5245a7f8e50cdd3403c8aca48080a` | `ea29c166b342a58bb3af81065b986c87bd5bdd0ecf459d4e92e04a903d4d39c6` | cocok dengan register dan target tree |
| ADR 0020 | `a0c82e11ac771336cec7ec0609b5ffa9cc7ebbca` | `7e157181d333b00d2454481ee2108c2227757412118a0376ed5cbcacb559189f` | cocok dengan register dan target tree |
| pinned round-2 PCG blob | `a907089e868d70ba3626508f600b62df6379c34f` | `09ad7cff1b49332b7116f861c3d24dc350f3dbb9704337961de481569eb2a97d` | cocok dengan register |
| current round-3 PCG blob | `3183cf73e005f6ffd13bb271494f809f41ad403f` | `9053ec94bc499a502465faab22b3cfef23898de2d26dbd31482fe157543dc956` | berbeda dari pinned blob; lihat catatan di bawah |

Catatan PCG pin: register secara eksplisit menyatakan pin round-2 dipakai untuk menghindari self-referential live-file hash dan bukan decision closure digest. Saya tidak menjadikan ini blocker round-3 karena pin itu memang exact versioned object dan substantive AI-data/deviation rule yang dirujuk masih ada; tetapi ini bukan hash current live PCG blob. Bila semantic rule itu berubah lagi, lane harus memakai versioned amendment/artifact external, bukan diam-diam membiarkan pin stale.

## 3. Disposition per blocker round 2

### R2-B-01 severe — closure v2 canonical digest/numeric representation: **PARTIAL / MASIH OPEN**

Yang corrected dan independently verified:

1. Tip owner-packet line 69 sekarang mendefinisikan input `decisionDigestSha256` sebagai canonical JSON object `xg-decision-digest-input-v1` dengan exact key set, trailing LF exact, dan exclusion list untuk custody/derived metadata.
2. Tip owner-packet lines 70–73 sekarang mendefinisikan object shape `xg-numeric-measurement-v1`: exact keys, ordering, union `MEASURED`/`BLOCKED`/`AMENDMENT_REQUIRED`, null rules, timestamp regex, dan cross-binding ke `artifactRefs`.
3. Tip owner-packet lines 92–98 meregenerasi structured pair A+E dengan final row fields lengkap. Independent recomputation dari axis digest A/E menghasilkan canonical bytes yang sama persis dan SHA-256 `04394c807a40559f2f8b42e5cd34cfc449f91fa000bc35ccb46248a56e8cea12`.

Yang masih blocking:

1. `evidenceEnvironment` adalah key wajib dalam `xg-decision-digest-input-v1` pada line 69, tetapi line 62 hanya menulis mapping bidirectional `FIXTURE`↔`fixture`, `REHEARSAL`↔`rehearsal`, `PRODUCTION_COPY`↔`production_copy`, `PRODUCTION`↔`production`. Dokumen tidak menyatakan sisi mana yang merupakan **machine representation final** dalam closure object/digest input. Ini bukan nitpick editorial: byte digest berubah. Dengan synthetic schema-constructibility probe yang identical kecuali field ini, lowercase `fixture` menghasilkan SHA-256 probe `fc65ff1f32ac68118097dd968b34e01fadf9c578a4cd1cf919df3a1b3cd222ac`, sedangkan uppercase `FIXTURE` menghasilkan `adeb90b22da2ba5c1fbdebcaf1e7b477fe62073f6d7f23333a775940d742133a`. Probe itu bukan closure/owner decision; ia hanya menunjukkan dua representation yang sama-sama dapat diklaim plausible dari teks menghasilkan digest berbeda.
2. Nested `decisionBinding` juga masih lebih lemah daripada shape exact lainnya. Line 61 memang mem-pin exact object keys dan ordering `bindings`, tetapi tidak mem-pin value domain/types final dengan level yang sama: `schemaVersion` tidak dinyatakan harus tepat string `xg-decision-binding-v1`; type/null-domain `registrySnapshotRef` dan `registrySnapshotDigestSha256` tidak lengkap untuk kondisi registry stabil; type/format `artifactId`, `artifactVersion`, `artifactDigestSha256`, dan `bindingRole` tidak dinyatakan exact. Karena `decisionBinding` adalah key wajib dalam digest input, exact keys saja belum cukup untuk menjamin dua verifier membangun canonical object yang sama.

Consequence: structured-answers vector dan numeric object shape membaik nyata, tetapi `decisionDigestSha256` masih belum memiliki satu canonical digest input representation yang verifier-independent. R2-B-01 tetap open sebagai blocker severe. Tidak ada production/implementation impact langsung karena closure memang belum boleh `CLOSED` selama registry upstream stabil; masalahnya adalah contract proposal masih belum machine-exact seperti yang diklaim.

### R2-B-02 high — canonical register machine-stable: **CLOSED**

Independent parse pada tip owner-packet:

- header register line 121, separator line 122, kemudian **93 contiguous rows** lines 123–215;
- tidak ada blank interruption di dalam span table;
- semua rows memiliki 11 cells; tidak ada unescaped pipe yang merusak column count;
- first-cell IDs 93/93 unique;
- `environmentRule` hanya memakai `CLOSURE_V2`, `PARENT_INHERITED`, `SOURCE_SCOPE_EXACT`, atau `VOID_NONEXECUTABLE`; violations = 0;
- `expiryBindingRule` hanya memakai `NONE_UNTIL_DECIDED`, `PARENT_BINDING_REQUIRED`, `SOURCE_NO_EXPIRY_NO_DISPATCH`, `AMENDMENT_REQUIRED_UNTIL_VERSIONED`, atau `VOID_NO_EXPIRY`; violations = 0;
- rows `OPR-D4-WHATSAPP`, `OPR-D5-POS-DRAFT`, `OPR-D6-USB-ROUTINE` sekarang menyatakan alias legacy exact pada lines 212–214, dan alias registry line 245 memetakan ketiganya secara eksplisit ke `OP-D4`, `OP-D5`, `OP-D6` plus memisahkan migration meaning `OP-D6-MIGRATION`.

Ini bukan lagi sekadar contiguous visual: simple markdown-table state machine membaca seluruh register sebagai satu table contiguous sampai blank line setelah row terakhir. R2-B-02 closed.

### R2-B-03 medium-high — PCG matrix type/geometry: **CLOSED**

Independent parse pada tip `production-copy-governance`:

- fillable singular `canonicalDecisionRef`/`canonicalDecisionDigestSha256` sudah tidak ada pada Form PCG-00-A; dua istilah itu hanya muncul pada line 486 dalam kalimat yang menegaskan bahwa singular top-level representation tidak ada;
- matrix line 488 memakai columns `bindingId`, `parentRefType`, `parentRef`, `parentBindingType`, `parentBindingValue`, `parentState`;
- matrix rows 490–503 berjumlah 14 parent rows untuk 12 binding IDs; duplicate `PCG-G0-03`/`PCG-G0-08` adalah multi-parent expansion yang konsisten dengan kalimat “satu row per parent exact”;
- line 505 mendefinisikan closed union: `parentRefType` hanya `XG_DECISION`/`NON_DECISION_RULE`; pasangan `parentBindingType`/`parentBindingValue` hanya `XG_DECISION_DIGEST_SHA256`+hex64, `NON_DECISION_RULE_NULL`+`null`, `NO_DEVIATION_NULL`+`null`, atau `AMENDMENT_DECISION_DIGEST_SHA256`+hex64;
- relasi per row/scope dinyatakan: XG rows memakai XG digest dan harus `CLOSED`; `PCG-G0-11` hanya non-decision null; `PCG-G0-12` no-deviation null atau amendment digest; blank invalid; sentinel `NOT_APPLICABLE-*` atau non-hex sentinel lain dilarang dalam kolom value;
- old sentinel strings `NOT_APPLICABLE-NON-DECISION` dan `NOT_APPLICABLE-NO-DEVIATION` tidak lagi ada;
- Form PCG-00-B/C sekarang memakai `authorizingFormRef` ke instance PCG-00-A dan line 573 menyatakan field itu bukan parent digest serta tidak menggantikan matrix.

Typed `null` dalam union tidak saya perlakukan sebagai sentinel non-hex terlarang karena ia sekarang nilai union explicit pada kolom generik `parentBindingValue`, bukan string pseudo-status pada kolom bernama SHA-256. R2-B-03 closed.

### R2-B-04 medium — lifecycle/canonical references: **CLOSED**

Independent verification:

- README tip line 108 sekarang menunjuk `docs/ops/owner-decision-worksheet-2026-12.md` section `OP-D6`, bukan section `OP-D6-MIGRATION` yang tidak ada;
- worksheet tip memiliki heading nyata `## OP-D6 — VOID migration archive` pada line 656 dan explanatory archive text lines 658–660;
- duplicate imperative OP-D2d `tulis BELUM ADA` sudah dihapus; scan lines 383–411 menemukan zero underscores, zero `- [ ]`, dan zero `BELUM ADA`;
- scan `OP-D6-MIGRATION` menunjukkan residual uses hanya sebagai canonical row/reference yang memang harus resolve ke arsip `OP-D6`;
- tidak ada residual `lihat alias registry`; alias mapping OPR exact ada;
- automated file-path scan atas refs `docs/...`/`lane-prompts/...` dalam empat file berubah menemukan zero missing file path; targeted resolver atas canonicalHome/README explicit file-section refs menemukan zero unresolved refs.

R2-B-04 closed.

## 4. Numbered blockers round 3

**Tidak ada blocker baru yang saya nomori sebagai R3-B-*.** Defect digest-input di atas adalah kelanjutan langsung R2-B-01, bukan area baru. Verdict NEEDS-CHANGES sepenuhnya karena R2-B-01 masih open.

## 5. Regression/boundary checks

1. **Tidak ada hidden implementation authorization atau production GO.** Semua 35 closure blocks tetap `decisionStatus: UNDECIDED`; tidak ada checkbox `- [x]`/`- [X]` pada empat file berubah; scan diff tambahan tidak menemukan `production GO`/`implementation-ready` positif. Kemunculan kata GO pada register hanyalah blocking-stage metadata untuk XG-24/XG-28 yang tetap undecided.
2. **CP-01 boundary exact.** Readiness report tidak berubah base=tip (`3a1c7cbadcaccf35c8e84cb983401619912a0822`) dan owner-packet line 255 tetap menyatakan CP-01 tidak ditutup/VOID-for-migration sampai upstream banner amendment.
3. **CP-12 boundary tidak dilampaui.** README line 37 tetap menyatakan CP-12 blocked sampai upstream artifact/input-cost gap diselesaikan. Round 3 memperbaiki referential exactness index, tetapi tidak mengklaim CP-12 closed.
4. **Owner checkbox state aman.** Owner-packet memiliki unchecked checklist template, PCG memiliki unchecked acknowledgement template, legacy worksheet memiliki unchecked residue operational boxes dan `[VOID]` archive markers; tidak ada checked owner checkbox.
5. **Docs-only scope.** Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` dalam reviewed range.
6. **Checklist theater/false precision.** Register/PCG/references kini substantially machine-stable, tetapi closure digest input masih menyimpan false-precision risk karena exact key set tidak cukup tanpa value representation canonical.
7. **Encoding observation outside changed scope.** `docs/decisions/0020-exact-money-serial-lock-owner-window-identity.md` blob `a0c82e11ac771336cec7ec0609b5ffa9cc7ebbca` tidak decode sebagai UTF-8 valid pada satu byte; ini pre-existing upstream source-object observation, tidak saya jadikan blocker round-3 karena di luar empat file lane dan tidak mengubah source-hash recomputation exact bytes.

## 6. Bagian yang benar dan harus dipertahankan

1. Exact key set `xg-decision-digest-input-v1` sekarang ada dan exclusion list custody/derived metadata jelas.
2. `xg-numeric-measurement-v1` jauh lebih implementable: exact keys, status union, null behavior, timestamp regex, decimal-string canonical, sorting, dan artifact cross-binding.
3. Golden vector structured pair A+E sudah benar secara independent recomputation dan representation fenced-block machine-stable.
4. Canonical register adalah satu contiguous markdown table 93/93 unique rows, tanpa blank interruption dan tanpa malformed rows.
5. Controlled vocabulary `environmentRule`/`expiryBindingRule` exact dan seluruh rows conform.
6. Alias OPR/OP legacy sekarang explicit, termasuk pembedaan migration `OP-D6-MIGRATION` VOID dan routine residue `OPR-D6-USB-ROUTINE`.
7. PCG matrix memakai union type explicit dan tidak lagi mencampur sentinel pseudo-status dalam digest column.
8. Forms PCG-00-B/C tidak lagi menyimpan parallel canonical digest fields; `authorizingFormRef` subordinate ke PCG-00-A/matrix.
9. README/register ID set tetap 93/93 same-set dan explicit section refs resolve.
10. OP-D2d VOID sealing bersih dari active blanks dan duplicate imperative.
11. CP-01/CP-12 tidak dipalsukan sebagai closed; fail-closed posture tetap jujur.
12. Exact scope dan `git diff --check` pass.

## 7. Required correction order

Urutan ini wajib sebelum lane dimintakan independent re-review READY-INTEGRATE:

1. **Pin canonical machine representation `evidenceEnvironment` dalam closure/digest input.** Pilih satu sisi mapping sebagai final machine token — misalnya uppercase `FIXTURE|REHEARSAL|PRODUCTION_COPY|PRODUCTION` atau lowercase `fixture|rehearsal|production_copy|production` — dan tulis eksplisit sisi lain hanya artifact/measurement mapping. Jangan mengandalkan interpretasi positional arrow.
2. **Lengkapi value-domain/type rules nested `decisionBinding`.** Nyatakan exact required value `schemaVersion`, null/type domain `registrySnapshotRef` dan `registrySnapshotDigestSha256` pada unstable/stable states, serta type/format exact `artifactId`, `artifactVersion`, `artifactDigestSha256`, dan `bindingRole`. Bila artifactVersion opaque string, tulis itu; bila versioned integer/semver, tulis grammar exactnya.
3. **Tambahkan golden vector full `xg-decision-digest-input-v1`.** Minimal satu vector artifact-empty dan satu vector dengan `xg-numeric-measurement-v1` `MEASURED` yang cross-bound ke `artifactRefs`, sehingga representation choice di atas tidak regresi.
4. **Baru kemudian lakukan independent re-review.** Re-review harus mengulang perhitungan rows/unique, table contiguity, closure blocks, digest vectors, source hashes exact blob bytes, file/section refs, checkbox state, CP-01/CP-12 boundary, exact scope, dan `git diff --check` dari git objects.

## 8. Non-claims

Review ini tidak memilih cutoff, retention, storage root, custody, quorum, restore window, fallback, migration mode, atau production GO. Review ini tidak mengubah kontrak, tidak mengimplementasikan verifier, tidak mengisi owner decision, tidak memberi implementation dispatch, dan tidak mengintegrasikan lane. Verdict hanya menilai apakah remediation round-3 menutup blocker round-2 secara structural/exact berdasarkan git object evidence.
