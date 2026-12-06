# Backup/Restore Operational Readiness KasirSendiri

Status: draft decision package dan runbook operasional, documentation-only
Tanggal: 2026-12-06
Scope: backup/restore local-first production-grade untuk POS SQLite multi-lokasi. Dokumen ini bukan implementasi dan bukan klaim bahwa fitur backup/restore sudah ada. Ia mensintesis gap antara deployment, migration/cutover, anti-fraud, dan identity/audit tanpa menimpa dokumen sumber.

---

## 0. Ringkasan eksekutif

KasirSendiri dirancang local-first: kasir harus tetap berjualan tanpa internet, SQLite lokal menjadi system of record, dan owner mendapat visibilitas remote melalui overlay network. Deployment yang direkomendasikan adalah satu installation/database per jaringan fisik atau toko; cabang luar gedung adalah installation terpisah. V1 tidak melakukan sinkronisasi transaksi antar-toko.

Karena itu backup/restore bukan utilitas teknis biasa:

- backup yang salah berarti data yang sudah implemented — transaksi/payment, cash session, inventory movement/posting evidence, identity, approval, dan audit — tidak dapat dipulihkan saat corruption, device hilang, atau ransomware. Domain piutang/customer credit/hutang/accounting ledger masih spec/future dan belum ada di schema code state base; begitu domain itu diimplementasikan, artefaknya masuk backup boundary yang sama dan tidak boleh diam-diam di luar scope;
- restore yang salah dapat menghapus transaksi sah dan jejak fraud yang terjadi setelah backup;
- restore ke device/installation yang salah dapat membuat dua system of record atau memindahkan data toko ke perangkat tidak sah;
- restore juga mengembalikan credential, permission, device enrollment, session state, policy, dan approval ke masa lalu, sehingga merupakan peristiwa keamanan.

Rekomendasi postur akhir:

1. Backup utama adalah **snapshot SQLite konsisten** melalui mekanisme SQLite yang terbukti konsisten — arah deployment menyebut Online Backup API atau fallback `VACUUM INTO` — diverifikasi, diberi manifest, dan disimpan minimal di dua media. Ini **belum diimplementasikan** sebagai fitur. Probe runtime lokal pada 2026-12-06 menunjukkan Node `v26.12.1`, `typeof sqlite.backup === "function"`, dan smoke probe kecil mengembalikan Promise yang resolved serta membuat file copy; ini evidence environment penulis, bukan pin runtime produksi dan bukan pembuktian concurrency/durability karena `package.json` hanya mengharuskan Node `>=26.0.0`. API module-level `sqlite.backup(sourceDb, path[, options])` adalah kandidat jalur Online Backup API; pekerjaan implementation adalah membuktikan integrasi async, concurrency, restart/overwrite behavior, verification, durability, dan packaging pada target yang dipin.
2. Restore adalah operasi owner-level/owner-approved yang teraudit, continuity-aware, dan default local-only/operator-attended dengan bukti kehadiran fisik yang ditetapkan owner.
3. Restore drill wajib: backup yang belum pernah diuji hanya membuktikan file pernah dibuat, bukan recoverability.
4. Audit append-only dalam satu database lokal tidak boleh disebut tamper-proof. Implementasi saat ini memiliki trigger anti-update/delete dan `payload_hash`; hash chaining/off-device audit copy masih arah iterasi berikutnya.
5. Rollback migration dan restore backup berbeda. Rollback migration Zona C mengembalikan system of record ke Ketoko dengan carry-back delta; Zona A/B lebih murah dan tidak sama prosedurnya. Restore backup mengembalikan satu installation KasirSendiri ke titik waktu sebelumnya.

---

## 1. Evidence dan batasan

| Sumber evidence | Yang dipakai di sini |
|---|---|
| Branch `docs/deployment-architecture` pinned `68eff4f5936d1b5c81f98ba07e602e05d14595d6`, terutama `docs/design/deployment-arsitektur.md` | packaging, pipeline update/migration, desain backup SQLite, retensi awal, remote access, model multi-location |
| Branch `docs/migration-cutover-plan` pinned `9b371a3c63c872a1a4c8d81bedcd5fc8c8453a0b`, terutama `docs/design/migrasi-cutover-plan.md` | freeze window, backup/baseline pre-import, dry-run, sign-off, rollback Zona A/B/C, carry-back delta |
| Branch `docs/anti-fraud-threat-model` pinned `300a54b6ec15d45e2651c9ed343d301775c96d83`, terutama `docs/design/threat-model-anti-fraud.md` | AC-12, D15/D16, backup/restore sebagai operasi sensitif, audit sebagai aset independen |
| `docs/specs/2026-12-03-identity-access.md` di branch kerja ini | identity/device/session contract, audit security trail, emergency recovery lokal, status hash chaining sebagai peningkatan |
| Code state base lane `944d2e2ceed9ab752eec198985a21c150f02ca91` dan branch `feat/identity-access-implementation` pinned snapshot `cb0eab02582375cdef0c7fa06b9b406d9553d04c` | fakta implementasi permission registry, audit store, auth session/device/credential; branch implementation memuat lanjutan UI/admin, tetapi kesimpulan backup/restore di dokumen ini diverifikasi terhadap code state base lane |
| Branch `feat/identity-recovery-task14` pinned snapshot `32fb2fa54c2c86d602440797b161f707daae8704` pada 2026-12-06 | evidence intermediate/historical untuk owner break-glass lokal. Pada snapshot ini script membuat device enrollment sekali pakai, sedangkan runbook branch yang sama menyatakan enrollment tidak dibuat; kontradiksi internal ini tidak boleh dijadikan kontrak final |
| Branch `feat/identity-recovery-final`/`feat/identity-recovery-reconciled` pinned `98e57bfe8fee6d93dd0c0682cea22b9431a7af28` dan `feat/identity-recovery-complete` pinned `9a7ba9cba335466f864396c86f5075a66b9e2be6` | evidence recovery lane berbeda: `complete` adalah descendant `final`/`reconciled`, sedangkan `task14` divergen dari jalur itu. Pada lane `final`/`reconciled`/`complete` script tidak membuat device enrollment/session otomatis, dan runbook complete secara eksplisit menyatakan device enrollment otomatis tidak diimplementasikan. Lane-lane ini belum terintegrasi ke code state base lane; owner harus memilih kontrak recovery canonical sebelum disaster recovery dianggap operasional |
| ADR 0002, 0007, 0008, 0009, 0011 | ledger/reversal-only, visibilitas di atas pembatasan, produk generik, remote visibility, prerequisite production-grade |

Evidence cross-branch dibaca pada 2026-12-06. Dokumen ini tidak menggantikan dokumen sumber; ia mensintesis gap dan keputusan yang belum dijawab di satu tempat. Jika ada konflik, dokumen sumber tetap evidence utama dan konflik harus dibawa ke owner gate.

Catatan metadata: `package.json` saat ini menyebut “online-first, emergency offline”, sedangkan deployment/spec identity dan model operasional yang menjadi evidence utama dokumen ini memakai local-first. Dokumen ini memperlakukan local-first sebagai premise arsitektur yang direkomendasikan; metadata package yang kontradiktif adalah stale/cross-lane inconsistency documentation-only yang perlu owner/product rapikan di lane terpisah, bukan bukti bahwa backup/restore boleh bergantung pada internet.

Canonical sejak integrasi adalah file ini di branch `main`. Branch `docs/operations-readiness-final` adalah sumber reviewed-final historis; draft dengan nama sama di worktree lane lama hanya historical input/read-only dan dapat divergen. Materi dari draft lama hanya dipakai setelah diverifikasi ulang terhadap evidence.

---

## 2. Model operasional local-first multi-lokasi

Asumsi yang mengikat:

1. Satu installation adalah satu system of record SQLite untuk satu jaringan fisik/lokasi operasional.
2. Gudang/location dalam LAN yang sama dapat berada dalam satu installation.
3. Cabang luar gedung adalah installation terpisah agar tetap dapat berjualan saat internet/overlay putus.
4. Tidak ada sinkronisasi transaksi antar-installation pada V1; owner berpindah dashboard per toko melalui overlay private network.
5. Copy/merge file database bukan mekanisme sync yang sah.
6. Metadata backup read-only lintas toko — misalnya catalog status backup — boleh menjadi optional operational inventory di masa depan. Itu berbeda dari transaction sync, bukan precondition V1, dan tidak boleh membuat backup satu toko dapat mengubah system of record toko lain.

Fakta runtime HEAD: server membuka SQLite melalui `new DatabaseSync(process.env.KASIR_DB ?? 'artifacts/kasir-sendiri.db')`; path produksi/packaging belum final. Migration mengatur `busy_timeout` dan foreign keys, tetapi tidak menetapkan `journal_mode=WAL`; karena itu dokumen ini tidak berasumsi WAL aktif. Desain backup harus divalidasi terhadap journal/locking mode yang akhirnya dipilih implementation.

Akibatnya backup boundary bersifat **per installation**. Tidak ada satu backup global yang mewakili semua toko. RPO/RTO, restore drill, wrong-device guard, dan continuity harus dinilai per installation.

Istilah:

- **RPO:** berapa banyak transaksi maksimal yang boleh hilang.
- **RTO:** berapa lama operasional boleh berhenti/terdegradasi.
- **Continuity:** kemampuan menjelaskan urutan sebelum/sesudah restore, termasuk transaksi yang hilang karena rollback waktu.

---

## 3. Taksonomi yang tidak boleh dicampur

