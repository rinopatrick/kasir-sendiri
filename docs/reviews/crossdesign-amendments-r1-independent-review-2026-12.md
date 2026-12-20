# Independent adversarial review — cross-design storage amendments round-1

Tanggal review: 2026-12  
Reviewer: independent adversarial reviewer  
Branch review: `x/review-crossdesign-amendments-r1`  
Lane branch: `x/plan-artifact-crossdesign-amendments-r1`  
Lane head exact: `af9490476bf0ff28c80fed2fef433bff49b0602d`  
Merge-base exact vs `integrate/keeper`: `b5217e24cdb47d69b3dd03f9078aef903c099f44`  
Scope artifact yang direview: diff `b5217e24..af94904` saja; file review ini bukan bagian lane.

## Verdict

**NEEDS-CHANGES**

Lane **tidak siap diintegrasikan** sebagai machine-exact cross-design amendments round-1. Verifikasi mekanis propagasi memang kuat: scope git disiplin, 8 objectRef/sha256/stop-token exact, closure digest independent-recompute cocok, dan tabel propagasi G1 byte-exact. Namun klaim substantif “CLOSED-CONTRACT” gagal pada ketujuh row yang dilabeli `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE`, dan candidate ADV11 juga membawa positive vector yang melanggar aturan mode-nya sendiri. Selain itu ada satu cacat cross-cutting pada strict-validation transcript: semua transcript memakai JSON numeric `positiveLength`, padahal canonicalization yang tertulis melarang numeric JSON; akibatnya requirement “parse/re-canonicalize byte-equal” tidak dapat direproduksi di bawah aturan dokumen sendiri.

Ini adalah pola **instance-masquerading-as-schema** pada beberapa row: dokumen memuat satu instance positive yang self-consistent secara digest, tetapi validator tidak membuktikan relasi domain yang menjadi alasan dependency diblokir.

## Ringkasan hasil per item wajib

| item | hasil | ringkasan exact |
|---|---|---|
| 1 embedded validator | **PASS-TEKNIS, FAIL-STRICT** | 8 file masing-masing punya exactly 1 fence Python dan 2 fence JSON; semua compile, rc=0, verdict `PASS`; stdout semantic/canonical-equal terhadap committed transcript di bawah canonicalizer toleran-integer. Tetapi strict canonicalization dokumen menolak transcript 8/8 karena numeric `positiveLength`. |
| 2 digest circularity | **PASS** | Independent recompute menghasilkan `dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff`, sama dengan embedded digest; input digest tidak memuat `transitiveClosureDigest` maupun embedded JSON object, jadi tidak circular. |
| 3 objectRef sha256 | **PASS** | 8/8 `proofArtifacts[0].sha256` sama dengan sha256 committed git blob bytes; 8/8 `objectRef` sama dengan path committed. |
| 4 stop-token exact match | **PASS** | 8/8 token line-3 amendment byte-exact sama dengan `exactStopToken` machine row. |
| 5 per-row machine-exactness | **FAIL** | Ketujuh row CLOSED-CONTRACT gagal substantif; rincian blocker CDX-R1-03..CDX-R1-09. |
| 6 ADV11 partial honesty | **PASS untuk honesty labeling, FAIL untuk isi candidate** | Lane benar tidak memilih owner mode, row tetap `OWNER_DECISION_ABSENT`, final report tetap `STILL_BLOCKED`, dan dokumen menyatakan PARTIAL. Tetapi positive vector boundary-aware memuat partition-verifier input yang dilarang oleh kontraknya sendiri (CDX-R1-02). |
| 7 scope discipline | **PASS** | Diff hanya 1 modified contract + 8 added amendment files; tidak ada file lane lain. |
| 8 negatives per row | **FAIL** | Negative fixtures committed memang dieksekusi dan PASS sesuai transcript mentah, tetapi adversarial probes menunjukkan validator lenient terhadap pelanggaran domain dan dalam satu kasus overstrict terhadap multiplicity legal. |
| 9 upstream-respect | **PASS** | Tidak ada upstream EM6/WS-01/WS-03/owner-decision file yang ditulis; amendment menyatakan candidate-only dan registry tetap non-authoritative. |
| 10 propagation consistency | **PASS** | Tabel G1 exact untuk prose-before/prose-after/machine-before/machine-after/amendment-blob sha pada 8/8 row. Machine summary benar: 7 rows `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE`, ADV11 `OWNER_DECISION_ABSENT`, semua 15 rows tetap `STILL_BLOCKED`. |

## Blocker

### CDX-R1-01 — strict-validation transcript tidak canonicalizable di bawah aturan amendment sendiri

