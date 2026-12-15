# Deep security audit server POS — 2026-12

Lane: `x/audit-security-deep` (read-only terhadap `src`). Audit ini berbeda dari review statis biasa: saya **menjalankan server dev aktual pada port bebas** dengan fixture temp (migrasi penuh + dev seed + user owner/cashier nyata lewat HTTP bootstrap) dan memukul **setiap HTTP endpoint yang terdaftar di `src/server`** dengan probe authz, injection, path traversal, CSRF, rate limiting, dan mass assignment. Evidence mentah probe ada di file temp harness (`ks-probe2-evidence.json`, ±140 endpoint-case per kategori); repro exact untuk tiap temuan dicantumkan di bawah.

Batas verifikasi lane: probe dijalankan terhadap server in-process (`createServer` dari `src/server/http.ts`, DB in-memory bermigrasi penuh, `KASIR_DATA_ROOT` temp). Ini adalah server HTTP produk yang sama persis dengan yang dilayani `src/server/index.ts`, hanya tanpa proses wrapper-nya. Tidak ada perubahan pada `src`.

## Ringkasan eksekutif

**Tidak ditemukan vulnerability critical/high yang reachable.** Postur keamanan server ini tidak biasa kuat untuk aplikasi lokal: matriks authz cashier-vs-owner bersih di seluruh endpoint (135 route), semua mutation terproteksi CSRF token + content-type + fetch-metadata, semua query SQL terparameterisasi, mass assignment ditolak strict hampir di semua handler, dan rate limiting bekerja persis seperti yang didokumentasikan pada login (per-akun + anti-spray), enrollment, PIN, approval re-authentication, dan attachment upload.

Temuan yang tersisa adalah **hardening gap rendah**, bukan exploit:

1. **F1 — Low** — Tidak ada rate limiter pada mutasi finansial/operasional authenticated (sales, refund/reversal, piutang payment/reverse, approval request). Burst 25x diproses tanpa throttle.
2. **F2 — Low** — `POST /api/sales` tidak menolak unknown top-level keys (tidak konsisten dengan strict-validation di endpoint lain); duplicate JSON key silent last-wins. Saat ini tidak exploitable karena actor authority server-side, tetapi brittle.
3. **F3 — Low** — `GET /api/attachments` menerima duplicate query parameter diam-diam (200), sedangkan endpoint lain menolaknya 400. Inkonsistensi parameter-pollution hardening.
4. **F4 — Informational** — `sales_return.read` bersifat location-scoped, bukan ownership-scoped: cashier dapat membaca data returnable sale milik user lain di lokasi yang sama. Kemungkinan besar memang intent retail (kasir lain boleh memproses retur), tetapi perlu konfirmasi produk karena data line/total/customer sale terekspos antar-personil.

Kontrol positif yang **terverifikasi live** (bukan hanya klaim statis) didokumentasikan di bagian 3 — termasuk device-location binding yang bahkan mengikat owner, self-approval prevention, dan fail-closed re-bootstrap.

## Skala severity

- **High**: authz bypass/IDOR/privilege-escalation/injection yang dapat dieksploitasi remote atau oleh role rendah.
- **Medium**: kontrol parsial yang masih membuka abuse scenario bermakna.
- **Low**: hardening gap defense-in-depth; tidak exploitable standalone saat ini.
- **Info**: observasi/by-design yang perlu keputusan produk, bukan bug.

---

## 1. Metodologi dan fixture

Fixture dieksekusi lewat HTTP sungguhan, bukan direct-seed role:

1. `POST /api/auth/bootstrap-owner` → 201, owner + device backoffice di location 1.
2. `POST /api/auth/users` sebagai owner → cashier dengan `locationScopeMode:'selected'`, `locationIds:[1]`, role `cashier`. Respons menunjukkan `mustChangePassword:true`.
3. Login cashier pada device yang sama → **probe menunjukkan mutation apapun ditolak `403 password_change_required` sebelum ganti password** (kontrol positif).
4. `POST /api/auth/change-secret` cashier → 200, session dirotasi, probe lanjut dengan sesi baru.
5. Fixture sale document: `sale-cash-l1` (actor cashier, loc 1), `sale-owner-l1` (actor owner, loc 1), `sale-l2` (loc 2) + attachment nyata ter-upload per-aktor (201).

