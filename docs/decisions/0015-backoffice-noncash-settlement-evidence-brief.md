# 0015 — Brief keputusan G5: bukti settlement backoffice non-cash

Status: **decision brief untuk owner**, 2026-12-07. Ini bukan keputusan owner, bukan spec baru, dan bukan izin implementasi. Base analisis: `dcb115d`.

## 1. Pertanyaan yang harus diputuskan owner

Untuk `POST /api/piutang/payments` pada `collectionContext='backoffice'`, bagaimana sistem memperlakukan tender non-tunai ketika bukti eksternal settlement belum ada?

Owner diminta memilih **satu** posture V1:

- **Opsi A — posted sebagai klaim unverified.** Backoffice non-cash boleh diposting tanpa attachment file, selama channel/bank settlement valid dan tender tercatat `settlement_status='unverified'`; tidak boleh ditampilkan sebagai verified/reconciled.
- **Opsi B — attachment/evidence file menjadi precondition.** Backoffice non-cash hanya boleh diposting bila reference ke attachment/evidence file sudah ada sebelum financial document dibuat.
- **Opsi C — tolak total sementara.** Semua backoffice non-cash ditolak sampai modul attachment/evidence live dan integrasi `receivable_payment` aktif.
- **Opsi D — posted unverified, tetapi wajib clearing-first.** Backoffice non-cash boleh diposting sebagai klaim unverified dengan settlement reference teks wajib, tetapi debit asset tidak boleh langsung mengaku bank final; semua klaim masuk clearing/in-transit sampai accounting settlement evidence/reconciliation memindahkannya ke bank.

Keputusan owner sebaiknya sekaligus menjawab dua sub-pertanyaan exact yang belum tegas di dokumen:

1. Apakah `settlementReference` teks wajib non-empty untuk setiap tender backoffice non-cash, atau hanya optional metadata yang dapat disimpan?
2. Apakah “attachment reference” berarti file attachment yang diupload, reference teks settlement, atau reference accounting settlement evidence? Ketiganya berbeda secara semantic.

## 2. Fakta yang mengikat dari dokumen/current main

1. Implementation plan Task 6 menolak backoffice payment fail-closed sampai G5 diputuskan; Task 7 hanya boleh mengaktifkan backoffice non-cash sesuai keputusan owner.
2. Spec receivables §5.3 menyatakan backoffice tidak memakai drawer, channel cash-drawer dilarang, settlement bank/channel wajib jelas, metadata reference harus dapat disimpan, dan tanpa evidence terverifikasi tender tetap `unverified`.
3. Gate G5 di spec §19 merekomendasikan: boleh sebagai pencatatan murni dengan settlement reference/status `unverified`; jangan blocking operasi, tetapi jangan mengklaim verified/reconciled.
4. Schema yang direncanakan sudah menyiapkan `settlement_reference` pada payment/tender, `custody`, `settlement_bank_id`, dan `settlement_status IN ('unverified','reconciled','exception')`. V1 hanya boleh membuat `unverified`; transisi berikutnya harus melalui lane settlement-evidence/reconciliation dan linkage terpisah, bukan mengedit tender immutable.
5. Attachment generik adalah **evidence-of-claim**, bukan bukti settlement bank/e-money. Foto/screenshot tidak membuktikan mutasi bank; review `accepted_as_evidence` juga bukan settlement verification.
6. Modul attachment belum otomatis tersedia: ADR 0014 eksplisit tidak menyetujui upload attachment production atau external-byte backup requirement. ATT-G1/G2/G4 dibutuhkan sebelum implementasi modul; ATT-G3/G7/G8 dan posisi G6/G9/G10/G12 dibutuhkan sebelum production activation. `receivable_payment` baru future-reserved, bukan object type aktif V1.
7. Accounting settlement evidence yang ada (`accounting.settlement.import`, `accounting_settlement_evidence`) adalah lapisan berbeda dari attachment foto. Ia memposting settlement clearing berdasarkan evidence reference/manual/bank mutation/provider export, tetapi belum otomatis merekonsiliasi payment piutang per tender.
8. Current custody seed memperlakukan `qris` dan `transfer_debit` sebagai `provider_custody`, sehingga sale non-tunai masuk clearing (`1020`) sampai settlement evidence. Custody dapat di-version menjadi `bank_direct` oleh owner berpermission; bila itu dipakai untuk klaim yang belum terverifikasi, risiko accounting berubah material.
9. Threat model AC-17 menilai klaim non-tunai manual sebagai risiko sedang-tinggi sampai attachment dan rekonsiliasi settlement rutin berjalan: aktor dapat mengklaim pembayaran yang tidak ada, memakai QRIS/rekening pribadi, salah memilih settlement bank, atau memakai bukti lama.

