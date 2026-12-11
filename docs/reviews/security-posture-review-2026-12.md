# Security Posture Review — 2026-12

**Lane:** `docs/security-posture-review`  
**Sifat review:** read-only terhadap kode; fokus attack surface dan production-security posture, bukan adversarial correctness round 1–5.  
**Tanggal evidence:** 2026-12; referensi `file:line` merujuk worktree branch review ini.

## Verdict akhir

**Tidak production-security ready untuk toko nyata.** Postur inti aplikasi — autentikasi opaque-token, otorisasi default-deny, CSRF, approval binding, attachment byte serving, dan audit append-only aplikasi — relatif kuat untuk V1 lokal. Namun production readiness masih gagal pada boundary yang justru menentukan saat insiden nyata: backup/restore belum operabel sebagai control plane yang aman, plaintext database/snapshot di host bergantung pada hardening OS yang tidak ditegakkan atau dibuktikan, transport remote masih berupa HTTP plaintext yang hanya aman bila deployment overlay disiplin, audit belum tamper-evident lintas host, dan recovery first-trusted-device belum punya prosedur canonical yang dapat dieksekusi.

Tidak ditemukan bukti jalur unauthenticated remote code execution, bypass login langsung, session fixation, SQL injection obvious pada jalur yang direview, path traversal attachment, atau XSS langsung pada rendering React. Temuan utama bukan “satu bug exploit”, melainkan gap arsitektur/operasional yang membuat confidentiality, integrity, availability, dan forensic readiness belum memenuhi threat model toko Indonesia yang realistis.

## Production-security gate yang harus ditutup dulu

1. **Backup/restore security control plane harus benar-benar operabel**: dependency signer/recovery-key production harus ada tanpa plaintext key di host/CLI/env; restore drill dan production restore path harus activated; owner gates G1/G2/G4/G5/G6/G8/G13/G16/G18 harus selesai atau diterima tertulis dengan residual risk yang eksplisit.
2. **Host/data-at-rest posture harus ditegakkan**: full-disk encryption, ACL OS, service account least-privilege, dan penanganan plaintext internal snapshot harus menjadi checked precondition, bukan asumsi dokumen.
3. **Remote transport harus dibuktikan end-to-end**: bind hanya interface overlay atau implement TLS/proxy contract yang benar; jangan bergantung pada operator tidak salah bind `0.0.0.0`.
4. **Audit forensic integrity harus punya off-device/tamper-evident copy** sebelum klaim tahan insider/device theft.
5. **First trusted device / re-enrollment disaster path harus canonical, lokal, operator-attended, dan teruji**.

## Kontrol positif yang sudah kuat

Bagian ini penting agar verdict tidak dibaca sebagai “semua insecure”:

- **Session token tidak disimpan plaintext.** Token 32 byte random, hanya SHA-256 hash yang disimpan; CSRF token diturunkan dari session token dan juga hanya hash-nya yang disimpan (`src/identity/session-service.ts:262-305`).
- **Session fixation tidak terlihat.** Server membuat token sendiri saat login; tidak ada jalur yang menerima session id/token pilihan client sebagai session baru. Session membawa absolute/idle expiry, credential kind, device id, remote/local context, dan auth version (`src/identity/session-service.ts:16-21`, `src/identity/session-service.ts:262-305`).
- **Revocation dan credential rotation terhubung.** Validasi actor memeriksa user active, device active, session tidak revoked, auth version cocok, expiry/idle expiry, remote context, credential kind, device type, dan location (`src/identity/authorization.ts:297-339`).
- **Brute-force posture online cukup serius.** Login menggunakan verifier scrypt versioned, throttling per user/device dan source-spray protection, lockout bounded, serta audit failure; PIN disimpan sebagai verifier memory-hard, bukan plaintext (`src/identity/credentials.ts:1-411`, `src/identity/session-service.ts:329-423`).
- **Router default-deny dan permission-check terpusat.** Route table compile-time menolak route tanpa permission registry; autentikasi, CSRF, permission, location scope, dan remote restriction dievaluasi sebelum handler (`src/server/router.ts:142-158`, `src/server/router.ts:563-666`; `src/identity/authorization.ts:361-395`).
- **PIN session dibatasi.** Capability di luar POS scope ditolak untuk session PIN (`src/identity/authorization.ts:369-370`; daftar scope di `src/identity/permission-registry.ts:130-148`).
- **Remote-sensitive capability memerlukan `remote.admin`.** `remoteRestricted` bukan larangan absolut, tetapi remote session tanpa permission tambahan ditolak (`src/identity/authorization.ts:386-392`).
- **CSRF kuat untuk arsitektur loopback/local API.** Cookie `HttpOnly; SameSite=Strict; Path=/`, mutation wajib `application/json`, `sec-fetch-site: cross-site` ditolak, dan mutation authenticated memerlukan CSRF header exact (`src/server/router.ts:283-290`, `src/server/router.ts:461-499`, `src/server/router.ts:589-616`).
- **Approval anti-forgery kuat.** Payload canonical hash exact diverifikasi saat consume; action type harus cocok; one-time numeric code 6 digit disimpan salted SHA-256, expiry pendek, wrong-attempt bounded; preflight marker terikat payload, actor user/session, idempotency key, expiry; consume one-time atomically (`src/identity/approvals.ts:954-1044`, `src/identity/approvals.ts:1329-1509`, `src/identity/approvals.ts:1578-1628`).
- **Attachment path traversal sangat kecil.** Object storage key harus hex generated shape; path divalidasi canonical, symlink/reparse escape ditolak, bytes diverifikasi ukuran+SHA-256 saat dibaca (`src/attachments/storage.ts:44-70`, `src/attachments/storage.ts:78-113`).
- **Attachment byte serving tidak memakai filename user.** Response memakai MIME hasil deteksi, filename generated, `nosniff`, `private, no-store`, dan CSP `sandbox` (`src/server/attachment-routes.ts:50-52`).
- **Rendering client tidak menunjukkan sink XSS obvious.** Scan tidak menemukan `dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML`, `eval`, `new Function`, atau `javascript:` pada `src/client`; React escaping digunakan untuk input/user text, dan bukti foto dimasukkan sebagai `<img src>` ke endpoint berizin (`src/client/screens/admin/AttachmentsScreen.tsx:136`, `src/client/screens/admin/AttachmentsScreen.tsx:298-304`).
- **Audit append-only pada level aplikasi/database.** Tidak ada endpoint edit/delete audit; trigger database menolak UPDATE/DELETE (`src/db/schema.ts:376-403`).
- **Backup crypto envelope primitif benar.** RSA-OAEP-SHA256 wrap AES-256-GCM DEK random, ciphertext hash, plaintext hash/length, GCM auth tag, dan DEK di-zeroize dalam `finally` (`src/backup/crypto-envelope.ts:114-139`, `src/backup/crypto-envelope.ts:190-243`). Public-key custody menolak private key dan membatasi registrasi ke owner lokal, bukan service actor/remote (`src/backup/key-management.ts:73-80`, `src/backup/key-management.ts:111-140`).
- **Supply-chain npm saat ini bersih menurut audit.** `npm audit --json` pada worktree ini melaporkan `total: 0` vulnerabilities dari 53 dependencies; runtime prod hanya 4 package direct/transitive dalam metadata audit. Versi lockfile yang terlihat: React 19.3.1, ReactDOM 19.3.1, Vite 8.4.0, TypeScript 5.9.3, Playwright Core 1.65.1.

## Ringkasan temuan

