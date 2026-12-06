# Backup/Restore Operational Readiness KasirSendiri

Status: draft decision package dan runbook operasional, documentation-only

Tanggal evidence: 2026-12-06

Scope: backup/restore local-first production-grade untuk POS SQLite multi-lokasi. Dokumen ini bukan implementasi dan bukan klaim bahwa fitur backup/restore sudah ada. Ia mensintesis gap antara deployment, migration/cutover, anti-fraud, dan identity/audit tanpa menimpa dokumen sumber.

---

## 0. Ringkasan eksekutif

KasirSendiri dirancang local-first: kasir harus tetap berjualan tanpa internet, SQLite lokal menjadi system of record, dan owner mendapat visibilitas remote melalui overlay network. Deployment yang direkomendasikan adalah satu installation/database per jaringan fisik atau toko; cabang luar gedung adalah installation terpisah. V1 tidak melakukan sinkronisasi transaksi antar-toko.

Karena itu backup/restore bukan utilitas teknis biasa:

- backup yang salah berarti transaksi penjualan/payment/inventory movement yang sudah ada, serta domain piutang/jurnal akuntansi bila nanti diimplementasikan, tidak dapat dipulihkan saat corruption, device hilang, atau ransomware;
- restore yang salah dapat menghapus transaksi sah dan jejak fraud yang terjadi setelah backup;
- restore ke device/installation yang salah dapat membuat dua system of record atau memindahkan data toko ke perangkat tidak sah;
- restore juga mengembalikan credential verifier, permission, device enrollment, session state, policy, throttle, dan approval ke masa lalu, sehingga merupakan peristiwa keamanan;
- backup yang dicuri adalah insiden credential/data, bukan hanya kehilangan file.

Rekomendasi postur akhir:

1. Backup utama adalah **snapshot SQLite konsisten** melalui Online Backup API atau fallback terukur seperti `VACUUM INTO`, diverifikasi secara struktural/semantik, diberi authenticated manifest, dan disimpan minimal di dua failure domain. Ini arah desain deployment, tetapi **belum diimplementasikan**.
2. Restore adalah operasi owner-level/owner-approved yang teraudit, continuity-aware, dan default lokal/physical-access. Restore produksi bukan copy file di bawah aplikasi yang masih hidup; ia memerlukan shutdown, penutupan database handle, dan swap file terkendali.
3. Restore drill wajib: backup yang belum pernah diuji hanya membuktikan file pernah dibuat, bukan recoverability.
4. Audit append-only dalam satu database lokal tidak boleh disebut tamper-proof. Implementasi saat ini memiliki trigger anti-update/delete dan `payload_hash`; integrity gap detection/continuity report masih gap yang menurut rekomendasi dokumen ini harus menjadi gate pilot, sedangkan hash chaining/off-device audit copy adalah peningkatan berikutnya.
5. Rollback migration dan restore backup berbeda. Rollback migration mengembalikan system of record ke Ketoko dengan carry-back delta; restore backup mengembalikan satu installation KasirSendiri ke titik waktu sebelumnya.
6. Disaster recovery device hilang belum executable end-to-end bila tidak ada device enrolled active yang tersisa, karena recovery owner yang ada di lane evidence tidak membuat device enrollment/session. Keputusan break-glass device re-enrollment adalah blocker desain, bukan detail teknis kecil.

---

## 1. Evidence dan branch boundary

Branch evidence dapat bergerak. SHA berikut adalah pointer yang dicek pada 2026-12-06:

| Sumber evidence | SHA yang dicek | Yang dipakai di sini |
|---|---:|---|
| Branch kerja ini sebelum dokumen dibuat, `docs/operations-readiness` | `944d2e2ceed9ab752eec198985a21c150f02ca91` | tree implementasi dasar, schema, permission registry, audit writer, spec/adrs yang tersedia |
| `docs/deployment-architecture` | `68eff4f5936d1b5c81f98ba07e602e05d14595d6` | packaging, pipeline update/migration, desain backup SQLite, retensi awal, remote access, model multi-location |
| `docs/migration-cutover-plan` | `9b371a3c63c872a1a4c8d81bedcd5fc8c8453a0b` | freeze window, backup/baseline pre-import, dry-run, sign-off, rollback Zona A/B/C, carry-back delta |
| `docs/anti-fraud-threat-model` | `300a54b6ec15d45e2651c9ed343d301775c96d83` | AC-12, D15/D16, backup/restore sebagai operasi sensitif, audit sebagai aset independen |
| `feat/identity-access-implementation` | `b503f0498a59ad09e9320d2a0a3c150048ded377` | dua commit client/accessibility/review fixes di atas `944d2e2`; tidak ada capability backup/restore tambahan |
| `feat/identity-recovery-task14` | `e41b96615aed3a971e16c901b1966462d9a3df15` | implementasi/recovery posture owner break-glass lokal; empat commit di atas base bersama `944d2e2`, divergen dari tip identity implementation |
| `docs/specs/2026-12-03-identity-access.md` di tree kerja | bagian dari `944d2e2` | identity/device/session contract, audit security trail, emergency recovery lokal, status hash chaining sebagai peningkatan |
| ADR 0002, 0007, 0008, 0009 | bagian dari `944d2e2` | inventory movement/reversal-only, visibilitas di atas pembatasan, produk generik, remote visibility |

Batas branch penting:

- `944d2e2` adalah merge-base bersama. `feat/identity-access-implementation` tip `b503f04` berisi dua commit client/tests di satu garis, sedangkan `feat/identity-recovery-task14` tip `e41b966` berisi empat commit recovery di garis lain.
- Tidak ada branch evidence yang dicek yang memuat sekaligus dua fix implementation tip dan recovery implementation. Integrasi keduanya memerlukan merge/rebase nyata plus verifikasi ulang; dokumen ini tidak menganggap integrasi itu sudah terjadi.
- Recovery CLI/runbook **tidak ada** di tree `944d2e2` yang menjadi dasar lane dokumentasi ini.
- Dokumen sumber deployment/migration/anti-fraud tetap evidence utama. Dokumen ini tidak menduplikat detailnya; konflik harus dibawa ke owner gate.

---

## 2. Model operasional local-first multi-lokasi

Asumsi yang mengikat:

1. Satu installation adalah satu system of record SQLite untuk satu jaringan fisik/lokasi operasional.
2. Gudang/location dalam LAN yang sama dapat berada dalam satu installation.
3. Cabang luar gedung adalah installation terpisah agar tetap dapat berjualan saat internet/overlay putus.
4. Tidak ada sinkronisasi transaksi antar-installation pada V1; owner berpindah dashboard per toko melalui overlay private network.
5. Copy/merge file database bukan mekanisme sync yang sah.
6. Masa depan boleh memiliki hub read-only/aggregator untuk reporting atau metadata backup, tetapi hub itu bukan sumber kebenaran transaksi dan tidak boleh membuat POS bergantung pada cloud.

Akibatnya backup boundary bersifat **per installation**. Tidak ada satu backup global yang mewakili semua toko. RPO/RTO, restore drill, wrong-device guard, dan continuity harus dinilai per installation.

Istilah:

- **RPO:** berapa banyak transaksi maksimal yang boleh hilang.
- **RTO:** berapa lama operasional boleh berhenti/terdegradasi.
- **Continuity:** kemampuan menjelaskan urutan sebelum/sesudah restore, termasuk transaksi yang hilang karena rollback waktu.
- **Restore incarnation/generation:** identitas generasi operasional setelah restore. Konsep ini dibutuhkan untuk membedakan histori sebelum/sesudah restore dan mencegah evidence/replay tercampur; belum ada implementasi.

---

## 3. Taksonomi yang tidak boleh dicampur

