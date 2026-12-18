# Independent review owner surface remediation R1 round 2 — 2026-12

Tanggal: 2026-12-18
Lane review: `x/review-owner-surface-round2-independent`
Target lane yang dinilai: `x/plan-owner-surface-remediation-r1`
Status: **independent read-only docs-only review; bukan owner approval; bukan implementation dispatch; bukan production GO**

## 0. Verdict exact

**Verdict: NEEDS-CHANGES.**

Round 2 memperbaiki banyak blocker round 1 secara nyata: digest ADR sekarang memakai exact git blob bytes, scalar multi-axis punya reserved `null` behavior, `artifactRefs`/`decisionBinding` punya structured contract, register bertambah menjadi 93 row-like ID unik, PCG mendapat per-binding matrix 14 rows, owner evidence-acceptance options tidak lagi menyatakan PASS/conformance/implementation-complete, OP-D2d tidak lagi punya blank menit aktif, CP-01 tetap honestly blocked, dan tidak ada checkbox owner yang terisi pada lima file owner-facing yang berubah.

Namun klaim bahwa **semua B-01..B-09 corrected structurally** masih belum bertahan terhadap pemeriksaan exact. Tiga masalah tetap blocking:

1. closure v2 masih belum machine-exact: rule `decisionDigestSha256` hilang, golden vector structured XG-20 tidak cocok dengan schema `structuredAnswers` final yang dinyatakan wajib, dan object shape/binding `numericMeasurements` belum cukup untuk verifier;
2. canonical register 93 rows hanya benar sebagai lexical row-count; blank line di tengah register membuat rows lanjutan bukan satu markdown table machine-stable;
3. lifecycle/binding references masih menyimpan exactness defects: index README menunjuk section `OP-D6-MIGRATION` yang tidak ada, PCG digest column menerima sentinel non-SHA-256, dan geometry singular/matrix masih ambiguous.

Lane tetap aman secara authority posture: saya tidak menemukan hidden implementation authorization, owner decision yang diisi, atau production GO. Masalahnya tetap **false machine precision/referential exactness**, bukan unauthorized GO.

## 1. Evidence discipline dan verification scope

Semantic evidence hanya dibaca dari git object/diff exact berikut pada `x/plan-owner-surface-remediation-r1`:

- base: `b25e556488ad52c0868d8eb3c6486fb7f8f85eac`
- tip: `f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba`
- reviewed commit range: `b25e556488ad52c0868d8eb3c6486fb7f8f85eac..f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba`
- reviewed commit: `f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba` (`docs(ops): koreksi owner surface R1 round 2`)
- round-1 canonical review: `integrate/keeper:docs/reviews/owner-surface-remediation-r1-independent-review-2026-12.md`
- round-1 canonical review blob: `66f4158438cb6e498539c56872cbbd3f4559c5de`

Main worktree tidak dipakai sebagai semantic evidence. Isi tip/base dibaca melalui `git show` dari object git; scratch extraction hanya untuk line inspection dan parsing, bukan sumber semantic independen.

Exact scope check yang dijalankan:

```text
git diff --name-status b25e556488ad52c0868d8eb3c6486fb7f8f85eac..f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba
```

Hasil: **5 file docs owner-facing**, berada dalam batas maksimal 9 file dan tidak menyentuh implementation/config:

1. `docs/ops/README.md`
2. `docs/ops/owner-decision-packet-2026-12.md`
3. `docs/ops/owner-decision-worksheet-2026-12.md`
4. `docs/ops/production-copy-governance-2026-12.md`
5. `docs/reviews/owner-packet-r4-2026-12.md`

`git diff --check b25e556488ad52c0868d8eb3c6486fb7f8f85eac..f4fbdbfbeba6dd1d12f7065a3ee73c8d560725ba` exit `0`. `npm run verify` penuh tidak dijalankan sesuai batas lane.

### Evidence blob hashes

| file | base blob | tip blob |
|---|---|---|
| `docs/ops/README.md` | `7e130cdf199d6d3cb8c751133bd43004a65e3553` | `b7021127514f7e32254cb35e9f9ff97ba782b1cf` |
| `docs/ops/owner-decision-packet-2026-12.md` | `6372e772955bf15e818b27a9566d747ebcbd260b` | `d0d4485eb4d8ca43a8b8542e7786579b20516549` |
| `docs/ops/owner-decision-worksheet-2026-12.md` | `734863f999f04d4fe537f407ca8c4060e9f5f417` | `acfaafd811d048a0d620a27ed7082c201362531e` |
| `docs/ops/production-copy-governance-2026-12.md` | `652c44ae46889fab4a03e6f17f3042856971bf5d` | `a907089e868d70ba3626508f600b62df6379c34f` |
| `docs/reviews/owner-packet-r4-2026-12.md` | `5cc2e1394f54d5c86fa30e24cfc8a785a503b488` | `3d4acc8e56f1d1db76146317c2aa41993c9b22b7` |

