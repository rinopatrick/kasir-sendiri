# Dependency Security Audit — 2026-12

**Lane:** `audit-dependency-security`  
**Sifat:** read-only audit terhadap implementation surface. `src/`, `scripts/`, `package.json`, dan `package-lock.json` tidak diubah. Tidak ada dependency yang ditambah, diupdate, atau dihapus.  
**Tanggal evidence:** 2026-12-17  
**Base lane:** `origin/main`; HEAD awal lane `50779a0`  
**Relasi audit sebelumnya:** dokumen ini membangun di atas `docs/reviews/security-posture-review-2026-12.md`, khususnya SP-07 dan catatan verifikasi supply chain. Audit ini tidak mengulang seluruh application-security posture; fokusnya dependency tree, CVE, maintenance, lifecycle script, bloat, pinning, dan governance dependency.

## Verdict ringkas

**Tidak ada CVE npm yang diketahui pada snapshot lockfile saat ini.** `npm audit --json` melaporkan `0` vulnerabilities dari `53` package-lock entries. Production runtime npm sangat kecil (`react`, `react-dom`, `scheduler` sebagai paket non-root menurut `npm ls --omit=dev`). Lockfile v3 juga kuat secara pinning: seluruh 53 entries punya exact version, `resolved`, dan `integrity`.

Risiko utama bukan CVE aktif, melainkan **supply-chain governance**: install script tidak fail-closed di CI/local default, runtime Node/Electron production masih floating dibanding artifact ideal, dan cadence update/signature/provenance belum menjadi gate eksplisit. Tidak ditemukan dependency direct yang abandoned atau deprecated. Tidak ada bloat runtime yang layak dipangkas; sebagian besar lock inventory adalah dev-only optional platform binaries.

## Evidence commands

Commands read-only/non-mutating terhadap package files yang dijalankan di worktree lane:

```text
npm audit --json
npm ci --ignore-scripts --no-audit --no-fund
npm audit signatures
npm ls --omit=dev --all
npm ls --depth=1 --all
npm view <package> scripts --json
```

Catatan environment:

- Node lokal evidence: `v26.12.1`; npm `11.12.0`.
- `npm ci --ignore-scripts --no-audit --no-fund` memasang **27 packages** pada Windows tanpa mengubah `package.json`/`package-lock.json`. Perbedaan 27 installed vs 53 lock entries wajar karena lockfile memuat metadata optional packages untuk banyak OS/CPU; hanya subset platform Windows yang terpasang.
- Sebelum dependency terpasang, `npm audit signatures` tidak dapat menilai apa pun (`found no dependencies`). Setelah `npm ci`, hasilnya: **27 packages have verified registry signatures; 16 packages have verified attestations**.

## Ringkasan temuan risk-ranked

| ID | Risk | Status | Temuan |
|---|---:|---|---|
| DS-01 | **Medium** | Open | Lifecycle install scripts tidak fail-closed: CI memakai `npm ci` tanpa `--ignore-scripts`, tidak ada `.npmrc`/policy repo, dan satu dependency optional (`fsevents`) memang memiliki `install: node-gyp rebuild`. |
| DS-02 | **Medium** | Open, kelanjutan SP-07 | Runtime production/artifact belum exact-pinned end-to-end: `engines` hanya range Node `>=26.0.0 <27.0.0`, CI memakai floating `node-version: '26'`, dan packaging Electron/installer production belum menjadi artifact reproducible/signed yang dapat diverifikasi. |
| DS-03 | **Low** | Open | Update cadence tertinggal pada beberapa dev toolchain direct/transitive meskipun tanpa CVE aktif: `vite` 8.4.1 vs latest 8.4.4, `playwright-core` 1.65.2 vs 1.66.0, `@types/node` 26.6.11 vs 26.6.12, `@types/react` 19.3.3 vs 19.3.4, `typescript` 5.9.3 vs latest major 7.0.2. |
| DS-04 | **Low** | Open | Maintenance concentration/staleness pada beberapa transitive infrastructure packages, terutama `fsevents` (release terakhir 2023-08, repo push terakhir 2024-09), `fdir` (release/repo 2025-08), dan `detect-libc` (release/repo 2025-10). Tidak ada bukti abandonment direct dependency. |
| DS-05 | **Low** | Open | Audit gate hanya `npm audit --audit-level=high`; tidak ada gate registry signatures/attestations, release-age policy, atau lockfile-diff review checklist yang dieksekusi CI. Moderate/low advisory dapat masuk tanpa keputusan eksplisit. |
| DS-06 | **Informational** | Accepted/no action now | Tidak ada dependency bloat runtime yang high-confidence dapat dipangkas. Inventory besar terutama dev-only optional native binaries; production dependency npm tetap minimal. |