| Bentuk | Definisi | Cocok untuk | Tidak cocok untuk | Status saat ini |
|---|---|---|---|---|
| File-level copy mentah | Menyalin file database dan sidecar journal/WAL dari filesystem | forensic capture setelah aplikasi/proses benar-benar berhenti dan semua file terkait ikut diamankan | backup rutin saat POS hidup; copy setengah jalan dapat corrupt atau kehilangan state | tidak ada fitur; deployment melarangnya sebagai backup rutin |
| Logical export | export data bisnis/audit dalam CSV/JSON/format portabel per domain | arsip, migrasi, investigasi, rekonsiliasi, pertukaran data terbatas | disaster recovery penuh karena tidak menjamin seluruh internal state konsisten | `audit.export` aktif; export database/penuh belum ada |
| Operational snapshot | snapshot SQLite konsisten melalui Online Backup API/`VACUUM INTO`, dengan verification dan manifest | backup rutin, pre-update, pre-migration, pre-restore, disaster recovery satu installation | sync antar-toko atau rollback selektif satu dokumen | desain saja; belum ada service/scheduler/manifest |
| Restore drill | latihan membuka/merestore backup ke file sementara/environment non-produksi dan memverifikasi hasil | membuktikan recoverability dan mengukur RTO | menjalankan produksi langsung dari backup tanpa continuity control | belum ada fitur/runbook terimplementasi |
| Disaster recovery | proses end-to-end memulihkan layanan setelah device rusak/hilang/ransomware/corruption, termasuk hardware, install ulang, credential, device enrollment, overlay, printer, data, continuity, dan decommission copy lama | insiden besar | koreksi satu transaksi; itu harus reversal/correction bisnis | belum ada prosedur produk; sebagian tidak executable sampai gap device re-enrollment diputuskan |

Restore backup bukan cara membatalkan satu transaksi. Pembatalan/koreksi transaksi mengikuti invariant reversal-only ADR 0002 untuk inventory movement dan kontrol anti-fraud. Restore adalah rollback waktu seluruh installation.

### File database dan journal SQLite

Fakta implementasi `944d2e2`/`b503f04`:

- schema version aplikasi adalah `6` melalui `PRAGMA user_version`;
- startup/migration menyetel `PRAGMA busy_timeout` dan foreign keys, tetapi **tidak menyetel** `journal_mode`, `synchronous`, atau checkpoint policy;
- karena journal mode tidak dipaksakan aplikasi, dokumen tidak boleh menganggap database selalu WAL. Database baru SQLite umumnya memakai rollback-journal mode kecuali diubah; database existing bisa saja sudah diubah ke WAL di luar aplikasi.

Konsekuensi runbook:

1. Dalam rollback-journal mode, forensic file set dapat mencakup `database` plus `database-journal` bila ada.
2. Dalam WAL mode, forensic file set dapat mencakup `database`, `database-wal`, dan `database-shm` bila ada.
3. Nama/path exact mengikuti file database deployment. Operator tidak boleh meng-copy hanya file utama lalu menganggap sidecar tidak penting.
4. File-level forensic copy hanya sah setelah server/Electron/backend/updater/proses maintenance berhenti dan tidak ada process yang memegang database.
5. Owner/implementer harus memutuskan journal mode, synchronous level, dan checkpoint behavior sebelum klaim durability/backup production-grade.

---

## 4. Inventaris data dan security state yang ikut rollback

### Data bisnis yang ada pada schema saat ini

Schema `944d2e2` memuat antara lain:

- `locations`, `items`;
- `movements` dan `posting_requests` dengan idempotency key;
- `banks`, `payment_channels`, `cash_sessions`, `sale_documents`, `payment_allocations`;
- tabel identity/approval/audit yang dirinci di bawah.

`posting_requests` ikut rollback saat restore. Artinya bukti idempotency untuk transaksi yang terjadi setelah backup time dapat hilang; retry/manual replay dapat double-post bila tidak ada registry continuity/replay baru.

### Domain bisnis spec-only atau belum ada

Jangan membaca dokumen ini seolah domain berikut sudah ada di database produksi saat ini:

- customer/credit/piutang pelanggan;
- hutang supplier, deposit, dan domain accounting-core penuh;
- chart of accounts dan financial journal;
- attachment bukti pembayaran;
- agregasi multi-toko.

Spec/ADR untuk sebagian domain tersebut ada, tetapi tabel produksinya belum ada pada schema yang dicek. Threat model dan runbook di dokumen ini menyebutnya sebagai scope masa depan yang harus ikut masuk desain backup begitu tabelnya ada, bukan sebagai fakta implementasi hari ini.

### Security state yang ikut rollback

Restore database penuh mengembalikan atau menghapus state security berikut:

| Area | Tabel/state | Risiko rollback |
|---|---|---|
| user/credential | `auth_users.password_verifier`, `pin_verifier`, `pin_enabled`, `must_change_password`, `auth_version`, status user | user disabled aktif lagi; credential lama valid lagi; PIN/password lama kembali; auth version mundur |
| role/permission/scope | roles, role permissions, user overrides, location scopes | permission lama berlaku lagi; perubahan kontrol hilang |
| device | `auth_devices` status/secret hash/revocation | device revoked tampak active lagi; device yang hilang tetap dipercaya |
| enrollment | `auth_device_enrollments` code hash/salt/expiry/used state | kode lama dapat tampak belum dipakai; numeric code rentan offline brute force bila backup bocor |
| session | `auth_sessions` token/CSRF hash, expiry, revocation, credential kind | session lama tampak valid; revocation terbaru hilang |
| config/policy | `auth_config`, `auth_policy_rules` | kebijakan password/session/approval mundur |
| throttle/lockout | `auth_login_throttle` | bukti brute force/lockout hilang atau mundur |
| approvals | `approvals` status, code hash/salt, wrong attempts, consume idempotency | approval pending/consumed kembali ke state lama; kode numerik rentan brute force; exactly-once evidence hilang |
| audit | `audit_events` | audit setelah backup time hilang dari database hasil restore |

Karena itu restore tidak boleh hanya “mengganti data”. Ia harus punya security reconciliation posture eksplisit.

---

## 5. Kebutuhan production-grade minimum

Sebelum production-grade, sistem/runbook harus menjawab:

1. **Apa yang dibackup:** database SQLite, konfigurasi installation relevan, dan attachment eksternal bila nanti attachment tidak disimpan dalam database.
2. **Kapan:** jadwal rutin, sebelum update, sebelum migration/cutover, sebelum restore, dan sebelum maintenance berisiko.
3. **Bagaimana konsisten:** memakai mekanisme SQLite yang transaksional, bukan copy file mentah saat database aktif.
4. **Bagaimana valid secara struktural:** verifikasi authenticated manifest/hash terlebih dahulu, copy artifact ke scratch, buka copy read-only/immutable, jalankan `PRAGMA integrity_check` dan `PRAGMA foreign_key_check`, lalu smoke query count/invariant pada tabel kritis. Canonical backup tidak boleh dimutasi oleh verification.
5. **Bagaimana valid secara semantik:** sampel count/total bisnis, schema version, installation identity, dan inkonsistensi domain yang dapat dicek. Database jahat tetapi structurally valid dapat lolos `integrity_check`; itu bukan bukti kebenaran bisnis.
6. **Bagaimana authenticity/provenance dibuktikan:** manifest harus diautentikasi dengan HMAC/signature yang key-nya terpisah atau dicatat di trusted external/off-device registry. Plain hash hanya membantu mendeteksi corruption/accidental mismatch bila hash-nya independen; hash biasa tidak membuktikan backup belum dimanipulasi karena attacker dapat menghitung ulang hash dan mengubah sidecar manifest.
7. **Di mana:** minimal dua failure domain, misalnya disk internal PC plus USB/NAS; copy ransomware-resilient/offline/immutable/versioned bila memungkinkan; offsite encrypted untuk disaster fisik.
8. **Siapa boleh:** capability matrix eksplisit; restore owner-level/owner-approved dan tidak ada route teknis di luar registry. Automatic scheduler memerlukan system/service actor attribution yang jelas.
9. **Bagaimana backup tidak bocor:** proteksi filesystem, enkripsi portable/offsite, recovery key terpisah, export permission-gated.
10. **Bagaimana restore terlihat:** pre-restore evidence, post-restore marker, actor/device/reason, backup id/umur/hash/authenticity status, restore incarnation, status continuity. Registry di database yang sama ikut rollback, jadi evidence penting harus punya copy external/off-device.
11. **Apa efek pada session/credential/device/security state:** posture eksplisit, minimal force re-login, invalidation kode aktif, dan reconciliation device/permission/approval/throttle.
12. **Bagaimana toko tetap berjualan:** mode manual/degraded yang diputuskan owner dan replay yang tidak menyebabkan double posting.
13. **Bagaimana installation tidak tertukar:** manifest berisi installation/location/app/schema/backup identity; mismatch ditolak default.
14. **Bagaimana copy lama dinonaktifkan:** activation/decommission gate untuk mencegah split-brain; V1 tidak dapat menegakkan eksklusivitas system of record secara teknis.
15. **Kapan backup dihapus:** retensi serta legal/investigation hold eksplisit; snapshot pre-update/pre-cutover tidak ikut rotasi biasa.
16. **Binary apa yang kompatibel:** installer lama dan migration path harus tersedia; backup tidak berguna bila tidak ada binary yang dapat membukanya dengan aman.

