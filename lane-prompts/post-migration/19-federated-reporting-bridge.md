# Lane 19 — Federated Exact Reporting Bridge WS-03e

Kamu lane implementasi `post-migration-19-federated-reporting-bridge` untuk repo `kasir-sendiri`. Walaupun berada di folder `post-migration/`, lane ini adalah **WS-03e pre-migration blocker P0** untuk archive-cutoff. Tugasmu mengimplementasikan desain authoritative `docs/ops/federated-reporting-bridge-design-2026-12.md` sehingga laporan lintas archive/exact tetap exact, ber-provenance, performant pada data 10 tahun, dan fail-closed bila archive/projection/boundary belum sealed.

Prompt ini adalah dispatch fokus WS-03e. Ia tidak menghapus parent `lane-prompts/post-migration/19-cutoff-security-implementation.md`, yang tetap mencakup closure R21 menyeluruh. Nomor file mengikuti instruksi owner; jangan merenumber sendiri.

## PRECONDITION KERAS

1. **Owner gate dulu.** Lane ini hanya boleh mulai setelah Patrick eksplisit membuka freeze implementation untuk WS-03e dan menyatakan sequencing terhadap WS-03a–WS-03d serta parent cutoff-security lane. Jika freeze masih aktif atau sequencing belum jelas, STOP; jangan mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
2. Wajib sebelum apa pun: jalankan `git remote -v` dan pastikan mengarah `rinopatrick/kasir-sendiri`. Jika bukan, STOP dan laporkan mismatch.
3. Baca `AGENTS.md`. Invoke skill lifecycle yang relevan. Implementation wajib TDD red-green-refactor dan serial: maksimal satu writing implementation context; tidak ada parallel write subagent. Review/research subagent hanya read-only bila Patrick mengizinkan.
4. Baca lengkap sebelum coding:
   - `docs/ops/federated-reporting-bridge-design-2026-12.md` — source of truth lane ini;
   - `docs/ops/cutoff-security-hardening-2026-12.md` khususnya R21-01..R21-06;
   - `docs/ops/archive-cutoff-migration-design-2026-12.md` bagian reporting/export/evidence chain;
   - `docs/ops/cutoff-window-analysis-2026-12.md` khususnya piutang, reporting, opname, dan measurement wajib;
   - `docs/ops/pre-migration-program-r2-2026-12.md` khususnya WS-03e dan dependency WS-01/WS-02/WS-04;
   - `docs/reviews/migration-scaling-curve-2026-12.md` dan `docs/reviews/scale-revalidation-2026-12.md` untuk batas memory/index/performance;
   - `docs/decisions/0021-exact-money-evidence-signing-boundary.md`, `docs/decisions/0025-exact-money-semantic-snapshot-streaming.md`, `docs/decisions/0026-exact-money-evidence-export-streaming.md`;
   - `tests/archive-cutoff-characterization.test.ts` sebagai seed oracle, bukan sebagai implementation utuh.
5. Re-check HEAD aktual untuk semua line references. Jangan menyalin klaim line lama tanpa verifikasi.
6. Jangan menambah dependency tanpa persetujuan Patrick. Node menjalankan TypeScript langsung; tests mengimpor `.ts` dengan ekstensi eksplisit.
7. Jangan membocorkan private key material, secret, attachment bytes, HPP exact ke actor yang tidak berhak, internal path operator-facing, atau detail cost yang dilindungi permission.
8. Commit incremental sesuai slice TDD. Push dilarang kecuali Patrick explicitly memerintahkan. `npm run verify` wajib hijau sebelum lane dilaporkan selesai.

## Misi

Implementasikan federated exact reporting bridge sesuai desain: sealed archive read-only → deterministic exact projection artifact+manifest → boundary-aware report router bersama exact operational DB. Crossing GL, trial balance, income statement, inventory valuation, kartu stok, piutang aging/open-items, clearing aging, opname variance, dan export harus reconcile exact terhadap full-history/full-conversion oracle pada fixture multi-tahun. Bila bridge belum lengkap, crossing/archive report fail-closed machine-readable; silent truncation atau live-only fallback dilarang.

