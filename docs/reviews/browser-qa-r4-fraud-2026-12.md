# Browser QA round-4 fraud audit — KasirSendiri — 2026-12-14

## Ringkasan eksekutif

**Verdict untuk fraud HOLD: RESOLVED / HOLD fraud dapat diangkat.**

Tiga syarat re-test yang diminta lane ini PASS end-to-end pada HEAD `5970ab1d63639e539fb6db0d8d21a14873a19dcf`:

1. **Pagination fraud melewati 100+ entries PASS.** API halaman pertama mengembalikan tepat 100 findings dengan `hasMore=true` dan `nextCursor`; halaman kedua mengembalikan 5 findings sisanya dengan `hasMore=false`. Di browser, tabel awal berisi 100 row; tombol `Muat 100 temuan berikutnya` menambah row menjadi 105, menampilkan finding tertua, lalu copy terminal `Seluruh temuan fraud dalam filter ini sudah terjangkau.` muncul.
2. **Workflow review/disposition operator PASS sampai persistence.** Operator owner membuka detail finding dari UI, memilih disposition `false-positive`, mengisi alasan, menekan `Simpan disposition`, menerima success banner, dan `POST /api/fraud/findings/1/reviews` tercatat `201`. Row review immutable tersimpan di SQLite sebagai disposition kanonik `explained` dengan audit event `#7`. Setelah browser reload dan pagination ulang, row tetap menampilkan `false-positive` dan detail tetap menampilkan alasan review.
3. **Finding lama immutable tetap dapat ditemukan PASS.** Finding tertua `browserqa.r4_oldest_immutable` (`id=1`, severity `critical`, `detected_at=2026-01-10T01:01:00.000Z`) tidak ada di 100 row pertama, tetapi ditemukan pada halaman berikutnya dan detailnya dapat dibuka. Trigger database menolak mutasi finding dengan `fraud findings immutable: append a review instead` dan menolak mutasi review dengan `fraud finding reviews immutable: append a new review instead`.

Tidak ada titik buntu pada workflow yang diaudit, sehingga tidak ada repro blocker baru untuk lane fix berikutnya.

**Boundary verdict:** ini adalah re-audit sempit untuk dua gap fraud round-3: reachability >100 findings dan review/disposition workflow. Dokumen ini **bukan** re-signoff browser-quality menyeluruh dan tidak menilai ulang blocker non-fraud round-3 seperti backup manual.

## Metadata audit

- Lane/branch: `x/browser-qa-r4-fraud`
- HEAD audit: `5970ab1d63639e539fb6db0d8d21a14873a19dcf` (`origin/main` saat audit)
- Scope: read-only terhadap `src`; tidak ada perubahan production code.
- API dev server nyata: `node src/server/index.ts` pada `127.0.0.1:4174` dengan `KASIR_DB` menunjuk database fixture sementara.
- Client dev server nyata: Vite pada `127.0.0.1:5173`, proxy `/api` ke API dev server.
- Browser: Google Chrome lokal headless (`C:\Program Files\Google\Chrome\Application\chrome.exe`) melalui `playwright-core`; viewport desktop 1366×900.
- Setup operator: owner `qar4owner` dibuat melalui UI bootstrap pertama, bukan bypass cookie/session.
- Database fixture: SQLite sementara di `tests/artifacts/browser-qa-r4-fraud-2026-12/fraud-r4-fixture-1797229080701.db`.
- Seed fixture: 105 fraud findings langsung di database sementara. Satu finding tertua diberi rule `browserqa.r4_oldest_immutable`; 104 row filler memakai rule `browserqa.r4_page_filler`.
- Catatan fixture: row scan/findings adalah seed audit langsung ke database temporary, bukan hasil scan production end-to-end. Ini disengaja untuk menguji kontrak read/pagination/review pada volume >100. Autentikasi, HTTP API, UI rendering, POST review, audit write, persistence SQLite, dan immutability trigger tetap dieksekusi nyata.
- Satu resource out-of-scope `/favicon.ico` dicegah menjadi noise console 404 oleh route fixture browser. Tidak ada fraud/API path yang dimock atau diintercept.

