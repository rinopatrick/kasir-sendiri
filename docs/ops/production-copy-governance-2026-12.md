# Governance copy produksi untuk rehearsal migration — WS-00

Tanggal: 2026-12
Lane: `plan-copy-governance-ws00`
Status: **LIVE-OPERATIONAL subordinate governance; bukan authority owner-policy independen; belum memberi izin membuat copy produksi**
Baseline dokumen: HEAD lane ini dibuat dari commit integrasi `3b3005802be6125f225f034ddd9a52e1d3519fd3`
Batas lane: dokumen ini tidak mengubah `src/`, `scripts/`, `package.json`, atau `package-lock.json`.

Dokumen pendamping yang dapat dicetak owner: `docs/ops/production-copy-owner-checklist-2026-12.md`.

## 0. Ringkasan untuk owner dalam bahasa sederhana

Copy data produksi adalah copy paling berbahaya yang akan ada selama program migrasi. Isinya bukan fixture atau data contoh: ia memuat histori jualan sekitar 10 tahun, sekitar 2,9 juta sales, data pelanggan/piutang, data biaya dan stok, serta attachment atau evidence operasional yang masih direferensikan.

Karena itu aturan dasarnya sangat sederhana:

1. **Tidak ada copy produksi sebelum owner menandatangani izin tertulis.**
2. **Tidak ada copy database plaintext lewat Explorer, `robocopy`, drag-and-drop, chat, email, cloud drive, atau USB biasa.**
3. Copy transport harus memakai protected backup resmi yang terenkripsi dan terverifikasi. Copy plaintext hanya boleh ada sebagai working copy rehearsal di device/volume terenkripsi yang disetujui owner.
4. Setiap copy harus punya nomor inventory, hash, pemegang custody, log akses, batas retensi, dan bukti penghancuran.
5. AI agent, chat, ticket, repository, screenshot, dan cloud notes tidak boleh menerima raw production rows, database copy, private key, password, atau dump tidak teredaksi.
6. Satu penyimpangan berarti **STOP**. Jangan menghapus jejak, membuat copy pengganti diam-diam, atau melanjutkan rehearsal sebelum owner menilai incident.

Dokumen ini menetapkan kontrol minimum WS-00. Ia tidak memilih orang, device, lokasi, atau tanggal untuk owner; bagian itu harus diisi owner pada form sign-off di akhir dokumen. Pada remediation R1, forms PCG-00-A/B/C adalah **operational instance** subordinate terhadap canonical owner-policy rows pada `owner-decision-register-r1`; mereka bukan authority kedua. Retention/destruction/root/copy policy harus menyalin `decisionRef` dan `decisionDigestSha256` XG/amendment yang sah. Default dokumen ini adalah proposed operational default non-binding bila berpotensi konflik dengan XG.

Istilah cepat untuk owner: **plaintext** berarti file/data yang dapat dibaca langsung tanpa membuka encryption; **hash** adalah sidik jari digital suatu file sehingga perubahan byte dapat terlihat; **custody** adalah siapa yang memegang dan bertanggung jawab atas media/device pada suatu waktu.

## 1. Keputusan governance WS-00

Keputusan desain yang mengikat semua rehearsal WS-04:

1. **Copy produksi hanya boleh dibuat untuk tujuan rehearsal migration yang dinyatakan tertulis.** Copy untuk “cek cepat”, debugging pribadi, atau arsip informal dilarang.
2. **Protected backup resmi adalah satu-satunya representasi transport/custody yang boleh meninggalkan host produksi.** Pada HEAD, backup plaintext `copy`/`verify-copy` memang retired/fail-closed dan tidak boleh dihidupkan sebagai jalan pintas.
3. **Plaintext working copy adalah artefak sementara yang selalu exceptional.** Ia hanya boleh berada di bawah root kerja pendek pada device/volume terenkripsi, selama window rehearsal yang disetujui, dengan dua pihak yang dapat mempertanggungjawabkan custody.
4. **Semua copy adalah inventory item.** Copy yang tidak ada di inventory dianggap unauthorized/orphan sampai owner memutuskan sebaliknya melalui incident review.
5. **Hash custody wajib mengikat byte copy ke custody log.** Hash tanpa identitas copy, waktu, actor, ukuran byte, source artifact, dan witness tidak cukup.
6. **Privacy minimization dilakukan dengan membatasi jumlah copy, orang, lokasi, durasi, dan turunan data.** Untuk final rehearsal, isi copy memang harus produksi nyata; minimisasi tidak boleh mengubah distribusi data yang sedang diuji.
7. **Tidak ada production migration GO selama masih ada plaintext rehearsal copy yang belum dihancurkan atau orphan yang belum direkonsiliasi.**
8. **Owner approval adalah gate manusia yang tidak boleh digantikan agent, implementer, atau operator.**

## 2. Scope, aset, dan threat model

### 2.1 Scope dokumen

Dokumen ini mengatur copy data produksi untuk rehearsal-at-scale WS-04, termasuk:

- protected backup/copy source yang dibuat dari produksi;
- working copy plaintext yang dipakai rehearsal di mesin non-produksi atau environment terpisah;
- derived copy subset/redacted extract untuk debugging;
- evidence copy-access, hash manifest, inventory, retention, destruction, dan incident response.

Dokumen ini **tidak** menggantikan runbook backup harian, key custody, incident response umum, atau runbook migration final. Ia juga tidak mengatur copy synthetic fixture yang tidak berisi data produksi.

Perbedaan penting: rotasi dua USB pada runbook backup harian adalah kontrol disaster-recovery untuk backup operasional. Ia **bukan** izin membuat dua copy rehearsal produksi. Bila protected backup harian yang sudah ada dipilih sebagai source rehearsal, pemakaiannya dicatat dalam inventory/access log rehearsal, tetapi jumlah copy fisik tambahan tetap mengikuti prinsip privacy minimization dokumen ini.

### 2.2 Data yang harus dianggap sensitif

