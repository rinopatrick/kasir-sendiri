# Identity Branch Reconciliation — 2026-12

- **Lane:** `chore/identity-reconciliation`
- **Base:** `origin/main` = `0102aad798c757ad4e2af66ad632dfab8486cdc2` (`0102aad`, 2026-12-14, `merge: proof/positive-chain-e2e`)
- **Tanggal evidence:** 2026-12-14
- **Sifat review:** read-only terhadap branch lama; tidak ada cherry-pick/merge branch lama ke lane ini.

## 1. Verdict akhir

**Tidak ada kerja yang perlu di-port.**

- `feat/identity-recovery-complete` **fully superseded** oleh `feat/identity-recovery-completion` yang sudah merged. Semua commit branch ini punya stable patch-id yang sama persis dengan commit counterpart di `origin/main`, dan blob akhir ketiga file yang diubah branch bit-identical dengan `origin/main`.
- `feat/identity-recovery-task14` **tidak berisi perbaikan yang masih perlu di-port**. Empat dari lima commit sudah masuk ke `origin/main` dalam bentuk exact patch atau implementasi semantic-equivalent yang kemudian diperkeras. Satu commit sisanya, `6ad83d2 feat: add atomic recovery device enrollment`, memang tidak ada di `main`, tetapi **bukan pekerjaan yang layak di-port** karena runbook yang sudah merged secara eksplisit menolak automatic device enrollment tanpa keputusan owner dan spec baru.
- Kedua branch lama dapat dihapus owner setelah review dokumen ini. Jangan merge/cherry-pick `feat/identity-recovery-task14` apa adanya: selain enrollment yang ditolak, branch itu tertinggal banyak hardening recovery yang sekarang sudah ada di `main`.

## 2. Baseline dan cara reproduksi evidence

Command utama yang dipakai:

```bash
git fetch origin --prune
git merge-base --is-ancestor feat/identity-recovery-completion origin/main
git rev-list --left-right --count origin/main...feat/identity-recovery-complete
git rev-list --left-right --count origin/main...feat/identity-recovery-task14
git diff --name-status origin/main...feat/identity-recovery-complete
git diff --name-status origin/main...feat/identity-recovery-task14
git rev-parse origin/main:<file> feat/identity-recovery-complete:<file> feat/identity-recovery-task14:<file>
git show --format= --no-ext-diff <commit> | git patch-id --stable
```

Catatan interpretasi:

- `origin/main...branch` (three-dot) menunjukkan perubahan yang dibuat branch sejak merge-base, bukan seluruh drift karena `main` sudah maju.
- `origin/main branch` (two-dot) dipakai hanya untuk membandingkan isi akhir file recovery. Karena `main` jauh lebih baru, diff whole-tree two-dot tidak meaningful untuk menilai apakah branch punya kerja unik.
- Stable patch-id dipakai untuk membuktikan patch yang sama walau hash commit berubah setelah cherry-pick/rebase.

## 3. Peta branch

| Item | Evidence | Kesimpulan |
|---|---|---|
| `origin/main` | `0102aad798c757ad4e2af66ad632dfab8486cdc2` | baseline reconciliation |
| `feat/identity-recovery-completion` | tip `1d4101fbb2909bbbe1b65bfb1485977a10cdafc2`; `git merge-base --is-ancestor` = true terhadap `origin/main`; merge commit `2b79689f461a88cdd3fa7f2e93fdfe5853b00d02` (`merge: feat/identity-recovery-completion`, 2026-12-13T21:10:21+07:00, parents `a2663962` + `1d4101f`) | benar sudah merged |
| `feat/identity-recovery-complete` | tip `9a7ba9cba335466f864396c86f5075a66b9e2be6`; merge-base dengan `origin/main` = `6e662bfc97bc847b8aad98dbf053b9f3118e1c27`; count `535 7` (`main-only branch-only`) | 7 commit unmerged secara hash, tetapi seluruh patchnya superseded |
| `feat/identity-recovery-task14` | tip `32fb2fa54c2c86d602440797b161f707daae8704`; merge-base dengan `origin/main` = `6ab88da2eb3cc43d746798973d51710b9d60b3a0`; count `551 5` | 5 commit unmerged secara hash; 4 superseded, 1 rejected-by-spec |
| File branch-only, kedua branch | `docs/runbooks/identity-recovery.md`, `scripts/recover-owner.ts`, `tests/identity-recovery.test.ts` | tidak ada file lain yang perlu direview |

Bukti blob akhir file recovery:

