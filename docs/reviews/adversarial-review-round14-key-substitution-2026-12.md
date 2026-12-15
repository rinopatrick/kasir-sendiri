> **Status integrasi 2026-12-15:** dokumen ini adalah preserved report dari commit `96f463d` (`audit/adversarial-round14`) yang berparallel/add-add dengan [adversarial-review-round14-2026-12.md](adversarial-review-round14-2026-12.md). F1 key-substitution bypass masih current pada base integrasi `e44ca7e`: `src/db/exact-money-trust-anchor.ts:95-100` masih mempercayai binding `public_key_fingerprint`/`public_key_pem` yang tersimpan di database dan tidak me-recompute fingerprint dari PEM. F2 positive-chain drift sudah diperbaiki oleh `1cfbccb` dan merge `030cb7b`, jadi jangan kutip F2 sebagai current blocker. Runbook gate-0 masih stale pada `0102aad`/matrix `em6=23`, sehingga proses regen runbook tetap open. Banner ini adalah satu-satunya update editorial; body report dipertahankan sebagai evidence historis.

# Adversarial review round 14 — exact-money evidence trust anchor (2026-12)

**Verdict: NO-GO.**

Lane: `audit/adversarial-round14`, base `origin/main` HEAD `5970ab1d63639e539fb6db0d8d21a14873a19dcf`. Lane ini READ-ONLY terhadap kode; semua probe dieksekusi dari `%TEMP%\kasir-r14-probes\` terhadap copy fixture, bukan terhadap tree produksi. Setiap klaim di bawah didukung exit code dan stderr dari packaged CLI yang sebenarnya (`src/db/exact-money-production-migration.ts`), bukan dari membaca klaim di dokumen.

Round 13 NO-GO dengan dua alasan: (1) runbook gate-0 stale pada HEAD, (2) trigger-drop consistent forgery masih exit 0. Sejak itu `fix/em-evidence-trigger-hardening` (merge `879a8d8`) menambah trust anchor: payload anchor di `audit_events` sekarang di-sign Ed25519 dan diverifikasi terhadap backup signing key epoch aktif yang fingerprint-nya diberikan operator dari custody eksternal (`--trusted-evidence-signing-key-fingerprint`). Round 14 menguji apakah anchor itu benar-benar menutup kelas serangan yang sama.

## Ringkasan hasil

| # | Temuan | Severity | Status |
|---|--------|----------|--------|
| F1 | **Trust anchor bypass penuh via substitusi kunci** — attacker dengan write access SQL murni (tanpa private key owner) dapat memigrasikan forgery yang konsisten: migration exit 0, schema 24→901 | Critical, kelas yang sama dengan round 13 | REPRODUCED |
| F2 | Positive chain proof **merah pada HEAD** — `evidence-em6 did not pass: schema after step is 24, expected 23`; inkonsistensi ini sudah ada sejak wave perf/projection dan tidak diperbaiki oleh wave hardening | High — gate verifikasi utama tidak bisa menunjukkan happy path | REPRODUCED |
| F3 | Trigger-drop consistent forgery versi round 13 (tanpa kontrol kunci) sekarang **fail-closed** | — fix terverifikasi | FIXED (terverifikasi probe) |
| F4 | Clone replay byte-identical sekarang **fail-closed** via binding dev+ino file instance | — fix terverifikasi | FIXED (terverifikasi probe) |
| F5 | Runbook gate-0 masih self-declared invalid pada HEAD; secara desain fixed-point **dapat** dicapai (bukan cacat struktural), tetapi conveyor tidak pernah menjalankan freeze+regen sehingga gate merah permanen dalam praktik | Process defect | BERULANG (r12, r13, r14) |

Karena F1 adalah bypass lengkap terhadap control yang menjadi alasan utama merge hardening, dan F2 berarti positive chain tidak dapat didemonstrasikan pada HEAD, verdict keseluruhan **NO-GO** dengan syarat eksplisit di bagian 6.

## 1. Setup probe dan validitas harness

Probe lane (semua artefak di `%TEMP%\kasir-r14-probes\`, harness `setup.mjs`, `attacks.mjs`, `attacks2.mjs`, `attacks3.mjs`, hasil mentah `attack-results.json`, `attack2-results.json`, `attack3-results.json`):

1. Fixture produksi pre-migration dibuat dengan `tests/helpers/exact-money-pre-migration-fixture.ts`, installation identity `r14-probe-installation`, dan signing key epoch didaftarkan lewat `registerExactMoneyEvidenceSigningKey` (keypair ephemeral per-run; private key hanya ada di `runN/custody/`, di luar material yang attacker boleh tulis — konsisten dengan custody model).
2. Evidence digenerate lewat packaged operator entrypoint `src/db/exact-money-operator-entrypoint.ts` slice `em6` dengan `--evidence-signing-key-file` — exit 0 pada dua run independen (`setup.log`/`setup2.log`: `{"status":0,"fixtureSchemaVersion":24}`).
3. Setiap serangan kemudian dijalankan terhadap file database **yang sama secara inode** (mutasi in-place; restore byte-level memakai `writeFileSync` O_TRUNC yang mempertahankan inode — diverifikasi harness `harness-inode-stable`). Ini penting: probe round pertama menunjukkan copy file biasa selalu gagal di pemeriksaan file-instance *sebelum* logika signature tersentuh, sehingga probe berbasis copy tidak valid untuk menguji signature path.

**Validitas harness dibuktikan oleh positive control:** migrasi `em6-migrate` terhadap evidence yang tidak dimodifikasi **exit 0, schema 24→901** (`attack2-run.log`: `{"name":"positive-control","exit":0,"schemaAfter":901}`). Artinya lane produksi yang sah memang berfungsi pada HEAD, dan setiap kegagalan serangan di bawah disebabkan oleh kontrol keamanan, bukan harness yang rusak.

## 2. Repro serangan round 13 terhadap HEAD — keduanya fail-closed

### 2.1 Trigger-drop consistent forgery (repro persis round 13) — FIXED

Prosedur: forge `executionWindow` di semua artifact JSON, hitung ulang seluruh hash artifact, lalu dengan write access SQL murni: `DROP TRIGGER audit_events_no_update/no_delete`, tulis ulang `after_json` anchor secara konsisten (window + `artifactHashes` baru), perbaiki `payload_hash` (sha256 before+after — trivially forgeable, bukan security boundary), recreate trigger **byte-identical**.

Hasil round 13: exit 0 (forgery diterima). Hasil round 14 pada HEAD:

```
trigger-drop-consistent-forgery: exit 1, schema tetap 24
stderr: exact-money evidence trust anchor failed: operator evidence anchor signature
        does not verify against the owner-trusted signing key