| ID | Severity | Area | Temuan |
|---|---:|---|---|
| SP-01 | **High / blocker** | Backup/restore | Control plane backup production belum operabel: server/CLI tidak menyuplai signer/recovery-key dependencies, restore inactive, authenticity/catalog trust masih owner-attested, owner gates masih terbuka. |
| SP-02 | **High / blocker** | Data at rest / physical | Plaintext SQLite live DB dan internal snapshot bergantung pada OS hardening yang tidak ditegakkan; device theft/host compromise mengekspos data bisnis dan credential-equivalent verifier meski portable backup terenkripsi. |
| SP-03 | **High conditional** | Remote transport | Remote access production berupa HTTP plaintext tanpa TLS/proxy-aware cookie handling; aman hanya jika overlay/bind deployment benar, tetapi software tidak membuktikan boundary itu. |
| SP-04 | **Medium** | Audit integrity | Append-only trigger tidak cukup melawan attacker yang dapat menulis file database/host; tidak ada hash chaining/off-device signed audit replication. |
| SP-05 | **Medium** | PIN/device theft | PIN 6 digit tetap offline-bruteforceable bila database/snapshot dicuri; pada device theft bersama device secret/cookie, kontrol device trust tidak lagi menjadi faktor pemisah yang kuat. |
| SP-06 | **Medium** | Device recovery | First trusted device/re-enrollment setelah semua device owner hilang/revoked belum ada jalur canonical implementable; recovery akun saja tidak cukup login. |
| SP-07 | **Medium** | Runtime supply chain | Runtime Node/sqlite belum dipin pada artifact production; packaging Electron belum implemented; API backup SQLite yang direkomendasikan belum dibuktikan/dipakai. |
| SP-08 | **Low** | Attachment media validation | Validasi gambar berbasis magic bytes + scan string, bukan full decode/re-encode; exploitable parser surface browser masih ada walau MIME/nosniff/CSP sandbox sudah benar. |
| SP-09 | **Low** | Browser hardening | JSON API tidak memakai baseline headers seperti global `x-content-type-options`, referrer/frame/permissions policy; risiko rendah untuk JSON murni tetapi production shell/proxy/Electron belum punya kontrak header yang jelas. |

---

## SP-01 — Backup/restore production control plane belum operabel

**Severity:** High / production-security blocker  
**Kategori:** availability, authenticity, disaster recovery, key custody

### Evidence

- Runtime server production dibuat tanpa dependency backup signing/recovery apa pun: `createServer(db)` dipanggil polos di `src/server/index.ts:31`.
- CLI operator juga menjalankan `runBackupOperatorCli(db, options)` tanpa dependency protected-backup tambahan di `src/backup/cli.ts:170-175`.
- Status operasional yang diekspos CLI sendiri menyatakan `productionRestoreActive: false`, `networkBackupActive: false`, `catalogTrustPosture: 'owner_attested_not_technically_enforced'`, dan gates `G1,G2,G4,G5,G6,G8,G13,G16,G18` masih terbuka (`src/backup/cli.ts:82-90`).
- HTTP backup endpoints dirancang fail-closed bila signer atau owner recovery key dependencies tidak tersedia (`src/server/http.ts:435-436`, `src/server/http.ts:460-463`, `src/server/http.ts:505-514`).
- Envelope encryption dan registrasi public key sudah baik (`src/backup/crypto-envelope.ts:114-139`; `src/backup/key-management.ts:73-80`), tetapi desain public-key encryption tetap membutuhkan jalur signing/authenticity dan restore/decrypt ceremony yang operabel.

### Attack/threat scenario konkret

PC kasir terkena ransomware atau disk rusak. Owner yakin backup terenkripsi tersedia karena endpoint backup ada, tetapi saat insiden: backup terjadwal/operator tidak dapat dibuat karena server/CLI production tidak punya dependency signer/recovery key; manifest/catalog authenticity masih bergantung pada attestasi owner; restore production belum active. Karyawan atau owner akhirnya menyalin database mentah dengan Explorer/USB untuk menyelamatkan toko. Ini mengalahkan seluruh model encrypted portable backup, chain-of-custody, dan authenticity/provenance.

Serangan malicious-restore juga belum tertutup: attacker yang menguasai host dapat menaruh backup candidate/manifest palsu. Hash file saja tidak membuktikan provenance, dan status saat ini secara eksplisit masih `owner_attested_not_technically_enforced`.

### Rekomendasi

1. Implement production wiring untuk backup signer dan recovery-key custody sebelum go-live. Private signing key harus berada di OS-protected secret store atau hardware/owner custody sesuai keputusan, tidak plaintext di database, backup folder, CLI args, env dump, repository, atau log.
2. Buat unattended create yang dapat menandatangani tanpa mengekspos key sembarangan; pisahkan key encryption owner-recovery dari signing service key.
3. Aktifkan restore hanya setelah scratch verification, authenticity/provenance negative tests, installation/schema compatibility checks, continuity mode, dan drill end-to-end lulus.
4. Jangan klaim production disaster recovery sampai media floor minimum terpenuhi: internal + rotasi dua USB + minimal satu copy offline/write-protected/versioned atau offsite encrypted.
5. Tutup atau minta owner menandatangani risk acceptance tertulis untuk setiap gate G1/G2/G4/G5/G6/G8/G13/G16/G18.

