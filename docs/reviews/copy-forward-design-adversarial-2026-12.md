# Adversarial design review — copy-forward execution engine

Tanggal: 2026-12  
Lane: `x/audit-copyforward-design-adversarial`  
Base integrasi terverifikasi: `c533034fd5af70630ea547f0a8aa3ba9edc59905`  
Remote terverifikasi: `https://github.com/rinopatrick/kasir-sendiri.git`  
Anchor terverifikasi: `docs/ops/em6-streaming-redesign-2026-12.md` ada pada HEAD  
Freeze: dipatuhi. Review ini docs-only; tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

## 0. Verdict eksekutif

**Verdict keseluruhan: NO-GO untuk dispatch/implementasi Lane 21 dalam bentuk saat ini.**

Dokumen `docs/ops/copy-forward-engine-design-2026-12.md` sudah jauh lebih kuat daripada konsep archive-cutoff awal: klasifikasi 111 tabel exhaustive, CTAS production ditolak, checkpoint batch ditempatkan bersama row copy, trigger posture diakui sebagai masalah nyata, dan owner gate tidak disembunyikan. Namun review adversarial ini menemukan **8 fatal design defects** yang masing-masing dapat menghasilkan target salah secara ekonomi/audit, stale state, ID reuse, evidence yang tidak dapat dikonsumsi downstream, atau artifact yang tidak dapat di-resume secara aman.

Fatal di sini berarti: **desain seperti tertulis tidak cukup untuk diimplementasikan secara benar**; bukan berarti arah copy-forward ditolak selamanya. Semua fatal harus diubah menjadi amendment eksplisit pada desain/lane prompt sebelum owner membuka implementation freeze.

## 1. Metode grounding ke HEAD

Saya membaca kedua target review dan membandingkannya dengan schema/code pada HEAD. Untuk introspeksi schema, saya menginstansiasi database in-memory melalui `applyMigrations()` pada schema v25 (`src/db/schema.ts:21-22`, `src/db/schema.ts:742-800`) dan membaca `sqlite_master`/`PRAGMA foreign_key_list`.

Hasil grounding yang **mengkonfirmasi** bagian desain:

- HEAD memang memiliki **111 user tables**; list klasifikasi section 6 berjumlah 111 nama unik tanpa duplikasi.
- HEAD memang memiliki **124 DML triggers**: 57 `UPDATE`, 52 `DELETE`, 15 `INSERT`; 15 insert-trigger cocok dengan nama yang diinventarisasi desain.
- FK introspection menemukan 212 constraint entries, 204 cross-table edges, 8 self-reference groups (`accounting_accounts`, drawer decisions, journal entries x2, customers, fraud reviews, movements, receivable payment documents). Graph lintas-tabel acyclic; skeleton level L0–L5 di desain cocok dengan topological levels yang dihitung dari schema.
- `sale_documents`, `payment_allocations`, dan `movements` memang immutable terhadap update/delete melalui triggers (`src/db/schema.ts:210-221`), sedangkan `cash_sessions` memang mutable untuk satu transisi open→close (`src/db/schema.ts:171-186`, `src/db/fraud-migration.ts:213-233`).
- EM6/EM7 yang ada memang full-table consumers: EM6 membaca seluruh `movements`, `sale_documents`, `payment_allocations`, `cash_sessions` (`src/db/exact-money-em6-migration.ts:282-389`), dan EM7 mensyaratkan coverage `countRows(source) == countRows(staging)` lalu membaca source full (`src/db/exact-money-em7-migration.ts:158-167`, `src/db/exact-money-em7-migration.ts:174-176`, `src/db/exact-money-em7-migration.ts:242-245`).

Temuan positif ini tidak menghapus fatal defects berikut.

## 2. Fatal findings

### CF-F1 — Mutable selective rows dapat menjadi stale; final reconciliation tidak punya mekanisme untuk row yang tetap selected tetapi berubah

**Verdict: FATAL — correctness/final closeout.**

Desain hanya mendefinisikan tiga reconcile forms: append-only delta, mutable **full-reference** reconcile, dan selection retraction (`copy-forward-engine-design-2026-12.md:177-185`). Ini melewatkan kategori besar: **selective fact/lineage rows yang mutable in-place dan tetap selected**, tetapi nilainya berubah antara online pre-copy dan `S_final`.

Bukti schema HEAD:

- `cash_sessions` menyimpan `closed_at`, `expected_cash`, `counted_cash`, `difference`, `closed_by` yang awalnya `NULL` lalu diisi saat close (`src/db/schema.ts:171-186`). Trigger justru mengizinkan tepat satu transisi open→close dan kemudian mengunci row (`src/db/fraud-migration.ts:213-233`).
- `approvals` menyimpan `status`, `approver_*`, `decided_at`, `consumed_at`, `revoked_at` sebagai state transitions (`src/db/schema.ts:348-380`).
- `stock_opname_sessions.status/version/approved_at/posted_at/cancelled_at` dan `stock_opname_lines.state/version/final_*` berubah selama lifecycle; trigger hanya melindungi identity fields, bukan lifecycle fields (`src/db/stock-opname-migration.ts:14-82`).
- `refund_repayment_claims.status` berpindah `unverified→verified/cancelled` dengan verification/cancellation fields (`src/db/refund-return-migration.ts:95-140`).
- `attachments.status/review_state/reviewed_*/tombstoned_*` mutable; trigger melindungi upload identity fields tetapi bukan lifecycle review/tombstone (`src/db/attachment-migration.ts:36-84`).
- `fraud_scan_runs` memiliki lifecycle `running→complete/failed`; trigger hanya melarang rewrite setelah completed (`src/db/fraud-migration.ts`).

