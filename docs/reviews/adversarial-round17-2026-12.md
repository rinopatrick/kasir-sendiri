# Adversarial Probe Round 17 — 2026-12

## Status dan cakupan

Round 17 adalah continuation probe atas `adversarial-round16-2026-12.md` dengan vektor berbeda: nominal refund/piutang, crafted ledger references, fraud timing, backup-manifest semantics, session fixation pada lock handover, dan CSV formula/DDE injection. Implementation surface tetap frozen; tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`. Semua probe bersifat characterization test di `tests/adversarial-round17-probe.test.ts`: test executable tetap pass, sedangkan kata `PASS`, `FAIL`, atau `MIXED` pada nama probe menunjukkan verdict keamanan baseline implementation.

## Ringkasan verdict

| Probe | Verdict | Ringkasan |
|---|---|---|
| ADV17-REFUND-NEG-01 | PASS | Quantity refund negatif/nol/over-return ditolak sebelum nominal refund terbentuk. |
| ADV17-REFUND-OVF-01 | **FAIL** | Arithmetic refund exact-bigint menerima nominal `2^63` tanpa domain/persistence-range guard; komponen reversal negatif juga dapat diam-diam ter-drop pada builder journal. |
| ADV17-PIUTANG-NEG-01 | PASS | Allocation/tender piutang negatif, nol, dan over-allocation ditolak sebelum balancing. |
| ADV17-PIUTANG-OVF-01 | PASS | Piutang allocation menolak nilai di luar signed SQLite int64 sebelum posting, meskipun generic exact parser sendiri arbitrary precision. |
| ADV17-LEDGER-INJ-01 | **MIXED** | SQL-shaped reference aman sebagai data parameter, tetapi newline/ANSI-control reference disimpan byte-for-byte ke journal dimension. |
| ADV17-FRAUD-TIME-01 | **FAIL** | Fraud refund-frequency memakai fixed tumbling window; burst empat refund dalam ±4 menit hilang jika dibelah 2+2 melintasi boundary. |
| ADV17-BACKUP-FORG-01 | PASS | Manifest forgery yang dibuat self-consistent tetap gagal pada binding inventory/signature/catalog. Parser manifest memang structural-only, tetapi verifier cryptographic fail-closed. |
| ADV17-SESHIJ-FIX-01 | PASS | Client-supplied/fixated token material diabaikan; token server-generated random, successor login berbeda, predecessor token mati setelah logout handover, dan token tetap device-bound. |
| ADV17-CSV-DDE-01 | **MIXED** | Customer-name export yang dimulai `=cmd|...` escaped, tetapi writer CSV tidak menetralkan formula berprefix whitespace. Product name tidak terekspos pada stock-card export server saat ini. |

## Temuan implementation yang didokumentasikan, bukan diperbaiki

### R17-01 — Refund exact arithmetic melewati batas penyimpanan signed int64 tanpa validasi domain

Severity: **medium**. Confidence: **tinggi**.

`computeReturnLineComputation()` menghitung refund arbitrary-precision bigint. Untuk input probe `unitPriceText='92233720368547758.08'` dengan qty `1.000000`, hasilnya tepat `2^63 = 9223372036854775808`, yaitu satu di atas maksimum SQLite signed INTEGER. Tidak ada error domain. `buildSalesReturnJournalLines()` juga menerima nilai itu tanpa guard eksplisit. Bukti executable: `ADV17-REFUND-OVF-01` di `tests/adversarial-round17-probe.test.ts:105-117`.

Dampak realistisnya bukan silent integer wrap bigint, melainkan late failure/availability edge saat binding/persistence SQLite dan/atau aggregate multi-line melampaui int64. Nilai individual yang tersimpan dalam kolom INTEGER memang tidak dapat melebihi int64, tetapi transisi evidence legacy, nilai text, dan penjumlahan beberapa line dapat menghasilkan nominal agregat di luar range. Validasi bisnis seharusnya gagal cepat dengan error domain yang jelas sebelum transaksi posting, bukan bergantung pada failure storage.

Observasi tambahan dari probe negatif: komponen reversal negatif yang diberikan langsung ke builder journal tidak ditolak; line tersebut hilang dari output karena builder hanya memasukkan komponen bernilai positif (`tests/adversarial-round17-probe.test.ts:88-103`). Karena service utama tetap menolak qty non-positive/over-return, ini dicatat sebagai hardening gap defense-in-depth, bukan bypass end-to-end yang terbukti.

### R17-02 — Fraud refund-frequency dapat di-bypass dengan timing di sekitar fixed window boundary

Severity: **medium**. Confidence: **tinggi**.

Rule `af07.refund_frequency` mengelompokkan dokumen ke fixed epoch bucket (`floor(timestamp / windowDays)`) daripada rolling window. Probe membuat empat refund oleh actor/location yang sama dalam rentang empat menit. Pada skenario split, dua refund tepat sebelum boundary dan dua tepat sesudah boundary menghasilkan **nol** finding. Kontrol empat refund dalam satu bucket menghasilkan **satu** finding. Bukti executable: `ADV17-FRAUD-TIME-01` di `tests/adversarial-round17-probe.test.ts:150-176`.

Ini adalah bypass timing yang dapat direncanakan attacker yang mengetahui policy window. Jika intent policy adalah “N refund dalam periode X hari”, implementasi tumbling-window tidak memenuhi semantics tersebut di sekitar boundary. Jika fixed bucket memang disengaja, risk itu harus dinyatakan eksplisit di policy/runbook; saat ini nama dan konfigurasi `windowDays` lebih naturally dibaca sebagai rolling window.

### R17-03 — Ledger reference validation tidak menolak control/newline text

Severity: **low-to-medium**. Confidence: **tinggi**.

Probe mem-posting adjustment journal dengan `sourceId` berbentuk SQL (`adj-doc';DROP TABLE accounting_journal_entries;--`). Reference itu tetap data; tabel journal tetap ada dan query berjalan, sehingga tidak ada SQL injection klasik pada path ini. Namun `sourceLineId` berisi `\r\n` dan ANSI escape diterima serta terbaca kembali byte-for-byte di journal dimensions. Bukti executable: `ADV17-LEDGER-INJ-01` di `tests/adversarial-round17-probe.test.ts:134-147`.