| Kelas data | Contoh risiko | Perlakuan minimum |
|---|---|---|
| Data pelanggan/piutang | nama, kontak, histori invoice, outstanding, catatan penagihan | PII/commercially sensitive; minimalkan akses dan turunan |
| Data transaksi | sale, payment, return, cash session, audit trail | commercially sensitive; jangan keluar environment approved |
| Inventory/biaya | cost, valuation, movement, supplier/stock state | rahasia bisnis; kesalahan exposure dapat merugikan toko |
| Attachment/evidence files | foto nota, bukti transfer, dokumen pelanggan, artifact backup | paling heterogen; jangan pernah disalin manual sebagai `.artifacts` |
| Credential/key material | password, device secret, recovery/signing private key | secret; tidak boleh berada dalam copy inventory/evidence atau production copy notes |

### 2.3 Trust boundary dan abuse cases

| Boundary | Abuse case | Kontrol |
|---|---|---|
| Host produksi → protected backup | copy manual `.sqlite`/`-wal` inconsistent atau plaintext bocor | hanya backup resmi; dilarang copy file database manual |
| Protected backup → USB/media | media hilang atau dibawa orang salah | encrypted package, inventory, custody log, pemisahan dari key; rotasi dua USB hanya untuk backup harian normal, bukan license untuk rehearsal copy tambahan |
| Protected backup → working copy plaintext | restore ke folder user/cloud sync atau media tidak terenkripsi | hanya short-root pada volume/device terenkripsi; ACL owner/operator; preflight path |
| Working copy → engineer/AI/chat | raw rows atau screenshot masuk prompt/ticket/repository | larangan eksplisit; evidence hanya hash/count/redacted excerpt |
| Interruption/crash → orphan plaintext | power loss/kill meninggalkan snapshot tanpa inventory | plaintext-root manifest, reconciliation scan, quarantine, owner-approved cleanup |
| End of rehearsal → residual copy | copy “masih dipakai nanti” tanpa batas waktu | retention deadline, destruction evidence, residual scan, no-GO sampai bersih |
| Custody key → copy encryption | encrypted copy hilang bersama recovery key | perlakukan hampir setara plaintext exposure; ikuti compromise lane key custody |

Threat model utama adalah kehilangan media, akses tidak sah oleh orang internal/eksternal, malware atau compromise host, salah hapus/salah copy, sinkronisasi cloud tidak sengaja, kebocoran lewat chat/AI/ticket/screenshot, orphan plaintext setelah interruption, dan key custody yang tidak dapat dipertanggungjawabkan.

## 3. Siapa boleh copy — access model

### 3.1 Peran yang diakui

| Peran | Boleh melakukan | Tidak boleh |
|---|---|---|
| **Owner/data owner** | menyetujui/menolak copy, menetapkan orang/device/media/retention, menjadi witness, memutus incident | tidak boleh mendelegasikan keputusan akhir kepada agent/operator |
| **Copy operator** | membuat protected backup, memindahkan package resmi, restore working copy, menghitung hash, mengisi inventory/log sesuai izin tertulis | membuat copy tambahan, mengubah scope, membuka raw data di luar kebutuhan, menyimpan secret sebagai argument/command history |
| **Rehearsal engineer/operator** | memakai working copy pada device approved selama window rehearsal | export/copy subset, membawa pulang media, mengakses dari device lain, membagikan raw data ke AI/chat/ticket |
| **Protected-media custodian** | memegang/memindahkan encrypted protected copy yang tercatat | mendecrypt, memegang recovery key bersama copy yang ia lindungi, atau membuka isi package |
| **Witness** | menyaksikan hash, custody transfer, closure, destruction; menandatangani evidence | memegang credential atau mengakses plaintext secara independen |
| **Technician/security responder** | membantu investigasi setelah incident atas perintah owner | memulai copy/access baru tanpa owner approval |
| **AI assistant/agent** | membaca dokumen desain, hash/count/status, dan excerpt yang sudah disaring owner/operator | mengakses plaintext production copy, raw rows, unredacted export, private key, password, atau artifact yang memuat PII/secret |

Default paling aman: **owner + satu copy operator + satu witness**. Bila owner sendiri menjadi operator, tetap tunjuk witness untuk destruction dan transfer custody. Bila toko tidak punya witness independen, owner harus menulis deviasi dan alasan risiko diterima.

### 3.2 Prinsip akses

1. Access bersifat **per-copy, per-window, per-device**. Tidak ada standing access “karena kemarin boleh”.
2. Daftar nama harus spesifik. “Tim IT”, “agent”, atau “admin” bukan identity yang cukup.
3. Kasir, admin toko, custodian backup harian, dan pihak keluarga tidak otomatis boleh mengakses rehearsal copy.
4. Dual-control minimum berlaku untuk plaintext working copy: satu actor melakukan, satu orang memverifikasi inventory/hash/log. Witness tidak harus teknis.
5. Credential tidak dibagi. Bila operator butuh password/device secret, ia memakai mekanisme environment sementara sesuai runbook backup dan membersihkannya setelah selesai.
6. Owner dapat mengizinkan teknisi eksternal, tetapi hanya setelah nama, device, scope, tanggal, dan jalur incident-nya ditulis. Akses remote ke plaintext production copy default **dilarang** kecuali owner secara eksplisit menulis pengecualian dan alasan.

## 4. Representasi copy yang sah dan lifecycle

### 4.1 Tipe copy

| Tipe | Definisi | Status default |
|---|---|---|
| **T-A protected source/transport copy** | protected backup resmi: encrypted payload `.ksbrpkg`, signed manifest `.manifest.v2.json`, signature `.sig`, plus evidence external-byte coverage bila memang ada | boleh dibuat hanya lewat backup resmi dan verify `pass` |
| **T-B plaintext working copy** | hasil restore/decrypt ke root rehearsal untuk menjalankan migration rehearsal | exceptional, sementara, hanya pada volume/device terenkripsi approved |
| **T-C derived extract/subset** | subset/redacted sample/debug artifact dari production copy | hanya bila owner menulis tujuan dan scope; default dilarang untuk final rehearsal evidence |
| **T-D evidence metadata** | inventory, hash, counts, timing, logs, redacted evidence packet | boleh dipertahankan setelah copy dihancurkan selama tidak memuat raw personal/secret data |

### 4.2 Lifecycle wajib

```text
REQUESTED
  -> OWNER_APPROVED / OWNER_REJECTED
  -> PROTECTED_SOURCE_CREATED
  -> VERIFIED_AND_HASHED
  -> INVENTORIED
  -> TRANSPORTED_OR_RESTORED
  -> ACTIVE_REHEARSAL
  -> QUIESCED_AND_REHASHED
  -> CLOSED
  -> DESTRUCTION_APPROVED
  -> DESTROYED_AND_RESIDUE_SCANNED
  -> EVIDENCE_RETAINED
```

