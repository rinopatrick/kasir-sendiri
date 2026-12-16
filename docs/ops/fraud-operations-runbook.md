# Runbook Operasi Fraud

**Untuk:** owner, admin toko, dan operator reviewer fraud yang non-teknis.  
**Tanggal verifikasi:** 2026-12-16.  
**HEAD verifikasi:** `91336ed263989056d485e85c03b55eb8452ab389`.  
**Sumber utama:** layar **Fraud** dan **Audit** pada aplikasi web KasirSendiri.

Dokumen ini menjelaskan cara membaca dan menindaklanjuti temuan fraud pada versi aplikasi saat ini. Ia tidak menggantikan keputusan owner, proses disiplin/HR, atau penyelidikan hukum. **Temuan fraud adalah sinyal investigasi, bukan vonis otomatis.**

Runbook ini dibangun di atas audit yang sudah ada:

- `docs/reviews/browser-qa-r4-fraud-2026-12.md` — membuktikan pagination >100 temuan dan workflow review dari UI sampai tersimpan immutable.
- `docs/reviews/fraud-refund-rules-impl-2026-12.md` — menjelaskan rule refund AF-07 dan batasannya.
- `docs/reviews/fraud-rules-effectiveness-2026-12.md` — audit efektivitas rule lama; beberapa gapnya sudah diperbaiki lane lanjutan, tetapi pelajaran noise/evasion tetap relevan.
- `docs/decisions/0027-fraud-audit-lineage-integrity.md` — menjelaskan lineage policy/review dan alert `security.fraud_policy_lineage_violation`.

## 1. Prinsip keselamatan

1. **Jangan menuduh orang hanya dari satu baris temuan.** Cocokkan evidence source, dokumen, waktu, aktor, dan penjelasan operasional dulu.
2. **Jangan mengubah database atau file aplikasi.** Layar Fraud memang tidak menyediakan edit dokumen sumber. Review hanya menambah event review immutable.
3. **Jangan menghapus atau “membersihkan” antrean tanpa alasan nyata.** `false-positive` berarti Anda sudah memeriksa dan menilai temuan itu bukan masalah nyata.
4. **Jangan memakai akun orang lain.** Jika menu atau tombol tidak ada, itu urusan izin akun; minta owner/admin memeriksa hak akses.
5. **Jangan membagikan screenshot berisi data pelanggan, karyawan, atau audit ke pihak yang tidak berkepentingan.**
6. **Tidak ada daftar kontak darurat di aplikasi.** Owner harus memakai tabel kontak pada `docs/panduan-operator/panduan-darurat.md`.

## 2. Permukaan nyata yang tersedia

### 2.1 Layar Fraud

Menu **Fraud** membuka route `#/fraud`. Menu ini hanya muncul bila akun punya izin `fraud.read`.

Bagian yang tersedia:

1. **Kesehatan scan**
   - field **State**, **Coverage**, **Scan terakhir**, **Status terakhir**, **Mulai**, dan **Selesai**;
   - tombol **Jalankan scan manual**;
   - tombol **Muat ulang**.
2. **Temuan fraud**
   - checkbox **Hanya belum direview**;
   - tabel berisi **ID**, **Severity**, **Rule**, **Nilai observasi**, **Threshold**, **Window**, **Sumber**, **Review**, dan **Aksi**;
   - tombol **Detail** pada setiap baris;
   - tombol **Muat 100 temuan berikutnya** bila masih ada halaman berikutnya.
3. Panel detail **Temuan fraud #<ID>**
   - tombol **Kembali ke baris tabel**;
   - field rule, severity, coverage, observed, threshold, window, waktu pertama diamati, waktu terdeteksi, lokasi, dan actor scope;
   - bagian **Evidence source**;
   - bagian **Review terakhir**;
   - bila berizin, form **Disposition review**, textarea **Alasan review**, dan tombol **Simpan disposition**.

### 2.2 Layar Audit

Menu **Audit** membuka route `#/audit` dan memerlukan izin `audit.read`. Layar ini dipakai untuk membaca jejak immutable, termasuk policy activation dan review fraud, bila akun Anda berhak.

Filter yang tersedia:

- **Action exact**
- **Prefix action**
- **Actor user ID**
- **Object type**
- **Object ID**
- **Outcome**
- **Dari tanggal**
- **Sampai tanggal**
- **Limit**

Tombol yang tersedia: **Terapkan filter**, **Reset filter**, **Muat ulang**, dan **Detail** pada baris event.

### 2.3 CLI

Pada HEAD ini **tidak ada CLI fraud yang didukung untuk operator**. `package.json` tidak berisi script fraud. Jangan menjalankan query database atau script tidak resmi untuk “memeriksa” atau “memperbaiki” fraud.