Boundary object tambahan: `docs/ops/production-readiness-final-report-2026-12.md` tetap blob `3a1c7cbadcaccf35c8e84cb983401619912a0822` dan identik base/tip; CP-01 memang tidak diamendemen di lane ini.

## 2. Recomputation independent

| claim/metric | independent result | disposition |
|---|---:|---|
| register rows | **93** row-like lines | count lexical benar |
| register unique IDs | **93** unique | count lexical benar |
| closure blocks `xg-decision-closure-v2` | **35** | benar; field-key sequence uniform |
| golden vector XG-20 temporal A | `33edfc0e8e0b78665527a4e638bbe6fa9aa0a0acb983a3bb0e2a3c6f8226353e` | hash benar untuk input LF exact |
| golden vector XG-20 attachment E | `ea6b2af1f051b42c6c9cc4156e05917d2247f6eb4bd3643e534fb829097a0844` | hash benar untuk input LF exact |
| golden vector XG-20 structured pair | `2bfd2a208f146677bf4f2a214c7e367490f01b62ce55fa865963a6412396db1d` | hash benar untuk bytes yang ditampilkan, tetapi object tidak sesuai schema final yang dinyatakan |
| PCG per-binding matrix | **14 rows** pada `production-copy-governance` lines 492–505 | count benar |
| OP-D2d blank menit/underscores | **0** | benar |
| checkbox `- [x]`/`- [X]` pada 5 file owner-facing berubah | **0** | benar |
| README decision-level index rows/unique | **93/93**, set ID sama dengan register | count benar |
| file-path refs `docs/...`/`lane-prompts/...` pada 5 file | 0 missing file path | benar; section-level dead ref tetap ada |
| exact scope | 5 docs files | pass |
| `git diff --check` | exit `0` | pass |

Catatan exactness: hitungan 93 rows diperoleh dengan memperlakukan semua line `| \`...\` |` antara header register dan heading EM7+ sebagai row. Itu adalah **lexical count**. Karena ada blank line pada `owner-packet-r4` line 171, rows setelah itu tidak lagi merupakan kelanjutan satu markdown table dalam rendering/CommonMark biasa. Ini tidak menolak angka 93, tetapi menolak klaim bahwa register sudah machine-stable sebagai satu tabel canonical.

## 3. Disposition per blocker round 1

### B-01 severe — closure v2/digest contract belum machine-checkable exact: **PARTIAL / MASIH OPEN**

Yang corrected:

- scalar compatibility multi-axis sekarang exact secara konsep: machine object final memakai JSON `null` untuk `chosenOptionId`/`chosenOptionDigestSha256`, single-axis memakai axis `main` (`owner-packet-r4` line 52);
- `artifactRefs` v2 dinyatakan structured object array dan compatibility digest array (`line 59`); semua 35 template memakai `artifactRefs: []`, bukan flat blank string;
- `decisionBinding` punya schema `xg-decision-binding-v1` (`line 60`) dan semua template memakai object null-bindings yang sama;
- decimal canonicalization numeric memakai regex ASCII exact (`line 58`);
- source digest rule exact git blob bytes ada (`line 67`);
- golden vector representation dipindah ke fenced blocks (`lines 71–91`), dan hash yang diuji ulang benar.

Yang masih blocking:

1. **Rule `decisionDigestSha256` tidak ada lagi.** Field itu wajib pada line 54 dan setiap template, tetapi canonicalization section lines 63–69 hanya mendefinisikan single-axis option digest, canonical JSON umum, source digest, adapter registry, dan golden vectors. Tidak ada rule yang menyatakan object/field apa yang menjadi input `decisionDigestSha256`. Round-1/base masih punya paragraph multi-axis decision-digest; round-2 menghapusnya tanpa replacement.
2. **Golden vector structured pair tidak sesuai schema final.** Line 56 menyatakan row final `structuredAnswers` berisi `axisId`, `chosenOptionId`, `chosenOptionDigestSha256`, dan `status`; line 57 menyatakan composite digest memuat seluruh `structuredAnswers` final. Tetapi vector lines 85–91 hanya memuat `axisId` dan `chosenOptionId`. Verifier tidak dapat menentukan apakah `chosenOptionDigestSha256`/`status` sengaja excluded dari canonical digest atau vector-nya invalid.
3. **`numericMeasurements` belum punya object shape measurement-bound.** Line 58 hanya mendefinisikan decimal string canonical untuk numeric values; line 93 mewajibkan measurement binding, tetapi tidak ada exact keys yang mengikat satu numeric value ke measurement artifact/digest/environment/observed timestamp. Binding keys pada line 56 melekat pada structured answers, bukan schema object `numericMeasurements` itu sendiri.

Disposition: struktur membaik besar, tetapi B-01 belum structurally closed karena verifier masih tidak punya satu representation valid untuk decision digest, composite vector final, dan numeric measurements.

### B-02 severe — ADR `source sha256` environment-dependent false precision: **CLOSED**

Round 2 menuliskan measurement rule exact git blob content bytes pada `owner-packet-r4` line 67 dan source blob IDs pada line 110. Independent recomputation dari git objects cocok:

| source | git blob id | SHA-256 exact blob content |
|---|---|---|
| ADR 0017 | `18db3b6ca344f06121f3c6acf38317c487abd41b` | `b4c66d14df62ed57d6d6cb906abb16febb22e576387a165f7ad2e5eb368b1d22` |
| ADR 0019 | `6006bc5263a5245a7f8e50cdd3403c8aca48080a` | `ea29c166b342a58bb3af81065b986c87bd5bdd0ecf459d4e92e04a903d4d39c6` |
| ADR 0020 | `a0c82e11ac771336cec7ec0609b5ffa9cc7ebbca` | `7e157181d333b00d2454481ee2108c2227757412118a0376ed5cbcacb559189f` |

Hash pada rows register cocok dengan exact blob bytes, bukan CRLF-expanded bytes. B-02 closed.

### B-03 high — register schema/atomicity: **PARTIAL / MASIH OPEN**

Yang corrected:

- `SUBORDINATE_OPERATIONAL` masuk enum status exact pada line 45 dan dijelaskan pada line 112;
- schema row sekarang punya `environmentRule` dan `expiryBindingRule` pada lines 112–115;
- aggregate/composite round-1 dipecah: `BR-G16` dan `AF-G7` rows terpisah, `BR-G13A` dan `ATT-G8` rows terpisah, legacy OP rows diatomisasi;
- `OP-D1..OP-D6` dinyatakan `ALIAS-GROUP-NON-DECISION` pada line 238;
- 93 row-like IDs unik; tidak ada duplicate first-cell ID.

Yang masih blocking:

1. blank line 171 memutus table setelah `PCG-G0-12`; rows `PCG-RULE-*`, ADR precedent, legacy residue, dan WS01 gap pada lines 172–209 tidak lagi bagian dari satu markdown table canonical;
2. rows `OPR-D4/OPR-D5/OPR-D6` memakai aliases `lihat alias registry` lines 206–208, tetapi alias registry lines 238–239 tidak menyatakan mapping legacy `OP-D4`/`OP-D5` secara exact;
3. `environmentRule`/`expiryBindingRule` sekarang ada, tetapi masih berupa token/prose campuran (`per-closure-v2`, `source-scope-exact`, `none-defined-in-source;no-implementation-dispatch`) tanpa controlled vocabulary/grammar.

Disposition: secara semantic jauh lebih atomic, tetapi klaim machine-oriented canonical register belum closed karena representasi table dan alias/grammar masih tidak machine-stable.

### B-04 high — WS-00/G0 subordination machine-bindable: **PARTIAL / MASIH OPEN**

Yang corrected:

- PCG binding mapping lines 424–437 tetap explicit;
- Form PCG-00-A sekarang punya per-binding canonical decision matrix 14 rows pada lines 488–505;
- pseudo-parent lama `governance floor`/`AMENDMENT_REQUIRED` digantikan row register `PCG-RULE-AI-DATA-HANDLING` dan `PCG-RULE-DEVIATION-AMENDMENT` pada `owner-packet-r4` lines 172–173;
- rule behavior untuk non-decision parent dijelaskan pada PCG line 507.

Yang masih blocking:

1. matrix column bernama `parent canonicalDecisionDigestSha256`, tetapi line 507 mengizinkan nilai `NOT_APPLICABLE-NON-DECISION` dan `NOT_APPLICABLE-NO-DEVIATION`; keduanya bukan SHA-256 lowercase hex. Ini boleh sebagai policy, tetapi representation-nya type-inconsistent;
2. form masih menyediakan singular top-level `canonicalDecisionRef`/`canonicalDecisionDigestSha256` pada lines 465–466 sambil juga memakai matrix per-parent lines 488–505. Hubungan singular field itu terhadap matrix tidak didefinisikan;
3. `PCG-RULE-AI-DATA-HANDLING` berstatus `APPROVED-PRECEDENT` tetapi decisionRef/digest-nya hanya `PCG§2/§3 governance floor`, bukan digest/versioned object exact seperti yang dipakai row precedent ADR.

Disposition: geometry jauh lebih baik dan fail-closed, tetapi belum machine-exact. Untuk acceptance CP-03, parent references harus punya satu type/semantics yang tidak ambiguous.

### B-05 high — technical verdict separation: **CLOSED**

Evidence-acceptance options sudah direwrite ke owner disposition atas independent verdict, bukan owner certification teknis:

- XG-03 line 367: `ACCEPT independent technical verdict`;
- XG-05 line 467: `ACCEPT independent technical verdict`;
- XG-25 lines 1545–1548: `ACCEPT`/`REQUEST_REMEDIATION`/`REJECT`/`NO_GO` atas custody/trust verdict;
- XG-26 lines 1596–1598: `ACCEPT independent technical verdict`, `ACCEPT_RISK` fixture-only, tanpa owner menyatakan implementation-complete;
- XG-27 lines 1646–1650: `ACCEPT independent rehearsal verdict`, `ACCEPT_RISK`, `REQUEST_REMEDIATION`, `NO_GO`;
- XG-28 lines 2048–2050: owner memilih GO/NO-GO atas final independent readiness verdict.

Saya tidak menemukan opsi owner pada evidence-acceptance gates yang menyatakan owner sendiri membuat PASS/conformance/implementation-complete. B-05 closed.

### B-06 medium-high — OP-D2d VOID sealing: **CLOSED structurally, dengan residual editorial minor**

Dua blank menit round-1 sudah diganti `VOID — jangan diisi` pada `owner-decision-worksheet` lines 405–409. Independent scan lines 383–411 menemukan zero underscores dan zero `- [ ]`. B-06 structurally closed.

Residual non-blocking: line 401 masih berisi imperative historis “tulis `BELUM ADA`” lalu line 403 menyatakan `VOID — jangan diisi` untuk label yang sama. Ini tidak lagi active blank, tetapi harus dibersihkan agar arsip VOID benar-benar non-misleading.

### B-07 medium — lifecycle index decision-level CP-12: **PARTIAL / MASIH OPEN**

README sekarang punya decision-level canonical form index lines 35–135. Independent comparison menunjukkan 93/93 IDs unique dan set ID sama persis dengan register. Ini perbaikan structural yang benar.

Namun exactness masih gagal pada satu reference penting: line 108 menyatakan canonical home `legacy worksheet historical section OP-D6-MIGRATION`; tidak ada heading/section bernama `OP-D6-MIGRATION` di worksheet. Register sendiri benar menunjuk `§OP-D6` pada `owner-packet-r4` line 205. Ini adalah dead section-level ref dalam index yang seharusnya menjawab form sah per decision ID.

CP-12 tetap tidak salah-klaim closed: README line 37 menyatakan blocked. Tetapi alasannya (“upstream artifact/input-cost gap”) tidak sama dengan acceptance CP-12 lifecycle index; lebih tepat CP-12 tetap blocked/conservative karena index belum referentially exact dan dokumen upstream masih belum sinkron. B-07 partial.

### B-08 medium — artifact registry round-5/ADV reconciliation atau downgrade: **CLOSED sebagai downgrade/proposal**

Round 2 memilih jalur downgrade yang diizinkan correction order: schema closure v2 sekarang dinyatakan **proposal extraction contract machine-checkable** sampai independent verifier/artifact registry upstream stabil pada line 40; adapter `xg-decision-binding-v1` didefinisikan line 60; round-5/ADV/verifier reconciliation explicit pada line 68; fail-closed dependency line 251 menyatakan registry snapshot digest `null` dan closure tidak boleh `CLOSED`.

Ini bukan klaim registry final. B-08 closed structurally sebagai downgrade/proposal, dengan catatan final closure tetap impossible sampai upstream registry stabil.

