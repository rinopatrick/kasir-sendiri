# Audit meta kualitas test suite — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


Lane: `audit-test-quality-meta`
Branch kerja: `x/audit-test-quality-meta`
Base audit: `origin/main` pada saat worktree dibuat (`8b3e52c`)
Sifat: audit test suite dengan freeze implementation. Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Satu perbaikan **test-only** untuk flake risk tinggi dilakukan terpisah di commit `9a5f9b9` (`test: harden EM-5 process-lock cleanup`).

## 1. Ringkasan eksekutif

Verdict meta: **test suite behaviorally kuat, tetapi semantic oracle dan harness lifecycle belum setara dengan kekuatan coverage-nya.**

Evidence baseline pada lane ini:

- `npm test`: **1895/1895 pass**, 0 fail, duration sekitar 56,7 detik. Angka ini adalah authoritative count pada base lane; brief menyebut 1.889, tetapi runner saat ini benar-benar mengeksekusi 1.895 test.
- Stress targeted terhadap 8 file multi-process/timing-sensitive (`exact-money-em5-rehearsal`, `exact-money-operator-entrypoint`, `receivables-concurrency`, `exact-money-em7-migration`, `exact-money-server-boot-smoke`, `adversarial-round18-probe`, `accounting-multiprocess-concurrency`, `edge-operational-r4`): **24/24 run pass** dalam 3 round paralel.
- Setelah fix EM-5, stress tambahan `tests/exact-money-em5-rehearsal.test.ts` paralel 3 round: **3/3 pass**.
- Inventaris statis: 225 file `tests/*.test.ts`, sekitar 57.053 baris pada tree setelah hardening EM-5; 25 file di `tests/helpers/`; suite canonical hanya pola top-level `tests/*.test.ts`.

Temuan prioritas tertinggi bukan bahwa suite saat ini merah, melainkan:

1. **P0 — green suite tidak berarti seluruh control pass.** Probe adversarial round 16–18 memuat **5 verdict `FAIL` dan 5 verdict `MIXED`** di nama test yang executable-nya tetap pass. Ini desain characterization yang disengaja dan didokumentasikan, tetapi secara meta menciptakan semantic inversion: `npm test` hijau dapat menyembunyikan control/security gap yang belum dispositioned.
2. **P0 — process lifecycle harness belum punya watchdog/konvensi seragam.** Ada 34 hit `spawn`/`spawnSync` di 19 file dan 12 hit `execFile` di 3 file. Banyak child-process integration tests tidak memiliki timeout eksplisit; bila child hang, `npm run verify` dapat hang daripada gagal diagnostik.
3. **P1 — static source assertion UI luas dan brittle.** 18 file `client-*.test.ts` membaca `src/client` lewat `readFileSync`; terdapat 58 referensi `readFileSync` ke `src/client` dan sekitar 168 assertion pola `source/panel/screen/styles.includes(...)`. Ini berguna sebagai guard transitional, tetapi banyak assertion mengunci implementasi string-internal, bukan behavior render/runtime.
4. **P1 — timing/flake risk terkonsentrasi pada real process, real clock, dan performance bound.** Risiko paling material sudah diperbaiki untuk EM-5. Residual risk utama: child watchdog gap, random port collision, writer-exclusion probe berbasis wall-clock overlap, dan performa p95 yang environment-dependent.
5. **P1/P2 — oracle lemah ada tetapi tidak sistemik.** Sampling menemukan 6 test `doesNotThrow`-only; 4 di antaranya di `posting.test.ts` benar-benar perlu oracle semantic tambahan. Sebaliknya, 34 test tanpa direct `assert.*` umumnya memakai assertion helper seperti `assertBackupFailure` atau invariant helper, sehingga tidak otomatis lemah.
6. **P2 — duplication terbesar adalah scaffolding, bukan test intent.** Edge rounds tidak menunjukkan duplikasi nama/intent yang berarti; overlap utama adalah harness multi-process dan fixture receivables/HTTP/attachment yang bisa dikonsolidasi.

## 2. Hubungan dengan audit existing

Audit ini sengaja tidak mengulang kesimpulan audit sebelumnya:

- `coverage-gap-analysis-2026-12.md` sudah memetakan gap coverage direct-vs-incidental, static UI assertions, dan fakta bahwa `tests/drill/` serta `tests/scale/` tidak masuk pola canonical `npm test`. Temuan topology itu masih terlihat pada lane ini dan diperlakukan sebagai inherited P0/P1 context, bukan temuan baru.
- `browser-qa-r3-2026-12.md` mencatat 3 failure awal sensitif load/timing pada `exact-money-em5-rehearsal`, `exact-money-operator-entrypoint`, dan `receivables-concurrency`, yang kemudian pass pada rerun. Lane ini menindaklanjuti dari sisi test reliability: stress targeted saat ini 24/24 pass, tetapi static lifecycle risk masih ada.
- `edge-case-findings-2026-12.md` sampai `r4` dan adversarial round reports dipakai untuk membedakan overlap intentional versus duplication scaffolding. Tidak ada re-audit domain bug di sini.
- Catatan user bahwa `identity-devices` flake sudah fixed di main dihormati; pola expiry di file itu diklasifikasikan residual low-risk, bukan open finding.

## 3. Metode dan batasan

Metode:

1. Inventory statis `tests/*.test.ts` dengan pola `setTimeout`, `setInterval`, `Date.now`, `performance.now`, `new Date`, `Math.random`, `randomUUID`, `spawn`, `spawnSync`, `execFile`, monkeypatch `Date.now`, dan cleanup `maxRetries`.
2. Sampling manual pada file dengan hit tertinggi dan pada file yang sebelumnya tercatat flaky.
3. Parsing heuristic test blocks untuk distribusi direct assertion dan kandidat `doesNotThrow`-only/zero-direct-assert. Hasil parser diverifikasi manual karena helper assertions tidak terlihat sebagai direct assertions.
4. Perbandingan test names dan helper implementations antar edge/adversarial rounds.
5. Baseline empiris `npm test` dan stress targeted multi-process/timing.

Batasan:

- Ini bukan line/branch coverage audit; coverage topology sudah dicakup audit sebelumnya.
- 24/24 stress pass bukan bukti tidak ada flake; itu evidence bahwa flake historis tidak reproducible pada workload audit ini.
- Hit statis adalah hit pola, bukan jumlah test unik. Satu hit dapat berada di helper yang dipakai banyak test.
- Audit tidak mengubah implementation. Temuan implementation lama yang muncul dalam characterization probes tidak ditriage ulang di lane ini.

## 4. Inventory flaky/timing-sensitive assertions

### 4.1 Ringkasan hit statis

Hit di bawah dihitung pada tree lane setelah hardening EM-5, sehingga satu hit `spawnSync` dan dua hit cleanup retry tambahan berasal dari fix test-only lane ini.

| Pola | Hit statis | File terlibat | Interpretasi |
|---|---:|---:|---|
| `setTimeout(` | 8 | 4 | Sedikit, tetapi beberapa berada di process lifecycle critical path. |
| `setInterval(` | 1 | 1 | Dipakai child EM-5 untuk hold process; perlu cleanup kuat. |
| `Date.now()` | 62 | 15 | Sebagian besar controlled clock atau expiry tolerance; tidak semuanya flake. |
| `performance.now()` | 2 | 1 | Performance smoke bound accounting. |
| `new Date(` | 98 | 35 | Umumnya fixture timestamps relative; risiko rendah karena ISO UTC. |
| `Math.random()` | 24 | 14 | Umumnya uniqueness fixture, tetapi mengurangi reproducibility; satu random port. |
| `randomUUID()` | 6 | 5 | Sama: uniqueness fixture, bukan flake otomatis. |
| `Date.now =` monkeypatch | 37 | 6 | Sampling menunjukkan restore memakai `finally`; tetap isolation hazard bila concurrency dalam file berubah. |
| `globalThis.Date =` | 2 | 1 | Hanya `edge-operational-r4`; restore di `finally`, tetapi constructor freeze terlalu luas. |
| `spawn`/`spawnSync` | 33 | 19 | Real process integration; area flake/lifecycle paling penting. |
| `execFile`/`execFileSync` | 12 | 3 | CLI/process validation; beberapa sudah sync dan deterministic. |
| `maxRetries`/`retryDelay` cleanup | 98 | 18 | Bukti Windows file-handle flake sudah dikenali, tetapi belum seragam. |