## SP-02 — Plaintext host data dan snapshot belum berada di bawah enforced custody boundary

**Severity:** High / production-security blocker  
**Kategori:** confidentiality, physical theft, insider access

### Evidence

- Snapshot SQLite dibuat sebagai file plaintext melalui `VACUUM INTO` (`src/backup/service.ts:89-93`).
- Protected backup memakai `<backup-id>.sqlite` plaintext sebagai input encryption (`src/backup/protected-service.ts:273-300`) dan inventory tetap menyimpan `snapshot_path` plaintext internal (`src/backup/protected-service.ts:359-364`).
- Retention secara eksplisit memperlakukan “complete package unit” sebagai berisi plaintext snapshot, encrypted payload, signed manifest, signature, dan artifact directory (`src/backup/retention.ts:597-607`). Artinya plaintext snapshot bukan artefak temporer yang selalu dihapus setelah encryption.
- Dokumen owner-readiness memang mengizinkan copy kerja internal plaintext **hanya bila** berada di folder terproteksi OS dan threat model local device access diterima owner (`docs/design/backup-restore-operational-readiness.md:323`). Review tidak menemukan enforcement startup yang membuktikan full-disk encryption, ACL OS efektif, service-account isolation, atau owner risk acceptance tercatat sebagai precondition runtime.
- Dokumen yang sama mengakui backup/database memuat HPP, margin, identity, permission, verifier password/PIN, device enrollment code hash, device secret hash, session token hash, approval code hash, dan audit; PIN/approval/enrollment code pendek brute-forceable offline, dan backup tidak terenkripsi adalah data leak lengkap plus credential-equivalent exposure (`docs/design/backup-restore-operational-readiness.md:200-205`).

### Attack/threat scenario konkret

Laptop/mini-PC kasir dicuri saat toko tutup atau dibawa teknisi tidak resmi. Walaupun USB backup portable terenkripsi, attacker membuka disk/image host dan membaca database live SQLite serta snapshot internal plaintext. Attacker mendapat seluruh data transaksi, piutang/customer, HPP/margin, audit, metadata device, dan verifier credential. Dengan waktu offline, PIN 6 digit dan approval/enrollment code pendek dapat diserang. Jika browser profile/device secret juga ada di device yang sama, attacker tidak perlu menembus enrollment baru.

Hostile employee yang mendapat akses OS/admin atau copy folder backup juga dapat mengambil plaintext snapshot tanpa perlu permission aplikasi `backup.export`; boundary permission HTTP tidak berlaku pada file system.

### Rekomendasi

1. Jadikan full-disk encryption (BitLocker/LUKS/FileVault atau setara), secure boot/lock screen, ACL service-account, dan non-admin operator account sebagai precondition deployment yang diverifikasi dan didokumentasikan per installation.
2. Pada startup/healthcheck, verifikasi data root berada pada mount/drive yang memenuhi baseline OS hardening sejauh teknis memungkinkan; fail atau tampilkan blocking security warning bila tidak.
3. Minimalkan plaintext snapshot: hapus internal plaintext setelah encrypted package+manifest terverifikasi bila model operasional memungkinkan; bila harus dipertahankan, perlakukan sebagai explicit owner-accepted residual risk dengan retention ketat.
4. Pisahkan backup root dari repo/worktree dan pastikan permission OS tidak bergantung pada mode POSIX semata, terutama pada Windows ACL.
5. SOP device loss harus memicu credential rotation, device revocation, session revocation, backup key incident review, dan audit continuity review.

## SP-03 — Remote HTTP plaintext hanya aman berdasarkan disiplin deployment, bukan enforcement aplikasi

**Severity:** High bila remote/non-loopback dipakai; Medium sebagai production-design gap  
**Kategori:** transport security, credential confidentiality, deployment boundary

### Evidence