Cabang abnormal:

```text
INTERRUPTED -> ORPHAN_RECONCILIATION -> QUARANTINED -> OWNER_DISPOSITION
LOST/STOLEN/UNEXPLAINED -> COPY_INCIDENT -> INVESTIGATION -> OWNER_CLOSURE
KEY_CUSTODY_UNCLEAR -> STOP_COPY_OPERATIONS -> backup-key-custody compromise/rotation lane
```

Tidak ada status “arsipkan dulu” untuk plaintext copy. Bila rehearsal dihentikan sementara, pilihannya hanya: copy tetap active terkontrol pada device locked yang tercatat, atau masuk jalur destruction/quarantine.

### 4.3 Larangan hard

1. Dilarang copy `.sqlite`, `-wal`, `-shm`, `-journal`, folder backup, folder attachment, atau artifact migration dengan Explorer/`copy`/`robocopy`/drag-and-drop sebagai jalan pintas.
2. Dilarang memakai command backup plaintext `copy`/`verify-copy` yang memang retired/fail-closed pada HEAD.
3. Dilarang menyalin `.artifacts` external bytes manual. Runbook backup mencatat USB rotation dapat menolak backup `database_plus_external_bytes` karena external artifact bytes belum portable sebagai paket USB pada HEAD; bila scope attachment/external bytes diperlukan dan jalur protected portable belum sah, copy rehearsal **blocked**, bukan diakali.
4. Dilarang menjadikan rehearsal copy sebagai database produksi atau “backup cadangan” informal. Ia hanya input rehearsal.
5. Dilarang mengubah production database berdasarkan rehearsal tanpa lane/owner gate resmi.

## 5. Path pendek Windows dan lokasi kerja

Constraint path pendek Windows adalah kontrol governance, bukan detail teknis opsional, karena dry-run EM-9 membuktikan path continuity dapat gagal ketika terlalu panjang. Aturan minimum:

1. Root ops/scratch rehearsal harus pendek dan tidak deeply nested.
2. Bentuk yang direkomendasikan mengikuti runbook migration:
   - `D:\KasirOps\exact-money\<COMPUTERNAME>` bila drive `D:` approved dan terenkripsi; atau
   - `C:\KasirOps\exact-money\<COMPUTERNAME>` bila hanya drive `C:` tersedia dan terenkripsi.
3. Copy ID harus pendek, misalnya `pcopy-2026-12-r1-a`, bukan kalimat panjang berisi nama toko/orang.
4. Jangan memakai Desktop, Documents, Downloads, OneDrive, folder profil panjang, temporary folder deeply nested, atau path cloud-sync.
5. Sebelum evidence rehearsal pertama, operator wajib menjalankan preflight path yang berlaku pada runbook migration final. Target existing yang harus diwarisi: continuity snapshot path probe **di bawah 240 karakter**. Bila probe `>=240`, **STOP sebelum evidence pertama** dan pindahkan root.
6. Semua root yang dapat menampung plaintext — database working root, scratch root, artifact root yang mungkin memuat row detail, temporary export root, dan backup restore root — harus berada pada volume/device terenkripsi yang sama atau setara kontrolnya.
7. `subst` atau drive-letter mapping hanya boleh dipakai bila dicatat dalam inventory dan dilepas setelah window. Jangan mengandalkan mapping yang tidak terdokumentasi untuk membuktikan lokasi fisik copy.

## 6. Device/media encryption

### 6.1 Kontrol wajib

| Lapisan | Kontrol minimum |
|---|---|
| Protected transport copy | payload backup sudah terenkripsi oleh sistem backup resmi; verify `pass` sebelum diterima sebagai copy source |
| Device yang menjalankan rehearsal | full-disk/device encryption aktif, screen lock, account non-shared, OS masih menerima security update |
| Volume/root plaintext working copy | berada pada volume terenkripsi; bila memakai Windows ACL, filesystem harus mendukung ACL seperti NTFS. FAT/exFAT tidak boleh untuk plaintext working copy atau key plaintext |
| Removable media encrypted copy | hanya membawa protected package; tidak membawa plaintext working copy |
| Recovery/signing keys | tetap mengikuti `docs/runbooks/backup-key-custody.md`; tidak disimpan bersama copy yang ia lindungi |
| Printout/evidence fisik | hanya metadata/hash/log; disimpan owner dalam map terkunci, tidak memuat raw rows atau secret |

### 6.2 Keputusan encryption yang harus diisi owner

Owner harus memilih salah satu dan mencatatnya pada form:

- Windows BitLocker/Device Encryption pada seluruh device rehearsal;
- hardware-encrypted media/device yang owner nyatakan sah, selama plaintext tidak pernah keluar media itu;
- mekanisme encrypted container/volume lain yang owner setujui tertulis setelah teknisi menjelaskan risikonya.

Bila tidak ada mekanisme yang dapat dibuktikan, plaintext working copy **tidak boleh dibuat**. Protected backup tetap boleh ada karena payload-nya memang encrypted, tetapi rehearsal yang memerlukan plaintext harus menunggu remediation.

### 6.3 Higiene device

1. Device rehearsal idealnya dedicated/controlled. Memakai mesin POS produksi untuk rehearsal copy hanya boleh bila owner menulis alasan, risiko, dan segregation controls.
2. Jangan browsing umum, membuka email tidak dikenal, atau memakai device rehearsal untuk pekerjaan lain selama plaintext copy active.
3. Network hanya bila diperlukan. Default untuk working copy adalah offline/ isolated; bila network dipakai, catat alasan dan endpoint yang memang dibutuhkan.
4. Tidak ada cloud backup/sync agent yang menangkap root rehearsal. Bila tidak dapat dibuktikan, root itu invalid.
5. Clipboard, screenshot, print, dan export hanya untuk metadata yang disetujui. Owner/operator harus membersihkan file temporary setelah window.
6. Password/device secret hanya melalui environment variable sementara sesuai runbook backup; bersihkan environment shell setelah window.

## 7. Copy inventory

Inventory copy adalah register authoritative semua copy produksi. Inventory boleh disimpan sebagai evidence JSON/markdown/printed form, tetapi harus append-only dan tidak memuat raw data atau secret. Satu baris per copy instance.

