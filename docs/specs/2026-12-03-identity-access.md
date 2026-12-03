# Draft Spec — `identity-access`: Autentikasi, Otorisasi, Approval, dan Audit Production-Grade

Status: draft untuk owner gate 2026-12-03. Dokumentasi-only. **Tidak ada implementasi yang boleh dimulai dari spec ini sebelum owner menyetujui gerbang modul.**

## Evidence dan decision record yang mengikat

1. Owner decision package piutang 2026-12-02: auth/permission production-grade adalah prerequisite sebelum piutang; permission server-side, coverage endpoint total, audit trail yang jelas, boolean + threshold + approval sederhana; UI hanya menyembunyikan, bukan mengamankan.
2. Owner gate 2026-12-03: capability map disetujui; lane ini menulis `identity-access` sebelum `accounting-core`; `credit_enabled=false` dapat memakai exception approval transaction-bound sekali pakai.
3. Threat model utama: `docs/design/threat-model-anti-fraud.md` di branch `docs/anti-fraud-threat-model`, terutama actor model, trust boundary, permission boolean/threshold/approval, audit append-only, server-side enforcement, coverage permission 100%, AC-12 sampai AC-17, matriks kontrol V1, dan rekomendasi D19-D22.
4. ADR 0007: visibilitas/audit lebih penting daripada restriksi buta, tetapi enforcement kredit tetap configurable.
5. ADR 0008: KasirSendiri produk retail generik; tidak ada cap arbitrary atau hardcode toko spesifik; fitur inti tetap gratis.
6. ADR 0009: remote visibility harus bekerja dari mana saja, tetapi network access tidak menggantikan authentication/authorization aplikasi.
7. ADR 0011: auth/permission dan accounting production-grade adalah prerequisite piutang.
8. Design deployment: POS tetap local-first/offline; overlay network seperti NetBird hanya lapisan akses remote, bukan identity provider dan bukan authorization boundary.
9. Owner gate `identity-access` 2026-12-03: user/role/permission configurable; username + password wajib; PIN optional/configurable; remote full admin boleh sebagai permission eksplisit yang aman; approval V1 cukup in-app queue + one-time numeric code; business guardrails configurable, tetapi security/evidence invariant tidak dapat dimatikan.

## Objective

Membangun fondasi identitas dan kontrol akses yang dapat dipercaya untuk semua modul KasirSendiri:

- setiap aksi bisnis memiliki actor manusia bernama, bukan string client-asserted seperti `kasir-ui` atau `owner-ui`;
- authorization diputuskan di boundary server/service yang tidak dapat diedit user UI;
- permission model mendukung boolean capability, threshold numerik, approval exception, role/capability registry, location/device context, dan audit trail yang dapat dipakai owner untuk investigasi;
- semua endpoint existing di-retrofit, bukan hanya endpoint masa depan;
- modul berikutnya (`accounting-core`, `customer-credit-policy`, `receivables-core`, settlement, migration) dapat memakai satu kontrak actor/authorization/approval/audit yang sama.

Success berarti toko dapat memakai user bernama tanpa akun kasir bersama, owner dapat melihat siapa melakukan apa, permission tidak memiliki route yatim, dan exception seperti override kredit/price/diskon tidak terjadi lewat kode statis atau catatan teks bebas.

## Assumptions untuk dikoreksi owner saat gate

1. POS utama tetap local-first: login dan authorization tidak boleh bergantung pada internet/cloud.
2. Server lokal Node tetap menjadi boundary otoritas. “Server-side” berarti service/domain boundary yang tidak dapat diubah client, bukan harus cloud.
3. Satu installation per lokasi/toko pada V1 deployment; location di dalam satu installation dapat lebih dari satu. User dapat dibatasi ke location tertentu.
4. Remote owner visibility tetap memakai overlay network yang diputuskan di lane deployment; `identity-access` hanya menjamin autentikasi/otorisasi aplikasi.
5. Password/secret policy harus realistis untuk kasir non-teknis. Username + password adalah credential wajib; PIN cepat adalah opsi configurable yang dapat dinonaktifkan admin berpermission. Invariant keamanan tidak boleh dikorbankan oleh UX.
6. Modul ini menyiapkan approval generic yang dipakai credit/price/discount/refund/stock/migration. Ia tidak mengimplementasikan business policy modul-modul itu.

## Scope V1

### 1. User, role, dan identity bernama

