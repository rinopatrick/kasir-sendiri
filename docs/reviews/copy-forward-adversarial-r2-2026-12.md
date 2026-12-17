# Adversarial Re-Review Copy-Forward Engine — Amendments R2

- Tanggal review: 2026-12
- Lane: `audit-copyforward-adversarial-r2`
- Repo/worktree: `kasir-sendiri`, branch `x/audit-copyforward-adversarial-r2`
- Base/HEAD yang direview: `18bced95d3cef81a946cadd2eab05bbfcaa97ff6` (`18bced9`)
Dokumen utama: `docs/ops/copy-forward-engine-design-2026-12.md` HEAD, terutama §20 Amendment R2

## 0. Verdict akhir

**NO-GO untuk implementation-readiness desain saat ini.**

Ini bukan verdict production, dan bukan penilaian bahwa R2 tidak berguna. R2 adalah perbaikan besar: kontrak partition, canonical time, atomic closure group, reconcile taxonomy, signed manifest, baseline artifact, finalization journal, attachment contract, CFRVE-1, memory/disk model, schema inventory, dan dependency rewrite semuanya jauh lebih konkret daripada desain sebelumnya. Namun claim akhir desain bahwa correctness contract “implementable sebagai specification” (`copy-forward-engine-design-2026-12.md:1240-1251`) masih terlalu kuat.

Blocker implementation-readiness yang tersisa:

1. **Dual-clock/partition vocabulary belum satu kontrak lintas WS-03c/WS-03d/WS-03e**, sehingga row-partition manifest tidak dapat dikonsumsi tanpa mapping interpretatif.
2. **Exactly-once late-backdated tetap tidak executable**: baseline WS-03c didefinisikan pada final highwater, sedangkan copy-forward membutuhkan baseline pada physical baseline cut plus inclusion oracle per row.
3. **Mutable selective reconcile masih mempunyai hole semantik** untuk rows mutable yang baru muncul, column-level mutability, dan table mutable yang tidak lengkap.
4. **Selection matrix masih prose, bukan schema/AST executable**, dan inventory resolver HEAD nyata tidak lengkap.
5. **Artifact interop belum cukup typed/canonical** untuk implementasi independen Lane 21, Lane 18/19, dan WS-03e tanpa implementer discretion.
6. **Finalization journal masih menyisakan window rename/journal fsync** yang tidak diberi recovery rule eksplisit.
7. **Attachment filesystem boundary belum executable** karena root tidak benar-benar frozen dan operational archive-access strategy masih owner decision.
8. **Schema inventory normalization dan production-shaped scale evidence belum cukup** walau memory/disk measurement model sendiri sudah kuat.

Karena itu desain belum boleh dispatch sebagai implementation-ready Lane 21. Ia dapat dispatch hanya setelah amendment R3 kecil tetapi tajam pada kontrak interop, baseline membership, mutable matrix, resolver inventory, artifact schemas, dan finalization/attachment edge windows.

## 1. Metode dan batasan

Review ini independent adversarial re-review. Fokusnya bukan mengulang semua narrative desain, melainkan menguji apakah Lane 21 dapat mengimplementasikan desain tanpa menebak semantics. Evidence line mengacu file pada HEAD `18bced9`. Dalam tabel, shorthand `design:` berarti `docs/ops/copy-forward-engine-design-2026-12.md`, `bridge:` berarti `docs/ops/federated-reporting-bridge-design-2026-12.md`, dan angka adalah line range pada HEAD.

Freeze dipatuhi: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; satu-satunya deliverable tertulis adalah file review ini di `docs/reviews/`.

Pemeriksaan tambahan yang dilakukan:

- `SELECT_FACT` (30 table) ∪ `SELECT_LINEAGE` (19 table) = 49 selective tables, cocok dengan klaim §20.4.
- Final schema introspection mengandung 112 entries table-like termasuk `sqlite_sequence`; desain konsisten menyebut 111 user tables.
- Trigger/audit object-type/fraud polymorphic/attachment resolver surface diperiksa langsung di `src/` sebagai evidence implementability, tanpa mengubah source.
- Verdict di bawah adalah **implementation-readiness desain**, bukan production GO.

Catatan proses review: fresh-context subagent/cross-model review tidak tersedia dalam lane non-interaktif ini, jadi doubt cycle dilakukan sebagai degraded self-review berbasis evidence. Cycle itu menemukan dan mengoreksi beberapa overclaim/path/line-reference sebelum finalisasi; koreksi tersebut sudah tercermin pada isi dokumen ini. Cross-model second opinion tidak dijalankan karena konteks lane non-interaktif.

## 2. Verdict matrix CF-F1..F8

Legend: **resolved** = fatal finding lama tertutup cukup untuk implementasi desain; **partial** = struktur penyelesaian ada tetapi masih ada correctness/interop hole material; **unresolved** = inti fatal finding masih berdiri.