Matriks probe per endpoint (method konkret + payload minimal):

- **Authz**: token cashier vs 135 endpoint — expect `403` untuk semua permission non-cashier.
- **Unauthenticated**: tanpa cookie — expect `401` di semua endpoint non-publik.
- **CSRF**: mutation dengan cookie valid tanpa `x-csrf-token` — expect `403 invalid_csrf`; plus wrong-token probe.
- **Transport**: `content-type: text/plain` — expect `415`; `sec-fetch-site: cross-site` — expect `403 cross_site_request`.
- **SQLi/traversal**: payload `' OR '1'='1` dan `../../etc/passwd` (URL-encoded) di path param 7 endpoint berparam + 8 query-param endpoint; kriteria gagal = status 5xx atau error body membocorkan `sqlite`/`syntax`.
- **Mass assignment**: field asing (`isOwner`, `permissions`, `roles:['owner']`, `actorId`, `storageKey`, `unexpectedField`, key konfigurasi injeksi) pada 10 endpoint sensitif sebagai owner.
- **Rate limiting**: spray 24 username berbeda satu sumber; brute force satu akun; brute force enrollment code; brute force PIN; burst 25x refund/piutang/sales; burst 23x attachment; burst 8x approval decision wrong-password.
- **IDOR/ownership**: baca attachment/bytes lintas-owner, upload ke sale orang lain, list attachment sale orang lain, returnable sale orang lain, semua probe `locationId=2` untuk cashier yang scope-nya loc 1.

## 2. Hasil matriks (ringkas)

| Kategori | Probe | Hasil |
|---|---|---|
| Authz cashier → endpoint non-cashier | 135 route | **0 violation** — semua `403` |
| Authz cashier → endpoint cashier | 29 route | **0 false-deny** — semua reachable (bukan 403) |
| Unauthenticated → semua endpoint | 135 route | **0 leak** — semua `401 unauthenticated` |
| CSRF missing/wrong token | 76 mutation route | **0 bypass** — semua `403 invalid_csrf` |
| text/plain mutation | 76 mutation route | **0 bypass** — semua `415 unsupported_media_type` |
| sec-fetch-site cross-site | 76 mutation route | **0 bypass** — semua `403 cross_site_request` |
| SQLi path/query (22 probe) | 7 path + 8 query endpoint | **0 status 5xx, 0 leak** — semua 400/403/404 validasi |
| Mass assignment (11 probe) | users/roles/config/sales/attachments/returns/piutang/customers/approvals | **0 diterima** — semua 4xx |
| IDOR attachment lintas-owner | 5 probe | **0 leak** — 404/400 + list terfilter |
| Location isolation cashier | 5 probe loc-2 | **0 bypass** — semua 403/400 |

## 3. Kontrol positif yang terverifikasi live

Ini penting sebagai baseline: kontrol-kontrol berikut **diuji aktif dan bekerja**, jadi regression lane mendatang punya referensi perilaku.