- User adalah manusia bernama/unik. Tidak ada akun kasir bersama untuk operasional normal.
- User memiliki status `active`, `disabled`, `locked`/`suspended` sesuai state machine eksplisit; user disabled tidak dapat login atau memakai session lama.
- Role adalah bundle permission yang admin/owner berpermission dapat konfigurasi. Seed awal `owner`, `admin`, `cashier` hanya default, bukan business policy saklek; role, permission assignment, dan user-specific override dapat dikustom selama seluruh perubahan berpermission dan teraudit.
- Permission assignment mendukung role dan user-specific override bila memang dibutuhkan. Setiap perubahan teraudit old→new, actor, approver bila sensitif, reason, waktu, device/location.
- Owner/break-glass minimal selalu dapat membaca audit dan tidak dapat dikunci keluar oleh admin biasa. Sistem harus menolak konfigurasi yang menghapus owner/break-glass terakhir atau membuat tidak ada user yang dapat membaca audit. Owner tetap tidak boleh bertindak tanpa jejak; tindakan destruktif tetap reason/confirmation/audit.
- Tidak ada shared credential, hardcoded owner password, default password produksi, atau hidden superuser.

### 2. Credential, authentication, dan session local-first

- Credential disimpan hanya sebagai hash memory-hard dengan salt unik dan parameter/algoritma versioned. Tidak ada plaintext, reversible encryption, hash tanpa salt, atau secret di log.
- Bootstrap pertama kali adalah wizard lokal untuk membuat owner awal. Setelah user pertama ada, jalur bootstrap tertutup dan tidak dapat dipakai ulang tanpa recovery flow berpermission/forensik.
- Login gagal dibatasi dengan rate limit/lockout/backoff yang configurable, teraudit, dan tidak membocorkan apakah username ada.
- Session memakai opaque random token dengan entropy memadai; server menyimpan hash/verifier, bukan token mentah. Token tidak boleh muncul di URL atau log.
- Session memiliki expiry absolute dan idle timeout configurable, rotation saat privilege berubah/re-auth, revoke eksplisit, dan invalidasi saat password/permission/user status berubah sesuai policy. Effective permission dievaluasi server-side per request/aksi atau melalui session authorization version yang langsung invalid saat permission berubah; jangan mengandalkan permission snapshot lama yang di-cache client/session.
- Session terikat user, device enrollment/context, dan location scope yang relevan. Client tidak dapat mengirim `cashierId`, `role`, `permissions`, `locationId`, atau `deviceId` sebagai otoritas; server menurunkannya dari session/device registration.
- Sensitive action dapat meminta re-authentication atau approval walau session masih aktif.
- Jika transport akhir memakai cookie, cookie harus `HttpOnly`, `SameSite` ketat, ada proteksi CSRF, dan tidak menyimpan permission client-side sebagai otoritas. Jika memakai bearer token, token tidak boleh disimpan di localStorage yang mudah diekstraksi XSS. Exact transport adalah keputusan teknis implementation plan, tetapi invariant ini wajib.
- POS harus tetap dapat login offline terhadap server lokal. Remote visibility boleh mati saat internet mati; operasi lokal tidak boleh menunggu cloud.
- Credential/session token tidak boleh dikirim melalui network plaintext yang tidak dipercaya. Loopback desktop/Electron dan overlay WireGuard terenkripsi dapat diterima; browser LAN plaintext/HTTP hanya boleh dipakai bila owner secara eksplisit menerima risiko itu atau transport diberi TLS. Ini harus diputuskan dengan lane deployment, bukan diam-diam.
- Timestamp keamanan dibuat server-side. `received_at` bisnis boleh user-supplied di modul lain, tetapi authentication/session/approval expiry/audit time tidak boleh client-asserted. Perubahan clock device yang besar/rollback harus terdeteksi/tercatat sebagai risk event bila memungkinkan; expiry approval tetap dievaluasi server-side.

### 3. PIN cepat opsional untuk counter POS

Kasir membutuhkan throughput. Bila PIN cepat dipakai, ia bukan password master dan bukan authorization bypass:

- PIN hanya dapat dipakai pada device counter terdaftar, untuk user aktif yang memang punya POS permission, setelah enrollment credential penuh.
- PIN disimpan seperti credential (hash memory-hard/salted) atau mekanisme setara yang tidak reversible.
- Wrong attempts dibatasi ketat, lockout/backoff teraudit, dan PIN dapat dicabut/rotasi.
- PIN hanya membuka session/scoped mode kasir sesuai policy. Sensitive action tetap memerlukan credential penuh, approver, atau approval object.
- User-visible language harus jelas: “PIN cepat kasir” bukan “password owner”.

