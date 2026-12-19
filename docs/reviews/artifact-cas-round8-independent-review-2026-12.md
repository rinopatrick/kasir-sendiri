# Artifact CAS/retention round-8 independent adversarial review

Tanggal: 2026-12
Reviewer lane: `x/review-artifact-cas-round8-independent`
Sifat review: independent, git-aware, docs-only, READ-ONLY terhadap lane remediation. Review ini bukan owner decision, bukan implementation approval, bukan production GO, dan tidak melakukan push/merge/PR.

## 0. Verdict

**NEEDS-CHANGES**

Round-8 memuat perbaikan nyata. Deadline machine sekarang mempunyai closed event enum dan concrete expanded rows; per-copy replication matrix round-7 tidak regressed; negative-vector union sekarang memuat vector dengan label scalar too-high, scalar too-low, duplicate replica domain, missing publish proof, verified-count mismatch, dan omitted-key schema rejection; legal-hold lifecycle table sekarang enum-only tanpa dynamic target `recorded priorBlockingState`; scan machine dan semua regression sample round-7 yang direcompute tetap pass.

Namun lane ini **belum READY-INTEGRATE** karena dua blocker material masih bertahan dalam bentuk lebih sempit:

1. Replication negative-vector union masih belum executable-exact tanpa implicit assumptions, terutama untuk content-digest target dan missing-publish-proof isolation.
2. Legal-hold state-memory precedence belum total atas seluruh input yang encoding-nya sah, dan negative vectors corrupt/unknown tidak merepresentasikan corrupt/unknown memory secara independen.

Doktrin yang dipakai sama dengan round-7: absence of runtime validator tidak otomatis blocker pada lane docs-only, tetapi machine/vector documentation harus complete, consistent, canonical, dan independently constructible/executable oleh reference validator. Kegagalan di atas adalah kegagalan documentation-vector exactness, bukan tuntutan implementasi runtime.

## 1. Evidence basis exact

### 1.1 Range, branch, dan commits

Semantic evidence utama adalah exact git range berikut pada branch `x/plan-artifact-cas-remediation-r2`, dibaca via `git show`/`git diff`/`git cat-file` objects, bukan main worktree:

```text
f22cedeed1534840b50e6704bd6c22f78d931a16..cb14c8a9c2773beed430f9c6dc77e7f955d52c4c
```

Commit order exact dalam range, dibaca dengan `git log --reverse`:

```text
d2a362cd0bfeb2ac86abb1e8aa3fdd6138e0547f docs(plan): lengkapi mesin replikasi CAS r8
dd8e2059aacf1d7cdf5f836cdff61ed5482e861d docs(plan): normalisasi legal hold CAS r8
1e5bd3bc35cec0a5a236055007f1ea8db1efc296 docs(plan): rapikan digest bad vector CAS r8
cb14c8a9c2773beed430f9c6dc77e7f955d52c4c docs(plan): catat honest re-review CAS r8
```

`git diff --name-status` atas exact range hanya menunjukkan dua file docs:

```text
M docs/ops/artifact-cas-retention-contract-2026-12.md
M docs/reviews/artifact-cas-retention-r1-2026-12.md
```

`git diff --check f22cedeed1534840b50e6704bd6c22f78d931a16..cb14c8a9c2773beed430f9c6dc77e7f955d52c4c` menghasilkan no output.

### 1.2 Blob evidence hashes

SHA-256 berikut dihitung langsung dari bytes `git cat-file blob`, bukan dari worktree:

| object | git blob id | sha256 blob bytes | bytes | lines |
|---|---|---|---:|---:|
| base contract `f22cede...:docs/ops/artifact-cas-retention-contract-2026-12.md` | `62c023f49609b111f5240d133d81a5cd139bd541` | `9df87cea2dbe52b0fd029df3b1ff5bb200a749ca025dbe03cc090684cab4e9ba` | 400639 | 5703 |
| tip contract `cb14c8a...:docs/ops/artifact-cas-retention-contract-2026-12.md` | `2fc9ee95e0999e22165b8162765b400caf15caca` | `532c869427303576eb15e15e863646b9df9affe6b3c6d226c9271b566b9008c7` | 436324 | 6806 |
| base self-review `f22cede...:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `0a6ebc54c53cde88564557e87e3abba97159e657` | `d0fccc518706ec0f9057af3965df2bdd5fe5fb6aa5f83a05f33b4804a47cef84` | 40437 | 291 |
| tip self-review `cb14c8a...:docs/reviews/artifact-cas-retention-r1-2026-12.md` | `bc71a84ceb66cc270d4617a6e0fc77438235d52b` | `16418f09ca4d52bf9bdb7468e656bf03a609f36b31a5032f7f57876bba785af1` | 43057 | 307 |
| round-7 canonical review `integrate/keeper:docs/reviews/artifact-cas-round7-independent-review-2026-12.md` | `41a9a1926561597fba6ddda7ff99259e3e3b9e7a` | `caf3222949e603b44fad24646779f2d5f330320be7fbda4b5fb0f400b6930140` | 24374 | 242 |

Tree ids: base tree `26a2119a95ed9e40ccdbd3ddc09d83884e0eb3b9`, tip tree `4dc45b3adcef67c2a4af51a3b73cf98d9580635d`.

Line references `CAS-R8:L<n>` di bawah merujuk pada tip contract blob `2fc9ee95e0999e22165b8162765b400caf15caca`; line references `R1STATUS-R8:L<n>` merujuk pada tip self-review blob `bc71a84ceb66cc270d4617a6e0fc77438235d52b`.

## 2. Hasil verifikasi mechanical independen

Verifikasi dilakukan dengan scripts sementara di luar repo terhadap extracted git blobs. Tidak ada file repo selain deliverable review ini yang dibuat/dimodifikasi. Matrix digest di bawah adalah sha256 atas serialisasi review-local canonical grid `state\tevent\toutcome` untuk setiap state×event pair, dengan row eksplisit plus row `ILLEGAL-BY-DEFAULT` untuk pair yang tidak terdaftar; digest ini membuktikan reviewer benar-benar membangun grid total, bukan hanya membaca prose.

### 2.1 Replication/deadline machine matrix

**Per-copy matrix: PASS / no regression.** Enum berisi 9 states dan 15 events. Extraction atas `CAS-R8:L457-L512` menghasilkan:

- 50 concrete rows, 50 unique `(state,event)` pairs;
- 135 total state×event universe, 85 pairs covered by explicit illegal-by-default rule;
- zero duplicate pairs, zero non-enum from/event/to, zero comma/slash/multi-state selector;
- critical regression rows tetap ada, termasuk `(VERIFIED,CORRUPTION_DETECTED)->QUARANTINED`, `(AVAILABLE_COPY,CORRUPTION_DETECTED)->QUARANTINED`, `(AVAILABLE_COPY,VERIFY_FAIL)->QUARANTINED`, `(VERIFYING,VERIFY_FAIL)->CORRUPT`, `(UNAVAILABLE_COPY,DISCOVERED)->UNVERIFIED`, `(UNAVAILABLE_COPY,WRITE_COMPLETED)->UNVERIFIED`, `(REPAIRING,REPAIR_VERIFY_PASS)->VERIFIED`, dan `(REPAIRING,REPAIR_VERIFY_FAIL)->QUARANTINED`;
- independently constructed full-matrix sha256 `72d9b686160922cc62ba33083dfba4fd210a65b957b5e19ddea43eea8b7a8666`.

**Deadline machine: PASS pada normalisasi state-pair.** `CAS-R8:L1315-L1333` sekarang mendeklarasikan 7 closed states dan 8 closed events. Extraction menghasilkan:

- 14 concrete rows, 14 unique `(state,event)` pairs;
- 56 total state×event universe, 42 pairs covered by explicit illegal-by-default rule dengan error `REPLICATION_DEADLINE_TRANSITION_INVALID`;
- zero duplicate pairs, zero non-enum from/event/to, zero comma/slash/multi-state selector;
- tidak ada prose event/guard cell lama sebagai machine vocabulary;
- independently constructed full-matrix sha256 `a252b985dae63b09476637093620e2659ebc5524795ae4fa885faa964733c41b`.

Explicit valid deadline pairs yang direconstruct adalah: start dari `TIMER_NOT_STARTED`; warning/deviation/deadline-pass/resolution dari `RUNNING`; deviation/deadline-pass/resolution dari `WARNING_EMITTED`; late-observed deviation/fail-closed/resolution dari `EXPIRED`; deviation expiry/resolution dari `DEVIATION_ACTIVE`; resolution dari `FAILED_CLOSED`. Ini menutup blocker round-7 tentang absent closed event enum dan undocumented multi-state expansion untuk deadline machine.

**Namun replication machine/vector foundation overall: PARTIAL, NOT CLOSED** karena negative-vector union di bawah masih tidak executable-exact; lihat blocker R8-B1.

### 2.2 Negative-vector union sweep terhadap mandatory invariant cases

Embedded union `CAS-R8:L516-L1171` parse sebagai valid JSON array berisi 10 vector ids tepat satu kali: `NV-DL-001`, `NV-DL-002`, `NV-REP-001`..`NV-REP-008`.

Sweep terhadap invariant wajib `CAS-R8:L1249`:

| mandatory/invariant case | vector | mechanical result |
|---|---|---|
| scalar too-high | `NV-REP-001` | present; scalar `"2"` vs derived independent available domains `1` triggers count inconsistency |
| scalar too-low | `NV-REP-005` | present; scalar `"1"` vs derived independent available domains `2` triggers count inconsistency |
| duplicate `replicaDomainId` | `NV-REP-002` | present; dua copy pada `domain-a`, scalar `"2"` vs unique-domain derivation `1` triggers count inconsistency |
| same content digest but missing publish proof | `NV-REP-007` | label/vector present, tetapi **tidak executable-exact/isolated**; lihat blocker R8-B1 |
| verified-count mismatch | `NV-REP-006` | extra invariant vector present; scalar verified `"1"` vs derived verified copies `2` triggers exact mismatch |
| omitted copy-entry key schema rejection | `NV-REP-008` | extra schema vector present; omitted `publishEvidenceRefs` triggers schema-negative case |

Mechanical positive results yang harus diakui:

- semua embedded synthetic proof artifact canonical bytes untuk `NV-REP-001`..`NV-REP-007` recompute ke embedded sha256 dan `proofId` cocok dengan `objectRef`;
- evidence refs pada `NV-REP-001`..`NV-REP-007` resolve ke artifacts embedded dalam vector masing-masing;
- `NV-DL-001` mechanically triggers equality-invalid (`elapsed == deadline` tetapi claimed `EXPIRED`);
- `NV-DL-002` mechanically triggers deviation-after-deadline invalid;
- `NV-REP-003`/`NV-REP-004` mechanically inconsistent dengan per-copy matrix dan therefore trigger transition-invalid oracle;
- scalar derived-count pada `NV-REP-007` memang konsisten (`0`) sehingga tidak ada count mismatch tambahan.

Tetapi exactness gagal pada tiga titik objektif:

1. Intro canonical union di `CAS-R8:L514` berhenti literal pada token terbuka `evi[`; kalimat schema/field-set tidak lengkap.
2. Semua count/evidence vectors `NV-REP-001`, `NV-REP-002`, `NV-REP-005`, `NV-REP-006`, dan `NV-REP-007` tidak membawa explicit evaluated `artifactRef`/target content digest, padahal invariant `CAS-R8:L1249` menilai `contentSha256` terhadap content digest object yang dievaluasi.
3. `NV-REP-007` memakai `copyState=AVAILABLE_COPY` dengan `publishEvidenceRefs=[]`; menurut copy-entry schema `CAS-R8:L1247`, array evidence boleh kosong hanya untuk `UNVERIFIED`, dan `AVAILABLE_COPY` wajib verification+publish+independence evidence nonempty. Input itu karena itu sudah schema-invalid sebelum invariant publish-proof dievaluasi, tanpa precedence yang menyatakan mengapa outputnya harus `REPLICATION_PUBLISH_PROOF_MISSING` alih-alih `REPLICATION_COPY_ENTRY_SCHEMA_INVALID`.

Detail lengkap dan numbered consequence ada pada blocker R8-B1.

### 2.3 Legal-hold lifecycle transition table end-to-end

**Lifecycle table structural normalization: PASS sebagian.** Extraction atas `CAS-R8:L4595-L4612` menghasilkan:

- 5 closed states, 11 closed events;
- 13 concrete rows, 13 unique `(state,event)` pairs;
- 55 total state×event universe, 42 pairs covered by explicit illegal-by-default rule dengan error `LEGAL_HOLD_TRANSITION_INVALID`;
- zero duplicate pairs, zero non-enum from/event/to;
- zero comma/slash/multi-state expansion;
- dynamic target `recorded priorBlockingState` tidak lagi ada;
- independently constructed full-matrix sha256 `0f209717db1606bd97053ef863ae960d8b8c0aef056a4187dafb8e9dcb92212f`.

Ini menutup dua defect round-7: comma expansion mismatch dan dynamic non-enum target.

**Scan matrix regression: PASS.** `CAS-R8:L4614-L4635` tetap concrete: 6 closed scan states, 8 closed scan events, 16 concrete rows, 48 total pair universe, 32 default-illegal pairs, zero duplicate/non-enum rows; independently constructed full-matrix sha256 `49e11971c50f68421727188fb90f7f75be9409ad4af30f2bfd26da9da3795da4`.

**State-memory precedence: PARTIAL, NOT CLOSED.** Event derivation precedence di `CAS-R8:L4595` memang menyatakan memory validation menang atas release proof valid/invalid/forked. Tetapi precedence tidak total atas input space tagged `priorBlockingState`; lihat blocker R8-B2.

### 2.4 Regression recompute round-7 passes

Semua regression sample berikut direcompute dari tip contract blob round-8:

| regression item | independent round-8 result |
|---|---|
| dependency closure digest | PASS — canonical bytes length `647`, sha256 `2e1ab8dbfa3091d0efb3df2dd1280ac2eff0c33d4d1b5746c16f813b9b502117`, exactly embedded digest |
| digest negative vectors byte-exact | PASS — `ND-DIG-BLANK-001` len `648` sha256 `5c7871d8ccdbfb474c0edcca6658840d2756ad6992a33a2620b0d2d3f7c036d9`; `ND-DIG-NOFINALNL-001` len `646` sha256 `c1afabe7c3ad16f4b9564b52a1a03ade0f29b5690bf168e5972e3f575f963de6`; `ND-DIG-CRLF-001` len `708` sha256 `518d8bd1c15bff8fee37ecf22ed201d1e1a963dcc951cc2977492f168467eef3`; `ND-DIG-ORDER-001` len `647` sha256 `a319eef62613d2e1004cee795c472c188e510d03faa83b6aa1e14c2c21ee22b3`; semuanya exact dan berbeda dari canonical digest |
| canonical JSON vectors | PASS — valid baseline len `17`, sha256 `21f76dfbfe6dfe21f762080ef484112cf2952974cef30741fd1931e1c6d92112`; four negative byte inputs yield exact expected error classes |
| STOP exact | PASS — 15/15 embedded dependency rows memakai canonical STOP tokens dari section 15; fixture output stop-token set sorted unique dan equal row set |
| `GV-DEP-BAD-001` residual exactness | PASS — recompute closure sha256 `8e9535e5db8d736667a376142a0ea4eab9c0d59d1e86dc5c5ffe92eea9d61a32`, sama dengan embedded digest; mixed/positive synthetic vectors juga recompute exact |
| drill registry shape | PASS — 31 entries contiguous `CAS-DR-001`..`CAS-DR-031` |
| fixture byte-generation grammar | PASS — 31/31 pinned fixture digests reproduce byte-exact, first16/length/generation proof cocok |
| constructor artifacts | PASS — zero constructor digest mismatch, zero constructor artifact digest mismatch, constructor kind equals fault kind across 31 rows |
| `CAS-DR-004` executable | PASS — seed-derived offset equals pinned `1504`; generated byte `0x92`; XOR mask `0x08` yields `0x9a`; mutation digest differs; restoration returns pristine digest |
| `CAS-DR-005` executable | PASS — generated byte at offset `1009` is `0x80`; replacement `0xaa` is byte-bound; mutation digest differs; restoration returns pristine digest |
| invalid fixture negative vectors | PASS — `NV-FIX-001`..`NV-FIX-005` mechanically trigger expected error classes |
| legal canonical vectors | PASS — 8/8 (`LH-EQUALITY-001`, early/on-time/late/bad renewal, scan unknown/fork/complete) match mechanical oracle exactly; decimal timestamps canonical; proof artifact digests/ref resolution pass |
| scan transition concrete | PASS — see section 2.3 |
| measurement narrow closure | PASS — `4050+2200=6250`, `max(4050,2200)=4050`, recursive-term negative token remains present |
| schema-vs-filename paragraph | PASS — `CAS-R8:L152` remains coherent; no regression of round-7 malformed paragraph |

Regression passes ini tidak membatalkan dua blocker exactness di atas.

## 3. Numbered blockers

### R8-B1 — Replication negative-vector union masih bukan executable exact input shape

**Severity:** high.

Deadline machine normalization sendiri sudah pass, dan union sekarang memuat semua label mandatory yang round-7 minta. Namun blocker round-7 belum tertutup karena vector foundation masih melanggar standar exact input shape/no implicit assumptions:

1. **Canonical union prose truncated.** `CAS-R8:L514` ends byte-exactly pada `evi[` tanpa menyelesaikan field-set discriminated union. Ini bukan sekadar typo cosmetic karena section itu adalah satu-satunya prose yang mendefinisikan shape union. Reference validator tidak dapat mengetahui secara canonical bagaimana `evidenceArtifacts`, transition vectors, deadline vectors, dan evaluated content context direpresentasikan tanpa reverse-engineering contoh JSON.
2. **Target content digest absent.** Invariant `CAS-R8:L1249` menghitung copy yang `contentSha256`-nya sama dengan content digest object yang dievaluasi. Lima count/evidence vectors tidak mempunyai `artifactRef`, `targetContentSha256`, `evaluatedContentSha256`, atau field setara. Validator hanya dapat berasumsi bahwa konstanta `1111...` pada copies adalah target digest — implicit assumption yang persis dilarang oleh correction order round-7.
3. **`NV-REP-007` tidak mengisolasi missing publish proof.** Copy pada vector itu `AVAILABLE_COPY` tetapi `publishEvidenceRefs=[]`. `CAS-R8:L1247` menyatakan evidence refs boleh kosong hanya untuk `UNVERIFIED` dan `AVAILABLE_COPY` wajib verification+publish+independence evidence nonempty. Jadi input sudah copy-entry-schema-invalid. Contract tidak mendefinisikan validation precedence yang membuat kasus ini menghasilkan `REPLICATION_PUBLISH_PROOF_MISSING` daripada `REPLICATION_COPY_ENTRY_SCHEMA_INVALID`; token `REPLICATION_PUBLISH_PROOF_MISSING` juga hanya muncul pada vector itu sendiri, tidak pada invariant/error taxonomy di luar vector.
4. **Consequence:** `NV-REP-007` dapat dibaca sebagai negative schema vector lain, bukan executable vector untuk invariant “same content digest but missing publish proof”. Karena mandatory case itu adalah inti blocker round-7, R7-B1 tidak dapat dinyatakan closed.

Required correction: lengkapi canonical union schema prose; tambahkan explicit evaluated artifact/content digest ke count/evidence vector shape; redesign missing-publish-proof vector sehingga copy-entry schema valid tetapi publish evidence invalid/absent semantically (atau define exact validation precedence/error taxonomy); regenerate vector digests/evidence refs; jaga semua passing deadline/per-copy rows.

### R8-B2 — Legal-hold state-memory precedence belum total dan corrupt/unknown vectors tidak independen-constructible

**Severity:** medium-high.

Lifecycle table sekarang enum-only dan dynamic target sudah dihapus, tetapi state-memory normalization masih memiliki hole:

1. `priorBlockingState` dinyatakan tagged presence object dengan `value` berupa hold state enum (`CAS-R8:L4595`). Karena itu encoding syntactically valid dapat memuat salah satu dari lima enum states.
2. Hanya `HOLD_ACTIVE` dan `REVIEW_OVERDUE` yang mempunyai derived events exact (`RELEASE_INVALID_PRIOR_ACTIVE`/`RELEASE_INVALID_PRIOR_OVERDUE`). Tidak ada rule yang menyatakan apakah syntactically valid tetapi semantically impossible values `HOLD_NONE`, `RELEASE_PENDING_VERIFICATION`, atau `HOLD_RELEASED` adalah corrupt, unknown, invalid-memory, atau input legal yang tidak mungkin.
3. Akibatnya precedence step “validate `priorBlockingState` terlebih dahulu” tidak total: validator tidak dapat classify semua decodable memory values sebelum release proof classification. Ini adalah state-memory substitution/normalization hole, meskipun dynamic target prose sudah hilang.
4. Tiga memory negative vectors di `CAS-R8:L4995-L5075` tidak memperbaiki hole itu. `LH-MEMORY-MISSING-001`, `LH-MEMORY-CORRUPT-001`, dan `LH-MEMORY-UNKNOWN-001` semuanya memakai byte-shape sama `{"present":false}`. Hanya field label `memoryStatus` yang berbeda. Contract tidak mendefinisikan consistency relation antara `memoryStatus` dan actual tagged memory input; corrupt/unknown tidak mempunyai representation distinct yang dapat diuji independent.
5. Negative vectors juga tidak mencakup validly-encoded-but-impossible enum values di atas.

Required correction: definisikan exact memory-validity predicate atas semua tagged shapes/enum values; batasi value pada dua prior states atau classify nilai lain deterministic sebagai corrupt/invalid; encode corrupt dan unknown memory distinctly atau nyatakan `memoryStatus` sebagai oracle input authoritative dengan exact relation ke memory bytes; tambahkan vectors untuk valid release+memory-invalid overlap dan impossible enum values; pertahankan lifecycle/scan rows yang sudah pass.

## 4. Required correction order sebelum integrasi

Urutan ini wajib; jangan mengintegrasikan lane sebagai remediated-final sebelum independent re-review berikutnya:

1. **Perbaiki replication negative-vector union exactness.** Lengkapi truncated schema prose, tambahkan evaluated content digest/artifactRef, redesign `NV-REP-007` agar isolated non-schema-invalid atau tulis precedence/error taxonomy exact, lalu regenerate union dan evidence refs.
2. **Total-kan legal-hold state-memory normalization.** Definisikan classification untuk semua tagged memory values, representasikan corrupt/unknown secara independent, dan tambahkan negative vectors yang benar-benar distinct.
3. **Pertahankan regression wins.** Jangan regresikan deadline matrix, per-copy matrix, scan matrix, canonical digest/STOP/closure vectors, 31/31 fixture reproduction, constructor digests, `CAS-DR-004/005`, 8/8 legal canonical vectors, measurement narrow closure, dan schema-filename coherence.
4. **Independent re-review ulang wajib.** Reviewer berikut harus membaca final git objects/range baru, reconstruct full replication/deadline/legal matrices, sweep negative-vector union terhadap invariant exactness, recompute digests/proof artifacts, dan regression sample di atas. Self-remediation record tidak dapat membatalkan verdict ini.

## 5. Mechanical verification lane review ini

Verifikasi semantic dilakukan read-only dari git objects dengan scripts sementara di luar repo. `npm run verify` tidak dijalankan sesuai batas task docs-only/read-only dan instruksi eksplisit.

Perintah exact yang dijalankan pada worktree review sebelum commit deliverable:

```sh
git add -N docs/reviews/artifact-cas-round8-independent-review-2026-12.md
git diff --name-only HEAD
git diff --check
```

Expected/observed exact scope output:

```text
docs/reviews/artifact-cas-round8-independent-review-2026-12.md
```

`git diff --check` menghasilkan no output.

## 6. Batas review

Review ini tidak mengimplementasikan remediation, tidak mengubah contract/self-review, tidak menilai owner acceptability, tidak melakukan push/merge/PR, dan tidak memberi production GO. Semua kesimpulan semantic didasarkan pada exact git objects/range yang disebutkan, dengan mechanical recomputation read-only atas blob-blob tersebut.