**Lokasi exact:**
- Boilerplate canonicalization yang sama di semua file, contoh `docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md:7`: “JSON numeric values forbidden in these v1 artifacts”.
- `positiveLength` dibangkitkan sebagai integer Python: adv11 `:143`, adv12 `:145`, adv1314 `:132`, adv15 `:132`, adv17 `:147`, adv19 `:145`, env `:139`, tax `:147`.
- Numeric transcript committed: adv11 `:151`, adv12 `:153`, adv1314 `:140`, adv15 `:140`, adv17 `:155`, adv19 `:153`, env `:147`, tax `:155` — semuanya memuat `"positiveLength":<integer>` tanpa quote.
- Extraction requirement berada tepat setelah setiap validator, contoh `dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:145-146`: stdout harus parse/re-canonicalize byte-equal terhadap committed transcript.

**Apa yang salah:** transcript schema bernama `embedded-validator-transcript.v1` memuat `positiveLength` sebagai numeric JSON. Jika transcript termasuk “these v1 artifacts”, ia melanggar larangan numeric di line 7; canonicalizer embedded memang melempar `TypeError: numeric forbidden`. Jika transcript dimaksudkan sebagai exemption, dokumen tidak mendefinisikan canonicalization numeric total yang dipakai untuk requirement parse/re-canonicalize byte-equal. Dalam kedua cabang interpretasi, strict-validation tidak machine-exact: byte-equality hanya dapat direproduksi dengan canonicalizer tambahan yang diam-diam mengizinkan integer.

**Evidence re-executable:** jalankan harness appendix A terlebih dahulu; harness itu menyimpan extracted validators di `%TEMP%/cdx-r1-review/validators`. Kemudian:

```bash
python - <<'PY'
import pathlib,tempfile,importlib.util,contextlib,io,re,subprocess,json
base=pathlib.Path(tempfile.gettempdir())/'cdx-r1-review'/'validators'
rows=[]
for f in sorted(base.glob('*.py')):
    spec=importlib.util.spec_from_file_location(f.stem,f);m=importlib.util.module_from_spec(spec)
    with contextlib.redirect_stdout(io.StringIO()): spec.loader.exec_module(m)
    p=pathlib.Path('docs/ops/cross-design-amendments')/(f.stem+'.md')
    blob=subprocess.check_output(['git','show','af9490476bf0ff28c80fed2fef433bff49b0602d:'+str(p).replace(chr(92),'/')])
    tr=re.findall(rb'^```json\n(.*?)^```\n?',blob,re.M|re.S)[-1]
    try: m.canon(json.loads(tr)); result='CANON_OK'
    except Exception as e: result=type(e).__name__+':'+str(e)
    rows.append((f.stem,result))
for r in rows: print(r[0]+'|'+r[1])
print('numeric_forbidden_count',sum(r[1].startswith('TypeError') for r in rows),'of',len(rows))
PY
```

Expected/observed output terminal line:

```text
numeric_forbidden_count 8 of 8
```

Observed per-row result untuk semua 8 validator adalah `TypeError:numeric forbidden`.

**Remediation shape:** pilih salah satu dan buat exact: (a) ubah `positiveLength` menjadi canonical decimal string di semua transcript dan golden output, lalu recompute transcript; atau (b) nyatakan transcript bukan v1 artifact dan definisikan canonicalization numeric JSON total untuk transcript secara terpisah, termasuk negative vector numeric. Tambahkan validator strict-extraction yang benar-benar memakai canonicalizer normatif tersebut.

### CDX-R1-02 — ADV11 positive vector boundary-aware melanggar larangan input partition-verifier

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:37` — boundary-aware mode menyatakan downstream partition complement verification “redundant and forbidden as a claim input”.
- `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:44` — positive JSON memakai `"decision":"BOUNDARY_AWARE_EM6_V2"` dan `inputRefs` memuat `objectRef:"fixture/partition-verifier.json"`.
- `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:132` — embedded validator `P` mengulang inputRef partition-verifier yang sama.

**Apa yang salah:** positive vector yang harus menjadi instance legal justru memuat input yang oleh domain contract dilarang sebagai claim input pada mode boundary-aware. Negative `ND-ADV11-001` hanya menolak kehadiran field `partitionVerifierDigest` hybrid, bukan kehadiran partition verifier di `inputRefs` pada mode boundary-aware.

**Evidence:** line 44 adalah machine positive object; tidak perlu mutasi. Positive object sendiri adalah counterexample. Embedded validator mengembalikan `PASS` untuk object itu sebagaimana transcript committed `positiveValid:"PASS"` di line 151.

**Remediation shape:** pisahkan provenance observasional dari claim input, atau hapus partition verifier dari positive boundary-aware. Tambahkan negative exact: mode `BOUNDARY_AWARE_EM6_V2` dengan partition-verifier objectRef di `inputRefs` harus fail-closed. Definisikan juga resolution exact untuk owner decision artifact yang direferensikan; sekarang `ownerDecisionArtifactObjectRef` hanya token nullable tanpa schema/resolution semantics.

### CDX-R1-03 — DEP-ENV publish/recovery contract tidak total dan tidak machine-enforceable

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md:31` — `publishState` hanya enum self-asserted.
- `docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md:38` — publish order/recovery matrix prose.
- `docs/ops/cross-design-amendments/dep-env-01-artifact-envelope-transport-v1-2026-12.md:110-114` — validator hanya mengecek locator nonempty untuk detached dan recompute `pairingDigest`.