Membership boundary count+digest PK untuk TEXT tables (`copy-forward-engine-design-2026-12.md:66-73`) hanya mendeteksi keberadaan key, bukan perubahan kolom. Append delta anti-join PK juga tidak melihat row yang sudah ada. Mutable full-reference reconcile hanya untuk master/current-state, sedangkan tabel di atas berada di `SELECT_FACT`/`SELECT_LINEAGE`. Retraction hanya untuk row yang tidak lagi selected.

**Serangan/kegagalan konkret:** pre-copy meng-copy cash session open dan opname `in_review`. Sebelum freeze selesai, session close dan opname posted. Kedua PK tetap selected, sehingga tidak masuk append delta maupun retraction. Target sealed dapat memuat cash session yang tampak masih open dan opname yang tidak posted, atau verification baru gagal setelah berjam-jam copy tanpa recovery path selain rerun besar.

**Required amendment:**

1. Schema-derived mutability matrix untuk setiap `SELECT_FACT`/`SELECT_LINEAGE`: immutable append-only, limited-transition mutable, current-state mutable.
2. Final closeout wajib row-content reconcile per PK untuk selective mutable rows yang tetap selected: compare canonical row hash/column values terhadap `S_final`, update pre-seal dalam checkpointed batch, atau delete+recopy child-safe bila update tidak diizinkan migration semantics.
3. Atau larangan eksplisit online pre-copy untuk selective mutable rows; rows tersebut hanya dibaca/copy setelah freeze. Jika ini pilihan desain, hitung ulang freeze-time cost dan jangan klaim online pre-copy mencakup mereka.
4. Fixture wajib mengubah satu row per mutable class antara pre-copy dan final freeze: cash close, approval decision/consume, opname post/cancel, refund claim verify/cancel, attachment review/tombstone/quarantine, fraud scan completion, reminder outbox status.
5. Reconcile update yang menemukan perubahan pada field immutable harus fail-closed sebagai corruption/source-binding mismatch, bukan overwrite.

### CF-F2 — Selection rules kanonik tidak lengkap untuk semua tabel yang diklasifikasikan; implementer harus menebak partition ekonomi

**Verdict: FATAL — selection graph/partition correctness.**

Section 6 menetapkan 30 `SELECT_FACT` dan 19 `SELECT_LINEAGE` (`copy-forward-engine-design-2026-12.md:205-212`), tetapi section 5.3 hanya memberi rules untuk subset domain (`copy-forward-engine-design-2026-12.md:139-175`). Beberapa omission bukan detail kecil:

- `posting_requests` adalah `SELECT_FACT`, tetapi tidak ada selection rule sama sekali. Padahal tabel ini adalah idempotency/result store dengan `idempotency_key`, `payload_hash`, `result_json`, `created_at` (`src/db/schema.ts:137-143`); `result_json` dapat memuat outcome operational dan tidak ada FK yang membuat closure otomatis.
- `accounting_opening_balance_batches` dan `accounting_opening_balance_lines` tidak punya seed/partition rule eksplisit, padahal `receivable_documents.opening_balance_batch_id` bergantung padanya (`src/db/receivables-migration.ts`).
- `accounting_settlement_evidence` dan `accounting_drawer_variance_decisions` tidak punya predicate hot/open/lineage yang jelas.
- `inventory_adjustments` dan `inventory_adjustment_reversals` hanya disebut fragmentaris lewat opname/movement lineage, padahal keduanya economically material dan memiliki journal/approval/self reversal lineage (`src/db/stock-opname-migration.ts:135-202`).
- `fraud_sale_line_evidence` dan `fraud_sale_payment_evidence` ditempatkan di `SELECT_FACT`, tetapi rule fraud hanya generik dan berada bersama tabel `SELECT_LINEAGE`; tidak jelas apakah mereka diperlakukan economic fact, exact conversion evidence, atau lineage optional.
- Polymorphic/plain-text refs seperti reminder `invoice_id`, audit `object_type/object_id`, attachment `object_type/object_id`, journal `source_type/source_id`, dan approvals payload tidak memiliki discriminator registry/canonical resolver matrix.

Karena partition assignment exactly-once adalah correctness primitive, “rules minimal” yang tidak total bukan implementable specification. Dua implementer yang sama-sama patuh prose dapat menghasilkan copy set berbeda untuk data ekonomi yang sama.

**Required amendment:**

1. Tambahkan per-table canonical selection matrix untuk semua 49 selective tables: seed field(s), inclusive/exclusive boundary, state predicate, outgoing lineage edges, incoming reverse closure, nullable FK policy, polymorphic resolver, partition precedence, dan archive-only justification.
2. Matrix harus machine-generated/machine-checkable terhadap schema introspection, bukan hanya prose.
3. Setiap non-FK reference harus memiliki explicit resolver version atau explicit archive-reference classification.
4. Oracle fixtures harus menyertakan minimal satu positive dan one negative per table, plus unknown-table/unknown-reference fail-closed.

### CF-F3 — Boundary canonicalization masih belum implementable; ingestion order dan business timestamp belum dipisah secara operational

**Verdict: FATAL — archive/hot split correctness.**

Desain menyatakan `T0` exact UTC dan hot interval `[T0,H)` (`copy-forward-engine-design-2026-12.md:52-71`, `:157`), tetapi tidak mendefinisikan canonical timestamp parser/comparator untuk TEXT timestamps yang heterogen, malformed, offset-bearing, fractional, postdated, atau backdated. Ini persis blocker R21 yang belum selesai: schema tidak memiliki CHECK ISO/range/monotonicity pada `movements.created_at`, `sale_documents.created_at`, atau `payment_allocations.created_at` (`src/db/schema.ts:60-124`, `src/db/schema.ts:188-207`).