| Bentuk | Definisi | Cocok untuk | Tidak cocok untuk | Status saat ini |
|---|---|---|---|---|
| File-level copy mentah | Menyalin file database beserta sidecar journal/WAL/SHM bila ada dari filesystem | forensic capture saat aplikasi benar-benar berhenti dan operator paham risikonya | backup rutin saat POS hidup; bila WAL aktif state terbaru dapat berada di WAL dan copy setengah jalan dapat corrupt | tidak ada fitur; deployment justru melarangnya sebagai backup rutin |
| Logical export | export data bisnis/audit dalam CSV/JSON/format portabel per domain | arsip, migrasi, investigasi, rekonsiliasi, pertukaran data terbatas | disaster recovery penuh karena tidak menjamin seluruh internal state konsisten | `audit.export` aktif; export database/penuh belum ada |
| Operational snapshot | snapshot SQLite konsisten melalui Online Backup API/`VACUUM INTO`, dengan integrity check dan manifest | backup rutin, pre-update, pre-migration, pre-restore, disaster recovery satu installation | sync antar-toko atau rollback selektif satu dokumen | desain saja; belum ada service/scheduler/manifest |
| Restore drill | latihan membuka/merestore backup ke file sementara/environment non-produksi dan memverifikasi hasil | membuktikan recoverability dan mengukur RTO | menjalankan produksi langsung dari backup tanpa continuity control | belum ada fitur/runbook terimplementasi |
| Disaster recovery | proses end-to-end memulihkan layanan setelah device rusak/hilang/ransomware/corruption, termasuk hardware, install ulang, credential, overlay, printer, data, dan continuity | insiden besar | koreksi satu transaksi; itu harus reversal/correction bisnis | belum ada prosedur produk; dokumen ini outline target |

Perbandingan method snapshot yang harus dipilih implementation:

- **`sqlite.backup` / Online Backup API:** jalur utama yang direkomendasikan karena dirancang untuk copy database SQLite yang sedang berjalan. Pada Node lokal API ini ada sebagai function module-level async, tetapi belum dipakai codebase. Implementasi tetap harus menguji behaviour saat write concurrent, process restart, target file sudah ada, media penuh, dan backup di-cancel.
- **`VACUUM INTO`:** fallback physical-database rebuild/copy yang konsisten bila dijalankan dengan benar, tetapi bukan logical export CSV/JSON; ia tidak setara dengan forensic capture karena free-page/deleted remnants tidak dipertahankan. Ia juga dapat lebih berat untuk database besar.
- **Forensic copy saat aplikasi berhenti:** copy file database + sidecar journal/WAL/SHM dalam keadaan quiesced hanya untuk investigasi/insiden, bukan backup rutin. Ia dapat mempertahankan artefak forensic tetapi tidak boleh menjadi mekanisme backup harian yang dibuat saat POS hidup.

Restore backup bukan cara membatalkan satu transaksi. Pembatalan/koreksi transaksi mengikuti invariant ledger/reversal-only ADR 0002 dan kontrol anti-fraud. Restore adalah rollback waktu seluruh installation.

---

## 4. Kebutuhan production-grade minimum

Sebelum production-grade, sistem/runbook harus menjawab:

1. **Apa yang dibackup:** database SQLite, konfigurasi installation relevan, dan attachment eksternal bila nanti attachment tidak disimpan dalam database.
2. **Kapan:** jadwal rutin, sebelum update, sebelum migration/cutover, sebelum restore, dan sebelum maintenance berisiko.
3. **Bagaimana konsisten:** memakai mekanisme SQLite yang transaksional dan terbukti pada runtime deployment, bukan copy file mentah saat database aktif. `sqlite.backup` module-level adalah kandidat utama pada Node >=26; implementation gate adalah integrasi async/concurrency/restart/overwrite/packaging, bukan keberadaan API.
4. **Bagaimana valid:** verifikasi dilakukan pada copy/candidate read-only atau scratch file, bukan backup immutable asli. Minimum: `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, smoke query tabel kritis, count/hash sampel bisnis, validasi invariant semantik yang relevan, hash manifest, dan drill berkala. Hash manifest membuktikan integrity accidental-corruption hanya bila manifest sendiri terlindungi; attacker yang dapat mengganti backup sering juga dapat mengganti hash. Untuk malicious-restore threat, authenticity memerlukan HMAC/signature dengan key terpisah, external trusted registry/catalog, write-protected evidence, atau boundary risiko yang owner terima tertulis.
5. **Di mana:** minimal dua failure domain yang benar-benar berbeda. Disk internal plus USB yang selalu tercolok hanya memisahkan media, bukan failure domain ransomware/site; production minimum harus punya satu copy offline/write-protected/versioned atau offsite encrypted, kecuali owner menulis acceptance risiko secara eksplisit.
6. **Siapa boleh:** permission eksplisit; restore owner-level/owner-approved dan tidak ada route teknis di luar registry.
7. **Bagaimana backup tidak bocor:** proteksi filesystem, enkripsi offsite, recovery key terpisah, export permission-gated.
8. **Bagaimana restore terlihat:** pre/post restore marker dan evidence continuity di luar database yang direstore, actor/device/reason, backup id/umur/hash, restore incarnation/generation, status continuity, dan link ke replay/penyesuaian.
9. **Apa efek pada session/credential:** posture eksplisit, minimal force re-login dan revalidation device/permission/approval.
10. **Bagaimana toko tetap berjualan:** mode manual/degraded yang diputuskan owner dan replay yang tidak menyebabkan double posting.
11. **Bagaimana installation tidak tertukar:** manifest berisi installation/location/app/schema/backup identity; mismatch ditolak default.
12. **Kapan backup dihapus:** retensi serta legal/investigation hold eksplisit; snapshot pre-update/pre-cutover tidak ikut rotasi biasa.
13. **Bagaimana durability diputuskan:** journal mode final, `synchronous`, checkpoint behavior bila WAL, single-instance/process-lock guarantee, shutdown/handle-closure orchestration, dan power-loss behavior harus diputuskan serta diuji; migration code state base hanya mengatur `busy_timeout` dan foreign keys.
14. **Siapa actor teknisnya:** capability matrix harus membedakan create/list/read metadata/verify/drill/export/retention hold/restore/remote restore. Scheduler tidak boleh menjadi actor anonim; service actor harus teraudit dan least-privilege.
15. **Bagaimana waktu dipercaya:** backup timestamp, retention, audit ordering, dan continuity tidak boleh bergantung pada wall clock lokal saja; perlu monotonic sequence/restore incarnation sebagai cross-check karena audit writer saat ini hanya mendeteksi clock rollback saat write baru terjadi.

### 4.1 Artifact scope matrix untuk backup dan disaster recovery

SQLite adalah system of record utama, tetapi disaster recovery tidak selesai dengan satu file database. Scope artefak harus diputuskan dan dimanifestasikan:

| Artefak | Di dalam SQLite? | Backup terpisah/offsite? | Re-provision saat DR? | Tidak boleh dibackup? | Verifikasi/urutan restore |
|---|---:|---:|---:|---:|---|
| dokumen bisnis yang sudah implemented, inventory movement/posting request, payment allocation, sesi laci, approval, policy, user/role/permission/device state, audit events | ya | ikut snapshot database + copy terenkripsi | tidak | tidak | restore database lebih dulu; integrity/smoke count tabel kritis |
| binary aplikasi/installer dan versi migration | tidak | installer/version manifest sesuai retensi update | ya, install binary kompatibel | tidak | binary harus kompatibel dengan `PRAGMA user_version`; jangan migrasikan backup immutable asli |
| env deployment non-secret (`KASIR_DB`, port, host, path, printer profile bila di luar DB) | tidak/tidak pasti | inventory konfigurasi owner-controlled | ya | tidak | catat sebelum incident; restore sebelum start service |
| NetBird/overlay peer config, setup key, credential device jaringan | tidak | tidak dalam backup database; hanya owner-controlled secret/process | ya, re-enroll/re-provision | ya, secret mentah tidak boleh masuk backup umum | akses remote diverifikasi setelah data dan service lokal benar |
| credential user/PIN, device enrollment code, device secret, session token, approval code | hanya verifier/hash di SQLite | ikut database dalam bentuk hash/verifier | secret mentah selalu diganti/di-provision ulang bila compromise | plaintext secret tidak pernah | rotasi/revalidasi sesuai G6 dan insiden pencurian backup |
| recovery key/password backup | tidak | copy owner terpisah dari database/media backup | ya, diminta saat decrypt | ya, tidak di database/folder backup | uji saat drill; key hilang berarti backup encrypted tidak terpulihkan |
| attachment bukti pembayaran masa depan bila file eksternal | tidak | wajib masuk scope backup terpisah dengan manifest/hash | tidak, tetapi harus dipasang ulang path-nya | tidak | restore setelah database; verifikasi referensi dokumen ↔ file |
| credential provider/offsite seperti rclone config/token/API key | tidak | tidak dalam backup umum; owner-controlled secret inventory bila diperlukan | ya, re-provision/rotate | plaintext secret tidak boleh masuk backup umum | cek scope token; token bocor dapat membaca/menghapus copy offsite |
| authenticity signing key, verification key, atau trusted-catalog credential | tidak | private signing key/catalog credential tidak dalam backup umum; public verification material atau catalog hash boleh masuk manifest/copy owner-controlled | ya, re-provision/rotate bila compromise | plaintext private key/catalog secret tidak boleh masuk backup umum | uji negative case saat drill; compromise berarti catalog/candidate lama harus distrust dan di-anchor ulang |
| backup catalog/manifest/log verification | tidak | ya, ikut media kedua/offsite | tidak | tidak | dibaca sebelum memilih backup kandidat; untuk authenticity harus dilindungi atau ditandatangani |

Beberapa secret memang harus **re-provisioned**, bukan dibackup. Backup bukan alasan untuk mengabadikan credential atau key dalam bentuk yang dapat dipakai ulang.

---

## 5. Threat model backup/restore

Kontrol dalam section ini adalah target/control requirements untuk design dan runbook, bukan klaim implementasi. Status implemented/reserved/absent hanya ditentukan di section 7.

### 5.1 Corruption database atau storage

Skenario: power loss, disk/USB rusak, filesystem error, atau migrasi yang sukses secara teknis tetapi salah secara logika.

Kontrol: snapshot pre-update/pre-migration terverifikasi; integrity check backup; smoke check bisnis setelah restore; stop-the-line saat corruption dicurigai. Residual risk: corruption lama dapat ikut tersalin ke backup pendek, sehingga retensi mingguan/bulanan dan drill sampel penting.

### 5.2 Ransomware atau accidental overwrite

Skenario: PC terenkripsi ransomware, USB yang selalu tercolok ikut terenkripsi, atau operator menimpa backup yang benar.

Kontrol: dua failure domain yang benar-benar berbeda; copy tidak selalu writable; minimal satu copy offline/write-protected/versioned atau offsite encrypted; rotasi minimal dua USB/media sehingga satu dapat offline; file backup immutable per timestamp/id; status gagal terlihat kasir/owner. Residual risk: attacker admin OS dapat menghapus media writable; offsite/versioning hanya mitigasi.

### 5.3 Malicious restore untuk menghapus jejak

Ini AC-12 threat model. Aktor merestore backup sebelum fraud sehingga transaksi/audit setelahnya hilang dari system of record.

Kontrol target: restore harus menjadi permission tertinggi dan remote-restricted; warning berlapis; reason wajib; pre/post restore marker; snapshot pre-restore otomatis bila database masih dapat dibaca; continuity report; alert owner; registry backup berisi id/hash/ukuran/lokasi logical/waktu/actor. Residual risk: aktor dengan kontrol OS penuh dapat mengganti database di luar aplikasi.

### 5.4 Wrong-device atau wrong-installation restore

Skenario: backup Toko A direstore ke Toko B, backup lama dipakai di PC pengganti tanpa memahami umurnya, atau copy lama dan copy baru sama-sama hidup.

Kontrol: manifest berisi installation id, store/location identity, app version, schema version, backup id, timestamp, hash; mismatch ditolak default; lintas installation hanya owner-approved exception; hanya satu copy boleh menjadi system of record. Clone/provisioning sah harus menjadi flow terpisah, bukan restore biasa.

### 5.5 Rollback audit, journal, approval, atau ledger

Skenario: restore ke titik sebelum reversal/approval/posting terjadi. Secara database histori berubah, padahal secara bisnis transaksi sudah terjadi.

Kontrol: restore tidak boleh menjadi mekanisme edit/hapus; sistem masuk mode continuity/investigation sampai owner sign-off; transaksi yang terbukti terjadi setelah backup time direplay sebagai dokumen baru/penyesuaian teraudit, bukan dipretendkan sebagai histori lama. Audit off-device/hash-chain replication masa depan mengurangi risiko, tetapi belum boleh diklaim ada.

Fakta implementasi penting: `posting_requests` menyimpan `idempotency_key`, `payload_hash`, dan `result_json` dalam SQLite yang sama. Restore ke backup lama ikut me-rollback bukti idempotency untuk transaksi setelah backup time. Karena itu replay/manual entry bukan hanya prosedur kasir: tanpa evidence package dan restore incarnation, retry automation atau operator dapat memposting ulang sale/payment/inventory movement yang secara bisnis sudah terjadi. Anti-double-counting adalah requirement production-grade, bukan detail UI.

Fakta implementasi kedua: generator nomor dokumen yang terlihat operator saat ini menghitung `COUNT(DISTINCT ref_id) + 1` dari tabel movements di dalam database yang sama. Setelah rollback, nomor eksternal yang sudah terbit pada lost window dapat dipakai ulang untuk transaksi berbeda. Sebelum traffic produksi dibuka, restore implementation harus memakai externally visible reference yang collision-free — misalnya namespace restore incarnation atau sequence yang tidak ikut rollback — dan memetakan nomor lama yang hilang ke replay/penyesuaian tanpa mengubah histori lama.

**Pre-restore evidence package wajib** sebelum restore produksi:

1. verified pre-restore snapshot/copy database aktif bila masih dapat dibaca;
2. export audit tail dan security-control delta sejak backup time ke file di luar database yang akan direstore; untuk forensic readiness target, evidence utama harus off-host/write-protected/signed atau memiliki chain-of-custody eksplisit, bukan hanya file biasa di host yang sama;
3. manifest backup kandidat dan manifest pre-restore: id, installation identity, hash, schema/app version, waktu, actor, reason, lokasi logical, plus authenticity/provenance status menurut G18;
4. posisi sequence/audit terakhir atau hash chain bila mechanism itu kelak ada;
5. daftar credential/device/device-enrollment/login-throttle/permission/approval/policy delta yang diketahui terjadi setelah backup time;
6. keputusan owner tentang transaksi manual/eksternal yang harus direplay, dengan authoritative evidence order dan original-reference;
7. restore incarnation/generation baru yang akan dipakai untuk menandai seluruh transaksi, audit marker, replay, dan evidence setelah restore;
8. daftar externally visible document/reference number yang mungkin sudah terbit pada lost window, atau alasan teknis mengapa collision mustahil.

Catatan batas implementasi: `audit.export` aktif saat ini mengekspor redacted read model, bukan forensic byte-level/raw audit tail; stored `payload_hash` dan `network_context_json` tidak ikut dalam response model. Karena itu forensic export untuk restore harus menjadi capability tersendiri atau owner harus menerima batas evidence itu tertulis.

Marker di dalam database saja tidak cukup karena marker dan audit tail akan ikut rollback ketika file diganti. Urutan evidence minimum untuk replay adalah: (1) evidence eksternal yang sudah diamankan sebelum restore, (2) audit tail/export atau security-control delta yang masih dapat dibaca, (3) receipt/form manual/eksternal bertanggal atau bernomor, (4) testimony/operator note. Replay harus menyimpan original document id/timestamp sebagai referensi, bukan mengklaim original timestamp sebagai waktu posting baru; automation retry yang mungkin masih memegang idempotency intent harus di-suppress sampai owner reconciliation selesai.

### 5.6 Credential, session, device, dan permission implications

Restore mengembalikan state identity masa lalu: user disabled dapat aktif lagi, permission lama berlaku lagi, credential lama valid lagi, device revoked dapat tampak active, session lama mungkin tampak valid, dan approval pending/consumed dapat kembali ke state lama.

Kontrol minimum target:

1. Session aktif dalam database hasil restore tidak boleh otomatis dipercaya; default force re-login. Ini belum cukup: password/PIN verifier lama yang ikut restore dapat valid lagi, jadi security delta harus direapply atau credential dirotasi.
2. Device yang hilang/dicurigai harus direvoke ulang setelah restore. Bila comparator evidence tidak tersedia atau compromise mungkin, default aman adalah revoke/re-enroll device terdampak.
3. Device enrollment code adalah state tersendiri dari enrolled device. Restore dapat me-rollback `used_at`, sehingga kode yang sudah dipakai tampak aktif lagi selama belum expired; active atau consumed-state-ambiguous enrollment codes harus diinvalidate/reissue atau direkonsiliasi terhadap evidence sebelum enrollment baru dibuka.
4. Login throttle/lockout (`failed_count`, `locked_until`) juga ikut rollback. State ini harus diekspor sebagai security evidence bila masih dapat dibaca; owner memutuskan apakah throttle direapply, tetapi evidence brute-force tidak boleh dihapus diam-diam.
5. Approval pending/approved yang belum consumed tidak boleh otomatis dapat dipakai; kode approval harus diinvalidate/reissue atau direkonsiliasi terhadap evidence karena consumed-state dapat rollback.
6. Perbedaan security-critical sebelum/sesudah restore harus direkonsiliasi bila data pembanding tersedia; bila tidak tersedia, owner memilih rotasi konservatif.
7. Password/PIN/session token/device secret/approval/enrollment code plaintext tidak pernah masuk audit/manifest; hanya fakta status/hash teknis yang diperlukan. Verifier/hash PIN dan approval/enrollment code pendek tetap dapat diserang offline bila backup dicuri.
8. Recovery lokal mengikuti invariant identity: local-only/operator-attended dengan owner-defined physical evidence, forensik jelas, tidak menghapus audit/jurnal/dokumen bisnis, tanpa master password/backdoor. Evidence `feat/identity-recovery-task14` pinned `32fb2fa` adalah intermediate yang internal-kontradiktif: script membuat device enrollment sekali pakai sedangkan runbook menyatakan tidak. Evidence lane `feat/identity-recovery-complete` pinned `9a7ba9c` — descendant dari `feat/identity-recovery-final`/`reconciled` pinned `98e57bfe` tetapi divergen dari `task14` — tidak membuat enrollment atau session otomatis; runbook complete secara eksplisit menyatakan device enrollment otomatis tidak diimplementasikan. Yang tetap evidence-backed: recovery merevoke session user yang dipulihkan, tidak membersihkan throttle/lockout, tidak membuat session login otomatis, dan bukan restore database. Kontrak canonical, integration ke branch kerja/main, serta relasinya dengan first trusted device/disaster recovery masih harus diputuskan owner.

### 5.7 Pencurian backup

Backup memuat HPP, margin, identity, permission, metadata device, password/PIN verifier, device enrollment code hash, device secret hash, session token hash, approval code hash, dan audit. Domain piutang/pelanggan/accounting ledger baru akan masuk setelah domain future itu diimplementasikan. Hash/verifier bukan plaintext, tetapi PIN, approval code, dan enrollment code numerik pendek relatif brute-forceable offline; password lemah juga tetap berisiko. Backup tidak terenkripsi adalah data leak lengkap plus credential-equivalent exposure. Provider/offsite credential seperti rclone token tidak berada di SQLite, tetapi bila ikut dicuri dari host/media yang sama attacker dapat membaca atau menghapus copy offsite tergantung scope token. Media custody, transport, disposal/penghapusan USB lama, dan rotasi credential provider harus masuk inventory insiden.

Kontrol: filesystem permission, encrypted portable/offsite copy, recovery key terpisah, retensi, permission/audit untuk export/backup, serta incident response rotation bila backup dicuri. Arsitektur key harus menjawab backup unattended: service tidak dapat menunggu owner mengetik password setiap jam, tetapi key juga tidak boleh plaintext di database/folder backup. Bentuk yang dapat dipilih adalah envelope/asymmetric encryption atau service key terproteksi OS dengan owner-held recovery key; exact mechanism adalah implementation/security decision sebelum fitur dibangun.

### 5.8 Clock trust, ordering, dan restore incarnation

Backup timestamp, retention selection, audit ordering, session expiry, approval expiry, dan continuity report semuanya memakai waktu. Clock device dapat salah, dimundurkan tidak sengaja, atau dimanipulasi. Audit writer saat ini hanya mendeteksi rollback ketika write baru dibandingkan dengan `MAX(occurred_at)`; itu berguna tetapi tidak membuat wall clock menjadi authoritative.

Kontrol target: manifest memakai backup id monotonic/sequence di samping timestamp; setiap restore membuat restore incarnation/generation baru; continuity report membandingkan sequence/audit position dan wall clock; drill mencatat clock source/offset bila tersedia. Restore incarnation juga menjadi namespace untuk replay dan investigation agar histori sebelum/sesudah restore tidak tercampur.

---

## 6. Relasi dengan kontrol lain

### 6.1 Identity, session, device, dan audit

Fakta implementasi saat ini:

- schema memiliki `auth_users`, role/permission override, `auth_devices`, `auth_sessions`, policy rules, approvals, dan `audit_events`;
- `audit_events` menolak UPDATE/DELETE melalui trigger dan menyimpan `payload_hash` untuk payload before/after yang tersimpan;
- audit writer mendeteksi clock rollback berdasarkan `MAX(occurred_at)` dan dapat menulis `security.clock_rollback_detected`; `payload_hash` hanya hash terhadap stored before/after JSON satu row, bukan chain antar-event dan bukan bukti tamper-proof terhadap penulisan ulang database;
- `audit.read` dan `audit.export` aktif serta remote-restricted;
- `backup.create`, `backup.read`, `backup.verify`, `backup.copy`, `backup.drill`, dan `backup.restore` kini active serta remote-restricted; `backup.export` tetap `reserved-future`. Status active berarti capability domain dilindungi permission, bukan berarti production restore/export sudah activated;
- `remote.admin` adalah permission aktif tersendiri; banyak permission administratif sensitif `remoteRestricted`. Dalam implementasi saat ini `remoteRestricted` bukan larangan remote mutlak: session remote yang memakai capability tersebut harus juga memiliki `remote.admin`.

Implikasi: backup/restore harus memakai actor/device/session contract server-side yang sama. Audit dalam database yang sama akan ikut rollback saat restore, sehingga continuity memerlukan snapshot pre-restore dan pada iterasi berikutnya off-device audit copy/marker. Hash chaining belum fakta implementasi; spec identity menyebutnya peningkatan yang diinginkan, bukan klaim V1.

Evidence recovery tersebar di beberapa lane yang belum terintegrasi ke branch kerja/base. `feat/identity-recovery-task14` pinned `32fb2fa` adalah intermediate: script merevoke session user yang dipulihkan dan membuat device enrollment sekali pakai, tetapi runbook pada branch yang sama menyatakan tidak membuat enrollment, sehingga snapshot itu internal-inconsistent. Evidence lane `feat/identity-recovery-complete` pinned `9a7ba9c` — descendant dari `feat/identity-recovery-final`/`reconciled` pinned `98e57bfe` tetapi divergen dari `task14` — tidak membuat enrollment atau session otomatis; runbook complete secara eksplisit menyatakan device enrollment otomatis tidak diimplementasikan. Batas yang tetap valid untuk restore: CLI menolak non-interactive shell, tetapi software tidak dapat membuktikan kehadiran fisik; frasa konfirmasi bukan credential; recovery tidak membuat session login otomatis; recovery tidak membersihkan throttle/lockout; attacker dengan kontrol OS/database tetap di luar kontrol aplikasi. Owner belum memilih kontrak canonical mana yang akan diintegrasikan; karena itu first trusted device tetap owner gate, bukan prosedur final.

### 6.2 Migration/cutover

Migration plan menetapkan produksi hanya menerima import final setelah freeze dan setelah backup/baseline awal dibuat. Baseline pre-import adalah restore point cutover dan harus dilindungi dari rotasi. Namun rollback migration Zona C bukan restore file: ia adalah proses bisnis membawa delta transaksi kembali ke Ketoko atau memutuskan cut-off baru/fix-forward. Restore backup KasirSendiri tidak menyelesaikan dual system of record bila Ketoko masih menerima input.

### 6.3 Deployment dan remote access

Deployment mengarahkan backup pre-update/pre-migration sebagai bagian update aman; rollback aplikasi paling terpercaya adalah binary lama + snapshot pre-upgrade. Remote access NetBird/Cloudflare hanya lapisan network dan tidak menggantikan authorization aplikasi. Backup/restore tidak boleh bergantung pada internet/overlay. Owner boleh memantau status remote, tetapi postur default dokumen ini adalah restore produksi local-only/operator-attended dengan bukti kehadiran fisik yang ditetapkan owner; software tidak dapat membuktikan kehadiran fisik. Jika owner kelak mengizinkan remote restore, itu harus menjadi exception eksplisit owner-approved yang memakai permission remote-restricted, bukan default V1.

### 6.4 Anti-fraud

Backup/restore harus masuk coverage permission 100%, enforcement server-side, approval/owner gate, reversal-only correction, dan investigation-first. Restore selektif untuk menutupi fraud harus dianggap abuse case utama, bukan edge case teknis.

---

## 7. Status fakta

### Sudah implemented — dengan branch boundary eksplisit

| Area | Fakta singkat | Branch boundary |
|---|---|---|
| Identity/credential/session | user, credential hash, session, device enrollment/status/revocation, session expiry/revocation, auth version, login throttling | ada pada code state base lane / `feat/identity-access-implementation` |
| Permission registry | permission keys, effective access server-side, route permission coverage, remote-restricted flags | ada pada code state base lane |
| Audit dasar | append-only triggers, actor/session/device/location context, outcome, redacted before/after JSON, payload hash, approval/correlation/network context, audit read/export permission | ada pada code state base lane; `audit.export` saat ini mengembalikan redacted read model dan tidak menyertakan stored `payload_hash`/`network_context_json`, sehingga belum sama dengan forensic audit-tail export lengkap |
| Approval | approval object persisted, payload hash, state machine, consume exactly-once dalam alur yang sudah diretrofit | ada pada code state base lane |
| Cash/payment session | sesi laci dan payment allocation menjadi bagian data operasional yang harus konsisten dalam backup/restore | ada pada code state base lane |
| Owner recovery break-glass | `scripts/recover-owner.ts`, interactive local TTY CLI, forensic audit `auth.recovery.executed`, tests, dan runbook recovery | ada di lane recovery terpisah, **belum ada** di code state base lane. Snapshot `task14` internal-kontradiktif soal enrollment; lane `final`/`reconciled`/`complete` tidak membuat enrollment otomatis, tetapi jalur itu divergen dari `task14`. Kontrak canonical belum dipilih owner |

### Spec/reserved-future, belum capability produk

| Area | Status |
|---|---|
| Backup lokal manual/operator surface | `backup.create/read/verify/copy/drill/restore` active; API, CLI, inventory metadata, snapshot verification, tracked local copy, dan non-production restore-file drill sudah ada. Production activation/restore, export off-device, scheduler, network/cloud copy, HMAC/key custody, startup quarantine, dan first trusted device belum ada. `backup.export` tetap `reserved-future` |
| Backup/restore markers | disebut spec/threat model; belum ada pipeline produk |
| Hash chaining/off-device audit replication | disebut sebagai peningkatan; belum diimplementasikan |
| Emergency recovery lokal | invariant disetujui; implementasi+runbook ada di lane evidence recovery terpisah, tetapi kontrak antar-lane berbeda soal device enrollment, belum terintegrasi ke code state base lane, dan belum disambungkan dengan disaster recovery backup/restore |
| Backup otomatis deployment | desain arsitektur ada; scheduler/service/UI belum ada |

### Belum ada dan tidak boleh diklaim ada

- service snapshot Online Backup API/`VACUUM INTO` yang terintegrasi;
- backup manifest/registry berisi installation id, schema/app version, hash, ukuran, actor, lokasi logical;
- enkripsi backup, recovery-key handling, integrasi rclone/offsite;
- restore flow, pre-restore snapshot otomatis, continuity report, wrong-installation guard, serta installation identity resmi yang dapat dimasukkan manifest;
- restore drill otomatis/terjadwal atau environment non-produksi bawaan;
- UI status backup/restore;
- retention enforcement dan perlindungan backup pre-update/pre-cutover;
- audit sequence/gap continuity report dan off-device marker/copy;
- sync/aggregasi backup multi-toko sebagai capability implemented; transaction sync memang tidak direkomendasikan V1, sedangkan metadata backup read-only aggregation hanya optional future inventory;
- durability decision final untuk journal mode/`synchronous`/checkpoint, single-instance lock, power-loss behavior, dan sidecar lifecycle;
- activation/decommission control untuk replacement copy, restore incarnation/generation, replay anti-double-counting, schema/app compatibility matrix, dan non-mutating/no-seed maintenance/quarantine mode sebelum traffic;
- authenticity/provenance mechanism untuk manifest/catalog/evidence package, termasuk key/catalog custody dan chain-of-custody;
- forensic audit-tail export yang menyertakan metadata integrity/network context cukup untuk investigasi, bukan hanya redacted read model;
- collision-free externally visible document/reference number dan continuity-scoped approval/export lane.

---

## 8. Owner decision gates exact

Format keputusan untuk setiap gate: pilihan final, tanggal keputusan, owner sign-off, reviewer/witness bila ada, dan tanggal review ulang. Tanpa field itu gate belum closed.

### G1 — RPO per installation

**Pertanyaan exact:** Berapa RPO untuk tiap tier: snapshot lokal, copy media kedua/offline, dan copy offsite? Berapa maximum replication/copy lag yang boleh terjadi sebelum staleness alert wajib muncul?

**Rekomendasi default:** 60 menit adalah hipotesis awal untuk snapshot lokal V1, bukan angka production-validated. RPO tier berbeda tidak boleh dicampur: backup lokal 15–60 menit dapat saja coexist dengan copy media kedua/offsite harian, tetapi owner harus tahu bahwa disaster RPO mengikuti copy yang dipakai untuk disaster, bukan snapshot lokal terbaru. Desain scheduler harus dapat diturunkan ke 15 menit bila media/hardware terbukti mampu; copy kedua/offsite memiliki lag target dan staleness alert tersendiri. Keputusan final direvisi setelah pengukuran ukuran database, waktu backup, waktu copy, kegagalan media, dan drill pertama.

| Opsi | Konsekuensi |
|---|---|
| 60 menit lokal + copy kedua/offsite harian | paling murah/realistis untuk local corruption; disaster RPO tetap bisa satu hari kecuali lag copy diperketat |
| 30/15 menit | RPO lebih baik; media harus selalu tersedia dan monitoring lebih ketat |
| mendekati nol | bukan janji V1 realistis; butuh replication/event shipping/off-device copy |

### G2 — Media backup minimum

**Pertanyaan exact:** Standar media minimum toko pertama adalah rotasi USB khusus, NAS/PC kedua, offline/write-protected copy, offsite encrypted, atau kombinasi apa yang dianggap production minimum?

**Default:** disk internal + rotasi minimal dua USB khusus untuk operasional harian sehingga satu copy dapat offline/write-protected, ditambah minimal satu copy offline/write-protected/versioned atau offsite encrypted sebelum klaim production disaster recovery. NAS/PC kedua direkomendasikan bila tersedia. Internal+USB yang selalu tercolok hanya local convenience backup.

| Opsi | Konsekuensi |
|---|---|
| internal + USB | murah/sederhana; USB bisa hilang/rusak/terkena ransomware bila writable; tidak cukup sebagai disaster recovery production tanpa copy offline/offsite |
| internal + NAS/PC kedua | lebih nyaman; butuh setup/hardening jaringan |
| keduanya | lebih resilient lokal; tetap butuh offline/versioned/offsite copy untuk ransomware/site disaster |
| hanya internal | ditolak untuk production |

### G3 — Enkripsi backup dan offsite

**Pertanyaan exact:** Apakah backup pada portable media (USB), network copy (NAS/PC kedua), dan offsite copy wajib encrypted at rest? Apakah offsite encrypted wajib untuk go-live nyata atau opsional setelah pilot, dan provider apa yang owner sudah miliki?

**Default:** copy portabel/offsite harus client-side encrypted atau setara. Untuk klaim production disaster recovery, minimal satu copy offline/write-protected/versioned atau offsite encrypted wajib; bila owner memilih pilot tanpa copy tersebut, itu hanya local convenience backup dan residual risk harus diterima tertulis. rclone `crypt` ke provider milik owner adalah kandidat offsite. Copy kerja internal yang belum meninggalkan mesin boleh plaintext hanya bila berada di folder terproteksi OS dan threat model local device access diterima owner; fitur inti POS tidak boleh bergantung pada cloud. Enkripsi menjawab confidentiality, bukan authenticity; keputusan authenticity/provenance dipisahkan pada G18.

| Opsi | Konsekuensi |
|---|---|
| encrypted portable/offsite | melindungi dari USB hilang, disaster fisik, dan ransomware; menambah key management |
| unencrypted portable/offsite | lebih mudah tetapi data komersial/pelanggan/identity bocor penuh bila media/akun/file bocor |
| hanya plaintext internal terproteksi | operasional paling sederhana; tidak melindungi saat media/database dicopy keluar atau device dikuasai |
| tidak ada offsite | operasional tetap jalan; disaster fisik dapat menghapus semua copy lokal |

### G4 — Recovery key

**Pertanyaan exact:** Siapa memegang recovery key/password backup, dalam bentuk apa, berapa copy, dan arsitektur key apa yang dipakai agar backup terjadwal dapat berjalan unattended tanpa menyimpan plaintext key di database/folder backup?

**Default:** owner memegang minimal dua copy recovery key terpisah; key tidak disimpan di database, folder backup, atau akun kasir. Service memakai envelope/asymmetric encryption atau service key terproteksi OS; owner-held recovery key hanya untuk decrypt/manual recovery/drill.

| Opsi | Konsekuensi |
|---|---|
| owner-only dua copy | paling aman terhadap insider; disiplin owner kritis |
| owner + trusted admin | recovery lebih mudah; memperluas akses data penuh |
| key hilang | backup terenkripsi tidak dapat dipulihkan; owner harus memilih apakah copy lama dianggap tidak terpulihkan permanen atau ada escrow tambahan |
| key dicurigai bocor | backup lama yang memakai key tersebut dianggap exposed; key dirotasi, backup baru dibuat, copy lama di-retire sesuai hold, dan credential dalam backup dirotasi bila plaintext-equivalent exposure mungkin |
| service key host dikompromikan | attacker mungkin dapat decrypt backup yang dibuat host itu; incident response mencakup rekey, copy baru, dan post-theft credential/device/approval rotation sesuai G6 |

### G5 — Siapa boleh create/export/restore

**Pertanyaan exact:** Pisahkan keputusan minimum untuk automatic scheduled create, manual create, list/read metadata, verify, drill, export/copy backup keluar device, retention/investigation hold, restore produksi, dan remote restore. Untuk tiap capability: siapa actor manusia/service minimum, apakah approval owner wajib, dan apakah remote dilarang?

**Default:**

- automatic create oleh service identity least-privilege yang tidak dapat memakai backup untuk restore/export; actor ini belum ada di model implementasi dan harus dibedakan dari user manusia;
- capability dipisah minimal untuk `backup.create`, list/read metadata, verify, drill, export/copy bytes, retention/investigation hold, restore produksi, dan remote restore; keys create/read/verify/copy/drill/restore kini active, sedangkan export off-device dan capability retention/hold/scheduler masih belum implemented;
- manual create boleh untuk owner/admin berpermission eksplisit;
- export/copy backup keluar device hanya owner/owner-approved;
- restore produksi owner-only atau owner-approved admin, default local-only/operator-attended;
- remote restore ditolak untuk V1 kecuali owner mengubah keputusan secara eksplisit. Bila suatu hari diizinkan, actor harus memiliki **kedua-duanya**: exact backup permission (`backup.restore`) dan `remote.admin`; approval owner adalah lapisan tambahan, bukan pengganti `remote.admin`.

| Opsi | Konsekuensi |
|---|---|
| owner-only restore | paling aman; owner bottleneck |
| owner-approved admin restore | lebih operasional; butuh approval object/audit kuat |
| admin bebas restore | ditolak karena admin actor berisiko tinggi |
| remote restore sebagai exception | berguna saat owner jauh; memperluas blast radius credential/network dan harus menunggu session/device/approval matang |

### G6 — Session/credential setelah restore

**Pertanyaan exact:** Apakah semua session dipaksa logout dan device/user direvalidasi setelah restore? Bagaimana owner memperlakukan enrollment code yang active/consumed-state-ambiguous serta login throttle/lockout yang ikut rollback?

**Default:** force re-login semua user; reapply security delta yang diketahui; enrolled device dipertahankan hanya bila device masih dikenal dan tidak dicurigai; active atau ambiguous device enrollment codes diinvalidate/reissue sampai consumption state pasti; login throttle/lockout diekspor sebagai security evidence dan owner memutuskan reapply policy tanpa menghapus evidence; approval pending/approved yang belum consumed diinvalidate/reissue sampai direkonsiliasi; credential dirotasi bila comparator evidence tidak ada atau compromise mungkin.

| Opsi | Konsekuensi |
|---|---|
| force re-login semua | friction kecil; menutup session rollback |
| restore session apa adanya | nyaman tetapi berbahaya |
| revoke/re-enroll semua device | paling aman setelah device hilang/ransomware; paling berat operasional dan membutuhkan first trusted device procedure |
| rotate credential massal | menutup rollback verifier/hash exposure; friction tinggi dan harus dijadwalkan agar kasir tidak terkunci |

### G7 — Wrong-installation restore

**Pertanyaan exact:** Apakah backup installation A boleh direstore ke installation B sebagai clone/provisioning?

**Default:** restore operasional menolak mismatch; clone/provisioning hanya flow terpisah owner-approved yang mengubah installation/device identity dengan jelas dan tidak boleh berjalan bersamaan sebagai system of record.

| Opsi | Konsekuensi |
|---|---|
| tolak default + exception terpisah | mencegah split-brain; butuh desain provisioning bila dibutuhkan |
| selalu boleh dengan warning | fleksibel tetapi sangat berisiko |
| selalu tolak | paling ketat; menyulitkan replacement/bootstrap sah |

### G8 — Continuity mode pasca-restore

**Pertanyaan exact:** Apakah semua restore wajib masuk mode continuity/investigation sampai owner sign-off?

**Default:** wajib. Continuity mode berarti:

1. counter sales boleh dilanjutkan setelah smoke test bila restore disebabkan corruption/device failure yang jelas dan owner/operator memilih degraded continuity; semua transaksi diberi correlation/marker continuity;
2. sensitive admin operations — permission/device/policy change, export umum, backup/restore lain, approval decision umum, update/migration — blocked sampai owner release;
3. continuity harus menyediakan continuity-scoped lane yang sempit dan teraudit untuk forensic export serta approval decision yang memang diperlukan untuk reconciliation/replay incident ini; lane itu owner/owner-approved, incident-scoped, dan tidak menjadi approval umum. Bila lane itu belum ada, transaksi approval-dependent di-queue/dilarang sampai release, bukan dilewatkan lewat bypass manual;
4. bila restore mencurigakan/malicious/forensik belum jelas, owner dapat memilih full freeze semua input;
5. owner/operator harus melihat backup time, restore time, restore incarnation, actor, reason, gap waktu, evidence package, daftar replay/penyesuaian, dan status anti-double-counting sebelum mode normal;
6. hanya owner/owner-approved actor yang dapat release continuity mode, dan release itu sendiri teraudit.

| Opsi | Konsekuensi |
|---|---|
| continuity wajib | anti-fraud/investigasi kuat; satu langkah tambahan |
| warning saja | cepat tetapi mudah dilewati |
| tanpa marker | ditolak; melanggar threat model |

### G9 — Timing audit tamper-evidence

**Pertanyaan exact:** Kapan hash chaining/off-device audit copy wajib: sebelum pilot toko nyata, sebelum multi-toko/production penuh, sebelum remote admin sensitif, atau tetap opsional?

**Default:** ikuti arah threat model D16 untuk V1: audit append-only + owner break-glass + integrity/gap detection adalah minimum; hash chaining/off-device copy **bukan klaim V1** dan tidak boleh dipretendkan ada. Namun dokumen sumber memiliki tension internal: D16 menyebut integrity/gap detection sebagai rekomendasi V1, sedangkan matrix kontrol menempatkan integrity gap report dan restore continuity report di V1.5. Owner harus menyelesaikan tension itu secara eksplisit.

Status code state base hari ini: audit append-only/export ada; backup foundation dan local operator surface sudah ada untuk manual create/list/verify/copy/non-production drill, tetapi integrity gap report belum ada, owner break-glass masih perlu integrasi kontrak final, production restore/activation belum ada, dan off-device audit copy/marker belum ada. Pilot paling awal hanya boleh berjalan dengan residual risk tertulis bila capability minimum yang benar-benar dipakai saat itu sudah diimplementasikan dan diuji; jangan menyimpulkan production restore aman hanya karena permission backup kini active.

| Opsi | Konsekuensi |
|---|---|
| blocker sebelum multi-toko/remote admin | lebih aman dan konsisten dengan risiko skala; menambah scope implementasi |
| fase berikutnya setelah V1 | pilot lebih cepat; restore lokal masih dapat menghapus continuity bila attacker menguasai database |
| blocker sebelum pilot pertama | evidentiary paling kuat; berpotensi menunda validasi operasional |
| tidak pernah | tidak direkomendasikan |

### G10 — Retensi

**Pertanyaan exact:** Retensi final dalam satuan coverage waktu untuk interval backup terpendek, daily/weekly/monthly/pre-update/pre-cutover, dan apakah ada investigation hold?

**Default awal:** nyatakan retensi sebagai coverage waktu, bukan jumlah file yang mengasumsikan hourly schedule. Contoh: simpan interval terpendek untuk 24–48 jam terakhir, daily 14 hari, weekly 8 minggu sesuai arah deployment; monthly 12 bulan bila storage memungkinkan. Bila owner memilih interval 15 menit, 24–48 file hanya mencakup 6–12 jam dan tidak cukup. Pre-update disimpan sampai versi baru stabil + owner sign-off. Baseline cutover disimpan sampai masa rollback berakhir + minimal 90 hari atau lebih sesuai owner.

| Opsi | Konsekuensi |
|---|---|
| retensi pendek | hemat storage; investigasi corruption/fraud lama lemah |
| retensi panjang | investigasi lebih baik; storage/privacy exposure lebih besar |
| hold manual | penting untuk sengketa/fraud; perlu pemilik dan tanggal review |

### G11 — RTO dan mode degraded

**Pertanyaan exact:** Berapa RTO resmi, dan apakah form manual darurat menjadi prosedur resmi selama recovery?

**Default:** 1–2 jam untuk restore di device yang masih ada dan 1 hari kerja untuk device pengganti hanyalah target hipotesis awal, belum production-validated. Ukur durasi drill, ukuran database, media, provisioning device, printer/overlay, dan reconciliation; revisi target setelah drill pertama. Form manual boleh dipakai dengan nomor/bukti/cutoff jelas lalu direplay teraudit menurut G15.

| Opsi | Konsekuensi |
|---|---|
| manual form + replay | toko tetap berjualan; risiko double entry harus dikontrol |
| tutup sampai restore selesai | sederhana, tidak ada double entry; kerugian operasional |
| RTO agresif | butuh spare device/NAS/offsite siap dan drill rutin |

### G12 — Restore drill cadence/evidence

**Pertanyaan exact:** Seberapa sering drill wajib dan bukti apa yang disimpan?

**Default hipotesis awal, bukan angka tervalidasi:** verification backup harian; restore-file drill mingguan ke file sementara bila fitur tersedia; guided restore non-produksi bulanan pada awal lalu quarterly setelah stabil. Cadence final diputuskan setelah drill pertama mengukur waktu, kegagalan, dan biaya operator. Evidence minimum: backup id/hash, authenticity/provenance status menurut G18, start/end time, integrity result, sampel count bisnis, operator, masalah, keputusan owner, tanggal drill berikutnya, tanggal keputusan, dan owner sign-off.

| Opsi | Konsekuensi |
|---|---|
| mingguan + bulanan guided | confidence tinggi; biaya waktu operator paling besar |
| bulanan saja | lebih ringan; regression backup dapat tersembunyi beberapa minggu |
| quarterly saja | hemat waktu tetapi tidak cukup untuk production awal; hanya layak setelah beberapa drill berturut-turut bersih |
| hanya integrity check otomatis | murah tetapi tidak membuktikan RTO, credential posture, printer/overlay, atau prosedur manusia |

### G13 — Artifact scope dan first trusted device disaster recovery

**Pertanyaan exact:** Artefak apa yang masuk backup selain SQLite menurut matrix section 4.1, siapa custodian masing-masing, dan apa prosedur first trusted device saat semua device owner hilang/revoked?

**Default:** owner menyimpan inventory artefak dan recovery key; NetBird/overlay secret serta device secret di-reprovision, bukan dibackup plaintext. First trusted device harus lokal/operator-attended, memakai bukti kehadiran/otorisasi dan witness sesuai standar owner, enrollment ulang teraudit, throttle/lockout tidak dihapus manual, lalu semua device lain direview/revoke. Evidence `task14` yang membuat enrollment sekali pakai adalah intermediate kontradiktif; lane `final`/`reconciled`/`complete` tidak membuat enrollment/session otomatis dan runbook complete menyatakan enrollment otomatis tidak diimplementasikan, tetapi jalur itu divergen dari `task14`. Konsekuensinya first trusted device tetap blocker eksplisit: recovery akun saja tidak cukup untuk login bila semua device owner hilang/revoked, sampai owner memilih kontrak canonical dan prosedur re-enrollment/insiden.

| Opsi | Konsekuensi |
|---|---|
| first trusted device owner-only + witness | paling aman; owner bottleneck dalam insiden |
| owner-approved admin/teknisi + witness | lebih operasional; risiko social engineering lebih tinggi |
| re-enroll remote | ditolak untuk V1 karena sama dengan membuka remote break-glass |
| edit database manual untuk enrollment/throttle | ditolak; menghapus evidence dan melanggar invariant recovery |

### G14 — Activation/decommission dan split-brain control

**Pertanyaan exact:** Dalam disaster recovery, kapan replacement copy resmi diaktifkan sebagai system of record, bukti apa yang cukup bahwa original device hilang/diisolasi/reimaged/decommissioned, dan apa yang terjadi bila original kembali online?

**Default:** replacement copy tidak boleh menerima transaksi produksi sampai owner mengaktifkannya secara eksplisit dengan incident id, restore incarnation, evidence isolasi/decommission, dan witness/sign-off. Bila status original tidak pasti, owner dapat menandatangani time-boxed split-brain exception yang menyatakan residual risk, batas waktu, dan langkah decommission. Bila original kembali online, ia tidak boleh dibuka sebagai system of record; ia hanya forensic read-only/donor evidence sampai owner memutuskan retirement/reimage. Tidak ada merge database otomatis. Transaksi yang ternyata diterima original selama split-brain window tidak otomatis valid atau otomatis dibuang: seluruhnya masuk evidence/reconciliation queue dan diputuskan sebagai replay/penyesuaian, disputed, atau excluded menurut G15 dengan anti-double-counting yang sama.

| Opsi | Konsekuensi |
|---|---|
| aktivasi owner-signed + original retired | kontrol paling jelas; memerlukan disiplin evidence |
| exception bila original tidak pasti | operasional lebih realistis; risiko dua copy hidup harus time-boxed |
| aktifkan replacement segera tanpa gate | cepat tetapi split-brain/loss audit sangat mungkin |
| merge dua database nanti | ditolak sebagai sync/merge V1; konflik bisnis/identity/audit tidak trivial |

### G15 — Replay continuity dan anti-double-counting

**Pertanyaan exact:** Apa authoritative evidence order untuk transaksi lost-window, bagaimana original document id/timestamp disimpan sebagai referensi, bagaimana replay dikorelasikan ke restore incarnation/incident, dan bagaimana retry automation disuppress setelah restore?

**Default:** evidence order adalah pre-restore evidence package/audit tail, receipt/form manual/eksternal bernomor, lalu operator note. Replay selalu menjadi dokumen baru/penyesuaian dalam restore incarnation baru, menyimpan original reference dan bukan memalsukan histori lama. Semua retry/automation yang berpotensi memakai `idempotency_key` lama diblokir atau dimasukkan reconciliation queue sampai owner release continuity. Externally visible document/reference number harus collision-free sebelum traffic dibuka; restore incarnation atau sequence yang tidak ikut rollback menjadi bagian namespace/evidence. Transaksi yang berasal dari original split-brain copy direkonsiliasi dengan aturan yang sama. Owner sign-off mencakup daftar transaksi yang direplay, yang sengaja tidak direplay, dan yang masih disputed.

| Opsi | Konsekuensi |
|---|---|
| replay sebagai dokumen baru + original reference | audit bisnis paling jelas; butuh UI/prosedur reconciliation |
| masukkan transaksi seolah timestamp lama | ditolak; memalsukan histori dan merusak investigasi |
| izinkan retry otomatis langsung | ditolak; `posting_requests` ikut rollback sehingga double posting mungkin |
| tutup toko sampai reconciliation selesai | paling sederhana secara data; biaya operasional tinggi |

### G16 — Durability, journal mode, dan sidecar lifecycle

**Pertanyaan exact:** Apa journal mode final, level `synchronous`, checkpoint behavior bila WAL, single-instance/process-lock guarantee, serta power-loss/shutdown contract untuk POS production?

**Default implementation gate:** jangan pilih backup mechanism sebelum durability posture diputuskan dan diuji pada packaging target. Jurnal/DB/sidecar `-journal`, `-wal`, `-shm` diperlakukan sebagai satu file-set saat service berhenti/forensic capture; backup rutin tetap memakai SQLite-aware snapshot, bukan copy mentah saat hidup. Restore target harus memastikan semua handle tertutup dan file-set lama dipindahkan/diisolasi lengkap sebelum candidate diaktifkan.

| Opsi | Konsekuensi |
|---|---|
| WAL + checkpoint/synchronous teruji | concurrent read/write lebih baik; sidecar lifecycle harus benar |
| rollback journal default | lebih sederhana; locking/write amplification perlu diukur |
| synchronous agresif | durability lebih kuat; latency/umur media dapat memburuk |
| synchronous longgar | cepat tetapi power-loss dapat menghapus transaksi terbaru; tidak boleh dipilih tanpa owner risk acceptance |

### G17 — Schema/app compatibility dan installer retention

**Pertanyaan exact:** Apakah restore hanya boleh strict same app/schema version atau forward migration teruji diizinkan? Apa downgrade policy, berapa installer lama disimpan, dan apa yang terjadi bila tidak ada binary kompatibel?

**Default:** backup immutable tidak pernah dibuka langsung oleh binary baru karena server saat ini menjalankan migration saat startup. Candidate hanya dibuka pada copy scratch. Strict same-version adalah default drill awal; forward migration hanya melalui migration path teruji dengan pre-migration snapshot. Minimal satu installer versi sebelumnya disimpan sesuai arah deployment, bersama version manifest/release provenance. Restore produksi dibatalkan/deferred bila binary kompatibel tidak tersedia, kecuali owner menandatangani migration-forward exception.

| Opsi | Konsekuensi |
|---|---|
| strict same-version | paling predictable; installer lama wajib tersedia |
| forward migration teruji | lebih fleksibel; migration risk harus dikontrol |
| downgrade | umumnya tidak didukung; hanya restore snapshot/binary lama yang benar |
| buka backup asli dengan binary baru | ditolak; dapat memigrasikan satu-satunya copy evidence |


### G18 — Authenticity, provenance, dan chain-of-custody

**Pertanyaan exact:** Mekanisme authenticity/provenance apa yang wajib sebelum backup candidate boleh dipilih untuk restore atau dianggap lulus drill: HMAC/signature dengan key terpisah, trusted external registry/catalog, write-protected evidence, atau owner-written risk acceptance? Bagaimana chain-of-custody untuk manifest, verification log, dan pre-restore evidence package?

**Default:** hash file saja tidak cukup untuk malicious-restore threat. Production restore diblokir bila authenticity/provenance tidak dapat diverifikasi, kecuali owner menandatangani incident-specific written risk acceptance yang menyatakan mengapa mekanisme normal tidak tersedia dan residual risk apa yang diterima. Untuk copy portable/offsite, default adalah HMAC/signature dengan key terpisah atau trusted external catalog/write-protected registry; evidence package restore harus off-host/write-protected/signed atau memiliki chain-of-custody eksplisit. Drill wajib membuktikan negative case: manifest/hash yang diubah attacker ditolak.

| Opsi | Konsekuensi |
|---|---|
| HMAC/signature key terpisah | authenticity kuat; menambah key custody/rotation selain encryption key |
| trusted external registry/catalog | recovery seleksi backup lebih baik; registry menjadi aset security baru |
| write-protected evidence/media | sederhana untuk sebagian threat; tidak cukup bila attacker menulis sebelum proteksi atau menguasai host pembuat backup |
| hash plaintext saja | hanya accidental corruption; tidak memenuhi malicious-restore threat |
| owner-written risk acceptance | memungkinkan emergency exception; harus incident-specific, time-boxed, dan tidak menjadi default diam-diam |

---

## 9. Outline runbook operasional target

Runbook ini **target operasional dan belum executable hari ini sebagai produk**. Bila menyebut aplikasi/UI/scheduler/marker/continuity mode yang belum ada, itu requirement implementasi, bukan fakta. Prosedur manual darurat hari ini terbatas pada prinsip aman: stop/quiesce service, preserve evidence, jangan copy file aktif sembarangan, dan eskalasi owner.

### Harian — target, belum executable hari ini

1. Kasir/owner melihat status backup: sukses, gagal, belum diverifikasi, media tidak tersedia, storage hampir penuh, authenticity/provenance gagal, atau copy lag melewati toleransi tier RPO.
2. Sistem membuat snapshot sesuai RPO lokal dan verifikasi cepat.
3. Pada tutup toko/laci, operator memastikan backup harian dan copy media kedua/offline/offsite tidak tertunda melebihi lag tier yang diputuskan owner.
4. Kegagalan backup tidak menghentikan penjualan, tetapi menghasilkan banner/alert owner; kegagalan berulang menjadi incident.
5. Tidak ada copy manual `.db`/sidecar journal/WAL/SHM sebagai pengganti backup resmi.

### Mingguan — target, belum executable hari ini

1. Periksa retensi/kapasitas media dan lag tiap tier copy.
2. Verifikasi authenticity/provenance manifest/catalog menurut G18 sebelum backup dipilih; kemudian buka satu backup terbaru di file sementara/non-produksi dan jalankan `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, serta count/hash tabel kritis.
3. Bandingkan sampel bisnis dan invariant semantik: total penjualan hari tertentu, count audit, payment allocation, movement/posting evidence, serta konsistensi dokumen-payment-session yang dipilih.
4. Buktikan USB/NAS/offsite benar-benar berisi backup terbaru dan bahwa manifest/catalog terlindungi atau ditandatangani sesuai mekanisme yang dipilih.
5. Pastikan backup pre-update/pre-cutover tidak ikut terrotasi.

