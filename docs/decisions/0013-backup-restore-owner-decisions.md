# 0013 — Backup/restore owner decision package

Status: partial accepted owner decision package, 2026-12-06

## Konteks

Owner menjawab interview backup/restore dalam dua batch terhadap paket lama **G1–G16**:

- G1–G8: owner menyetujui semua default yang disajikan.
- G9–G16: owner menjawab “ya semua” untuk default yang disajikan.

Setelah jawaban itu, lane dokumentasi final merevisi `docs/design/backup-restore-operational-readiness.md` menjadi paket **G1–G18**. Revisi itu secara teknis lebih kuat, tetapi sebagian gate bergeser, diperluas, atau baru. ADR ini mencatat dengan exact keputusan owner yang benar-benar ada, memetakan jawaban lama ke numbering final, dan menolak memperlakukan gate baru/diperluas sebagai sudah disetujui.

Dokumen readiness final adalah canonical technical decision package. ADR ini adalah canonical record untuk **cakupan persetujuan owner**. Bila ada konflik tentang apa yang owner sudah putuskan, ADR ini yang menang. Bila ada konflik evidence teknis/threat model, dokumen readiness dan dokumen sumbernya tetap evidence utama sampai direvisi.

## Keputusan owner yang accepted

### 1. RPO dan media backup

1. **RPO V1:** 60 menit untuk backup lokal V1. Scheduler harus dirancang agar dapat diturunkan ke 15 menit bila media/hardware terbukti mampu. Ini menjawab original G1 dan menjadi floor untuk final G1, tetapi belum menjawab exact tier copy kedua/offsite, maximum replication lag, dan staleness alert.
2. **Media minimum:** disk internal plus USB khusus. NAS/PC kedua direkomendasikan bila tersedia. Hanya internal disk **ditolak** untuk production. Ini menjawab original G2 dan menjadi floor untuk final G2, tetapi belum menjawab exact production floor final seperti rotasi minimal dua USB, offline/write-protected copy, atau offsite copy.
3. **Enkripsi:** copy portabel/offsite wajib encrypted sebelum production. Offsite tidak boleh menjadi dependency fitur inti POS; bila dipakai untuk disaster recovery, ia sangat dianjurkan dan wajib encrypted. Copy kerja internal boleh plaintext hanya dalam folder terproteksi OS dan dengan residual risk owner. Ini menjawab original G3 dan sebagian besar final G3; mekanisme authenticity tetap terpisah dan belum diputuskan.
4. **Recovery key custody:** owner-only memegang minimal dua copy recovery key yang terpisah. Key tidak boleh disimpan di database, folder backup, atau akun kasir. Ini menjawab original G4 dan menjadi floor custody untuk final G4, tetapi arsitektur unattended key (envelope/asymmetric encryption, OS-protected service key, rotasi, loss/compromise handling) masih terbuka.

### 2. Capability dan security state setelah restore

5. **Capability backup:** create otomatis oleh service/scheduler dengan attribution system/service; manual create oleh owner/admin berpermission; read/list metadata oleh owner/admin berpermission; export bytes hanya owner atau owner-approved actor dan harus remote-restricted serta teraudit; drill admin hanya melalui sealed black-box verifier yang tidak memberi shell/copy/query bebas; restore produksi owner-only atau owner-approved admin; remote restore default **ditolak** untuk V1. Ini menjawab original G5 dan menjadi floor untuk final G5, tetapi exact matrix/nama permission/service identity implementation masih harus di-spec.
6. **Session/credential setelah restore:** force re-login semua user; invalidate active enrollment/approval codes; device enrollment hanya dipertahankan bila device masih dikenal dan tidak dicurigai; re-enroll semua device bila device hilang/ransomware atau compromise mungkin; credential dirotasi bila compromise mungkin atau comparator evidence tidak cukup. Ini menjawab original G6 dan menjadi floor untuk final G6, tetapi exact policy untuk login throttle/lockout delta, ambiguous consumed-state codes, dan reapply-vs-preserve evidence masih terbuka.
7. **Wrong-installation restore:** restore operasional menolak mismatch installation. Clone/provisioning hanya boleh melalui flow terpisah owner-approved yang mengubah installation/device identity secara eksplisit dan tidak boleh berjalan bersamaan sebagai system of record. Ini menjawab original G7 dan final G7.

### 3. Audit continuity, retensi, RTO, drill, dan replay