API teknis yang dipakai layar adalah `GET /api/fraud/health`, `GET /api/fraud/findings`, `POST /api/fraud/scans`, dan `POST /api/fraud/findings/:id/reviews`. Endpoint ini dicatat hanya sebagai bukti permukaan; operator non-teknis tidak perlu memakainya langsung.

## 3. Siapa boleh melakukan apa

### 3.1 Template role bawaan

| Kemampuan | Cashier bawaan | Owner bawaan |
|---|---:|---:|
| Melihat menu **Fraud** (`fraud.read`) | Tidak | Ya |
| Menjalankan **Jalankan scan manual** (`fraud.scan`) | Tidak | Ya |
| Menyimpan disposition review (`fraud.review`) | Tidak | Ya |
| Mengelola policy fraud (`fraud.policy.manage`) | Tidak | Ya, tetapi lihat batasan di bagian 8 |
| Melihat **Audit** (`audit.read`) | Tidak | Ya |

Catatan penting:

- Role bawaan **Admin** juga tidak berisi izin fraud pada seed awal. Jangan menganggap admin otomatis bisa membaca fraud.
- Owner dapat mengubah role/permission lewat administrasi identitas. Karena itu tabel di atas adalah default, bukan janji untuk setiap instalasi. Yang berlaku nyata adalah permission efektif akun.
- `fraud.scan`, `fraud.review`, dan `fraud.policy.manage` termasuk capability yang dibatasi untuk sesi remote. Pada sesi remote, server dapat menolak bila akun tidak juga punya `remote.admin`.
- Sesi PIN kasir tidak dapat memakai capability fraud, karena izin fraud tidak masuk scope PIN POS.
- Visibilitas baris mengikuti scope lokasi akun. Baris berlokasi lain dapat tidak tampil. Jangan menyimpulkan “tidak ada fraud di toko lain” hanya dari scope akun Anda.

### 3.2 Apa yang tetap tidak boleh dilakukan siapa pun dari layar Fraud

- Mengubah atau menghapus penjualan, retur, movement, cash session, atau audit sumber.
- Mengubah atau menghapus temuan fraud lama.
- Mengedit atau menghapus review yang sudah tersimpan.
- Menonaktifkan kasir, mencabut perangkat, atau mengubah permission langsung dari layar Fraud. Itu keputusan owner terpisah dan harus dilakukan lewat surface administrasi yang sah bila memang diperlukan.
- Menandai review atas temuan yang mengimplikasikan diri sendiri. Server menolak review bila `Actor scope` temuan sama dengan reviewer; minta reviewer/owner lain.

### 3.3 Peran kasir yang benar

Kasir bawaan tidak menggunakan layar Fraud. Tugas kasir saat melihat kejanggalan operasional adalah:

1. lanjutkan pekerjaan hanya bila aman dan sah;
2. jangan menutupi selisih kas, retur, void, atau diskon;
3. catat fakta netral: jam, nomor struk/dokumen, item, nominal, siapa yang hadir;
4. laporkan ke owner/admin;
5. jangan membuka akun orang lain, mengedit data, atau mengambil tindakan balasan sendiri.

## 4. Prosedur membaca kesehatan scan

Selalu mulai dari **Kesehatan scan**, bukan langsung dari daftar temuan.