## 3. Opsi dan tradeoff

### Opsi A — posted sebagai klaim unverified

**Isi.** Payment tetap dibuat; AR berkurang; asset debit mengikuti custody channel; tender immutable berisi channel/bank/reference bila ada dan status `unverified`.

**Kelebihan.**

- Paling sesuai rekomendasi eksplisit G5 di spec.
- Tidak menghentikan operasi penagihan nyata.
- Tidak menunggu modul attachment, backup artifact, atau reconciliation lane.
- Ledger menangkap klaim secara tepat waktu dengan actor/device/location/`received_at`/`recorded_at`; lebih baik daripada pembayaran terjadi di luar sistem.

**Kekurangan.**

- Piutang customer turun sebelum uang terbukti masuk. Bila klaim palsu, AR understated dan asset clearing/bank overstated sampai reversal/exception.
- Bila `settlementReference` optional atau free-text lemah, matching ke mutasi bank tetap rapuh.
- Bila channel dimapping `bank_direct`, laporan bank dapat terlalu optimis sebelum rekonsiliasi.
- Masih sangat bergantung pada disiplin owner/admin memeriksa clearing aging/unverified queue.

### Opsi B — attachment/evidence file menjadi precondition

**Isi.** Payment tidak boleh dibuat sebelum ada evidence file/reference yang valid.

**Kelebihan.**

- Mengurangi klaim tanpa bukti sama sekali dan memperkuat investigasi awal.
- Audit trail lebih kaya: siapa upload, kapan, file hash apa, siapa review.
- Bila digabung duplicate report/review, bukti lama atau reuse lintas target lebih mudah terlihat.

**Kekurangan.**

- **Tidak kompatibel langsung dengan lifecycle attachment current.** Attachment link harus menunjuk object yang sudah ada; object type aktif V1 hanya `payment_allocation` dan `sale_document`, sedangkan `receivable_payment` masih future-reserved. Payment piutang yang belum diposting belum punya target immutable untuk dilink.
- Precondition sebenarnya membutuhkan desain baru: draft/pending payment, evidence-intake object, atau two-phase upload-then-post. Itu bukan sekadar menambah field di Task 7.
- Foto tetap bukan bukti settlement. Kasir/backoffice masih dapat mengupload screenshot palsu/lama, bukti milik transaksi lain, atau bukti transfer ke rekening pribadi yang tampak valid.
- Bila hanya “ada file”, kontrolnya lemah. Bila harus `accepted_as_evidence` oleh reviewer, payment tertunda menunggu manusia dan menimbulkan bottleneck/segregation-of-duties baru.
- Upload failure, privacy byte, quota, dan backup artifact menjadi blocker operasional; padahal ATT-G3/G7/G8 belum diputuskan.

### Opsi C — tolak total sampai attachment module live

**Isi.** Semua backoffice non-cash fail-closed; hanya counter payment yang dilanjutkan pada Task 7.

**Kelebihan.**

- Tidak ada AR yang dilunaskan oleh klaim non-tunai palsu melalui jalur backoffice.
- Buku besar tidak menampung asset unverified dari backoffice.
- Error behavior sederhana dan aman sementara.

**Kekurangan.**

- Pembayaran nyata tetap dapat terjadi di luar aplikasi (WhatsApp/transfer manual/catatan kertas), lalu dimasukkan kemudian dengan backdate; ini mengulangi masalah evidence yang ingin dihilangkan.
- Customer tetap tampak berhutang meski sudah membayar; reminder/penagihan dapat salah sasaran.
- Bank actual dan buku dapat berbeda karena uang masuk tidak dicatat tepat waktu.
- Tidak menghapus kebutuhan keputusan evidence setelah attachment live; hanya menundanya.
- Activation nanti tetap menunggu attachment object registry, ATT gates, backup coverage, dan integrasi receivables.

### Opsi D — posted unverified, tetapi wajib clearing-first

**Isi.** Payment boleh dibuat, tetapi non-cash backoffice selalu dipandang klaim in-transit/clearing sampai accounting settlement evidence/reconciliation valid. `settlementReference` teks wajib; `bank_direct` untuk backoffice unverified ditolak atau paling tidak tidak boleh dipakai tanpa owner decision tambahan.

**Kelebihan.**

