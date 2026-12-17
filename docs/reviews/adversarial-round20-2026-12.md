# Adversarial probe round 20 — 2026-12

> **Catatan test-count:** exact count pada dokumen ini adalah **lane-time evidence** pada merge order/HEAD saat lane berjalan, bukan invariant current. Gate current adalah `npm run verify` exit 0 dan `fail 0`.


## Status dan cakupan

Lane: `audit-adversarial-probe-r20`. Implementation freeze dihormati: tidak ada perubahan pada `src/`, `scripts/`, `package.json`, atau `package-lock.json`; bug/kelemahan implementation hanya didokumentasikan, tidak diperbaiki.

Probe executable: `tests/adversarial-round20-probe.test.ts` (5/5 pass saat dijalankan terpisah). Seperti round sebelumnya, test dibuat pass untuk mengkarakterisasi baseline yang dapat diverifikasi berulang; label `MIXED` berarti ada kontrol positif dan residual risk/hardening gap dalam vektor yang sama.

Round ini sengaja membangun di atas audit sebelumnya, bukan menduplikatnya:

- `security-deep-2026-12.md` sudah menutup authz/CSRF/SQLi/mass-assignment HTTP dan menemukan strictness gap lama pada sales.
- Round 15–19 sudah menutup input Unicode/control, CSV/report injection, clock rollback, removable-media evidence, long input, dan numeric boundary.
- Round 20 memilih vektor yang belum pernah dites langsung: supply-chain/build-time corruption, environment-variable control plane, symlink/junction pada backup/restore, zip-slip/path traversal pada export/restore filenames, dan prototype-pollution-like JSON boundaries.

## Ringkasan verdict

| ID | Vektor | Verdict | Ringkasan |
|---|---|---|---|
| R20-01 | Supply-chain/build-time corruption | **FAIL hardening — LOW** | Lockfile memiliki integrity pin dan install-script surface sangat kecil, tetapi tidak ada post-install/runtime integrity verification untuk `node_modules`; dependency/client build corruption yang masih parse-valid tidak dideteksi oleh aplikasi. |
| R20-02 | Environment-variable manipulation | **MIXED — LOW/INFO** | `KASIR_DATA_ROOT`/`KASIR_DB` divalidasi kuat dan ambiguous config fail-closed, tetapi env tetap menjadi control plane penuh untuk lokasi database live. Plaintext remote bind juga memiliki env-only risk opt-in setelah allowlist operator. |
| R20-03 | Symlink/junction backup/restore | **PASS** | Pre-planted junction/symlink pada destination root dan per-installation backup directory ditolak sebelum write; tidak ada byte yang lolos ke target. |
| R20-04 | Zip-slip/path traversal filenames | **PASS dengan hardening note — LOW** | Tidak ada zip extraction ataupun filename-driven restore path. Traversal filename uploader tetap disimpan sebagai metadata, tetapi storage/artifact path content-addressed dan backup blob ref menolak traversal. |
| R20-05 | Prototype-pollution-like JSON boundaries | **PASS** | Manifest backup v2 exact-key + canonical-byte validation menolak `__proto__`; `JSON.parse` tidak memutasi global prototype; canonical JSON mempertahankan hostile key sebagai data/evidence, bukan merge/execution primitive. |

## Temuan dan analisis

### R20-01 — LOW: integritas dependency hanya diverifikasi saat install, bukan setelah install atau saat startup

**Repro:** `ADV20-SUPPLYCHAIN-01`.

Kontrol positif:

- semua 53 entri package di `package-lock.json` membawa field `integrity` hash;
- satu-satunya package dengan `hasInstallScript` adalah `node_modules/fsevents`, dependency optional/dev untuk macOS;
- tidak ada runtime dependency POS yang menjalankan install-time code.

Residual gap:

- startup server (`src/server/index.ts`), runtime environment (`src/runtime/environment.ts`), dan version reader (`src/lib/app-meta.ts`) tidak membaca `package-lock.json`, tidak memeriksa hash file dependency, dan tidak memiliki mekanisme post-install integrity verification;
- `src/lib/app-meta.ts:5-10` mempercayai `package.json` mutable secara langsung untuk `applicationVersion()`;
- karena backend API memakai Node builtins/local TypeScript, backend dapat tetap berjalan tanpa menyentuh banyak dependency. Sebaliknya `npm run build`/`dev:client` bergantung pada Vite/React di `node_modules`; corruption yang masih parse-valid dapat memengaruhi client output tanpa alarm integrity.

**Dampak:** pada mesin kasir offline, attacker atau proses lain yang dapat menulis ke direktori install dapat mengubah dependency client/build tanpa terdeteksi. Ini bukan privilege boundary baru jika attacker sudah dapat menulis seluruh install directory aplikasi, karena source aplikasi sendiri juga mutable. Severity karena itu **low hardening**, bukan exploit standalone.