---

## 6. Threat model backup/restore

### 6.1 Corruption database atau storage

Skenario: power loss, disk/USB rusak, filesystem error, migration sukses secara teknis tetapi salah secara logika, atau backup ikut menyalin corruption lama.

Kontrol: snapshot pre-update/pre-migration terverifikasi; integrity check structural; smoke/semantic check setelah restore; stop-the-line saat corruption dicurigai; retensi mingguan/bulanan dan drill sampel. Residual risk: corruption semantik lama dapat tetap tidak terlihat sampai drill/investigasi.

### 6.2 Ransomware atau accidental overwrite

Skenario: PC terenkripsi ransomware, USB yang selalu tercolok ikut terenkripsi, attacker menghapus versi backup, atau operator menimpa backup yang benar.

Kontrol: dua failure domain; copy tidak selalu writable; immutable/versioned copy bila tersedia; offsite independent untuk disaster fisik; file backup immutable per timestamp/id; status gagal terlihat kasir/owner.

Batas penting: enkripsi backup **tidak** mencegah ransomware menghapus/menimpa/mengenkripsi ulang file backup. Enkripsi melindungi confidentiality bila file dicuri. Availability memerlukan copy offline/immutable/versioned; disaster fisik memerlukan copy di failure domain/offsite yang berbeda.

Residual risk: attacker admin OS dapat menghapus media writable; aplikasi POS tidak dapat menyelesaikan compromise OS hanya di layer aplikasi.

### 6.3 Malicious restore untuk menghapus jejak

Ini AC-12 threat model. Aktor merestore backup sebelum fraud sehingga transaksi/audit setelahnya hilang dari system of record.

Kontrol yang dibutuhkan:

- restore permission tertinggi dan remote-restricted;
- warning berlapis, umur backup/dampak terlihat, reason wajib;
- evidence pre-restore dan post-restore marker;
- snapshot pre-restore otomatis bila database masih dapat dibaca;
- continuity/sequence/gap report;
- alert owner;
- backup registry/manifest berisi id, waktu, actor/system attribution, lokasi logical, ukuran, hash, dan authentication/provenance metadata;
- copy registry/evidence penting di luar database utama.

Batas: `PRAGMA integrity_check` tidak mendeteksi database yang semantically malicious tetapi structurally valid. Plain hash/sidecar manifest tidak membuktikan authenticity bila attacker dapat mengubah keduanya. Registry dalam SQLite yang sama ikut rollback saat restore. Karena itu production-grade memerlukan authenticated manifest atau trusted external/off-device registry.

Residual risk: aktor dengan kontrol OS penuh dapat mengganti database di luar aplikasi.

### 6.4 Wrong-device, wrong-installation, dan split-brain

Skenario:

- backup Toko A direstore ke Toko B;
- backup lama dipakai di PC pengganti tanpa memahami umurnya;
- copy pengganti diaktifkan sementara device lama sebenarnya masih hidup atau muncul kembali;
- dua copy dengan installation identity sama sama-sama menerima transaksi.

Kontrol: manifest berisi installation id, store/location identity, app version, schema version, backup id, timestamp, hash/authentication metadata, dan restore incarnation; mismatch ditolak default; lintas installation hanya owner-approved exception; clone/provisioning sah harus menjadi flow terpisah.

Batas yang harus diakui: force re-login/revocation yang dilakukan di dalam copy hasil restore tidak memengaruhi copy original yang masih hidup. Karena V1 tidak punya sync/merge, split-brain tidak dapat diselesaikan teknis oleh POS. Control utama adalah activation/decommission operasional: original harus diisolasi, reimaged, decommissioned, atau dinyatakan hilang sebelum replacement menjadi system of record. Bila status original tidak pasti, owner harus menulis acceptance risiko dan semua transaksi pada copy yang salah direkonsiliasi manual sebagai insiden bisnis.

### 6.5 Rollback audit, journal, approval, atau ledger

Skenario: restore ke titik sebelum reversal/approval/posting terjadi. Secara database histori berubah, padahal secara bisnis transaksi sudah terjadi.

Kontrol: restore tidak boleh menjadi mekanisme edit/hapus; sistem masuk mode continuity/investigation sampai owner sign-off; transaksi yang terbukti terjadi setelah backup time direplay sebagai dokumen baru/penyesuaian teraudit, bukan dipretendkan sebagai histori lama. Audit off-device/hash-chain replication masa depan mengurangi risiko, tetapi belum boleh diklaim ada.

Catatan domain: inventory movement/payment/cash session adalah data yang ada saat ini. Financial journal, piutang/hutang, deposit, dan accounting-core belum ada pada schema yang dicek; begitu diimplementasikan, rollback semantics domain tersebut wajib masuk threat model yang sama.

### 6.6 Credential, session, device, dan permission implications

Restore mengembalikan state identity masa lalu seperti pada inventaris section 4: user disabled dapat aktif lagi, permission lama berlaku lagi, credential lama valid lagi, device revoked dapat tampak active, session lama mungkin tampak valid, throttle/lockout hilang, enrollment/approval code state mundur, dan approval pending/consumed dapat kembali ke state lama.

Kontrol minimum target:

1. Session aktif dalam database hasil restore tidak boleh otomatis dipercaya; default force re-login sebelum operasional dibuka.
2. Device yang hilang/dicurigai harus direvoke/re-enrolled sesuai risk posture.
3. Enrollment code yang masih aktif/belum dipakai harus diinvalidate default; kode baru diterbitkan melalui flow normal.
4. Approval pending dan approval code aktif tidak boleh otomatis dipercaya; default invalidate/reissue dengan audit.
5. Bukti throttle/lockout tidak boleh dihapus diam-diam. Bila pre-restore evidence tersedia, perbedaan harus masuk security reconciliation report; exact merge technique adalah gap implementasi.
6. Password/PIN/session token tidak pernah masuk audit/manifest; hanya fakta status/hash teknis yang diperlukan.
7. Restore harus memiliki restore incarnation/epoch atau mekanisme setara agar session/replay/audit continuity tidak bercampur dengan incarnation sebelumnya.
8. Recovery lokal mengikuti invariant identity: physical/local access policy, forensik jelas, tidak menghapus audit/jurnal/dokumen bisnis, tanpa master password/backdoor.

Evidence `feat/identity-recovery-task14` sudah berisi CLI `recovery:owner` interactive TTY dan runbook owner recovery, tetapi integration ke branch kerja/main serta relasinya dengan restore backup masih harus diputuskan. CLI menolak non-interactive shell, tetapi software tidak dapat membuktikan physical presence; frasa konfirmasi bukan credential; recovery tidak membuat device enrollment/session otomatis; recovery tidak membersihkan throttle/lockout; attacker dengan kontrol OS/database tetap berada di luar kontrol aplikasi. Recovery akun tidak sama dengan restore database.

### 6.7 Pencurian backup atau media backup

