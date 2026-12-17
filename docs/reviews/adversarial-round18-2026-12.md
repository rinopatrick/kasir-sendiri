# Adversarial Probe Round 18 — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


## Status dan cakupan

Round 18 melanjutkan `adversarial-round16-2026-12.md` dan `adversarial-round17-2026-12.md` dengan enam vektor baru: race fraud disposition antar-reviewer, overflow agregat alokasi pembayaran piutang, timing rotasi device-secret terhadap session fixation, Unicode BOM confusion pada export CSV, print/report injection melalui product name HTML/CSS, dan collision idempotency key lintas endpoint.

Implementation surface tetap frozen. Lane ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Semua probe bersifat characterization test di `tests/adversarial-round18-probe.test.ts`: executable test harus pass, sedangkan `PASS`, `FAIL`, atau `MIXED` pada nama probe menunjukkan verdict kontrol implementation baseline. Temuan implementation didokumentasikan, bukan diperbaiki.

## Ringkasan verdict

| Probe | Vektor | Verdict | Ringkasan |
|---|---|---:|---|
| ADV18-FRAUD-RACE-01 | dua reviewer concurrent pada finding dan expected predecessor sama | PASS | Dua proses nyata berbarrier lalu submit bersamaan; tepat satu review commit. Reviewer lain kalah dengan `stale review CAS`, hanya ada satu row review dan satu audit event. |
| ADV18-PIUTANG-OVF-AGG-01 | agregat multi-invoice/multi-tender piutang | **FAIL** | Setiap nominal line berada dalam signed int64, tetapi total allocation/tender mencapai `2^63` tanpa domain rejection. Posting service hanya gagal kemudian saat binding journal SQLite (`BigInt value is too large to bind`). Rollback bersih. |
| ADV18-SESHIJ-ROT-01 | fixation token sebelum rotasi device-secret | **MIXED** | Tidak ada API/device-secret rotation first-class. Rotasi in-place hash memang mematikan secret lama, tetapi session token pre-rotation tetap valid bila dipasangkan dengan secret baru; session tidak ikut dirotasi/dicabut. Re-enrollment device pengganti tetap aman karena binding `device_id` berbeda. |
| ADV18-CSV-BOM-01 | Unicode BOM confusion pada CSV export | **FAIL** | Payload `\uFEFF=cmd|...` tidak dinetralkan karena formula guard hanya membaca byte pertama. Cell pertama berawalan U+FEFF juga menghasilkan double-BOM di awal file: BOM struktural writer plus BOM user-controlled yang tidak terlihat. |
| ADV18-PRINT-HTML-01 | crafted product name berisi HTML/CSS pada print/report | PASS | React server rendering meng-encode `<img onerror>` dan `<style>@media print...` sebagai text. Tiga print surface utama tidak memiliki `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML`, atau `document.write`. |
| ADV18-IDEM-XEP-01 | reuse idempotency key yang sama lintas purchase/adjust endpoint | PASS | Cross-endpoint reuse gagal dengan `idempotency key conflict`; tidak ada movement/journal endpoint kedua, stock tetap hanya efek operasi pertama. |

## Metode dan batasan

- Probe fraud race memakai database SQLite file nyata dan dua child process Node yang disinkronkan dengan barrier filesystem. Ini bukan simulasi interleaving satu connection; kedua proses membuka database yang sama dan menjalankan `addFraudFindingReview()` service nyata.
- Probe piutang memakai migration nyata, service nyata, drawer session nyata, invoice fixture pada nilai `2^62` per invoice. Direct SQL hanya dipakai untuk membuat fixture invoice besar, bukan untuk melakukan pembayaran.
- Probe rotasi device-secret sengaja membedakan (a) remediation yang tersedia sekarang — revoke/re-enroll sebagai device baru — dan (b) rotasi in-place `secret_hash` pada device yang sama. Karena implementation tidak memiliki rotation API, bagian (b) adalah schema/service-boundary characterization, bukan klaim exploit remote pada endpoint admin yang sudah ada.
- Probe CSV memeriksa writer primitive dan byte export. Tidak ada klaim bahwa semua spreadsheet pasti mengeksekusi payload; verdict menunjukkan neutralization invariant writer tidak lengkap.
- Probe print tidak menjalankan browser penuh. Bukti executable memakai `renderToStaticMarkup` React yang sama semantic escaping-nya dengan text interpolation JSX, ditambah static sink check pada print/report screens utama.
- Probe idempotency memakai purchase/adjust service nyata. Ini adalah boundary internal yang dipakai endpoint operasional, bukan HTTP end-to-end.

## Temuan implementation yang didokumentasikan, bukan diperbaiki