## Evidence artifacts

Probe dan evidence berada di `tests/artifacts/browser-qa-r4-fraud-2026-12/`:

- `fraud-r4-probe.ts` — probe Playwright/HTTP/DOM yang dapat dijalankan ulang.
- `probe-run.log` — hasil akhir probe: `verdict: PASS`, `targetId: 1`, `findings: 105`.
- `fraud-r4-results.json` — structured evidence lengkap: pagination API, row count UI, persistence review, response log, console/page errors.
- `01-fraud-first-100.png` — full-page capture halaman fraud awal 100 row.
- `02-fraud-second-page-oldest-visible.png` — full-page capture setelah `Muat 100 temuan berikutnya`.
- `02b-fraud-oldest-row-crop.png` — crop legible yang menunjukkan row `browserqa.r4_oldest_immutable` dan copy terminal pagination.
- `03-fraud-old-finding-detail.png` — detail finding lama sebelum review.
- `04-fraud-review-submitted.png` — success state setelah submit disposition.
- `05-fraud-review-persisted-after-reload.png` — full-page capture setelah browser reload dan pagination ulang.
- `05b-fraud-review-detail-crop.png` — crop legible detail review `false-positive`, reviewer, waktu, dan alasan.
- `targeted-tests.log` — targeted regression test anti-fraud.
- `api-dev-server.stdout.log`, `api-dev-server.stderr.log`, `vite-dev-server.stdout.log`, `vite-dev-server.stderr.log` — log server fixture.

## Hasil verifikasi rinci

### 1. Pagination/infinite reachability melewati 100 findings — PASS

Seed database berisi **105** findings. Probe membaca API melalui session browser yang sama:

```text
GET /api/fraud/findings?limit=100
→ HTTP 200, findings.length=100, hasMore=true, nextCursor ada

GET /api/fraud/findings?limit=100&cursor=<nextCursor>
→ HTTP 200, findings.length=5, hasMore=false
```

Rule pada halaman kedua:

```text
browserqa.r4_page_filler
browserqa.r4_page_filler
browserqa.r4_page_filler
browserqa.r4_page_filler
browserqa.r4_oldest_immutable
```

Di UI:

- jumlah row awal `table.dense-table tbody tr` = **100**;
- tombol `Muat 100 temuan berikutnya` terlihat dan dapat diklik;
- setelah klik, jumlah row = **105**;
- `browserqa.r4_oldest_immutable` terlihat;
- copy terminal `Seluruh temuan fraud dalam filter ini sudah terjangkau.` terlihat;
- seluruh response `/api/fraud/*` tercatat 200/201, tanpa 4xx/5xx.

Ini menutup finding round-3 BQ-R3-03 untuk scope fraud: tidak lagi hard-cap diam-diam di 100 tanpa cursor/indikator.

### 2. Workflow review/disposition dari UI sampai tersimpan — PASS

Langkah operator yang dieksekusi Playwright:

1. Owner login/bootstrap melalui UI.
2. Buka `#/fraud`.
3. Klik `Muat 100 temuan berikutnya`.
4. Pada row `browserqa.r4_oldest_immutable`, klik `Detail`.
5. Detail `Temuan fraud #1` terbuka.
6. Pilih `Disposition review = false-positive`.
7. Isi `Alasan review` dengan `Browser QA r4 membuktikan disposition false-positive tersimpan dari UI`.
8. Klik `Simpan disposition`.
9. UI menampilkan success banner `Disposition false-positive tersimpan sebagai review immutable ...`.

Network evidence:

```text
POST /api/fraud/findings/1/reviews → HTTP 201
```

Persistence evidence langsung dari database fixture:

```text
reviewId=1
findingId=1
disposition=explained
reason=Browser QA r4 membuktikan disposition false-positive tersimpan dari UI
auditEventId=7
```