Backup SQLite penuh memuat data komersial dan security-sensitive state, termasuk `password_verifier`/`pin_verifier`, device `secret_hash`, session token/CSRF hashes, enrollment code hashes, approval code hashes, permission/scope, audit, dan data bisnis. Hash tidak berarti aman dari offline attack; PIN/password manusia dan kode numerik enrollment/approval terutama rentan brute force bila attacker punya waktu.

Kontrol: filesystem permission, encryption portable/offsite, recovery key terpisah, retensi, permission/audit untuk export/backup, media inventory, dan incident response.

Kehilangan media/backup harus diperlakukan sebagai security incident. Response minimum bila backup unencrypted atau key/ciphertext exposure diragukan:

1. identifikasi backup id/time/scope/media dan apakah ciphertext/key ikut bocor;
2. revoke session aktif;
3. rotate password dan PIN user yang mungkin terdampak;
4. invalidate active enrollment dan approval codes;
5. re-enroll device yang dicurigai;
6. review audit sebelum/sesudah kejadian;
7. simpan incident record dan keputusan owner.

Bila ciphertext memakai enkripsi kuat dan key terbukti tidak bocor, owner dapat memutuskan rotasi bertingkat, tetapi keputusan itu harus eksplisit dan terdokumentasi.

### 6.8 Replay dan double counting setelah restore

Skenario: transaksi terjadi setelah backup time, lalu database direstore. Bukti `posting_requests`/idempotency hilang. Operator memasukkan ulang transaksi manual sementara retry/automation atau evidence eksternal memasukkan transaksi yang sama lagi.

Kontrol: continuity mode, authoritative evidence order, replay registry, correlation ke restore incarnation/lost window, original document references, dan larangan auto-replay sebelum owner review. Tanpa kontrol ini, recovery dapat “berhasil” secara teknis tetapi merusak ledger bisnis.

### 6.9 OS/admin boundary

Aktor dengan kontrol penuh OS/database dapat menyalin, mengubah, atau mengganti file SQLite di luar aplikasi; menghapus backup writable; atau memodifikasi sidecar manifest. POS dapat membuat perilaku tersebut lebih sulit dan lebih terlihat, tetapi tidak dapat membuktikan integritas mesin yang sudah dikendalikan attacker. Kontrol OS hardening, physical access, media custody, dan off-device evidence tetap bagian operational readiness.

---

## 7. Relasi dengan kontrol lain

### 7.1 Identity, session, device, dan audit

Fakta implementasi pada evidence yang dicek:

- schema memiliki `auth_users`, role/permission override, `auth_devices`, `auth_device_enrollments`, `auth_sessions`, `auth_config`, `auth_login_throttle`, policy rules, approvals, dan `audit_events`;
- `audit_events` menolak UPDATE/DELETE melalui trigger dan menyimpan `payload_hash` untuk payload before/after yang tersimpan;
- audit writer mendeteksi clock rollback berdasarkan `MAX(occurred_at)` dan dapat menulis `security.clock_rollback_detected`;
- `audit.read` dan `audit.export` aktif serta remote-restricted;
- `backup.create` dan `backup.restore` ada di permission registry tetapi berstatus `reserved-future`; tidak ada route/service backup/restore nyata;
- tidak ada permission key untuk download/export backup bytes, verification, drill, retention/hold, atau approval-decision khusus restore;
- `remote.admin` adalah permission aktif tersendiri; banyak permission administratif sensitif remote-restricted.

Implikasi: backup/restore harus memakai actor/device/session contract server-side yang sama. Audit dalam database yang sama akan ikut rollback saat restore, sehingga continuity memerlukan evidence pre-restore/off-device. Hash chaining belum fakta implementasi; spec identity menyebutnya peningkatan yang diinginkan, bukan klaim V1. Ada tension evidence yang harus diputuskan owner: D16 merekomendasikan append-only + owner break-glass + integrity gap detection untuk V1, tetapi matriks kontrol menempatkan integrity gap report dan restore continuity report pada kolom V1.5. Dokumen ini tidak menyembunyikan tension itu; postur stricter continuity-before-pilot di G9 adalah rekomendasi decision package ini, bukan settled evidence.

### 7.2 Migration/cutover

Migration plan menetapkan produksi hanya menerima import final setelah freeze dan setelah backup/baseline awal dibuat. Baseline pre-import adalah restore point cutover dan harus dilindungi dari rotasi. Namun rollback migration Zona C bukan restore file: ia adalah proses bisnis membawa delta transaksi kembali ke Ketoko atau memutuskan cut-off baru/fix-forward. Restore backup KasirSendiri tidak menyelesaikan dual system of record bila Ketoko masih menerima input.

### 7.3 Deployment dan remote access

Deployment mengarahkan backup pre-update/pre-migration sebagai bagian update aman; rollback aplikasi paling terpercaya adalah binary lama + snapshot pre-upgrade. Deployment merekomendasikan minimal satu installer versi sebelumnya disimpan lokal untuk rollback, tetapi keputusan final tetap owner gate.

Remote access NetBird/Cloudflare hanya lapisan network dan tidak menggantikan authorization aplikasi. Backup/restore tidak boleh bergantung pada internet/overlay. Owner boleh memantau status remote, tetapi postur default dokumen ini adalah restore produksi lokal/physical. Jika owner kelak mengizinkan remote restore, itu harus menjadi exception eksplisit owner-approved yang memakai permission remote-restricted, bukan default V1.

### 7.4 Anti-fraud

Backup/restore harus masuk coverage permission 100%, enforcement server-side, approval/owner gate, reversal-only correction, continuity reporting, dan investigation-first. Restore selektif untuk menutupi fraud harus dianggap abuse case utama, bukan edge case teknis.

---

## 8. Status fakta

### Sudah implemented — dengan commit boundary eksplisit

| Area | Fakta singkat | Commit boundary |
|---|---|---|
| Identity/credential/session | user, credential hash/verifier, session, device enrollment/status/revocation, session expiry/revocation, auth version, login throttling | ada pada tree `944d2e2` dan tetap ada pada implementation tip `b503f04` |
| Permission registry | permission keys, effective access server-side, route permission coverage, remote-restricted flags | ada pada `944d2e2`/`b503f04` |
| Audit dasar | append-only triggers, actor/session/device/location context, outcome, redacted before/after JSON, payload hash, approval/correlation/network context, audit read/export permission | ada pada `944d2e2`/`b503f04` |
| Approval | approval object persisted, payload hash, state machine, consume exactly-once dalam alur yang sudah diretrofit | ada pada `944d2e2`/`b503f04` |
| Cash/payment/inventory movement | cash session, payment allocation, sale documents, locations/items/movements menjadi bagian data operasional yang harus konsisten dalam backup/restore | ada pada `944d2e2`/`b503f04` |
| Owner recovery break-glass | `scripts/recover-owner.ts`, interactive TTY CLI dengan operational local-presence policy, forensic audit `auth.recovery.executed`, tests, dan runbook recovery | ada di `feat/identity-recovery-task14` `e41b966`; **belum ada** di tree `944d2e2` lane ini |

### Spec/reserved-future, belum capability produk

| Area | Status |
|---|---|
| `backup.create`/`backup.restore` | keys ada sebagai `reserved-future`; belum ada route/service nyata |
| Backup/restore markers | disebut spec/threat model; belum ada pipeline produk |
| Integrity gap detection/continuity report | D16 mendukung integrity-gap detection untuk V1, tetapi matrix threat model menempatkan integrity gap/restore continuity report di V1.5; dokumen ini merekomendasikan owner memilih postur continuity-before-pilot; belum diimplementasikan |
| Hash chaining/off-device audit replication | disebut sebagai peningkatan; belum diimplementasikan |
| Emergency recovery lokal | invariant disetujui; implementasi+runbook ada di lane evidence `e41b966`, tetapi belum terintegrasi ke tree lane ini dan belum disambungkan dengan disaster recovery backup/restore |
| Backup otomatis deployment | desain arsitektur ada; scheduler/service/UI belum ada |
| Accounting-core, customer/credit, piutang/hutang, deposit, financial journal | spec/dokumen terkait ada atau sedang direncanakan di lane lain, tetapi tabel produksi belum ada pada schema yang dicek |
| Attachment bukti pembayaran | decision dan storage model belum final; belum ada pada schema yang dicek |