### 7.1 Field wajib inventory

| Field | Isi |
|---|---|
| `copyId` | ID pendek unik, misalnya `pcopy-2026-12-r1-a` |
| `copyType` | `protected-source`, `plaintext-working`, `derived-extract`, atau `evidence-metadata` |
| `purpose` | rehearsal WS-04 / defect reproduction / destruction verification / lainnya yang ditulis owner |
| `ownerDecisionRef` | referensi form sign-off |
| `createdAtUtc` / `createdBy` | waktu dan actor sah |
| `sourceBackupId` / `sourceArtifactHash` | backup/package/artifact sumber |
| `contentScope` | database-only / database+external-bytes / derived subset; jangan menulis raw data |
| `deviceId` / `mediaLabel` | label non-secret, bukan serial penuh bila tidak perlu |
| `storageLocationClass` | production-host / encrypted-rehearsal-device / protected-usb-owner / protected-usb-custodian / evidence-binder |
| `rootPathDiagnostic` | path lokal untuk operator; path bukan identity authoritative |
| `sha256` dan `byteSize` | hash/ukuran pada state quiesced/stable |
| `custodian` / `witness` | pihak yang memegang dan menyaksikan |
| `status` | state lifecycle di section 4.2 |
| `retentionDeadlineUtc` | deadline owner-approved |
| `destructionEvidenceRef` | referensi bukti penghancuran bila sudah selesai |

### 7.2 Aturan inventory

1. Copy baru tidak sah sebelum row inventory dibuat.
2. Koreksi tidak dilakukan dengan menghapus row; buat entry baru yang menunjuk row lama.
3. Inventory disimpan minimal di dua tempat: owner evidence binder dan evidence copy terenkripsi/terlindungi. Jangan hanya berada pada media yang sama dengan copy.
4. Bila ditemukan file/copy yang tidak ada di inventory, statusnya `UNEXPLAINED/ORPHAN` sampai owner menutup incident review.
5. Inventory bukan pengganti hash custody atau access log; ketiganya harus saling menunjuk melalui `copyId`.

## 8. Hash custody

Hash custody membuktikan bytes copy yang dimaksud owner adalah bytes yang sama sepanjang custody, atau membuktikan kapan kesamaan itu berhenti dapat dibuktikan.

### 8.1 Aturan hash

1. Algoritma minimum **SHA-256**. Manifest hash harus mencatat tool/runtime yang dipakai bila feasible.
2. Hash dihitung pada copy saat state stabil/quiesced:
   - protected package: hash file payload/manifest/signature secara individual sesuai evidence backup;
   - plaintext SQLite working copy: hanya setelah proses release/close dan tidak ada writer active; jangan hash file live yang masih berubah;
   - directory copy: hash manifest menyebut file individual yang termasuk scope, bukan hanya satu hash folder informal.
3. Hash dihitung minimum pada: creation/verification, sebelum transfer custody, setelah transfer/restore, sebelum destruction, dan pada setiap controlled quiesce point rehearsal.
4. Bila ukuran byte sama tetapi hash berbeda di luar operasi yang memang dijadwalkan, itu adalah incident integrity. Jangan “verify ulang sampai pass”.
5. Hash manifest disimpan terpisah dari copy. Untuk rehearsal evidence yang masuk signed migration evidence packet, hash copy harus ikut diikat oleh packet tersebut. Sebelum command surface final ada, owner+witness menandatangani hash manifest tertulis/printout sebagai custody evidence manual.
6. Path lokal bersifat diagnostic. Identity copy adalah `copyId` + hash + byte size + source artifact + custody state, bukan basename.

### 8.2 Chain of custody event minimum

Setiap event berikut wajib dicatat: creation, verification, inventory, movement/transfer, mount/decrypt/restore, first access, daily custody check, export/derived artifact creation, quiesce/rehash, suspension, destruction approval, destruction execution, residual scan, loss/incident, dan closure.

## 9. Access logging

Access logging adalah catatan siapa menyentuh copy, kapan, dari device apa, dan untuk tujuan apa. Log tidak memuat raw production rows, credential, private key, password, atau detail pelanggan.

### 9.1 Field wajib log akses

| Field | Isi |
|---|---|
| `eventId` / `copyId` | ID event dan copy |
| `timestampUtc` / `localTimezone` | waktu kejadian |
| `actor` / `role` | orang yang melakukan |
| `witness` | bila event critical |
| `deviceId` / `mediaLabel` | device/media approved |
| `eventType` | create/verify/hash/transfer/mount/access/export/quiesce/destroy/incident/close |
| `purpose` | tujuan sah sesuai owner approval |
| `result` | pass/fail/blocked/deviation |
| `evidenceRef` | output JSON/hash manifest/form, bila ada |
| `deviationRef` | referensi incident/deviation bila tidak sesuai rencana |

### 9.2 Disiplin logging

1. Log dibuat segera setelah event, bukan direkonstruksi di akhir rehearsal.
2. Critical events memerlukan witness: transfer plaintext, first access, derived extract creation, destruction, incident discovery.
3. Owner/witness melakukan review log minimal sekali per hari selama copy active.
4. Akses yang tidak tercatat dianggap unauthorized sampai incident review membuktikan sebaliknya.
5. Log tidak boleh disunting. Koreksi dibuat sebagai entry baru yang menunjuk entry salah.
6. Log disimpan di owner evidence binder dan salinan evidence terlindungi, lalu dipertahankan sebagai T-D evidence metadata sesuai retention di section 11.

## 10. Privacy minimization

Privacy minimization untuk copy produksi bukan berarti mengubah data final rehearsal menjadi synthetic; itu akan merusak tujuan WS-04. Minimization yang benar adalah mengurangi exposure di luar data yang memang harus diuji.

Kontrol minimum:

1. **Jumlah copy minimum.** Default: satu protected source copy dan satu plaintext working copy per rehearsal cycle. Copy tambahan hanya untuk defect reproduction dan harus dijelaskan.
2. **Orang minimum.** Hanya peran di sign-off form. Tidak ada akses “ikut melihat” tanpa nama dan tujuan.
3. **Lokasi minimum.** Satu device rehearsal dan media transport yang tercatat; tidak ada copy di laptop pribadi, cloud drive, email, chat, repository, ticket, atau temporary download folder.
4. **Durasi minimum.** Retention deadline ditetapkan sebelum copy dibuat. “Sampai nanti” tidak valid.
5. **Turunan minimum.** Export/report/debug artifact harus diklasifikasi. Bila berisi raw rows atau PII, ia adalah T-C derived copy dan masuk inventory. Bila sudah direduksi menjadi count/hash/timing/redacted sample, ia T-D evidence metadata.
6. **AI/LLM minimum.** AI agent hanya boleh menerima schema, error class, counts, hashes, timings, dan excerpt yang sudah direview owner/operator untuk tidak memuat PII/secret. Raw production rows tidak boleh dimasukkan ke prompt atau tools eksternal.
7. **Screenshot/print minimum.** Crop/redact sebelum dibagikan; default jangan membagikan screenshot data produksi sama sekali.
8. **Purpose binding.** Copy final rehearsal tidak boleh dipakai untuk analitik bisnis, audit pajak, training AI, atau debugging tidak terkait migration tanpa owner decision baru.

## 11. Retention dan destruction evidence

### 11.1 Default retention

| Tipe copy | Default maksimum | Catatan |
|---|---:|---|
| T-A protected source/transport untuk rehearsal | sampai owner menerima rehearsal closure + 7 hari | bila ia juga bagian backup protected normal, ikuti retention backup resmi dan jangan dihitung sebagai rehearsal copy tambahan |
| T-B plaintext working copy | sampai rehearsal closure + 24 jam; hard maximum 14 hari kalender sejak creation kecuali owner menulis extension maksimal 7 hari | tidak boleh survive sampai production migration GO |
| T-C derived extract | hanya selama defect reproduction aktif; hard maximum 14 hari kalender | wajib inventory dan destruction evidence seperti T-B |
| T-D evidence metadata | sampai final migration closeout + 12 bulan, kecuali owner/legal menetapkan lebih lama | tidak boleh memuat raw personal data/secret |
| Orphan/quarantined plaintext | tidak punya retention normal; segera incident review, maksimal 72 jam untuk disposition awal | destruction tetap butuh owner approval dan evidence |

Owner boleh memilih lebih ketat. Owner tidak boleh memperlonggar tanpa menulis alasan, risiko, dan tanggal review.

### 11.2 Prosedur destruction

1. Pastikan rehearsal closure/defect reproduction benar-benar selesai atau copy diputuskan tidak lagi diperlukan.
2. Quiesce/close semua proses yang memakai copy; jangan menghash file yang masih live.
3. Catat final `sha256`, byte size, path diagnostic, device/media, actor, witness, dan waktu.
4. Owner mengisi destruction approval untuk `copyId` spesifik.
5. Hapus copy melalui prosedur resmi yang disetujui owner. Pada SSD/modern storage, deletion biasa tidak menjamin erasure forensik; kontrol utamanya adalah plaintext hanya pernah berada pada volume terenkripsi. Bila plaintext pernah berada pada media tidak terenkripsi, media itu harus masuk incident/quarantine dan owner memutus crypto-erase, secure wipe yang sesuai media, atau physical destruction.
6. Kosongkan temporary/export/scratch turunan yang tercatat. Jangan menghapus evidence metadata hash/log/inventory.
7. Jalankan residual scan pada root dan lokasi temporary yang sudah dideklarasikan.
8. Catat destruction evidence: method, tool/version bila ada, before-hash, before-size, residual scan result, actor, witness, owner approval, waktu selesai, dan unresolved exceptions.
9. Bila destruction tidak dapat dibuktikan, copy dianggap masih ada atau hilang; perlakukan sebagai incident.

### 11.3 Destruction evidence minimum

| Field | Isi |
|---|---|
| `destructionId` / `copyId` | ID bukti dan copy |
| `approvedBy` / `ownerDecisionRef` | owner approval |
| `beforeSha256` / `beforeByteSize` | hash/ukuran akhir sebelum deletion |
| `method` | delete-in-encrypted-volume / crypto-erase / physical destruction / media-retained-quarantine |
| `executedBy` / `witnessedBy` | actor dan witness |
| `startedAtUtc` / `completedAtUtc` | waktu |
| `residualScanSummary` | jumlah/path class residual tanpa raw data |
| `exceptions` | hal yang belum selesai dan incident reference |

## 12. Plaintext orphan prevention

Evidence power-loss historis menunjukkan risiko nyata: kill/interruption saat plaintext snapshot membesar dapat meninggalkan file `.sqlite` ratusan megabyte tanpa inventory/catalog/custody context. Karena itu kontrol orphan harus aktif sebelum copy pertama dibuat.

### 12.1 Pencegahan sebelum copy

1. Deklarasikan semua plaintext root yang sah pada sign-off form: database working root, scratch root, restore root, temporary export root, dan artifact root yang dapat memuat row detail.
2. Root harus kosong atau hanya berisi entry inventory yang masih active sebelum rehearsal baru dimulai.
3. Buat plaintext-root manifest yang mengikat `copyId` ke root dan file/folder expected.
4. Tidak ada proses ad hoc yang menulis database/export di luar root itu.
5. Copy operator dan witness harus tahu siapa yang memeriksa orphan setelah interruption. Pada owner decision packet lama ini adalah bagian dari OP-D6; pada routing R4 bagian migration evidence/backup/rehearsal dipetakan ke XG-17/XG-23/XG-27, dan dokumen ini menjadikannya wajib untuk WS-04.

### 12.2 Selama rehearsal

1. Setiap derived/export artifact langsung dicatat: apakah T-C atau T-D.
2. Interruption, kill, power loss, BSOD, forced shutdown, atau command timeout memicu reconciliation sebelum operasi dilanjutkan.
3. Jangan menghapus file mencurigakan untuk “membersihkan” sebelum inventory/hash/evidence dibuat.

### 12.3 Reconciliation setelah interruption