| File | `origin/main` blob | `complete` blob | `task14` blob | Arti |
|---|---|---|---|---|
| `scripts/recover-owner.ts` | `251dd24add55d61966517647dfa41615f524e98b` | `251dd24add55d61966517647dfa41615f524e98b` | `c221c711a42dea41d785dc517cd10c091f7a34e9` | `complete` exact sama dengan `main`; `task14` berbeda dan harus dianalisis per commit |
| `tests/identity-recovery.test.ts` | `f7e1cb438ba13388773fd3b59f33cf2357a0463e` | `f7e1cb438ba13388773fd3b59f33cf2357a0463e` | `7297004d50d47961fdac516a6e845a2616fac9f5` | sama seperti di atas |
| `docs/runbooks/identity-recovery.md` | `724d29c9af042d8e96128e1e072e04490fe25368` | `724d29c9af042d8e96128e1e072e04490fe25368` | `49d98a0596f4f4158d02a8875bf53ff7e59742c5` | sama seperti di atas |

Kesimpulan blob: seluruh net effect `feat/identity-recovery-complete` pada file yang diubahnya sudah persis ada di `origin/main`. Tidak ada patch recovery tambahan yang dapat hilang bila branch itu dihapus.

### 3.1 Perbandingan langsung `task14` vs `complete`

Kedua branch juga dibandingkan satu sama lain. Merge-base bersama adalah `6ab88da2eb3cc43d746798973d51710b9d60b3a0`, sehingga `complete` bukan descendant dari commit-commit `task14`; ia berangkat dari lineage mainline yang lebih baru (`6e662bf`) dan memuat counterpart/perbaikan yang sudah melalui jalur merged.

Ukuran diff langsung `task14 -> complete` untuk seluruh file yang relevan:

| File | Diff lines | Interpretasi |
|---|---:|---|
| `scripts/recover-owner.ts` | 471 | divergence besar, bukan sekadar rename/context noise |
| `tests/identity-recovery.test.ts` | 481 | `complete` memuat test hardening lanjutan yang belum ada di `task14` |
| `docs/runbooks/identity-recovery.md` | 98 | `complete` memuat documented residual decisions yang tidak ada di `task14` |

Probe symbol final memperjelas arah divergence. Angka adalah jumlah baris match `rg -c` pada file final ref, bukan klaim hitungan semantic:

| Evidence symbol | `task14` | `complete` | `origin/main` |
|---|---:|---:|---:|
| `deviceEnrollment` / `createRecoveryDeviceEnrollment` | 9 | 0 | 0 |
| `pinCleared` | 0 | 2 | 2 |
| `observedHostname` | 0 | 6 | 6 |
| `assertCompleteForensicAuditPayload` | 0 | 4 | 4 |
| `openRecoveryDatabase` | 0 | 2 | 2 |
| `verifyPassword` | 0 | 2 | 2 |

Interpretasi: `task14` adalah lineage awal yang masih memuat eksperimen automatic enrollment dan belum memuat hardening lanjutan; `complete` adalah lineage lanjutan yang selaras dengan `main`, tidak memuat enrollment otomatis, dan memuat hardening recovery tambahan. Karena itu branch-vs-branch diff tidak mengubah verdict: tidak ada patch `task14` yang layak dipindahkan ke lane ini.

## 4. Keputusan per commit — `feat/identity-recovery-complete`

Semua baris di bawah adalah **SUPERSEDED — do not port**. Stable patch-id branch sama persis dengan stable patch-id commit counterpart yang sudah ancestor of `origin/main` melalui `feat/identity-recovery-completion`.

| Commit branch | Subject | Counterpart di `main` | Stable patch-id evidence | File | Keputusan |
|---|---|---|---|---|---|
| `0ff6a6b` | `fix: block exact unicode password copies in audit` | `9872642` | `467115f306134a733b5faa02c4973a7b5c99e9fc` = sama | `scripts/recover-owner.ts`, `tests/identity-recovery.test.ts` | superseded exact |
| `bc6a86b` | `fix: detect trimmed password bodies in recovery text` | `b0cefd2` | `aab553df566144f845351a2348e74081dc6fc056` = sama | `scripts/recover-owner.ts`, `tests/identity-recovery.test.ts` | superseded exact |
| `c038a23` | `fix: fail closed on empty owner location scopes` | `94c6813` | `ce9fd83dfc8df99473954b51037c73b2a82cb3f0` = sama | runbook, script, test | superseded exact |
| `84b6033` | `fix: record observed recovery hostnames in audit` | `1f1f6a0` | `59cd798b87d0e3d03276063eabae85e57443269c` = sama | runbook, script, test | superseded exact |
| `87fac6b` | `docs: clarify recovery seeding and migration residuals` | `dc2eb4c` | `118450cbecf2dd6e22c60edbfcc5c1e79e35339b` = sama | runbook | superseded exact |
| `d755c75` | `fix: audit recovery-triggered identity seed effects` | `9fd1910` | `4ce590abe61b39a9434f0726cc4350870496d73c` = sama | runbook, script, test | superseded exact |
| `9a7ba9c` | `docs: clarify sqlite forensic preimage copies` | `1d4101f` | `ddc771b8d8cf009929e243fda6b64c373c48af05` = sama | runbook | superseded exact |