Desain memang mengatakan malformed dates masuk fixture oracle dan tidak boleh silent exclude (`copy-forward-engine-design-2026-12.md:175`), tetapi tidak menjawab pertanyaan decisive:

- apakah ingestion completeness memakai physical insertion identity/highwater sedangkan business classification memakai timestamp;
- bagaimana row physically baru tetapi backdated dipartitionkan tanpa double-count/gap;
- apakah exact-`T0` inclusive pada semua timestamp fields atau hanya `created_at` tertentu;
- bagaimana timezone offsets/normalisasi dibandingkan secara canonical;
- apakah valid-but-postdated row menjadi hot, quarantine, atau archive anomaly;
- bagaimana baseline `T0` dan copied activity `[T0,H)` exactly-once bila business timestamps tidak monotonic terhadap PK.

Tanpa jawaban tersebut, tiga implementasi wajar tetap menghasilkan double-count `0`, gap `8`, atau detail hilang seperti probe R21, walaupun aggregate oracle `+10/-4/-2=4` kebetulan benar pada satu skenario.

**Required amendment:**

1. Definisikan dua boundary orthogonal: `ingestion_boundary` physical/membership untuk completeness dan `business_time_boundary` untuk classification/reporting.
2. Definisikan canonical timestamp grammar dan comparator lintas semua date/time columns per table; original string tetap preserved, canonical instant hanya untuk classification.
3. Definisikan exactly-once partition untuk backdated/postdated/exact-boundary/malformed rows. Unknown ordering harus fail-closed/quarantine, bukan heuristic.
4. Oracle harus membedakan aggregate benar-kebetulan versus row-detail correctness; negative fixtures double-count/gap wajib gagal.

### CF-F4 — Partition semantics tidak dibawa artifact sealed; EM6/EM7/current downstream tidak dapat membedakan activity, baseline evidence, dan reference copy

**Verdict: FATAL — downstream correctness/interface.**

Desain meng-copy rows pre-cutoff yang mempengaruhi opening state sebagai `BASELINE_EFFECT` dan rows FK-only sebagai `REFERENCE_COPY` (`copy-forward-engine-design-2026-12.md:128-137`, `:164-173`). Tetapi labels itu tidak menjadi schema nyata target. `_cf_*` justru dibersihkan sebelum EM6 (`copy-forward-engine-design-2026-12.md:488-502`, `:637-649`). Tidak ada artifact schema wajib yang menjamin row-level partition map ikut dalam artifact pair.

Ini fatal karena downstream current HEAD adalah full-table consumer:

- EM6 membaca seluruh `movements`, `sale_documents`, `payment_allocations`, `cash_sessions` tanpa partition predicate (`src/db/exact-money-em6-migration.ts:282-389`).
- EM7 menolak coverage mismatch `countRows(source) != countRows(staging)` dan membaca full source/staging (`src/db/exact-money-em7-migration.ts:158-176`).
- `stock_balance_projection` runtime di seed/trigger dari seluruh movements (`src/db/schema.ts:660-692`), sedangkan desain copy-forward membutuhkan reconstruction baseline-aware yang berbeda (`copy-forward-engine-design-2026-12.md:213-220`).

Dengan demikian rows yang physically copied “hanya untuk evidence/reference” tidak dapat dibedakan dari aktivitas exact baru. Jika downstream memperlakukan semuanya sebagai activity, baseline+rows dapat double-count. Jika downstream membuangnya, lineage/audit hilang. Jika downstream gagal karena coverage mismatch, target tidak benar-benar “siap menjadi input EM6”.

**Required amendment:**

1. Artifact pair wajib memuat signed/content-addressed **row-partition manifest** canonical: `(table_name, primary_key_canonical, partition, reason_codes, closure_path_digest, baseline_equation_ref)` untuk setiap copied row, plus complement count/digest untuk archive-only rows.
2. Desain harus mendefinisikan consumer contract Lane 18/WS-02 sebelum Lane 21 dispatch: apa yang EM6 scan, apa yang EM7 rebuild, apa yang projections treat as economic activity, dan apa yang hanya evidence/reference.
3. Jika EM6 streaming tetap full-table, desain harus mengakui bahwa target copy-forward bukan input valid sampai EM6/EM7 boundary-aware. Jangan menempatkan chain smoke sebagai acceptance Lane 21 tanpa amendment dependency tersebut.
4. Alternatif fisik yang aman harus dievaluasi: activity-only operational tables plus separate evidence/reference tables/namespaces, dengan schema migration owner-approved. Jangan menyamar dalam schema identical tanpa metadata authoritative.

### CF-F5 — Conservation equation baseline sebagaimana ditulis incoherent; baseline artifact interface masih undefined

**Verdict: FATAL — baseline consistency/economic proof.**

Section 12.2 menyatakan quantity conservation sebagai `BASELINE_EFFECT + hot EXACT_ACTIVITY_COPY` mereproduksi full quantity (`copy-forward-engine-design-2026-12.md:533-541`). Tetapi `BASELINE_EFFECT` di section 5 adalah label untuk **rows pre-cutoff yang ikut karena closure**, bukan aggregate seluruh rows pre-cutoff yang membentuk opening state. Rows archive-only yang tidak ikut closure tetap mempengaruhi qty/cost pada `T0`. Karena itu:

- jika `BASELINE_EFFECT` berarti copied rows saja, equation undercounts karena archive-only movements tidak ada;
- jika `BASELINE_EFFECT` berarti seluruh aggregate baseline, ia bukan row partition dan tidak dapat diverifikasi dengan row counts/hashes yang sama;
- jika opening baseline adalah artifact terpisah WS-03c, equation harus menyebut artifact itu secara eksplisit, bukan label row.

