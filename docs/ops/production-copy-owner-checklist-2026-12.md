# Owner-ready checklist — copy produksi rehearsal WS-00

Tanggal: 2026-12  
Status: **checklist isi-tangan untuk owner; bukan izin copy sebelum ditandatangani**  
Dokumen induk: `docs/ops/production-copy-governance-2026-12.md`

Gunakan satu checklist per rehearsal cycle. Gunakan satu inventory row per copy. Bila satu item gagal atau tidak dapat dibuktikan, **STOP**. Jangan membuat copy pengganti diam-diam, jangan menghapus evidence, dan jangan melanjutkan rehearsal sampai owner memutuskan.

## 1. Data singkat rehearsal

| Field | Isi |
|---|---|
| Rehearsal ID |  |
| Owner decision reference |  |
| Tanggal checklist mulai dipakai |  |
| Owner |  |
| Copy operator |  |
| Witness |  |
| Technician/security responder |  |
| Implementation/rehearsal candidate |  |

## 2. Sebelum copy pertama — semua wajib

- [ ] Saya sudah membaca ringkasan governance dan memahami bahwa copy berisi data produksi nyata.
- [ ] Tujuan copy tertulis dan terbatas pada rehearsal migration/defect reproduction yang sah.
- [ ] Nama semua orang yang boleh mengakses copy sudah tertulis; tidak ada akses anonymous/“tim”.
- [ ] Device rehearsal approved sudah tertulis.
- [ ] Device/volume plaintext terenkripsi dan evidence encryption tercatat.
- [ ] Protected transport media approved sudah tertulis.
- [ ] Tidak ada rencana copy `.sqlite`, `-wal`, `-shm`, `.artifacts`, atau backup dengan Explorer/robocopy/drag-and-drop.
- [ ] Saya memahami rotasi dua USB backup harian adalah kontrol disaster-recovery, bukan izin membuat rehearsal copy tambahan.
- [ ] Root path pendek approved mengikuti bentuk `D:\KasirOps\exact-money\<COMPUTERNAME>` atau `C:\KasirOps\exact-money\<COMPUTERNAME>` yang sesuai.
- [ ] Root tidak berada di Desktop, Documents, Downloads, OneDrive, cloud sync, atau deep temporary profile.
- [ ] Preflight path rehearsal/continuity sudah direncanakan; target probe tetap `<240` karakter.
- [ ] Scope data diputuskan: `database-only` / `database+external-bytes`.
- [ ] Bila scope memerlukan external attachment bytes, jalur protected portable yang sah sudah ada; tidak ada copy `.artifacts` manual.
- [ ] Copy inventory form sudah siap.
- [ ] Hash custody form/log sudah siap.
- [ ] Access log sudah siap.
- [ ] Retention deadline per tipe copy sudah diisi.
- [ ] Destruction method dan witness sudah diputuskan.
- [ ] Orphan reconciliation owner/operator sudah ditunjuk.
- [ ] Incident contact order sudah diisi.
- [ ] Semua orang yang terlibat paham larangan memasukkan raw production rows/secret/private key ke AI agent, chat, ticket, cloud notes, email, atau repository.
- [ ] Form PCG-00-A sudah ditandatangani owner dan witness.

**Bila satu kotak belum bisa dicentang, copy belum boleh dibuat.**

## 3. Hari pembuatan protected source copy

- [ ] Protected backup/copy source dibuat hanya melalui jalur backup resmi.
- [ ] Hasil verify adalah `pass`, bukan hanya command selesai.
- [ ] `copyId` protected dibuat dan ditulis di inventory sebelum copy dipindahkan.
- [ ] Hash/byte size payload, manifest, signature, atau artifact package dicatat sesuai prosedur teknisi.
- [ ] Custodian dan witness dicatat.
- [ ] Access log event `create`, `verify`, `hash`, dan `inventory` sudah diisi.
- [ ] Tidak ada private key, password, device secret, seed phrase, atau passphrase di command argument, screenshot, output evidence, chat, atau clipboard.
- [ ] Secret environment shell dibersihkan setelah window.
- [ ] Media protected disimpan/dibawa sesuai custody yang tertulis.

## 4. Saat restore/menyiapkan plaintext working copy

- [ ] Owner approval untuk plaintext working copy masih berlaku dan belum berubah.
- [ ] Plaintext hanya dibuat di root approved pada volume/device terenkripsi.
- [ ] Path preflight berada di bawah 240 karakter; bila tidak, STOP.
- [ ] Root sudah dicek kosong atau hanya berisi copy inventory active yang memang diharapkan.
- [ ] `copyId` plaintext dibuat dan inventory row ditulis sebelum first access.
- [ ] Event restore/mount/decrypt dicatat di access log dengan witness bila critical.
- [ ] Hash awal tidak dihitung saat database masih live/berubah; hash hanya pada controlled quiesce/close.
- [ ] Tidak ada copy tambahan “untuk cadangan” tanpa inventory row dan owner approval.
- [ ] Tidak ada akses remote kecuali secara eksplisit ditulis owner.
- [ ] AI agent/chat/ticket/cloud/repository tidak menerima raw rows, database copy, unredacted export, atau secret.

## 5. Setiap hari selama rehearsal aktif