**Apa yang salah:** kontrak menyebut “publish order”, “atomic publish”, “recovery matrix”, “both-temp unverified is rehashed”, dan “wrong locator”, tetapi tidak ada machine transition table, event/journal schema, crash-state binding, locator-resolution grammar authoritative, atau outcome exact setelah rehash. Validator tidak dapat membedakan publish sequence legal/illegal dan tidak memverifikasi recovery action apa pun; ia menerima `publishState` sebagai klaim. Akibatnya row ini bukan machine-exact closure contract untuk DEP-ENV, melainkan schema envelope self-consistency.

**Remediation shape:** definisikan closed state-transition machine per publishState, event evidence typed refs/journal digest, grammar locator per class dan resolver authoritative, matrix recovery lengkap termasuk rehash success/failure, crash-window atomicity primitive, serta negative vector untuk tiap illegal transition/recovery outcome.

### CDX-R1-04 — DEP-TAX validator tidak menegakkan tuple WS-04 normal evidence

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md:34` — “WS-04 normal evidence is rehearsal+production-copy+rehearsal-evidence and never production-evidence.”
- `docs/ops/cross-design-amendments/dep-tax-01-environment-taxonomy-mapping-v1-2026-12.md:107-122` — semantic validator tidak memiliki rule yang mengikat `artifactPurpose=rehearsal-evidence` ke `(canonicalEnvironment=rehearsal,dataClass=production-copy)`; hanya menolak rehearsal + production-evidence.

**Probe adversarial exact:** mutasi positive menjadi `canonicalEnvironment=fixture`, `dataClass=synthetic`, `artifactPurpose=rehearsal-evidence`, lalu recompute `outputDigest`; expected menurut line 34: non-PASS. Observed:

```json
["PROBE-TAX-WS04-TUPLE","expected_nonpass_because_rehearsal-evidence_must_be_rehearsal+production-copy","PASS","fixture","synthetic","rehearsal-evidence"]
```

Digest output seluruh probe bundle: `c5d24e79cfc49c44bc5d596926dd7a739f4312a5fefb94b2193f9ef633c63431` (harness di appendix B).

**Remediation shape:** encode exact admissibility matrix untuk tuple `(canonicalEnvironment,dataClass,artifactPurpose,copyRole,mutationOverlay,trackClass)`, termasuk positive/negative legal owner-closure mapping; tambahkan negatives untuk fixture/synthetic rehearsal-evidence dan setiap produksi/promotion mismatch.

### CDX-R1-05 — DEP-ADV12 bukan proof replay cost yang independently enforceable

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md:38` — domain contract menuntut WS-01 replay authority, eligibility exact, dan binding WS-03.
- `docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md:110-120` — validator hanya order/decimal arithmetic/rowsDigest/self-hash.
- `docs/ops/cross-design-amendments/dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12.md:23-32` — schema tidak memuat canonical input row schema, quantity, eligibility class, correction artifact binding, maupun WS-03 consumer proofRef.

**Apa yang salah:** artifact tidak membuktikan bahwa input rows benar, lengkap, eligible, atau mengandung movement target. `inputRowEvidenceDigests` opaque; validator tidak resolve refs dan tidak tahu per-row quantity/cost/eligibility. Probe bahkan dapat menghapus target movement `42` dari replay inputs tetapi tetap menyatakan `movementId:"42"` dan PASS setelah digest internal direcompute.

Observed probe exact:

```json
["PROBE-ADV12-TARGET-MOVEMENT-OMITTED","expected_nonpass_because_target_movement_not_in_replay_inputs","PASS","42","1,2"]
```

**Remediation shape:** definisikan canonical row input artifact/schema exact (movement id, quantity bigint, cost evidence, correction link/null exact), require target movement inclusion atau terminal boundary rule eksplisit, encode eligibility enum/derivation, typed refs ke WS-01 policy artifact dan WS-03 consumer binding, plus negatives untuk row hilang, wrong eligibility, correction mismatch, duplicate authority.