1. STOP aktivitas copy/rehearsal pada device itu.
2. Bekukan output terminal/log yang ada; jangan edit artifact.
3. Scan root yang dideklarasikan untuk `.sqlite`, `.db`, `-wal`, `-shm`, `-journal`, `.ksbrpkg`, `.manifest.v2.json`, `.sig`, export CSV/JSON/NDJSON, attachment copies, dan temporary restore directories.
4. Cocokkan setiap temuan dengan inventory berdasarkan `copyId`, hash, byte size, path, dan custody state.
5. Klasifikasikan temuan: `known-active`, `known-complete`, `derived-registered`, `orphan-partial`, `orphan-unexplained`, atau `foreign-non-production`.
6. Orphan-partial/unexplained masuk quarantine root terenkripsi atau tetap in-place read-only bila pemindahan dapat merusak evidence. Owner memutus disposition.
7. Buat orphan reconciliation report: scope scan, counts, inventory matches, unmatched entries, action taken, witness, dan open incident bila ada.
8. Tidak ada rehearsal repeat sebelum report ini ditutup owner.

## 13. Incident response bila copy hilang atau exposure dicurigai

Runbook incident produksi tetap authoritative untuk prinsip pertama: keselamatan orang, satu `FAIL` berarti STOP, bekukan evidence, jangan memperbaiki database sendiri, dan jangan menyebarkan secret. Dokumen ini menambah decision tree khusus copy.

### 13.1 Klasifikasi cepat

| Keadaan | Perlakuan awal |
|---|---|
| Protected encrypted copy hilang tanpa key ikut hilang | incident custody serius, tetapi bukan plaintext-equivalent selama cryptography dan key custody masih dapat dibuktikan |
| Protected encrypted copy hilang bersama recovery key/custody copy yang dapat membukanya | perlakukan hampir setara plaintext exposure; ikuti key compromise lane |
| Plaintext working copy/media/device hilang | severe privacy/security incident |
| File plaintext/orphan ditemukan di luar inventory | treat as unexplained exposure sampai owner review |
| Raw rows masuk chat/email/cloud/ticket/prompt AI/repository | exposure incident; stop dissemination, preserve evidence, owner/security memutus containment |
| Hash mismatch/custody tidak dapat dijelaskan | integrity incident; copy tidak boleh dipakai |

### 13.2 Langkah satu jam pertama

1. STOP semua operasi copy, restore, rehearsal, backup evidence migration, dan key operation yang terkait sampai scope jelas.
2. Jangan menghapus, rename, copy, atau “membersihkan” file untuk mengurangi kesalahan. Jangan membuat copy pengganti diam-diam.
3. Catat waktu penemuan, penemu, lokasi/device/media, `copyId` bila diketahui, orang yang terakhir memegang custody, dan tindakan yang sudah terlanjur dilakukan.
4. Amankan media/copy/key yang masih sah. Pisahkan key custody dari copy yang ia lindungi.
5. Hubungi owner dan technician/security responder. Operator tidak boleh memutus sendiri bahwa encrypted copy “pasti aman”.
6. Bila masih ada akses aktif atau device online yang dicurigai, ikuti instruksi security responder; jangan mematikan/menghapus bukti tanpa arahan kecuali ada risiko langsung yang lebih besar.
7. Isi incident log awal tanpa menyalin raw data/secret.

### 13.3 Assessment 24 jam pertama

Owner/security harus menetapkan:

- copy ID/type/content scope;
- apakah copy encrypted atau plaintext;
- apakah key/credential/device secret ikut hilang atau mungkin terbaca;
- siapa yang berpotensi mengakses;
- window exposure awal dan akhir;
- data classes yang mungkin terpapar pada level kategori, bukan raw rows;
- apakah key custody compromise lane di `docs/runbooks/backup-key-custody.md` harus dijalankan;
- apakah nasihat hukum/privacy diperlukan untuk kewajiban pemberitahuan atau dokumentasi insiden;
- apakah rehearsal/candidate implementation tetap valid atau harus dihentikan.

### 13.4 Tindakan yang dilarang saat incident

- Menganggap copy hilang aman hanya karena “mungkin encrypted”.
- Menganggap copy encrypted hilang pasti compromise bila key custody masih terbukti aman; tetap incident, tetapi klasifikasinya berbeda.
- Merotasi key tanpa menilai apakah key benar-benar terlibat, atau sebaliknya menunda rotation/compromise lane bila key custody memang tidak dapat dipertanggungjawabkan.
- Menghapus public metadata key/backup/copy lama; metadata diperlukan untuk investigasi dan verifikasi historis.
- Mengirim sample data kepada siapa pun untuk “membuktikan” scope exposure.
- Melanjutkan rehearsal dengan copy baru sebelum incident awal ditutup owner.

### 13.5 Closure incident

Incident baru dapat ditutup bila owner memiliki:

1. timeline dan chain of custody final;
2. daftar copy/device/media/key yang terdampak;
3. disposition setiap copy: recovered-verified, destroyed-verified, lost-not-recovered, quarantined, atau exposure-confirmed;
4. key custody decision bila relevan;
5. privacy/legal decision dan tindakan notifikasi bila diputuskan perlu oleh owner/penasihat yang sah;
6. corrective action untuk mencegah recurrence;
7. update inventory, access log, destruction evidence, dan owner decision reference.

## 14. Owner/operator bindings yang harus diisi sebelum copy pertama

PCG tidak lagi berdiri sebagai decision authority independen. Setiap binding berikut adalah operational instance dari canonical row; bila canonical policy belum ada, field terkait tidak boleh diisi sebagai keputusan sah.

| PCG binding ID | operational field | canonical authority/subordination exact |
|---|---|---|
| `PCG-G0-01` | rehearsal ID dan tujuan copy | `XG-S04-OPEN` decisionRef/digest wajib |
| `PCG-G0-02` | copy operator/rehearsal operator/custodian/witness/responder roster | `XG-S04-ROSTER-ABORT` decisionRef/digest wajib; XG-25 untuk custody signing bila relevant |
| `PCG-G0-03` | device/media/encryption evidence | operational binding ke XG-16/XG-17; bukan policy baru |
| `PCG-G0-04` | scope database-only vs database+external bytes | `XG-S04-COPY-SCOPE` decisionRef/digest wajib |
| `PCG-G0-05` | jumlah maksimum copy per tipe | privacy-minimization operational binding ke XG-17; harus konsisten matrix retention/destruction |
| `PCG-G0-06` | root path pendek/volume terenkripsi | XG-16 structured answers + preflight probe refs |
| `PCG-G0-07` | retention deadline per tipe copy | XG-17 structured retention matrix decisionRef/digest wajib |
| `PCG-G0-08` | destruction method dan witness | XG-17 destruction matrix + XG-23 drill/verification evidence bila artifact CAS terkait |
| `PCG-G0-09` | incident contact order dan abort/no-GO authority | `XG-S04-ROSTER-ABORT` decisionRef/digest wajib |
| `PCG-G0-10` | teknisi eksternal/remote access | operational authorization di bawah `XG-S04-ROSTER-ABORT`; default tetap dilarang; pengecualian harus explicit dan expiry-bound |
| `PCG-G0-11` | AI/chat/cloud/repository data-handling acknowledgement | governance floor non-optional; owner acknowledgement saja, bukan license membolehkan raw data |
| `PCG-G0-12` | deviasi dari default dokumen | `AMENDMENT_REQUIRED`; harus exact, risk-bound, expiry-bound, dan tidak boleh melemahkan XG/governance floor |