### 4.2 Klasifikasi risiko flake

| Severity | Area | Evidence | Klasifikasi dan alasan |
|---|---|---|---|
| **High — fixed test-only di lane ini** | `tests/exact-money-em5-rehearsal.test.ts` process-lock test | Sebelum fix: readiness timeout 5s; cleanup fixed sleep 1.5s lalu `rmSync` tanpa retry. | Windows/loaded runner dapat membuat child belum exit saat database fixture dihapus. Ini cocok dengan failure load/timing historis. Commit `9a5f9b9` mengganti fixed sleep menjadi wait-for-exit + taskkill/SIGTERM + eskalasi SIGKILL, menambah timeout spawnSync, dan retry cleanup. |
| **High residual — lifecycle, belum fixed** | child-process tests tanpa watchdog seragam | 34 spawn hit di 19 file; contoh `receivables-concurrency`, `accounting-multiprocess-concurrency`, `edge-operational-r2/r3/r4` menunggu child close tanpa timeout test-level. | Bila child hang karena lock/IO/load, verification bisa hang indefinite. Ini operational severity tinggi meskipun stress audit pass. Perlu shared process harness, bukan fix ad hoc per file. |
| **Medium** | `tests/exact-money-server-boot-smoke.test.ts:83` | Port dipilih `24000 + Math.floor(Math.random() * 1000)`. | Random fixed-range port dapat collide dengan proses lain atau test paralel. `PORT=0` tidak bisa dipakai karena production entrypoint menolak port 0; hardening harus retry beberapa candidate port di test. Tidak ada failure reproduksi, jadi bukan high. |
| **Medium** | `tests/exact-money-em7-migration.test.ts` writer-exclusion probe | Child writer polling `setTimeout(..., 1)`; parent membandingkan interval busy dengan `migrationStartedAt/FinishedAt`. | Oracle sekarang interval-overlap based dan lebih kuat daripada boundary assertion lama, tetapi masih real-time/load-sensitive. Stress 3/3 pass. Risiko utama false negative/positive pada machine yang sangat lambat atau scheduling buruk. |
| **Medium** | `tests/adversarial-round18-probe.test.ts:65-68` | Barrier dua reviewer memakai tight polling loop `existsSync` dengan deadline 8 detik tanpa yield/backoff. | Dapat membakar CPU dan tetap timing-dependent pada loaded machine. Lebih baik shared barrier helper dengan interval kecil dan timeout diagnostik. |
| **Medium-low** | `tests/accounting-performance.test.ts:70-71` | `p95 < 250ms` pada memory DB. | Performance oracle berguna sebagai smoke bound, tetapi wall-clock performance assertion sensitif CI noise. Karena dataset dan budget jelas, risiko false failure lebih rendah daripada benchmark bebas; tetap pisahkan dari correctness gate bila mulai flaky. |
| **Low** | expiry/timestamp tolerance di identity | Contoh `identity-approvals` memakai ±1s di sekitar request; `identity-credentials` tolerance default 1.5s; `identity-devices` ±100ms upper/2s lower; `identity-sessions` before/after bracket. | Umumnya oracle benar: waktu dibandingkan relative terhadap operasi dan toleransi cukup besar. `identity-devices` sudah fixed di main dan bukan open finding. Residual risk hanya pada pause event-loop ekstrem. |
| **Low-medium** | monkeypatch clock | 37 assignment `Date.now =` di 6 file; sampling `http-api`, `identity-http-auth`, `mutation-rate-limit` memakai `try/finally`. | Saat ini hygiene baik. Risiko muncul bila test dalam satu file dibuat concurrent di masa depan atau helper freeze dipakai lintas test. Standarisasi `withPatchedNow` akan menurunkan risk. |
| **Low-medium test-oracle hazard** | `edge-operational-r4.withFrozenNow` | Subclass `FrozenDate` constructor selalu memanggil `super(frozenEpochMs)` tanpa meneruskan argumen. | Ini benar untuk `Date.now()`/`new Date()` freeze, tetapi juga mengubah `new Date(input)` menjadi frozen date bila kode under test mem-parse explicit date. Helper harus meneruskan constructor args agar tidak membangun oracle yang terlalu luas. |