### CDX-R1-06 — DEP-ADV1314 kontradiktif pada duplicate multiplicity dan companion artifact tidak ada

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md:33` — “order-bearing, non-deduped event digest stream” dan duplicate digest legal bila duplicate exact events recur.
- `docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md:83` — `hex64-array` validator menolak duplicate karena `len(q)==len(set(q))`.
- `docs/ops/cross-design-amendments/dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12.md:33` — kalimat terakhir paragraf pertama secara eksplisit mensyaratkan companion `copyforward-control-plane-predrop-digest.v1` dan menyatakan “until both artifacts are produced and validators pass”.
- Tidak ada section schema, golden object, atau validator untuk companion faithfulness/digest artifact tersebut; file hanya memuat satu machine object/positive vector untuk `copyforward-control-export.v1`.

**Probe adversarial exact:** duplicate exact event digest dengan `eventCount=4` dan combined digest direcompute. Domain line 33 mengharapkan hal ini legal (atau setidaknya bukan schema uniqueness error); observed validator:

```json
["PROBE-ADV1314-DUPLICATE-MULTIPLICITY","expected_pass_or_domain_error_not_schema_unique_reject; exact repeated events may duplicate digest","BAD_FIELD:preDropEventDigests",4,"4"]
```

**Remediation shape:** pisahkan array event-instance yang order-bearing/non-deduped dari array digest-unique; jangan memakai uniqueness helper untuk event stream. Tambahkan schema machine-exact untuk companion faithfulness/recovery artifact atau persempit klaim row. Definisikan event journal source, recovery contradiction resolution, dan negatives multiplicity/ordering/companion mismatch.

### CDX-R1-07 — DEP-ADV15 menuliskan invariant tetapi tidak memodelkan binding genesis/oracle/companion

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md:32` — domain menuntut migration input membawa exact-lineage companion/oracle refs dan genesis binding mereferensikan exactGenesisDigest.
- `docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md:23-26` — field invariant-specific hanya tiga digest + outcome; `inputRefs` tetap generic refs tanpa schemaName/cardinality exact untuk migration input, companion, oracle, atau genesis binding.
- `docs/ops/cross-design-amendments/dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12.md:103-107` — validator hanya equality/inequality tiga digest dan self-hash; tidak ada refs, typed input schema, oracle formula, atau genesis-state canonicalization.

**Apa yang salah:** artifact dapat memilih tiga digest apa pun yang konsisten dengan outcome; validator tidak membuktikan binding ke genesis state, companion artifact, oracle artifact, migration input, atau expected invariant formula. Positive vector memang memakai `inputRefs`, tetapi refs itu generic `synthetic-input.v1` dan validator tidak resolve bytes ataupun memeriksa schema/role mereka. Ini tepat instance-masquerading-as-schema: digest internal valid tetapi proof semantik absent.

**Remediation shape:** tambahkan typed refs wajib non-empty untuk migration input, exact-lineage companion, oracle artifact, dan genesis binding artifact; definisikan canonical genesis-state bytes dan oracle digest algorithm; require digest equality/inequality sebagai fungsi computed dari refs/inputs; sediakan golden/negative vector untuk companion missing, oracle wrong, genesis mutation, dan binding mismatch.