- Server default loopback dan menolak bind non-loopback kecuali env `KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP=1` (`src/server/index.ts:25-28`). Ini fail-closed yang baik, tetapi tetap plaintext escape hatch.
- Deteksi transport hanya membaca `request.socket.encrypted`; server Node HTTP biasa akan selalu `http`, dan tidak ada dukungan TLS native maupun trusted proxy/`X-Forwarded-Proto` contract (`src/server/router.ts:223-232`).
- Cookie hanya mendapat `Secure` bila cookie diminta secure atau transport terdeteksi HTTPS (`src/server/router.ts:283-290`). Dengan reverse-proxy TLS di depan HTTP backend, backend tetap menganggap HTTP sehingga cookie tidak otomatis `Secure`.
- Arah deployment memakai NetBird/overlay private network sebagai remote access (`docs/design/deployment-arsitektur.md:13`, `docs/design/deployment-arsitektur.md:213`). Overlay WireGuard dapat mengenkripsi jaringan, tetapi aplikasi tidak dapat membedakan traffic overlay yang sah dari LAN/public interface bila socket bind terlalu luas.

### Attack/threat scenario konkret

Owner atau teknisi salah bind server ke `0.0.0.0` dan membuka port router “sebentar untuk tes”. Karena aplikasi berbicara HTTP plaintext, attacker di path jaringan dapat membaca username/password/PIN, session token, device secret, CSRF token, approval code, dan data bisnis. Pada Wi-Fi toko yang berbagi VLAN dengan tamu/karyawan, ARP spoofing atau rogue access point dapat melakukan hal serupa bila overlay tidak benar-benar enforced.

Pada reverse proxy TLS, operator dapat mengira koneksi aman karena browser memakai HTTPS, tetapi backend masih menurunkan cookie tanpa `Secure`; cookie dapat dikirim kembali pada origin HTTP yang sama bila akses HTTP masih terbuka.

### Rekomendasi

1. Production installer harus bind hanya loopback atau overlay interface/IP yang terbukti; jangan expose `0.0.0.0`.
2. Implement TLS native atau reverse-proxy contract eksplisit: trusted proxy allowlist, forwarded-proto validation, cookie `Secure` untuk remote origins, HSTS di layer HTTPS, dan penolakan plaintext remote tanpa exception owner.
3. Buat startup/healthcheck yang membedakan expected overlay peer/interface dari interface umum; jangan mengandalkan firewall manual yang tidak terdokumentasi.
4. Simpan bukti deployment: interface bind, firewall rule, overlay peer ACL, dan test bahwa LAN/public interface tidak menerima API.
5. Kalau overlay dianggap control plane transport, tulis itu sebagai invariant production dan uji negative case: akses langsung LAN ke port API harus gagal.

## SP-04 — Audit append-only aplikasi belum tamper-evident terhadap host/database attacker

**Severity:** Medium  
**Kategori:** forensic integrity, insider threat, device theft

### Evidence

- `audit_events` memiliki trigger yang menolak UPDATE/DELETE (`src/db/schema.ts:399-403`) dan tidak ada endpoint edit/delete audit.
- Payload hash per row mencommit normalized before/after/payload (`src/identity/audit.ts:207-353`).
- Spec identity sendiri menyatakan hash chaining/off-device replication hanya disiapkan, bukan klaim V1; attacker dengan kontrol database/OS tetap residual risk (`docs/specs/2026-12-03-identity-access.md:220`).

### Attack/threat scenario konkret

Karyawan toko yang mendapat akses file database — misalnya PC tidak terkunci, akun Windows shared admin, atau copy dari USB/plaintext snapshot — membuka database offline dengan tool SQLite lain, mengubah/menghapus audit rows, lalu mengembalikan file. Trigger aplikasi tidak berlaku pada manipulasi offline atau binary-level copy. Karena hash row bersifat self-contained dan tidak chained/anchored off-host, attacker yang mengerti format dapat merecompute payload hash dan sequence sehingga investigasi owner sulit membuktikan tampering.

Attacker yang mencuri device juga dapat memodifikasi database sebelum mengembalikannya, bukan hanya membaca data.

### Rekomendasi

1. Implement monotonic hash chain yang commit previous audit digest plus sequence, dengan verification tool independent.
2. Export/anchor audit digest atau tail secara signed ke media off-host/write-protected/owner-controlled sesuai gate G18.
3. Minimal sebelum multi-user production: tamper-evident backup catalog yang menyimpan audit head digest pada interval reguler.
4. Tambahkan gap/anomaly detection sequence ke owner UI dan backup/restore evidence package.
5. Dokumentasikan residual risk admin OS secara eksplisit; jangan gunakan frasa “immutable audit” tanpa qualifier “application-level”.

