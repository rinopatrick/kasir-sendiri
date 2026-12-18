# Independent review trust/custody remediation R3 — 2026-12

Tanggal: 2026-12
Lane review: `x/review-trust-custody-remediation-r3`
Status: **independent adversarial contract review, docs-only, read-only terhadap kontrak; bukan implementation authorization, bukan owner decision/ratification, bukan production signing/sealing/GO**

## 0. Verdict exact

**NEEDS-CHANGES**

Remediation R3 adalah perbaikan besar dan bukan checklist kosong: identity root digest benar-benar dipisahkan dari hash signed container, canonical JSON jauh lebih byte-exact, signature v2 memakai protected metadata digest dalam preimage, owner-decision closure memakai nama field R4 yang benar, chain-head/fork/rollback mulai dimodelkan, replication floor dan failure ordering diperluas, dan R2-B10 diakui jujur sebagai blocked executable dependency. Golden vector shape/canonicalization yang dapat direcompute cocok.

Namun patch belum layak diintegrasikan sebagai final machine-exact contract amendment. Beberapa klaim “closed at contract level” masih overclaim karena schema v2 tidak lengkap/self-contained, key-copy lifecycle masih memakai oracle prose, owner/witness binding tidak punya artifact schema yang cukup untuk diverifikasi, incarnation/chain-head tidak terikat pada lineage upstream, secret-scan coverage closure tidak dapat dikonstruksi dari shape yang ada, replication evidence replayable/stale, failure/applicability matrix masih kontradiktif, dan interaksi registry upstream `.v1` vs amendment `.v2` belum diberi disposition exact.

Verdict ini tidak menyatakan implementation gagal; implementation memang belum dibuka. Verdict ini menyatakan tiga-file contract patch belum siap menjadi authoritative integrated amendment.

## 1. Evidence basis exact

### 1.1 Range dan scope evidence utama

Semantic evidence kontrak dibaca dari Git objects, bukan main worktree dan bukan semantic working tree. Working tree hanya dipakai untuk menulis file review ini.

| Item | Exact object/value |
|---|---|
| base commit | `5b72bc832215979981ffa2c397d816dde3347f85` |
| head remediation commit | `212233fb528306bcee6901ba6c043579c9fe5438` |
| branch evidence | `x/plan-trust-custody-remediation-r3` |
| exact two-dot range | `5b72bc832215979981ffa2c397d816dde3347f85..212233fb528306bcee6901ba6c043579c9fe5438` |
| verified diff stat | `692 insertions`, `133 deletions`, exactly 3 files |

Diff stat dan file set cocok dengan klaim lane.

### 1.2 Blob hashes evidence utama

| Alias | Path | Base blob | Head blob |
|---|---|---|---|
| RB-BASE/RB | `docs/ops/signing-trust-custody-runbook-2026-12.md` | `b8ee8bf45a4c40f91513afab486d889940f0f14f` | `08146e70b15b8abcc2c5f0b797465d17fab8c06c` |
| R1-BASE/R1 | `docs/reviews/signing-trust-custody-r1-2026-12.md` | `903ccfdd615ef421eee358aff279c6463131781c` | `445333464651d6926a7084a2868f40d33bd23f1f` |
| LP-BASE/LP | `lane-prompts/post-migration/25-signing-trust-custody.md` | `48554ffa097f34079dc7bf44b1a1ae82291f65eb` | `99d11fdca68f2ddce9546e1c6d368a08f29d7129` |

Canonical audit input di-resolve dari tree `integrate/keeper`; nama guessed `signing-trust-custody-adversarial-r1-2026-12.md` tidak ada. Nama exact yang ada:

| Alias | Ref/path | Blob |
|---|---|---|
| AUDIT-R2 | `integrate/keeper:docs/reviews/signing-trust-custody-crypto-adversarial-r2-2026-12.md` | `5ee1833df82b011ff42ced86c2dbc4638ca786a4` |

### 1.3 Upstream interaction evidence

Saat review, local `integrate/keeper` adalah `6eed57040230ba673a2a8e87a3e508f3a5115d1b`; `origin/integrate/keeper` adalah `e268e2f24ee7a39b878194ff2e1d3222834b4ab7`; origin adalah ancestor local. Blob upstream berikut identik pada keduanya:

| Alias | Path | Blob |
|---|---|---|
| R4REG | `docs/ops/cross-design-artifact-registry-v1-2026-12.md` | `8fe5cccc579f5aa345c56c8f8a61d8f9a875d4f2` |
| R4REV | `docs/reviews/ws03-r4-independent-review-2026-12.md` | `91d34d3cc373f1a7447042cac81bdaa30ce8eef3` |
| WS04 | `docs/ops/ws04-production-copy-rehearsal-design-2026-12.md` | `d4c21d7ca182ac381c5bd5bb3b5d1d758fb3d2ab` |
| WS04R2REV | `docs/reviews/ws04-remediation-r2-independent-review-2026-12.md` | `517eba0750989c465093c7481aef42723137bc97` |
| CAS | `docs/ops/artifact-cas-retention-contract-2026-12.md` | `0209777bb369dd2a7fbe012eacece7f159d4bf76` |
| CASR2REV | `docs/reviews/artifact-cas-remediation-r2-independent-review-2026-12.md` | `b274e6cbf20cd462da3872f336683471ceaf74b9` |
| OWNER-R4 | `docs/reviews/owner-packet-r4-2026-12.md` | `11c4743722034ff0a89a5b023e7b3aacc0ac14ea` |
| ROUND5 | `docs/reviews/adversarial-review-2026-12-round5.md` | `641f63873d7b787ff69471097e9086d6ca2b0c47` |