### B-09 medium — residual consistency defects/register validation: **PARTIAL / MASIH OPEN**

Tiga contoh round-1 diperbaiki:

- shorthand “lane 23/EM7+” menjadi exact filename `lane-prompts/post-migration/23-em7plus-scale-redesign.md` di packet explainer;
- XG-28 explainer sekarang mencakup semua rows canonical register yang applicable, bukan hanya XG-01..XG-27;
- alias registry boundary ditulis exact sebagai `ODG-COST-01`, `ODG-RET`, `ODG-OPN`, `ODG-CASH`, `ODG-FRD`, `ODG-CLR` pada line 243.

Tetapi residual/new defects menunjukkan register belum independently validated: malformed register table (line 171), dead section `OP-D6-MIGRATION` pada README line 108, type-inconsistent PCG digest sentinel, dan duplicate/imperative OP-D2d line 401. B-09 masih open.

## 4. Numbered blockers round 2

### R2-B-01 severe — closure v2 masih belum memiliki satu canonical digest/numeric representation yang verifier dapat implementasikan

Evidence exact pada tip `docs/reviews/owner-packet-r4-2026-12.md` blob `3d4acc8e56f1d1db76146317c2aa41993c9b22b7`:

- line 54 mewajibkan `decisionDigestSha256`, tetapi lines 63–69 tidak mendefinisikan input digest untuk field itu;
- lines 56–57 mewajibkan final structured rows berisi `chosenOptionDigestSha256`/`status` dan composite digest atas seluruh final answers, tetapi lines 85–91 golden vector hanya berisi `axisId`/`chosenOptionId`;
- line 58 hanya canonicalizes numeric lexical form, sedangkan line 93 menolak numeric yang tidak measurement-bound; object shape yang membuat binding itu machine-checkable tidak didefinisikan.

Consequence: dua verifier dapat memilih representation berbeda dan tetap mengaku mengikuti spec. Ini menggagalkan closure v2 sebagai machine-exact proposal.

### R2-B-02 high — canonical register tidak berupa satu markdown table machine-stable

Evidence exact: table header/schema dimulai lines 112–115; rows berjalan sampai `PCG-G0-12` line 170; blank line 171; rows berlanjut lines 172–209 tanpa repeated header atau container table baru.

Consequence: count 93/93 benar hanya sebagai lexical scan. Parser markdown/manusia melihat rows lanjutan sebagai teks pipe di luar table, sehingga CP-02-style register belum structurally closed sebagai satu canonical machine-oriented table.

### R2-B-03 medium-high — PCG matrix type/geometry masih ambiguous

Evidence exact pada `docs/ops/production-copy-governance-2026-12.md` blob `a907089e868d70ba3626508f600b62df6379c34f`:

- singular top-level `canonicalDecisionRef`/`canonicalDecisionDigestSha256` tetap ada lines 465–466;
- per-parent matrix ada lines 488–505;
- line 507 memperbolehkan sentinel non-hex dalam kolom bernama `parent canonicalDecisionDigestSha256`.

Consequence: operational intent fail-closed jelas, tetapi machine representation tidak punya satu type discipline. Non-decision rules memerlukan kolom/status terpisah atau union type explicit; singular top-level digest harus dihapus, dinamai ulang, atau relasinya terhadap matrix didefinisikan.

### R2-B-04 medium — lifecycle/canonical references masih tidak exact

Evidence exact:

- README tip line 108 menunjuk section `OP-D6-MIGRATION` yang tidak ada; register line 205 benar memakai `§OP-D6`;
- worksheet line 401 masih menyuruh menulis `BELUM ADA` pada section VOID, lalu line 403 menyatakan `VOID — jangan diisi`;
- OPR aliases pada register lines 206–208 menunjuk “lihat alias registry”, tetapi alias registry lines 238–239 tidak memberi mapping legacy `OP-D4`/`OP-D5` exact.

Consequence: index sudah decision-level dan length-complete, tetapi owner/operator masih dapat mencari section yang tidak ada atau membaca instruksi yang bertentangan. Ini adalah referential defect, bukan authority escalation.

## 5. Regression/boundary checks