Tidak ada retention/destruction/copy count yang sah tanpa semua row applicable valid pada per-binding canonical decision matrix Form PCG-00-A. Bila parent ref/digest absent/mismatch, copy operation STOP fail-closed.

## 15. WS-00 exit gate

WS-00 hanya dapat dianggap selesai untuk membuka WS-04 copy access bila:

- form owner sign-off lengkap dan ditandatangani sebelum copy pertama, dengan semua row applicable pada per-binding canonical decision matrix valid untuk binding yang memerlukan XG/amendment;
- daftar orang/device/media/root/retention/witness/incident contact terisi;
- protected backup path resmi dipahami dan tidak ada rencana plaintext transport;
- copy inventory, hash manifest, access log, destruction form, dan orphan reconciliation form siap dipakai;
- owner-ready checklist sudah dicetak atau tersedia pada device approved;
- tidak ada plaintext orphan/unexplained copy dari kegiatan sebelumnya yang belum ditutup;
- owner menyatakan GO terbatas untuk copy rehearsal atau NO-GO.

Exit gate ini **bukan** production migration GO. Production migration tetap mengikuti gate WS-01 sampai WS-05 di `docs/ops/pre-migration-program-r2-2026-12.md`.

## 16. Owner sign-off form

Gunakan form ini apa adanya atau salin ke lembar cetak. Satu form per rehearsal cycle; satu inventory row per copy.

### Form PCG-00-A — izin copy produksi rehearsal

| Field | Isi owner |
|---|---|
| Rehearsal ID |  |
| Owner decision reference |  |
| `decisionClosureVersion` | `xg-decision-closure-v2` atau amendment later |
| Tanggal/jam keputusan |  |
| Tujuan copy |  |
| Implementation/rehearsal candidate yang diuji |  |
| Source production backup yang direncanakan |  |
| Scope data | `database-only` / `database+external-bytes` / lainnya tertulis: |
| Jumlah copy maksimum T-A protected |  |
| Jumlah copy maksimum T-B plaintext |  |
| Jumlah copy maksimum T-C derived |  |
| Device rehearsal approved |  |
| Encryption evidence device/volume |  |
| Media protected transport approved |  |
| Root path pendek approved |  |
| Retention deadline T-A |  |
| Retention deadline T-B |  |
| Retention deadline T-C |  |
| Destruction method approved |  |
| Witness destruction |  |
| Orphan reconciliation owner/operator |  |
| Incident contact order |  |

Per-binding canonical decision matrix — satu row per parent exact; wajib valid semua sebelum copy. Satu form tidak boleh memakai satu digest untuk parent berbeda. Tidak ada singular top-level `canonicalDecisionRef`/`canonicalDecisionDigestSha256`; matrix ini adalah satu-satunya representation parent binding pada form.

| bindingId | parentRefType | parentRef | parentBindingType | parentBindingValue | parentState |
|---|---|---|---|---|---|
| `PCG-G0-01` | `XG_DECISION` | `XG-S04-OPEN` |  |  |  |
| `PCG-G0-02` | `XG_DECISION` | `XG-S04-ROSTER-ABORT` |  |  |  |
| `PCG-G0-03` | `XG_DECISION` | `XG-16` |  |  |  |
| `PCG-G0-03` | `XG_DECISION` | `XG-17` |  |  |  |
| `PCG-G0-04` | `XG_DECISION` | `XG-S04-COPY-SCOPE` |  |  |  |
| `PCG-G0-05` | `XG_DECISION` | `XG-17` |  |  |  |
| `PCG-G0-06` | `XG_DECISION` | `XG-16` |  |  |  |
| `PCG-G0-07` | `XG_DECISION` | `XG-17` |  |  |  |
| `PCG-G0-08` | `XG_DECISION` | `XG-17` |  |  |  |
| `PCG-G0-08` | `XG_DECISION` | `XG-23` |  |  |  |
| `PCG-G0-09` | `XG_DECISION` | `XG-S04-ROSTER-ABORT` |  |  |  |
| `PCG-G0-10` | `XG_DECISION` | `XG-S04-ROSTER-ABORT` |  |  |  |
| `PCG-G0-11` | `NON_DECISION_RULE` | `PCG-RULE-AI-DATA-HANDLING` |  |  |  |
| `PCG-G0-12` | `NON_DECISION_RULE` | `PCG-RULE-DEVIATION-AMENDMENT` |  |  |  |

Type union exact pada matrix: `parentRefType` hanya `XG_DECISION` atau `NON_DECISION_RULE`. `parentBindingType`/`parentBindingValue` final valid hanya salah satu pasangan berikut: `XG_DECISION_DIGEST_SHA256` + lowercase hex SHA-256 64 karakter dari field `decisionDigestSha256` pada closure parent exact; `NON_DECISION_RULE_NULL` + exact token `null` setelah owner acknowledgement pada form ini; `NO_DEVIATION_NULL` + exact token `null` bila tidak ada deviasi; atau `AMENDMENT_DECISION_DIGEST_SHA256` + lowercase hex SHA-256 64 karakter dari field `decisionDigestSha256` pada closure amendment versioned bila ada deviasi. Relasi exact: row `XG_DECISION` hanya boleh memakai `XG_DECISION_DIGEST_SHA256` dan copy tidak valid kecuali `parentState=CLOSED`; row `PCG-G0-11` hanya boleh memakai `NON_DECISION_RULE_NULL` dengan `parentState=NOT_APPLICABLE_NON_DECISION`; row `PCG-G0-12` memakai `NO_DEVIATION_NULL` dengan `parentState=NOT_APPLICABLE_NON_DECISION` atau `AMENDMENT_DECISION_DIGEST_SHA256` dengan `parentState=CLOSED` atas amendment closure. Blank berarti belum diisi dan form belum valid; string `NOT_APPLICABLE-*` atau sentinel non-hex lain dilarang dalam kolom value. `parentState` memakai `CLOSED`, `OPEN`, `BLOCKED`, atau `NOT_APPLICABLE_NON_DECISION`. Rule tidak boleh dipakai melemahkan XG.