- Tetap operasional seperti Opsi A, tetapi laporan bank final tidak ikut tercemar oleh klaim yang belum terbukti.
- Memanfaatkan arsitektur custody yang sudah ada: default `qris`/`transfer_debit` sudah `provider_custody`; journal clearing (`1020`) dan settlement evidence memang dirancang untuk pola ini.
- Clearing aging dapat menjadi control total: semua klaim non-cash yang belum settle terlihat per channel/location/reference.
- Tidak bergantung pada attachment module, sehingga Task 7 tidak menunggu ATT-G8/backup bytes.

**Kekurangan.**

- AR tetap turun sebelum settlement terbukti; fraud “melunaskan piutang tanpa uang” masih mungkin, meski lebih mudah dideteksi lewat clearing aging.
- Untuk transfer yang memang langsung masuk bank, representasi clearing bersifat konservatif tetapi sementara tidak seakurat saldo bank ekonomis.
- Settlement evidence current belum otomatis link ke payment/tender piutang; matching per dokumen tetap membutuhkan reconciliation lane.
- Owner harus menerima bahwa clearing adalah pos kontrol sementara, bukan berarti provider selalu menahan uang secara fisik.

## 4. Konsekuensi accounting, audit, dan fraud per opsi

### Opsi A

- **Accounting:** `Dr asset sesuai custody / Cr AR`. Bila custody `provider_custody`, risiko terbatas pada clearing; bila `bank_direct`, bank final ikut overstated saat klaim palsu.
- **Audit:** actor, device, location, tanggal `received_at`, timestamp `recorded_at`, channel, bank, amount, allocation, reference, idempotency, dan journal tercatat immutable. Tidak ada bukti independen bahwa uang benar-benar pindah.
- **Fraud yang masih bisa dipalsukan:** klaim transfer/QRIS fiktif, nominal/rekening tujuan yang salah, reference hasil ketikan, re-use reference lama, kolusi customer-backoffice.
- **Fraud yang tidak bisa dilakukan diam-diam:** mengedit tender/allocation/journal setelah posting, menghapus jejak actor, mengubah status menjadi reconciled dari payment write path, atau memakai drawer backoffice.
- **Rekonsiliasi:** mungkin tetapi lemah bila reference optional/duplikat; yang tidak dapat direkonsiliasi adalah kebenaran ekonomis klaim tanpa mutasi/provider evidence.

### Opsi B

- **Accounting:** lebih sedikit posting unverified, tetapi foto tidak mengubah kualitas settlement. Bila payment tetap diposting setelah upload tetapi sebelum review, manfaat kontrol kecil. Bila menunggu review, recognition payment tertunda.
- **Audit:** paling kaya karena ada upload hash/review/tombstone events. Namun audit membuktikan file pernah diupload, bukan kebenaran isi atau settlement.
- **Fraud yang masih bisa dipalsukan:** screenshot editan, foto bukti lama, bukti transaksi lain, transfer ke rekening pribadi, kolusi reviewer.
- **Fraud yang berkurang:** klaim tanpa bukti sama sekali dan reuse bukti yang terdeteksi duplicate.
- **Rekonsiliasi:** attachment membantu investigasi manual, tetapi tidak dapat direkonsiliasi otomatis ke bank tanpa settlement evidence. Ketergantungan pada bytes juga menambah risiko restore: financial evidence tidak lengkap bila blob store tidak ikut backup.

### Opsi C

- **Accounting:** paling konservatif di buku: tidak ada AR reduction dan tidak ada asset unverified dari backoffice. Namun realitas ekonomis dapat bergerak lebih dulu daripada ledger, menciptakan perbedaan bank-vs-buku di luar sistem.
- **Audit:** denial attempts teraudit, tetapi legitimate collection events tidak tercatat saat terjadi. Saat nanti dimasukkan backdate, konteks waktu/actor menjadi lebih lemah.
- **Fraud yang berkurang:** penyalahgunaan jalur backoffice non-cash untuk melunaskan piutang palsu.
- **Fraud yang masih/justru bisa terjadi:** uang dikumpulkan di luar sistem, disimpan sementara oleh aktor, atau dicatat kemudian dengan narasi berbeda; owner kehilangan timely visibility.
- **Rekonsiliasi:** buku bersih dari klaim unverified, tetapi rekonsiliasi operasional nyata dapat lebih buruk karena pembayaran terjadi off-system.

### Opsi D