### 4.3 Pola timing yang dinilai sehat

Tidak semua real time adalah flake:

- `LogicalClock` di exact-money operator tests adalah controlled clock dan bukan wall-clock flake meskipun di-seed dari `Date.now()`; relatif window tetap valid.
- Sebagian besar `new Date(Date.now() ± offset)` dipakai untuk membuat row expired/future dan tidak membandingkan exact wall-clock boundary.
- Output-based readiness (`waitForOutput`) jauh lebih sehat daripada fixed sleep. Masalahnya bukan menunggu output, melainkan tidak adanya timeout/watchdog seragam.
- Cleanup `maxRetries`/`retryDelay` sudah dipakai luas pada exact-money tests; pola ini harus distandardkan ke semua file process/file-lock tests.

## 5. Oracle quality sampling

### 5.1 Semantic inversion pada adversarial characterization probes

Ini temuan meta paling penting.

Jumlah label verdict dalam nama test adversarial:

| File | PASS | FAIL | MIXED | Catatan |
|---|---:|---:|---:|---|
| `adversarial-round16-probe.test.ts` | 6 | 1 | 2 | Executable 9/9 pass. |
| `adversarial-round17-probe.test.ts` | 5 | 2 | 2 | Executable 9/9 pass. |
| `adversarial-round18-probe.test.ts` | 3 | 2 | 1 | Executable 6/6 pass. |
| **Total** | **14** | **5** | **5** | 10 test membawa verdict non-pass di nama tetapi tidak mempengaruhi exit status. |

Contoh `FAIL` yang tetap hijau:

- `ADV16-NEG-02 FAIL`: approval intake menerima diskon >100% dengan nominal efektif negatif.
- `ADV17-REFUND-OVF-01 FAIL`: refund arithmetic menerima nominal di atas signed-int64 storage range.
- `ADV17-FRAUD-TIME-01 FAIL`: refund-frequency dapat di-split lintas fixed-window boundary.
- `ADV18-PIUTANG-OVF-AGG-01 FAIL`: aggregate allocation dapat cross signed-int64.
- `ADV18-CSV-BOM-01 FAIL`: BOM-prefixed formula text bypass neutralization.

Ini bukan kritik terhadap existence probes. Characterization tests sangat berguna: mereka executable, deterministic, dan mendokumentasikan current behavior. Masalahnya adalah **taxonomy oracle**: exit code suite tidak membedakan regression-proof dari proof-of-open-gap. Selama pola ini berada di canonical `npm test`, angka `1895/1895 pass` mudah dibaca berlebihan sebagai “semua control aman”.

Rekomendasi hardening:

1. Buat machine-readable verdict registry untuk probe adversarial, misalnya metadata object `{ id, verdict: 'pass' | 'characterized-fail' | 'mixed', disposition, ownerDecisionRef }` di test/helper.
2. Pisahkan atau tag suite characterization dari regression canonical. Minimal reporter/summary test harus fail bila ada `FAIL` tanpa disposition eksplisit.
3. Jangan langsung mengubah assertions menjadi desired behavior tanpa implementation fix, karena freeze dan karena probes memang berfungsi sebagai dokumentasi executable. Yang perlu diubah adalah accounting semantics suite, bukan memorandum behavior-nya.
4. Setelah implementation lanes memperbaiki bug, ubah verdict menjadi regression assertion normal; jangan meninggalkan `FAIL` permanent di nama test.

### 5.2 `doesNotThrow`-only yang benar-benar lemah

Heuristic parser menemukan 6 test di mana direct assertions hanya `assert.doesNotThrow`. Empat paling material berada di `tests/posting.test.ts`:

| Lokasi | Test | Masalah oracle | Rekomendasi |
|---|---|---|---|
| `posting.test.ts:167-173` | zero-cost purchase remains valid cost basis | Hanya membuktikan sale tidak throw. Tidak mengecek movement sale committed, qty/valuation exact, journal balance, atau cost basis tetap nol. | Assert movement rows, exact qty/cost/journal, dan invariant stock/valuation. |
| `posting.test.ts:208-214` | deep discount allowed when effective price stays above cost | Tidak mengecek effective price/nominal yang menjadi alasan allowed. | Assert totals exact, movement/journal minor values, dan boundary satu minor di atas cost. |
| `posting.test.ts:316-328` | successful override sales never consume probe budget | Loop 8 `doesNotThrow` tidak membuktikan budget tidak terkonsumsi; regression ke counter kecil mungkin tetap tidak throw. | Query throttle/budget/audit state atau lakukan controlled failing probe sesudahnya untuk membuktikan budget masih penuh. |
| `posting.test.ts:401-414` | adjust/reversal exact capabilities without admin shortcut | Positive capability hanya no-throw; tidak ada negative proof bahwa admin shortcut tidak memberi capability tambahan. | Assert movement type/qty/actor exact dan tambahkan actor tanpa exact capability yang ditolak. |

Dua contoh lain lebih rendah severity:

- `server-json-validation.test.ts:5-10` hanya no-throw untuk valid nested/deep JSON, tetapi test berikutnya punya negative oracle duplicate-key kuat. Positive oracle bisa diperkuat dengan round-trip/depth completion proof, tetapi tidak urgent.
- `server-startup-warmup.test.ts:55-59` hanya no-throw pada empty DB. Test sebelumnya sudah mengunci no-mutation pada populated path; tetap lebih baik assert empty DB counts tetap nol dan tidak ada session/audit baru.

### 5.3 Zero-direct-assert bukan otomatis weak oracle

Parser heuristic menemukan 34 test tanpa direct `assert.*` di block test. Sampling menunjukkan mayoritas bukan masalah karena assertions berada di helper yang memang dirancang sebagai oracle, misalnya:

- `assertBackupFailure(...)` pada backup attachment artifact index/copy tests.
- `assertLedgerReconciles(...)` pada inventory invariant tests.
- helper duration seperti `assertLockDuration(...)` pada credential tests.

Ini pola yang baik selama helper tersebut memang assertion-only dan failure message cukup diagnostik. Rekomendasi bukan menghapus helper, tetapi menamai/mengkonsolidasikan helper assertions secara eksplisit agar audit statis masa depan tidak salah membaca sebagai test tanpa oracle.

### 5.4 Brittle/static oracle UI

Coverage-gap audit sebelumnya sudah menyebut static source assertion sebagai coverage lemah. Audit meta ini mengukur dan menilai brittle-ness-nya:

- 18 file `client-*.test.ts` membaca source `src/client` langsung.
- 58 referensi `readFileSync` ke `src/client` terdeteksi.
- Sekitar 168 assertion menguji `source/panel/screen/styles/kasir.includes(...)`.

Contoh brittle implementation-detail oracle:

- `client-kasir-performance.test.ts:7-9` mengunci literal `useMemo(() => buildItemSkuLookup(...))`, pemanggilan `findItemByScan`, dan absence satu string linear-scan. Refactor semantically equivalent dapat gagal; test juga tidak mengukur complexity/performance nyata.
- `client-accessibility.test.ts:294-296` mengunci detail implementasi focus hook seperti `pendingRef.current`, `useEffect`, dan `window.setTimeout`, bukan behavior focus setelah commit.
- `client-accessibility.test.ts:193-196` mengunci exact JSX strings (`role="region"`, `aria-label={label}`, `tabIndex={0}`). Accessibility contract-nya valid, tetapi assertion static tidak membuktikan hasil render, keyboard behavior, atau accessible name aktual.
- `client-kasir-attachment-ui.test.ts` memiliki 45 assertion source-ish, termasuk copy privacy dan internal wiring. Copy contract bisa tetap static, tetapi wiring/interaksi harus runtime.
- `client-report-export-ui.test.ts` mengunci exact CSS selector string dan URL construction. Ini cepat sebagai regression guard, tetapi tidak membuktikan print/export behavior browser.

Penilaian: static source assertions **jangan dihapus sebelum ada pengganti**, karena saat ini mereka satu-satunya guard untuk banyak UI contracts. Hardening yang benar adalah migration bertahap:

1. UI behavior kritikal accessibility/interaction → browser/component runtime assertions.
2. Model/formatting logic → pure exported model tests.
3. Copy/legal/privacy exact wording → snapshot/copy contract yang memang disengaja.
4. Static implementation-detail assertions → dihapus atau diturunkan menjadi lint-like guard terpisah setelah runtime coverage ada.

### 5.5 Oracle environment-dependent

- Random fixture identifiers tidak otomatis buruk, tetapi 24 hit `Math.random` di 14 file mengurangi reproducibility dan menyulitkan diagnosis failure. Yang paling material adalah random port di `exact-money-server-boot-smoke`.
- `randomUUID` untuk installation/device uniqueness masih masuk akal, terutama bila fixture memang harus unik. Risiko lebih rendah daripada random behavioral input.
- Tidak ditemukan test yang sengaja menggunakan random input sebagai property/fuzz tanpa seed. Untuk fuzz masa depan, seed harus dicetak dan deterministic replay didukung.

## 6. Duplication/overlap antar edge rounds

### 6.1 Yang tidak bermasalah

- Tidak ada duplicate exact test name di antara edge rounds.
- Satu-satunya duplicate exact test name lintas file di seluruh scan adalah `empty attachment store is honest zero-count coverage not an error` pada `backup-artifact-provider.test.ts` dan `backup-attachment-artifact-index.test.ts`. Ini tampak intentional karena menguji invariant yang sama di dua layer berbeda, bukan redundancy berbahaya.
- Round R2/R3/R4 umumnya additive: drawer/session boundaries, race writers, export errors, exact scale-6 quantum, dan precision besar memiliki oracle domain berbeda.
- Adversarial rounds overlap tematis dengan dedicated edge/domain tests, tetapi tujuan mereka berbeda: characterization attack verdict, bukan sekadar regression domain. Jangan merge sebelum verdict taxonomy dibuat.

### 6.2 Overlap mechanism yang layak dikonsolidasi

Overlap terbesar adalah scaffolding multi-process:

| Pattern | File contoh | Masalah |
|---|---|---|
| `runChild` capture stdout/stderr/close | `accounting-multiprocess-concurrency`, `edge-idempotency-concurrent-conflict`, `edge-operational-r2`, `edge-operational-r3` | Implementasi mirip (similarity kasar 0,78–0,88), tetapi timeout/watchdog dan error diagnostics tidak konsisten. |
| JSON-lines child outcome parsing | R2/R3/R4 dan receivables/accounting concurrency | Parsing `stdout.trim().split('\n').map(JSON.parse)` berulang; error partial output tidak distandardkan. |
| exactly-one-winner race invariant | transfer R2, drawer open R3, micro-sale R4, receivables allocation, idempotency conflict | Domain invariants tetap berbeda dan harus dipertahankan, tetapi harness race/barrier/verification dapat shared. |
| file-backed temp SQLite fixture | edge rounds dan concurrency files | Cleanup dan Windows retry policy tidak seragam. |

Kesimpulan duplication: **jangan hapus edge tests**; redundansi oracle domain masih bernilai. Yang perlu dihapus adalah duplikasi infrastructure agar perbaikan watchdog/cleanup cukup dilakukan sekali.

## 7. Test helpers yang bisa dikonsolidasi

### 7.1 Konsolidasi yang sudah baik

Suite sudah memiliki shared helpers dengan reuse tinggi:

- `identity-actor-context.ts`: dipakai 64 file.
- `posting-actor.ts`: 41 file.
- `posting-actor-context.ts`: 36 file.
- `backup-protected-fixture.ts`: 22 file.
- `exact-money-pre-migration-fixture.ts`: 20 file.

Ini evidence bahwa konsolidasi helper bukan filosofi asing di repo; rekomendasi berikut melanjutkan pola yang sudah terbukti.

### 7.2 Prioritas konsolidasi baru