### CDX-R1-08 — DEP-ADV17 canonical AST, endpoint whitelist, dan negative execution tidak ditegakkan

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md:35` — AST harus canonical, whitelist field/comparison exact per endpoint, validator mengeksekusi positive/negative fixture runtime.
- `docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md:107-121` — validator hanya parse JSON AST, memeriksa route status/count, recompute digests; tidak ada canonical-byte validation, endpoint whitelist, atau fixture execution.
- `docs/ops/cross-design-amendments/dep-adv17-01-report-constraint-proof-v1-2026-12.md:123-129` — `negativeTestIds` hanya count list, bukan execution evidence.

**Probe adversarial exact:**

```json
["PROBE-ADV17-NONCANONICAL-WS","expected_nonpass_because_ast_bytes_have_insignificant_whitespace","PASS","207b2263",180]
["PROBE-ADV17-UNWHITELISTED-FIELD","expected_nonpass_because_endpoint_whitelist_absent","PASS","unwhitelisted_field"]
```

**Remediation shape:** implement byte-level canonical AST validator (no whitespace, no trailing newline, sorted UTF-16 keys, duplicate rejection), endpoint whitelist registry exact dan versioned, executable runtime negative fixture refs/digests, serta coverage count yang diturunkan dari execution transcript bukan list self-asserted.

### CDX-R1-09 — DEP-ADV19 tidak membuktikan companion rows dan validator tidak reparse rows eksternal

**Lokasi exact:**
- `docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md:37` — summary harus paired dengan rows JSONL; validators “reparse rows”; missing companion rows STOP/fail-closed.
- `docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md:116-119` — validator tidak reparse rows external; ia mensintesis lines dari array `ordinals`/`orderedMovementIds` lalu membandingkan digest.
- `docs/ops/cross-design-amendments/dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12.md:109-119` — tidak ada schemaName/cardinality wajib pada `inputRefs` untuk `copyforward-movement-ordinal-rows.v1` atau manifest.

**Probe adversarial exact:** hapus semua `inputRefs`, recompute outputDigest. Menurut line 37 missing companion rows harus fail-closed; observed:

```json
["PROBE-ADV19-MISSING-COMPANION-REFS","expected_nonpass_because_missing_companion_rows_must_fail_closed","PASS",0]
```

**Remediation shape:** require typed refs exact untuk rows artifact dan manifest artifact, definisikan resolution/reparse semantics atas committed bytes atau embedded canonical rows bytes ref, verify row bytes byte-exact, lalu tambahkan negatives missing rows, stale rows digest, summary-only reference, dan allocator mismatch.

## Evidence mekanis independent

### E1. Scope discipline

Command:

```bash
git diff --name-status b5217e24cdb47d69b3dd03f9078aef903c099f44..af9490476bf0ff28c80fed2fef433bff49b0602d --
```

Expected dan observed: exactly satu `M docs/ops/artifact-cas-retention-contract-2026-12.md` plus exactly delapan `A docs/ops/cross-design-amendments/dep-*.md`; tidak ada file lain. sha256 atas output command: `2e2f2b9d2e96a48273d9aac7cac9e81209e364dd40668f0b7315136d8686d74a`.

Upstream-respect check atas file list yang sama menghasilkan `upstream_surface_modified False` untuk file EM6/WS-01/WS-03/owner-packet di luar amendment directory. Semua amendment memuat boilerplate “does not edit them” dan registry mapping menyatakan candidate-only/non-authoritative; contoh exact `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:7`, `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:161`, `docs/ops/cross-design-amendments/dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12.md:163`.

### E2. Embedded validator extraction/execution

Command harness persis ada di appendix A. Ringkasan observed:

```text
dep-adv11-01-em6-boundary-awareness-binding-v1-2026-12|1|2|da1f43722cefaabc0bcbb91878a07e8731af3f013b14e093c64dd48511eae041|0|PASS|True|True
dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12|1|2|fb7d2a2ceeae0638c664f4e2361961d8e9116289a3ef0a4770a3f0b14d550336|0|PASS|True|True
dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12|1|2|2b2001bdf6d5a5dae560e0f4672a0928fdb67a4f511f89a6ff17692cc9ba7969|0|PASS|True|True
dep-adv15-01-exact-genesis-digest-invariant-v1-2026-12|1|2|c08fbe917940f73019455aa2c4e4b49324bb03cad571862cb75583a7b397bb5c|0|PASS|True|True
dep-adv17-01-report-constraint-proof-v1-2026-12|1|2|a41e1ef5db3273044de490612725e92f47c345e13b737cebdf4c9ce45404e134|0|PASS|True|True
dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12|1|2|2beac9fc95f063b32fb3ec4f3f769a1ba5fc25bd8c4c2e1c7d32b80052858076|0|PASS|True|True
dep-env-01-artifact-envelope-transport-v1-2026-12|1|2|706e0b5acc471155c6db431959b3d0f9bbaa3602b9cdb582bcf28647f03ef71f|0|PASS|True|True
dep-tax-01-environment-taxonomy-mapping-v1-2026-12|1|2|1619c958065f9c28d216ff02e2763f08fcfef51eef874bfa6b47a17d4bb8b150|0|PASS|True|True
COUNTS files=8 python1=8 json2=8 rc0pass=8 semantic=8 canonbytes=8
validatorEvidenceDigest 8ccf0dc1683495b12ec19182e8d0472e7ed563a52830060aa51c736705620efb
```

Format kolom: file stem | jumlah fence python | jumlah fence json | sha256 extracted python bytes | returncode | verdict runtime | stdout semantic-equal committed transcript | canonical-byte-equal dengan canonicalizer toleran integer.

Kesimpulan bernuansa: tidak ada kontaminasi shell/prose dalam block Python dan execution mentah 8/8 PASS. Namun `canonbytes=True` di sini **bukan** bukti strict-validation menurut aturan dokumen karena harness terpaksa memakai canonicalizer toleran integer; lihat CDX-R1-01.

### E3. Independent closure digest/circularity

Command harness persis ada di appendix C. Observed:

```text
embeddedDigest dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff
recomputedDigest dfdcb70b5615ba5a03b734456c0c430cd3035034799baa8dc8b81ba1421e84ff
match True len 733 headerLen 35 headerSha256 077a90bdeafa16ea5a709c3511b0cd9384f14a30bd2d3b55b93d0f2b8166d5cd
ND-DIG-BLANK-001 f7ac50bf649a4d75b9e0a149e25f5dd21642534499820cd254b5b23fd133949a 734 True
ND-DIG-NOFINALNL-001 30344cc3bebc0dcdc483aeefbce830d115a57996ed9a2050255ff5bcfc48410f 732 True
ND-DIG-CRLF-001 16fa943a24ae261ba2f02c57ed2ed1df782c2db43c2e0b1ef2cf00f5e9bf1df9 794 True
ND-DIG-ORDER-001 366814e1273e10529ac09352558095792f0788d6138518a51771c6bab3785895 733 True
inputContainsTransitiveClosureDigest False inputContainsEmbeddedJson False recordCount 15 lines 61
closureEvidenceDigest 9f8fd00db187bce02e6e10cc7a74f8308b2e1bb5130365e44e3cc14d3b786182
```

Kesimpulan: digest tidak circular. Input hanya header line `artifact-cas-dependency-closure/v1\n` plus 15 record × 4 line (`dependencyId`, `status`, direct ids, transitive ids), total 61 LF-terminated lines. `transitiveClosureDigest` tidak menjadi input.

Catatan residual non-blocking terhadap lane diff tetapi penting untuk cleanup contract: `docs/ops/artifact-cas-retention-contract-2026-12.md:5620` menyatakan upstream non-`DEP-*` “tetap masuk digest”, sedangkan grammar exact di `:5576-5595` hanya memuat 4 field per dependency dan tidak memuat `upstreamRequirementIds`. Recompute yang cocok membuktikan grammar aktual tidak memasukkan mereka. Ini inkonsistensi spec lama/umum, bukan blocker round-1 karena bukan regression lane dan tidak mengubah digest propagation yang direview.

### E4. objectRef sha256 + stop-token exact sweep

Command harness: parse embedded machine rows dari contract lane head, bandingkan line-3 amendment stop token, `proofArtifacts[0].objectRef`, dan sha256 bytes dari `git show af949...:<path>`.

Observed summary exact:

```text
stopExactCount 8 shaExactCount 8 objectRefExactCount 8 count 8
sweepDigest 93ab26486750d43cc7816b7a5a8908768c762118d3f5c007385cbf057d7d7ac5
```

Semua 8 status machine rows yang benar: 7 non-ADV11 `DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE`, ADV11 `OWNER_DECISION_ABSENT`, dan semua rows `finalReportStatus=STILL_BLOCKED`.

### E5. Propagation consistency G1/human-vs-machine

Harness independent menghitung: prose row sha256 before/after dari merge-base/lane head, canonical machine-row sha256 before/after, dan amendment blob sha256; lalu membandingkan dengan tabel G1.

Observed:

```text
DEP-ADV11-01|G1_exact=True
DEP-ADV12-01|G1_exact=True
DEP-ADV1314-01|G1_exact=True
DEP-ADV15-01|G1_exact=True
DEP-ADV17-01|G1_exact=True
DEP-ADV19-01|G1_exact=True
DEP-ENV-01|G1_exact=True
DEP-TAX-01|G1_exact=True
G1_exact_count 8 of 8 propEvidenceDigest 39040fb5c737541663427196fc6000b0601404a4520b8877d433b7a7260a8601
machineSummary 7_DESIGN_AMENDMENT_CANDIDATE_SATISFIABLE ADV11_OWNER_DECISION_ABSENT all15_STILL_BLOCKED
```

### E6. ADV11 honesty labeling

Observed exact dari machine row sweep: `DEP-ADV11-01` status `OWNER_DECISION_ABSENT`, final `STILL_BLOCKED`, stop token `STOP_ADV11_EM6_BOUNDARY_AWARENESS_ABSENT`. Dokumen menyatakan PARTIAL di line 173 dan “owner mode decision is intentionally not made here” di line 167. Tidak ada silent owner-mode selection dalam propagation/status. Ini lulus sebagai honesty labeling, tetapi tidak menyelamatkan candidate content dari CDX-R1-02.

## Appendix A — validator extraction harness re-executable

```bash
python - <<'PY'
import subprocess,re,hashlib,json,tempfile,pathlib
head='af9490476bf0ff28c80fed2fef433bff49b0602d'
files=subprocess.check_output(['git','ls-tree','-r','--name-only',head,'docs/ops/cross-design-amendments'],text=True).splitlines()
rows=[]
def canon(v):
    if v is None:return 'null'
    if v is True:return 'true'
    if v is False:return 'false'
    if isinstance(v,str):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
    if isinstance(v,(int,float)):return str(v).lower()
    if isinstance(v,list):return '['+','.join(canon(x) for x in v)+']'
    if isinstance(v,dict):return '{'+','.join(json.dumps(k,separators=(',',':'))+':'+canon(v[k]) for k in sorted(v))+'}'