| Finding | Verdict | Evidence dan alasan |
|---|---:|---|
| CF-F1 selective mutable rows missed by reconcile forms | **partial** | §20.5 sekarang mendefinisikan lima bentuk (`design:950-956`) dan menyatakan hanya lima bentuk tersebut legal (`design:958-964`). Lane prompt mengulangnya (`21-copy-forward-engine.md:128-134`). Namun bentuk #2 hanya untuk rows immutable baru dan #3 hanya rows selective yang tetap selected; tidak ada bentuk eksplisit untuk **row mutable baru yang pertama kali masuk selection setelah pre-copy**. Tidak ada whitelist column-level immutable/mutable per table. `accounting_drawer_variance_decisions` sendiri memiliki lifecycle review/supersede di matrix (`design:896`) tetapi hilang dari daftar mutable minimum (`design:961`) dan dari fixture reconcile (`design:963`). |
| CF-F2 selective-table omissions/selection semantics | **partial** | §20.4 kini mencakup 49 rows matrix (`design:880-944`), field schema logical (`design:892`), machine-readable requirement (`design:882`), dan positive/negative oracle per table (`design:946`). Ini menutup omission daftar secara nominal. Tetapi rows tetap prose predicate, bukan grammar/AST canonical; closure edge banyak bergantung frasa seperti “resolver target selected”. Inventory resolver minimal (`design:852-870`) tidak cocok dengan object/source type nyata HEAD. Lihat R2-C. |
| CF-F3 ingestion vs business-time boundary | **partial** | §20.2 benar memisahkan `H` physical membership dan `T0` business/effect (`design:790-795`), plus CF-TIME-1 (`design:797-824`) dan rules exactly-once (`design:826-834`). Tetapi rule late-backdated masih membutuhkan bukti ingestion/write time dan baseline membership yang tidak tersedia; `membership_digest` bukan inclusion oracle. Vocabulary `T0` juga bertabrakan dengan federated bridge. Lihat R2-A/R2-B. |
| CF-F4 downstream partition representation/consumer contract | **partial** | §20.7 menambah row-level signed manifest dan archive-only complement (`design:1020-1049`); §20.16 menegaskan consumer contract adalah handoff blocking (`design:1214-1224`). Tetapi beberapa representasi byte/JSON artifact belum exact, dan federated bridge memakai enum berbeda (`COPY_FORWARD_ACTIVITY`, `QUARANTINED`, `ARCHIVE_ONLY`) tanpa mapping. EM6/EM7 HEAD masih full-table consumer, mis. `SELECT * FROM payment_allocations` (`src/db/exact-money-em6-migration.ts:309`) dan coverage count equality (`src/db/exact-money-em7-migration.ts:158-167`), sehingga diagnosis lama benar tetapi kontrak barunya belum implementable end-to-end. |
| CF-F5 baseline equations tidak cukup/ambiguous | **unresolved** | §20.6 menambah grain dan persamaan formal (`design:966-1018`). Tetapi WS-03c tetap mendefinisikan baseline derivation “ambil semua movement `BASELINE_EFFECT` sampai final highwater” (`archive-cutoff-boundary-baseline-design-2026-12.md:168-176`), sedangkan copy-forward menamai field `ingestion_membership_digest_at_T0`/`source_highwaters_at_T0` (`design:970-972`). Jika baseline memang final-highwater, cabang `LATE_BACKDATED_NOT_IN_T0_BASELINE` (`design:828-834`) tidak punya kasus; jika baseline physical-cut di `T0`, digest/highwater bukan inclusion proof per canonical key. `effect()` juga hanya disebut domain-specific/versioned (`design:995-1006`) tanpa algebra executable per movement/journal/receivable type. |
| CF-F6 highwater/idempotency uniqueness and ownership | **resolved** | §20.8 kini memisahkan copy preservation, exact handoff baseline, dan downstream runtime enforcement (`design:1051-1059`); dependency matrix Lane 21 juga non-circular (`21-copy-forward-engine.md:47-62`). Manifest fields, business unique-key registry scope, document sequence treatment, dan downstream first-write test dinyatakan eksplisit. Circular enforcement fatal lama tertutup pada level desain. Residual logical-key overlay/artifact typing adalah bagian R2-E, dan enforcement runtime tetap production gate, tetapi bukan lagi hole ownership Lane 21. |
| CF-F7 finalization atomicity/crash matrix | **partial** | §20.9 jauh lebih konkret: state machine (`design:1061-1080`), invariant NO-OVERWRITE/NO-DELETE (`design:1082-1090`), dan crash matrix (`design:1092-1101`). Tetapi ordering rename final manifest vs append/fsync journal tidak didefinisikan. Ada window crash setelah rename berhasil tetapi sebelum state journal baru durable; matrix tidak memberi rule reconcile-by-existing-final-manifest. Ini persis sisa multi-object atomicity yang harus ditutup eksplisit. Lihat R2-F. |
| CF-F8 attachment byte availability/security | **partial** | §20.10 kini mencakup canonical objects path, hard-link/copy verification, path/unicode/symlink/quarantine exclusions, dan archive-object access strategy (`design:1103-1113`). Implementation surface HEAD juga konkret: canonical key dibuat di `src/attachments/storage.ts:172-180`, quarantine memindahkan bytes sambil mempertahankan metadata immutable di `src/attachments/storage.ts:228-245`. Tetapi filesystem freeze/scan ordering tidak dinyatakan sebagai executable precondition, object id canonicalization tidak ditentukan, dan operational archive access masih owner decision (`design:730-741`). |