8. **Audit tamper-evidence:** owner memilih postur stricter dari staging matrix lama: integrity gap detection/continuity report wajib sebelum pilot produksi yang mengandalkan restore/audit sebagai evidence. Hash chaining/off-device audit copy menjadi blocker sebelum multi-toko/production penuh. Ini menjawab original G9 dan menyelesaikan tension final G9 ke arah stricter untuk pilot/multi-toko.
9. **Retensi awal:** interval backup terpendek disimpan untuk 24–48 jam terakhir, daily 14 hari, weekly 8 minggu, monthly 12 bulan bila storage memungkinkan. Pre-update snapshot disimpan sampai versi baru stabil + owner sign-off. Baseline cutover disimpan minimal 90 hari setelah masa rollback berakhir atau lebih sesuai owner. Investigation hold manual ada dan harus punya pemilik/tanggal review. Ini menjawab original G10 dan final G10 pada level V1; exact storage budget tetap implementation concern.
10. **RTO hipotesis awal:** target 1–2 jam untuk restore di device existing dan 1 hari kerja untuk device pengganti. Angka ini bukan production-validated sampai drill pertama mengukurnya. Form manual darurat boleh dipakai dengan nomor/bukti/cutoff jelas lalu direplay teraudit. Ini menjawab original G11 dan final G11.
11. **Restore drill:** verification backup harian; restore-file drill mingguan ke file sementara bila fitur tersedia; guided restore non-produksi bulanan pada awal lalu quarterly setelah stabil. Evidence minimum mencatat backup id/hash/authenticity status, start/end time, integrity result, semantic sample, operator, masalah, keputusan owner, dan tanggal drill berikutnya. Ini menjawab original G12 dan menjadi floor untuk final G12; authenticity/provenance evidence exact masih tergantung final G18.
12. **Replay continuity:** tidak ada automatic replay. Evidence order: pre-restore export/snapshot/audit/ledger evidence yang berhasil diamankan; evidence eksternal objektif seperti settlement/channel/bank/printer/manual numbered form; cash/stock count dan dokumen fisik; kesaksian operator hanya sebagai exception owner-signed. Replay harus menjadi dokumen baru/penyesuaian teraudit dalam restore incarnation baru yang menyimpan original business timestamp/document id sebagai referensi, correlation/incident id, dan status reconciliation. Backfill seolah restore tidak terjadi **ditolak**. Ini menjawab original G15 dan menjadi floor untuk final G15; exact retry suppression/collision-free externally visible reference masih implementation detail yang harus memenuhi floor ini.

### 4. Compatibility, activation, dan multi-store boundary

13. **Schema/app compatibility:** manifest backup wajib memuat app/build version dan schema `user_version`. Binary menolak database/backup dengan schema lebih baru daripada yang didukung. Restore backup lama ke binary baru hanya boleh bila forward migration path sudah diuji. Downgrade production bebas **ditolak**; rollback mengikuti prinsip binary lama + snapshot pre-upgrade. Minimal satu installer versi sebelumnya disimpan lokal plus release artifact owner-controlled. Bila tidak ada binary kompatibel, restore produksi tidak boleh dipaksa; lakukan staging/investigasi/export sebagai insiden. Ini menjawab original G13 dan final G17.
14. **Activation/decommission:** replacement copy tidak boleh menjadi system of record sampai original dinonaktifkan atau dinyatakan tidak dapat kembali dalam incident record owner. Setiap restore produksi mendapat restore incarnation/generation baru. Bila status original tidak pasti, aktivasi hanya sah melalui owner-signed split-brain risk acceptance yang menyatakan scope, waktu, saksi, rencana isolasi lanjutan, dan kewajiban rekonsiliasi manual. Tidak ada merge database otomatis. Ini menjawab original G14 dan menjadi floor untuk final G14.
15. **Central backup multi-toko:** tidak wajib untuk V1. Metadata backup/status read-only aggregation boleh menjadi optional future capability bila owner-controlled dan tidak membuat POS bergantung cloud. Copy encrypted artifact terpusat boleh dipertimbangkan untuk disaster recovery tetapi bukan system of record. Transaction sync/merge antar toko tetap **ditolak** untuk V1. Ini menjawab original G16; topik ini tidak lagi menjadi gate tersendiri di paket final 18-gate tetapi tetap owner decision yang berlaku.
16. **Recovery device:** disaster recovery owner harus mendukung dua lapis: pre-provisioned recovery device dan break-glass device enrollment lokal owner-only yang teraudit. Ini menjawab original G8 dan konsisten dengan ADR 0012. Dalam paket final, topik ini berada di final G13 bersama artifact scope dan first trusted device; exact prosedur canonical masih terbuka karena lane recovery yang ada divergen.

## Mapping original 16-gate ke final 18-gate