Cost bahkan lebih sensitif. Legacy moving average membaca seluruh movement history, costed qty, dan cost sum (`src/posting.ts:438-457` sebagaimana juga dikutip desain archive-cutoff), sedangkan stock projection trigger hanya menjumlah qty per item/location (`src/db/schema.ts:678-692`). Menyalin subset movement tidak dapat melanjutkan moving average tanpa numerator/denominator/costed-quantity baseline exact per grain yang benar.

Desain mengakui baseline artifacts milik WS-03c tetapi tidak mendefinisikan input contract yang cukup untuk verifier WS-03d. Ini membuat acceptance “economic conservation pass” tidak implementable.

**Required amendment:**

1. Definisikan baseline artifact schema/version sebagai input first-class: per `(item_id,location_id)` qty exact/scaled, costed qty, cost sum/numerator/denominator atau representation moving-average yang disetujui WS-01, source highwater/membership digest, row aggregate hash, dan algorithm version.
2. Definisikan partition complement exactly-once untuk **semua source rows**, termasuk `ARCHIVE_ONLY_DETAIL accounted_in_baseline`, bukan hanya copied rows.
3. Tulis equation formal dengan as-of yang benar, misalnya `baseline_at_T0 + exact_activity_[T0,H) == archived_state_at_H` per invariant grain, dengan semantics inclusive/exclusive timestamp dan transfer/reversal/opname adjustment yang eksplisit.
4. Conservation harus per item/location untuk qty dan per cost grain yang disetujui untuk cost; jangan mengklaim company-wide aggregate cukup.
5. WS-03d harus fail-closed bila artifact/input contract WS-03c tidak ada; lane prompt tidak boleh menyiratkan verification ini dapat dibangun dari prose saja.

### CF-F6 — Integer/rowid/AUTOINCREMENT reuse bukan hanya runtime detail; enforcement path circular dan tidak executable

**Verdict: FATAL — id preservation/global uniqueness.**

Desain benar mengidentifikasi risiko selective copy terhadap idempotency keys dan integer highwater (`copy-forward-engine-design-2026-12.md:437-452`), tetapi solusinya berhenti pada manifest eksternal dan kalimat “runtime/final migration wajib membuktikan enforcement”. Itu bukan enforcement. HEAD memiliki AUTOINCREMENT pada tabel selective/lineage nyata seperti `audit_events` (`src/db/schema.ts:380-381`) dan `attachment_events` (`src/db/attachment-migration.ts:107-108`), serta banyak integer PK non-AUTOINCREMENT selective seperti movements/payment/cash/fraud. `sqlite_sequence` bukan bagian klasifikasi/copy plan.

Selective copy dapat membuat tail archive-only tidak ada di target. Setelah chain migration/runtime mulai menulis, SQLite dapat mengalokasikan id yang sudah dipakai archive. Manifest tidak mencegah apa pun; ia hanya membuktikan bahwa risiko diketahui.

Ada juga circular gate: Lane 21 diminta membuktikan “executable registry/integration path” (`21-copy-forward-engine.md:192-195`), tetapi desain menyatakan enforcement runtime/final operational DB berada di luar artifact WS-03d dan merupakan owner-authorized step lain (`copy-forward-engine-design-2026-12.md:447-452`). Dengan dependency itu, Lane 21 tidak dapat memenuhi acceptance sendiri.

**Required amendment:**

1. Pisahkan tiga tingkat key risk: SQLite rowid/AUTOINCREMENT, business idempotency keys, document numbering sequences. Masing-masing butuh enforcement berbeda.
2. Untuk AUTOINCREMENT/rowid, final migration chain harus memiliki step owner-authorized yang men-set `sqlite_sequence`/allocator highwater sebelum write pertama, atau runtime harus memakai explicit highwater allocator gate. Test executable wajib membuktikan insert pasca-cutover tidak reuse archive ID.
3. Idempotency registry harus machine-derived dari seluruh UNIQUE constraints/indexes plus runtime logical keys, termasuk collation (`NOCASE`), composite keys, partial unique indexes, dan NULL semantics.
4. Lane prompt harus mengubah acceptance menjadi input dependency yang jelas: Lane 21 memproduksi registry/manifest; final migration/runtime lane lain membuktikan enforcement. Jangan menyatakan production GO mungkin sebelum artifact enforcement tersebut ada.

### CF-F7 — Finalization/cleanup tidak crash-atomic; setelah `_cf_*` drop tidak ada resume authority

**Verdict: FATAL — crash/resume correctness.**

Batch atomicity kuat pada level copy: rows dan `_cf_batch` commit bersama (`copy-forward-engine-design-2026-12.md:470-486`). Tetapi finalization adalah multi-object, multi-filesystem process: verification, trigger restore, `_cf_final_gate`, checkpoint, export `_cf_*`, drop `_cf_*`, schema hash, manifest eksternal (`copy-forward-engine-design-2026-12.md:488-502`). Tidak ada transaction yang mencakup SQLite target dan evidence manifest filesystem.

Setelah `_cf_*` dibersihkan tetapi sebelum manifest final atomically published, target tidak lagi memuat control authority. File memang tidak eligible karena `SEALED` adalah artifact pair, tetapi desain tidak menjelaskan apakah state ini boleh resume, harus full reverify, atau harus discard. Kill matrix meminta pre/during/post seal (`copy-forward-engine-design-2026-12.md:504-515`) tanpa expected outcome per crash window. Implementer dapat dengan mudah “resume” dari target yang schema-nya sudah final tetapi provenancenya tidak lengkap, lalu menandatangani manifest tanpa mengulang verification pasca-cleanup.