Upstream objects hanya dipakai untuk focus-area interaction. Mereka tidak menggantikan exact range evidence untuk menilai isi patch.

### 1.4 Verification method dan batas

- Tidak ada `npm run verify` penuh, sesuai batas dispatch.
- Klaim verify lane dibaca sebagai klaim dokumen, bukan independent rerun.
- Recompute independent dilakukan untuk vector yang byte-nya tersedia di RB.
- Probe executable surface pada head remediation untuk referensi `XG25` tidak menemukan match pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; ini mendukung klaim blocked R2-B10, bukan membuka implementation review.
- Referensi file berbentuk `docs/...`, `lane-prompts/...`, `src/...`, `scripts/...`, `tests/...`, `package*.json` yang tercetak sebagai code span pada tiga file head di-resolve terhadap tree head; tidak ditemukan dead file reference dalam set itu.

Notasi baris di bawah mengacu head blob RB/R1/LP, misalnya `(RB:L1257-L1274)`; untuk alias upstream seperti R4REG, nomor baris mengacu blob upstream yang dinamai.

## 2. Independent recompute results

Bagian ini penting karena memisahkan defect kontrak dari kesalahan arithmetic vector.

| Vector | Published | Independent recompute | Result |
|---|---:|---:|---|
| unsigned canonical bytes length | 1671 | 1671 | cocok |
| root digest | `b81f04206d4dcea8a1f68745157b55f69a73c19572145992a3fdb7a3db0d83cc` | same | cocok |
| protected metadata digest | `ad10d906105473cd8cf2a5019e2671e29dac7e5f8cc31b030746a2f6568c3c09` | same | cocok |
| signed serialized bytes length | 2466 | 2466 | cocok |
| signed serialized diagnostic sha256 | `b738a4f44a5d22b84fada6c04cf3eae52a8cbc63c0957f3db93cc7eaec49f989` | same | cocok |
| UTF-16 key-order vector sha256/length | `390a3f093feecd36cfb33c393a9b540fbd97f96c291e46130247fc3e130f6e31` / 24 | same | cocok |
| escape-control vector sha256/length | `367bf19d010b769716772f2ccd14898ec6678072510eebff52bd983656a33054` / 41 | same | cocok |

Tidak ada klaim Ed25519 verification: fixture `signatureBase64` memang nol shape-only dan dokumen benar menyatakan ia tidak valid secara kriptografi `(RB:L1276-L1288)`.

## 3. Blockers bernomor

### R3-B01 — Schema/canonicalization v2 belum total dan tidak self-contained; implementer independen masih harus menebak

**Severity:** critical untuk machine-exact closure R2-B01/R2-B02.

Bukti exact:

1. Shape v2 tidak diberikan sebagai satu replacement root/nested shape yang complete. §5.2A masih mencetak root shapes `.v2` tanpa `incarnationId`, `branchSequence`, chain-head assertions, replication quorums, atau `secretScan` report `(RB:L474-L573)`, sedangkan §5.2C hanya menyebut “perubahan minimum” textual `(RB:L1244-L1252)`. Merge-by-delta sebagian dapat disimpulkan, tetapi machine contract yang mengklaim exact tidak boleh bergantung pada inferensi editorial.
2. `custodyCopy` v2 memakai tipe `storageClass` yang tidak didefinisikan: `storageClass:storageClass` `(RB:L1186-L1200)`. Enum yang ada bernama `keyCopyStorageClass`, sedangkan `storageClass` pada type notation hanya dibahas sebagai semantic bounded string, bukan type alias closed `(RB:L220)`.
3. Array order dinyatakan signifikan `(RB:L184)`, dan v1 mempunyai ordering generation rules `(RB:L705-L715)`. Namun tidak ada ordering rule untuk array v2 baru: `chainHeadCheckpoint.heads[]` `(RB:L1209-L1214)`, `verificationReport.custodyChainHeads[]`, `verificationReport.replicationQuorums[]` `(RB:L1251)`, dan `replicationQuorum.copies[]` `(RB:L1232-L1238)`. Dua producer dapat memilih order berbeda untuk logical set yang sama dan menghasilkan canonical bytes/digest berbeda.
4. Budget tidak unambiguous. §5.2 memberi budget generic nesting 16, key 256 byte, max 1024 direct children, max 1 MiB “kecuali schema eksplisit lain” `(RB:L142)`. §5.2A tetap mencetak budget exact v1 yang lebih ketat: breadth 500, nodes 10000, string 2048 byte, serialized 65536 byte `(RB:L184)`. §5.2C tidak menyatakan budget v2 mana yang menggantikan, mempertahankan, atau mengkomposisikan keduanya. Karena schema v2 mengizinkan arrays besar bertingkat, misalnya transcript 500 steps dan 64 evidence refs per step, strict v1 node/byte budget dapat menolak object yang schema v2 izinkan; sebaliknya bila budget v1 tidak berlaku, implementer lain dapat menerima object hingga 1 MiB.
5. Type/nullability registry tersebar di tiga lapisan: shared v1 shapes, v2 replacement fragments, dan semantic summaries. Bahkan bila precedence umum jelas, shape complete tidak dapat diextract tanpa judgement.