Keputusan owner final: **username + password wajib; PIN optional/configurable.** PIN cepat boleh ada untuk throughput counter, tetapi tidak boleh dipaksakan. Admin berpermission dapat mematikan PIN bila tidak diperlukan; perubahan konfigurasi itu sendiri berpermission dan teraudit. PIN tidak pernah menjadi master credential dan tidak boleh menggantikan credential penuh/re-auth untuk aksi sensitif.

### 4. Permission registry, capability model, dan effective access

Permission adalah data registry tervalidasi, bukan string tersebar di code.

Namespace minimum dipisah menjadi:

1. **Visibility keys** — apa yang boleh dilihat, misalnya HPP/margin/report sensitif.
2. **Module action keys** — modul + verb, misalnya `sale.create`, `inventory.transfer.create`.
3. **Sensitive capability keys** — exception/override/admin/audit/backup/migration, misalnya `sale.price_override`, `approval.decide`, `auth.permission.manage`.
4. **Threshold policies** — batas numerik configurable yang memutuskan kapan boolean cukup dan kapan approval diperlukan.
5. **Approval-required actions** — action yang selalu atau kondisional memerlukan approval object.

Aturan resolution:

- default deny;
- user disabled/locked/session invalid selalu deny;
- urutan resolution deterministic: user/session invalid → deny; system deny/unsupported surface → deny; user-specific allow/deny bila ada menang atas role; bila tidak ada user-specific override, role aggregated berlaku dengan deny menang atas grant; selain itu default deny;
- role grant hanya berlaku dalam scope location/jenis device yang valid;
- effective access harus dapat dijelaskan lewat read model “mengapa user ini boleh/tidak boleh”;
- tidak ada check langsung `role === 'admin'` sebagai pengganti capability kecuali bootstrap owner/break-glass yang memang didesain dan diaudit;
- permission sensitif tidak dapat diberikan kepada diri sendiri tanpa approval/aktor berbeda bila policy menghendaki.

Registry validation wajib mendeteksi key typo, duplikat, key yatim, route/command tanpa key, dan key yang direferensikan tetapi tidak terdaftar. Startup/test harus gagal bila coverage tidak lengkap.

### 5. Threshold dan approval policy

Boolean permission menjawab “boleh membuka fitur ini atau tidak”. Threshold menjawab “sampai seberapa besar tanpa eskalasi”. Approval menjawab “pengecualian sah dengan pertanggungjawaban siapa”.

Model generic:

- `permission_grant` menentukan apakah actor punya capability.
- `threshold_policy` menentukan limit numerik/konteks per action, role/user/location bila perlu.
- `approval_policy` menentukan kapan threshold terlampaui atau action tertentu memerlukan approval.
- Semua nilai configurable; tidak ada cap arbitrary ala satu toko di code.
- Business module memakai service identity-access, bukan menginterpretasikan role mentah sendiri.

Doctrine owner final: **semua aturan bisnis configurable, tetapi tidak ada mode invisible.** Admin/user berpermission boleh mematikan atau mengubah business guardrails seperti credit block, threshold, approval-required-or-not, multi-tender, PIN, allow/warn/block, dan customer-required-for-credit. Namun security/evidence invariant berikut non-disableable:

- authorization tetap server/service-side, bukan UI-only;
- credential tetap hash/memory-hard verifier, bukan plaintext/reversible;
- client-asserted actor/role/permission/device tidak pernah menjadi authority;
- tidak ada master/static/reusable approval code;
- approval consume tetap atomic/exactly-once dan transaction-bound;
- audit security trail tidak dapat dimatikan untuk aksi sensitif atau perubahan konfigurasi;
- posted audit/journal/dokumen bisnis tidak dapat dihapus tanpa jejak; koreksi lewat reversal/correction di modul bisnis;
- perubahan permission/policy sendiri harus tercatat dan berpermission.

Dengan kata lain, admin boleh mematikan aturan bisnis; admin tidak boleh mematikan fakta bahwa perubahan/aksi sensitif tercatat.

Contoh penggunaan awal, bukan cap final:

- diskon/price override di atas threshold memerlukan approval bila policy mengaktifkannya;
- adjustment/transfer stok bernilai/qty besar dapat memerlukan approval;
- backdating pembayaran melewati jumlah hari tertentu memerlukan approval;
- `credit_enabled=false` selalu hard-stop kasir dan hanya dapat lanjut lewat approval exception transaction-bound;
- permission change sensitif dapat memerlukan approver berbeda/owner.

### 6. Approval object dan one-time exception

Approval adalah objek domain persisted, bukan password admin yang diketik lalu hilang.

Fields konseptual minimum:

- `id`, `action_type`, `status`, `payload_version`, `payload_hash`, `payload_snapshot` canonical immutable, dan `payload_summary` yang bisa dibaca approver;
- requester user/session/device/location, reason request, waktu request;
- target object/customer/amount/context bisnis yang cukup untuk approver mengambil keputusan;
- approver user/session/device/location, decision reason/note, waktu decision;
- expiry, wrong-attempt counter/lockout, consumed/revoked metadata;
- audit references dan idempotency/request correlation.

State machine minimum:

```text
pending (requested) → approved / rejected / expired / cancelled / revoked
approved → consumed (atomic, exactly once)
approved → expired / revoked
```

Invariant:

1. Request approval tidak memutasi dokumen bisnis.
2. Approval decision tidak mengeksekusi dokumen bisnis secara diam-diam kecuali action memang didesain demikian dan tercatat eksplisit.
3. Consume/execution memverifikasi canonical payload hash exact. Canonicalization harus versioned dan memakai representasi uang/qty deterministic (integer minor unit/decimal canonical, bukan float mentah). Nominal, item/cart, customer, channel, atau konteks material berubah berarti approval invalid. Approval tidak membekukan seluruh dunia: pada consume, server tetap revalidasi state bisnis/policy terkini seperti stok, status customer, session, permission, dan akun; approval tidak boleh memaksa posting yang sudah menjadi tidak sah.
4. Consume harus atomic dalam transaksi yang sama dengan aksi bisnis; approval tidak dapat dipakai dua kali walau retry/race.
5. Semua request/approve/reject/use/expired/revoked tercatat audit penuh.
6. Approval tidak boleh retroaktif menghapus fakta block/denial awal.

#### One-time code sebagai transport/UX

Untuk approval asynchronous, sistem boleh menerbitkan one-time code agar approver dapat menyampaikan approval ke kasir. Ini hanya transport/UX:

- code dipetakan ke approval object server-side; kode sendiri bukan authority;
- tidak ada master code, static override code, reusable code, atau kode tanpa transaksi spesifik;
- code sekali pakai, expiry cepat 5–15 menit configurable, wrong attempts dibatasi, dan consume atomic;
- code/approval terikat exact transaction payload;
- salah memasukkan code teraudit dan tidak membocorkan apakah code hampir benar;
- owner menyetujui numeric pendek sebagai format acceptable selama seluruh kontrol di atas ada; tidak perlu scope creep alphanumeric/notification eksternal untuk V1.

Approval juga harus mendukung approver hadir di device yang sama melalui re-auth/confirmation eksplisit. Model datanya tetap approval object yang sama.

Keputusan delivery owner final: V1 cukup **in-app approval queue + one-time code**. Tidak perlu email/Telegram/WhatsApp/SMS atau dependency eksternal untuk approval V1. Adapter eksternal boleh deferred dan tidak boleh menjadi syarat POS berjalan.

### 7. Device dan location actor context

- Device counter/backoffice/owner-remote harus terdaftar dengan id, nama, type, location assignment, status, enrollment actor/time, dan revocation. Device yang dipakai untuk binding session harus memiliki enrollment credential/secret server-issued bila secara teknis memungkinkan; credential itu disimpan seaman platform mengizinkan, tidak hardcode, dan bukan pengganti user authentication.
- Konstanta `deviceId = 'client-shell'` harus dihapus dari otoritas runtime; itu hanya boleh menjadi placeholder dev/test yang tidak valid di production mode.
- Device assignment/location change teraudit. Device revoked tidak dapat memakai session baru; policy menentukan session lama ikut invalid atau tidak.
- Actor context server-side minimum: user id, role/effective permission snapshot reference, session id, device id/type, location id, network/interface context yang tersedia, waktu server.
- IP/network context boleh dicatat untuk investigasi tetapi bukan credential/authorization utama.
- Remote access dibedakan sebagai session/device context. Owner memutuskan **remote full admin boleh**, tetapi sebagai permission eksplisit seperti `remote.admin` atau key setara: tidak otomatis dimiliki semua admin/user, device harus enrolled/known, session valid, transport terenkripsi, dan seluruh aksi teraudit. Aksi sensitif tetap dapat meminta re-auth/approval bila policy aktif. Remote permission tidak mengubah local-first: transaksi counter tetap berjalan tanpa internet/cloud.