### Belum ada dan tidak boleh diklaim ada

- service snapshot Online Backup API/`VACUUM INTO` yang terintegrasi;
- keputusan/implementasi journal mode, synchronous level, dan checkpoint behavior;
- backup manifest authenticated/registry berisi installation id, schema/app version, hash/authentication metadata, ukuran, actor/system attribution, lokasi logical;
- enkripsi backup, recovery-key handling, integrasi rclone/offsite;
- system/service actor attribution untuk backup otomatis;
- permission/capability matrix lengkap untuk create/list/download/export/verify/restore/retention/hold/drill;
- restore staging, shutdown orchestration, database-handle closure, atomic file replacement, wrong-installation guard;
- restore incarnation/generation dan split-brain activation/decommission control;
- pre-restore snapshot otomatis, continuity/sequence/gap report, replay registry, anti-double-counting controls;
- session/device/credential/security-state reconciliation setelah restore;
- break-glass device re-enrollment untuk kasus tidak ada device enrolled active;
- restore drill otomatis/terjadwal atau environment non-produksi bawaan;
- UI status backup/restore;
- retention enforcement dan perlindungan backup pre-update/pre-cutover;
- central backup inventory/metadata aggregation multi-toko; ini optional future capability dan berbeda dari sync transaksi.

---

## 9. Owner decision gates exact

### G1 — RPO per installation

**Pertanyaan exact:** Berapa kehilangan transaksi maksimal yang dapat diterima per toko: 60 menit, 30 menit, 15 menit, atau target lain?

**Rekomendasi default:** 60 menit untuk V1 awal, dengan desain scheduler yang dapat diturunkan ke 15 menit bila media/hardware terbukti mampu.

| Opsi | Konsekuensi |
|---|---|
| 60 menit | paling murah/realistis; maksimal satu jam transaksi hilang |
| 30/15 menit | RPO lebih baik; media harus selalu tersedia dan monitoring lebih ketat |
| mendekati nol | bukan janji V1 realistis; butuh replication/event shipping/off-device copy |

### G2 — Media backup minimum

**Pertanyaan exact:** Standar toko pertama adalah USB khusus, NAS/PC kedua, atau keduanya?

**Default:** disk internal + USB khusus; NAS/PC kedua direkomendasikan bila tersedia. Copy ransomware-resilient/offline/immutable/versioned menjadi kebutuhan production, bukan sekadar “media kedua”.

| Opsi | Konsekuensi |
|---|---|
| internal + USB | murah/sederhana; USB bisa hilang/rusak/terkena ransomware bila selalu writable |
| internal + NAS/PC kedua | lebih nyaman; butuh setup/hardening jaringan dan akses write yang dibatasi |
| keduanya | paling resilient lokal; sedikit lebih kompleks |
| hanya internal | ditolak untuk production |

### G3 — Enkripsi backup dan offsite

**Pertanyaan exact:** Apakah backup lokal portabel (USB/NAS) wajib encrypted at rest, apakah offsite encrypted wajib untuk go-live nyata atau opsional setelah pilot, dan provider apa yang owner sudah miliki?

**Default:** copy portabel/offsite harus client-side encrypted atau setara sebelum production. Offsite sendiri opsional untuk menjalankan POS tetapi sangat dianjurkan untuk disaster recovery; bila dipakai, wajib encrypted. Copy kerja internal yang belum meninggalkan mesin boleh plaintext hanya bila berada di folder terproteksi OS dan threat model physical access diterima owner. Fitur inti POS tidak boleh bergantung pada cloud.

| Opsi | Confidentiality | Availability/disaster | Konsekuensi operasional |
|---|---|---|---|
| encrypted portable/offsite + versioning/offline copy | kuat bila key aman | baik hanya bila copy independent/versioned/offline juga ada | menambah key management |
| encrypted portable/offsite tanpa versioning/offline copy | kuat bila key aman | ransomware masih dapat menghapus/menimpa file; disaster toko masih dapat menghapus copy lokal | enkripsi saja tidak cukup |
| unencrypted portable/offsite | lemah; media/akun bocor berarti database penuh bocor | tidak otomatis lebih baik | tidak direkomendasikan |
| hanya plaintext internal terproteksi | bergantung OS/physical access | tidak ada disaster protection | hanya copy kerja sementara, bukan satu-satunya backup |
| tidak ada offsite | tidak berdampak langsung pada confidentiality | disaster fisik dapat menghapus semua copy lokal | POS tetap jalan; DR lemah |

### G4 — Recovery key

**Pertanyaan exact:** Siapa memegang recovery key/password backup, dalam bentuk apa, dan berapa copy?

**Default:** owner memegang minimal dua copy terpisah; key tidak disimpan di database, folder backup, atau akun kasir.

| Opsi | Konsekuensi |
|---|---|
| owner-only dua copy | paling aman terhadap insider; disiplin owner kritis |
| owner + trusted admin | recovery lebih mudah; memperluas akses data penuh |
| key hilang | backup terenkripsi tidak dapat dipulihkan |

### G5 — Capability create/read/export/verify/restore/hold

**Pertanyaan exact:** Untuk setiap capability backup, siapa actor yang sah: create otomatis/manual, read metadata, download/export backup bytes, verify, drill, restore produksi, retention/investigation hold? Apakah drill memakai sealed black-box verifier atau permission setara export? Apakah restore owner-only atau admin boleh restore dengan approval owner? Apakah remote restore dilarang untuk V1?

**Default:**

| Capability | Default actor | Catatan |
|---|---|---|
| create otomatis | system scheduler/service | harus ada audit attribution system/service; tidak boleh tampak sebagai user palsu |
| create manual | owner/admin berpermission | setara membuat copy penuh data |
| read/list metadata backup | owner/admin berpermission | metadata masih sensitif tetapi tidak sama dengan bytes |
| download/export backup bytes | owner atau owner-approved | exposure hampir setara membawa database keluar; harus remote-restricted dan teraudit |
| verify/restore drill | owner atau owner-approved admin | drill penuh dapat mengekspos backup bytes setara export; admin hanya boleh memakai sealed black-box verifier yang menolak shell/copy/query bebas dan hanya mengembalikan hasil |
| restore produksi | owner-only atau owner-approved admin | remote default ditolak; exception harus eksplisit owner-approved |
| retention/investigation hold | owner atau owner-approved | hold memengaruhi evidence dan privacy |

Registry saat ini hanya memiliki `backup.create` dan `backup.restore` reserved-future. Nama permission tambahan seperti `backup.read`, `backup.export`, `backup.verify`, `backup.drill`, `backup.retention_hold`, serta action/approval key seperti `approval.decide.backup.restore` adalah **kebutuhan desain**, bukan fakta implementasi. Exact naming harus diputuskan saat spec implementasi.

| Opsi restore | Konsekuensi |
|---|---|
| owner-only restore | paling aman; owner bottleneck |
| owner-approved admin restore | lebih operasional; butuh approval object/audit kuat |
| admin bebas restore | ditolak karena admin actor berisiko tinggi |

### G6 — Session/credential/security state setelah restore

**Pertanyaan exact:** Apakah semua session dipaksa logout, enrollment/approval code aktif diinvalidate, throttle/lockout direkonsiliasi, dan device/user direvalidasi setelah restore? Kapan PIN/password wajib dirotasi?

**Default:** force re-login semua user; invalidate enrollment/approval code aktif; device enrollment dipertahankan hanya bila device masih dikenal dan tidak dicurigai; approval pending tidak otomatis dipercaya; backup theft memicu rotasi credential sesuai incident response.

| Opsi | Konsekuensi |
|---|---|
| force re-login semua | friction kecil; menutup session rollback |
| restore session apa adanya | nyaman tetapi berbahaya |
| revoke/re-enroll semua device | paling aman setelah device hilang/ransomware; paling berat operasional |
| invalidate semua active codes | menghilangkan replay code state lama; pending approval harus diterbitkan ulang |
| pertahankan codes apa adanya | nyaman tetapi berisiko brute force/replay |