## Keputusan yang tidak boleh dilanggar

1. **Exactly-once physical row identity.** Canonical identity `(sourceTable, sourceRowId)` harus complete/disjoint/tanpa duplicate. Timestamp bukan satu-satunya completeness mechanism.
2. **Baseline bukan activity.** Baseline inventory/accounting/clearing/receivable genesis tidak pernah tampil sebagai transaksi atau dijumlahkan lagi pada crossing yang sudah memakai archive opening/activity.
3. **Tidak ada raw union legacy REAL + exact units.** Archive facts diprojection ke integer exact minor/scaled units dan diverifikasi sebelum router membacanya.
4. **Boundary day konservatif.** Input date-grain yang ambiguous pada hari `B0` menghasilkan crossing yang dapat dibuktikan atau `REPORT_BOUNDARY_PRECISION_REQUIRED`; jangan menebak.
5. **Non-additive state tidak diunion sebagai angka final.** Running balance, moving average, clearing FIFO lots, outstanding piutang, balance sheet/cash position, inventory valuation, dan opname variance direkonstruksi sesuai oracle state.
6. **REFERENCE_COPY bukan aktivitas baru.** Untuk activity reports, original occurrence archive yang tampil; copy exact dipakai untuk operational/live state, bukan double-emission.
7. **Fail-closed provenance.** Missing/corrupt/incomplete projection, invalid manifest, partition gap/overlap/quarantine, atau hash mismatch menghasilkan error kode mesin sebelum rows/file valid dikembalikan.
8. **Streaming/bounded memory.** Tidak ada `.all()` tak terbatas, array/string canonical monolitik, atau full-result materialization untuk fact besar di builder/router/export.
9. **Permissions tidak berubah.** Federation tidak melewati location scope, cost visibility, blind opname rules, audit permissions, atau approval semantics.
10. **Tidak ada production GO claim.** Lane ini membuktikan bridge correctness/performance evidence; GO migration tetap gate owner/program.

## Amendment R2 yang menjadi kontrak implementasi

Desain `docs/ops/federated-reporting-bridge-design-2026-12.md` §0A adalah normatif dan menang atas frasa lama yang kontradiktif. Implementasi wajib mengikuti minimum dependency order berikut:

1. temporal/owner algebra dual-clock, timezone `Asia/Jakarta`, exact-`T0`, classifier dua-axis, dan policy backdate/postdate;
2. canonical structured identity, ingestion key/highwater bertype, copy lineage, exact-side partition contract, duplicate/precedence matrix termasuk opname `CASE_DETAIL`;
3. numeric/wire/hash contract: exact decimal strings, inventory rational cost, canonical JSON/CSV/digest;
4. state reconstruction interfaces: baseline+delta equations, migration-baseline lineage, global movement ordering, support matrix historical as-of;
5. exact-leg consistency epoch/snapshot isolation dan mutable-state provenance;
6. API/UI/export compatibility matrix, format negotiation, atomic two-phase export artifact;
7. audit projection/export chain dan backup/artifact verification lifecycle;
8. logical DDL v1 lengkap + query/index/performance matrix;
9. oracle expansion ber-test-id `FB-T01..FB-T16`;
10. owner scope decisions OD-1..OD-6.

Dedupe exactly-once wajib memahami `ARCHIVE_ONLY`, `EXACT_NEW`, `COPY_FORWARD_ACTIVITY`, `BASELINE_EFFECT`, `REFERENCE_COPY`, dan `QUARANTINED`; union naif archive+exact dilarang. Response/export wajib membawa selection partition counts/digests per leg dan total setelah precedence/dedupe. Export canonical memakai data file + sidecar manifest yang terbit atomically; client-generated crossing export tidak pernah success.

## Order implementasi yang diwajibkan

Ikuti order ini agar setiap slice punya red-green loop jelas. Jangan menulis seluruh arsitektur dalam satu commit besar tanpa test intermediate.