### 8. Audit security trail

Audit adalah event stream append-only yang menjawab investigasi owner, bukan log debug.

Setiap security/business-sensitive event minimum mencatat:

- actor user/session, device/location, waktu server;
- action, object type/id, outcome success/denied/error;
- reason, before/after atau payload summary/hash yang cukup;
- approval id/approver bila ada;
- idempotency/request correlation;
- network/remote context bila tersedia;
- sequence/ordering key monotonik yang cukup untuk gap/anomaly detection.

Event minimum V1:

- login success/failure/logout/session expired/revoked/reauth;
- user/role/permission/device create/update/disable/revoke;
- permission grant/deny/change termasuk old→new;
- approval lifecycle lengkap;
- authorization denied untuk sensitive endpoint/action;
- audit read/export/configuration change;
- bootstrap owner pertama, recovery/break-glass, backup/restore markers bila surface sudah ada;
- semua aksi uang/stok/piutang yang ditulis modul bisnis melalui audit writer.

Invariant:

- audit append-only; tidak ada UI/API edit/delete audit;
- audit write untuk aksi sensitif atomic dengan aksi bisnis; jika audit gagal, aksi sensitif gagal;
- `audit.read` terpisah dari `audit.manage`; owner/break-glass selalu punya jalur membaca;
- akses audit sendiri teraudit;
- audit tidak menyimpan password, PIN, session token, full secret, atau payload privacy berlebihan; simpan hash/summary/redaction yang cukup;
- export audit permission-gated dan teraudit.

Hash chaining/tamper-evident replication adalah peningkatan yang sangat diinginkan tetapi tidak boleh dijadikan klaim palsu: pada deployment lokal, attacker dengan kontrol penuh database/OS tetap risiko residual. Spec ini mewajibkan sequence/gap detection, immutability aplikasi, owner access, backup/restore markers, dan desain yang siap untuk hash chaining/off-device copy pada iterasi berikutnya.

### 9. Emergency recovery lokal

Owner menyetujui perlunya emergency recovery, dengan bentuk final:

- recovery hanya melalui akses lokal/physical-access ke installation, bukan remote backdoor;
- recovery harus forensik dan audit jelas: siapa menjalankan, kapan, dari device apa, alasan apa, user apa yang dipulihkan/dibuat, dan apa yang berubah;
- tidak ada hidden backdoor, hardcoded master password, vendor superuser, atau static recovery code;
- recovery flow tidak boleh menghapus audit, journal, dokumen bisnis, atau jejak lockout sebelumnya;
- runbook exact adalah implementation/operations decision berikutnya, tetapi invariant di atas non-negotiable.

## Retrofit endpoint existing yang wajib masuk implementation pertama

Tabel ini adalah kontrak coverage minimum; nama key dapat disesuaikan saat implementation plan asalkan registry tetap eksplisit dan konsisten.

| Surface existing | Risiko saat ini | Capability minimum | Retrofit wajib |
|---|---|---|---|
| `GET /api/bootstrap` | data operasional terbuka tanpa auth | `bootstrap.read` + filtering per visibility | wajib login; response hanya berisi data yang actor berhak lihat |
| `GET /api/stock/summary` | stok/nilai dapat terbuka | `inventory.stock.read` | auth + scope location/visibility |
| `GET /api/items/:id/movements` dan view kartu stok | riwayat/HPP dapat bocor | `inventory.movement.read` + visibility HPP/cost terpisah | auth; sensitive fields disaring server-side |
| `GET /api/transfers` | riwayat transfer terbuka | `inventory.transfer.read` | auth + location scope |
| `POST /api/transfers` | actor saat ini hardcoded `owner-ui/admin` | `inventory.transfer.create` + threshold/approval policy | actor dari session; permission/threshold server-side |
| `GET /api/banks` | settlement metadata terbuka | `payment.bank.read` | auth |
| `POST /api/banks` | bank settlement dapat dibuat siapa saja | `payment.bank.manage` | auth + permission + audit |
| `POST /api/drawer/open` | `cashierId` client-asserted | `drawer.open` | cashier adalah user session atau admin/approval sesuai policy; device terdaftar |
| `POST /api/drawer/close` | actor client-asserted | `drawer.close` / close-other capability | actor dari session; blind/second-count policy nanti; audit |
| `POST /api/sales` | cashier/role client-asserted; price override trust-based | `sale.create`; `sale.price_override` saat harga/diskon berubah | actor dari session; server enforce price/discount/threshold; approval reference bila exception |
| domain functions purchase/adjust/reversal yang belum ter-expose | dapat menjadi bypass bila nanti route dibuka tanpa registry | `inventory.purchase.create`, `inventory.adjust.create`, `inventory.reversal.create` sesuai registry | tidak ada endpoint/command baru tanpa key dan test negative |