### G7 — Wrong-installation restore dan clone/provisioning

**Pertanyaan exact:** Apakah backup installation A boleh direstore ke installation B sebagai clone/provisioning?

**Default:** restore operasional menolak mismatch; clone/provisioning hanya flow terpisah owner-approved yang mengubah installation/device identity dengan jelas dan tidak boleh berjalan bersamaan sebagai system of record.

| Opsi | Konsekuensi |
|---|---|
| tolak default + exception terpisah | mencegah split-brain; butuh desain provisioning bila dibutuhkan |
| selalu boleh dengan warning | fleksibel tetapi sangat berisiko |
| selalu tolak | paling ketat; menyulitkan replacement/bootstrap sah |

### G8 — Break-glass device re-enrollment

**Pertanyaan exact:** Bila device hilang/ransomware dan tidak ada device enrolled active yang tersisa, apa jalur sah untuk owner masuk kembali: pre-provisioned recovery device, break-glass device enrollment lokal, atau keduanya?

**Default:** wajib rancang minimal satu jalur sebelum disaster recovery diklaim production-ready. Rekomendasi: implementasi break-glass device enrollment lokal owner-approved dengan bukti operasional dan audit forensik, plus opsi pre-provisioned owner recovery device yang disimpan aman. Sampai jalur ini ada, runbook device-loss tidak executable untuk installation yang hanya punya satu device enrolled active.

| Opsi | Konsekuensi |
|---|---|
| pre-provisioned recovery device | cepat saat insiden; device cadangan menjadi target theft dan harus diinventarisasi |
| break-glass enrollment lokal | tidak bergantung device cadangan; butuh implementasi/security design baru |
| keduanya | paling resilient; paling banyak kontrol |
| tidak ada jalur | restore data bisa berhasil tetapi owner tidak dapat login; DR tidak executable |

### G9 — Audit continuity/tamper evidence

**Pertanyaan exact:** Mengingat D16 mendukung integrity gap detection untuk V1 tetapi matrix threat model menempatkan integrity gap/restore continuity report di V1.5, apakah owner memilih postur stricter bahwa integrity gap detection/continuity report wajib sebelum pilot produksi? Dan apakah hash chaining/off-device audit copy menjadi blocker sebelum production multi-toko?

**Default rekomendasi dokumen ini:** ya, integrity gap detection/continuity report wajib sebelum pilot produksi yang mengandalkan restore/audit sebagai evidence. Ini rekomendasi keputusan owner yang lebih ketat daripada staging matrix, bukan settled evidence. Hash chaining/off-device audit copy menjadi blocker untuk scale multi-toko/production penuh. Pada pilot sangat awal owner boleh menerima residual risk tertulis hanya setelah capability minimum yang dipakai saat itu benar-benar diimplementasikan dan diuji; status kode hari ini belum memenuhi syarat tersebut karena gap detection/continuity report belum ada.

| Lapisan | Status/arah |
|---|---|
| append-only triggers + payload hash | sudah ada; bukan tamper-proof |
| sequence/gap/continuity report | staging evidence tidak konsisten; rekomendasi dokumen ini menjadikannya gate pilot; belum ada |
| hash chaining/off-device replication | peningkatan berikutnya; belum ada |

| Opsi | Konsekuensi |
|---|---|
| blocker multi-toko | lebih aman; menambah scope implementasi |
| fase berikutnya | pilot lebih cepat; restore lokal masih dapat menghapus continuity bila attacker menguasai database |
| tidak pernah | tidak direkomendasikan |

### G10 — Retensi

**Pertanyaan exact:** Retensi final hourly/daily/weekly/monthly/pre-update/pre-cutover dan apakah ada investigation hold?

**Default awal:** hourly 24–48, daily 14 hari, weekly 8 minggu sesuai arah deployment; monthly 12 bulan bila storage memungkinkan. Pre-update disimpan sampai versi baru stabil + owner sign-off. Baseline cutover disimpan sampai masa rollback berakhir + minimal 90 hari atau lebih sesuai owner.

| Opsi | Konsekuensi |
|---|---|
| retensi pendek | hemat storage; investigasi corruption/fraud lama lemah |
| retensi panjang | investigasi lebih baik; storage/privacy/credential exposure lebih besar |
| hold manual | penting untuk sengketa/fraud; perlu pemilik dan tanggal review |

### G11 — RTO dan mode degraded

**Pertanyaan exact:** Berapa RTO resmi, dan apakah form manual darurat menjadi prosedur resmi selama recovery?

**Default:** target awal 1–2 jam untuk restore di device yang masih ada dan 1 hari kerja untuk device pengganti, dengan catatan target ini belum terbukti karena drill belum ada. Form manual boleh dipakai dengan nomor/bukti/cutoff jelas lalu direplay teraudit.

| Opsi | Konsekuensi |
|---|---|
| manual form + replay | toko tetap berjualan; risiko double entry harus dikontrol |
| tutup sampai restore selesai | sederhana, tidak ada double entry; kerugian operasional |
| RTO agresif | butuh spare device/NAS/offsite siap dan drill rutin |

### G12 — Restore drill cadence/evidence

**Pertanyaan exact:** Seberapa sering drill wajib dan bukti apa yang disimpan?

**Default:** verification backup harian; restore-file drill mingguan ke file sementara bila fitur tersedia; guided restore non-produksi bulanan pada awal lalu quarterly setelah stabil. Evidence minimum: backup id/hash/authenticity status, start/end time, integrity result, semantic sample, operator, masalah.

### G13 — Schema/app compatibility dan rollback binary

**Pertanyaan exact:** Versi schema backup apa yang boleh direstore oleh binary apa? Apakah restore lintas app/schema version didukung? Berapa banyak installer versi sebelumnya disimpan, di mana, dan apa tindakan bila binary kompatibel tidak tersedia?

**Default:** manifest backup wajib memuat app/build version dan schema `user_version`. Binary menolak database/backup dengan schema lebih baru daripada yang didukung. Restore backup lama ke binary baru hanya boleh bila migration path forward sudah diuji; downgrade production mengikuti prinsip deployment “binary lama + snapshot pre-upgrade”. Simpan minimal satu installer versi sebelumnya lokal plus release artifact owner-controlled. Bila tidak ada binary kompatibel, jangan paksa restore produksi; lakukan staging/investigasi/export sebagai insiden.

| Opsi | Konsekuensi |
|---|---|
| strict same-version restore | paling sederhana; backup lama cepat tidak berguna setelah upgrade |
| forward migration teruji | fleksibel; menambah test matrix dan risiko migrasi |
| downgrade bebas | ditolak; schema/data semantics tidak aman |
| simpan >1 binary lama | rollback lebih aman; storage/version inventory bertambah |

### G14 — Activation/decommission dan split-brain

**Pertanyaan exact:** Kapan replacement copy boleh diaktifkan sebagai system of record, dan bukti apa yang cukup bahwa original installation sudah diisolasi/reimaged/decommissioned/hilang?

**Default:** strict decommission: replacement tidak boleh menjadi system of record sampai original dinonaktifkan atau dinyatakan tidak dapat kembali dalam incident record owner. Setiap restore produksi mendapat restore incarnation/generation baru. **Exception tertulis:** bila original statusnya tidak pasti dan owner memilih mengaktifkan replacement demi operasional, aktivasi hanya sah sebagai owner-signed split-brain risk acceptance yang menyatakan scope, waktu, saksi, rencana isolasi lanjutan, dan kewajiban rekonsiliasi manual semua transaksi pada copy yang salah; tidak ada merge database otomatis.

| Opsi | Konsekuensi |
|---|---|
| decommission ketat | default; mencegah split-brain; RTO bisa lebih lambat |
| aktivasi dengan owner-signed risk acceptance | exception terdokumentasi saat status original tidak pasti; risiko dua histori dan kewajiban rekonsiliasi diterima tertulis |
| aktivasi bebas | ditolak |