## SP-05 — PIN 6 digit tetap lemah terhadap offline brute force pada device/backup theft

**Severity:** Medium  
**Kategori:** credential resistance, physical threat

### Evidence

- Default PIN enabled dan panjang 6 digit (`src/identity/authorization.ts:12-15`).
- PIN session hanya boleh capability POS terbatas, tetapi scope itu masih mencakup drawer open/close dan sale create (`src/identity/permission-registry.ts:130-148`).
- Dokumentasi backup sendiri mengakui PIN/approval/enrollment code pendek relatif brute-forceable offline bila backup dicuri (`docs/design/backup-restore-operational-readiness.md:200-205`).
- Verifier memakai scrypt memory-hard sehingga tidak trivial seperti SHA-256 unsalted; ini mitigasi kuat, tetapi ruang PIN hanya 1.000.000 kemungkinan pada panjang 6.

### Attack/threat scenario konkret

PC kasir dicuri dalam keadaan browser profile/device secret masih ada. Attacker mengcopy database plaintext dan menyerang verifier PIN secara offline. Satu juta kandidat masih feasible dengan parallelism/waktu, terutama untuk attacker bermotivasi finansial. Setelah PIN kasir ketahuan, attacker dapat login pada device yang sama dalam scope POS: membuat/memanipulasi transaksi yang diizinkan, membuka/menutup laci, dan membuat noise operasional. Scope PIN memang menolak admin/refund sensitif, tetapi tidak menghilangkan risiko cash/drawer.

### Rekomendasi

1. Perlakukan PIN sebagai convenience unlock terikat device, bukan authentication factor yang cukup setelah device compromise; pastikan OS disk encryption dan browser profile protection adalah precondition.
2. Untuk owner/manager atau aksi cash-sensitive, gunakan password/re-auth, bukan PIN.
3. Pertimbangkan panjang PIN minimum 8 untuk user dengan drawer authority, atau risk acceptance owner tertulis untuk 6 digit.
4. Saat device/backup hilang, rotasi semua PIN/password yang relevan, revoke device/session, dan anggap approval/enrollment codes lama exposed.
5. Pertahankan PIN capability split; jangan menambah permission sensitif ke `PIN_SESSION_ALLOWED_KEYS` tanpa security review.

## SP-06 — First trusted device / re-enrollment disaster path belum implementable end-to-end

**Severity:** Medium  
**Kategori:** account recovery, device trust, operational availability

### Evidence

- ADR 0019 menetapkan first trusted device lokal/operator-attended, bukti kehadiran/otorisasi dan witness sesuai standar owner, enrollment ulang teraudit, throttle/lockout tidak dihapus manual, dan review/revoke device lain (`docs/decisions/0019-backup-restore-owner-decisions-consolidated.md:18-19`).
- Runbook recovery owner secara eksplisit menyatakan recovery tidak membuat device enrollment baru/session otomatis dan tidak membuat one-time device code (`docs/runbooks/identity-recovery.md:93-108`).
- Runbook juga menyatakan bila tidak ada device enrolled active, recovery akun saja tidak cukup untuk login dan ini batas V1 (`docs/runbooks/identity-recovery.md:138-155`).

### Attack/threat scenario konkret

Semua device owner hilang atau harus direvoke setelah pencurian. Owner menjalankan recovery akun lokal dengan benar, tetapi tetap tidak bisa login karena tidak ada device trusted active. Karena tidak ada jalur canonical, teknisi/owner tergoda mengedit `auth_devices` atau enrollment table langsung di SQLite. Itu merusak audit attribution, device trust boundary, dan chain-of-custody tepat saat insiden paling sensitif.

### Rekomendasi

1. Implement canonical local-only re-enrollment/break-glass ceremony sebelum production: interactive TTY, owner proof, operator/witness metadata, no remote automation, audit atomic, no automatic session, dan post-ceremony checklist revoke/review semua device.
2. Buat drill disaster recovery yang membuktikan owner dapat kembali operasional tanpa manual SQL.
3. Jika owner memutuskan re-enrollment manual tetap diterima, tulis exact runbook, witness requirement, audit reconstruction, dan risk acceptance; jangan biarkan sebagai gap implisit.