**Mengapa blocker:** R2-B01/R2-B02 menuntut canonical digest/serialization yang dapat direproduksi dua implementer independen. Undefined type, array order yang hilang, dan budget acceptance yang ambigu adalah divergence byte-level langsung. Ini bukan sekadar editorial cleanup.

**Koreksi wajib:** buat satu source-of-truth v2 shape registry lengkap untuk semua root dan nested object final; definisikan `storageClass` atau ubah ke `keyCopyStorageClass`; beri ordering rule untuk setiap array v2; nyatakan satu budget profile v2 exact beserta interaction dengan field cardinality; tambahkan boundary vectors untuk budget acceptance/rejection. Setelah itu regenerate golden vectors dari shape final.

### R3-B02 — Key-copy lifecycle belum machine-checkable; transition matrix masih prose-oracle dan tidak total

**Severity:** critical untuk R2-B05/R2-B06.

Matrix §5.2C.7 adalah kemajuan, tetapi belum executable state machine:

1. Rows memakai pseudo-state/broad quantifier seperti `initial`, `nonterminal`, dan “nonterminal selain terminal” `(RB:L1338-L1350)`, bukan closed transition function atas enum state. Implementer tidak dapat menentukan semua pasangan `(state, ceremonyKind)` yang legal/illegal tanpa interpretasi.
2. Required evidence ditulis sebagai oracle prose: “inventory pass”, “window-open pass”, “residue scan pass”, “post-move verification pass”, “separation evidence valid”, “incident evidence dan owner/witness attestation valid” `(RB:L1340-L1350)`. Tidak ada registry `stepKind` closed, mapping ceremony→required steps, expected/observed digest semantics, artifact classes, atau proof predicate per frasa tersebut. `stepKind` tetap `str(120)` bebas pada shape dasar `(RB:L334-L341)`.
3. `createdByTranscriptDigest` hanya dipetakan ke ceremony kind `(RB:L1336)`, bukan ke exact transcript step/artifact evidence. Digest transcript sah dapat berisi ceremony benar tetapi bukti window/residue/inventory salah.
4. Ordering open/close diserahkan ke “verifier membaca transcript chain” `(RB:L1365)` tanpa exact pairing rule: bagaimana open/close dipasangkan, apa yang terjadi pada overlapping windows, apakah close terakhir wajib setelah open, bagaimana membedakan copy yang belum pernah dibuka dari copy yang close digest-nya hilang.
5. Width identity tidak konsisten: `subject.signing-key.copyLabel` `str(160)` `(RB:L298-L304)` tetapi v2 `custodyCopy.copyLabel` `str(120)` `(RB:L1186-L1188)`. Label valid panjang 121–160 pada subject tidak dapat direpresentasikan pada custody copy.
6. `separationAssertionDigest` pada v2 nullable, tetapi matrix tidak mendefinisikan evidence schema/independence proof yang cukup; `separated-copy` production hanya menolak same custodian/location/storage class “tanpa separation assertion independent” `(RB:L1367)` tanpa mendefinisikan independence artifact.

**Mengapa blocker:** lane sendiri mengakui ambiguity ini, lalu mengklaim closure melalui matrix. Matrix memang memperbaiki nullability besar, tetapi tidak menutup machine semantics. Verifier independen tetap harus memutuskan apa artinya “pass/valid”.

**Koreksi wajib:** tulis transition function total `(state, ceremonyKind) -> next-state | reject`; registry closed `stepKind` dan expected evidence per ceremony; exact pairing/ordering open-close; per-state nullability/forbidden fields termasuk `transportMediumDestructionDigest`; normalization copyLabel width; schema/digest binding untuk inventory, residue scan, separation assertion, incident attestation, dan post-move verification.

### R3-B03 — Owner-decision anti-forge/anti-replay belum mempunyai witness/attestation binding yang dapat diverifikasi machine

**Severity:** critical untuk R2-B04.

Bagian extraction memang kuat: closure extract memakai field R4 exact, scope/time matrix lebih machine-readable, replay/missing/invalid dibedakan `(RB:L1095-L1138, RB:L1305-L1318)`. Namun anti-forge belum closed:

1. Validity condition mengatakan witness transcript harus “digest-bind dokumen final plus closure extract” `(RB:L1310,L1315)`, tetapi contract tidak mendefinisikan mekanisme exact digest-bind itu. `witnessTranscriptRef` hanya `{transcriptId, transcriptDigest}` `(RB:L439-L442)`; ia tidak memuat document digest, closure extract digest, ratifier binding, atau attestation artifact digest.
2. `witness.attestationArtifactRef` hanya generic `digestRef` `(RB:L360-L365)`. Tidak ada schema untuk physical/electronic signoff artifact, field apa yang harus memuat decision/closure digest, bagaimana witness identity dibuktikan, atau bagaimana verifier membedakan attestation yang benar dari file arbitrary ber-digest valid.
3. Tidak ada closed `stepKind`/evidence predicate untuk owner-decision witness ceremony. Satu-satunya step exact baru adalah `xg25-signature-binding` untuk signature `(RB:L1272)`, bukan owner-decision binding.
4. Machine scope fields dinyatakan “harus diratifikasi dalam transcript witness dan tidak boleh melampaui text” `(RB:L1137)`, tetapi transcript schema tidak mempunyai field/proof object yang memetakan owner text ke machine scope extraction. Ini tetap prose assertion.
5. Normalisasi `blockingExceptions` tidak sepenuhnya clean: semua common fields diminta byte/value equal, tetapi union closure `"NONE"|array` dinormalisasi ke enum `NONE|PRESENT` `(RB:L1310)`. Maksud dapat ditebak, tetapi rule tidak menyatakan bahwa equality dilakukan setelah normalization canonical; implementer strict dapat membaca kontradiksi.

**Mengapa blocker:** threat model audit menuntut cryptographic owner approval atau externally anchored physical/genesis witness. Physical truth memang residual trust, tetapi evidence representation-nya harus machine-exact. Saat ini verifier hanya tahu ada transcript/artifact digest; tidak tahu artifact itu memang mengikat decision final/closure/scope.

**Koreksi wajib:** definisikan schema versioned `ownerDecisionWitnessAttestation` atau perluas `witnessTranscriptRef`/transcript witness dengan exact digest fields untuk decision document, closure extract, machine scope extraction, chosen option, ratifier, validity window, witness identity assertion, dan attestation method. Tambahkan closed step registry dan golden positive/replay/missing/invalid vectors. Nyatakan normalization ordering untuk semua field union.

### R3-B04 — Incarnation/branch/chain-head belum terikat pada lineage upstream; rollback/truncation resistance masih incomplete

**Severity:** critical untuk R2-B05 dan focus trusted-fingerprint/head invariant.

1. Lineage dinyatakan sebagai `(installationId,databaseInstanceId,snapshotId,incarnationId)` `(RB:L1322)`, tetapi root artifact object/report/catalog/transcript hanya menambah `incarnationId` dan `branchSequence` `(RB:L1248-L1251)`; tidak ada `databaseInstanceId`, `snapshotId`, atau digest binding ke upstream snapshot/branch object. Verifier Lane-25 tidak dapat membuktikan incarnation yang diklaim memang milik lineage upstream yang diverifikasi.
2. Scope sequence tidak konsisten. Catalog sequence hanya “naik tepat satu dari published catalog sebelumnya” `(RB:L1544)`; transcript ledger tetap `(installationId,environment)` `(RB:L1609)`; artifact ledger tetap per installation/environment/artifact family `(RB:L1625)`. Chain-head assertion memakai `(installationId,environment,incarnationId,branchSequence)` `(RB:L1216-L1224)`. Kontrak tidak menyatakan apakah sequence reset per incarnation/branch, berlanjut lintas branch, atau bagaimana compare heads pada lineage berbeda.
3. Checkpoint adalah small canonical JSON non-root dan tidak membawa signature `(RB:L1209-L1214,L1242)`. Ini tidak otomatis salah karena authority dapat berasal dari custody eksternal, tetapi contract hanya menyatakan authority “dibuktikan dalam transcript/evidence” tanpa schema proof. `sourceClass` pada assertion adalah self-label dan `sourceRef` hanya digest checkpoint `(RB:L1330)`; digest membuktikan bytes, bukan write-protected/offsite custody atau independent read path.
4. Current/historical behavior lebih baik daripada v1, tetapi exact proof prefix untuk historical mode belum schema-bound: tidak ada field yang menyimpan chain range/proof atau digest artifact yang membuktikan presented prefix sampai external head `(RB:L1332)`.
5. Karena ordering `heads[]`/assertion arrays belum exact (R3-B01), fingerprint/head comparison juga belum sepenuhnya deterministic.

**Mengapa blocker:** rollback/truncation resistance hanya sekuat binding antara chain yang diverifikasi dan external independent head. Sekarang attacker yang dapat mempengaruhi evidence root dapat menyodorkan incarnation/branch atau checkpoint narrative baru; contract belum punya machine binding untuk menolaknya sebagai lineage mismatch.