| Original gate yang owner jawab | Lokasi/topik final | Status |
|---|---|---|
| G1 RPO | final G1 | partially approved; exact tier lag/staleness open |
| G2 media | final G2 | partially approved; exact offline/write-protected/offsite production floor open |
| G3 encryption/offsite | final G3 | approved at owner level; authenticity remains separate final G18 |
| G4 recovery key | final G4 | custody approved; unattended key architecture/rotation open |
| G5 capabilities | final G5 | policy floor approved; exact implementation matrix/names open |
| G6 session/credential | final G6 | policy floor approved; throttle/lockout/details open |
| G7 wrong installation | final G7 | approved |
| G8 break-glass recovery device | final G13 sebagian | approved as requirement; exact canonical first trusted device procedure open |
| G9 audit continuity | final G9 | approved stricter direction |
| G10 retention | final G10 | approved V1 coverage direction |
| G11 RTO/degraded | final G11 | approved as hypothesis/manual-form policy |
| G12 drill | final G12 | approved direction; exact evidence depends on final G18 |
| G13 schema/app compatibility | final G17 | approved |
| G14 activation/decommission | final G14 | approved floor; exact evidence mechanics open |
| G15 replay continuity | final G15 | approved floor; exact suppression/reference mechanics open |
| G16 central multi-store inventory | removed as standalone final gate; retained in final doc principle | approved boundary: optional metadata only, transaction sync/merge rejected |
| — | final G8 continuity mode pasca-restore | **new/expanded; not owner-approved yet** |
| — | final G13 artifact scope + canonical recovery/first trusted device detail | **expanded; not fully owner-approved yet** |
| — | final G16 durability/journal/sidecar lifecycle | **new; not owner-approved yet** |
| — | final G18 authenticity/provenance/chain-of-custody | **new; not owner-approved yet** |

## Gate yang belum boleh dianggap owner-approved

Gate berikut tetap open blocker sebelum backup/restore boleh diklaim production-ready. Implementation boleh membangun postur conservative/fail-closed, tetapi tidak boleh menyebut postur itu sebagai owner decision final:

1. **Final G1 tiering exact:** RPO per snapshot lokal, copy media kedua/offline, copy offsite; maximum replication/copy lag; staleness alert exact.
2. **Final G2 production media floor exact:** apakah rotasi minimal dua USB, offline/write-protected/versioned copy, NAS/PC kedua, dan/atau offsite encrypted menjadi minimum production.
3. **Final G4 unattended key architecture:** envelope/asymmetric encryption vs OS-protected service key vs opsi lain; rotation, loss, compromise handling.
4. **Final G5 exact capability matrix:** service identity, manual create/list/verify/drill/export/hold/restore/remote restore permission names, approval requirements, remote boundary exact.
5. **Final G6 security-state detail:** reapply/preserve policy untuk login throttle/lockout, ambiguous enrollment/approval state, dan evidence comparator yang tidak tersedia.
6. **Final G8 continuity mode:** apakah continuity/investigation mode wajib untuk semua restore, scope exact continuity-scoped export/approval lane, transaksi yang queued/dilarang, dan release criteria.
7. **Final G13 artifact scope dan first trusted device:** artefak non-SQLite yang masuk backup/inventory, custodian masing-masing, attachment bukti pembayaran masa depan sebagai blob/file eksternal, kontrak recovery canonical dari lane yang divergen, serta prosedur first trusted device yang sah.
8. **Final G16 durability:** journal mode, `synchronous`, checkpoint behavior, single-instance/process-lock guarantee, sidecar lifecycle, power-loss/shutdown contract, dan tradeoff performance/media wear.
9. **Final G18 authenticity/provenance:** HMAC/signature dengan key terpisah, trusted external registry/catalog, write-protected evidence, owner-written incident-specific risk acceptance, dan chain-of-custody evidence package.
10. **Pertanyaan non-gate dari paket lama yang belum dijawab:** retention/archive read-only Ketoko setelah cutover dan exact attachment policy masa depan, kecuali ketika sudah tercakup eksplisit oleh final G13.

## Postur implementasi sementara — bukan owner decision tambahan

Selama gate di atas terbuka, implementation boleh bergerak dengan prinsip conservative berikut tanpa mengklaim owner sudah menyetujuinya sebagai policy final:

1. Fail-closed untuk restore authenticity, installation mismatch, schema incompatibility, security-state ambiguity, dan continuity reconciliation.
2. Tidak ada remote restore V1.
3. Tidak ada automatic replay atau automatic database merge.
4. Tidak ada backup plaintext keluar device.
5. Tidak ada secret device/overlay yang dibackup plaintext; secret seperti itu direprovision.
6. Tidak ada normal traffic/startup sebelum restore evidence, security state, continuity marker, dan activation gate diputuskan sesuai runbook.
7. Semua open gate harus tetap terlihat sebagai blocker operational readiness, bukan disembunyikan di backlog.

Postur ini hanya pagar engineering agar implementasi tidak memilih default lemah diam-diam. Owner tetap harus menutup gate final sebelum klaim production-ready.

## Konsekuensi

- Lane implementasi backup/restore dapat dimulai dari dokumen readiness final + ADR ini, tetapi outputnya tidak boleh diklaim production-ready selama gate open di atas belum ditutup owner.
- Setiap spec implementasi harus membedakan: owner-approved decision, engineering conservative posture, dan open owner blocker.
- Jika implementation menemukan bahwa conservative posture terlalu mahal/lambat/tidak operasional, temuan itu harus dibawa kembali ke owner dengan pengukuran, bukan dilonggarkan diam-diam.
- ADR ini tidak membuka scope cloud dependency, transaction sync/merge multi-toko, automatic replay, remote restore, atau edit database manual untuk recovery.