**Required amendment:**

1. Tambahkan finalization state machine/idempotent journal di evidence directory dengan fsync/atomic rename ordering, distinct dari `_cf_*` target.
2. Definisikan outcome eksplisit setiap crash window: sebelum export, sesudah export sebelum drop, selama drop, sesudah drop sebelum manifest, sesudah manifest temp tapi sebelum rename, sesudah rename.
3. Jika crash terjadi setelah `_cf_*` drop dan sebelum final manifest, pilihan aman default harus **discard atau full reverify/reseal**, bukan resume berbasis asumsi.
4. Manifest final harus atomic create/rename, hash target setelah close/checkpoint final, dan mencatat fsync/checkpoint evidence.
5. Kill matrix harus menguji exact expected state, bukan hanya “program tidak crash”.

### CF-F8 — Attachment/blob copying belum menangani external-file consistency, quarantine layout, dan archive-object resolution

**Verdict: FATAL — attachment evidence correctness/security.**

Database SQLite snapshot tidak membekukan file attachment eksternal. Desain hanya menyebut copy file streaming+SHA-256 dan temp+atomic rename (`copy-forward-engine-design-2026-12.md:231`, `lane-prompts/post-migration/21-copy-forward-engine.md:117-123`). Itu tidak cukup pada schema/runtime HEAD:

- `attachment_blobs.storage_key` immutable dan canonical object key dihasilkan sebagai `objects/<sha2>/<sha4>/<sha>` (`src/db/attachment-migration.ts:4-18`, `src/attachments/storage.ts:172-180`).
- Quarantine memindahkan bytes ke generated quarantine area; `storage_key` tetap canonical object key karena immutable (`src/attachments/storage.ts:228-245`). Backup artifact code sudah memiliki resolver khusus: canonical object authoritative jika ada; active missing fail; quarantined jatuh ke resolver quarantine (`src/backup/attachment-artifact-copy.ts:252-275`, `src/backup/attachment-artifact-copy.ts:397-407`). Copy-forward design tidak mengadopsi invariant itu.
- Attachment links polymorphic hanya menunjuk `sale_document`/`payment_allocation`; resolver runtime melempar invalid target bila object tidak ada lokal (`src/attachments/object-registry.ts:18-32`). Jika active attachment menunjuk sale archive-only, “boleh archive-only dengan class benar” tidak menjelaskan bagaimana runtime/access control bekerja.
- Desain path preflight menyebut Unicode/case tetapi tidak mewajibkan canonical storage-key validation, regular-file/symlink/reparse checks, containment, hardlink/sparse behavior, atau hash-before/after read snapshot consistency.

**Required amendment:**

1. Adopsi resolver invariant backup artifact sebagai normative: validate canonical storage key format; canonical object path authoritative; symlink/non-file/reparse escape fail-closed; active missing fail; quarantined resolution harus deterministic dan diverifikasi hash/byte size.
2. Bekukan/inventory attachment root sebagai bagian snapshot boundary: count/bytes/hash manifest sebelum copy, revalidate final, dan fail bila file berubah/hilang selama window kecuali state change tersebut memang direconcile pada `S_final`.
3. Definisikan archive-object reference contract untuk attachment links ke archive-only sale/payment, termasuk access-control behavior sebelum bridge ada. Jika target object wajib lokal, closure harus menariknya sebagai `REFERENCE_COPY`; jika tidak, bridge/runtime harus menjadi hard dependency.
4. Streaming file copy harus menghindari full-file `readFileSync` bahkan bila precedent lama memakainya; hash read dan copy write harus chunked, sparse/missing/corrupt status machine-readable, temp+rename+fsync.

## 3. Nonfatal findings dan amendments wajib

### CF-N1 — Topological skeleton benar pada HEAD, tetapi wave mapping bukan proof dan tidak boleh menjadi implementation shortcut

**Verdict: NONFATAL — pass with amendments.**

Skeleton L0–L5 cocok dengan graph introspection HEAD dan graph lintas-tabel acyclic. Namun desain sendiri benar bahwa order harus schema-derived (`copy-forward-engine-design-2026-12.md:235-244`). Copy waves W1–W9 hanya operator grouping (`:305-320`); mereka tidak boleh dipakai sebagai ordering proof karena dalam satu wave ada dependencies multi-level. Self-edge ordering harus row-level parent-before-child, dan nullable self-edge/correction+reversal harus digabung sebagai graph edges.

**Amendment:** emit machine-readable graph digest, topological levels, skipped no-copy nodes, intra-table self-edge topological proof, dan cycle certificate/failure reason sebagai evidence. Test mutation schema harus fail pada tabel/edge baru yang unclassified.

### CF-N2 — FK/id preservation principle benar, tetapi FK deferment dan retraction perlu exact semantics

**Verdict: NONFATAL — pass with amendments.**

No-remap adalah keputusan benar karena journal/source refs, audit, attachments, dan payload hash memakai ID asli. `PRAGMA defer_foreign_keys=ON` memang dapat menunda immediate FK dalam satu transaction di SQLite, tetapi hanya menutup parent/child yang sama-sama commit dalam transaction itu. Ia tidak dapat menutup parent batch berikutnya; desain sudah menyadari ini (`copy-forward-engine-design-2026-12.md:297-304`).

**Amendment:** untuk self-referencing tables, buktikan row-level DAG/order sebelum copy; jangan gunakan deferment sebagai justification normal. Untuk selection retraction, tetapkan apakah delete dilakukan reverse-topological per batch atau satu deferred transaction per dependency closure, serta bagaimana partial retraction di-resume tanpa meninggalkan FK violation sementara di luar transaction.