## 3. Verdict matrix 12 required amendments

| Amendment | Verdict | Evidence dan residual |
|---|---:|---|
| 1. Mutable selective reconcile spec | **partial** | Lima form dan fixture requirement ada (`design:950-964`), tetapi hole new mutable row, column-level lifecycle, dan omission drawer variance bertahan. |
| 2. Per-table canonical selection matrix | **partial** | 49 rows ada (`design:880-944`) dan table count cocok. Namun `selection-matrix.v1` baru field-level logical contract (`design:892`), belum schema/AST canonical. Resolver/polymorphic inventory incomplete. |
| 3. Boundary canonicalization spec | **partial** | CF-TIME-1 konkret (`design:797-824`). Namun physical write-time evidence untuk late-backdated tidak ada, dan `T0` tidak konsisten lintas dokumen. |
| 4. Signed row-partition manifest + downstream consumer contract | **partial** | Manifest requirement dan consumer contract ada (`design:1020-1049`, `design:1214-1224`). Belum ada canonical schema/versioned enum mapping ke bridge/EM6. |
| 5. Baseline artifact schema/equations | **unresolved** | Equations formal ada (`design:966-1018`), tetapi physical baseline-cut semantics dan membership inclusion proof masih kontradiktif dengan WS-03c final-highwater derivation. |
| 6. Executable highwater/id enforcement plan | **resolved** | Copy vs enforcement boundary clear (`design:1051-1059`): manifest fields, registry scope, document sequences, handoff signature, dan downstream first-write test dinyatakan. Logical overlay/artifact typing masih bagian R2-E, tetapi amendment ownership/execution fatal lama tertutup. |
| 7. Finalization state machine/crash matrix | **partial** | State machine dan matrix ada (`design:1061-1101`), tetapi rename/journal ordering window belum ditutup. |
| 8. Attachment snapshot/resolver/security spec | **partial** | Contract lengkap secara arah (`design:1103-1113`), tetapi snapshot freeze/scan ordering/object-id canonicalization/archive access belum executable. |
| 9. Canonical database value encoding | **partial** | CFRVE-1 menentukan tag, endianness, NaN, row ordering, domain separation (`design:1115-1137`). Tetapi encoding metadata `(column_name, declared_type/affinity)` tidak canonical, dan invalid UTF-8 TEXT hanya disebut golden-test tanpa cara byte-exact read (`design:1134-1136`). |
| 10. Memory/disk complexity and measurement model | **resolved** | Per-phase heap/disk matrix, requirement deklarasi batch/stream/page-cache posture, disk equation termasuk filesystem slack/attachment temp peak, machine-readable failure reporting (`design:1138-1174`), plus production tail measurement dan owner-threshold decision budget (`design:1197-1208`) memenuhi amendment asal. Residual production-shape fixture adalah test-quality gap di section 6, bukan kegagalan amendment ini. |
| 11. Schema inventory/migration-load proof | **partial** | Zero-row/scrub, trigger omission/restoration, dan final equivalence requirements sekarang eksplisit (`design:1175-1185`; `design:1074`). Tetapi `CF-SCHEMA-NORM-1` tidak didefinisikan dan index metadata/migration-load fixture matrix belum cukup untuk reproducible proof. |
| 12. Lane prompt dependency rewrite | **resolved** | Dependency matrix Lane 21 sekarang eksplisit non-circular (`21-copy-forward-engine.md:47-62`) dan chain integration ditempatkan sebagai post-integration hard gate, bukan completion circular (`design:718-719`, `design:1210-1224`). Dependency ownership ini cukup pada level desain; isi kontrak downstream masih dibahas terpisah. |

## 4. Serangan baru terhadap attack surface §20

### R2-A. `T0/H/E0` dan enum partition bukan satu consumer language — fatal interop hole

Copy-forward dan closure audit mendefinisikan `T0` sebagai **business/effect cutoff** dan `H` sebagai ingestion/membership boundary (`copy-forward-engine-design-2026-12.md:790-795`; `cross-cutoff-domain-closure-2026-12.md:27-32`). Federated bridge justru mendefinisikan `T0` sebagai **instant ingestion cutoff UTC**, lalu memperkenalkan `E0` sebagai economic continuity instant (`federated-reporting-bridge-design-2026-12.md:49-50`). Akibatnya simbol yang sama berarti hal berbeda pada dua consumer utama.

Enum juga tidak cocok:

- Copy-forward partition identity memakai `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED` (`copy-forward-engine-design-2026-12.md:753-789`).
- Bridge eligibility memakai `COPY_FORWARD_ACTIVITY` (`federated-reporting-bridge-design-2026-12.md:53`) dan enum `ARCHIVE_ONLY|EXACT_NEW|COPY_FORWARD_ACTIVITY|BASELINE_EFFECT|REFERENCE_COPY|QUARANTINED` (`federated-reporting-bridge-design-2026-12.md:66`).
- Tetapi bridge bagian lain kembali memakai `EXACT_ACTIVITY_COPY`, `ARCHIVE_ONLY_DETAIL`, `REJECT_QUARANTINED` (`federated-reporting-bridge-design-2026-12.md:251`). Bridge bahkan tidak konsisten dengan dirinya sendiri.