## SP-07 — Runtime/sqlite supply chain belum production-pinned

**Severity:** Medium  
**Kategori:** supply chain, reproducibility, migration/backup correctness

### Evidence

- `package.json` hanya membatasi Node `>=26.0.0 <27.0.0`; ini bukan exact pin runtime production (`package.json:21-23`).
- Dokumen backup menyatakan probe `sqlite.backup` pada Node lokal bukan pin runtime production dan bukan pembuktian concurrency/durability/packaging (`docs/design/backup-restore-operational-readiness.md:22`).
- Implementasi snapshot saat ini memakai `VACUUM INTO` (`src/backup/service.ts:89-93`), sedangkan dokumen mengarahkan Online Backup API/`sqlite.backup` sebagai kandidat utama yang masih harus dibuktikan (`docs/design/backup-restore-operational-readiness.md:86`, `docs/design/backup-restore-operational-readiness.md:100`).
- Arah packaging adalah installer Electron untuk Windows desktop, tetapi repo saat ini belum memiliki Electron runtime/installer production yang dapat diverifikasi (`docs/design/deployment-arsitektur.md:10`, `docs/design/deployment-arsitektur.md:81-88`).
- Positif: `npm audit --json` melaporkan 0 vulnerabilities pada 53 dependencies saat review.

### Attack/threat scenario konkret

Installer dihasilkan dari environment developer/CI berbeda yang kebetulan memakai Node patch/minor berbeda dalam range `<27`. Perbedaan behavior `node:sqlite`, ABI, backup/concurrency, migration, atau filesystem durability menyebabkan backup yang lulus di satu mesin gagal/berbeda di toko. Saat incident, owner tidak punya binary/version manifest yang dapat dipercaya untuk strict same-version restore.

Supply chain risk bukan berarti ada CVE saat ini; risk-nya adalah artifact production tidak reproducible/verifiable.

### Rekomendasi

1. Pin exact runtime version di installer/lock manifest, bukan range saja; simpan Node/Electron/SQLite behavior matrix per release.
2. Produksi installer harus reproducible atau minimal signed/hash-manifested, dengan installer versi sebelumnya disimpan untuk rollback/restore.
3. Putuskan dan buktikan `sqlite.backup` vs `VACUUM INTO` dengan concurrent-write, restart, overwrite, cancellation, filesystem full, dan durability tests.
4. Tambahkan dependency review cadence: `npm audit`, lockfile diff review, release-age policy, dan pemisahan dev-only tooling dari runtime artifact.

## SP-08 — Attachment media validation bukan full image validation/re-encode

**Severity:** Low  
**Kategori:** browser/parser attack surface, malicious upload

### Evidence

- Attachment dibatasi 2 MiB dan hanya menerima JPEG/PNG/WebP berdasarkan magic bytes, plus penolakan string `<script`, `<html`, `<?xml`, `%pdf` di prefix (`src/attachments/file-type.ts:3-24`).
- Bytes disimpan apa adanya; tidak ada full decode, metadata strip, atau re-encode.
- Serving sudah benar untuk XSS/content sniffing umum: MIME hasil deteksi, generated filename, `nosniff`, CSP `sandbox` (`src/server/attachment-routes.ts:50-52`).
- Path traversal/object-key escape sudah dimitigasi kuat (`src/attachments/storage.ts:78-113`).

### Attack/threat scenario konkret

Kasir/akun legitimate yang compromised mengunggah image polyglot atau file corrupt yang lolos magic bytes. Owner membuka bukti di browser admin. CSP sandbox dan MIME exact membuat script execution/content sniffing sangat sulit, tetapi malformed image tetap mencapai decoder browser. Bila browser/OS memiliki decoder n-day, ini menjadi attack surface client-side.

### Rekomendasi

1. Decode dan re-encode image pada ingestion memakai library decoder yang maintained, strip metadata EXIF, normalize format, lalu simpan hasil re-encode.
2. Bila re-encode terlalu mahal untuk V1, dokumenkan residual risk dan pastikan browser/Electron selalu updated.
3. Pertimbangkan isolasi rendering attachment pada origin/route sandbox terpisah di production shell.

## SP-09 — Baseline browser security headers belum lengkap untuk JSON/API shell

**Severity:** Low  
**Kategori:** defense in depth