## DS-01 — Lifecycle install scripts tidak fail-closed

**Risk:** Medium  
**Kategori:** supply-chain execution, CI/developer machine compromise

### Evidence

- CI memasang dependency dengan `npm ci` biasa di `.github/workflows/ci.yml` lines 34, 57, 80, dan 113.
- Audit dependency di CI ada (`npm audit --audit-level=high`, line 40), tetapi itu advisory matching, bukan kontrol eksekusi script.
- Tidak ada `.npmrc`, `.yarnrc.yml`, atau policy file setara di root repo yang menetapkan `ignore-scripts=true` atau allowlist script.
- `package-lock.json` menandai `fsevents@2.3.3` dengan `hasInstallScript: true` (`node_modules/fsevents`, sekitar line 429). Registry manifest memuat:

```json
{
  "install": "node-gyp rebuild",
  "prepublishOnly": "npm run build"
}
```

- Pada Windows evidence install dengan `--ignore-scripts`, scan installed packages tidak menemukan consumer lifecycle `preinstall`/`install`/`postinstall` yang dieksekusi. `fsevents` juga tidak terpasang di Windows karena optional macOS-only. Namun risk policy tetap ada untuk developer macOS dan perubahan dependency masa depan.
- `csstype` memiliki `prepublish` dan `lightningcss` memiliki `prepare` di package manifest, tetapi script tersebut umumnya lifecycle publish/pack/git-dependency, bukan consumer install dari registry; tidak diperlakukan sebagai eksekusi consumer saat ini.

### Threat scenario

Dependency baru atau transitive update berisi lifecycle script berbahaya. Karena `npm ci` default menjalankan scripts, script itu dapat mengeksekusi kode pada CI runner atau mesin developer sebelum audit/review sempat menilai package. Pada POS lokal, runner/developer machine dapat memegang signing keys, artifact installer, atau credentials deployment; dampaknya melampaui test environment.

### Rekomendasi

1. Jadikan scriptless install default: `npm ci --ignore-scripts --no-audit --no-fund` di CI dan dokumentasi developer. Bila package masa depan benar-benar memerlukan native build, tambahkan allowlist eksplisit per package, bukan blanket enable.
2. Tambahkan repo-level policy saat freeze dependency dibuka: `.npmrc` dengan `ignore-scripts=true`, plus exception procedure terdokumentasi. Saat ini file package/config frozen sehingga rekomendasi saja, tidak diubah.
3. Pertahankan pemakaian package prebuilt bila memungkinkan. Rolldown/lightningcss sekarang memakai optional native prebuilt packages tanpa consumer install script; model itu lebih aman daripada node-gyp ad hoc.
4. Review lifecycle scripts pada setiap lockfile diff, terutama `preinstall`, `install`, `postinstall`, dan native build chains.

## DS-02 — Runtime production/artifact belum exact-pinned end-to-end

**Risk:** Medium  
**Kategori:** reproducibility, runtime supply chain, installer provenance  
**Relasi:** kelanjutan dan pendalaman SP-07 dari `security-posture-review-2026-12.md`; bukan temuan duplikat baru.

### Evidence