outdir=pathlib.Path(tempfile.gettempdir())/'cdx-r1-review'/'validators'
outdir.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory() as td:
  for path in sorted(files):
    blob=subprocess.check_output(['git','show',f'{head}:{path}'])
    pyblocks=re.findall(rb'^```python\n(.*?)^```\n?',blob,re.M|re.S)
    jsonblocks=re.findall(rb'^```json\n(.*?)^```\n?',blob,re.M|re.S)
    py=pyblocks[0]
    compile(py,path+'#embedded','exec')
    fn=pathlib.Path(td)/(pathlib.Path(path).stem+'.py');fn.write_bytes(py)
    (outdir/(pathlib.Path(path).stem+'.py')).write_bytes(py)
    r=subprocess.run(['python',str(fn)],capture_output=True)
    actual=r.stdout.rstrip(b'\r\n').decode();expected=jsonblocks[-1].rstrip(b'\r\n').decode()
    semantic=json.loads(actual)==json.loads(expected)
    bytecanonical=canon(json.loads(actual)).encode()==canon(json.loads(expected)).encode()
    rows.append((pathlib.Path(path).stem,len(pyblocks),len(jsonblocks),hashlib.sha256(py).hexdigest(),r.returncode,json.loads(actual)['verdict'] if r.returncode==0 else 'NOEXEC',semantic,bytecanonical))