Selain HTTP, coverage wajib mencakup command internal, background job, import/export, backup/restore, support/maintenance tooling, dan endpoint read/report. 404/405 tetap tidak perlu permission, tetapi semua route yang melakukan read/mutasi data harus terdaftar.

## API/read boundary yang direkomendasikan

Nama route belum final; boundary capability-nya:

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-secret`, optional `POST /api/auth/unlock-pin`;
- `GET/POST/PATCH /api/auth/users` untuk admin user; disable/enable sebagai action teraudit, bukan delete;
- `GET/POST/PATCH /api/auth/roles` dan permission assignment/effective-access read;
- `GET /api/auth/effective-access?user=...` atau equivalent explainability read model;
- `GET/POST/PATCH /api/auth/devices` dan revoke/enroll actions;
- `POST /api/approvals` untuk request, `GET /api/approvals` queue sesuai permission, `GET /api/approvals/:id`, `POST /api/approvals/:id/decision`, consume lewat endpoint bisnis dengan approval reference/code;
- `GET /api/audit` search/read minimum, detail event, export permission-gated;
- error API harus membedakan unauthenticated, forbidden, locked/rate-limited, session expired, device revoked, approval required/invalid/expired/consumed, threshold exceeded, validation error, dan conflict/idempotency mismatch tanpa membocorkan secret.

## UI requirements minimum

- Login/logout/user switch yang jelas, dengan session state dan locked/expired feedback manusiawi.
- Kasir tidak melihat tombol yang tidak berhak, tetapi server tetap menolak bila dipanggil langsung.
- Screen admin user/role/permission/device minimum; tanpa ini modul tidak operasional.
- Effective access viewer sederhana: user → role/grants/denies/location/device scope → hasil.
- Approval queue/detail menampilkan konteks keputusan: requester, customer/object, amount, cart/payload summary, device/location, reason, waktu, expiry, dan risk warning.
- Approval decision UX membedakan approve/reject dan menunjukkan bahwa one-time code hanya transport, bukan master password.
- Audit viewer minimum dengan filter action/actor/object/date dan drill-down ke dokumen terkait.
- Error memakai bahasa kasir/admin yang jelas, bukan stack trace.
- Accessibility mengikuti gate UI existing: heading, label, focus ring, role status/alert, axe-core 0 violations.

## Acceptance criteria draft

### Authentication/session

- Bootstrap owner pertama hanya dapat terjadi sekali; tidak ada default/hardcoded credential.
- Login success menghasilkan session opaque; token mentah tidak tersimpan plaintext di DB/log.
- Login failure dibatasi dan teraudit tanpa user enumeration; unlock/reset setelah lockout berpermission dan teraudit agar lockout tidak menjadi alat sabotase antar-user.
- Logout/revoke/disable user/password change/permission revocation menginvalidasi session sesuai policy.
- Session expiry/idle timeout bekerja; rotation tidak memakai token lama.
- POS tetap dapat login/authorize terhadap server lokal tanpa internet.
- PIN cepat, bila dipilih, hanya bekerja pada device terdaftar dan tidak dapat dipakai untuk sensitive action di luar scope.

### Authorization/coverage

- Default deny terbukti untuk user tanpa grant.
- Effective access explainable; role grant/deny/user override/location scope mengikuti matrix terdokumentasi.
- Tidak ada endpoint mutasi/read existing yang dapat dipanggil tanpa session valid.
- Actor `kasir-ui`, `owner-ui`, role, permission, device, dan location tidak lagi diterima sebagai authority dari body client.
- Registry validation gagal pada route tanpa key, typo key, duplikat, atau key yatim.
- Negative tests membuktikan cashier tanpa capability tidak dapat create bank, transfer, price override, close drawer orang lain, manage user/device/permission, read audit, atau memakai approval.

### Threshold/approval

- Threshold policy configurable; tidak ada cap toko-spesifik hardcoded.
- Approval request menyimpan payload hash exact dan konteks cukup.
- Approval decision oleh user tanpa `approval.decide` yang valid untuk action/scope/amount itu ditolak server-side; approver capability granular, bukan satu kunci global yang otomatis berlaku untuk semua exception.
- Approved approval hanya dapat consumed sekali; concurrent consume/race tidak menghasilkan dua posting.
- Payload berubah setelah approval membuat consume invalid.
- Expired/rejected/revoked/cancelled approval ditolak.
- Wrong attempts dibatasi/locked dan teraudit.
- One-time code tidak dapat dipakai ulang, tidak berlaku untuk transaksi lain, expired sesuai policy, dan tidak pernah menggantikan approval object sebagai authority.
- Setelah exception `credit_enabled=false` selesai, flag customer tidak berubah; kontrak ini diuji lagi di receivables nanti.

### Device/location context dan retrofit

- Device enrollment/revocation/location assignment teraudit.
- Device revoked tidak dapat membuka session baru sesuai policy.
- Sale/transfer/drawer events menyimpan actor/device/location server-resolved.
- Endpoint existing di tabel retrofit semuanya memiliki positive/negative permission tests.
- Response bootstrap tidak memuat data yang actor tidak berhak lihat.

### Audit/investigation

- Audit append-only; tidak ada endpoint edit/delete.
- Aksi sensitif gagal bila audit write gagal.
- Audit sequence/ordering dapat dilacak; gap/anomali sequence menjadi temuan investigasi, dan test normal tidak menghasilkan gap yang tidak dapat dijelaskan.
- Owner/break-glass tetap dapat membaca audit walau admin biasa dikonfigurasi tanpa audit access.
- Permission change menunjukkan old→new, actor, target, reason, approver bila ada.
- Audit read/export teraudit; password/PIN/session token tidak pernah muncul.
- Owner dapat menjawab untuk sebuah transaksi: siapa, device/lokasi mana, kapan, permission apa, approval siapa, reason apa, dan dokumen apa yang berubah.

## Commands

Gunakan command repo yang ada sampai implementation plan menambah command baru:

```bash
npm run verify
npm test
npm run typecheck
```

Implementation nanti wajib menambah test registry/coverage ke `npm run verify` atau command gate eksplisit yang dipanggil CI.

## Project structure yang relevan

```text
src/server/http.ts          → HTTP boundary existing yang harus di-retrofit
src/server/index.ts         → startup; production/dev mode dan registry validation
src/server/seed.ts          → seed dev; tidak boleh menjadi backdoor production
src/posting.ts              → Actor lama trust-based; harus diganti/adapter bertahap
src/payments.ts             → sale/drawer/payment surfaces existing
src/transfers.ts            → transfer surface existing
src/read-models.ts          → read filtering/visibility
src/client/                 → UI login/admin/approval/audit nanti
tests/                      → unit/integration/security-negative tests
docs/design/threat-model-anti-fraud.md → evidence utama (branch docs/anti-fraud-threat-model)
```

## Code style untuk implementation nanti

Ikuti TypeScript strict style repo sekarang: explicit types pada boundary, validation input di edge, error operasional yang dapat dibaca user, transaksi atomic melalui `transacted`, dan idempotency untuk posting. Contoh arah boundary authorization:

```ts
const actorContext = requireActorContext(req);
requireCapability(db, actorContext, 'sale.create', {
  locationId: input.locationId,
  amount: input.total,
});
```

UI boleh menyembunyikan action, tetapi potongan di atas atau service equivalent adalah otoritas final.

## Testing strategy

1. Unit tests untuk permission resolution, threshold evaluation, approval state machine, payload canonical hash, expiry/consume, dan audit event shaping.
2. Integration tests untuk login/session lifecycle, device registration/revocation, endpoint retrofit positive/negative, dan atomicity approval-consume+business posting.
3. Security regression tests untuk token storage, brute force/lockout, user enumeration, replay/reuse, session fixation, authorization bypass, route coverage, dan audit absence/failure.
4. Concurrency tests untuk exactly-once approval consume dan session revoke race yang relevan.
5. UI/accessibility tests saat UI dibangun; anti-slop/frontend gate tetap berlaku.
6. Coverage permission 100% divalidasi automated, bukan checklist manual.

## Boundaries

### Always

- Validasi dan authorization server/service-side untuk semua endpoint read/mutasi.
- Audit aksi sensitif atomically; gagal audit berarti gagal aksi.
- Default deny, least privilege, user bernama, reversible hanya lewat reversal/correction di modul bisnis.
- Simpan secret hanya sebagai hash/memory-hard verifier; redact secret dari audit/log.
- TDD dan `npm run verify` sebelum commit implementation.
- Treat backup/restore/export/support/maintenance sebagai permission-sensitive surface.

### Ask first

- Menambah dependency authentication/crypto/session.
- Memilih exact session transport cookie vs bearer, algorithm/parameter credential hashing, dan detail UX login/unlock.
- Menambah MFA/passkey/WebAuthn atau integrasi identity eksternal.
- Mengubah packaging Electron/service/remote deployment.
- Mengubah remote security model di luar permission eksplisit `remote.admin` yang owner setujui.
- Menambah hash chaining/off-device audit replication.

### Never

- Hardcoded user/password/role/device production.
- Client-asserted actor/permission/location/device sebagai authority.
- Master/static/reusable approval code.
- Session token di URL/log/localStorage plaintext.
- Permission enforcement hanya di UI.
- Endpoint/command/job/import/export tanpa registry key.
- Delete/edit audit atau menghapus failing security test untuk membuat build hijau.

## Out of scope V1 / deferred

- MFA/passkey/WebAuthn untuk owner/remote: penting tetapi iterasi berikutnya setelah session/device foundation stabil.
- Email/Telegram/WhatsApp/SMS approval delivery: deferred; V1 in-app queue + one-time code sudah final.
- Hash chaining/off-device audit replication/SIEM-like export: disiapkan, bukan klaim V1.
- Time-bound temporary elevation dan policy simulation: iterasi berikutnya.
- Remote identity provider/cloud SSO: melanggar local-first bila menjadi syarat; hanya opsional masa depan.
- Business threshold matrix lengkap untuk refund/stock/piutang: dimiliki modul masing-masing, tetapi engine generic disediakan di sini.
- Backup/restore implementation: permission/audit contract disediakan di sini; fitur backup sendiri lane deployment/operasional.
- Implementasi `accounting-core`, customer, piutang, reminder, deposit, migration.

## Keputusan owner final 2026-12-03

1. User management configurable; admin/owner berpermission dapat membuat user dan mengatur akses berbeda-beda tanpa membuka privilege escalation tak terkendali.
2. Username + password wajib; PIN optional/configurable dan dapat dimatikan admin berpermission.
3. Role + permission configurable; seed `owner/admin/cashier` hanya default, bukan kebijakan saklek.
4. Remote full admin boleh sebagai permission eksplisit seperti `remote.admin`, dengan device enrolled/known, session valid, transport terenkripsi, audit penuh, dan re-auth/approval sesuai policy.
5. Approval delivery V1 cukup in-app queue + one-time numeric code; adapter eksternal deferred.
6. Emergency recovery harus lokal/physical-access, forensik/audit jelas, tanpa hidden backdoor/master password/vendor superuser.
7. Business guardrails configurable dan dapat dimatikan/diubah user berpermission; security/evidence invariant tetap non-disableable.

## Pertanyaan teknis untuk implementation plan, bukan decision produk yang masih terbuka

1. Exact seed permission matrix, threshold defaults, lockout/expiry defaults yang aman tetapi operasional.
2. Exact algorithm/parameter credential hashing yang tersedia production-grade di runtime repo.
3. Exact session transport cookie vs bearer sesuai packaging Electron/browser/overlay.
4. Detail runbook physical recovery: bukti kehadiran/otorisasi apa yang cukup tanpa menjadi security theater.
5. Kapan hash chaining/off-device audit copy masuk iterasi berikutnya.

## Gerbang owner berikutnya

Owner sudah memberi izin menulis spec `accounting-core` setelah amend ini. Lane berikutnya tetap documentation-only. **Jangan merge PR atau memulai implementasi `identity-access` tanpa instruksi owner eksplisit.**