- **Accounting:** `Dr 1020 clearing / Cr 1100 AR`; bank final tidak naik sampai settlement evidence. Bila klaim palsu, clearing overstated dan AR understated, tetapi bank tidak ikut overstated. Reversal mengembalikan AR dan inverse clearing.
- **Audit:** sama kuatnya dengan A, ditambah custody semantics yang tidak ambigu. Settlement reference wajib membuat denial/incomplete payload teraudit sebelum financial document dibuat.
- **Fraud yang masih bisa dipalsukan:** klaim fiktif dan reference palsu/reuse. Bedanya, pelaku tidak dapat membuat klaim itu tampak sebagai uang bank final.
- **Fraud yang tidak bisa dilakukan diam-diam:** mengaku settlement final tanpa accounting settlement evidence, mengedit tender, memakai drawer, atau menghapus clearing aging.
- **Rekonsiliasi:** paling kuat di antara opsi yang tidak menunggu attachment. Clearing per channel/location/reference dapat dibandingkan dengan provider export/bank mutation; yang tetap tidak dapat direkonsiliasi otomatis adalah link final settlement batch ke tender individual sampai reconciliation lane dibuat.

## 5. Dampak terhadap schema, permission, dan API Task 7

| Aspek | A | B | C | D |
|---|---|---|---|---|
| Schema payment | Tidak perlu perubahan; schema planned sudah cukup | Berpotensi perlu desain baru: draft evidence/pending payment/evidence-intake object; tidak cukup hanya `settlement_reference` | Tidak perlu perubahan; field backoffice tetap ada tetapi belum dipakai | Tidak perlu schema baru bila custody clearing existing dipakai; perlu invariant/test bahwa backoffice unverified tidak memakai `bank_direct` |
| Attachment schema | Tidak menjadi dependency | Menjadi dependency production dan perlu aktivasi `receivable_payment` atau object pre-posting baru | Menjadi dependency activation nanti, tetapi tidak untuk Task 7 counter | Tetap optional/detective, bukan precondition |
| Permission | `piutang.payment.create` server-side untuk counter/backoffice; tidak default PIN sesuai control floor | Tambahan dependency `attachment.create/read/review` serta matrix reviewer; perlu memutuskan siapa boleh accept evidence sebelum posting | `piutang.payment.create` backoffice tetap technically ada tetapi validation menolak; audit denial wajib | Sama seperti A; `accounting.custody.manage` tetap owner/admin high-permission, client tidak boleh memilih custody bebas |
| API write | `POST /api/piutang/payments` menerima backoffice non-cash, `cashSessionId:null`, no drawer channel, settlement metadata valid, response `settlementStatus:'unverified'` | Perlu input/token evidence atau two-phase endpoint; error `evidence_required`, invalid target, upload incomplete, review pending; semantics rollback/atomicity harus didesain | Endpoint menolak backoffice non-cash dengan error/audit explicit; counter tetap jalan | Sama seperti A plus validasi settlement reference wajib dan custody server-derived clearing; response/read model harus membedakan clearing vs bank final |
| Read/UI | Harus menampilkan “unverified/belum direkonsiliasi”, bukan “verified” | Harus menampilkan status upload/review tanpa menyamakan evidence dengan settlement | Menampilkan fitur backoffice disabled sementara dan alasan gate | Harus menampilkan clearing aging/unverified queue secara jelas |
| Rework risk | Rendah | Tinggi; chicken-and-egg object link dapat memaksa redesign | Rendah untuk schema, tinggi untuk operasi/activation nanti | Sedang; lebih banyak invariant journal/custody/reconciliation tetapi memakai arsitektur yang sudah ada |

## 6. Rekomendasi

Rekomendasi brief ini: **pilih Opsi D sebagai interpretasi ketat dari arah conservative G5**, dengan syarat explicit berikut:

1. Backoffice non-cash boleh posted sebagai klaim murni, tidak menunggu attachment module.
2. `settlementReference` teks wajib non-empty per tender backoffice non-cash, selain channel/bank/custody metadata yang valid; reference tidak boleh dianggap bukti settlement.
3. Payment write path server-derived custody: backoffice unverified hanya boleh masuk clearing/provider-custody semantics. `bank_direct` tidak boleh dipakai untuk klaim backoffice yang belum terverifikasi kecuali owner membuat exception tertulis per channel.
4. UI/API memakai bahasa “belum terverifikasi/belum direkonsiliasi”; tidak ada label verified dari attachment/payment posting.
5. Sebelum production activation, owner/admin harus punya minimum operational queue untuk unverified/clearing aging dan exception handling; bila queue itu belum ada, fitur boleh selesai dibangun tetapi tidak boleh production-activated.
6. Attachment tetap dianjurkan kemudian sebagai kontrol detektif/investigasi, bukan precondition immutable payment, kecuali owner nanti menyetujui desain two-phase yang terpisah.