### 1. Contract, fixture, dan oracle lebih dulu

- Definisikan/implementasikan types kontrak normalized report request, classification dua-axis, provenance mutable/immutable, structured source identity/copy lineage, partition classes, dan error codes sesuai desain §0A.
- Bangun fixture multi-tahun deterministic dengan boundary day mixed, ancient open receivable, exact-`T0` per family, exact-owned backdated pre-only, archive-owned postdated post-only, malformed quarantine, transfer pair, reversal/correction lintas boundary, clearing lot archive yang dikonsumsi exact, opname active/posted, inventory rounded-cost/residual trap, midnight UTC↔Asia/Jakarta, concurrent exact write, original opening versus migration baseline, artifact TOCTOU/replacement, audit chain break, dan permission redaction totals.
- Implementasikan independent full-history oracle evaluator. Oracle tidak boleh memakai router federated sebagai satu-satunya sumber truth.
- Port/pertahankan golden characterization: federation row identity exactly-once, naive timestamp missing row `[5]`, overlap duplicate `[3]`, cost baseline exact vs rounded divergence 1 minor unit, dan evidence-chain archive→genesis→manifest→post-cutover.

### 2. Archive read-only dan projection builder streaming

- Implementasikan/integrasikan dedicated archive read-only opener sesuai R21-04 bila parent lane belum menyediakannya; jangan duplikasi implementasi bila sudah ada, tetapi konsumsi kontraknya.
- Builder offline membangun projection artifact SQLite exact-normalized dari verified archive copy. Streaming `iterate()`, batch transaction kecil, memory bounded, resume workspace binding input digest.
- Projection manifest v1 memuat boundary/archive/projection artifact ids, versions, highwaters, counts/digests, partition counts/digests, checkpoint digests, completeness, quarantine, validation artifact ids.
- Verification exactly-once dan conservation harus executable. Corruption satu byte, missing table/chunk, wrong environment, stale manifest, duplicate/gap identity, incomplete projection semuanya fail-closed.

### 3. Canonical boundary router

- Implementasikan normalisasi `(reportType, reportFamily, grain, from, to, asOf, filters, formatVersion, actorScope)` dan classification dua-axis `ARCHIVE_ONLY|EXACT_ONLY|CROSSING` berdasarkan semantic universe plus proof of ownership, bukan business date saja.
- Implementasikan merge deterministic, keyset pagination federated, exact bigint aggregate merge, provenance response, dan row/leg hash calculation.
- Implementasikan continuity rules §0A: ownership archive `<T0` / exact `>=T0`, economic-date filter sesuai report, baseline+delta equations `E0`/`T0`, global movement ordering/highwater, dan dedupe `BASELINE_EFFECT`/`REFERENCE_COPY` sebelum output.
- Boundary day precision wajib fail sesuai kontrak bila pembuktian exact tidak mungkin.

### 4. Accounting federation

- Trial balance dan income statement: aggregate per leg SQL exact bigint, merge per account/type, preserve asOf alias/conflict behavior.
- General ledger: opening/running continuity exact; detail lines ber-provenance.
- Balance sheet, cash flow, cash/bank position: point-in-time/running state continuity yang benar, bukan saldo final union.
- Clearing aging: unresolved lots baseline + exact replay untuk post-cutover; archive replay/checkpoint untuk pre-cutover. Jangan union bucket final.
- Journal list/detail: federated keyset pagination, reversal/correction lookup lintas boundary, provenance rows. Hilangkan offset/full-result materialization untuk federated format tanpa merusak compatibility yang masih disepakati.

### 5. Inventory valuation, kartu stok, dan opname

- Inventory valuation: implementasikan current dan historical as-of reconstruction final sesuai OD-1. `REPORT_ASOF_UNSUPPORTED` hanya intermediate-visible state; gunakan cost rational numerator/denominator exact plus conservation residual, bukan rounded average.
- Kartu stok: pushdown range/location/item ke projection/exact indexes; opening/running continuity; transfer direction benar; detail rows provenance; export streaming.
- Opname: session/detail union by `(sessionId,lineId)` dengan precedence exact untuk active/live sessions; book/cost highwater archive terbukti; variance amount/qty exact; total absolute variance setelah dedupe.
- Permission/redaction cost dan blind opname harus regression-tested.