| Prioritas | Kandidat helper | Evidence duplication | Rekomendasi |
|---|---|---|---|
| P1 | `tests/helpers/node-process-testbed.ts` | `runChild` lokal di 4+ files; 34 spawn hit di 19 files; timeout tidak seragam. | Shared spawn wrapper dengan stdout/stderr capture, close/error normalization, watchdog default, kill tree Windows/POSIX, JSONL parser, dan tempdir cleanup retry. |
| P1 | `tests/helpers/http-api-fixture.ts` | `close` lokal 25 hit/defs, `call` 23, cookie jar helpers 12, owner bootstrap/auth berulang di banyak HTTP tests. Sebagian besar `call` similarity >0,96. | Shared server fixture: start on ephemeral/test port, `call`, `callRaw`, cookie jar, CSRF auth builder, closeAllConnections + await close. Jangan satu helper raksasa; expose composable small functions. |
| P1 | `tests/helpers/receivable-fixtures.ts` | `insertInvoiceJournal` identical/near-identical di `adversarial-round18`, `edge-domain`, `receivables-payment`, `receivables-reversal`; `paymentInput` similarity 0,97–0,99 di beberapa file; Math.random dipakai untuk keys. | Shared fixture builder dengan deterministic counter/seeding per test, termasuk journal with/without accounting lines karena drawer reconciliation memang butuh variant lebih kaya. |
| P2 | `tests/helpers/attachment-store-fixture.ts` | `insertBlob` 7 occurrences, `insertAttachment` 7, `seedEvidence` 4 across backup attachment tests. | Extend/create fixture focused on attachment object-store rows, valid/blob corruption variants, deterministic content hashing. |
| P2 | `tests/helpers/schema-assertions.ts` | `tableExists` di 6 file, `objectExists` di 4 file, schema row helpers berulang. | Helper kecil untuk sqlite master/schema assertions. Low risk, easy win. |
| P2 | `tests/helpers/fake-storage.ts` | `makeStorage` variants in client/auth/kasir/piutang tests. | Shared localStorage/sessionStorage mock with event semantics if needed. |
| P3 | `tests/helpers/time-control.ts` | 37 `Date.now =` assignments in 6 files + `globalThis.Date` freeze in R4. | Shared `withPatchedNow`/`withFrozenDate` helper with automatic `finally`, constructor-args-preserving Date subclass, and documentation warning about per-file concurrency. |

### 7.3 Anti-pattern yang harus dihindari saat konsolidasi

- Jangan membuat satu `test-utils.ts` god module yang mengimpor seluruh domain; konsolidasi harus per concern (process, HTTP, receivables, attachments, time).
- Jangan memaksa fixture yang berbeda secara schema menjadi satu builder opaque. Contoh: drawer reconciliation sengaja membutuhkan accounting journal lines lebih lengkap daripada payment reversal fixture.
- Jangan menyembunyikan assertions penting di helper generik tanpa nama/assertion semantics yang jelas.
- Shared process helper harus default fail cepat dan diagnostik; jangan hanya memindahkan hang ke satu tempat.

## 8. Prioritas hardening roadmap

### P0 — semantic gate dan process watchdog

1. **Buat verdict accounting untuk adversarial characterization probes.** Target: tidak ada `FAIL`/`MIXED` undispositioned yang invisible di balik green exit code. Ini adalah test-suite governance, bukan implementation fix.
2. **Rancang shared process harness dengan timeout default.** Terapkan pertama ke `receivables-concurrency`, `accounting-multiprocess-concurrency`, `edge-idempotency-concurrent-conflict`, `edge-operational-r2/r3/r4`, `backup-durability`, `exact-money-em5/em7`, dan adversarial race tests.
3. **Tambahkan timeout eksplisit pada spawnSync CLI-heavy paths** yang saat ini dapat blocking tanpa batas, dimulai dari exact-money operator/production CLI tests. Timeout harus cukup besar agar tidak menutup bug performa, tetapi finite dan diagnostik.

### P1 — flake/oracle hardening

4. **Hilangkan random port collision** di `exact-money-server-boot-smoke` dengan retry candidate ports atau allocator test-local. Karena implementation menolak port 0, jangan mengubah src; test dapat mencoba kandidat deterministic pseudo-random dan membaca apakah server exit `EADDRINUSE`.
5. **Perkuat 4 oracle `doesNotThrow` di posting** menjadi semantic assertions exact seperti tabel di bagian 5.2.
6. **Standardize time-control helper** dan perbaiki constructor forwarding `withFrozenNow` di R4.
7. **Tambahkan backoff/yield ke adversarial reviewer barrier** dan gunakan shared barrier helper.
8. **Tentukan status performance smoke assertions**: tetap di correctness gate dengan budget generous, atau pisahkan benchmark/performance lane. Jangan membiarkan performance flake ditafsirkan sebagai correctness regression.