### CF-N3 — Keputusan anti-CTAS benar, tetapi batch `INSERT SELECT` belum cukup ketat

**Verdict: NONFATAL — pass with amendments.**

Penolakan CTAS production tepat karena CTAS kehilangan constraints/indexes/triggers/defaults. Explicit-column `INSERT SELECT` adalah arah benar. Namun template `WHERE object_key > ?last_key ORDER BY object_key LIMIT` tidak cukup untuk composite keys, collation-sensitive TEXT keys, dan copy_sequence self-references tanpa materialized ordering table. Desain menyebut solusi tetapi belum menjadikannya invariant. Batch digest juga source-only; target roundtrip baru dibuktikan di full verification akhir.

**Amendment:** canonical key encoding/tuple comparison per PK type/collation; materialized ordered key table untuk composite/self refs; per-batch target re-read digest atau SQL-level digest yang type-stable; explicit statement bahwa `ORDER BY` berada pada key materialization/read side, bukan diasumsikan mengatur insertion physical order; snapshot binding harus membuat double-scan dan insert membaca rows identical.

### CF-N4 — Trigger posture benar secara konsep, tetapi migration-load schema reconstruction dan restore proof belum specified

**Verdict: NONFATAL — pass with strong amendments.**

Menghilangkan seluruh DML triggers selama bulk load adalah solusi realistis karena projection trigger dan runtime validation memang tidak sesuai selective historical copy (`src/db/schema.ts:678-692`, `src/db/receivables-outstanding-projection-migration.ts`, `src/db/bundle-out-guard-migration.ts`). Namun “schema-only reconstruction atau scrub seed rows” belum punya canonical algorithm. Migration chain HEAD mencampur DDL dan seed DML dalam satu transaction migration (`src/db/schema.ts:763-794`); scrub dapat meninggalkan side effects seperti sequence/highwater/page layout, sedangkan handwritten schema-only reconstruction dapat drift.

**Amendment:** definisikan canonical object inventory untuk tables/indexes/views/triggers/checks/FKs dan hash migration-load vs final baseline. Trigger recreation harus menggunakan DDL exact dari authoritative inventory, dengan test byte/text equality after normalization yang dijelaskan. Scrub manifest harus memuat seed rows, reverse-topological order, dan effect on sqlite_sequence/highwater.

### CF-N5 — Hash verification masih under-specified untuk SQLite type fidelity

**Verdict: NONFATAL — critical specification gap.**

Desain benar menolak count-only verification dan file-hash-only proof. Tetapi canonical row hash belum mendefinisikan encoding untuk integer di luar range JS safe integer, REAL bit representation/round-trip legacy, TEXT Unicode bytes versus logical string, BLOB, NULL, composite keys, SQLite collation, dan nilai yang dibaca lewat affinity. Karena exact-money migration sangat bergantung pada representation legacy, ambiguitas ini dapat membuat hash pass pada nilai yang berbeda atau fail pada nilai yang sama.

**Amendment:** tulis canonical database value encoding versioned per SQLite storage class dan column affinity; gunakan BigInt-safe reads; definisikan key ordering composite/collation; sertakan golden vectors type-roundtrip. Full verification tetap wajib, tetapi per-batch target digest dibutuhkan untuk fail-fast.

### CF-N6 — Memory invariant benar, tetapi belum ada proof model

**Verdict: NONFATAL — proof required.**

Larangan `.all()`, Map/Set seluruh rows, dan string seukuran table tepat (`copy-forward-engine-design-2026-12.md:552-565`), tetapi itu daftar anti-pattern, bukan proof. Closure fixpoint SQL dapat membentuk large intermediate temp b-trees; page cache/statement cache/attachment file streams/evidence compression juga mengonsumsi memory. Tidak ada complexity matrix per phase.

**Amendment:** untuk setiap phase, tulis input yang boleh linear terhadap apa (disk boleh linear, heap harus O(batch + concurrent streams)); tunjukkan query iteration API, cursor lifetime, temp store behavior, max batch bytes, compression implementation, dan measured RSS/heap/external. `--max-old-space-size=512` hanya budget awal; harus dibuktikan dengan adversarial closure inflation, bukan fixture rata-rata.

### CF-N7 — Disk formula benar sebagai checklist awal tetapi incomplete/unproven

**Verdict: NONFATAL — proof required.**

Formula memuat archive/target/WAL/workspace/evidence/attachment/margin (`copy-forward-engine-design-2026-12.md:566-584`), tetapi belum memuat SQLite temp b-trees, workspace WAL/index growth, file temp attachments, final checkpoint copy/backup rollback, sparse files, compressed versus uncompressed evidence, filesystem allocation granularity, dan disposable copies. Safety margin 25% adalah engineering guess, bukan proof.

**Amendment:** disk model harus per phase dan per filesystem, dengan worst-case closure inflation, measured index amplification, WAL peak per wave, temp artifact peak, rollback retention, dan machine-readable preflight reasons. Rehearsal harus mengukur peak, bukan hanya final size.

### CF-N8 — Path preflight berguna tetapi harus mengikuti actual generated storage dan Windows reparse semantics

**Verdict: NONFATAL — hardening required.**

`<240` chars adalah conservative engineering guard yang baik, tetapi desain belum mengikat actual canonical attachment object/quarantine layout. HEAD sudah memiliki containment/canonical path enforcement untuk attachment storage (`src/attachments/storage.ts:83-100`) dan backup artifact copy (`src/backup/attachment-artifact-copy.ts:252-275`). Copy-forward harus reuse invariant itu, bukan hanya mengukur panjang path.