Mungkin `COPY_FORWARD_ACTIVITY` dimaksudkan sebagai visibility/serving class yang berbeda dari migration partition; bridge memang memisahkan “migration classification” dan “visibility reporting” (`federated-reporting-bridge-design-2026-12.md:251-256`). Tetapi dokumen tidak pernah menyatakan mapping/versioned translation itu. Consumer tidak dapat mengetahui apakah `COPY_FORWARD_ACTIVITY` adalah superset/subset/alias dari `EXACT_ACTIVITY_COPY`, apakah `QUARANTINED` sama dengan `REJECT_QUARANTINED`, dan bagaimana `EXACT_NEW` berinteraksi dengan row manifest copy-forward. Ini langsung mengalahkan tujuan consumer contract §20.7/§20.16.

Tambahan: cross-cutoff pseudocode masih membandingkan business timestamps dengan `:H` — misalnya `created_at < :H` pada sales/movements (`docs/ops/cross-cutoff-domain-closure-2026-12.md:46-48`) dan `opened_at < :H` pada cash sessions (`docs/ops/cross-cutoff-domain-closure-2026-12.md:147`) — padahal `H` didefinisikan sebagai ingestion highwater/membership boundary, bukan timestamp. Walau pseudocode konseptual, ini memperlihatkan drift vocabulary yang sama.

### R2-B. Late-backdated exactly-once masih tidak executable — fatal correctness hole

Copy-forward mengklasifikasikan:

1. business `<T0` + represented in baseline ⇒ `BASELINE_EFFECT`;
2. business `<T0` + tidak represented ⇒ `LATE_BACKDATED_NOT_IN_T0_BASELINE` kemudian baseline adjustment/quarantine;
3. malformed/no evidence ⇒ quarantine (`copy-forward-engine-design-2026-12.md:826-834`).

Agar ini executable harus ada inclusion oracle “row X input baseline pada physical baseline cut”. Tetapi:

- WS-03c mengatakan derivation algorithm: “ambil semua movement `BASELINE_EFFECT` sampai final highwater” (`archive-cutoff-boundary-baseline-design-2026-12.md:168-176`);
- copy-forward justru menamai field artifact `ingestion_membership_digest_at_T0` dan `source_highwaters_at_T0` (`copy-forward-engine-design-2026-12.md:970-972`);
- generalized boundary hanya mensyaratkan integer highwater atau count+canonical digest daftar PK, dengan key-set sengaja tidak disimpan penuh (`copy-forward-engine-design-2026-12.md:68-72`).

Ada dua interpretasi dan keduanya bermasalah. Jika baseline benar-benar memakai final highwater, setiap row backdated yang ada di `S_final` sudah represented, sehingga `LATE_BACKDATED_NOT_IN_T0_BASELINE` tidak punya kasus dan adjustment equation tidak pernah aktif. Jika baseline dimaksudkan pada physical baseline cut `T0`, digest seluruh membership tidak dapat menjawab inclusion satu row tanpa row-level key manifest/accumulator. Integer highwater tidak cukup untuk TEXT/composite key dan tidak terbukti monotonic bila legacy pernah insert explicit ids. Untuk table seperti `sale_documents` yang PK TEXT (`src/db/schema.ts:188-190`) dan `created_at` sekaligus business/operational write time (`copy-forward-engine-design-2026-12.md:810`), tidak ada independent ingestion timestamp; CF-TIME-1 memang menyebut `created_at` operational write time legacy, tetapi evidence itu tidak independent dari business time dan membership digest tetap tidak dapat queried per row.

Konsekuensi: implementer tidak dapat menentukan represented/unrepresented tanpa menebak. Pada realistic backdated operational data, implementasi literal akan quarantine/STOP besar-besaran atau silently memakai timestamp ordering yang justru dilarang. Selain itu formal equation memakai `effect_qty/effect_cost` domain-specific yang hanya dinamai versioned tanpa algebra per movement type/transfer/reversal/opname/adjustment (`copy-forward-engine-design-2026-12.md:995-1006`). Ini blocker utama.

### R2-C. Selection matrix nominal lengkap 49 table, tetapi resolver semantics tidak cukup — fatal implementation hole

Matrix memang punya 49 rows. Masalahnya bukan jumlah, melainkan semantic executability.

Contoh HEAD nyata yang tidak tertutup resolver minimal:

- Resolver minimal `attachment` ⇒ `attachments` (`copy-forward-engine-design-2026-12.md:852-870`), tetapi HEAD memakai object type `transaction_attachment` (`src/attachments/service.ts:172-176`, `src/attachments/service.ts:299-302`). Dengan literal resolver, scan produksi fail-closed pada data nyata.
- Object type nyata lain termasuk `stock_opname_session` (`src/opname/session-service.ts:105`), `customer_merge` (`src/customer-credit/merge.ts:58-60`), `backup`/`backup_copy` (`src/backup/service.ts:215`, `src/backup/service.ts:522`), `auth_login` (`src/identity/session-service.ts:198-205`), `fraud_finding_list` (`src/fraud/read-models.ts:124`), dan `http_route` (`src/server/http.ts:1210`). Sebagian bukan row target tunggal; contract harus membedakan non-entity event vs unresolved reference. Matrix tidak melakukannya.
- `CF-RESOLVER-1` berlaku eksplisit untuk `fraud_finding_sources.source_type/source_id` (`copy-forward-engine-design-2026-12.md:870`), tetapi mapping minimal tidak memuat `refund_allocation`, `refund_repayment_claim`, `sales_return_document`, atau `sales_return_line`. HEAD memakai semuanya: `sales_return_line` (`src/fraud/refund-rules.ts:262`), `refund_repayment_claim`/`refund_allocation`/`sales_return_document` (`src/fraud/refund-rules.ts:298`), serta `sales_return_document`/`refund_allocation`/`audit_event` (`src/fraud/aggregation-rules.ts:488-491`). `fraud_finding_sources` memakai composite PK `(finding_id,source_type,source_id,source_generation)` dan `source_id` TEXT (`src/db/fraud-migration.ts:176-185`), sehingga integer-id rows memerlukan canonical type-cast rule yang tidak ada.
- `posting_requests` matrix mengatakan “idempotency/logical reference resolves to selected posting flow” (`copy-forward-engine-design-2026-12.md:908`), tetapi tidak ada inventory payload shape atau posting-flow identity. Table ini tidak memiliki FK direct yang cukup; implementer harus memahami payload aplikasi. Itu implementer discretion besar.

Jadi positive/negative oracle per table (`design:946`) tidak dapat ditulis authoritative hanya dari matrix. Implementer masih harus menambal domain inventory. Itu boleh sebagai implementation work, tetapi tidak boleh disebut “tanpa implementer discretion” (`design:892`).

### R2-D. Mutable reconcile taxonomy masih bukan algebra lengkap — correctness hole

Lima form R2 adalah kemajuan, tetapi algebra lifecycle tidak lengkap:

1. **New mutable row inserted after pre-copy** tidak masuk form mana pun. Form #2 dibatasi immutable rows; form #3 rows existing selected yang berubah; form #5 rows yang keluar selection.
2. Tidak ada definisi “mutable field” per table. Contoh: apakah perubahan `cash_sessions.closed_at` adalah state transition legal, atau drift field immutable? Matrix lifecycle tidak turun ke column-level invariants.
3. `accounting_drawer_variance_decisions` disebut limited lifecycle dan recursive supersede (`design:896`) tetapi tidak masuk daftar mutable minimum (`design:961`) maupun fixture wajib (`design:963`). Ini persis kelas selective mutable yang menyebabkan CF-F1.

Hole ini tidak berarti engine tidak dapat dibuat; berarti spec belum cukup untuk implementasi tanpa keputusan baru.

### R2-E. Artifact contracts masih prose — implementasi independen akan divergen

R2 sudah jauh lebih konkret daripada desain awal: row manifest bahkan menyebut canonical JSONL, sorted keys, CFRVE-1 key tuple, content addressing, dan signature substrate (`design:1020-1049`). Serangan yang tersisa bukan “tidak ada schema sama sekali”, melainkan representasi interop yang masih berhenti sebelum byte/format exact:

- `selection-matrix.v1`: fields logical saja (`design:892`), tanpa AST grammar, canonical JSON encoding, versioning rules, reason-code enum closure, atau digest algorithm.
- `baseline-artifact.v1`: copy-forward memberi pseudocode field list (`design:970-980`). WS-03c memang sudah mendefinisikan canonical JSON/signature envelope untuk boundary manifest (`archive-cutoff-boundary-baseline-design-2026-12.md:74-127`), tetapi copy-forward tidak menyatakan apakah `baseline-artifact.v1` adalah artifact role `baseline-output` dalam manifest itu, dokumen standalone dengan envelope sama, atau format lain; version negotiation/key encoding antar keduanya belum diikat.
- `copyforward-row-partition-manifest.v1`: row fields dan consumer rules cukup jelas (`design:1024-1047`), tetapi `primary_key_canonical -- CFRVE-1 typed tuple` adalah byte encoding, sedangkan manifest adalah JSONL; tidak ada rule hex/base64/structured-key JSON untuk typed tuple. Format archive-only complement juga hanya summary-level, dan signature hanya “sesuai boundary substrate” tanpa payload envelope eksplisit untuk artifact pair ini.
- `copyforward_key_highwater_manifest` dan logical-key overlay: field semantic cukup banyak (`design:1051-1059`), tetapi canonical key normalization/composite encoding/partial predicate JSON representation dan envelope artifact belum diikat ke schema exact.
- finalization journal: line contents disebut (`design:1063-1068`) tetapi bukan typed schema; tidak ada hash chaining atau corruption detection untuk append-only file itu sendiri.
- `CF-SCHEMA-NORM-1`: dinamai tetapi tidak didefinisikan (`design:1175-1185`).

Ada probe konkret untuk CFRVE invalid TEXT: pada `node:sqlite` HEAD environment ini, `SELECT cast(x'ff' AS TEXT)` dibaca JS sebagai U+FFFD (`efbfbd` UTF-8), sedangkan `hex(cast(x AS blob))` tetap `FF`. Dengan kata lain normal TEXT read tidak byte-exact untuk invalid UTF-8. CFRVE-1 menyebut edge ini hanya sebagai golden-vector requirement (`design:1134-1136`) tetapi belum memutuskan apakah implementation wajib membaca lewat blob/hex reflection atau row tersebut harus quarantine. Itu implementer discretion pada primitive paling rendah.