1. **Tidak ada hidden implementation authorization atau production GO.** Semua gate masih kosong/undecided; XG-28 adalah satu-satunya GO dan belum diputuskan.
2. **CP-01 boundary exact.** Readiness report tidak berubah (`3a1c7cbadcaccf35c8e84cb983401619912a0822` base=tip) dan tetap harus diperlakukan VOID-for-migration/point-in-time.
3. **CP-12 boundary tidak dilampaui.** Lane tidak mengklaim CP-12 closed. Decision-level structure kini ada, tetapi dead ref membuat closure belum valid.
4. **Owner checkbox state aman.** Pada lima file berubah tidak ada `- [x]`/`- [X]`. Scan seluruh `docs/` memang menemukan checkbox tercentang di design/plan historis non-owner; itu bukan owner checkbox dalam surface remediation dan tidak saya jadikan regression.
5. **Dead file refs.** Automated scan terhadap refs `docs/...` dan `lane-prompts/...` pada lima file berubah menemukan zero missing file paths. Dead ref yang tersisa bersifat section-level (`OP-D6-MIGRATION`).
6. **Checklist theater/false precision.** Masih ada pada bagian machine-oriented closure/register karena schema tampak final tetapi representation digest/numeric/table belum exact.
7. **Docs-only scope.** Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json` dalam reviewed range.

## 6. Bagian yang benar dan harus dipertahankan

1. Digest ADR sekarang exact git blob bytes dan label measurement-nya jelas.
2. Scalar multi-axis `null` behavior jauh lebih machine-exact daripada placeholder/COMPOSITE ambiguity.
3. `artifactRefs` structured object array dan `artifactDigestsSha256` compatibility array sudah dinyatakan; semua template kosong `[]` secara konsisten.
4. `decisionBinding`/adapter registry explicit dan closure v2 di-downgrade jujur menjadi proposal sampai upstream stabil.
5. 35 closure blocks ada dan field-key sequence uniform.
6. 93 register row-like IDs unique; 93 README index IDs unique dan set-nya sama.
7. PCG matrix 14 rows adalah perbaikan structural nyata dibanding single digest untuk semua parent.
8. Owner evidence-acceptance options sudah memakai ACCEPT/REJECT/REQUEST_REMEDIATION/ACCEPT_RISK/NO_GO dan tidak lagi certifying technical PASS.
9. OP-D2d blanks minute = zero; section migration tidak menyediakan unchecked checkbox aktif.
10. CP-01/CP-12 tidak dipalsukan sebagai closed; fail-closed posture tetap jujur.
11. Exact scope dan `git diff --check` pass.
12. Residual B-09 contoh lama (lane shorthand, XG-28 range, malformed ODG alias) memang diperbaiki.

## 7. Required correction order

Urutan ini wajib sebelum lane dimintakan independent re-review READY-INTEGRATE:

1. **Perbaiki closure v2 canonical digest/numeric schema lebih dulu.** Restore/define exact `decisionDigestSha256` input; putuskan dan tulis explicit apakah canonical `xg-structured-answers-v1` memuat semua final row fields atau hanya axis/choice; regenerasi golden vector sesuai keputusan itu; definisikan object shape `numericMeasurements` dan measurement-binding keys exact.
2. **Perbaiki register representation.** Hapus blank interruption atau pecah menjadi tables valid dengan repeated schema/header; definisikan controlled vocabulary/grammar untuk `environmentRule`/`expiryBindingRule`; tulis alias mapping OPR/OP exact.
3. **Perbaiki PCG binding geometry.** Hapus atau rename singular top-level canonical refs; buat union type explicit untuk parent digest vs non-decision/not-applicable/amendment digest, atau pisahkan kolom `parentBindingType` dan `parentBindingValue`; jangan menaruh non-hex sentinel pada kolom bernama SHA-256 tanpa type declaration.
4. **Perbaiki referential/lifecycle defects.** Ubah README `OP-D6-MIGRATION` ke section exact yang ada atau buat section exact itu; bersihkan duplicate imperative OP-D2d line 401; samakan register/README/home naming.
5. **Baru kemudian lakukan independent re-review.** Re-review harus menghitung ulang rows/unique, closure blocks, digest vectors, source hashes vs exact blob bytes, checkbox state, exact scope, section refs, dan `git diff --check` dari git objects.

## 8. Non-claims

Review ini tidak memilih cutoff, retention, storage root, custody, quorum, restore window, fallback, migration mode, atau production GO. Review ini tidak mengubah kontrak, tidak mengimplementasikan verifier, tidak mengisi owner decision, tidak memberi implementation dispatch, dan tidak mengintegrasikan lane. Verdict hanya menilai apakah remediation round-2 menutup blocker round-1 secara structural/exact berdasarkan git object evidence.