**Batasan probe:** probe tidak mengkorupsi `node_modules` produksi/worktree. Ini adalah audit boundary statis plus lockfile verification. Tidak ada package manager runtime verification API yang diuji.

**Rekomendasi lane mendatang:** bukan fix di lane ini. Pertimbangkan packaging release sebagai artifact ter-sign/ter-hash, checksum manifest untuk file runtime/client build, atau installer verification step yang dijalankan operator sebelum startup. Minimal pisahkan threat model: corruption build machine vs corruption mesin kasir lokal.

### R20-02 — LOW/INFO: env database divalidasi kuat, tetapi tetap control plane kritis; plaintext remote bind adalah explicit risk opt-in

**Repro:** `ADV20-ENV-01`.

Observasi utama:

- `KASIR_DATA_ROOT` absolut yang valid benar-benar memindahkan database live ke root tersebut (`runtime.dataRootSource === 'environment'`). Ini adalah behavior konfigurasi yang disengaja, tetapi berarti siapa pun yang mengontrol environment proses mengontrol lokasi database operasional.
- `KASIR_DATA_ROOT` dan `KASIR_DB` bersamaan ditolak sebagai ambiguous (`src/runtime/environment.ts:144-153`).
- relative path dan remote path syntax ditolak (`src/runtime/environment.ts:63-96`).
- data root symlink/junction/reparse ditolak sebelum first-run write (`src/runtime/environment.ts:98-123`), dan database file symlink juga ditolak (`src/runtime/environment.ts:223-232`).
- remote plaintext HTTP tetap ditolak secara default. Setelah host masuk explicit allowlist, `plaintextRemoteAccepted` — yang di server production diisi dari `KASIR_ACCEPT_REMOTE_PLAINTEXT_HTTP === '1'` pada `src/server/index.ts:25` — cukup untuk mengizinkan bind remote plaintext (`src/server/bind-policy.ts:43-60`).

**Analisis:** manipulation environment bukan vulnerability dalam threat model umum karena attacker yang dapat memilih env proses biasanya sudah memiliki control atas launch context. Namun POS lokal sering dijalankan lewat shortcut/script/service yang dapat disalin atau dimodifikasi operator non-teknis. Karena itu env critical behavior perlu diperlakukan sebagai operational control plane:

- positive: path validation fail-closed dan tidak menebak relative path;
- residual: tidak ada pemisahan antara “operator sengaja memilih data root” dan “script/pintasan berbahaya memilih data root”; startup hanya mencetak data root ke console;
- residual: plaintext opt-in memang eksplisit, tetapi satu env var bernilai `1` mengubah posture transport remote. Allowlist IP tetap membatasi, sehingga ini bukan one-env remote-open penuh.

Catatan key env: `KASIR_BACKUP_RECOVERY_KEY_FILE` hanya memilih file kunci yang nanti dimuat. `src/backup/production-key-custody.ts:333-349` tetap menghitung fingerprint public key dari private key PEM dan menolak jika tidak cocok dengan active registered recovery public key epoch. Jadi manipulasi path tidak serta-merta menjadi key substitution; key yang salah fail-closed.

**Rekomendasi lane mendatang:** tambahkan operator-visible startup confirmation/Runbook check untuk effective `dataRoot`, `KASIR_HOST`, plaintext posture, dan key-file fingerprint (bukan private key). Untuk deployment service, simpan env critical di file config owner-controlled dengan ACL dan audit perubahan.

### R20-03 — PASS: pre-planted symlink/junction pada backup root ditolak sebelum write

**Repro:** `ADV20-SYMLINK-01`.

Probe membuat backup valid, lalu menyerang dua path berbeda:

1. `destinationRoot` untuk `copyBackupToLocalDirectory` diganti junction ke directory lain;
2. per-installation backup directory di bawah backup root dihapus dan diganti junction ke directory luar.

Keduanya ditolak dengan error path escape/symlink/junction/reparse. Probe juga memverifikasi target junction tetap kosong, jadi tidak ada snapshot/manifest yang ditulis melalui link.

Implementasi yang relevan:

- `src/lib/local-paths.ts:101-138` canonicalize root dan child directory, menolak reparse escape;
- `src/backup/service.ts:193` memakai containment itu saat create backup;
- `src/backup/service.ts:506` memakai containment yang sama saat copy backup;
- artifact-copy protected path bahkan memeriksa child directory dan file regularity lebih ketat (`src/backup/attachment-artifact-copy.ts:430-535`).