- `package.json` line 24 hanya membatasi Node dengan range `>=26.0.0 <27.0.0`.
- CI memakai `node-version: '26'` di `.github/workflows/ci.yml`, sehingga patch/minor runtime yang dipakai runner dapat bergerak sesuai resolver toolchain.
- Evidence lokal kebetulan memakai Node `26.12.1`, tetapi tidak ada artifact manifest yang membuktikan production harus versi itu.
- Audit sebelumnya SP-07 sudah mencatat bahwa `node:sqlite`, API backup SQLite, dan packaging Electron/installer belum dibuktikan/dipin sebagai production artifact. Kondisi package surface masih sama pada lane ini.
- `package-lock.json` mengunci npm packages dengan exact versions, tetapi lockfile npm tidak mengunci Node runtime, SQLite builtin behavior, OS-native installer, atau Electron runtime.

### Threat scenario

Installer toko dibuat pada patch Node/Electron berbeda dari environment test. Perbedaan `node:sqlite`, ABI native, filesystem durability, atau behavior backup menyebabkan bug yang tidak reproducible dari lockfile npm. Saat incident restore, operator tidak memiliki exact runtime manifest untuk strict same-version recovery.

### Rekomendasi

1. Pin exact Node/Electron runtime per release artifact, bukan hanya semver range. Simpan version manifest di installer/release metadata.
2. Buat installer reproducible atau minimal signed/hash-manifested, dengan binary/runtime bill of materials yang dapat diverifikasi sebelum restore/rollback.
3. Tambahkan runtime behavior matrix untuk `node:sqlite` backup/restore pada versi exact yang didukung.
4. Pertahankan `engines` sebagai compatibility envelope, tetapi jangan memperlakukannya sebagai artifact pin.

## DS-03 — Update cadence tertinggal pada dev toolchain

**Risk:** Low  
**Kategori:** maintenance debt, future CVE exposure

### Evidence registry snapshot

| Package | Locked | Latest npm saat audit | Catatan reachability |
|---|---:|---:|---|
| `vite` | 8.4.1 | 8.4.4 | dev/build server; direct dev dependency |
| `playwright-core` | 1.65.2 | 1.66.0 | browser QA only; direct dev dependency |
| `@types/node` | 26.6.11 | 26.6.12 | type-only dev dependency |
| `@types/react` | 19.3.3 | 19.3.4 | type-only dev dependency |
| `@types/react-dom` | 19.3.0 | 19.3.0 | current |
| `typescript` | 5.9.3 | 7.0.2 | compiler direct dev dependency; major drift besar |
| `@vitejs/plugin-react` | 6.3.1 | 6.3.1 | current |
| `react`/`react-dom` | 19.3.1 | 19.3.1 | current |
| `postcss` | 8.5.34 | 8.5.35 | transitive via Vite |
| `rolldown` | 1.3.4 | 1.5.1 | transitive via Vite, exact range Vite `~1.3.4` membatasi update independen |
| `@rolldown/pluginutils` | 1.1.1 | 1.1.2 | transitive |
| `undici-types` | 8.9.0 | 8.14.1 | transitive type package |

Tidak satu pun versi locked di atas memiliki advisory aktif menurut `npm audit` pada snapshot ini. Karena itu temuan ini **bukan** keharusan update segera; ini debt cadence yang harus ditriase terkontrol setelah freeze dibuka.

### Rekomendasi

1. Setelah freeze dibuka, buat lane dependency-update terpisah dengan lockfile diff review, changelog review, `npm run verify`, dan browser QA bila build toolchain berubah.
2. Prioritaskan patch/minor direct dev toolchain (`vite`, `playwright-core`, type packages) sebelum major migration TypeScript.
3. Untuk transitive packages, update melalui parent (`vite`) bila memungkinkan; jangan override transitive tanpa alasan security yang jelas.
4. Terapkan release-age policy (misalnya tunggu 7 hari untuk non-security update) agar tidak mengejar `latest` yang belum teruji ecosystem.

## DS-04 — Maintenance concentration/staleness pada transitive infrastructure

**Risk:** Low  
**Kategori:** abandoned/unmaintained dependency watch