| State | Arti praktis | Tindakan operator |
|---|---|---|
| `never_run` | Belum ada scan yang tercatat | Jangan menyimpulkan toko bersih. Bila berizin, jalankan scan manual atau hubungi owner. |
| `healthy` | Scan terakhir berstatus selesai dan coverage terbaca | Periksa juga tanggal **Mulai**/**Selesai** dan **Coverage** sebelum memakai hasilnya. |
| `failed` | Scan terakhir gagal | Baca banner error. Jangan memakai temuan lama seolah evidence terbaru. Eskalasikan bila gagal berulang. |
| `stale` | Scan belum pernah berhasil atau dianggap kedaluwarsa oleh aplikasi | Jalankan scan manual bila berizin; jangan mengandalkan daftar lama. |

Coverage:

- `complete` — evidence yang dibutuhkan scanner terbaca lengkap untuk scan itu.
- `partial` — ada evidence yang hilang. Temuan masih mungkin berguna, tetapi **tidak adanya temuan bukan bukti bersih**.
- `unavailable` — coverage tidak dapat dipakai. Jangan mengambil kesimpulan bersih dari scan tersebut.
- `—` — belum ada coverage karena belum ada scan berhasil.

Coverage di bagian ini adalah coverage **scan run**. Bila scan manual selesai dengan coverage `partial`, UI tidak menampilkan alasan detailnya meskipun API teknis mengembalikan `coverageReason`. Anggap evidence tidak lengkap dan eskalasikan bila keputusan penting bergantung pada ketiadaan temuan.

### Menjalankan scan manual

1. Buka menu **Fraud**.
2. Pada **Kesehatan scan**, tekan **Jalankan scan manual**.
3. Tunggu sampai selesai. Jangan menekan berulang-ulang.
4. Pesan sukses berbunyi kira-kira: `Scan manual selesai: coverage <...>, <n> finding baru, <n> duplicate terdedup.`
5. Setelah itu tekan **Muat ulang** bila daftar belum segar.

Bila tombol tidak aktif dan muncul penjelasan bahwa akun tidak punya izin `fraud.scan`, berhenti. Itu bukan kesalahan operator.

Bila scan gagal, layar dapat hanya menampilkan pesan generik `Scan manual fraud gagal.` karena UI tidak merender kode error scan. Salah satu penyebab penting di HEAD adalah tidak adanya policy fraud aktif (`fraud_policy_inactive`). Karena tidak ada UI/CLI operator untuk aktivasi policy, jangan mencoba memperbaiki policy lewat database. Catat state health, waktu, dan pesan persis; eskalasikan ke owner/teknisi. Pada HEAD juga tidak terlihat jalur produksi yang memanggil service aktivasi policy, jadi jangan menganggap instalasi baru otomatis punya policy aktif.

**Batasan penting HEAD:** tidak ada bukti scheduler fraud otomatis di-start oleh server pada HEAD ini. Selain itu state `healthy` menunjukkan scan selesai, tetapi tidak boleh dibaca sebagai jaminan scan masih baru. Karena itu owner harus memeriksa tanggal **Mulai**/**Selesai** dan menjalankan scan manual sebelum investigasi penting, sesuai jadwal toko yang owner tetapkan.

## 5. Cara membaca satu temuan fraud

Buka menu **Fraud**, lalu tekan **Detail** pada baris. Baca dalam urutan ini:

1. **Severity** — `warning` atau `critical`. Ini tingkat sinyal rule, bukan bukti akhir.
2. **Rule** dan versi — kode pola yang memicu temuan, misalnya `af01.cash_variance` v1.
3. **Coverage** — field coverage pada baris temuan. Pada HEAD, implementasi scanner selalu menulis `complete` pada emitted finding, bahkan bila coverage scan run di **Kesehatan scan** adalah `partial`. Karena itu jangan memakai field coverage temuan sebagai bukti evidence lengkap; pakai coverage scan run dan evidence source.
4. **Observed** — nilai yang benar-benar diamati scanner.
5. **Threshold** — batas rule yang terlewati. Bandingkan observed terhadap threshold; jangan menghafal threshold default karena policy dapat berbeda.
6. **Window** — rentang waktu kejadian. Untuk agregasi, window dapat mencakup banyak hari; untuk kejadian tunggal, awal dan akhir dapat sama.
7. **Pertama diamati** — awal evidence pertama dalam pola.
8. **Terdeteksi** — waktu scanner menulis temuan, bukan selalu waktu fraud terjadi.
9. **Lokasi** — `global` atau lokasi ID tertentu.
10. **Actor scope** — user yang menjadi scope pola bila ada. Kosong/`—` berarti rule tidak menunjuk satu aktor atau actor tidak diketahui.
11. **Evidence source** — daftar sumber immutable yang dipakai scanner.
12. **Review terakhir** — disposition, reviewer, waktu, dan alasan terakhir.

Waktu pada layar ditampilkan dari timestamp ISO aplikasi tanpa konversi zona waktu dan tanpa label zona. Scanner memakai timestamp UTC serta banyak window hari UTC. Untuk investigasi lintas shift/malam, perlakukan waktu yang tampil sebagai jam UTC sesuai data aplikasi, bukan otomatis WIB.

### Membaca nilai uang, persen, count, dan waktu

- Nilai uang ditampilkan dalam format rupiah minor exact, misalnya dengan dua desimal.
- Nilai persen diberi akhiran `%`.
- `count` berarti jumlah kejadian/dokumen/jam sesuai rule; baca rule-nya.
- `duration_ms` berarti field dikirim sebagai durasi milidetik oleh aplikasi.

**Cacat tampilan yang diketahui pada HEAD:** untuk `af03.rapid_reversal`, scanner menghitung detik tetapi memberi kind `count`; untuk `af03.after_close_reversal`, scanner menghitung detik tetapi memberi kind `duration_ms`. Karena itu jangan membaca angka after-close sebagai milidetik walau labelnya demikian. Interpretasi aman: angka observed pada kedua rule tersebut — dan threshold pada `af03.rapid_reversal` — adalah detik menurut implementasi scanner. `af03.after_close_reversal` tidak mengisi threshold terpisah. Defect unit ini sudah tercatat di audit efektivitas dan tetap ada di HEAD.