Risiko utama bukan SQL injection tetapi log/audit/evidence forging: newline dapat membuat satu reference tampak sebagai beberapa row pada output line-oriented; ANSI/control chars dapat memanipulasi terminal atau viewer; homoglyph/zero-width semantics sudah dibahas pada round 16. Journal evidence reference sebaiknya memiliki charset/control policy eksplisit, atau minimal escaping netral pada presentation/export boundary.

### R17-04 — CSV formula escaping hanya memeriksa byte pertama

Severity: **low**. Confidence: **sedang** untuk writer primitive, **tidak terbukti end-to-end** untuk product/customer export eksisting.

Writer CSV menambahkan apostrophe bila cell dimulai `=`, `+`, `-`, atau `@`. Customer name `=cmd|'/C calc'!A0` pada piutang open-items export memang dinetralkan. Namun payload `\t=cmd|'/C calc'!A0` tidak diberi apostrophe karena writer hanya menguji karakter pertama. Bukti executable: `ADV17-CSV-DDE-01` di `tests/adversarial-round17-probe.test.ts:239-256`.

Probe juga memetakan surface product name: server stock-card export tidak memuat product name, sehingga vector “product name ter-export” tidak reachable pada surface yang diperiksa. Customer creation normalization memang trim whitespace normal, sehingga belum ada bukti payload `\t=...` dapat masuk melalui customer displayName produksi. Verdict karena itu MIXED/hardening gap, bukan exploitable product/customer end-to-end finding. Risiko tetap relevan untuk field free-text masa depan, import path, atau data legacy yang mempertahankan whitespace/control.

## Kontrol yang terbukti positif

- Piutang allocation menolak amount negatif/nol/over-allocation dan juga menolak nilai di luar SQLite signed int64 sebelum posting (`tests/adversarial-round17-probe.test.ts:119-132`).
- Backup manifest semantic forgery yang dibuat self-consistent (schemaVersion diubah lalu `signedManifestSha256` dihitung ulang oleh attacker tanpa private key) tetap gagal pada verification karena binding inventory, signature, dan catalog anchor tidak cocok (`tests/adversarial-round17-probe.test.ts:178-208`). Duplicate-key/non-canonical manifest juga ditolak parser canonical.
- Session fixation material yang disisipkan client diabaikan. Login PIN menghasilkan token acak server-side 32 byte/base64url; token fixed attacker tidak resolve; successor login menerima token berbeda; predecessor token mati setelah logout; resolution tetap membutuhkan device secret (`tests/adversarial-round17-probe.test.ts:210-237`).

## Verifikasi

Perintah gate
yang dijalankan dari root worktree:

```text
npm run verify
```

Hasil akhir: **PASS**. Rangkaian gate menyelesaikan typecheck, static exact-money check, dan test suite penuh: **1879 tests pass, 0 fail**. Output static check memuat debt entries yang memang sudah berstatus baselined; tidak ada failure baru.

Probe file juga dijalankan langsung selama analisis dengan:

```text
node --test tests/adversarial-round17-probe.test.ts
```

Hasil akhir probe: **9 tests pass, 0 fail**. Assertion sengaja mendokumentasikan baseline implementation yang teramati, termasuk perilaku `FAIL`/`MIXED` di atas; executable pass bukan berarti semua kontrol aman.

## Batasan probe

- Probe overflow refund membuktikan absennya domain-range guard pada arithmetic/journal construction, bukan corruption data; SQLite tetap menjadi backstop storage.
- Probe fraud memakai fixture database langsung dengan gaya yang sama seperti anti-fraud test eksisting, bukan full UI operator flow.
- Probe backup tidak mengulang key-substitution round 14/16; fokus round ini adalah semantic self-consistency forgery.
- Probe session bukan pengulangan stale-token round 16; fokusnya fixation material yang dikontrol client saat lock-handover/login successor.
- Probe CSV tidak membuktikan exploit end-to-end dari input customer produksi untuk whitespace-prefixed payload; verdict dibatasi pada writer primitive dan coverage surface yang dipetakan.