Evidence live di `origin/main` juga terlihat pada test-current:

- Unicode exact copy: `tests/identity-recovery.test.ts:235`.
- Trimmed password body: `tests/identity-recovery.test.ts:253`.
- Empty selected location scope fail-closed: `tests/identity-recovery.test.ts:555`.
- Observed hostname vs asset label: `tests/identity-recovery.test.ts:347`.
- Identity seed effects: `tests/identity-recovery.test.ts:602`.

**Decision file-level untuk branch ini:** tiga file yang diubah branch tidak perlu disentuh. Menghapus branch tidak menghilangkan behavior, test, atau dokumentasi karena blob akhirnya identical dengan `main`.

## 5. Keputusan per commit — `feat/identity-recovery-task14`

### 5.1 Ringkasan

| Commit branch | Subject | Status di `main` | Keputusan |
|---|---|---|---|
| `e41b966` | `fix: harden recovery forensic audit boundaries` | exact patch superseded oleh `9dd2fa7` | do not port |
| `83fcd38` | `fix: canonicalize recovery usernames for login` | semantic superseded oleh `26c07c7` | do not port |
| `22bd4dd` | `fix: fail closed on ineffective owner recovery` | semantic superseded oleh `877205a` | do not port |
| `6ad83d2` | `feat: add atomic recovery device enrollment` | absent, tetapi explicitly rejected oleh merged runbook | do not port |
| `32fb2fa` | `fix: block password copies in recovery history` | semantic superseded oleh `df2be8a` | do not port |

### 5.2 `e41b966 fix: harden recovery forensic audit boundaries`

- Counterpart merged: `9dd2fa7 fix: harden recovery forensic audit boundaries`.
- Stable patch-id branch: `d555be22bca14e55040849851f3425cb9adb614e`.
- Stable patch-id counterpart: `d555be22bca14e55040849851f3425cb9adb614e`.
- Karena patch-id exact sama, commit ini adalah duplicate cherry-pick/rebase, bukan kerja hilang.

Decision: **SUPERSEDED exact — do not port.**

### 5.3 `83fcd38 fix: canonicalize recovery usernames for login`

- Counterpart merged: `26c07c7 fix: canonicalize recovery usernames for login`.
- Stable patch-id berbeda (`42620a38...` vs `fe20f529...`) karena counterpart masuk setelah hardening tambahan dan konteks test/implementation di `main` berubah. Ini bukan evidence kerja hilang; isi behavior canonical username sudah ada.
- Evidence implementation current:
  - `canonicalUsername` dan `canonicalUsernameForMatch`: `scripts/recover-owner.ts:112` dan `scripts/recover-owner.ts:121`.
  - recovery membandingkan semua user lewat canonical match dan fail-closed pada collision: `scripts/recover-owner.ts:306-313`.
- Evidence tests current:
  - full-width/compatibility normalized username dapat login: `tests/identity-recovery.test.ts:411`.
  - Unicode-equivalent legacy username tidak membuat duplicate identity: `tests/identity-recovery.test.ts:430`.
  - composed/decomposed Unicode diperlakukan satu identity: `tests/identity-recovery.test.ts:453`.
  - ambiguous canonical collision tanpa mutasi: `tests/identity-recovery.test.ts:468`.
  - boundary 128 karakter dan reject >128/control: `tests/identity-recovery.test.ts:490` dan `tests/identity-recovery.test.ts:506`.

Decision: **SUPERSEDED semantic — do not port.**

### 5.4 `22bd4dd fix: fail closed on ineffective owner recovery`