```

Payload yang diubah tidak lagi cocok dengan signature Ed25519, dan attacker tidak memiliki private key owner. **Fix untuk serangan persis round 13 terverifikasi bekerja.**

### 2.2 Clone replay byte-identical — FIXED

`cpSync` byte-identical dari seluruh material (db + artifacts) ke dua direktori independen, migrasi dijalankan pada masing-masing:

```
clone-replay-a: exit 1 — artifact database file instance does not match the database file
clone-replay-b: exit 1 — (identik)
```

Pengukuran semantics filesystem host Windows/NTFS ini (`stat-semantics` probe): copy mendapat `ino` baru (`1407374889386534` → `5629499540048830`, `dev` sama), hardlink mempertahankan `ino`. Binding dev+ino di anchor (commit `34535ad` era hardening) memang membedakan copy dari file asli pada NTFS. Catatan: hardlink berbagi inode — tetapi hardlink secara semantik **adalah** file yang sama (mutasi lewat satu link terlihat di semua), sehingga ini konsisten dengan decision 0021: clone byte-identical adalah restore/rollback incident, bukan instalasi berbeda; evidence harus diregenerasi pada file yang benar-benar dimigrasikan. Ketegangan desain yang dicatat di round sebelumnya terselesaikan secara empiris: binding ini menolak copy, dan penolakan itu konsisten dengan model operasi di mana evidence selalu digenerate pada file target migrasi yang sebenarnya.

### 2.3 Serangan integritas lain yang juga fail-closed

| Serangan | Hasil | Pemeriksaan yang menolak |
|----------|-------|--------------------------|
| Hapus anchor rows (drop trigger, delete, recreate trigger byte-identical) | exit 1 | `no database-durable operator evidence anchor exists` |
| Hapus anchor rows tanpa recreate trigger | exit 1 | `audit immutability triggers are missing` |
| Transplant ke installation berbeda (`UPDATE installation_identity`) | exit 1 | `semantic snapshot artifact is not installation-bound` (bahkan sebelum trust anchor) |
| Forge anchor payload tanpa signature | exit 1 | `operator evidence signature must be an object` |
| Re-sign dengan kunci attacker + insert epoch row sendiri | insert gagal: `UNIQUE constraint failed: backup_key_epochs.key_kind`; migrasi exit 1 | fingerprint attacker bukan fingerprint trusted |
| Backdate `occurred_at` anchor ke luar window | exit 1 | `operator evidence anchor was not recorded inside the approved maintenance window` |

Catatan minor: kolom `occurred_at` tidak dilindungi signature (bukan bagian payload), tetapi window yang mengikatnya ada di dalam payload yang ditandatangani, jadi maleabilitasnya tidak memberi attacker keuntungan selama window check ada — dan window check terverifikasi aktif.

## 3. F1 — CRITICAL: bypass penuh trust anchor via substitusi kunci epoch

**Serangan ini adalah kelas yang persis sama dengan trigger-drop consistent forgery round 13** — attacker dengan write access SQL terhadap database produksi, tanpa akses ke private key owner — dan ia **berhasil penuh pada HEAD**.

### Prosedur (probe `key-substitution-resign`, `attacks3.mjs`, evidence `attack3-results.json`/`attack3-run.log`)

1. `UPDATE backup_key_epochs SET public_key_pem=<attacker-ed25519-pem> WHERE id=<active-signing-epoch>` — kolom `public_key_fingerprint` **sengaja tidak diubah**, tetap memuat fingerprint trusted owner. Tidak ada trigger/immutability control pada `backup_key_epochs`, dan tabel ini tidak dilindungi signature apa pun.
2. Forge artifact + window secara konsisten seperti serangan round 13.
3. Tulis ulang anchor: payload forged, lalu `evidenceSignature` dibentuk dengan shape yang sah — `keyEpochId` = id epoch asli, `publicKeyFingerprint` = **fingerprint trusted yang sebenarnya** (field ini attacker-controlled, attacker cukup menyalin nilai yang memang tersimpan di tabel), dan `signature` = signature Ed25519 valid atas payload forged memakai private key attacker.
4. Perbaiki `payload_hash`, recreate trigger byte-identical.
5. Operator menjalankan migrasi dengan `--trusted-evidence-signing-key-fingerprint` yang benar dari custody.

### Hasil

```
key-substitution-resign: exit 0, schemaAfter 901, stderr kosong
```

**Migrasi commit penuh 24→901 atas evidence yang sepenuhnya forged.** Kontrol membuktikan ini bukan artefak harness: forgery identik yang di-sign dengan kunci attacker *tanpa* substitusi pem (`resign-without-substitution-control`) ditolak persis di signature check (`exit 1 — signature does not verify`), jadi signature verification memang aktif dan berjalan — ia hanya memverifikasi terhadap kunci yang salah.

### Root cause

`assertEvidenceSignature` di `src/db/exact-money-trust-anchor.ts`:

- melakukan lookup `backup_key_epochs` **berdasarkan kolom `public_key_fingerprint` yang tersimpan** (`WHERE key_kind='signing' AND public_key_fingerprint=?`),
- lalu memverifikasi signature terhadap `public_key_pem` **dari row yang sama**,
- tetapi **tidak pernah me-recompute fingerprint dari pem** dan membandingkannya dengan kolom fingerprint (atau dengan trusted fingerprint operator).

Akibatnya binding fingerprint→kunci sepenuhnya bergantung pada integritas kolom database yang berada dalam jangkauan tulis attacker — trust anchor yang seharusnya menjadi root-of-trust justru menaruh root-nya di dalam sistem yang diserang. Fingerprint dari custody eksternal hanya dipakai sebagai *kunci lookup*, bukan sebagai *nilai yang diverifikasi terhadap key material*. Ini cacat desain verifikasi, bukan sekadar hardening yang kurang.

### Relasi terhadap threat model yang terdokumentasi

`exact-money-operator-entrypoint.ts` baris ~61 mendokumentasikan bahwa "host attacker able to rewrite both artifacts and database/audit remains outside this same-host trust boundary". Namun round 13 secara eksplisit men-NO-GO-kan trigger-drop consistent forgery — attacker kelas yang persis sama — dan wave hardening di-merge untuk menutupnya; owner dan conveyor dengan demikian sudah memutuskan kelas attacker ini **in-scope** untuk control ini. Jika keputusan itu berubah (kelas ini diterima sebagai accepted-risk boundary), itu harus keputusan owner eksplisit yang baru, bukan diasumsikan — karena fix yang di-ship memberi kesan perlindungan yang secara empiris tidak ada.

### Ruang perbaikan minimal (bukan implementasi — lane ini read-only)

1. Di `assertEvidenceSignature`: recompute `ed25519PublicKeyFingerprint(public_key_pem)` dari row dan wajibkan `=== trustedFingerprint` — substitusi pem langsung mati karena fingerprint pem attacker tidak akan pernah sama dengan fingerprint trusted (preimage resistance sha256).
2. Pertimbangkan immutability/integrity control untuk `backup_key_epochs` (trigger atau hash-chain), sebagai defense-in-depth — meskipun (1) saja sudah cukup secara kriptografis.
3. Regression test adversarial untuk persis prosedur probe ini (substitusi pem + re-sign) harus masuk suite, bukan hanya klaim di dokumen.

## 4. F2 — Positive chain proof merah pada HEAD

`node scripts/prove-exact-money-positive-chain.ts <root>` pada HEAD:

```
positive-chain proof failed: evidence-em6 did not pass: schema after step is 24, expected 23
```

Analisis dengan evidence commit:

- Fixture EM0 sengaja track schema aplikasi terkini (commit `c0ace4f` "EM0 fixture tracks current schema instead of pinned v18"). Schema v24 (`applyReceivablesOutstandingProjectionMigration`) masuk lewat `12433ff` di wave perf/projection (`3fed9f0`), yang merge **sebelum** hardening `879a8d8`.
- Proof masih mengekspektasikan `evidence('em6', 23)` — baik pada HEAD maupun pada commit hardening `879a8d8` itu sendiri (diverifikasi via `git show`). Artinya positive chain **tidak pernah bisa pass pada HEAD maupun pada state merge hardening** terhadap fixture current; klaim "positive chain sudah PASS independen" tidak konsisten dengan state HEAD dan kemungkinan dijalankan pada tree lain/sebelum wave perf, atau dengan fixture yang dipin manual.
- Penting: ini **bukan** kegagalan migration itu sendiri — positive control probe saya membuktikan migrasi em6 pada fixture schema 24 berhasil exit 0→901 dan operator evidence generation juga pass di schema 24. Yang rusak adalah **harness verifikasi**: ekspektasi proof tidak ikut bergerak ketika schema aplikasi bergerak. Tepatnya ini adalah regression-of-fix dalam arti gate: wave terakhir (perf) memutus gate verifikasi utama tanpa ada yang memperbaikinya, dan wave hardening tidak menangkapnya karena proof tidak dijalankan pada state merge.

Konsekuensi: bahkan jika F1 diperbaiki besok, tidak ada demonstrasi positive chain end-to-end yang sah pada HEAD sampai proof diselaraskan dengan schema 24 (atau fixture/expektasi diputuskan owner sesuai baseline produksi yang sebenarnya).

## 5. Regression-of-fix scan wave terakhir

- `git log 879a8d8..HEAD` terhadap `src/db/exact-money-production-migration.ts`, `exact-money-trust-anchor.ts`, `exact-money-operator-entrypoint.ts`, proof script, dan chain test: **kosong** — tidak ada wave setelah hardening yang menyentuh security boundary; boundary tidak di-regress oleh wave terakhir. (Merahnya positive chain justru berasal dari wave perf yang lebih tua, lihat F2.)
- `8455592` memperluas regex pesan error pada test exact sale (`|precision unsupported`) — invariant tetap utuh (throws + nol row ter-post); benign.
- `648a356` (EM-7 writer release timing) dan wave accessibility: tidak menyentuh boundary uang/evidence.
- `npm run verify` penuh tidak dapat dijalankan di lane ini: worktree tidak memiliki `node_modules` dan `check-exact-money-static` gagal `ERR_MODULE_NOT_FOUND` — ini keterbatasan environment lane, bukan temuan kode. Verification berskala penuh tetap wajib dijalankan lane implementasi sebelum merge fix F1/F2.

## 6. Runbook gate-0: penilaian struktur validity-rule (fixed-point problem)

Struktur rule saat ini (`docs/ops/exact-money-production-migration-runbook.md` bagian 1): runbook valid pada implementation baseline `0102aad` dan descendant dokumentasi selama `git diff baseline HEAD -- src scripts package.json package-lock.json` **kosong**; invalid segera pada commit pertama yang mengubah implementation surface.

Penilaian: **ini bukan cacat desain fixed-point.** `docs/` sengaja berada di luar implementation surface, sehingga fixed-point dapat dicapai secara exact: freeze implementation di commit X, jalankan seluruh verifikasi pada X, regenerate runbook, commit sebagai child dokumentasi-only X+1 — diff implementation surface X→X+1 tetap kosong, runbook sah pada release commit. Prosedur ini well-defined dan tidak self-referensial.

Yang cacat adalah **proses conveyor-nya**: tidak ada lane freeze+regen yang benar-benar berjalan, sehingga tiga round berturut-turut (r12 baseline, r13, r14) menemukan runbook self-declared invalid pada HEAD — pada HEAD sekarang runbook bahkan masih pinned ke `0102aad` era round 12 dan masih mengutip boundary NO-GO round 12 (trigger-drop forgery/clone replay) tanpa memuat hardening decision 0020/0021 sama sekali. Gate yang secara desain sah tetapi secara operasi merah permanen adalah noise: operator tidak pernah bisa memenuhinya, sehingga gate berhenti menjadi sinyal. Rekomendasi: jadikan "freeze implementation → regen runbook → verifikasi final" langkah eksplisit terakhir conveyor sebelum cutover, dan jangan menilai staleness harian runbook sebagai regression — nilai hanya pada candidate release commit.

## 7. Verdict dan syarat eksplisit

**NO-GO.** Tiga syarat sebelum GO dapat dipertimbangkan ulang:

1. **Fix F1 (wajib, critical):** verifikasi signature trust anchor harus me-recompute fingerprint dari `public_key_pem` epoch dan mengikatnya ke trusted fingerprint custody — bukan mempercayai kolom fingerprint tersimpan. Regression test adversarial untuk substitusi kunci (probe round 14 ini dapat dijadikan template persis) harus masuk suite permanen.
2. **Fix F2 (wajib):** positive chain proof harus diselaraskan dengan schema produksi current (24) dan dijalankan hijau pada candidate commit; conveyor harus gagal-keras bila proof merah pada setiap merge ke integration branch, supaya drift harness terdeteksi pada wave yang menyebabkannya, bukan dua round audit kemudian.
3. **Proses (wajib sebelum cutover, bukan blocker kode):** freeze+regen runbook sebagai langkah release eksplisit; runbook hasil regen harus memuat boundary post-hardening dan hasil audit round 14.

Yang sudah terbukti bekerja pada HEAD dan tidak perlu diulang: repro persis round 13 (trigger-drop consistent forgery) fail-closed dengan error signature; clone replay byte-copy fail-closed dengan file-instance binding; penghapusan anchor dalam segala varian fail-closed; window enforcement aktif; positive control migration 24→901 berfungsi. Perbaikan hardening wave nyata untuk serangan yang persis dirancang untuk ditolaknya — tetapi root-of-trust-nya masih berada dalam jangkauan tulis attacker yang sama, dan itu harus ditutup sebelum evidence chain ini boleh disebut trusted.

## Lampiran: reproduksibilitas

- Harness: `%TEMP%\kasir-r14-probes\{setup.mjs,attacks.mjs,attacks2.mjs,attacks3.mjs}`; evidence mentah: `attack-results.json`, `attack2-results.json`, `attack3-results.json`, `attack-run.log`, `attack2-run.log`, `attack3-run.log`, `operator-result.json` per run.
- Urutan repro bypass F1: `node setup.mjs <fresh-root>` (≈2 menit: fixture + evidence sah) lalu `node attacks3.mjs <fresh-root>`; baris pertama output adalah `{"name":"key-substitution-resign","exit":0,"schemaAfter":901}`.
- Semua migrasi diuji lewat packaged CLI dengan `--trusted-evidence-signing-key-fingerprint` yang benar dari custody file; tidak ada patching artifact/hash di luar prosedur serangan yang didokumentasikan per skenario, dan tidak ada wrapper di sekitar gate.