### Evidence source

Bagian **Evidence source** menampilkan maksimal 12 sumber ringkas. Jika lebih, layar menyatakan jumlah source tambahan yang tidak ditampilkan ringkas. Setiap sumber menampilkan tipe source dan ID source dalam format kode, diikuti tanda `—` dan role source.

Arti umum:

| Source type | Arti sederhana |
|---|---|
| `cash_session` | sesi laci kasir |
| `sale_document` | dokumen/struk penjualan |
| `sale_line` | baris item penjualan/evidence harga |
| `movement` | movement inventory atau reversal |
| `audit_event` | event audit keamanan/operasi |
| `sales_return_document` | dokumen retur penjualan |
| `sales_return_line` | baris item retur |
| `refund_allocation` | alokasi uang refund |
| `refund_repayment_claim` | klaim pembayaran refund eksternal/non-tunai |

Arti peran source umum:

- `anchor` — baris utama/terbaru yang menjadi jangkar pola.
- `contributing` — baris lain yang ikut membentuk agregasi.
- `document` — dokumen konteks.
- `original` — dokumen/movement asal dari reversal.
- `closure` — sesi laci yang menjadi konteks penutupan.
- `settlement` — alokasi settlement refund.
- `return_context` — dokumen retur konteks.
- `cash_refund` — alokasi refund tunai.
- `posting_audit` — audit posting retur.

Sumber ini **tidak berupa tautan siap klik** pada layar Fraud. Operator harus mencatat type/ID lalu memeriksa modul/audit yang sesuai bila berhak. Jangan mengedit sumber hanya karena sulit dibuka.

**Batasan UI:** context tambahan scanner (misalnya ringkasan reason categories, peer median, total refund, atau interpretasi khusus) disimpan immutable pada payload audit `fraud.finding.created`, tetapi tidak dirender sebagai structured field pada layar Fraud. Jika detail dibutuhkan, owner berizin `audit.read` dapat mencari event audit pembuatan finding seperti di bagian 8.

## 6. Kamus rule yang dapat muncul

Nama rule adalah kode internal. Tabel ini membantu membaca arah investigasi; ia bukan pengganti evidence.

| Rule | Arti sederhana | Severity yang diimplementasikan |
|---|---|---|
| `af01.cash_variance` | Selisih kas pada sesi laci yang sudah ditutup melewati threshold | warning atau critical |
| `af01.repeated_cash_variance` | Selisih kas dengan arah sama berulang dalam window | warning |
| `af01.long_open_session` | Sesi laci masih terbuka terlalu lama | warning |
| `af02.line_reduction_percent` | Harga/diskon satu baris turun melewati persen threshold | warning |
| `af02.margin_below_cost` | Harga efektif berada di bawah cost | critical |
| `af02.low_margin` | Margin positif tetapi di bawah minimum policy | warning |
| `af02.override_count_or_reduction` | Agregat harian override/pengurangan harga melewati count atau nominal | warning |
| `af03.rapid_reversal` | Reversal terjadi cepat setelah movement asli | warning |
| `af03.after_close_reversal` | Reversal penjualan terjadi setelah sesi laci ditutup | warning |
| `af03.reversal_frequency` | Banyak reversal distinct dalam satu hari/scope | warning |
| `af03.adjustment_frequency_or_value` | Adjustment inventory berulang atau bernilai besar dalam scope/hari | warning |
| `af04.login_failure_burst` | Burst kegagalan login pada actor/device | warning |
| `af04.approval_denied_burst` | Burst approval yang ditolak pada actor/device | warning |
| `af04.sensitive_change` | Perubahan sensitif identitas/role/device/config/policy berhasil | critical |
| `af04.clock_rollback` | Audit melaporkan rollback jam | critical |
| `af06.missing_reversal_original` | Reversal menunjuk original yang tidak ada | critical |
| `af06.reversal_inverse_mismatch` | Reversal tidak menjadi inverse exact dari original | critical |
| `af06.multiple_reversals` | Satu original punya lebih dari satu reversal | critical |
| `af06.audit_payload_hash_mismatch` | Hash payload audit tidak cocok | critical |
| `af06.cash_session_closure_inconsistent` | Hitungan close laci tidak konsisten secara aritmetika | critical |
| `af07.refund_frequency` | Frekuensi refund actor/lokasi tinggi dalam window | warning atau critical |
| `af07.refund_value_share` | Nilai/share refund terhadap penjualan tinggi | warning atau critical |
| `af07.damaged_no_restock` | Retur damaged tanpa evidence restock mencapai threshold | warning atau critical |
| `af07.unverified_external_refund` | Klaim refund eksternal tetap unverified melewati umur/nominal threshold | warning atau critical |
| `af07.refund_custody_correlation` | Refund tunai berkorelasi dengan shortage sesi laci yang sama | warning atau critical |
| `af08.cumulative_divergence` | Selisih kas/inventory kecil di bawah threshold tunggal tetapi teragregasi mencurigakan | warning |
| `af08.threshold_gaming_cluster` | Diskon/manual override berulang tepat di bawah threshold dengan pola konsisten | warning |
| `af08.distributed_pattern` | Reversal atau refund tersebar lintas hari tetapi polanya konsisten/teragregasi | warning |