1. **Device-location binding** (`src/identity/authorization.ts:349`): `canAccessLocation` menolak jika `deviceLocationId != locationId` — bahkan **owner** dengan scope `all` tidak dapat upload attachment ke sale location 2 dari device location 1 (`400 invalid_attachment_target`). Ini berarti privilege-escalation lintas lokasi harus melewati enrollment device fisik, bukan sekadar kredensial.
2. **Must-change-password enforcement**: user baru dengan `mustChangePassword:true` ditolak `403 password_change_required` pada mutation operasional sampai `change-secret` berhasil; change-secret memverifikasi password lama (re-auth) dan merotasi sesi.
3. **Self-approval prevention**: owner membuat approval request (`201`), lalu owner yang sama mencoba decide — `403 access denied` baik dengan password salah maupun **password benar**. Requester tidak pernah bisa menyetujui request sendiri.
4. **Re-bootstrap fail-closed**: `POST /api/auth/bootstrap-owner` kedua → `403 bootstrap_closed`.
5. **Login throttling dua dimensi**: spray 24 username berbeda dari satu sumber → 20x `401 invalid_credentials` lalu **`423 locked` mulai percobaan ke-21** (source ceiling 20/60s); brute force satu akun/device → locked pada kegagalan ke-6 (5 gagal + lock). Lockout source juga mengunci percobaan akun lain dari sumber yang sama.
6. **PIN brute force throttling**: `login-pin` berbagi namespace throttle yang sama — `401` x5 lalu `423 locked`.
7. **Enrollment brute force throttling**: `POST /api/auth/enroll-device` code salah → `403 invalid_enrollment` x5 lalu `423 locked` mulai ke-6.
8. **Approval decision re-authentication**: password salah → `403 reauthentication_failed` x5 lalu `423 locked` mulai ke-6 — re-auth berbagi failure-counter login, jadi approval endpoint tidak menjadi oracle brute-force password.
9. **Attachment rate limiter**: upload ke-17 dalam burst (akumulasi 20/menit/user termasuk upload sebelumnya) → `429 attachment_rate_limited` konsisten.
10. **Attachment ownership**: cashier membaca attachment/bytes milik owner → `404 attachment_not_found` (tidak 403 — tidak ada existence oracle); upload ke sale orang lain → `400 invalid_attachment_target`; list diffus terfilter (owner sale → 0 item, own sale → 1 item).
11. **Security headers live**: `content-security-policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`, `cross-origin-resource-policy: same-origin`, `permissions-policy` restriktif, `cache-control: no-store` — konsisten juga pada 404.
12. **Cookie**: `HttpOnly; SameSite=Strict` pada `ks_session`/`ks_device`; flag `Secure` ditambahkan saat transport https (`src/server/router.ts:290`); logout benar-benar mematikan sesi (`me` setelah logout → 401).
13. **Mass assignment strict**: `request contains unknown fields` pada users/roles; `unknown auth config key` pada config; `inline customer cannot set privileged fields` pada customer inline; strict `exactKeys` pada attachments/refunds/backups.
14. **Duplicate query param**: ditolak `400 validation` pada refunds (`locationId` berulang).

---

## 4. Temuan

### F1 — Low — Tidak ada rate limiting pada mutasi finansial/operasional authenticated

**Repro exact** (session cashier valid, CSRF valid, payload sengaja invalid-aman agar tidak mengubah state):

```
POST /api/sales-returns        x25 burst, idempotencyKey unik per request
  -> semua 400 validation; tidak ada 429/423 di titik manapun
POST /api/piutang/payments     x25 burst (sebagai owner)
  -> semua 400 validation; tidak ada 429/423
POST /api/sales                x25 burst
  -> semua 400 validation; tidak ada 429/423
```

Verifikasi statis: tidak ada rate limiter di `src/server/refund-routes.ts`, `src/server/receivables-routes.ts`, `src/posting.ts`, maupun wrapper router untuk route-route ini; satu-satunya limiter mutasi adalah attachment (`attachment_rate_limited`).

**Analisis dampak:** ini bukan bypass kontrol — setiap request tetap diautentikasi, diotorisasi per-lokasi, divalidasi strict, idempotent, dan ter-audit. Skenario abuse yang tersisa: (a) cashier jahat/kredensial bocor dapat membanjiri server dengan write transaction berat (sales/posting adalah transaksi multi-step) sebagai DoS resource pada server single-process; (b) burst approval-request dapat membanjiri queue approver sebagai social-engineering smokescreen; (c) endpoint validasi-heavy dapat dipakai sebagai amplification untuk membedakan valid/invalid input dalam jumlah besar (oracle grinding). Semua membutuhkan kredensial sah, jadi severity low — tapi POS offline/LAN justru sering berbagi device/kredensial lemah.