for x in rows:print('|'.join(map(str,x)))
print('COUNTS files=%d python1=%d json2=%d rc0pass=%d semantic=%d canonbytes=%d'%(len(rows),sum(x[1]==1 for x in rows),sum(x[2]==2 for x in rows),sum(x[4]==0 and x[5]=='PASS' for x in rows),sum(x[6] for x in rows),sum(x[7] for x in rows)))
print('validatorEvidenceDigest',hashlib.sha256('\n'.join('|'.join(map(str,x)) for x in rows).encode()).hexdigest())
PY
```

## Appendix B — adversarial probe harness re-executable

Prasyarat: extracted validators berada di `%TEMP%/cdx-r1-review/validators` dengan nama file stem amendment; appendix A menyimpan byte yang sama di lokasi itu. Probe ini sengaja memakai validator lane untuk menunjukkan input domain-invalid yang diterima atau input domain-valid yang ditolak.

```bash
python - <<'PY'
import pathlib,tempfile,importlib.util,contextlib,io,copy,json,hashlib
base=pathlib.Path(tempfile.gettempdir())/'cdx-r1-review'/'validators'
mods={}
for f in sorted(base.glob('*.py')):
    spec=importlib.util.spec_from_file_location(f.stem,f)
    m=importlib.util.module_from_spec(spec)
    with contextlib.redirect_stdout(io.StringIO()): spec.loader.exec_module(m)
    mods[f.stem]=m

def reout(m,x):
    x=copy.deepcopy(x)
    x['outputDigest']=m.sha(m.canon({k:v for k,v in x.items() if k!='outputDigest'}))
    return x
probes=[]
m=mods['dep-tax-01-environment-taxonomy-mapping-v1-2026-12'];x=copy.deepcopy(m.P)
x['canonicalEnvironment']='fixture';x['dataClass']='synthetic';x=reout(m,x)
probes.append(('PROBE-TAX-WS04-TUPLE','expected_nonpass_because_rehearsal-evidence_must_be_rehearsal+production-copy',m.valid(x),x['canonicalEnvironment'],x['dataClass'],x['artifactPurpose']))
m=mods['dep-adv17-01-report-constraint-proof-v1-2026-12'];x=copy.deepcopy(m.P)
ast=bytes.fromhex(x['closedAstCanonicalHex']);ast2=b' '+ast
x['closedAstCanonicalHex']=ast2.hex();x['closedAstDigest']=m.sha(ast2.decode());fb=chr(10).join(['report-constraint-filter/v1',x['endpointId'],x['closedAstDigest']])+chr(10);x['filterDigest']=m.sha(fb);x=reout(m,x)
probes.append(('PROBE-ADV17-NONCANONICAL-WS','expected_nonpass_because_ast_bytes_have_insignificant_whitespace',m.valid(x),x['closedAstCanonicalHex'][:8],len(ast2)))
astobj=json.loads(bytes.fromhex(m.P['closedAstCanonicalHex']).decode());astobj['children'][0]['field']='unwhitelisted_field'
ab=m.canon(astobj).encode();x=copy.deepcopy(m.P);x['closedAstCanonicalHex']=ab.hex();x['closedAstDigest']=m.sha(ab.decode());fb=chr(10).join(['report-constraint-filter/v1',x['endpointId'],x['closedAstDigest']])+chr(10);x['filterDigest']=m.sha(fb);x=reout(m,x)
probes.append(('PROBE-ADV17-UNWHITELISTED-FIELD','expected_nonpass_because_endpoint_whitelist_absent',m.valid(x),astobj['children'][0]['field']))
m=mods['dep-adv1314-01-copyforward-control-export-predrop-digest-v1-2026-12'];x=copy.deepcopy(m.P)
x['preDropEventDigests']=[x['preDropEventDigests'][0]]+x['preDropEventDigests'];x['eventCount']='4';body='\n'.join(['cf-session-control-plane-predrop/v1',x['sessionId'],x['eventCount']]+x['preDropEventDigests'])+'\n';x['combinedControlPlaneDigest']=m.sha(body);x=reout(m,x)
probes.append(('PROBE-ADV1314-DUPLICATE-MULTIPLICITY','expected_pass_or_domain_error_not_schema_unique_reject; exact repeated events may duplicate digest',m.valid(x),len(x['preDropEventDigests']),x['eventCount']))
m=mods['dep-adv19-01-copyforward-movement-ordering-proof-v1-2026-12'];x=copy.deepcopy(m.P)
x['inputRefs']=[];x=reout(m,x)
probes.append(('PROBE-ADV19-MISSING-COMPANION-REFS','expected_nonpass_because_missing_companion_rows_must_fail_closed',m.valid(x),len(x['inputRefs'])))
m=mods['dep-adv12-01-movement-cost-reconstruction-proof-v1-2026-12'];x=copy.deepcopy(m.P)
x['orderedInputMovementIds']=['1','2'];x['inputRowEvidenceDigests']=x['inputRowEvidenceDigests'][:2]
rows=chr(10).join(a+':'+b for a,b in zip(x['orderedInputMovementIds'],x['inputRowEvidenceDigests']))+chr(10);x['rowsDigest']=m.sha(rows);x['reconstructionEvidenceHash']=m.sha(m.canon({k:v for k,v in x.items() if k not in ('reconstructionEvidenceHash','outputDigest')}));x=reout(m,x)
probes.append(('PROBE-ADV12-TARGET-MOVEMENT-OMITTED','expected_nonpass_because_target_movement_not_in_replay_inputs',m.valid(x),x['movementId'],','.join(x['orderedInputMovementIds'])))
for p in probes: print(json.dumps(p,separators=(',',':')))
print('probe_output_digest',hashlib.sha256('\n'.join(json.dumps(p,separators=(',',':')) for p in probes).encode()).hexdigest())
PY
```

Observed terminal digest: `probe_output_digest c5d24e79cfc49c44bc5d596926dd7a739f4312a5fefb94b2193f9ef633c63431`.

## Appendix C — closure digest independent harness re-executable

```bash
python - <<'PY'
import subprocess,re,json,hashlib
head='af9490476bf0ff28c80fed2fef433bff49b0602d';path='docs/ops/artifact-cas-retention-contract-2026-12.md'
blob=subprocess.check_output(['git','show',f'{head}:{path}'])
m=re.search(rb'^#### G\. Embedded canonical pre-dispatch golden object.*?^```json\n(.*?)^```\n?',blob,re.M|re.S)
o=json.loads(m.group(1))
deps=sorted(o['dependencies'],key=lambda x:x['dependencyId'].encode())
def rec(d):
    return (d['dependencyId']+'\n'+d['status']+'\n'+','.join(sorted(d['directDependencyIds']))+'\n'+','.join(sorted(d['transitiveDependencyIds']))+'\n').encode()