Catatan: rule AF-05 pada policy adalah reporting control klaim non-tunai, bukan emitted fraud finding. Jangan mengharapkan rule `af05.*` muncul sebagai temuan scanner pada HEAD.

Cacat interpretasi lain yang masih ada di HEAD: `af02.override_count_or_reduction` dapat terpicu karena jumlah dokumen, tetapi observed/threshold yang ditulis scanner tetap nominal reduction uang. Akibatnya observed dapat tampak di bawah threshold meski rule terpicu oleh cabang count. Pada kasus ini hitung evidence `sale_document` dan jangan menyatakan inconsistency sebagai bukti pemalsuan hanya dari angka uang.

## 7. Triage severity

Gunakan triage berikut. SLA adalah prosedur operasional runbook ini, bukan timer yang ditegakkan aplikasi.

### 7.1 Periksa coverage scan dulu

- `complete`: lanjut menilai severity dan evidence.
- `partial`: tetap periksa, tetapi jangan menyatakan false-positive hanya karena observed terlihat kecil; evidence bisa hilang.
- `unavailable`: jangan menilai bersih/kotor dari scan itu. Perbaiki scan dulu.

Jangan tertipu field **Coverage** pada detail temuan: di HEAD field itu selalu `complete` untuk emitted finding. Keputusan triage coverage memakai coverage scan run.

### 7.2 Critical

`critical` berarti rule menilai sinyal sangat serius. Perlakukan sebagai prioritas hari yang sama, kecuali bila setelah pemeriksaan evidence ternyata false-positive yang dapat dijelaskan.

Critical dibagi dua:

1. **Critical integritas/keamanan** — AF-06 apa pun, `af04.clock_rollback`, atau `af04.sensitive_change` yang tidak dikenali. Ini berarti evidence atau kontrol sistem sendiri mungkin tidak bisa dipercaya. Ikuti emergency bagian 10.
2. **Critical finansial/operasional** — misalnya cash variance besar, margin below cost, atau refund custody correlation critical. Segera eskalasikan ke owner; jangan menunggu audit mingguan.

### 7.3 Warning

`warning` berarti pola melewati threshold tetapi masih perlu konteks. Warning tetap harus direview; jangan dianggap noise otomatis.

Perhatian khusus:

- AF-08 selalu warning, tetapi justru dirancang untuk pola “low and slow” yang sengaja menghindari threshold tunggal. Jangan meremehkan hanya karena bukan critical.
- AF-02 dan AF-03 dapat terpicu oleh promo sah atau koreksi operasional cepat. Periksa evidence sebelum menyimpulkan fraud.
- AF-01 long-open dan cash variance dapat berasal dari salah hitung atau lupa close. Tetap catat, karena pengulangan adalah sinyal kontrol lemah.

### 7.4 Urutan kerja harian reviewer

1. Centang **Hanya belum direview**.
2. Tinjau critical terlebih dahulu.
3. Tinjau warning AF-07/AF-08 yang berkaitan dengan uang keluar/refund/pola tersebar.
4. Tinjau warning AF-01/AF-02/AF-03/AF-04 lain.
5. Tekan **Muat 100 temuan berikutnya** sampai pesan persis `Seluruh temuan fraud dalam filter ini sudah terjangkau.` muncul, terutama bila volume tinggi.
6. Simpan disposition hanya setelah alasan jelas.

Arti filter **Hanya belum direview** sangat sempit: server hanya menampilkan temuan yang **belum punya review sama sekali**. Begitu satu review tersimpan — termasuk `escalated` — temuan itu hilang dari filter ini. Jadi filter tersebut bukan daftar “belum selesai” atau “masih eskalasi”. Untuk memantau eskalasi, buka daftar tanpa filter atau telusuri audit/review sesuai kebutuhan; jangan menganggap eskalasi hilang berarti kasus sudah selesai.

## 8. Disposition workflow: confirm, dismiss, escalate

Aplikasi memakai tiga label exact. Berikut padanan operasionalnya:

| Label aplikasi | Padanan operasional | Kapan dipakai |
|---|---|---|
| `reviewed` | confirm / acknowledge | Temuan sudah ditinjau dan dianggap valid, actionable, atau setidaknya bukan false-positive; tindakan lanjut dicatat dalam alasan. |
| `false-positive` | dismiss | Setelah pemeriksaan, temuan dijelaskan oleh kondisi sah dan tidak perlu tindakan fraud. |
| `escalated` | escalate | Perlu owner/penyelidik lain, evidence belum cukup tetapi risiko tidak boleh ditutup, atau reviewer berkonflik kepentingan. |

### Langkah menyimpan disposition

1. Pada **Temuan fraud**, tekan **Detail**.
2. Baca evidence sesuai bagian 5.
3. Pada **Disposition review**, pilih `reviewed`, `false-positive`, atau `escalated`.
4. Isi **Alasan review**. Wajib, maksimal 500 karakter.
5. Tekan **Simpan disposition**.
6. Tunggu success banner. Pesan sukses berisi review immutable dan nomor audit event.

Alasan yang baik berisi fakta dan keputusan, misalnya:

```text
Cek struk 2026-12-15 dan cash session 41: refund sah untuk barang rusak, ada approval owner A. Tidak ada tindakan fraud; monitor minggu berikutnya.
```

Alasan yang buruk:

```text
ok
aman saja
sudah tahu
```

### Setelah review tersimpan

- Review bersifat immutable append-only. Tidak dapat diedit/dihapus.
- Layar menampilkan **Review terakhir**. Jika Anda salah memilih disposition, jangan mencoba mengedit. Tambahkan review baru yang menjelaskan koreksi.
- Temuan sumber tidak berubah. Disposition bukan penghapus evidence.
- Jika dua reviewer bekerja bersamaan, salah satu dapat menerima konflik karena optimistic concurrency. Muat ulang temuan, baca review terbaru, lalu putuskan apakah perlu review tambahan.
- Jika temuan mengimplikasikan akun Anda sendiri, server menolak review Anda untuk semua disposition, termasuk `escalated`. Minta reviewer lain yang tidak berkonflik kepentingan. Jangan memakai akun orang lain untuk mengelak.

## 9. Cara membaca policy lineage

Policy lineage menjawab: **aturan versi apa yang aktif, siapa mengaktifkannya, kapan, dan apakah rantai bukti itu masih utuh.**

### 9.1 Yang terlihat di layar Fraud

Detail temuan menampilkan **Rule** dalam bentuk `<ruleId> v<ruleVersion>`, misalnya `af07.refund_frequency v1`.

Itu adalah versi implementasi/rule detector. **Itu bukan nomor versi policy fraud.**

### 9.2 Batasan penting pada HEAD

- Tidak ada layar operator khusus untuk membuat/mengaktifkan fraud policy.
- Tidak ada CLI operator fraud policy yang didukung.
- Permission `fraud.policy.manage` ada dan owner bawaan memilikinya, tetapi surface produksi untuk mengelola policy belum tersedia di UI/CLI pada HEAD.
- Read model Fraud tidak menampilkan `policy_version_id` atau `rules_hash`, sehingga operator **tidak dapat membuktikan rantai lengkap finding → scan → policy version hanya dari layar Fraud**.

Jangan mengarang nomor policy atau menyatakan lineage lengkap bila layar tidak menampilkannya.

### 9.3 Yang dapat dibaca lewat layar Audit

Bila akun punya `audit.read`, buka menu **Audit**.

Untuk aktivasi policy:

1. Pada **Action exact**, isi `fraud.policy.change`.
2. Pada **Object type**, isi `fraud_policy_version`.
3. Tekan **Terapkan filter**.
4. Tekan **Detail** pada event yang relevan.
5. Baca **Waktu**, **Actor**, **Object**, **Outcome**, dan panel **After redacted**.

Payload aktivasi yang sehat memuat petunjuk seperti:

- `activePolicyVersionId` — ID row versi policy yang menjadi aktif;
- `policyVersion` — nomor versi policy;
- `ownerDecisionRef` — referensi keputusan owner yang dicatat saat aktivasi.

Artinya bagi operator:

- actor harus orang yang memang berwenang;
- outcome harus `success`;
- object ID harus cocok dengan versi yang disebut aktif;
- `ownerDecisionRef` harus dapat ditelusuri ke keputusan owner nyata menurut administrasi toko.

Untuk alert lineage:

1. Pada **Action exact**, isi `security.fraud_policy_lineage_violation`.
2. Tekan **Terapkan filter**.
3. Bila ada event, buka **Detail** dan eskalasikan sebagai emergency integritas (bagian 10). Jangan menjalankan prosedur seolah policy aktif dapat dipercaya.