### Bulanan/quarterly — target, belum executable hari ini

1. Guided restore drill di environment non-produksi; ukur terhadap RTO.
2. Uji recovery key dan authenticity key/catalog tanpa menampilkan secret di layar/log; sertakan negative case manifest/hash yang diubah harus ditolak.
3. Uji wrong-device/wrong-installation guard.
4. Review user/device/permission/session posture setelah restore uji.
5. Catat exception dan tutup sebelum drill berikutnya.

### Sebelum update/migration/cutover — target, belum executable hari ini

1. Amankan draft transaksi/sesi sesuai pipeline deployment.
2. Buat snapshot pre-update/pre-migration/pre-import.
3. Verifikasi integrity dan simpan hash/manifest.
4. Labeli agar tidak terrotasi.
5. Jika migrasi gagal, stop operasi dan ikuti recovery path; jangan berjalan pada state setengah migrasi.
6. Untuk cutover Ketoko, ikuti freeze/rollback Zona A/B/C dari dokumen migration; jangan mengganti carry-back bisnis dengan restore file.

### Restore produksi karena corruption/device failure — target, belum executable hari ini

Invariant target: restore tidak dianggap selesai hanya karena file database diganti. Tidak boleh ada client POS/backoffice/overlay traffic sebelum restore marker/evidence, security posture reconciliation, dan continuity mode terpasang. Server pada code state base membuka database, menjalankan migration, additive identity role seed/top-up, fixed dev seed lokasi/bank/item, lalu listen. Karena itu blocking traffic saja tidak cukup: restore implementation memerlukan non-mutating/no-seed restore startup atau service tidak boleh dijalankan sama sekali sampai rekonsiliasi selesai. Maintenance/quarantine mode atau equivalent start-control adalah dependency implementasi, bukan prosedur yang sudah ada.