### G15 — Replay continuity dan anti-double-counting

**Pertanyaan exact:** Apa authoritative evidence order untuk transaksi lost-window, apakah original ID/timestamp disimpan sebagai referensi atau diperlakukan sebagai histori asli, bagaimana replay dikorelasikan ke restore incarnation, dan bagaimana retry disuppress setelah manual replay?

**Default:** tidak ada automatic replay. Evidence order awal:

1. export/snapshot/audit/ledger evidence yang berhasil diamankan sebelum restore;
2. evidence eksternal objektif bila ada, misalnya settlement/channel/bank/printer/manual numbered form;
3. cash count/stock count dan dokumen fisik;
4. kesaksian operator hanya sebagai exception owner-signed.

Replay harus menjadi dokumen baru/penyesuaian teraudit yang menyimpan original business timestamp/document id sebagai referensi, correlation/incident/restore incarnation, dan status reconciliation. Jangan menulis ulang histori seolah restore tidak terjadi. Retry automation harus melihat replay registry sebelum memposting ulang karena `posting_requests` lama ikut rollback.

| Opsi | Konsekuensi |
|---|---|
| dokumen replay baru + referensi original | histori jujur; pelaporan lebih kompleks |
| backfill seolah transaksi asli | laporan tampak rapi tetapi continuity berbohong |
| manual bebas tanpa registry | cepat tetapi risiko double posting tinggi |

### G16 — Central backup inventory/copy multi-toko

**Pertanyaan exact:** Apakah owner ingin central/read-only backup inventory atau copy encrypted backup artifacts dari semua toko, terpisah dari sync transaksi?

**Default:** tidak wajib untuk V1. Metadata backup/status read-only aggregation boleh menjadi optional future capability bila owner-controlled dan tidak membuat POS bergantung pada cloud. Copy encrypted artifact terpusat boleh dipertimbangkan untuk disaster recovery, tetapi bukan system of record.

| Opsi | Konsekuensi |
|---|---|
| metadata saja | visibilitas backup multi-toko lebih baik; attack surface/privacy lebih kecil daripada artifact penuh |
| encrypted artifact copy | DR lebih kuat; storage/key management/attack surface naik |
| tidak ada aggregation | paling sederhana; owner harus cek tiap toko |
| transaction sync/merge | tetap ditolak untuk V1 |

---

## 10. Outline runbook operasional target

Runbook ini target operasional. Bila menyebut aplikasi/UI/scheduler yang belum ada, itu requirement implementasi, bukan fakta. **Hari ini restore produksi tidak dapat dieksekusi end-to-end melalui fitur aplikasi karena service/flow backup/restore belum ada.**

### Harian

1. Kasir/owner melihat status backup: sukses, gagal, belum diverifikasi, media tidak tersedia, storage hampir penuh.
2. Sistem membuat snapshot sesuai RPO dan verifikasi structural cepat.
3. Pada tutup toko/laci, operator memastikan backup harian dan copy media kedua tidak tertunda.
4. Kegagalan backup tidak menghentikan penjualan, tetapi menghasilkan banner/alert owner; kegagalan berulang menjadi incident.
5. Tidak ada copy manual `.sqlite`/journal/WAL sebagai pengganti backup resmi.
6. Owner memeriksa media inventory: backup yang portable tidak boleh tanpa encryption/custody yang disetujui.

### Mingguan

1. Periksa retensi/kapasitas media dan versioning/offline copy.
2. Verifikasi authenticated manifest/hash backup terbaru terlebih dahulu, copy artifact dan sidecar relevan ke scratch, buka copy read-only/immutable, lalu jalankan `integrity_check`, `foreign_key_check`, dan count tabel kritis. Canonical backup tidak boleh berubah; catat post-copy hash sebagai evidence.
3. Bandingkan sampel bisnis yang memang ada saat itu: total penjualan/payment allocation/cash session/movement/audit count. Jangan memakai piutang/jurnal sebagai checklist sebelum modulnya ada.
4. Buktikan USB/NAS/offsite benar-benar berisi backup terbaru dan manifest/authenticity metadata valid.
5. Pastikan backup pre-update/pre-cutover tidak ikut terrotasi.
6. Uji bahwa registry external/off-device masih menerima metadata/marker bila capability itu sudah diputuskan/diimplementasikan.

### Bulanan/quarterly

1. Guided restore drill di environment non-produksi; ukur terhadap RTO.
2. Uji recovery key tanpa menampilkan key di layar/log.
3. Uji wrong-device/wrong-installation guard.
4. Uji shutdown/atomic replacement procedure di staging, termasuk tidak ada stale journal/WAL sidecar.
5. Review user/device/permission/session/throttle/approval posture setelah restore uji.
6. Uji decommission/activation evidence untuk replacement device.
7. Catat exception dan tutup sebelum drill berikutnya.

### Sebelum update/migration/cutover

1. Amankan draft transaksi/sesi sesuai pipeline deployment.
2. Buat snapshot pre-update/pre-migration/pre-import.
3. Verifikasi structural/semantic dan simpan authenticated manifest/hash sesuai G3/G13.
4. Labeli agar tidak terrotasi.
5. Pastikan binary versi sebelumnya tetap tersedia sesuai G13.
6. Jika migrasi gagal, stop operasi dan ikuti recovery path; jangan berjalan pada state setengah migrasi.
7. Untuk cutover Ketoko, ikuti freeze/rollback Zona A/B/C dari dokumen migration; jangan mengganti carry-back bisnis dengan restore file.

### Restore produksi karena corruption/device failure — target sequence

Precondition teknis: flow ini hanya boleh dianggap executable setelah implementasi backup/restore, drill, dan security reconciliation benar-benar ada. “Freeze input” saja tidak cukup karena background write/session/audit/migration atau process lain masih dapat memegang database.

1. Bekukan input POS installation terdampak dan catat waktu freeze; tentukan apakah form manual dipakai sesuai G11.
2. Identifikasi installation, device, backup kandidat, backup time, hash/authenticity metadata, schema/app version, restore incarnation yang akan dibuat.
3. Bila database masih dapat dibuka secara aman, buat pre-restore snapshot melalui mekanisme konsisten dan catat evidence/registry external. Jangan copy file mentah selagi proses hidup.
4. Stop Electron/backend/API/updater/proses maintenance. Verifikasi tidak ada process yang memegang database.
5. Setelah semua handle tertutup, buat forensic copy file database beserta sidecar journal/WAL/SHM yang ada ke media owner-controlled.
6. Verifikasi authenticated manifest/provenance dan recorded hash kandidat terlebih dahulu. Copy artifact serta sidecar relevan ke scratch, buka scratch copy read-only/immutable, lalu jalankan `integrity_check`, `foreign_key_check`, smoke count, semantic checks, dan schema/app compatibility. Jangan membuka canonical backup read-write; catat post-copy hash sebagai evidence.
7. Owner memutuskan restore point setelah melihat gap waktu, transaksi yang mungkin hilang, security implications, dan replay plan. Ini decision point, bukan klik teknis.
8. Bila owner menyetujui, pastikan semua handle tetap tertutup. Pindahkan/arsipkan file aktif dan seluruh sidecar lama secara terkendali, lalu masukkan verified backup dengan atomic file/directory replacement yang dirancang implementasi. Jangan overwrite file utama sambil meninggalkan stale WAL/journal.
9. Start binary kompatibel dalam maintenance/quarantine mode yang menolak seluruh traffic non-restore, atau lakukan security reconciliation offline sebagai bagian approved restore transaction sebelum listener dibuka. Mode ini adalah requirement implementasi, bukan fitur yang sudah ada.
10. Bila approved path memang memerlukan migration, jalankan migration dalam maintenance/quarantine mode dengan snapshot sudah aman; bila tidak, lewati. Lakukan smoke check schema/service tanpa membuka traffic normal.
11. Terapkan G6 sebelum client normal dapat mengakses API/UI: force re-login, invalidasi enrollment/approval code aktif, revalidasi device/permission/policy/throttle/audit/approval. Commit mutation security reconciliation ini bersama post-restore marker/continuity event sesuai desain implementasi.
12. Buka listener/operasi normal hanya setelah migration/smoke, security reconciliation, dan post-restore marker committed. Installation tetap berada dalam continuity mode; rekonsiliasi transaksi manual/eksternal sejak backup time sesuai G15.
13. Owner sign-off sebelum mode normal; simpan evidence restore, termasuk siapa actor/operator, device, reason, backup id, hash/authenticity status, start/end, exception, dan keputusan split-brain bila relevan.