### P1/P2 — UI oracle modernization

9. **Pilih 5–10 static source assertions paling behavior-critical** (focus post-commit, scroll-region keyboard accessibility, attachment upload draft lifecycle, export print behavior) dan gantikan dengan runtime/browser assertions.
10. **Pisahkan copy contract dari implementation wiring.** Exact privacy/copy Indonesian text boleh tetap static snapshot; internal JSX/function names tidak boleh menjadi satu-satunya oracle.
11. **Jangan hapus static guards dini.** Mereka tetap lebih baik daripada tidak ada coverage sampai runtime replacement terbukti.

### P2 — deduplikasi scaffolding dan determinism

12. **Konsolidasikan receivables fixture helpers** dan ganti `Math.random` keys dengan deterministic per-test sequence.
13. **Konsolidasikan HTTP fixture/call/close/cookies** untuk mengurangi drift dan membuat server shutdown konsisten.
14. **Konsolidasikan attachment row/blob fixture helpers** setelah bentuk fixture antar backup files dipetakan.
15. **Audit deterministic reproducibility**: print seed/input untuk random use yang memang behavioral, atau ganti uniqueness-only random dengan counter deterministic.

## 9. Perbaikan test-only yang sudah dilakukan

Commit terpisah: `9a5f9b9 test: harden EM-5 process-lock cleanup`

Perubahan hanya pada `tests/exact-money-em5-rehearsal.test.ts`:

- cleanup child holder tidak lagi memakai fixed sleep 1,5 detik;
- Windows memakai `taskkill /T /F`, POSIX memakai `SIGTERM`, lalu eskalasi `SIGKILL` bila belum exit;
- cleanup menunggu exit event dengan bounded race, bukan unconditional sleep;
- readiness timeout startup dinaikkan dari 5s ke 15s agar tidak sensitif loaded Windows runner;
- `spawnSync` untuk second runtime dan scheduler diberi timeout 10s agar regression berupa hang berubah menjadi failure diagnostik;
- fixture cleanup memakai `maxRetries`/`retryDelay`.

Evidence setelah perubahan:

- targeted `node --test tests/exact-money-em5-rehearsal.test.ts`: **17/17 pass**.
- stress tambahan 3 round paralel file yang sama: **3/3 pass**.

Tidak ada perubahan implementation atau production behavior.

## 10. Verifikasi lane

Verifikasi yang sudah dijalankan pada lane ini:

| Command/check | Hasil |
|---|---|
| `npm ci` | pass, 27 packages, 0 vulnerabilities |
| `npm test` baseline | **1895/1895 pass**, 0 fail, ±56,7s |
| targeted stress 8 file multi-process/timing × 3 rounds | **24/24 pass** |
| `node --test tests/exact-money-em5-rehearsal.test.ts` setelah fix | **17/17 pass** |
| stress EM-5 setelah fix, 3 round paralel | **3/3 pass** |
| `npm run verify` final | **pass**: typecheck pass, exact-money static check pass, **1895/1895 tests pass**, duration tests ±50,9s |

## 11. Rekomendasi ownership

Urutan lane lanjutan yang paling efisien:

1. **Lane test-process-harness**: implement shared process watchdog/JSONL/tempdir helper, tanpa mengubah implementation.
2. **Lane oracle-semantics**: desain verdict registry/disposition untuk adversarial characterization; melibatkan owner karena menyangkut risk acceptance.
3. **Lane posting-oracle-hardening**: perkuat empat oracle `doesNotThrow` utama.
4. **Lane UI-runtime-oracle**: migrasi static implementation assertions paling kritikal ke browser/component behavior.
5. **Lane fixture-consolidation**: receivables/HTTP/attachment/time helpers.

Semua rekomendasi di atas dapat dilakukan dalam freeze-safe area `tests/`/`docs/` kecuali bila owner memutuskan implementation fixes untuk temuan adversarial yang sudah terdokumentasi.