### R18-01 — MEDIUM: aggregate overflow piutang tidak ditolak di domain boundary

Severity: **medium**. Confidence: **tinggi**.

`calculatePaymentTotals()` memvalidasi tiap tender/allocation scalar melalui `parseReceivableMoneyMinor()` yang membatasi signed SQLite int64. Namun penjumlahan exact-money memakai bigint arbitrary precision tanpa mengecek kembali aggregate. Pada probe, dua invoice masing-masing `2^62` minor dan dua tender cash masing-masing `2^62` menghasilkan `totalAllocatedMinor = totalTenderedMinor = 2^63`, satu di atas maksimum signed int64 SQLite. Bukti: `ADV18-PIUTANG-OVF-AGG-01`, `tests/adversarial-round18-probe.test.ts:220-262`.

Pada service end-to-end, input tersebut lolos normalize, policy, balancing, dan journal-line construction. Kegagalan pertama terjadi di `insertJournalLines()` saat Node SQLite menolak bind bigint terlalu besar (`BigInt value is too large to bind`). Ini bukan silent corruption: transaksi rollback dan probe memverifikasi tidak ada payment document, allocation rows, maupun journal `receivable_payment`. Risiko utamanya adalah late failure/availability edge dan invariant boundary yang tidak jelas; error storage implementation-detail bocor sebagai behavior domain. Nilai agregat juga dipakai untuk input backdate-policy sebelum posting, sehingga policy semantics dapat berbeda dari apa yang sebenarnya dapat disimpan.

Rekomendasi implementation lane lain: validasi semua aggregate bernilai uang (`totalTendered`, `cashChange`, `netTendered`, `totalAllocated`, serta aggregate per-tender-channel cash net) terhadap signed int64 pada boundary exact/allocation, dengan error domain eksplisit sebelum transaksi posting. Tambahkan regression test bahwa per-line valid tetapi aggregate overflow gagal cepat.

### R18-02 — MEDIUM/HARDENING: in-place device-secret rotation tidak menginvalidasi session pre-rotation

Severity: **medium** bila in-place rotation dipakai sebagai remediation; **low/hardening** pada baseline API publik karena tidak ada endpoint rotation first-class. Confidence: **tinggi** untuk behavior schema/service, **terbatas** untuk exploitability remote.

Probe membuat session PIN valid pada shared counter device, lalu mengganti `auth_devices.secret_hash` secara direct SQL seolah device secret dirotasi in-place. Secret lama memang tidak lagi resolve. Namun token session yang diterbitkan sebelum rotasi tetap resolve ketika dipasangkan dengan secret pengganti, dan `sessionId` tidak berubah. Bukti: `ADV18-SESHIJ-ROT-01`, `tests/adversarial-round18-probe.test.ts:264-283`.

Mengapa ini penting: device secret dan session token bersama-sama adalah possession boundary. Jika rotasi secret dimaksudkan memutuskan continuity trust setelah compromise/insider copy, session lama tidak boleh ikut pindah ke secret baru tanpa re-authentication. Current session lookup hanya join `token_hash` dengan hash secret device saat ini; tidak ada `device_secret_version`, `secret_rotated_at`, atau revocation sesi pada rotation. Tidak ada fungsi `rotateDeviceSecret` di `device-service`, sehingga invariant invalidation juga tidak memiliki pemilik implementation.

Batasan: operational path yang tersedia saat ini adalah revoke device lalu enrollment device baru. Path itu tidak membawa session karena `device_id` berubah; probe tidak menemukan bypass pada replacement-device re-enrollment. Temuan ini bukan bukti endpoint admin dapat dieksploitasi remote untuk mengganti hash; direct SQL dipakai untuk menunjukkan konsekuensi bila rotation in-place dilakukan operator/tooling atau ditambahkan nanti tanpa revocation semantics.

Rekomendasi implementation lane lain: jika device-secret rotation disupport, implementasikan sebagai service transaction eksplisit yang menaikkan secret version/metadata, merevoke semua session device saat itu juga, mengaudit metadata non-secret, dan mewajibkan login baru. Alternatif minimum: dokumentasikan revoke+reenroll sebagai satu-satunya remediation yang sah dan cegah/manual-review in-place hash replacement pada migration/backup continuity boundary.

### R18-03 — LOW/MEDIUM: CSV formula guard bypassable dengan Unicode BOM dan file dapat memiliki double-BOM ambiguity

Severity: **low-to-medium** untuk writer primitive; exploit end-to-end bergantung spreadsheet/parser dan input path. Confidence: **tinggi** untuk byte-level behavior, **sedang** untuk dampak spreadsheet.