**Koreksi wajib:** tambahkan lineage fields/digest refs yang exact atau amend boundary contract dengan adapter object versioned; tentukan sequence scope/reset/continuation per incarnation/branch; schema-kan external checkpoint custody attestation dan independent read evidence; definisikan prefix proof/range object untuk historical verification; tambahkan golden rollback/truncation/fork/current/historical vectors.

### R3-B05 — Secret-scan coverage closure tidak dapat dikonstruksi dari object shapes; final-report scan boundary masih undefined

**Severity:** critical untuk R2-B07.

Coverage algorithm terlihat precise, tetapi input representation tidak cukup:

1. Required refs diproyeksikan hanya dari object yang valid sebagai `digestRef`/`evidenceRef` atau `artifactObject` `(RB:L1379-L1384)`. Namun verification report input penting tidak disimpan dalam bentuk itu: `catalogSnapshotRef` hanya `{catalogSequence,catalogDigest}` `(RB:L444-L447)` dan `witnessTranscriptRef` hanya `{transcriptId,transcriptDigest}` `(RB:L439-L442)`. Keduanya tidak punya `contentId`/`byteSize`, sehingga tidak dapat diproyeksikan ke `{contentId,digest,byteSize}` exact yang diminta coverage closure.
2. §5.2C.8 mewajibkan report scan memasukkan “catalog/transcript/event/checkpoint/closure-extract/native artifact/verifier-log/negative-drill evidence refs yang menjadi input verification” `(RB:L1383)`, tetapi tidak semua input tersebut mempunyai digestRef/evidenceRef typed di report. Closure set yang sama tidak dapat dihitung dua implementer dari report bytes saja.
3. `scannerImplementationDigest` dan `ruleSetDigest` hanya `hex64` `(RB:L1140-L1147)`. Jika scanner/ruleset adalah evidence inputs, tidak ada `contentId`, byte size, schema ref, atau locator-independent artifact ref. Jika sengaja dikecualikan, exclusion exact tidak tertulis.
4. “Final report tidak boleh self-certify bersih; consumer intake atau scan attestation berikutnya memindai final report” `(RB:L1386)` adalah arah benar, tetapi tidak ada schema/oracle untuk scan attestation berikutnya maupun proof consumer intake. Dengan demikian tidak ada artifact machine-checkable yang menutup recursive final-report boundary.
5. Recursive depth/expanded-byte limits dan opaque binary treatment benar `(RB:L1390-L1397)`, tetapi controls/canary hanya evidenceRef generic; belum ada exact canary artifact contract untuk membuktikan positive/negative control benar-benar dijalankan terhadap scanner/ruleset yang sama.

**Mengapa blocker:** closure coverage adalah claim pusat remediasi. Jika required set tidak dapat dibangun dari schema, coverage digest hanya self-consistency token, bukan proof cakupan.

**Koreksi wajib:** ubah catalog/transcript/event/checkpoint/closure refs menjadi typed digestRef/evidenceRef atau definisikan projection registry untuk setiap non-digestRef field; nyatakan inclusion/exclusion scanner implementation dan ruleset; buat schema scan attestation final-report/consumer-intake; tambahkan golden closure vector dengan missing/extra/ref-order cases.

### R3-B06 — Replication quorum/degraded floor belum freshness-safe atau state-exact; bukti copy dapat direplay

**Severity:** critical untuk R2-B08 dan ND-35/ND-38..40.

Floor dua independent copies dan DEGRADED fail-closed adalah benar `(RB:L1399-L1407)`, tetapi evidence object belum cukup:

1. `replicaVerification` dan `replicationQuorum` tidak punya `verifiedAtUtcMicros`/`evaluatedAtUtcMicros` atau freshness window `(RB:L1226-L1239)`. `verification` juga tidak punya timestamp `(RB:L376-L383)`. Report time dapat dibatasi, tetapi tidak ada bukti bahwa copy verification terjadi dalam window verification tersebut.
2. `degradedSinceUtcMicros` dan `repairRequiredByUtcMicros` nullable tanpa state-dependent nullability/invariant `(RB:L1232-L1238)`. Tidak tertulis kapan wajib null/non-null untuk `AVAILABLE`, `DEGRADED`, `UNAVAILABLE`, atau `UNKNOWN`.
3. `repairRequiredBy` “memakai `restoreWindowMinutes` owner-chosen dari XG-23” `(RB:L1407)`, tetapi shape tidak memuat `restoreWindowMinutes`, decision ref, atau formula exact `degradedSince + window`. Owner policy digest-bound disebut, namun machine extraction dari XG-23 tidak didefinisikan.
4. `writeQuorum` divalidasi numerically tetapi tidak dihubungkan dengan write outcome, write witness, publish failure matrix, atau CAS object evidence. Ia ada sebagai angka tanpa operational predicate.
5. Independence adalah label `replicaDomain`/`independenceClass`; tidak ada evidence schema yang membuktikan domain berbeda atau policy exception. Sebagian physical truth memang residual, tetapi representation buktinya belum exact.
6. Upstream CAS yang diimpor sebagai floor sendiri masih berstatus independent review NEEDS-CHANGES; CAS R2 review menyatakan replication/composite availability belum typed/closed dan aggregate availability belum deterministic. Mengimpor floor tanpa reconciliation tidak menutup gap.