### Evidence

Tidak ada direct dependency yang deprecated menurut registry metadata. Tidak ada package locked yang memiliki field deprecated. Aktivitas upstream utama masih kuat: React, Vite, Rolldown, Playwright, TypeScript, PostCSS, lightningcss, picomatch, source-map-js, dan tinyglobby semuanya menunjukkan aktivitas repository pada Desember 2026 atau release aktif.

Watchlist yang perlu dipantau:

| Package | Evidence | Risk interpretation |
|---|---|---|
| `fsevents@2.3.3` | Release npm terakhir 2023-08-21; repo push terakhir 2024-09-03; optional macOS-only transitive Vite; punya install script | Paling mendekati kriteria stale, tetapi package mature/stable dan tidak berjalan pada Windows production target. Pantau, jangan panic-upgrade tanpa parent Vite. |
| `fdir@6.5.0` | Release/repo sekitar 2025-08; single-maintainer ecosystem | Tidak abandoned; aktivitas lebih tua dibanding peers. Transitive via `tinyglobby`. |
| `detect-libc@2.1.2` | Release/repo sekitar 2025-10; single-maintainer | Tidak abandoned; scope kecil, tetapi native-loader selection penting untuk lightningcss. |
| `lightningcss` ecosystem | npm latest/release 2026-07-20, repo aktif 2026-12-15 | Repo aktif meski release cadence agak lama. Bukan abandoned. |
| `postcss`, `source-map-js`, `tinyglobby` | npm maintainer count rendah tetapi repo aktif | Bus factor lebih tinggi daripada org-backed packages; tetap monitor. |

### Rekomendasi

1. Tambahkan dependency health review berkala yang membedakan: deprecated eksplisit, archived repo, no commits >12 bulan, no release >18 bulan, dan single-maintainer bus factor.
2. Jangan memangkas/upstream-patch transitive native packages tanpa koordinasi parent (`vite`, `rolldown`, `lightningcss`, `tinyglobby`).
3. Bila Vite menghapus/mengganti `fsevents` atau native loader chain, prioritaskan adoption setelah kompatibilitas terbukti.

## DS-05 — Dependency security gate belum lengkap

**Risk:** Low  
**Kategori:** security governance / CI policy

### Evidence

- CI menjalankan `npm audit --audit-level=high` hanya pada job verify; job lain tidak mengulang audit, tetapi dependency install sama.
- Threshold `high` berarti moderate/low advisory tidak memfailkan pipeline. Ini dapat diterima bila ada triage eksplisit, tetapi saat ini tidak terlihat mekanisme deferral dengan reason/review date di repo.
- `npm audit signatures` tidak ada di CI. Pada evidence lokal setelah install, 27/27 installed packages punya verified registry signatures dan 16/27 punya verified attestations.
- Tidak ada policy release-age/minimum-release-age di npm config karena file config tersebut tidak ada.
- Dokumen arsitektur/CI sudah menyebut audit, tetapi belum ada checklist lockfile-diff review yang mencakup ownership, maintenance, lifecycle script, provenance, dan transitive graph sebagaimana direkomendasikan SP-07.

### Rekomendasi

1. Tambahkan `npm audit signatures` pada CI setelah `npm ci`; pertimbangkan output `--json --include-attestations` sebagai artifact audit release.
2. Tetapkan policy triage untuk moderate/low: fail atau document deferral dengan alasan, owner, dan review date.
3. Tambahkan release-age policy untuk dependency non-security saat tooling npm/repo config mendukung atau melalui checklist manual.
4. Pada PR yang mengubah `package-lock.json`, wajibkan reviewer menjawab: siapa owner package baru, apakah ada lifecycle script, apakah native binary bertambah, apakah signatures/attestations valid, dan apakah dependency runtime production bertambah.

## DS-06 — Dependency bloat assessment

**Risk:** Informational  
**Kategori:** dependency minimization

### Evidence

Inventory dependency tree lengkap ada di bagian berikutnya. Hasil utama:

- Lockfile memiliki 53 package entries: 24 non-optional dan 29 optional menurut metadata lockfile.
- 50 entries ditandai dev; hanya 3 non-root entries yang non-dev dalam classification lockfile (`react`, `react-dom`, `scheduler`). Metadata `npm audit` melaporkan `prod: 4`; angka itu tidak directly comparable karena npm menghitung relasi dependency graph berbeda dari flag `dev` lockfile.
- `npm ls --omit=dev --all` menunjukkan production tree non-root hanya:

```text
react-dom@19.3.1
├── react@19.3.1 deduped
└── scheduler@0.28.0
react@19.3.1
```

- Pada Windows, hanya 27 packages terpasang; sebagian besar 29 optional entries lockfile adalah native binaries platform lain dan tidak hadir di runtime Windows.
- Direct usage terbukti: React/ReactDOM dipakai luas di `src/client`; `vite` dan `@vitejs/plugin-react` dipakai `vite.config.ts`; `playwright-core` dipakai browser QA; TypeScript/types diperlukan toolchain typed codebase.
- Vite/plugin-react memiliki optional peer dependencies seperti `sass`, `less`, `terser`, `yaml`, `tsx`, `jiti`, `esbuild`, dan babel/oxc optional transform packages, tetapi mereka **tidak masuk lockfile/installed tree** karena fitur tersebut tidak dipakai. Ini positif untuk minimization.

### Kesimpulan bloat

Tidak ada package high-confidence yang dapat dipangkas sekarang. Production npm dependency sudah minimal. Kandidat bloat yang tampak besar (`@rolldown/binding-*`, `lightningcss-*`) adalah optional platform matrix dan tidak semuanya terpasang/ship pada satu host. Risiko yang tersisa adalah packaging production harus tetap memisahkan dev dependencies dari runtime artifact; jangan mem-bundle seluruh `node_modules` development ke installer.

## Inventory dependency tree lengkap

### Direct dependencies root

**Runtime production direct:**

| Package | Version | Pin status |
|---|---:|---|
| `react` | 19.3.1 | exact di `package.json` dan lockfile |
| `react-dom` | 19.3.1 | exact di `package.json` dan lockfile |

**Development direct:**

| Package | Version | Peran |
|---|---:|---|
| `@types/node` | 26.6.11 | Node type definitions |
| `@types/react` | 19.3.3 | React type definitions |
| `@types/react-dom` | 19.3.0 | ReactDOM type definitions |
| `@vitejs/plugin-react` | 6.3.1 | React plugin untuk Vite |
| `playwright-core` | 1.65.2 | Browser QA tanpa auto-download browser |
| `typescript` | 5.9.3 | Compiler/typechecker |
| `vite` | 8.4.1 | Client dev/build toolchain |

### Dependency graph utama

```text
kasir-sendiri
├── react@19.3.1
├── react-dom@19.3.1
│   ├── react@19.3.1 (deduped)
│   └── scheduler@0.28.0
├── @types/node@26.6.11
│   └── undici-types@8.9.0
├── @types/react@19.3.3
│   └── csstype@3.2.4
├── @types/react-dom@19.3.0
│   └── @types/react@19.3.3 (deduped)
├── @vitejs/plugin-react@6.3.1
│   ├── @rolldown/pluginutils@1.1.1
│   └── vite@8.4.1 (deduped)
├── playwright-core@1.65.2
├── typescript@5.9.3
└── vite@8.4.1
    ├── lightningcss@1.33.0
    │   ├── detect-libc@2.1.2
    │   └── lightningcss-<platform>@1.33.0 optional matrix
    ├── picomatch@4.0.7
    ├── postcss@8.5.34
    │   ├── nanoid@3.3.20
    │   ├── picocolors@1.1.1
    │   └── source-map-js@1.3.0
    ├── rolldown@1.3.4
    │   ├── @oxc-project/types@0.160.0
    │   ├── @rolldown/pluginutils@1.1.1
    │   └── @rolldown/binding-<platform>@1.3.4 optional matrix
    ├── tinyglobby@0.2.17
    │   ├── fdir@6.5.0
    │   └── picomatch@4.0.7
    ├── fsevents@2.3.3 optional macOS-only
    └── napi-windows-process-start-time@0.1.0 optional Windows-only
```