Alasan rekomendasi: Opsi D menjaga operasional penagihan tetap tercatat tepat waktu, tidak menambah dependency pada attachment/backup gates yang belum selesai, dan menghindari klaim palsu langsung mengotori saldo bank final. Opsi A tetap dapat diterima bila owner ingin persis mengikuti rekomendasi spec dan menerima risiko custody mapping apa adanya; Opsi B terlalu besar untuk Task 7 karena lifecycle attachment tidak cocok; Opsi C paling aman di buku tetapi berisiko mendorong pembayaran nyata kembali ke WhatsApp/catatan luar.

Ini tetap **rekomendasi**, bukan keputusan. Task 7 harus berhenti pada gate ini sampai owner memilih A/B/C/D dan menjawab sub-pertanyaan exact.

## 7. Pertanyaan follow-up untuk owner/orchestrator

1. Apakah “attachment reference” yang dimaksud owner adalah file upload, nomor/reference settlement teks, atau accounting settlement evidence? Dokumen saat ini membedakan ketiganya dan tidak boleh mencampurnya.
2. Apakah `settlementReference` wajib untuk semua backoffice non-cash tanpa threshold? Jika ada threshold, berapa nominal/channel exact dan mengapa?
3. Apakah transfer langsung ke rekening owner/toko harus tetap dicatat clearing sampai ada mutasi/evidence, atau owner ingin channel tertentu menjadi `bank_direct`? Apa risiko yang owner terima bila memilih `bank_direct`?
4. Bila evidence file nanti wajib, cukup “file ada”, atau harus `accepted_as_evidence` oleh reviewer? Siapa reviewer default dan bagaimana menghindari bottleneck/collusion?
5. Apakah permission backoffice harus dipisah dari counter (`piutang.payment.create` tetap satu key atau perlu key/action policy terpisah), terutama untuk remote owner/penagih?
6. Berapa SLA operasional maksimum status unverified/clearing sebelum menjadi exception, dan siapa yang wajib menindaklanjuti? Dokumen belum menetapkan threshold aging.
7. Bila klaim unverified ternyata palsu, apakah whole-payment reversal selalu cukup secara operasional, atau perlu exception state/customer hold tambahan sebelum reversal diproses?
8. Apakah production activation boleh terjadi sebelum ATT-G8/final G13 backup attachment selesai bila attachment hanya optional, dan apakah jawaban berubah bila attachment menjadi mandatory?

## 8. Bentuk jawaban owner yang cukup untuk Task 7

Owner tidak perlu menulis panjang; jawaban minimum yang executable adalah:

```text
G5 = [A/B/C/D]
settlementReference backoffice non-cash = [wajib/optional]
custody klaim unverified = [clearing-only/bank-direct boleh per channel: ...]
attachment nanti = [optional detective/precondition setelah desain two-phase]
production activation unverified queue = [wajib sebelum aktivasi/tidak wajib]
```

Tanpa jawaban minimum tersebut, implementer masih harus menebak semantics evidence dan custody; sesuai postur owner-gate, Task 7 tidak boleh menebak.

## Keputusan owner (2026-12-07)

**Opsi D dipilih** — owner: "mana yang paling akurat dan production grade? ikutin itu aja". Syarat exact mengikuti section 6 rekomendasi:

1. Backoffice non-cash boleh posted sebagai klaim unverified tanpa menunggu attachment module.
2. `settlementReference` teks WAJIB non-empty per tender backoffice non-cash; tidak dianggap bukti settlement.
3. Custody server-derived: backoffice unverified hanya clearing/provider-custody; `bank_direct` dilarang untuk klaim unverified tanpa exception tertulis owner per channel.
4. UI/API memakai bahasa "belum terverifikasi/belum direkonsiliasi"; tidak ada label verified dari posting.
5. Sebelum production activation wajib ada operational queue unverified/clearing aging minimum; fitur boleh selesai dibangun tetapi tidak production-activated tanpa itu.
6. Attachment tetap kontrol detektif optional, bukan precondition immutable payment.

Sub-pertanyaan section 1 terjawab: settlementReference wajib non-empty (tanpa threshold); "attachment reference" berarti file upload terpisah, bukan settlement reference teks, dan bukan accounting settlement evidence — ketiganya tidak dicampur.