**Mengapa blocker:** ND replication drill hanya berarti bila quorum report membuktikan verification fresh, independent, state-consistent, dan terikat policy restore window. Shape sekarang dapat me-replay pass lama sebagai pass current.

**Koreksi wajib:** tambahkan verification/evaluation timestamps, max-age/freshness proof, state-nullability matrix, exact restore-window extraction/formula, write-quorum outcome binding, independence evidence schema, dan reconciled CAS dependency/disposition. Tambahkan golden ND-35/38/39/40 vectors dengan stale, degraded, zero-copy, same-domain, repair-expired, dan recovered cases.

### R3-B07 — Failure-code/applicability/precedence masih kontradiktif dan “golden multi-defect vectors” bukan vectors executable

**Severity:** major-to-critical untuk R2-B09.

1. Matrix menyatakan `not-applicable` tidak boleh untuk “evidence production/rehearsal trust-critical” `(RB:L1427)`, tetapi cascade rule mewajibkan downstream menjadi `not-applicable` dengan proof `cascade/schema-invalid` bila canonical schema fail `(RB:L1477)`. Evidence trust-critical yang schema-invalid adalah kasus utama; dua rule bertabrakan tanpa exception exact.
2. Failure-code union tersebar: v1 registry `(RB:L649-L679)` “ditambah” enam code `(RB:L1411-L1420)`, tetapi tidak ada satu closed v2 registry block yang menyatakan union authoritative dan compatibility. Ini dapat dimerger manusia, tetapi belum satu machine registry.
3. Per-check precedence adalah improvement nyata `(RB:L1454-L1475)`, tetapi defect predicates untuk overlapping codes tidak didefinisikan. Contoh `ARTIFACT_CONTENT_MISMATCH` versus `DIGEST_MISMATCH` `(RB:L1458)` atau beberapa chain codes dapat overlap; ordering hanya membantu setelah classifier memutuskan defect mana yang ada.
4. “Golden multi-defect vectors minimum” hanya empat scenario prose dengan expected ordering `(RB:L1477-L1479)`; tidak ada input canonical bytes, object fixtures, digest values, signed/unsigned variants, atau expected serialized report. Pada standar dokumen ini sendiri, itu test specification, bukan golden vector.
5. `failureReasons` v1 didefinisikan sebagai first occurrence dalam `checks[]` `(RB:L679)`, sedangkan v2 sebagai canonical check order `(RB:L1477)`. Karena `checks[]` wajib canonical order, hasilnya mungkin sama, tetapi kontrak tidak menyatakan equivalence/replacement exact.

**Mengapa blocker:** deterministic failure ordering adalah salah satu closure utama. Applicability contradiction dan non-executable vectors berarti implementasi masih dapat berbeda pada kasus multi-defect yang justru menjadi tujuan amendment.

**Koreksi wajib:** tulis union registry v2 tertutup; exception cascade exact dalam applicability matrix; defect predicate per code; replacement rule `failureReasons`; publish vector executable lengkap (input bytes plus expected output) untuk semua multi-defect minimum.

### R3-B08 — Interaksi upstream registry/WS-04/CAS belum diberi precedence exact; amendment v2 akan membuat registry v1 stale tanpa consumer map baru

**Severity:** critical untuk integration coherence, meskipun bukan production authorization.

1. R4 registry candidate mendaftarkan XG-25 sebagai schema `.v1`, canonicalization `kasir-sendiri-canonical-json-sha256-v1`, domain labels `/v1`, dan preimage lama tanpa protected metadata digest `(R4REG:L287-L305)`.
2. Registry itu sendiri menyatakan invalidation bila trust remediation/artifact schema semantics berubah setelah candidate `(R4REG:L38-L44)`. Amendment R3 persis mengubah XG-25 ke `.v2`, canonicalization suite `xg25-v1`, signature preimage v2, dan root/nested shapes baru.
3. R3 hanya menyatakan umum bahwa family/kind dan integration downstream menunggu artifact registry/WS-03/R4 `(RB:L220,L1675-L1693)`. Itu honest tetapi tidak cukup sebagai consumer disposition: tidak ada mapping apakah row `.v1` registry ditolak, dianggap historical, diganti oleh `.v2`, atau tetap provisional.
4. R4 registry independent review sendiri NEEDS-CHANGES dan non-authoritative; WS-04 remediation R2 dan CAS remediation R2 juga NEEDS-CHANGES. Jadi upstream memang moving/unsettled. Hal itu memperkuat kebutuhan precedence/fail-closed exact, bukan menghapusnya.
5. Round-5 implementation findings menunjukkan backup/artifact integration executable masih terpisah dari evidence contract. R3 benar tidak mengklaim production integration, tetapi registry consumer Lane-28 memerlukan versioned artifact map sebelum dapat menilai family ini.