- [ ] Semua akses hari sebelumnya sudah tercatat di access log.
- [ ] Custodian dan lokasi copy masih sesuai inventory.
- [ ] Device rehearsal terkunci saat tidak dipakai.
- [ ] Tidak ada copy/export/screenshot/printout baru yang belum diklasifikasi sebagai T-C derived atau T-D evidence metadata.
- [ ] Tidak ada file mencurigakan di root approved.
- [ ] Tidak ada sinkronisasi cloud/backup agent yang menangkap root rehearsal.
- [ ] Tidak ada hash mismatch atau perbedaan ukuran yang tidak dapat dijelaskan.
- [ ] Tidak ada orang di luar access list yang melihat/menyentuh plaintext.
- [ ] Retention deadline masih berada di masa depan atau owner sudah menulis extension sah sebelum deadline lewat.
- [ ] Owner/witness sudah melakukan review log harian.

## 6. Setelah interruption, crash, kill, power loss, timeout, atau shutdown paksa

- [ ] STOP rehearsal/copy operation pada device itu.
- [ ] Jangan hapus/rename/copy file mencurigakan.
- [ ] Bekukan terminal output/log/evidence yang ada.
- [ ] Scan root approved untuk `.sqlite`, `.db`, `-wal`, `-shm`, `-journal`, `.ksbrpkg`, `.manifest.v2.json`, `.sig`, export CSV/JSON/NDJSON, attachment copies, dan temporary restore directories.
- [ ] Cocokkan semua temuan dengan inventory/hash/byte size/custody state.
- [ ] Klasifikasikan: `known-active`, `known-complete`, `derived-registered`, `orphan-partial`, `orphan-unexplained`, atau `foreign-non-production`.
- [ ] Orphan-partial/unexplained dikarantina atau dipertahankan in-place sebagai evidence sesuai keputusan owner/teknisi.
- [ ] Orphan reconciliation report dibuat dan owner menutup disposition sebelum rehearsal dilanjutkan.

## 7. Closure dan destruction

- [ ] Rehearsal/defect reproduction dinyatakan selesai atau copy diputuskan tidak lagi diperlukan.
- [ ] Semua proses yang memakai copy sudah berhenti/close.
- [ ] Final hash dan byte size dicatat pada state quiesced.
- [ ] Owner mengisi destruction approval untuk `copyId` spesifik.
- [ ] Destruction method sesuai form; plaintext yang pernah berada di media tidak terenkripsi tidak boleh dianggap bersih tanpa crypto-erase/secure wipe/physical destruction/incident decision.
- [ ] Derived copies T-C ikut dimusnahkan, bukan hanya database utama.
- [ ] Temporary export/scratch/printout yang tidak menjadi evidence metadata ikut ditangani.
- [ ] Evidence metadata T-D yang dipertahankan tidak memuat raw personal data atau secret.
- [ ] Residual scan selesai dan hasilnya dicatat.
- [ ] Destruction evidence row lengkap: before-hash, before-size, method, actor, witness, waktu, residual scan, exceptions.
- [ ] Inventory status diperbarui melalui entry baru, bukan menghapus row lama.
- [ ] Owner menutup copy setelah membaca destruction evidence.
- [ ] Tidak ada plaintext/derived rehearsal copy yang masih hidup sebelum production migration GO.

## 8. Kartu cepat bila copy hilang/terpapar

Bila copy, device, media, atau raw data hilang/terlihat pihak tidak sah/masuk chat/cloud/repo AI:

1. **STOP** semua operasi copy/rehearsal/key/backup evidence terkait.
2. Jangan hapus, rename, copy, atau menyamarkan evidence.
3. Catat waktu, penemu, `copyId`, lokasi/device/media, orang terakhir yang memegang custody, dan tindakan yang sudah terlanjur.
4. Amankan media/copy/key yang masih sah; pisahkan key dari copy yang ia lindungi.
5. Hubungi owner dan technician/security responder sesuai contact order.
6. Jangan mengirim sample data untuk membuktikan exposure.
7. Jangan melanjutkan rehearsal dengan copy baru sampai owner menutup incident review.

| Incident contact order | Nama | Kontak |
|---|---|---|
| 1 |  |  |
| 2 |  |  |
| 3 |  |  |

## 9. Ringkasan tanda tangan owner

Bagian ini adalah ringkasan. Form lengkap tetap PCG-00-A pada `docs/ops/production-copy-governance-2026-12.md`; bila ada perbedaan, dokumen induk menang.

- [ ] Saya menyetujui copy hanya untuk rehearsal yang tertulis.
- [ ] Saya menyetujui hanya orang/device/media/root yang tertulis.
- [ ] Saya memahami plaintext copy harus sementara, terenkripsi at-rest, terinventory, ter-log, dan dimusnahkan dengan bukti.
- [ ] Saya memahami raw production data tidak boleh masuk AI/chat/cloud/repository.
- [ ] Saya memahami satu FAIL berarti STOP.

| Field | Isi |
|---|---|
| Keputusan owner | `APPROVED FOR REHEARSAL COPY` / `REJECTED` |
| Nama owner |  |
| Tanda tangan owner |  |
| Tanggal/jam |  |
| Nama witness |  |
| Tanda tangan witness |  |