**Amendment:** preflight matrix wajib mencakup drive roots, junction/symlink refusal, Unicode normalization/case-insensitive collision, deepest active/quarantine object, temp rename/atomic replace, SQLite `-wal/-shm`, long-path probe end-to-end untuk Node dan sqlite, serta exact failure codes.

### CF-N9 — Read-only security masih berupa intent, bukan executable boundary

**Verdict: NONFATAL tetapi hard dependency P0.**

Desain benar melarang mutation source dan mengatakan engine read-only (`copy-forward-engine-design-2026-12.md:24-31`, `:324-329`). Tetapi enforcement bergantung pada substrate Lane 19 yang belum ada. R21 sebelumnya membuktikan opener durable produksi writable, membuat process-lock sidecar, mengatur WAL, dan checkpoint pada close (`src/db/durability.ts:70-82`, `src/db/durability.ts:154-186`).

**Amendment:** input acceptance copy engine harus membuktikan snapshot/copy dibuka melalui dedicated read-only path, hash before/after read, tidak ada process-lock/write/checkpoint side effects, file permissions/encryption/copy-handling sesuai owner policy, dan tidak ada fallback ke durable writable opener. Jika proof itu absent, STOP tetap wajib — seperti sudah disebut — tetapi harus menjadi executable precondition artifact, bukan prose.

### CF-N10 — Rollback/cleanup direction benar tetapi data-protection dan evidence destruction semantics belum executable

**Verdict: NONFATAL — amendment required.**

Restore-only rollback setelah cutover adalah posture yang benar; tidak ada reverse SQL/merge otomatis. Pre-cutover rollback juga aman secara logika karena source tidak ditulis. Namun shadow target berisi production secrets/financial data/auth references. Cleanup hanya menyebut encryption/access/destruction evidence secara umum (`copy-forward-engine-design-2026-12.md:627-650`).

**Amendment:** definisikan inventory semua disposable copies, encryption-at-rest, ACL, retention duration, destruction method, secure-delete limits pada SSD/copy-on-write filesystem, owner witness signature, dan rollback drill yang membuktikan writes pasca-cutover masuk quarantine/replay procedure.

### CF-N11 — Idempotency registry specification belum cukup untuk schema nyata

**Verdict: NONFATAL — design completion required.**

Desain mencakup banyak key kinds, tetapi registry belum menjelaskan bagaimana menangani composite unique keys, partial unique indexes, SQLite `NULL` distinct semantics, `COLLATE NOCASE` (`banks.name` memakai `COLLATE NOCASE` pada `src/db/schema.ts`), generated sequence state, ataupun keys yang tersebar dalam JSON payload/hash. Registry eksternal juga bukan enforcement.

**Amendment:** generate registry spec dari `sqlite_master` index metadata plus manual logical-key overlay versioned. Setiap entry harus memuat normalization/collation rule, composite tuple encoding, partial-index predicate, source partition, dan collision semantics. Runtime enforcement tetap gate CF-F6.

### CF-N12 — Lane prompt memiliki dependency/acceptance inconsistency

**Verdict: NONFATAL — lane prompt must be amended before dispatch.**

Lane prompt benar membuka dengan owner gate dan freeze. Namun beberapa acceptance saling bertentangan atau prematur:

- chain smoke ke EM6 streaming diminta sebagai test 20 (`21-copy-forward-engine.md:177`) padahal WS-02 adalah precondition/implementation lane lain dan copy-forward design belum mendefinisikan partition-aware consumer contract (CF-F4);
- acceptance meminta executable registry/integration path padahal enforcement final runtime berada di luar WS-03d (CF-F6);
- test “100k/250k/500k/1M bila environment mendukung” dapat menjadi escape hatch tidak terukur kecuali exact environmental failure wajib didokumentasikan;
- output wajib mencakup implementation+tests+integration evidence, tetapi freeze implementation saat ini belum dibuka.

**Amendment:** rewrite acceptance sebagai dependency matrix: apa yang Lane 21 buktikan sendiri, apa yang input artifact dari WS-02/WS-03b/c/e, apa yang tetap owner gate. Chain smoke hanya boleh menjadi post-integration acceptance setelah Lane 18 owner-authorized, bukan completion criterion tunggal Lane 21.

### CF-N13 — Classification exhaustive tetapi beberapa class semantics masih questionable

**Verdict: NONFATAL — owner/domain review required.**

Classification memang exhaustive 111/111, tetapi exhaustive bukan synonymous correct. Beberapa contoh yang memerlukan domain proof:

- `auth_login_throttle` di `FULL_REFERENCE` membawa security abuse state; mungkin benar untuk continuity, tetapi perlu threat-model justification.
- `accounting_posting_rule_sets/lines` diperlakukan full current reference padahal versioned immutable lineage; final reconcile harus append-only aware.
- `customer_merge_plans/members` adalah evidence/history, bukan hanya current master.
- backup config/key epochs adalah owner decision yang sudah dicatat, tetapi owner decision harus mengubah classification secara eksplisit sebelum implementation.

**Amendment:** tambahkan rationale per table yang mencakup mutability, sensitivity, economic effect, operational continuity, archive reachability, dan owner decision dependency. Unknown future table harus fail-closed.

### CF-N14 — Archive/hot closure inflation diakui tetapi tidak ada hard decision budget

**Verdict: NONFATAL — operability risk.**

Design jujur bahwa closure dapat membuat hot copy mencapai jutaan rows (`copy-forward-engine-design-2026-12.md:37-47`). Namun tidak ada abort/decision rule bila reference closure pada production ternyata menarik sebagian besar 10 tahun history. Pada titik itu copy-forward kehilangan benefit tetapi rehearsal baru menunjukkannya terlambat.