Personnel approved:

| Nama | Peran | Batas akses | Tanda tangan/persetujuan |
|---|---|---|---|
|  | Owner/data owner |  |  |
|  | Copy operator |  |  |
|  | Rehearsal operator |  |  |
|  | Protected-media custodian |  |  |
|  | Witness |  |  |
|  | Technician/security responder |  |  |

Pernyataan owner — semua harus dicentang atau dijelaskan sebagai deviasi:

- [ ] Saya memahami copy ini berisi data produksi nyata dan bukan fixture.
- [ ] Tidak ada copy yang boleh dibuat sebelum inventory, hash custody, access log, retention, dan destruction form siap.
- [ ] Tidak ada plaintext copy pada USB/media biasa, cloud drive, email, chat, repository, atau device yang tidak terenkripsi.
- [ ] Tidak ada raw production rows, database copy, secret, private key, atau unredacted export yang boleh diberikan kepada AI agent/chat/ticket/cloud notes.
- [ ] Saya menyetujui hanya orang/device/media/root yang tertulis di form ini.
- [ ] Satu `FAIL`, hash mismatch, access tidak tercatat, copy tidak dikenal, atau custody tidak jelas berarti STOP dan incident review.
- [ ] Semua plaintext/derived copy harus dihancurkan dan dibuktikan sebelum production migration GO.
- [ ] Deviasi tertulis: _isi “tidak ada” atau jelaskan_.

| Persetujuan | Isi |
|---|---|
| Keputusan owner | `APPROVED FOR REHEARSAL COPY` / `REJECTED` |
| Nama owner |  |
| Tanda tangan owner |  |
| Tanggal/jam |  |
| Nama witness |  |
| Tanda tangan witness |  |

### Form PCG-00-B — copy inventory row

| Field | Isi |
|---|---|
| `copyId` |  |
| `copyType` |  |
| `ownerDecisionRef` |  |
| `authorizingFormRef` |  |
| `createdAtUtc` / `createdBy` |  |
| `sourceBackupId` / `sourceArtifactHash` |  |
| `contentScope` |  |
| `deviceId` / `mediaLabel` |  |
| `storageLocationClass` |  |
| `rootPathDiagnostic` |  |
| `sha256` / `byteSize` |  |
| `custodian` / `witness` |  |
| `status` |  |
| `retentionDeadlineUtc` |  |
| `destructionEvidenceRef` |  |

### Form PCG-00-C — destruction evidence row

| Field | Isi |
|---|---|
| `destructionId` / `copyId` |  |
| `approvedBy` / `ownerDecisionRef` |  |
| `authorizingFormRef` |  |
| `beforeSha256` / `beforeByteSize` |  |
| `method` |  |
| `executedBy` / `witnessedBy` |  |
| `startedAtUtc` / `completedAtUtc` |  |
| `residualScanSummary` |  |
| `exceptions` |  |
| Owner closure signature |  |

`authorizingFormRef` pada Form PCG-00-B/C menunjuk exact satu instance Form PCG-00-A yang sudah ditandatangani. Field itu bukan parent XG/amendment decision digest dan tidak boleh menggantikan per-binding canonical decision matrix; matrix pada instance Form PCG-00-A tetap satu-satunya representation parent binding.

## 17. Grounding pada runbook existing

**Out-of-scope synchronization dependency:** `docs/ops/production-copy-owner-checklist-2026-12.md` berada di luar file-scope remediation R1. Sampai checklist itu disinkronkan upstream, dokumen ini dan `owner-decision-register-r1` menang; checklist tidak boleh dipakai sebagai authority independen atau untuk mengisi retention/destruction/copy count tanpa XG refs.

Dokumen ini sengaja tidak mengganti prosedur executable yang sudah ada:

- `docs/runbooks/backup-key-custody.md` — boundary secret, signing/recovery key custody, export plaintext key terbatas, rotation, retirement, compromise, owner death/unavailability, dan evidence retention.
- `docs/ops/backup-operations-runbook.md` — aturan backup harian, protected backup verification, larangan copy manual/plaintext `copy`, rotasi USB, restore drill, key custody, retention, serta response saat verify gagal/tampering.
- `docs/ops/incident-response-runbook.md` — prinsip incident-first, evidence freeze, decision tree, larangan penyebaran secret, skenario owner key hilang/compromise, dan closure checklist.
- `docs/ops/owner-decision-packet-2026-12.md` — packet penjelas canonical R4 dan pemetaan dua-layer legacy OP-D1–OP-D6. Untuk migration/rehearsal, keputusan owner diratifikasi pada `docs/reviews/owner-packet-r4-2026-12.md` `owner-decision-register-r1` (core XG-01..XG-28 plus supplemental rows); key custody migration masuk XG-25, sedangkan USB/hardware drill dan orphan-backup reconciliation dipetakan ke XG-17/XG-23/XG-27 sepanjang terkait migration evidence.
- `docs/ops/pre-migration-program-r2-2026-12.md` — WS-00 sebagai governance precondition dan WS-04 sebagai rehearsal-at-scale final gate.
- `docs/ops/em6-streaming-redesign-2026-12.md` — kebutuhan rehearsal skala produksi yang menjadi alasan copy nyata diperlukan.
- `docs/ops/exact-money-production-migration-runbook.md` — invariant migration, signing boundary, larangan plaintext copy, dan constraint short-root Windows/probe `<240` karakter yang diwarisi dokumen ini.
- `docs/ops/cutoff-security-hardening-2026-12.md` — prinsip evidence, read-only enforcement, signed boundary manifest, dan fail-closed gate yang konsisten dengan governance ini.

Bila dokumen ini tampak konflik dengan runbook executable di atas, pilih tindakan yang lebih konservatif/fail-closed, bekukan evidence, dan eskalasi. Jangan memilih interpretasi yang lebih longgar hanya agar copy/rehearsal dapat lanjut.