**Rekomendasi lane fix:** `x/fix-mutation-rate-limits` — tambahkan limiter generik per-(user, permission-class) di router (bukan per-endpoint ad-hoc), misalnya 60 mutation/menit/user untuk kelas finansial dengan burst allowance kecil, mengembalikan 429 konsisten; pastikan limiter tidak menghitung idempotent replay agar retry client legitimate tidak terkunci.

### F2 — Low — `POST /api/sales` tidak menolak unknown top-level keys; duplicate JSON key silent last-wins

**Repro exact:**

```
POST /api/sales (owner, valid session+csrf)
{"locationId":1,"cashSessionId":201,"idempotencyKey":"r3-sale-1",
 "lines":[{...}],"payments":[{...}],
 "unexpectedField":true,"actorId":"evil","roles":["owner"]}
  -> 400 validation "invalid request"  (ditolak oleh validasi bentuk sale exact,
     BUKAN oleh penolakan unknown key — bandingkan endpoint lain yang error
     "request contains unknown fields")

POST /api/sales raw body:
{"locationId":1,"locationId":2,"cashSessionId":101,...}
  -> 403 forbidden (diproses sebagai locationId=2: JSON.parse last-wins,
     lalu device-binding menolak — membuktikan key duplikat tidak dideteksi)
```

**Analisis:** `handleSale` (`src/server/http.ts:1789-1822`) memetik field satu per satu tanpa `exactKeys`. Saat ini **tidak exploitable** — `actor`, `actorContext`, `deviceId` dibangun server-side dari sesi, tidak ada spread body ke input domain — tetapi ini satu-satunya handler mutasi besar yang tidak strict, dan pola ini brittle: refaktor masa depan yang meng-spread `...body` akan langsung membuka mass assignment pada jalur paling sensitif (posting penjualan). Duplicate-key last-wins juga berarti payload yang lolos review manusia ("locationId":1) dapat dieksekusi sebagai lokasi berbeda oleh key kedua yang tersembunyi di akhir objek.

**Rekomendasi lane fix:** `x/fix-sale-input-strict-validation` — tambahkan `exactKeys` top-level (dan per-line/per-payment) ke `handleSale` + `exactSaleContract`, konsisten dengan refund-routes; pertimbangkan deteksi duplicate keys di JSON parser boundary (manual scan atau `jsonParse` dengan reviver+`__proto__` guard) untuk mutation endpoints; tambahkan regression test unknown-key pada sale.

### F3 — Low — `GET /api/attachments` menerima duplicate query parameter diam-diam

**Repro exact:**

```
GET /api/sales-returns?locationId=1&locationId=2     -> 400 validation (strict, benar)
GET /api/attachments?objectType=sale_document&objectId=sale-cash-l1&objectId=sale-owner-l1
  (owner session)
  -> 200 (diam-diam memakai salah satu nilai; tidak jelas yang mana)
```

**Analisis:** tidak ada confusion vuln yang terbukti di sini karena list attachment tetap terfilter ownership/permission — tetapi inkonsistensi berarti client/proxy yang menggabungkan query berulang dapat menghasilkan hasil berbeda dari yang diasumsikan user, dan pola ini bertentangan dengan posture strict endpoint lain (`assertQueryKeys` + `getAll` di refund-routes).

**Rekomendasi lane fix:** masukkan ke `x/fix-query-param-strictness` — samakan semua list endpoint dengan pola refund (`getAll(key).length > 1 -> 400`), audit semua handler yang memakai `Object.fromEntries(searchParams)` (mis. customer list) karena bentuk itu inherently collapse duplikat.

### F4 — Informational — `sales_return.read` location-scoped, bukan ownership-scoped

**Repro exact:**

```
GET /api/sales/returnable?refId=sale-owner-l1   (cashier session, cashier bukan actor sale)
  -> 200 — data sale owner terbaca (lines, qty, total, ref)
```

**Analisis:** ini hampir pasti **by-design** — di ritel nyata, retur diproses kasir/shift berbeda dari kasir penjualan, jadi permission `sales_return.read` sengaja location-scoped. Saya catat agar keputusan ini eksplisit: data yang terekspos antar-personil satu lokasi meliputi detail line item, kuantitas, total, dan referensi pembayaran sale. Jika ancaman insider-antar-kasir masuk model (mis. kasir membaca pola penjualan kolega untuk fraud), pertimbangkan audit-read tambahan atau pembatasan shift. Tidak ada lane fix kecuali produk memutuskan sebaliknya; cukup konfirmasi intent di spec.