Karena artifact-artifact ini adalah interface antar-lane, “implementer dapat memilih representasi” adalah failure mode. Dua implementasi yang sama-sama mengaku v1 dapat incompatible.

### R2-F. Finalization crash matrix masih memiliki rename/journal ordering window

State machine mengharuskan journal canonical JSONL dan fsync evidence (`design:1061-1079`). Namun state `SEALED_MANIFEST_RENAMED` tidak menjelaskan apakah journal entry ditulis:

1. sebelum rename sebagai intent, atau
2. sesudah rename sebagai completion.

Kedua ordering memiliki window:

- Jika intent ditulis sebelum rename, crash dapat meninggalkan journal “renamed” padahal final manifest tidak ada.
- Jika completion ditulis sesudah rename, crash dapat meninggalkan final manifest ada tetapi journal masih `MANIFEST_TEMP_WRITTEN_FSYNCED`.

Crash matrix membedakan “after manifest temp before rename” dan “after rename” (`design:1092-1101`), tetapi tidak memberi rule recovery berbasis actual filesystem state: misalnya jika final manifest exists, verify target hash/signature/sidecar then adopt as sealed; jika absent, remove temp and republish. Tanpa rule itu, NO-OVERWRITE dapat deadlock recovery atau operator dapat salah classify state.

Ini lebih kecil daripada CF-F7 lama, tetapi masih correctness-critical karena finalization adalah irreversible publication boundary.

### R2-G. Attachment resolver lebih konkret, tetapi snapshot boundary belum ada

R2 dengan benar memakai generated immutable object store, bukan raw path legacy (`design:1103-1113`). Namun contract tidak mendefinisikan root filesystem sebagai frozen snapshot executable:

- scanner walk/copy streaming dapat melihat root berubah antara pre-scan dan copy read bila freeze filesystem tidak eksplisit;
- fail-closed hash mismatch aman, tetapi production copy dapat gagal berulang pada root aktif tanpa freeze/scan protocol;
- tidak ada rule apakah attachment write/quarantine dilarang selama final freeze, bagaimana membuktikan itu, atau bagaimana menerima immutable objects added after pre-copy; final DB freeze mungkin dimaksudkan mencakup attachment writes, tetapi §20.10 tidak menyatakannya sebagai precondition executable;
- object id canonicalization tidak ditentukan walau resolver sale/payment HEAD memakai TEXT/Numeric campuran;
- akses object yang target sale/payment archive-only masih bergantung owner decision (`design:730-741`), dan WS-03e adalah reporting/read-only federation, bukan operational attachment access control. Menyebut “federated evidence bridge” sebagai alternatif (`design:1111-1113`) belum cukup tanpa service contract.

### R2-H. Memory/disk model sebagian besar tertutup; residualnya test-shape, bukan absence of model

Serangan lama terhadap memory/disk tidak lagi sepenuhnya berdiri. §20.12 sudah memuat phase matrix heap/disk (`design:1138-1152`), kewajiban mendeklarasikan iteration API, cursor lifetime, page-cache/temp-store posture, max batch rows/bytes, stream concurrency, dan compression implementation (`design:1153`), disk equation yang sudah mencakup attachment temp rename dan filesystem allocation slack (`design:1155-1171`), serta machine-readable environmental failure reporting (`design:1173`). §20.15 juga menempatkan angka threshold sebagai owner decision dengan measurement confidence (`design:1197-1208`).

Residual yang masih valid lebih sempit:

- tidak ada wall-clock/CPU complexity bound untuk closure recursion/selection retraction; hanya heap/disk bound dan wall time measurement;
- scale fixture Lane 21 tidak menentukan production-shaped distribution untuk closure ratio, lineage depth, mutable churn, audit volume, atau attachment bytes, sehingga memory proof dapat lulus pada fixture uniform tetapi tidak representatif;
- `--max-old-space-size=512` hanya initial budget (`design:1153`) dan belum ada hardware envelope owner, walau itu memang owner decision.

Karena itu amendment memory/disk saya nilai resolved, tetapi scale-fixture realism tetap menjadi gap Lane readiness di section 6.

### R2-I. Schema inventory count benar; trigger/seed posture membaik, tetapi normalizer masih undefined

Klaim 111 user tables konsisten dengan introspection final schema (112 termasuk `sqlite_sequence`). R2 juga menutup sebagian serangan lama: inventory copy memakai hash tanpa DML triggers, final hash setelah trigger restore (`design:1180`), zero-row/scrub manifest memuat rows/keys/hash/sequence effects/justification (`design:1181`), trigger recreation berasal dari authoritative inventory bukan handwritten copy (`design:1182`), dan finalization memiliki state `TRIGGERS_RESTORED_INVENTORY_VERIFIED` (`design:1074`).

Residual yang masih material:

- `CF-SCHEMA-NORM-1` hanya disebut, tidak didefinisikan (`design:1179`). Tanpa grammar normalization exact, dua implementasi dapat menghasilkan inventory/signature hash berbeda untuk schema yang sama.
- Inventory menyebut `index_list/index_info` dan object SQL (`design:1179`), tetapi tidak menyebut `PRAGMA index_xinfo`; collation/descending/partial/expression metadata harus dibuktikan tidak hilang, bukan hanya diasumsikan tertutup oleh object SQL.
- Migration-intermediate object load (`*_em7_new`, `*_em10_new`, `movements_v2`, staging/rehearsal artifacts) membuktikan inventory harus schema-version-aware; fail-closed unknown object ada (`design:1184`), tetapi belum ada inventory fixture matrix per migration load path.

Ini bukan fatal sebesar baseline/resolver hole, tetapi cukup membuat amendment schema inventory tetap partial.

## 5. Konsistensi vocabulary/consumer contract dengan federated bridge

Kesimpulan: **belum konsisten dan belum implementable sebagai consumer contract**.

Federated amendments bahkan menyatakan terminology “sekarang wajib konsisten lintas WS-03” dengan definisi `T0` = ingestion cutoff UTC dan vocabulary tambahan `logicalFactIdentity`, `exactStateEpoch`, `MIGRATION_BASELINE_EFFECT`, `ORIGINAL_OPENING_ACTIVITY` (`docs/reviews/federated-bridge-amendments-r2-2026-12.md:61-65`). Copy-forward R2 tidak memakai definisi itu: ia tetap memakai `T0` sebagai business/effect boundary dan `H` sebagai ingestion boundary. Ini bukan drift editorial kecil; ini adalah konflik normative lintas dokumen.

Minimum yang harus ditambahkan pada R3:

1. Satu glossary normative lintas WS-03:
   - apakah `T0` berarti business/effect cutoff atau ingestion cutoff;
   - apakah copy-forward `H` dipetakan ke bridge `T0` ingestion position;
   - apakah bridge `E0` sama dengan copy-forward `T0` business/effect cutoff.
2. Enum mapping table explicit:
   - `EXACT_ACTIVITY_COPY` ↔/→ `COPY_FORWARD_ACTIVITY` atau alasan beda;
   - `ARCHIVE_ONLY_DETAIL` ↔ `ARCHIVE_ONLY`;
   - `REJECT_QUARANTINED` ↔ `QUARANTINED`;
   - posisi `EXACT_NEW` yang hanya ada di bridge.
3. Manifest harus memuat canonical enum version yang dipakai consumer, bukan string ad hoc.
4. EM6/EM7 partition-aware input contract harus diberi schema. Saat ini HEAD EM6/EM7 jelas full-table (`src/db/exact-money-em6-migration.ts:309-331`; `src/db/exact-money-em7-migration.ts:158-167`), yang benar sebagai diagnosis tetapi belum cukup sebagai integrasi.
5. Bridge harus memutuskan apakah `COPY_FORWARD_ACTIVITY` adalah reporting visibility class atau migration partition class. Saat ini ia muncul sebagai eligibility class (`bridge:53`) tetapi tidak sebagai migration partition enum di bagian lain (`bridge:251`).

## 6. Lane 21 internal readiness assessment

Lane prompt kuat pada disiplin eksekusi:

- hard owner gate precondition (`21-copy-forward-engine.md:7`);
- implementation serial, TDD, dan failure-closed ordering;
- dependency matrix non-circular (`21-copy-forward-engine.md:47-62`);
- numbered implementation orders untuk selection matrix, time canonicalization, mutable reconcile, baseline validation, crash matrix, attachment, highwater, CFRVE, scale fixtures (`21-copy-forward-engine.md:77-195`);
- test/acceptance list luas (`design:686-711`).

Tetapi Lane 21 belum internally ready karena:

1. **Byte/exact artifact schemas incomplete.** Lane akan membuat `selection-matrix.v1`, baseline validator, manifest writer, journal writer, dan highwater handoff dengan beberapa representasi penting implementation-defined. Itu bertentangan dengan no-discretion claim walau logical field lists sudah ada.
2. **Owner decisions masih open** (`design:726-741`). Banyak di antaranya bukan cosmetic: returnable-sale strategy, active opname, stale cash session, fraud scan tail, closure inflation, attachment access. Tanpa keputusan ini positive/negative oracle tidak stabil.
3. **Baseline fixture circularity.** Lane meminta positive validation terhadap synthetic signed baseline fixtures (`21-copy-forward-engine.md:136-142`) padahal baseline artifact contract WS-03c sendiri belum coherent/available. Synthetic fixture berisiko menjadi interface de facto yang salah.
4. **Scale fixture tidak production-shaped.** 100k/250k/500k/1M rows disebut (`design:699`, `21-copy-forward-engine.md:214-240`), tetapi tidak ada closure ratio, lineage depth, attachment byte distribution, audit-volume distribution, atau mutable-churn rate. Implementasi dapat lulus fixture uniform lalu gagal production-shaped closure inflation.
5. **Consumer integration hard gate benar non-circular, tetapi belum executable.** Lane menyatakan chain smoke adalah post-integration hard gate (`design:718-719`), namun tidak ada schema input EM6/partition-aware consumer yang bisa diuji.