Round 17 sudah menemukan whitespace-prefixed formula tidak dinetralkan. Round 18 menunjukkan varian Unicode yang lebih halus: cell `\uFEFF=cmd|'/C calc'!A0` tidak mendapat apostrophe karena guard hanya mengecek karakter pertama terhadap `= + - @`. Payload dikeluarkan byte-for-byte. Bukti: `ADV18-CSV-BOM-01`, `tests/adversarial-round18-probe.test.ts:285-296`.

`csvBinary()` sendiri selalu menambahkan UTF-8 BOM. Jika user-controlled cell pertama juga dimulai U+FEFF, enam byte pertama file menjadi dua BOM berturut-turut (`EF BB BF EF BB BF`). Setelah decode, satu BOM structural dan satu BOM invisible user-controlled berada di awal cell/header. Ini menciptakan ambiguity parser, strip/signature mismatch, dan confusion yang dapat menyembunyikan formula atau mengubah kolom pertama pada tooling yang memperlakukan BOM berbeda.

Batasan: probe tidak membuktikan eksekusi command pada spreadsheet tertentu; spreadsheet modern berbeda dalam stripping BOM dan formula activation. Customer input produksi juga memiliki normalization sendiri, jadi verdict terbatas pada writer primitive/export boundary. Risiko tetap nyata untuk free-text fields, import/legacy data, dan future export columns.

Rekomendasi implementation lane lain: deteksi formula setelah stripping Unicode format characters/whitespace yang relevan di awal cell, atau lebih konservatif netralkan setiap cell text yang mengandung formula marker setelah prefix invisible/control. Normalisasi/escape U+FEFF user-controlled pada cell pertama; jangan biarkan data menciptakan BOM structural tambahan.

## Kontrol yang terbukti positif

### Fraud review race fail-closed di bawah dua proses nyata

`ADV18-FRAUD-RACE-01` (`tests/adversarial-round18-probe.test.ts:178-218`) menjalankan dua reviewer owner berbeda terhadap finding yang sama dengan `expectedPreviousReviewId=null`. Keduanya memasuki barrier yang sama lalu memanggil service. Hasil invariant-nya: tepat satu proses sukses; proses lain menerima `stale review CAS: concurrent reviewer already updated finding`; hanya satu row `fraud_finding_reviews`; hanya satu audit event `fraud.review`; row pertama tetap `previous_review_id=NULL`. Ini memperkuat round 15/16 yang sebelumnya membuktikan CAS pada satu connection/interleaving deterministik. SQLite `BEGIN IMMEDIATE` ditambah compare-and-set latest review mencegah double-first-disposition bahkan pada multiprocess race.

### Print/report HTML-CSS product injection tidak menjadi markup aktif

`ADV18-PRINT-HTML-01` (`tests/adversarial-round18-probe.test.ts:298-315`) merender product name hostile berisi `<img src=x onerror="alert(1)">` dan `<style>@media print{body{display:none!important}}</style>` melalui React static renderer. Output memuat entity-encoded `&lt;img` / `&lt;style&gt;`, bukan tag aktif. Static sink scan pada `StockScreen.tsx`, `PiutangScreen.tsx`, dan `admin/AccountingScreen.tsx` juga tidak menemukan `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML`, atau `document.write`.

Batasannya: ini bukan bukti input master data aman; round 16 sudah mendokumentasikan schema item menerima control/long text pada boundary schema/import. Kesimpulan round 18 sempit: pada print/report React surface yang diperiksa, HTML/CSS crafted product name tidak tereksekusi sebagai markup.

### Cross-endpoint idempotency collision gagal atomically

`ADV18-IDEM-XEP-01` (`tests/adversarial-round18-probe.test.ts:317-346`) memakai key yang sama untuk purchase kemudian adjustment. Posting pertama commit. Posting kedua gagal sebelum write dengan `idempotency key conflict`; tidak ada movement/journal adjustment dan stock tetap persis efek purchase. Payload hash global yang memuat `op` mencegah replay lintas endpoint menjadi operasi berbeda.

## Verifikasi

Perintah yang dijalankan:

```text
node --test tests/adversarial-round18-probe.test.ts
```

Hasil: **PASS — 6/6 tests, 0 fail**.

```text
npm run typecheck -- --pretty false
```

Hasil: **PASS — exit 0**.

`npm ci --no-audit --no-fund` juga dijalankan karena worktree ini awalnya tidak memiliki `node_modules`; perintah itu tidak mengubah manifest/lockfile.

### Hasil `npm run verify`

PASS — exit 0. Ringkasan akhir runner: 1891 tests, 1891 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo; duration 149573.4101 ms. Output juga memuat baseline exact-money static debt entries yang sudah ada dan tidak menjadi failure baru.