**Mengapa blocker:** READY-INTEGRATE berarti amendment dapat masuk tanpa menciptakan dua authoritative-looking schema generations. Saat ini registry v1 dan runbook v2 akan sama-sama terlihat oleh consumer; registry invalidation memang fail-closed, tetapi tidak ada refreshed registry amendment/disposition yang exact.

**Koreksi wajib:** setelah schema v2 stabilized, buat registry amendment yang mengganti/menandai historical rows XG-25 `.v1`, mendaftarkan `.v2`, canonicalization suite, domain labels, failure behavior, dependency order/retention sesuai koreksi R4, dan status upstream WS-04/CAS. Sampai itu ada, runbook harus memuat explicit consumer rule: row v1 registry non-authoritative/stale untuk XG-25 dan consumer fail-closed; jangan hanya “belum settled”.

## 4. Bagian yang benar dan harus dipertahankan

1. **Identity digest non-circular benar.** `stripForRootDigest` hanya menghilangkan root digest field dan `signature`, tanpa recursive stripping `(RB:L580-L596,L1253)`. Identity small canonical/non-Lane/native dibedakan exact `(RB:L145-L150)`. Signed serialized hash explicitly diagnostic-only. Vector recompute cocok (§2).
2. **Canonical JSON byte rules kuat.** UTF-16 code-unit key ordering, duplicate-preserving parser, exact escape table, integer-only numbers, JSONL newline framing, reject vectors, UTF-16 order vector, dan escape vector benar secara arithmetic `(RB:L136-L143,L1481-L1492)`.
3. **Signature v2 adalah perbaikan kriptografis nyata.** Preimage domain-separated memakai raw32 canonical payload hash plus raw32 protected metadata digest; protected metadata closed-field; signer identity/signing time/transcript ref tidak lagi metadata bebas `(RB:L1255-L1274)`. Ini arah yang benar, meskipun witness/ceremony binding masih blocker terpisah.
4. **Domain labels v2 dan final-signature posture benar.** Semua root family memakai `/v2` `(RB:L1504-L1532)`; final unsigned evidence invalid semua environment `(RB:L1253)`.
5. **Owner-decision extraction banyak benar.** Nama field closure extract cocok dengan owner packet R4, termasuk closure state/evidence completeness/blocking exceptions/time micros/scope fields `(RB:L1095-L1138)`. Time-window use per root type dan missing/replayed/invalid taxonomy adalah kemajuan nyata `(RB:L1313-L1318)`.
6. **Fork/rollback posture benar secara arah.** Tidak ada automatic winner; current-production requires presented/external equality; historical evidence tidak boleh menjadi production GO `(RB:L1330-L1332)`.
7. **Private-key representation boundary benar.** Private-key copy tidak dipalsukan sebagai content-bearing artifact; tidak ada private key bytes/hash; catalog copy metadata hanya non-secret `(RB:L681-L688,L1367)`.
8. **Replication security direction benar.** Minimum two independent copies, same-volume never independent, corrupt quarantine, full-hash repair, DEGRADED not steady-state valid, current production cannot pass degraded/unavailable `(RB:L1401-L1407)`.
9. **Failure-check architecture direction benar.** `replication-quorum` dimasukkan sebagai check critical ke-18; all applicable checks tetap dieksekusi; satu cascade suppressor; deterministic reporting adalah model yang benar `(RB:L1422-L1478)`.
10. **R2-B10 tidak di-fake-close.** §5.2C.12 dengan jujur menyatakan executable hard-gate dependency dan melarang production signing/sealing/GO sampai executable surface berubah `(RB:L1494-L1501)`. Probe independent tidak menemukan executable refs pada head, konsisten dengan klaim ini.
11. **No dead obvious file references.** Referensi path utama pada tiga file head resolve pada tree head; tidak ditemukan dead reference literal dalam scan mekanis.
12. **Patch scope honest.** Diff exact hanya tiga file dokumentasi/lane prompt; tidak ada implementation atau owner-gate smuggling dalam range.

## 5. Assessment per focus area wajib

| # | Focus area | Independent assessment |
|---:|---|---|
| 1 | root digest `stripForRootDigest` vs signed-container hash | **correct/closed at contract level**; vectors recompute cocok |
| 2 | signature v2 protected metadata/preimage | **partially closed**; cryptographic schema exact, ceremony/witness authority masih R3-B03 |
| 3 | owner-decision closure anti-replay/scope/time/witness | **not closed**; extraction kuat, witness binding R3-B03 |
| 4 | incarnation/branch/chain-head vs rollback/truncation/fork | **not closed**; lineage/sequence/checkpoint proof R3-B04 |
| 5 | key-copy lifecycle/nullability machine-exact | **not closed**; R3-B02 |
| 6 | trusted-fingerprint/head invariant | **partial**; fingerprint recompute/source classes improved, head proof incomplete R3-B04 |
| 7 | applicability matrix/cascade/precedence/deterministic failure ordering | **partial**; direction correct, contradiction/vectors R3-B07 |
| 8 | secret-scan coverage closure/recursive limits | **not closed**; limits correct, closure impossible R3-B05 |
| 9 | replication quorum/degraded floor ND-35/38..40 | **not closed**; floor direction correct, freshness/state/CAS gaps R3-B06 |
| 10 | blocked boundary R2-B10 exact vs overclaim/underclaim | **correct honest blocked**; neither overclaim nor fake closure |
| 11 | interaction R4 registry round-5/WS-04/CAS moving upstream | **not reconciled exact**; R3-B08 |
| 12 | internal contradictions/dead refs/false precision/checklist theater | **material residual**; R3-B01/B07 plus editorial defects in §6 |