### Complete lockfile package inventory

Format: `package@version — scope/status/license`.

#### Non-optional runtime production (3)

- `react@19.3.1 — prod/required/MIT`
- `react-dom@19.3.1 — prod/required/MIT`
- `scheduler@0.28.0 — prod/required/MIT`

#### Non-optional development/toolchain (21)

- `@oxc-project/types@0.160.0 — dev/required/MIT`
- `@rolldown/pluginutils@1.1.1 — dev/required/MIT`
- `@types/node@26.6.11 — dev/required/MIT`
- `@types/react@19.3.3 — dev/required/MIT`
- `@types/react-dom@19.3.0 — dev/required/MIT`
- `@vitejs/plugin-react@6.3.1 — dev/required/MIT`
- `csstype@3.2.4 — dev/required/MIT`
- `detect-libc@2.1.2 — dev/required/Apache-2.0`
- `fdir@6.5.0 — dev/required/MIT`
- `lightningcss@1.33.0 — dev/required/MPL-2.0`
- `nanoid@3.3.20 — dev/required/MIT`
- `picocolors@1.1.1 — dev/required/ISC`
- `picomatch@4.0.7 — dev/required/MIT`
- `playwright-core@1.65.2 — dev/required/Apache-2.0`
- `postcss@8.5.34 — dev/required/MIT`
- `rolldown@1.3.4 — dev/required/MIT`
- `source-map-js@1.3.0 — dev/required/BSD-3-Clause`
- `tinyglobby@0.2.17 — dev/required/MIT`
- `typescript@5.9.3 — dev/required/Apache-2.0`
- `undici-types@8.9.0 — dev/required/MIT`
- `vite@8.4.1 — dev/required/MIT`

#### Optional platform/native matrix (29)

Rolldown optional bindings, semua version `1.3.4`, dev/optional/MIT:

- `@rolldown/binding-android-arm-eabi`
- `@rolldown/binding-android-arm64`
- `@rolldown/binding-darwin-arm64`
- `@rolldown/binding-darwin-x64`
- `@rolldown/binding-freebsd-x64`
- `@rolldown/binding-linux-arm-gnueabihf`
- `@rolldown/binding-linux-arm64-gnu`
- `@rolldown/binding-linux-arm64-musl`
- `@rolldown/binding-linux-ppc64-gnu`
- `@rolldown/binding-linux-s390x-gnu`
- `@rolldown/binding-linux-x64-gnu`
- `@rolldown/binding-linux-x64-musl`
- `@rolldown/binding-openharmony-arm64`
- `@rolldown/binding-wasm32-wasi`
- `@rolldown/binding-win32-arm64-msvc`
- `@rolldown/binding-win32-x64-msvc`

LightningCSS optional bindings, semua version `1.33.0`, dev/optional/MPL-2.0:

- `lightningcss-android-arm64`
- `lightningcss-darwin-arm64`
- `lightningcss-darwin-x64`
- `lightningcss-freebsd-x64`
- `lightningcss-linux-arm-gnueabihf`
- `lightningcss-linux-arm64-gnu`
- `lightningcss-linux-arm64-musl`
- `lightningcss-linux-x64-gnu`
- `lightningcss-linux-x64-musl`
- `lightningcss-win32-arm64-msvc`
- `lightningcss-win32-x64-msvc`

Other optional entries:

- `fsevents@2.3.3 — dev/optional/MIT — macOS-only, install script present`
- `napi-windows-process-start-time@0.1.0 — dev/optional/MIT — Windows-only helper`

## Version pinning dan integrity status