### 6. Piutang state-set federation

- Current open/partial post-cutover dari exact operational DB tanpa batas umur.
- `includePaid=true`/historical export adalah union state: exact/live precedence + archive-only terminal rows. Dedupe by invoice identity sebelum totals.
- Document/payment detail direct lookup by canonical owner/current lineage; jangan scan semua include-paid lalu `.find`.
- Aging days-overdue exact calendar-day `Asia/Jakarta` pada federated-v2. Historical as-of final wajib reconstructible sesuai OD-1; intermediate unsupported harus fail eksplisit dan UI tidak misleading.
- Export aging streaming seluruh universe actor-visible; tidak ada pagination truncation tersembunyi.

### 7. Export, audit, dan backup integration

- Export v2: metadata crossing/boundary/timezone/artifact ids/hashes/conversion+report versions/row count+hash per leg/reconciliation totals/filter canonical harus machine-parseable. Gunakan data file + sidecar manifest atomic; CSV tanpa sidecar bukan evidence crossing.
- Export streaming berjalan two-phase ke temp artifact dalam consistent snapshot, seal+verify, lalu atomic publish; failure/retry/idempotency mengikuti `exportJobId` dan tidak meninggalkan file partial yang tampak valid.
- Audit export lintas genesis harus federated dari audit projection schema §0A atau fail-closed; predecessor chain archive terminal digest → exact genesis/baseline digest → boundary manifest → first post-cutover event diverifikasi sebelum rows emitted.
- Backup integration: tambahkan/menetapkan amendment manifest yang mengikat boundary manifest, exact DB snapshot, projection artifact coverage/reference, dan archive digest. Jangan mengklaim backup v2 HEAD sudah mencakup semuanya bila field belum ada.

### 8. Performance/index evidence

- Terapkan index projection v1 sesuai desain. Untuk hot exact DB, tambahkan index hanya setelah EXPLAIN regression membuktikan perlu.
- Bangun account/inventory/clearing checkpoints yang direcompute dan terhash.
- Ukur builder wall time, peak memory, batch count, disk workspace/projection; endpoint latency warm/cold; bytes payload; EXPLAIN setiap report family.
- Simpan evidence di `ops/` dengan nama jelas dan boundary synthetic/disposable. Jangan overwrite evidence lama.

## Test plan minimum

Semua wajib ada/pass sebelum lane dianggap implementation-complete:

1. Unit contract classification dua-axis archive/exact/crossing, boundary day `Asia/Jakarta`, unbounded range, exact-`T0` per family, backdated/postdated ownership proof, dan malformed input.
2. Exactly-once row identity: no missing/unexpected/duplicate; overlap/gap injection fail; `BASELINE_EFFECT`/`REFERENCE_COPY` tidak double-count dan partition counts/digests reconcile.
3. Projection builder streaming golden roundtrip, deterministic hash, resume/kill matrix, corruption/negative tests.
4. Crossing trial balance, income statement, GL, balance sheet, cash flow, cash/bank position, clearing aging reconcile exact ke full-history oracle.
5. Crossing inventory valuation/stock card/detail export current+historical reconcile exact; rounded-unit-cost/residual trap terdeteksi.
6. Piutang open-items/includePaid/aging/detail union precedence exact; ancient open invoice benar; export total benar dan tidak truncated.
7. Opname posted archive, active-boundary-posted-exact, dan new exact session variance/history benar.
8. Provenance JSON/detail/export manifest lengkap termasuk serving/origin owner, partition class/copy lineage, `exactStateEpoch`, partition counts/digests; UI badges/error states tested bila UI implementation masuk scope owner gate.
9. Permission regression: scoped location, cost hidden, blind opname, audit/export permissions.
10. Fail-closed negative matrix: unsealed archive, missing/corrupt/incomplete projection, invalid/wrong-environment manifest, partition quarantine/resolution, precision insufficiency, provenance hash mismatch, artifact TOCTOU/replacement, snapshot inconsistency, audit chain break, dan partial export tamper.
11. Performance regression: EXPLAIN evidence, bounded memory/static guard untuk pola monolitik, latency/bytes before-after pada fixture yang sama.
12. Backup/audit chain validation archive terminal digest → exact genesis/baseline digest → boundary manifest → first post-cutover event; export canonical bytes/sidecar hash diverifikasi.
13. `npm run verify` hijau.