## 6. Additional internal-consistency defects wajib dibersihkan

Ini tidak dihitung sebagai blocker independen karena supersession/precedence kadang dapat menyelamatkannya, tetapi semuanya harus diperbaiki saat rewrite agar contract tidak mengandalkan conflict-resolution prose:

1. Semantic summary transcript/artifact event masih menyatakan signature “bila policy mensyaratkan” `(RB:L1611,L1640)`, sementara final evidence v2 wajib signed `(RB:L1253,L1554,L1671)`.
2. Artifact event summary masih menyebut `incarnationId` required-nullable `(RB:L1629)`, sedangkan v2 artifact object required non-null plus branch `(RB:L1250)`.
3. Chain formula paragraph menyebut “Formula lain tidak valid untuk v1” dalam schema v2 `(RB:L1642)`; critical actions juga “closed enum v1” `(RB:L1646)`.
4. Shared invariant mengizinkan fixture `signerLabel` null `(RB:L470)`, tetapi v2 signature shape memakai `signerLabel:str(160)` non-null `(RB:L1177-L1184)`.
5. `pemPublicKey` text masih menyebut “Ed25519 v1 113 byte” `(RB:L171)` dalam contract v2; maksudnya format version, tetapi mudah disalahbaca sebagai schema generation.
6. §5.2A/§5.2B diberi label historical draft tetapi sudah berisi schemaVersion `.v2` dan domain `/v2`; ini memperlihatkan edit-in-place campuran. Rewrite final harus memisahkan historical v1 atau menjadikan satu v2 registry complete.
7. Root object shapes §5.2A tidak memuat v2 additions, sehingga dokumentasi secara fisik tidak self-contained walaupun §5.2C textual merge dapat ditebak.

## 7. Required correction order

Urutan ini wajib agar lane tidak membangun vector/implementation di atas schema yang masih bergerak:

1. **Stabilkan schema canonical v2 terlebih dahulu.** Perbaiki R3-B01: full shape registry, undefined types, ordering arrays, budget profile, stale/nullability contradictions. Jangan menambah implementation/golden test baru sebelum ini.
2. **Tutup evidence predicates.** Perbaiki R3-B02 dan R3-B03 bersama karena keduanya membutuhkan closed ceremony/step/attestation registry: key-copy lifecycle, owner-decision witness binding, separation/residue/inventory/incident proof.
3. **Tutup lineage dan chain proof.** Perbaiki R3-B04 setelah root fields stabil; tentukan incarnation/snapshot binding, sequence scope, checkpoint custody proof, dan historical prefix proof.
4. **Tutup scan dan replication evidence.** Perbaiki R3-B05/R3-B06 dengan typed refs, timestamps/freshness, state-nullability, restore-window extraction, dan scan-attestation schema.
5. **Tutup failure oracle.** Perbaiki R3-B07: union registry, cascade exception, defect predicates, executable multi-defect golden vectors.
6. **Reconcile upstream registry.** Baru setelah v2 stable, perbaiki R3-B08 melalui refreshed R4/artifact registry amendment atau explicit non-authoritative stale disposition yang machine-readable.
7. **Regenerate semua golden vectors dan ND matrix mapping.** Canonical vectors yang sudah benar boleh dipertahankan bila shape tidak berubah; semua vectors yang bergantung pada shape/scan/replication/failure harus regenerated dari final bytes.
8. **Independent review ulang.** Review berikutnya harus recompute vectors, memeriksa machine-exactness, dan hanya setelah READY-INTEGRATE implementation lane boleh menangani R2-B10 executable hard gate. Tidak ada production signing/sealing/GO sebelum owner gates/upstream dependencies selesai.

## 8. Bottom line

**Verdict: NEEDS-CHANGES.**

R3 bergerak ke arah benar dan memperbaiki beberapa inti kriptografis/canonicalization secara nyata. Tetapi ia belum memenuhi standar yang ia sendiri tetapkan: dua implementer independen harus dapat membangun, men-scan, memverifikasi, dan menolak evidence yang sama tanpa judgement prose. Karena itu R2-B01 dan sebagian signature/canonicalization layak diakui sebagai kemajuan/closure parsial-kuat, sedangkan klaim broad “R2-B01..B09 closed at contract level” belum benar. R2-B10 adalah satu-satunya blocked dependency yang dinilai exact dan honest apa adanya.