---

## 5. Area yang diuji dan TIDAK ditemukan masalah

Untuk kelengkapan audit trail — negatif ini hasil probe live, bukan asumsi:

1. **Privilege escalation cashier → owner/admin**: tidak ada. Semua endpoint admin (users/roles/devices/config/policies), akuntansi, backup, audit export, fraud, piutang reverse, customer credit policy/hold/merge, approval decision, refund reversal/verify, attachment review/tombstone/quarantine → `403` konsisten.
2. **SQL injection**: tidak ada indikasi. Semua input path/query divalidasi shape (regex/enum/integer/opaque-id) sebelum dipakai; SQL dinamis yang ada (fraud findings, report filters) hanya menyusun klausa dari boolean terkontrol dengan parameter ter-bind. Error tidak membocorkan pesan sqlite.
3. **Path traversal**: attachment storage memvalidasi sha256-hex key, nama file randomUUID, containment `pathBelow`, dan id attachment bersifat opaque — payload `../../` ditolak validasi/404. Backup copy `destinationRoot` divalidasi absolute-local; probe relative path dan UNC ditolak 400 (`remote_path_refused` untuk UNC).
4. **CSRF**: tiga lapis bekerja — exact `application/json` (415), `sec-fetch-site` (403 bila cross-site), token per-sesi timing-safe (403). Wrong token → 403.
5. **Mass assignment**: strict hampir di mana-mana; admin service punya guard anti-eskalasi eksplisit (`assertActorCanAffectRoles` dkk.) — probe `roles:['owner']` pada PATCH user dan `permissions` pada create user ditolak sebagai unknown fields.
6. **Session**: rotasi pada change-secret, logout mematikan sesi, cookie HttpOnly+SameSite=Strict, sesi terikat device secret (dua cookie wajib).
7. **User enumeration**: `GET /api/auth/status` publik hanya membocorkan `hasUsers/requiresSetup/pinLoginAvailable` — tidak ada enumeration username; login failure uniform `invalid_credentials`.
8. **Backup fail-closed**: tanpa operator key custody, create backup menolak validasi; copy/verify/drill ter-gate permission owner dan validasi path strict.

## 6. Rekomendasi lane fix (ringkas)

| Lane | Temuan | Isi |
|---|---|---|
| `x/fix-mutation-rate-limits` | F1 | Limiter generik per-user per permission-class untuk mutasi finansial/operasional; 429 konsisten; whitelist idempotent replay |
| `x/fix-sale-input-strict-validation` | F2 | exactKeys pada sale handler + regression test; evaluasi duplicate-key detection di JSON boundary |
| `x/fix-query-param-strictness` | F3 | Uniform `getAll` duplicate rejection pada semua list endpoint; audit `Object.fromEntries(searchParams)` |
| — (keputusan produk) | F4 | Konfirmasi intent `sales_return.read` antar-personil satu lokasi di spec |

Tidak ada lane high/critical. Saran prioritas: F1 paling bernilai sebagai defense-in-depth karena POS multi-kasir berbagi device adalah threat model utama sistem ini; F2 murah dan mencegah regression masa depan.

## 7. Catatan reproducibility

Harness probe (temp, bukan bagian repo): Node 26, `createServer` in-process port ephemeral, fixture seperti bagian 1. Evidence JSON lengkap per-request tersimpan selama sesi audit di `%TEMP%/ks-probe2-evidence.json` dan `%TEMP%/ks-probe3-evidence.json` (tidak di-commit karena memuat username/id fixture; semua nilai itu throwaway). Jika lane fix ingin regression test permanen, pola probe di atas dapat dipindahkan ke `tests/` memakai helper yang sama dengan `tests/attachment-security.test.ts`/`tests/accounting-security.test.ts` — keduanya sudah memiliki pola fixture in-process yang identik.