Untuk audit pembuatan temuan:

1. Pada **Action exact**, isi `fraud.finding.created`.
2. Pada **Object type**, isi `fraud_finding`.
3. Pada **Object ID**, isi ID temuan dari layar Fraud.
4. Tekan **Detail**.
5. Panel **After redacted** dapat memuat `ruleId`, `ruleVersion`, `severity`, `coverage`, scope, waktu, dan context tambahan yang tidak tampil di Fraud UI.

Untuk audit review:

1. Pada **Action exact**, isi `fraud.review`.
2. Pada **Object type**, isi `fraud_finding`.
3. Pada **Object ID**, isi ID temuan.
4. Tekan **Terapkan filter**.
5. Detail event membuktikan siapa reviewer, kapan, outcome, previous review, dan panjang alasan. Payload tidak harus memuat seluruh alasan; alasan lengkap tetap terlihat pada review terakhir di layar Fraud.

### 9.4 Apa yang seharusnya terjadi pada lineage sehat

Berdasarkan kontrol implementasi:

- policy aktif harus ditunjang audit `fraud.policy.change` yang cocok;
- referensi activation tidak boleh ditukar diam-diam;
- review fraud harus ditunjang audit `fraud.review` yang cocok;
- bila lineage rusak, pembacaan policy aktif sengaja fail-closed dan alert audit `security.fraud_policy_lineage_violation` ditulis.

Operator tidak perlu menghitung hash. Cukup kenali apakah ada event lineage violation dan jangan melanjutkan keyakinan pada policy bila alert itu ada.

## 10. Kapan fraud finding adalah emergency

Aplikasi tidak memiliki tombol “emergency”. Emergency adalah keputusan operasional owner. Anggap emergency bila salah satu kondisi ini terpenuhi:

1. **Setiap AF-06 critical.** Contoh: hash audit mismatch, reversal tanpa original, inverse mismatch, multiple reversals, atau cash closure inconsistent. Artinya evidence/dokumen inti mungkin rusak atau dimanipulasi.
2. **`af04.clock_rollback`.** Jam sistem mundur/berubah mencurigakan; urutan audit dan dokumen dapat tidak dapat dipercaya.
3. **`af04.sensitive_change` yang tidak dikenali owner.** Contoh: user/role/device/config/policy berubah tanpa keputusan sah.
4. **Ada `security.fraud_policy_lineage_violation` di Audit.** Ini bukan rule finding biasa, tetapi berarti lineage policy tidak bisa dipercaya dan sistem sengaja fail-closed.
5. **Critical finansial yang sedang berlangsung atau berulang**, terutama `af01.cash_variance` critical, `af07.refund_custody_correlation` critical, atau kombinasi beberapa critical pada actor/lokasi yang sama.
6. **Scan gagal berulang saat ada indikasi fraud aktif.** Masalahnya bukan hanya fraud, tetapi toko kehilangan alat pemantau.
7. **Ada bukti tampering fisik/data:** database/file berubah manual, backup hilang, perangkat dicurigai dipakai orang tidak berwenang, atau kasir dipaksa/conflict of interest.

### Tindakan emergency yang aman

1. **Jangan menghapus atau memperbaiki apa pun.** Foto/catat layar, ID temuan, rule, waktu, lokasi, actor scope, dan pesan error.
2. **Pisahkan orang dari evidence.** Jangan berkonfrontasi menuduh di depan pelanggan atau staf lain.
3. Hubungi owner sesuai tabel kontak darurat toko. Bila integritas sistem/audit/policy terlibat, hubungi juga teknisi/implementer.
4. Owner memutuskan apakah perlu menghentikan sementara aktivitas tertentu, memindahkan kasir, menutup shift, atau membatasi permission. Keputusan itu di luar layar Fraud dan harus dicatat.
5. Jangan input ulang, reversal, retur, adjustment, atau edit database untuk “memperbaiki” evidence.
6. Amankan perangkat, USB backup, catatan kertas, bukti pembayaran, dan CCTV bila ada sesuai kebijakan toko.
7. Reviewer yang tidak terimplikasi harus menyimpan disposition `escalated` dengan alasan singkat begitu aman dilakukan. Jangan menunda tanpa catatan bila antrean sudah terbuka.
8. Untuk gangguan listrik/perangkat/restore, ikuti `docs/panduan-operator/panduan-darurat.md`.

### Yang bukan emergency otomatis

- Warning tunggal yang sesuai promo sah dan dapat dijelaskan evidence.
- Long-open session karena lupa close, bila tidak ada selisih atau pola berulang.
- False-positive yang sudah jelas penyebabnya.
- Temuan lama yang sudah direview valid dan tidak ada eskalasi baru.