## Acceptance criteria

Lane selesai hanya bila semua benar:

- federated outputs equal full-history oracle pada fixture multi-tahun untuk semua report families dalam scope;
- exactly-once provenance terbukti dan terlihat pada detail/export;
- baseline tidak double-count/missing/suppressed-salah dalam semua running/as-of oracle, termasuk original opening activity versus migration baseline effect;
- archive/projection/boundary tamper negative tests fail-closed dengan kode mesin yang benar;
- crossing export selalu membawa data file + sidecar manifest/provenance atomic; tidak ada partial valid-looking export;
- piutang/open-items tidak menjatuhkan ancient open state dan tidak double-count terminal/live identity;
- inventory cost continuation memakai exact rational numerator/denominator state dan rounding residual conservation;
- performance evidence menunjukkan query path indexed/streaming/bounded pada fixture multi-tahun dan tidak ada monolithic pattern baru;
- dokumentasi operator/dev yang berubah mencerminkan implemented truth, bukan aspirasi;
- `npm run verify` hijau;
- ringkasan final eksplisit memisahkan apa yang terbukti, apa yang belum, dan menegaskan bahwa production migration GO tetap belum diberikan.

## Out of scope

- Owner-approved perubahan cutoff length atau production GO.
- Implementasi WS-03a–WS-03d yang belum dibuka: profiling production, final partition migration engine, baseline derivation production engine, copy-forward executor.
- Perubahan signing key custody/backup encryption architecture di luar integration boundary bridge.
- Menghapus/menulis ulang evidence lama.
- Menaikkan heap Node atau menambah dependency sebagai substitute bounded streaming.
- Menjadikan 14 hari cutoff bukti safety tanpa rehearsal production copy.

## Risiko khusus

- **HIGH:** duplicate/gap pada boundary day karena input date-grain. Mitigasi: physical identity partition, conservative crossing, precision error.
- **HIGH:** baseline double-count pada GL/stock/inventory state. Mitigasi: oracle running continuity dan fixture rounded-cost/backdated.
- **HIGH:** clearing aging salah karena credit exact consumes archive debit lots. Mitigasi: unresolved lots baseline, bukan saldo net.
- **HIGH:** piutang includePaid union double-count atau ancient open hilang. Mitigasi: state-set precedence dan canonical invoice identity tests.
- **HIGH:** builder/router kembali monolitik pada 10 tahun data. Mitigasi: static guard, streaming tests, memory evidence.
- **MEDIUM:** provenance payload terlalu besar. Mitigasi: leg-level artifact metadata + row-level compact source fields.
- **MEDIUM:** semantic drift timezone stock card UTC slicing vs business date. Mitigasi: manifest timezone dan compatibility notes/tests eksplisit.

## Output wajib commit

1. implementation bridge/projection/router/export beserta schema/migration yang disetujui owner;
2. tests lengkap di atas dan fixture/oracle artifacts;
3. performance/scale evidence baru di `ops/` dengan batas synthetic/disposable jelas;
4. dokumentasi/runbook amendment implemented-truth yang diperlukan;
5. ringkasan `npm run verify` hijau, exact oracle coverage, performance measurements, dan deviation yang masih ada;
6. explicit note bahwa lane ini **bukan owner GO production migration**.

Lane prompt ini siap dispatch hanya setelah precondition owner gate di awal terpenuhi.