### Disaster recovery device hilang/ransomware — target sequence

1. Isolasi device/network yang terdampak; amankan bukti minimum bila investigasi diperlukan.
2. Catat incident owner: device identity, waktu terakhir terlihat, backup terakhir, apakah device mungkin masih hidup, apakah backup/credential ikut dicurigai bocor.
3. Terapkan G14: pastikan original installation diisolasi/reimaged/decommissioned/dinyatakan hilang sebelum replacement diaktifkan. Bila tidak bisa dipastikan, tulis risk acceptance split-brain.
4. Siapkan device pengganti dan binary kompatibel dengan schema backup sesuai G13.
5. Pulihkan backup terbaru yang lolos structural/semantic/authenticity verification dari media lokal/offsite.
6. Ikuti restore produksi lengkap.
7. Perlakukan credential/device/session/enrollment/approval codes sebagai compromised sampai terbukti sebaliknya; rotasi sesuai G6 dan section 6.7.
8. Sebelum login, pastikan ada device enrolled active yang sah. **Bila tidak ada device enrolled active yang tersisa, runbook berhenti sebagai V1 gap:** owner recovery account saja tidak cukup karena recovery CLI evidence tidak membuat device enrollment/session. Lanjutkan hanya melalui jalur yang owner putuskan di G8.
9. Dokumentasikan incident dan bukti decommission/activation.

### Kehilangan/pencurian media backup

1. Perlakukan sebagai security incident, bukan sekadar inventaris hilang.
2. Identifikasi backup id/time/scope/media, encryption status, apakah recovery key/ciphertext/provider token ikut terpapar.
3. Bila backup unencrypted atau key diragukan, assume offline attack terhadap credential verifier dan numeric codes.
4. Revoke session aktif, rotate password/PIN terdampak, invalidate active enrollment/approval codes, dan re-enroll device mencurigakan.
5. Review audit, akses file/provider, dan aktivitas restore/backup sebelum-sesudah kejadian.
6. Simpan keputusan owner dan follow-up sampai ditutup.

---

## 11. Gap implementasi sebelum klaim production-grade

Dependency readiness minimal:

1. keputusan dan implementasi journal mode, synchronous level, checkpoint behavior;
2. backup snapshot service dengan konsistensi SQLite, structural/semantic verification, authenticated manifest, registry, dan system actor attribution;
3. permission/capability matrix lengkap sesuai G5, termasuk approval-decision key yang diputuskan;
4. retention/copy orchestration ke media kedua/offsite, encryption, recovery-key handling, immutable/versioned posture, dan status visibility;
5. restore staging/verification flow sebelum restore produksi;
6. restore produksi berpermission dengan shutdown orchestration, handle closure, atomic file replacement, pre/post marker, reason, continuity mode;
7. security-state reconciliation setelah restore sesuai G6;
8. break-glass device re-enrollment atau pre-provisioned recovery device sesuai G8;
9. restore incarnation, activation/decommission evidence, dan anti-split-brain posture sesuai G14;
10. continuity/sequence/gap report, replay registry, dan anti-double-counting semantics sesuai G15;
11. scheduled restore drill dan evidence capture;
12. audit integrity gap detection minimum V1 serta hash-chain/off-device copy sesuai G9;
13. integrasi updater/migration agar snapshot pre-update/pre-import benar-benar dibuat, diverifikasi, dan dilindungi;
14. schema/app compatibility matrix dan retention installer lama sesuai G13;
15. optional central backup inventory/copy multi-toko sesuai G16 tanpa mengubah postur no transaction sync V1.

---

## 12. Open owner questions exact

1. **G1:** RPO resmi per toko: 60 menit, 30 menit, 15 menit, atau target lain?
2. **G2:** Standar media minimum toko pertama: USB khusus, NAS/PC kedua, atau keduanya? Apakah owner menyediakan copy offline/immutable/versioned?
3. **G3:** Apakah backup portabel USB/NAS wajib encrypted at rest sebelum production? Apakah offsite encrypted wajib untuk go-live nyata atau opsional setelah pilot? Provider apa yang owner sudah miliki?
4. **G4:** Siapa memegang recovery key backup dan dalam bentuk apa? Apakah trusted admin ikut memegang copy?
5. **G5:** Untuk create/read metadata/download-export/verify/drill/restore/hold, siapa actor yang sah? Apakah drill memakai sealed black-box verifier atau permission setara export? Restore produksi owner-only atau admin dapat restore dengan approval owner? Apakah remote restore dilarang untuk V1, atau hanya boleh sebagai exception owner-approved dengan permission remote-restricted?
6. **G6:** Apakah owner menyetujui force re-login semua user dan invalidasi enrollment/approval code aktif setelah setiap restore? Kapan re-enroll semua device serta rotasi PIN/password wajib?
7. **G7:** Apakah clone/provisioning antar installation dibutuhkan dalam waktu dekat? Jika ya, apakah exception flow lintas installation dirancang sejak awal?
8. **G8:** Jalur apa yang sah bila tidak ada device enrolled active setelah device hilang/ransomware: pre-provisioned recovery device, break-glass device enrollment lokal, atau keduanya?
9. **G9:** Mengingat D16 dan matrix threat model memiliki staging yang tidak sama, apakah owner memilih integrity gap detection/continuity report wajib sebelum pilot produksi? Apakah hash chaining/off-device audit copy menjadi blocker sebelum multi-toko/production penuh?
10. **G10:** Retensi exact final, terutama monthly backup, pre-update snapshot, baseline cutover, dan investigation hold?
11. **G11:** RTO target resmi dan apakah form manual darurat menjadi prosedur resmi toko?
12. **G12:** Cadence restore drill final dan bukti minimum yang harus disimpan?
13. **G13:** Schema/app compatibility matrix apa yang didukung, berapa installer versi sebelumnya disimpan, dan apa tindakan bila binary kompatibel tidak tersedia?
14. **G14:** Bukti apa yang cukup untuk mengaktifkan replacement copy sebagai system of record: isolasi, reimage, decommission, atau owner-signed exception risk acceptance bila status original tidak pasti?
15. **G15:** Evidence order exact untuk replay lost-window, dan apakah owner menyetujui replay sebagai dokumen baru yang mereferensikan original ID/timestamp alih-alih backfill histori?
16. **G16:** Apakah central/read-only backup inventory atau copy encrypted artifact multi-toko diinginkan, terpisah dari transaction sync?
17. Apakah backup harus mencakup attachment bukti pembayaran masa depan di dalam SQLite sebagai blob, atau attachment tetap file eksternal dengan manifest terpisah?
18. Berapa lama Ketoko tetap disimpan read-only/arsip setelah cutover selesai, dan siapa yang boleh mengakses arsip itu?

---

## 13. Prinsip akhir

Backup yang tidak diverifikasi bukan backup. Hash yang dapat dihitung ulang attacker bukan authenticity. Restore yang tidak teraudit bukan recovery, melainkan potensi penghapusan histori. Restore yang dilakukan di bawah database handle hidup bukan recovery aman, melainkan corruption/split-brain menunggu terjadi. Disaster recovery yang belum menjawab device enrollment dan decommission copy lama belum executable. Operational readiness untuk KasirSendiri berarti setiap installation lokal dapat membuktikan tiga hal sekaligus: data dapat dipulihkan, bisnis dapat melanjutkan transaksi tanpa double counting, dan owner tetap dapat menyelidiki apa yang terjadi sebelum serta sesudah pemulihan.