Tetapi “bukan emergency otomatis” bukan berarti boleh diabaikan. Tetap selesaikan disposition sesuai antrean.

## 11. Batasan dan jebakan yang harus diingat

1. **Tidak ada temuan bukan berarti tidak ada fraud.** Coverage dapat partial/unavailable, evidence capture dapat hilang, dan pola dapat berada di luar model scanner.
2. **Finding bukan vonis.** Scanner membaca pola/threshold; manusia harus memeriksa konteks.
3. **Noise nyata ada.** Promo sah, koreksi cepat, lupa close, atau perubahan admin sah dapat memicu rule. Itu sebabnya alasan review harus spesifik.
4. **Fraudster dapat mencoba bermain di bawah threshold.** AF-08 membantu, tetapi tidak menjamin semua pola stealth tertangkap.
5. **Layar Fraud bukan alat eksekusi.** Ia tidak membatalkan transaksi, mengembalikan uang, menonaktifkan akun, atau mengubah dokumen.
6. **Tidak ada CLI fraud operator pada HEAD.** Jangan menggunakan SQL/script manual.
7. **Tidak ada UI/CLI policy management pada HEAD.** Jangan mengklaim policy sudah diubah lewat aplikasi bila tidak ada surface resmi.
8. **Structured context tidak terlihat di Fraud UI.** Gunakan Audit bila berhak; bila tidak cukup, eskalasikan.
9. **Evidence source tidak clickable.** Catat source type/ID manual untuk investigasi lanjutan.
10. **Review immutable.** Kesalahan disposition harus dikoreksi dengan review baru, bukan edit.
11. **Scheduler/kebaruan scan terbatas.** Jangan percaya label `healthy` tanpa melihat waktu scan; tidak ada bukti scheduler fraud berjalan otomatis pada server HEAD.
12. **Defect unit AF-03 masih ada.** Angka rapid/after-close reversal dihitung detik meski label kind tidak konsisten.
13. **Coverage temuan tidak jujur pada HEAD.** Semua emitted finding ditulis `complete` oleh scanner meskipun scan run bisa `partial`; jangan menjadikannya bukti kelengkapan.
14. **Alasan coverage partial tidak tampil di UI.** Operator hanya melihat status `partial`; penyebab teknis harus dieskalasikan.

## 12. Checklist cepat reviewer

```text
[ ] Buka Fraud dan baca Kesehatan scan.
[ ] Periksa State, Coverage, Mulai, Selesai.
[ ] Jalankan scan manual bila berwenang dan diperlukan.
[ ] Centang Hanya belum direview.
[ ] Tinjau critical dulu, lalu warning prioritas.
[ ] Buka Detail; catat ID, rule, observed, threshold, window, lokasi, actor.
[ ] Baca Evidence source dan cek konteks yang sah.
[ ] Putuskan reviewed / false-positive / escalated.
[ ] Isi alasan spesifik maksimal 500 karakter.
[ ] Tekan Simpan disposition dan tunggu success banner.
[ ] Bila integritas/keamanan/policy lineage terlibat, perlakukan sebagai emergency.
[ ] Bila ragu atau terimplikasi, eskalasikan; jangan memaksa review sendiri.
```

## 13. Bukti grounding HEAD

Runbook ini diverifikasi terhadap implementasi berikut:

- `src/client/screens/FraudScreen.tsx` — nama layar, field, tombol, filter, disposition, pesan permission, pagination, dan immutable review copy.
- `src/client/auth.ts` — route/menu module Fraud/Audit dan permission visibility.
- `src/server/fraud-routes.ts` — route fraud, permission, validasi disposition, dan requirement active policy untuk scan manual.
- `src/fraud/review-service.ts` — alasan wajib/maksimal 500, immutable append review, CAS concurrent review, dan larangan review own finding.
- `src/fraud/scanner.ts`, `src/fraud/refund-rules.ts`, `src/fraud/aggregation-rules.ts` — daftar emitted rule, severity, coverage, dan evidence source.
- `src/fraud/policy.ts` — schema policy dan rule keys.
- `src/fraud/policy-service.ts` serta `docs/decisions/0027-fraud-audit-lineage-integrity.md` — activation lineage, fail-closed behavior, dan alert `security.fraud_policy_lineage_violation`.
- `src/identity/authorization.ts` dan `src/identity/permission-registry.ts` — role seed owner/cashier/admin, permission fraud, remote restriction, PIN scope, dan route permission.
- `src/client/screens/admin/AuditScreen.tsx` — filter dan detail audit yang tersedia.
- `package.json` — tidak ada script CLI fraud.