| Kontrol | Status | Evidence |
|---|---|---|
| Direct dependency pinning | **Strong** | Semua direct dependencies di `package.json` memakai exact versions tanpa `^`/`~`. |
| Transitive pinning | **Strong** | `package-lock.json` v3 mengunci exact version untuk 53 entries. |
| Registry URL pinning | **Strong** | 53/53 entries memiliki `resolved` URL. |
| Integrity hash | **Strong** | 53/53 entries memiliki `integrity` hash. |
| Lockfile consistency | **Pass** | `npm ci --ignore-scripts --no-audit --no-fund` sukses memasang locked tree tanpa mengubah package files. |
| Runtime Node pin | **Weak** | Hanya range `>=26.0.0 <27.0.0`; CI floating `node-version: '26'`. |
| Registry signatures | **Pass untuk installed Windows subset** | 27/27 installed packages verified; 16/27 verified attestations. Tidak menilai optional packages platform lain yang tidak terpasang. |
| Lifecycle script policy | **Weak** | Tidak ada fail-closed repo/CI policy; lihat DS-01. |

## Known CVE status

Snapshot `npm audit --json`:

```json
{
  "vulnerabilities": {
    "info": 0,
    "low": 0,
    "moderate": 0,
    "high": 0,
    "critical": 0,
    "total": 0
  },
  "dependencies": {
    "prod": 4,
    "dev": 50,
    "optional": 29,
    "peer": 0,
    "peerOptional": 0,
    "total": 53
  },
  "vulnerablePackageCount": 0
}
```

Interpretasi:

- Tidak ada dependency dengan CVE/advisory npm yang diketahui pada snapshot ini.
- `npm audit` tidak membuktikan absence of compromise, tidak menilai malicious package baru tanpa advisory, dan tidak menilai runtime builtin seperti `node:sqlite`.
- Angka `prod: 4` dari metadata audit tidak identik dengan tiga non-root lock entries non-dev; jangan membacanya sebagai ada production package keempat yang hidden tanpa melihat graph. `npm ls --omit=dev --all` adalah evidence tree yang lebih jelas.

## Prioritas rekomendasi

1. **P0 saat freeze dibuka / sebelum production packaging:** tutup DS-01 dengan scriptless default dan lifecycle allowlist eksplisit.
2. **P0 sebelum release production:** tutup DS-02 bersama SP-07: exact runtime pin, signed/hash-manifested installer, runtime BOM, dan SQLite behavior matrix.
3. **P1 cadence berikutnya:** tambahkan signature/attestation gate, lockfile-diff security checklist, release-age policy, dan triage deferral terdokumentasi (DS-05).
4. **P1 dependency-update lane terpisah:** update patch/minor toolchain secara terkontrol, lalu rencanakan major TypeScript terpisah (DS-03).
5. **P2 monitoring:** pantau stale/single-maintainer transitive packages, terutama `fsevents`, `fdir`, dan `detect-libc` (DS-04).
6. **No action sekarang:** jangan prune dependency hanya karena lock inventory terlihat besar; production npm tree sudah minimal (DS-06).

## Freeze dan batasan lane

- Tidak ada perubahan `src/`, `scripts/`, `package.json`, atau `package-lock.json`.
- Dependency installation dilakukan hanya untuk evidence/verification memakai `npm ci --ignore-scripts --no-audit --no-fund`; package files tetap untouched.
- Semua remediation di atas adalah rekomendasi, bukan perubahan implementation.
- Tidak ada push.

## Kesimpulan

Dependency posture npm KasirSendiri saat ini **lebih kuat dari rata-rata aplikasi lokal**: direct pinning exact, lockfile integrity lengkap, production tree kecil, zero known CVE, signatures valid pada installed subset, dan tidak ada deprecated/abandoned direct dependency. Namun production supply-chain readiness **belum selesai** karena eksekusi lifecycle scripts masih default-open, runtime/installer tidak exact-pinned end-to-end, dan provenance/cadence governance belum menjadi gate eksplisit. Risiko ini harus ditutup sebagai hardening release, bukan dengan update dependency reaktif di lane freeze ini.