H=b'artifact-cas-dependency-closure/v1\n';rs=[rec(d) for d in deps];C=H+b''.join(rs)
print('embeddedDigest',o['transitiveClosureDigest'])
print('recomputedDigest',hashlib.sha256(C).hexdigest())
print('match',hashlib.sha256(C).hexdigest()==o['transitiveClosureDigest'],'len',len(C),'headerLen',len(H),'headerSha256',hashlib.sha256(H).hexdigest())
muts=[('ND-DIG-BLANK-001',H+b'\n'+b''.join(rs),734),('ND-DIG-NOFINALNL-001',C[:-1],732),('ND-DIG-CRLF-001',C.replace(b'\n',b'\r\n'),794),('ND-DIG-ORDER-001',H+rs[1]+rs[0]+b''.join(rs[2:]),733)]
for n,x,l in muts:print(n,hashlib.sha256(x).hexdigest(),len(x),len(x)==l)
print('inputContainsTransitiveClosureDigest',b'transitiveClosureDigest' in C,'inputContainsEmbeddedJson',m.group(1) in C,'recordCount',len(rs),'lines',C.count(b'\n'))
print('closureEvidenceDigest',hashlib.sha256(('\n'.join([o['transitiveClosureDigest'],hashlib.sha256(C).hexdigest(),str(len(C))]+[n+'='+hashlib.sha256(x).hexdigest() for n,x,l in muts])).encode()).hexdigest())
PY
```

## Kondisi minimum untuk READY-INTEGRATE pada round berikutnya

1. CDX-R1-01..CDX-R1-09 diperbaiki pada amendment round berikutnya dengan schema/validator/vector yang benar-benar machine-enforceable.
2. Strict extraction test memakai canonicalizer normatif yang sama dengan kontrak, bukan canonicalizer toleran implisit.
3. Untuk setiap domain claim, validator harus membuktikan relasi ke typed artifact/input refs atau dokumen harus menurunkan klaim secara eksplisit menjadi schema self-consistency saja.
4. Setiap negative yang disebut dalam prose harus executable dan benar-benar gagal untuk alasan yang benar; negative count tidak boleh self-asserted.
5. Propagation contract harus direcompute ulang setelah perubahan object bytes, dengan closure digest, G1 table, dan G2 transcript yang konsisten.