- Counterpart merged: `877205a fix: fail closed on ineffective owner recovery`.
- Stable patch-id berbeda (`afd2ca29...` vs `59078988...`) karena counterpart berada di implementasi yang sudah mengandung hardening tambahan; semantic behavior tetap sudah masuk.
- Evidence implementation current:
  - `assertEffectiveOwnerAccess`: `scripts/recover-owner.ts:182`.
  - effective access diverifikasi untuk existing user dan new user: `scripts/recover-owner.ts:339` serta `scripts/recover-owner.ts:386`.
  - hasil verifikasi masuk audit sebagai `effectiveAccessAfter`: `scripts/recover-owner.ts:356` dan `scripts/recover-owner.ts:403`.
- Evidence tests current:
  - user-specific deny fail-closed: `tests/identity-recovery.test.ts:540`.
  - selected scope tanpa location usable fail-closed: `tests/identity-recovery.test.ts:555`.
  - selected scope valid dipertahankan: `tests/identity-recovery.test.ts:570`.
  - deny role lain fail-closed: `tests/identity-recovery.test.ts:588`.
  - semua registry permission diverifikasi: `tests/identity-recovery.test.ts:620`.

Decision: **SUPERSEDED semantic — do not port.**

### 5.5 `6ad83d2 feat: add atomic recovery device enrollment`

Commit ini satu-satunya commit `task14` yang tidak punya counterpart implementation di `main`. Isi utamanya:

- membuat row `auth_device_enrollments` selama recovery;
- mengembalikan `deviceEnrollment` berisi `enrollmentId`, plaintext one-time code 10 digit, dan `expiresAt`;
- mencetak kode enrollment di CLI;
- mengaudit metadata enrollment tanpa plaintext code;
- menambah test end-to-end `consumeDeviceEnrollment` lalu `loginWithPassword`.

Meskipun implementation absent, commit ini **bukan genuine missing work yang boleh di-port** pada reconciliation ini. Alasan controlling ada di runbook yang sudah merged:

- `docs/runbooks/identity-recovery.md:97`: recovery sengaja **tidak** “membuat device enrollment baru atau session login otomatis”.
- `docs/runbooks/identity-recovery.md:104`: setelah recovery owner masih harus login dari device yang sudah enrolled dan active; bila semua device valid hilang/revoked, jangan edit database manual dan keputusan insiden owner harus dibuat teraudit.
- `docs/runbooks/identity-recovery.md:108`: “Device enrollment otomatis tidak diimplementasikan”; kontrak Task 14 hanya menuntut `userId`; enrollment device adalah boundary keamanan/produk tersendiri; CLI tidak membuat enrollment atau mencetak one-time device code; jangan menambahkan enrollment otomatis tanpa keputusan owner dan spec baru.
- `docs/runbooks/identity-recovery.md:155`: tidak ada device enrolled active adalah batas V1 dan prosedur re-enrollment/insiden lanjutan harus diputuskan owner secara eksplisit.

Karena itu commit ini diklasifikasikan **REJECTED-BY-MERGED-SPEC**, bukan “missing implementation”. Melakukan port akan langsung melanggar documented boundary current. Bila nanti owner ingin automatic/first-trusted-device re-enrollment, itu harus menjadi spec baru: threat model, operator ceremony, audit semantics, delivery channel kode, expiry/consume behavior, dan recovery ketika tidak ada trusted device harus diputuskan eksplisit. Branch lama tidak boleh dijadikan dasar merge diam-diam.

Decision: **DO NOT PORT — intentionally absent, not accidental loss.**

### 5.6 `32fb2fa fix: block password copies in recovery history`

- Counterpart merged: `df2be8a fix: block password copies in recovery history`.
- Stable patch-id berbeda (`4ec14a48...` vs `dc731955...`) karena baseline implementation berubah; behavior target tetap ada di `main`.
- Evidence implementation current:
  - `assertPasswordAbsentFromFreeText`: `scripts/recover-owner.ts:78`.
  - password baru dicek terhadap input/operator forensic free text sebelum transaksi: `scripts/recover-owner.ts:284-292`.
  - untuk existing user, password juga dicek terhadap `existing.username`, `existing.display_name`, dan `existing.disabled_reason` sebelum mutasi: `scripts/recover-owner.ts:316-320`.
- Evidence test current: `tests/identity-recovery.test.ts:271` membuktikan password baru yang sudah ada di `display_name`/`disabled_reason` lama menyebabkan throw, user tetap disabled, verifier lama tidak berubah, dan tidak ada audit row.

Decision: **SUPERSEDED semantic — do not port.**

## 6. Kenapa diff `task14` terhadap `main` tetap besar

`task14` final blob berbeda dari `main`, tetapi itu tidak berarti ada kerja yang harus di-port. Perbedaan datang dari dua arah:

1. `main` berisi hardening recovery tambahan yang tidak ada di `task14`; mengambil file versi `task14` akan menjadi regression.
2. `task14` berisi atomic enrollment yang explicitly rejected seperti dijelaskan section 5.5.

Recovery hardening yang ada di merged completion/main tetapi absent atau belum secanggih itu di `task14` termasuk:

- `f9cdd0a fix: reject reused owner recovery passwords`
- `574299a fix: reject public confirmation as recovery password`
- `85feeae fix: preserve recovery disabled timestamps in audit`
- `ee539a1 fix: fail closed on oversized recovery audit`
- `991279d fix: validate recovery database before migration`
- `fc92b0d test: cover existing owner role recovery`
- `07db218 docs: clarify recovery authorization remnants`
- `98e57bf fix: clear surviving owner pins during recovery`
- `bbc7192 docs: document recovery owner residual decisions`
- `97b3035 fix: withhold legacy disabled reasons from recovery audit`
- `f66f5f1 docs: document legacy free-text audit policy`
- `6e662bf fix: withhold legacy identity free text from audit`
- seluruh hardening `9872642` sampai `1d4101f` yang juga merupakan counterpart exact dari `feat/identity-recovery-complete`.

Contoh behavior `main` yang tidak boleh diregresikan: PIN lama user existing sengaja di-clear (`tests/identity-recovery.test.ts:136`), password reuse current ditolak (`tests/identity-recovery.test.ts:187`), oversized forensic audit fail-closed (`tests/identity-recovery.test.ts:365`), dan database missing/empty tidak di-bootstrap diam-diam (`tests/identity-recovery.test.ts:664`, `tests/identity-recovery.test.ts:675`).

## 7. Keputusan per file

| File | `feat/identity-recovery-complete` | `feat/identity-recovery-task14` | Action di lane ini |
|---|---|---|---|
| `scripts/recover-owner.ts` | final blob exact sama dengan `main` (`251dd24a...`) | beda, tetapi semua fix valid sudah ada dalam bentuk merged/current; enrollment otomatis rejected; file branch juga tertinggal hardening `main` | tidak diubah |
| `tests/identity-recovery.test.ts` | final blob exact sama dengan `main` (`f7e1cb43...`) | beda karena branch tertinggal test hardening baru dan memiliki test enrollment yang rejected | tidak diubah |
| `docs/runbooks/identity-recovery.md` | final blob exact sama dengan `main` (`724d29c9...`) | beda; versi `main` lebih lengkap dan justru memuat keputusan residual yang menolak automatic enrollment | tidak diubah |

Tidak ada file `src/identity/**` yang perlu diubah. Tidak ada TDD port cycle karena tidak ada behavior yang layak di-port; menjalankan TDD untuk enrollment otomatis akan bertentangan dengan runbook merged dan scope reconciliation.

## 8. Rekomendasi penghapusan branch

| Branch | Rekomendasi | Syarat/keyakinan |
|---|---|---|
| `feat/identity-recovery-complete` | **safe to delete** local + remote | Seluruh commit exact-patch duplicate; seluruh blob file yang diubah exact sama dengan `origin/main`; tidak ada kerja unik. |
| `feat/identity-recovery-task14` | **safe to delete** local + remote setelah owner membaca section 5.5 | Empat fix sudah merged; satu-satunya kerja unik adalah automatic enrollment yang explicitly rejected oleh current runbook. Deletion aman karena bukan accidental unmerged dependency. |
| `feat/identity-recovery-completion` | sudah merged; di luar scope deletion request ini | Tip `1d4101f` adalah ancestor `origin/main` melalui merge `2b79689`. |

Jika owner ingin audit trail ekstra sebelum delete, cukup simpan hash tip berikut di catatan operasional:

- `feat/identity-recovery-complete` = `9a7ba9cba335466f864396c86f5075a66b9e2be6`
- `feat/identity-recovery-task14` = `32fb2fa54c2c86d602440797b161f707daae8704`

Tidak perlu mempertahankan branch hanya untuk arsip/arsitektur: dokumen ini sudah mencatat keputusan per commit, dan reimplementation enrollment masa depan harus dimulai dari spec baru, bukan patch lama.

## 9. Hasil lane ini

- Port commits: **0**.
- Behavior changes: **0**.
- Test changes: **0**.
- Dokumentasi output: file ini.
- Verifikasi: `npm run verify` exit 0 pada worktree lane ini setelah `npm ci`; rangkaian `typecheck`, `check:exact-money-static`, dan `npm test` selesai dengan `tests 1612`, `pass 1612`, `fail 0` (`duration_ms 79789.637`).