**Residual caution, bukan temuan exploit:** pengecekan masih berbasis path canonicalization berturut-turut, bukan handle/dirfd yang menahan directory tetap terbuka. Serangan time-of-check/time-of-use yang sangat cepat dari attacker lokal dengan write access ke parent directory adalah kelas risiko teoritis tersisa. Round ini tidak mengklaim exploit race tersebut karena tidak berhasil dibuktikan deterministik; pre-planted attack yang dapat diuji deterministik sudah fail-closed.

### R20-04 — PASS dengan LOW hardening note: tidak ada zip-slip karena tidak ada zip extraction atau filename-driven restore path

**Repro:** `ADV20-ZIPSLIP-01`.

Hasil probe:

- uploader `fileName` berisi `..\\..\\windows\\system32\\evil.png` diterima sebagai metadata (`src/attachments/service.ts:95`). Ini bukan path traversal tersendiri karena nilai tersebut memang metadata display/provenance, bukan path.
- `writeBlobAtomic` tidak pernah menerima uploader filename. Storage key dibangun dari SHA-256 content (`src/attachments/storage.ts:172-181`) dengan bentuk ketat `objects/<hex2>/<hex2>/<hex64>`.
- backup artifact blob ref menolak `sha256: '../../etc/passwd'` karena field itu wajib lowercase hex SHA-256 (`src/backup/artifact-provider.ts:17-48`).
- restore artifact membangun path dari hash blob tervalidasi dan memeriksa containment/regular file (`src/backup/attachment-artifact-restore.ts:386-421`).

**Kesimpulan:** tidak ditemukan zip-slip/path traversal reachable. Tidak ada zip parser/extractor dalam format backup `.ksbrpkg`; payload backup adalah envelope database/artifact terstruktur, dan artifact filenames bukan input attacker yang dipakai sebagai path.

**Hardening note LOW:** traversal filename tetap disimpan byte-for-byte sebagai metadata. Saat ini aman karena tidak dipakai untuk filesystem path; reporting sengaja tidak memilih original filename. Risiko latent muncul jika future export/backup format mulai memakai original filename sebagai archive member. Rekomendasi: pertahankan invariant “uploader filename is evidence, never a path”, dan jika suatu saat filename harus diekspor, gunakan generated safe basename plus metadata sidecar.

### R20-05 — PASS: manifest JSON boundary menolak `__proto__`; tidak ada prototype mutation atau global pollution

**Repro:** `ADV20-PROTO-01`.

Hasil probe:

- valid canonical manifest v2 tetap parse;
- manifest yang ditambah own key `"__proto__":{"polluted":true}` ditolak karena exact-key validation/canonical bytes mismatch;
- `JSON.parse` atas payload tersebut menghasilkan `__proto__` sebagai own data key, tetapi `Object.prototype` global tidak berubah dan object baru tidak terkontaminasi;
- `canonicalJson` menserialkan key hostile sebagai data, tidak mengeksekusi/merge ke prototype.

Implementasi yang relevan:

- `src/backup/manifest.ts:92-99` exact-keys helper;
- `src/backup/manifest.ts:193-204` exact validation pada manifest/encryption/authenticity/copy custody;
- `src/backup/manifest.ts:255-264` parse harus sama persis dengan canonical serialization;
- router HTTP juga memiliki scanner duplicate JSON keys (`src/server/json-validation.ts`), sehingga duplicate-key last-wins tidak lagi menjadi primitive parsing boundary.

**Catatan reachability:** beberapa validator low-level memetik field dan mengembalikan bentuk fixed, tetapi parent backup manifest v2 memakai exact-keys di artifact blob refs. Tidak ditemukan merge recursive berdasarkan attacker keys, `Object.assign` dari JSON attacker-controlled ke object security-sensitive, atau object-as-map yang dapat dipengaruhi `__proto__` pada jalur restore. Satu `Object.assign(semanticCounts, forwardMigration.semanticCounts)` di `src/backup/restore-drill.ts:237` mengambil object yang dibangun internal dengan key fixed di `src/backup/legacy-forward-restore.ts:280-288`, bukan JSON attacker-controlled.

## Verifikasi

Perintah dan hasil di worktree lane:

```text
node --test tests/adversarial-round20-probe.test.ts
# tests 5, pass 5, fail 0

npm ci
# added 27 packages, audited 28 packages, found 0 vulnerabilities
# package.json/package-lock.json tidak berubah; ini hanya mengisi node_modules yang memang absent di worktree

npm run verify
# typecheck: pass
# exact-money static guard: pass dengan baseline debt yang sudah ada
# npm test: 1911 tests, 1911 pass, 0 fail
```

Freeze check: `git status` sebelum commit dokumen hanya menunjukkan deliverable lane; tidak ada modifikasi `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