`explained` adalah disposition kanonik storage untuk label API/UI `false-positive`; mapping ini terlihat pada kontrak read route/read-model. Setelah browser reload:

- halaman pertama kembali 100 row;
- operator kembali menekan `Muat 100 temuan berikutnya`;
- row target tetap dapat dibuka;
- row target menampilkan `false-positive`;
- detail review terakhir tetap menampilkan disposition, reviewer, waktu, dan alasan.

Karena itu workflow review/disposition tidak lagi berhenti di UI sementara; ia tersimpan sebagai review immutable dan survive reload.

### 3. Finding lama immutable tetap ditemukan — PASS

Finding target adalah row tertua dalam fixture:

```text
id=1
ruleId=browserqa.r4_oldest_immutable
severity=critical
detected_at=2026-01-10T01:01:00.000Z
```

Karena ordering newest-first, finding ini sengaja berada di luar 100 row pertama. Evidence API dan DOM menunjukkan finding tersebut hanya muncul setelah cursor/halaman kedua. Detailnya tetap dapat dibuka dari UI dan evidence source `audit seed-source-1 — subject` tampil.

Immutability juga diprobe pada database temporary setelah review tersimpan:

```text
UPDATE fraud_findings ...         → ditolak: fraud findings immutable: append a review instead
UPDATE fraud_finding_reviews ...  → ditolak: fraud finding reviews immutable: append a new review instead
```

Ini membuktikan workflow review benar-benar append-only, bukan rewrite finding/review lama.

## Browser/runtime health dalam scope fraud

Structured result `fraud-r4-results.json` mencatat:

```text
consoleErrors=[]
pageErrors=[]
unexpectedFraudHttpFailures=[]
noBrowserConsoleOrFraudHttpErrors=true
```

Semua request fraud yang relevan dalam probe berstatus 200/201. Duplikasi sebagian GET health/findings pada log berasal dari render/dev React dan reload eksplisit probe; tidak ada response error.

## Targeted regression tests

Perintah:

```bash
node --test tests/anti-fraud-http.test.ts tests/anti-fraud-read-models.test.ts
```

Hasil di `targeted-tests.log`:

```text
tests 5
pass 5
fail 0
```

Coverage targeted ini mengonfirmasi kontrak HTTP pagination/keyset, review canonical disposition, audit, read-model ordering/grouping, unreviewed filter, dan batching read. Audit browser di atas tetap menjadi evidence utama karena mengeksekusi UI operator nyata.

`npm run verify` penuh tidak dijalankan karena lane ini audit read-only sempit dan instruksi lane secara eksplisit menerima browser/probe evidence end-to-end untuk gap fraud; tidak ada production code yang berubah.

## Kesimpulan dan rekomendasi

**HOLD fraud RESOLVED.** Lane `feat/fraud-findings-workflow` yang sudah merge kini menyediakan:

- keyset pagination `/api/fraud/findings` dengan `nextCursor`/`hasMore`;
- kontrol UI `Muat 100 temuan berikutnya` dan indikator terminal ketika seluruh temuan terjangkau;
- detail finding lama yang tetap dapat dibuka;
- workflow disposition review dari UI sampai row immutable, audit event, dan persistence reload.

Rekomendasi tindak lanjut non-blocking:

1. Lane browser-quality menyeluruh berikutnya tetap harus menilai blocker non-fraud round-3 secara terpisah sebelum re-signoff global.
2. Bila volume finding operasional bisa jauh lebih besar dari 105, pertimbangkan probe scale lanjutan ratusan/ribuan rows untuk ukur interaksi rendering; verdict ini hanya membuktikan requirement eksplisit >100.
3. Pertimbangkan menyertakan probe volume fraud ini sebagai harness regression permanen agar regression pagination/workflow terdeteksi otomatis. Harness `tests/browser-qa` saat ini sudah memiliki anchor fraud serupa, tetapi audit ini tidak menjalankan matrix penuh karena scope lane sempit.