**Amendment:** preflight production histogram harus menghasilkan closure-inflation estimate dengan confidence dan hard owner decision thresholds: GO 14d, renegotiate window, fallback chunked full migration, atau NO-GO. Threshold tidak boleh diputus agent.

## 4. Verdict per attack surface yang diminta

| Attack surface | Verdict | Ringkasan |
|---|---|---|
| Selection graph | **FATAL** | Closure prinsip benar, tetapi canonical per-table rules tidak total; polymorphic/plain refs belum executable (CF-F2). |
| Topological order | **NONFATAL/pass with amendments** | Skeleton cocok schema HEAD dan acyclic; harus machine-derived, waves bukan proof (CF-N1). |
| FK/id preservation | **FATAL** | No-remap benar, tetapi rowid/AUTOINCREMENT/highwater enforcement circular/absent (CF-F6); deferment/retraction perlu exact semantics (CF-N2). |
| Baseline consistency | **FATAL** | Conservation equation mencampur copied rows dan aggregate baseline; cost/qty baseline artifact undefined (CF-F5). |
| Crash/resume | **FATAL** | Batch atomicity baik, tetapi finalization/cleanup multi-step tidak crash-atomic dan post-drop state undefined (CF-F7). |
| Hash verification | **NONFATAL critical gap** | Full verification benar sebagai prinsip, tetapi canonical type encoding dan target-side per-batch digest belum specified (CF-N5). |
| CTAS/insert semantics | **NONFATAL pass with amendments** | Anti-CTAS benar; keyset/composite/self-ref materialization dan target digest harus diperketat (CF-N3). |
| Schema/index drift | **NONFATAL critical gap** | Trigger omission/restore disadari, tetapi schema-only/scrub/inventory hash algorithm belum ada (CF-N4). |
| Disk/memory proof | **NONFATAL proof absent** | Anti-pattern list benar tetapi bukan complexity/measured proof; disk formula incomplete (CF-N6/N7). |
| Archive/hot split | **FATAL** | Boundary timestamp/ingestion exactly-once masih unresolved; partition metadata hilang sebelum downstream (CF-F3/F4). |
| Path preflight | **NONFATAL hardening required** | Panjang path tidak cukup; containment/generated attachment layout/reparse/Unicode harus normative (CF-N8, CF-F8). |
| Rollback/cleanup | **NONFATAL amendment required** | Restore-only benar, tetapi data-protection/destruction evidence belum executable (CF-N10). |
| Security read-only | **NONFATAL hard dependency** | Intent benar, tetapi executable read-only substrate masih eksternal/absent; harus menjadi input proof (CF-N9). |
| Attachment evidence | **FATAL** | External file snapshot/quarantine/object-resolution semantics tidak lengkap (CF-F8). |

## 5. Required amendments sebelum Lane 21 boleh dispatch

Minimum amendment set yang harus masuk dokumen desain/lane prompt, bukan hanya catatan review:

1. **Mutable selective reconcile spec** untuk CF-F1, termasuk fixture state-change between online pre-copy and final freeze.
2. **Per-table canonical selection matrix** untuk seluruh selective tables, termasuk `posting_requests`, opening balances, settlement/drawer evidence, adjustments, fraud sale evidence, polymorphic refs, dan partition precedence.
3. **Boundary canonicalization spec** yang memisahkan ingestion completeness dan business-time classification serta mendefinisikan exact/backdated/postdated/malformed rows.
4. **Signed row-partition manifest + downstream consumer contract** agar `EXACT_ACTIVITY_COPY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, dan archive-only complement tidak hilang saat `_cf_*` dibersihkan.
5. **Baseline artifact schema/equations** dari WS-03c yang cukup untuk qty dan moving-average cost per grain; WS-03d fail-closed bila artifact/version mismatch.
6. **Executable highwater/id enforcement plan** untuk rowid/AUTOINCREMENT/business idempotency/document sequences, dengan dependency ownership yang jelas.
7. **Finalization state machine/crash matrix semantics** yang mencakup post-`_cf` drop filesystem/SQLite windows dan atomic manifest publication.
8. **Attachment snapshot/resolver/security spec** mengikuti canonical generated storage dan quarantine behavior HEAD.
9. **Canonical database value encoding** untuk row hash/type fidelity plus per-batch target digest fail-fast.
10. **Memory/disk complexity and measurement model** per phase, termasuk closure-inflation worst case dan exact environmental failure reporting.
11. **Schema inventory/migration-load proof** untuk zero-row initialization, trigger omission/restoration, seed scrub, index/view/trigger final equivalence.
12. **Lane prompt dependency rewrite** agar chain smoke EM6, runtime enforcement, scale harness, dan owner gates tidak circular atau silently skippable.

## 6. Kesimpulan

Copy-forward tetap arah yang masuk akal untuk produksi ±2,9 juta sales karena monolithic migration memang tidak feasible. Tetapi desain execution engine saat ini masih berada di tingkat “good architectural intent”, belum “implementable correctness contract”. Masalah paling berbahaya bukan batching SQLite itu sendiri; batching/checkpoint justru bagian yang paling kuat. Masalah fatal ada pada **semantics boundary**: mutable state yang berubah, partition labels yang tidak sampai ke consumer, baseline yang belum punya equation coherent, timestamp/ingestion exactly-once, ID reuse, finalization filesystem atomicity, dan attachment external consistency.

Lane 21 tidak boleh dibuka untuk implementation sampai amendment di section 5 menjadi bagian authoritative dari desain. Setelah amendment, design perlu adversarial re-review terhadap fixtures yang benar-benar mengeksekusi kasus mutable-state/backdated/baseline/retraction/kill/attachment sebelum owner diminta mempertimbangkan production rehearsal.