Verdict internal Lane 21: **NO-GO dispatch sebagai implementation-ready**. Lane dapat dipakai sebagai execution checklist setelah R3 contract pack dibuat; jangan dispatch sekarang hanya karena checklist panjang terlihat konkret.

## 7. Hal yang memang membaik dan harus dipertahankan

Agar review ini tidak salah dibaca sebagai rejection total:

- Pemisahan `H` physical vs `T0` business di dalam copy-forward §20.2 adalah arah yang benar.
- Atomic closure groups membuat closure correctness lebih defensible (`design:836-878`).
- Partition disjointness/completeness invariant adalah invariant yang tepat (`design:753-789`).
- Baseline equations sekarang jauh lebih konkret daripada desain awal (`design:966-1018`) walau timing/membership masih salah.
- Finalization journal/no-overwrite/no-delete adalah hardening nyata (`design:1061-1101`).
- Attachment canonical generated storage/quarantine posture selaras dengan HEAD implementation (`src/attachments/storage.ts:172-180`, `src/attachments/storage.ts:228-245`).
- CFRVE-1 menghentikan banyak hash/type drift naif (`design:1115-1137`).
- Dependency circularity lama diperbaiki secara eksplisit (`design:1210-1224`; `21-copy-forward-engine.md:47-62`).

Masalahnya adalah implementability antar-kontrak, bukan absence of design effort.

## 8. Required R3 amendments sebelum Lane 21 implementation dispatch

Minimum berikut harus masuk dokumen desain/bridge/baseline sebagai normative contract, bukan catatan review:

1. **Unified dual-clock glossary + enum mapping** lintas copy-forward/archive/bridge, termasuk exact status `COPY_FORWARD_ACTIVITY` vs `EXACT_ACTIVITY_COPY` dan role `EXACT_NEW`.
2. **Baseline derivation timing dan membership oracle**:
   - definisikan physical baseline cut berbeda dari final highwater;
   - artifact harus memuat row-level canonical key inclusion proof/accumulator/manifest per grain, bukan digest-only;
   - explicit treatment untuk TEXT/composite keys dan explicit integer ids.
3. **Column-level mutable matrix** untuk semua mutable selective tables, termasuk inserted-mutable-row form, allowed transitions, immutable-field drift rules, dan drawer variance lifecycle.
4. **Canonical resolver inventory generated from HEAD** untuk audit object types, fraud source types/generations, attachment link object types, posting payload identities, non-entity audit events, null ids, numeric-vs-TEXT normalization, unknown policy.
5. **Machine schemas** untuk `selection-matrix.v1`, `baseline-artifact.v1`, row-partition manifest + complement, highwater/idempotency handoff, finalization journal, dan schema signature artifact; sertakan canonical JSON/digest/signature envelope dan compatibility/version rules.
6. **Finalization recovery reconciliation rule** untuk crash window rename-vs-journal fsync, termasuk verify/adopt existing final manifest dan corruption detection/hash chaining journal.
7. **Attachment freeze/scan protocol**: final freeze write posture, re-scan delta, hash-mismatch retry/stop policy, object-id canonicalization, archive-object access service contract.
8. **Production-shaped scale fixture contract**: closure inflation ratios, lineage depth, mutable churn, attachment bytes/count distribution, audit volume, numeric memory/disk budget inputs, dan failure reporting thresholds.
9. **Define `CF-SCHEMA-NORM-1`**, index metadata comparison rules (`index_xinfo`/object SQL), and migration-load inventory fixture matrix.

## 9. Verification lane ini

`npm run verify` pertama dijalankan di worktree dan gagal sebelum test karena dependencies belum terinstall:

```text
> npm run typecheck && npm run check:exact-money-static && npm test
> tsc --noEmit
'tsc' is not recognized as an internal or external command,
operable program or batch file.
```

Evidence environment: `node_modules` tidak ada; `npm ls typescript --depth=0` melaporkan `(empty)`. `npm ci` kemudian dijalankan untuk memasang dependencies tanpa mengubah `package.json`/`package-lock.json`. Hasil verify final setelah install dicatat di bawah.

**VERIFY_FINAL: PASS.** Setelah `npm ci`, `npm run verify` selesai exit 0: `tsc --noEmit` pass, `node scripts/check-exact-money-static.ts` pass dengan output baselined debt yang memang diizinkan harness, dan `node --test tests/*.test.ts` pass **1941/1941** (fail 0, duration ±47.6s).

## 10. Final verdict

**NO-GO implementation-readiness.** R2 menutup banyak kekosongan structural dan layak menjadi fondasi, tetapi belum menjadi specification yang cukup exact untuk implementasi Lane 21 tanpa interpretasi. Blocker paling berat adalah baseline membership/late-backdated exactly-once, enum/dual-clock mismatch dengan federated bridge, resolver inventory nyata, mutable lifecycle algebra, dan artifact schema interop.

Setelah R3 amendments di section 8 masuk sebagai normative contract, review ulang dapat fokus pada correctness proofs dan executable fixtures. Sampai itu terjadi, dispatch Lane 21 akan mengubah unresolved design decisions menjadi implementation decisions silen — persis failure mode yang ingin dicegah amendments R2.