1. Bekukan input POS installation terdampak; tentukan apakah form manual dipakai. Aktifkan non-mutating/no-seed maintenance/quarantine bila fitur ada; bila belum ada, satu-satunya postur aman manual adalah tidak menjalankan normal service sama sekali sampai evidence/security/continuity prerequisites siap.
2. Drain/hentikan backend secara normal dan pastikan seluruh handle/koneksi SQLite tertutup serta tidak ada process lain yang membuka database.
3. Identifikasi installation, device, backup kandidat, backup time, hash, authenticity/provenance status menurut G18, schema/app version, restore incarnation baru, dan binary yang kompatibel. Verifikasi authenticity/provenance sebelum candidate dipilih; jangan lanjut bila gagal kecuali owner-written exception G18. Backup immutable asli tidak boleh dibuka langsung oleh aplikasi baru karena server saat ini menjalankan migration/seed otomatis saat startup.
4. Buat forensic copy kondisi rusak bila memungkinkan setelah service benar-benar berhenti. Perlakukan database utama dan sidecar `-journal`, `-wal`, `-shm` yang ada sebagai satu file-set; jangan memindahkan sebagian.
5. Bila database aktif masih dapat dibaca, buat verified pre-restore snapshot plus forensic audit tail/security-control delta, device-enrollment/login-throttle delta, dan `posting_requests`/idempotency evidence yang relevan ke luar database sesuai evidence package; evidence utama harus off-host/write-protected/signed atau chain-of-custodied sesuai G18.
6. Pada copy kandidat scratch, precheck `PRAGMA user_version` dan kompatibilitas app dengan tooling yang tidak menjalankan migration. Jangan pernah menjadikan satu-satunya backup sebagai working file.
7. Verify candidate: `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, smoke query bisnis, count/hash audit/payment/session/posting evidence penting, validasi invariant semantik, lalu uji start pada scratch dengan binary kompatibel memakai non-mutating/no-seed restore mode. Structural validity tidak menggantikan authenticity check.
8. Putuskan restore point, dampak transaksi hilang, evidence order, suppression retry automation, dan replay plan menurut G15; owner menyetujui reason dan degraded/continuity mode.
9. Setelah backend berhenti total dan forensic/pre-restore artifact aman, pindahkan file-set produksi lama sebagai rollback artifact terpisah. Jangan overwrite atau delete inplace.
10. Candidate yang diaktifkan harus berupa satu database file self-contained yang sudah checkpointed/consolidated dan tidak memerlukan sidecar untuk validitasnya. Setelah file-set produksi lama dipindahkan/diisolasi lengkap, aktifkan file tunggal itu dengan rename atomic sesuai kemampuan OS/filesystem target. Jangan mengklaim multi-file rename atomic: `-wal`/`-shm`/`-journal` tidak dapat digantikan sebagai satu unit atomik. Jangan overwrite live database dan jangan meninggalkan sidecar lama yang dapat terbaca sebagai bagian database baru.
11. Start service hanya dalam non-mutating/no-seed maintenance/restore mode tanpa traffic eksternal. Bila mode itu belum ada, service tidak boleh dijalankan untuk client/overlay dan tidak boleh menjalankan startup normal sampai langkah keamanan selesai; jalankan migration hanya sesuai G17.
12. Jalankan restore marker/evidence di luar database, force re-login semua user, revalidasi/rotate credential bila diperlukan, invalidate/reissue enrollment code ambiguous, reapply atau putuskan login-throttle delta dengan evidence preserved, reapply revocation/security delta, revalidasi device/permission/approval/policy, dan pasang continuity mode.
13. Lakukan smoke test operator lokal yang tidak menimbulkan transaksi produksi; baru owner/owner-approved actor mengizinkan listener/client traffic dibuka.
14. Rekonsiliasi transaksi manual/eksternal sejak backup time dalam continuity mode, termasuk collision externally visible document/reference number dan transaksi divergent dari original split-brain copy bila ada. Owner sign-off sebelum mode normal; simpan evidence restore dan rollback artifact sampai investigation hold berakhir.

### Disaster recovery device hilang/ransomware — target, belum executable hari ini

1. Isolasi device dari network/power sesuai keputusan insiden; amankan bukti minimum bila investigasi diperlukan. Putuskan apakah original device hilang, diisolasi, akan reimaged, atau statusnya tidak pasti.
2. Revoke device/session/credential terkait bila masih ada system of record yang dapat dipercaya; bila tidak, catat delta ini untuk direapply setelah restore.
3. Siapkan device pengganti, binary/installer kompatibel, konfigurasi non-secret, printer profile, dan akses media backup/offline/offsite. NetBird/overlay credential, provider token, dan device secret harus re-provisioned, bukan dipulihkan plaintext dari backup.
4. Pulihkan backup terbaru yang lolos verification/authenticity check dari media lokal/offsite mengikuti prosedur restore produksi lengkap, termasuk quarantine-before-traffic. Perlakukan credential/device sebagai compromised sampai terbukti sebaliknya.
5. Sebelum login operasional, jalankan first trusted device procedure dari G13. Evidence lane recovery `complete` tidak membuat enrollment/session otomatis; karena itu bila semua device owner hilang/revoked, recovery akun saja tidak cukup untuk login sampai owner memilih prosedur re-enrollment/insiden canonical. Jangan edit database manual.
6. Jalankan activation/decommission gate G14: replacement copy hanya menjadi system of record setelah owner-signed activation, incident id, restore incarnation, dan evidence isolasi/decommission original. Bila original kembali online, original hanya forensic read-only/donor evidence dan tidak boleh ikut menerima transaksi.
7. Rotasi credential/device secret/approval code/provider token terpengaruh sesuai keputusan owner, reapply revocation/security delta, dan dokumentasikan incident.
8. Baru re-provision overlay remote access setelah data, service lokal, identity posture, activation state, dan audit continuity benar; remote visibility bukan critical path penjualan lokal.


---

## 10. Gap implementasi sebelum klaim production-grade

Dependency readiness minimal:

1. implementation spike pada runtime/packaging target yang dipin: integrasi `sqlite.backup` async, concurrency, restart/cancel, overwrite target, media penuh, verification, atomic lifecycle, dan power-loss behavior;
2. durability decision implementation sesuai G16: journal mode, `synchronous`, checkpoint behavior, single-instance/process lock, shutdown/handle closure, serta sidecar `-journal`/`-wal`/`-shm` lifecycle;
3. backup snapshot service dengan manifest authenticity/integrity boundary sesuai G18, verification, registry/catalog, installation identity, schema/app version, monotonic backup sequence, dan chain-of-custody evidence package;
4. capability/service-actor matrix sesuai G5: create, list/read metadata, verify, drill, export/copy bytes, retention hold, restore, remote restore, dengan audit attribution least-privilege;
5. retention/copy orchestration ke media kedua/offsite dan status visibility;
6. restore staging/verification flow pada scratch copy: authenticity/provenance validation, `integrity_check`, `foreign_key_check`, semantic/business invariant, compatibility precheck, forensic audit-tail export completeness, dan binary/version matrix sesuai G17;
7. non-mutating/no-seed maintenance/quarantine mode atau start-control sehingga startup tidak menjalankan migration/seed/top-up tidak disengaja dan tidak ada client/overlay traffic sebelum marker, security reconciliation, dan continuity mode selesai;
8. restore produksi berpermission dengan pre/post marker, reason, restore incarnation, continuity mode, activation/decommission control, dan rollback artifact preservation;
9. replay/anti-double-counting implementation sesuai G15, termasuk handling rollback `posting_requests`, original reference, restore-incarnation correlation, collision-free externally visible document/reference number, divergent split-brain transaction reconciliation, dan retry suppression;
10. session/device/credential posture sesuai G6;
11. offsite encryption, provider-token custody, media disposal, dan recovery-key runbook bila G3/G4 disetujui;
12. scheduled restore drill, evidence capture, dan measurement loop untuk memvalidasi RPO/RTO/cadence awal;
13. audit integrity gap/tamper-evidence/off-device copy sesuai keputusan G9;
14. integrasi updater/migration agar snapshot pre-update/pre-import benar-benar dibuat, diverifikasi, dan dilindungi;
15. artifact inventory/custodian, encryption key architecture, authenticity key/catalog architecture, first trusted device re-enrollment procedure, continuity-scoped approval/export lane, continuity release implementation, dan forensic-capable preservation path.

---

## 11. Open owner questions exact

1. **G1:** RPO resmi per toko untuk snapshot lokal, copy media kedua/offline, dan copy offsite: berapa menit/jam per tier, maximum lag, dan staleness alert apa?
2. **G2:** Standar media minimum toko pertama: rotasi USB khusus, NAS/PC kedua, offline/write-protected copy, offsite encrypted, atau kombinasi apa yang dianggap production minimum?
3. **G3:** Apakah backup pada portable media, network copy, dan offsite copy wajib encrypted at rest? Apakah offsite encrypted wajib untuk go-live nyata atau opsional setelah pilot? Provider apa yang owner sudah miliki?
4. **G4:** Siapa memegang recovery key backup dan dalam bentuk apa? Apakah trusted admin ikut memegang copy? Arsitektur key unattended apa yang dipilih — envelope/asymmetric encryption, OS-protected service key, atau opsi lain — serta bagaimana rotasi/loss/compromise handling?
5. **G5:** Bagaimana capability matrix final untuk automatic create, manual create, list/read metadata, verify, drill, export/copy off-device, retention hold, restore produksi, dan remote restore? Siapa actor manusia/service minimum, approval apa yang wajib, dan apakah remote restore dilarang untuk V1 atau hanya exception owner-approved yang tetap memakai `backup.restore` + `remote.admin`?
6. **G6:** Apakah owner menyetujui force re-login semua user setelah setiap restore? Kapan re-enroll semua device, rotate credential massal, invalidate/reissue approval dan enrollment code wajib, serta bagaimana login throttle/lockout delta direapply atau diawetkan sebagai evidence — terutama bila comparator evidence tidak tersedia atau compromise mungkin?
7. **G7:** Apakah clone/provisioning antar installation dibutuhkan dalam waktu dekat? Jika ya, apakah exception flow lintas installation dirancang sejak awal?
8. **G8:** Apakah continuity mode wajib sampai owner sign-off untuk semua restore, termasuk corruption jelas? Apa batas exact continuity-scoped lane untuk forensic export dan approval decision yang diperlukan reconciliation, serta transaksi apa yang wajib queued/dilarang sampai release?
9. **G9:** Bagaimana owner menyelesaikan tension D16 vs matrix V1.5, dan kapan integrity gap detection/hash chaining/off-device audit copy wajib: sebelum pilot toko nyata, sebelum multi-toko/production penuh, sebelum remote admin sensitif, atau tetap opsional?
10. **G10:** Retensi exact final dalam coverage waktu untuk interval backup terpendek, daily/weekly/monthly backup, pre-update snapshot, dan baseline cutover?
11. **G11:** RTO target resmi dan apakah form manual darurat menjadi prosedur resmi toko?
12. **G12:** Cadence restore drill final dan bukti minimum yang harus disimpan, termasuk authenticity/provenance status dan negative-case tamper rejection?
13. **G13:** Artefak apa yang wajib masuk backup/inventory selain SQLite, siapa custodian masing-masing, kontrak recovery canonical mana yang dipilih dari lane recovery yang berbeda, prosedur first trusted device apa yang sah bila semua device owner hilang/revoked, dan — untuk attachment bukti pembayaran masa depan — apakah blob masuk SQLite atau file eksternal dengan manifest terpisah?
14. **G14:** Bukti apa yang cukup untuk mengaktifkan replacement copy sebagai system of record, mendekomisioning original, atau menandatangani time-boxed split-brain exception bila status original tidak pasti?
15. **G15:** Apa authoritative evidence order replay lost-window, bagaimana original reference disimpan, bagaimana replay dikaitkan ke restore incarnation, bagaimana externally visible reference dibuat collision-free, bagaimana transaksi divergent split-brain diputuskan, dan bagaimana retry automation disuppress?
16. **G16:** Apa journal mode/`synchronous`/checkpoint/power-loss posture final yang owner terima untuk production, termasuk tradeoff durability vs performance/media wear?
17. **G17:** Apakah restore strict same-version atau forward migration teruji diizinkan? Berapa installer lama disimpan dan apa downgrade/emergency policy bila binary kompatibel tidak tersedia?
18. **G18:** Mekanisme authenticity/provenance apa yang wajib sebelum backup candidate boleh dipakai restore/drill — HMAC/signature key terpisah, trusted external registry/catalog, write-protected evidence, atau owner-written risk acceptance — dan bagaimana chain-of-custody evidence package?

---

## 12. Prinsip akhir

Backup yang tidak diverifikasi bukan backup. Restore yang tidak teraudit bukan recovery, melainkan potensi penghapusan histori. Disaster recovery yang belum pernah dilatih hanya rencana di atas kertas. Operational readiness untuk KasirSendiri berarti setiap installation lokal dapat membuktikan tiga hal sekaligus: data dapat dipulihkan, bisnis dapat melanjutkan transaksi tanpa double counting, dan owner tetap dapat menyelidiki apa yang terjadi sebelum serta sesudah pemulihan.