### Evidence

- JSON response default hanya menetapkan `content-type`, `content-length`, dan `cache-control: no-store` (`src/server/router.ts:293-309`).
- Attachment bytes memang memiliki `x-content-type-options: nosniff` dan CSP sandbox (`src/server/attachment-routes.ts:50-52`), jadi gap utama bukan pada byte image.
- Tidak terlihat CSP/frame/referrer/permissions policy production untuk shell client atau API global di router yang direview.

### Attack/threat scenario konkret

Risiko langsung rendah karena response API adalah JSON dan client React tidak memakai HTML injection sinks. Namun saat packaging Electron/static shell/reverse proxy production, ketiadaan kontrak security headers membuat hardening bergantung pada default server/proxy yang belum ada. Bila nanti ada endpoint error HTML, embedded preview, atau third-party integration, baseline tidak otomatis ada.

### Rekomendasi

Tambahkan baseline defense-in-depth pada production shell/proxy atau API bila relevan: `x-content-type-options: nosniff`, `referrer-policy: no-referrer`, `frame-ancestors 'none'` atau CSP shell yang sesuai, `permissions-policy` minimal, dan CSP ketat untuk HTML client. Jangan menambahkan HSTS sebelum model TLS final.

## Penilaian threat model fisik toko Indonesia

### Device theft

Arsitektur menjawab sebagian: session token hash, device secret hash, scrypt verifier, revocation, auth-version invalidation, encrypted portable backup design, dan recovery owner lokal. Tetapi jawaban belum lengkap karena data live/snapshot plaintext berada di host tanpa enforcement disk encryption, PIN brute-force offline feasible, device secret browser mungkin ikut dicuri, dan re-enrollment after total device loss belum implementable. **Status: belum siap.**

### Hostile employee

Authorization matrix, permission default-deny, approval payload binding, audit append-only aplikasi, self-review attachment denial, location scoping, dan remote restriction adalah kontrol kuat terhadap employee yang hanya punya akses aplikasi. Risiko utama muncul bila employee punya akses OS/file system atau device unlocked: audit dapat dimanipulasi offline, plaintext snapshot dapat dicopy, dan file permission aplikasi tidak berlaku. **Status: cukup kuat untuk application-only insider; belum kuat untuk host-access insider.**

### USB backup theft

Desain portable backup terenkripsi menjawab pencurian USB **pada tingkat crypto envelope**; public-key-only registration menolak private key dan copy portable v2 mengharuskan encrypted package. Namun jawaban operasional belum lengkap karena backup production belum operabel/signing authenticity belum enforced, plaintext internal tetap ada di host, catalog trust owner-attested, dan media floor/offline copy belum terbukti. **Status: desain crypto baik, production readiness belum.**

## Catatan verifikasi supply chain

Command read-only yang dijalankan pada worktree ini:

```text
npm audit --json
```

Hasil ringkas:

```json
{
  "vulnerabilities": { "info": 0, "low": 0, "moderate": 0, "high": 0, "critical": 0, "total": 0 },
  "dependencies": { "prod": 4, "dev": 50, "optional": 29, "peer": 0, "peerOptional": 0, "total": 53 }
}
```

Ini hanya snapshot waktu dan bukan pengganti artifact pinning/release provenance. `npm audit` juga tidak menilai behavior native `node:sqlite`, installer signing, atau runtime drift.

## Kesimpulan

KasirSendiri sudah memiliki fondasi application security yang jauh lebih serius daripada POS lokal umum: session/token lifecycle, centralized authorization, approval anti-tamper, attachment handling, dan input validation terlihat dirancang dengan threat model yang jelas. Namun production-security posture **belum ready** karena control plane yang menentukan saat physical/insider/disaster incident belum selesai atau belum ditegakkan.

Rekomendasi go/no-go:

- **Pilot lokal single-device** dapat dipertimbangkan hanya sebagai pilot terbatas dengan owner-written risk acceptance, device encrypted, tidak ada remote plaintext exposure, dan backup/restore drill manual yang dibuktikan.
- **Production toko nyata/multi-user/remote owner access** harus menunggu SP-01, SP-02, dan SP-03 tertutup; SP-04–SP-07 minimal punya implemented mitigation atau explicit owner acceptance yang dapat diaudit.
