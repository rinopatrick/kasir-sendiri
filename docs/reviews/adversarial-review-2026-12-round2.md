# Adversarial review round 2 — integration batch `a3f6300..HEAD`

Tanggal review: 2026-12-08  
Lane: read-only analysis. Dokumen ini satu-satunya file yang ditulis.  
Range yang direview: `a3f6300..ed7c25c` pada `main` (102 file, +6876/-418).

## Scope dan metode

Saya membaca diff batch dan konteks penuh file kunci: static guard EM-1, migrasi substrate backup v19, semua DB-open path utama, exact wire contract/request-response projection, service/route/UI customer-credit, model dan race-fix opname, reversal-only refund chain, permission registry, runbook cutover, serta review adversarial round 1. Ini review statik/read-only; saya tidak mengubah kode produksi dan tidak menjalankan mutasi terhadap database/artifacts.

Pertanyaan inti round 2: apakah klaim “guard”, “durability”, “exact”, “permission/approval”, dan “race fixed” benar-benar terbukti pada jalur produksi, atau hanya terbukti pada happy path/test proxy.

## Ringkasan temuan

| ID | Severity | Area | Temuan |
|---|---:|---|---|
| R2-01 | **high** | backup durability v19 | Schema v19 ada, tetapi durability floor produksi tidak ada: tidak ada WAL/synchronous=FULL eksplisit, process lock, checkpoint policy, atau shutdown contract di server/CLI open path. |
| R2-02 | **high** | backup continuity/authenticity | Payload backup masih plaintext SQLite, authenticity inventory tetap `unverified`, continuity activation sengaja fail-closed tetapi tidak ada mode startup non-mutating/no-seed; restore continuity tidak dapat diselesaikan sesuai runbook. |
| R2-03 | **medium** | EM-1 static guard | Guard adalah regex/lexical scanner dengan bypass struktural: alias `Number`, nested call, faktor nonliteral, scientific notation, dan interprocedural arithmetic tidak terdeteksi. |
| R2-04 | **medium** | EM-1 baseline governance | `--write-baseline` dapat me-launder violation baru menjadi baseline wholesale dengan note placeholder; stale baseline hanya log, bukan failure. Guard bergantung pada disiplin review, bukan kontrol teknis. |
| R2-05 | **high** | EM-2 exact/legacy | Response exact mayoritas diproyeksikan dari legacy REAL, bukan storage exact. Dirty legacy menghilangkan field exact diam-diam; client tidak dapat membedakan data kotor, fitur unsupported, atau field memang tidak tersedia. |
| R2-06 | **high** | EM-2 conflicting pair | `exactOrLegacyMinor` menelan `legacy drawer money precision unsupported` lalu diam-diam memakai exact; pasangan exact+legacy yang berbeda dapat lolos pada precision edge. |
| R2-07 | **medium** | customer credit policy | Satu permission `customer.credit_policy.write` menguasai customer, tier, dan global policy tanpa approval/policy gate; blast radius global tidak dipisahkan atau diberi kontrol lebih tinggi. |
| R2-08 | **high** | manual hold | Manual hold hanya capability check + update. Tidak ada approval object/re-auth/policy evaluation, sementara UI menyatakan approval/re-auth “ditangani identity system server-side”; klaim itu tidak terbukti. |
| R2-09 | **medium** | opname race fix | Fix client memperkecil race UI, tetapi tidak menghilangkan race sebagai invariant: server tetap authority versioned mutation, sedangkan bukti client sebagian source-string test, bukan behavioral concurrent test. |
| R2-10 | **medium** | regression round 1 / attachment exactness | Perbaikan utama round 1 banyak yang benar, tetapi fallback `ROUND(pa.amount * 100)` masih tersisa pada target integrity-exception attachment sehingga nominal exact masih dapat dimanufaktur dari legacy REAL di jalur itu. |

## Temuan detail

### R2-01 — high: v19 adalah schema substrate, bukan durability layer yang aktif

**Evidence**

- `src/db/backup-substrate-migration.ts` menambahkan key epoch/custody/payload-protection/continuity tables, lalu hanya diterapkan sebagai DDL melalui `applyBackupSubstrateMigration` pada chain migration (`src/db/schema.ts:693`).
- Production server membuka database langsung: `new DatabaseSync(...)` lalu migration/seed/server, tanpa pragma durability atau lock (`src/server/index.ts:15-18`, `:30-32`).
- Backup CLI membuka file yang sama secara independen (`src/backup/cli.ts:144-152`).
- Satu-satunya pragma operational yang saya temukan adalah `PRAGMA busy_timeout = 1000` (`src/db/schema.ts:663`). Tidak ada `journal_mode=WAL`, `synchronous=FULL`, lockfile/process lock, checkpoint hook, SIGTERM/SIGINT close/checkpoint handler di `src/db`, `src/server`, atau `src/backup`.
- Runbook sendiri menjadikan “WAL readback, synchronous=FULL, checkpoint policy, busy retry, process-lock child-process test, shutdown closure, power-loss rehearsal” evidence wajib (`docs/design/production-cutover-runbook.md:71`) dan gate-stop (`:152`, `:231`).

**Repro reasoning**

1. Start API pada `artifacts/kasir-sendiri.db`.
2. Jalankan backup CLI terhadap file yang sama. Kedua process membuka database yang sama; tidak ada process lock aplikasi yang membuat open exclusive.
3. Kill server saat write/migration/backup berjalan. Tidak ada shutdown contract yang menjamin checkpoint/close ordering.
4. Runtime tidak dapat membuktikan `journal_mode`/`synchronous` yang diklaim karena tidak pernah diset maupun di-readback.

**Rekomendasi**

- Buat satu open-path authority (mis. `openProductionDatabase`) yang wajib dipakai server/CLI/drill: WAL + `synchronous=FULL` dengan readback assertion, busy retry bounded, process lock child-process-tested, checkpoint policy, signal shutdown close.
- Gagalkan startup bila readback pragma/lock tidak sesuai.
- Jangan izinkan klaim backup durability production sebelum evidence runbook OI-2 lengkap.

### R2-02 — high: backup protection/continuity belum menjadi mekanisme operasional

**Evidence**

- `createLocalBackup` memakai `VACUUM INTO` menjadi file SQLite biasa, menulis manifest JSON, inventory row, dan audit (`src/backup/service.ts:144-186`); tidak ada encryption/signature/custody chain pada payload nyata.
- Inventory dibuat dengan authenticity status `unverified` pada jalur create.
- `releaseContinuityMarker` untuk mode `activation` sengaja tidak diimplementasikan dan fail-closed karena “no non-mutating/no-seed startup control exists” (`src/backup/service.ts:365-388`).
- Server startup justru selalu migration + role seed + `ensureDevSeed` (`src/server/index.ts:15-18`); tidak ada startup gate continuity/no-seed.

**Repro reasoning**

Backup dapat diverifikasi hash secara lokal, tetapi hash manifest bukan authenticity proof terhadap tampering bila tidak ada key epoch/custody/protected payload enforcement. Lebih penting lagi, operator tidak dapat menyelesaikan prosedur restore 14 langkah: setelah file dipindah, server production hanya punya mode normal yang bermutasi/seed, sedangkan release activation continuity ditolak karena mode aman belum ada.

Ini fail-closed secara lokal, tetapi juga berarti continuity mode tidak pernah dapat release secara sah; operational outcome-nya adalah bypass manual atau sistem tidak dapat pulih sesuai doktrin.

**Rekomendasi**

- Implementasikan startup mode restore/continuity yang read-only/non-mutating/no-seed sebelum activation release diaktifkan.
- Ikat payload backup ke key epoch/custody attestation; jangan anggap manifest hash lokal sebagai authenticity proof.
- Tambahkan end-to-end restore drill yang membuktikan start non-mutating, continuity reconciliation, owner release, lalu normal start.

### R2-03 — medium: static guard EM-1 dapat dilewati tanpa menyentuh baseline

**Evidence**

- Guard sendiri mendokumentasikan batasannya: lexical scanner bukan AST; regex literal dapat memblanking kode; extraction `Number(...)` gagal di luar satu nesting level (`scripts/check-exact-money-static.ts:29-36`).
- Rules berbasis regex line/snippet (`:42-50`, implementasi scanning berikutnya), dan verify memang menjalankannya (`package.json:10`, `:19`) — positif, tetapi tidak cukup untuk invariant exactness.

**Repro reasoning**

Contoh pola yang secara konseptual lolos:

```ts
const toNumber = Number;
const legacy = toNumber(amountMinor);       // alias, bukan literal Number(...)
const legacy2 = Number(round(amountMinor)); // nested call di luar extraction sederhana
const centsPerRupiah = 10 * 10;
const legacy3 = price * centsPerRupiah;     // tidak ada literal 100 di line money multiplication
const legacy4 = price * 1e2;                // epsilon regex menarget exponent negatif, bukan factor-100 literal
```

Ini bukan berarti guard tidak berguna; ratchet fail-closed pada drift snippet adalah positif. Tetapi guard tidak boleh disebut membuktikan tidak ada money float baru. Ia hanya mendeteksi subset pola yang ditulis dalam bentuk yang diharapkan.

**Rekomendasi**

- Pindahkan rule kritikal ke AST/type-aware lint atau ts-morph/eslint rule.
- Larang alias/renaming numeric conversion pada exact-money boundary.
- Pertahankan lexical scanner hanya sebagai lapisan tambahan, bukan authority.
- Tambahkan negative fixture untuk pola alias/nesting/factor nonliteral di atas.

### R2-04 — medium: baseline dapat diregenerasi diam-diam dan stale debt tidak fail

**Evidence**

- `--write-baseline` memetakan semua violation saat ini menjadi entries dengan note placeholder `TODO owner-reviewed baseline note` (`scripts/check-exact-money-static.ts:468-476`) lalu overwrite file baseline (`:477-480`).
- Stale baseline hanya `console.log` (`:491-493`); exit failure hanya untuk violation aktif (`:494-497`).
- Fingerprint per rule/path/snippet memang sempit — drift line membuat violation muncul kembali — positif. Namun tidak ada mekanisme yang mencegah developer menjalankan write-baseline dan commit hasilnya.

**Repro reasoning**

1. Tambahkan money-float baru yang terdeteksi guard.
2. Jalankan `--write-baseline`; violation baru menjadi baselined debt dengan note placeholder.
3. `npm run verify` kembali hijau selama fingerprint cocok.
4. Tidak ada expiry/owner/ticket linkage yang divalidasi teknis.

**Rekomendasi**

- Pisahkan baseline writer dari verify/CI; writer hanya boleh ada pada workflow explicit owner.
- Fail pada stale entries atau sediakan prune mode terpisah.
- Schema baseline wajib owner, reason, expiry/date, issue link; fail bila note placeholder masih ada.
- CI dapat menolak diff baseline kecuali label/approval khusus.

### R2-05 — high: response exact tidak authoritative karena diturunkan dari legacy REAL

**Evidence**

- Komentar implementasi menyatakan exact response projection adalah “explicit decimal projections beside” legacy dan dirty legacy hanya meng-omit exact projection (`src/server/http.ts:142-145`).
- Konversi exact response memakai `parseExactDecimal(value)` atas JS number legacy lalu scale/truncate check (`src/server/http.ts:146-169`).
- Exact wire contract sendiri benar frozen dan canonical (`src/lib/exact-wire-contract.ts:21-63`), tetapi contract nama tidak sama dengan authority data.

**Repro reasoning**

Jika legacy REAL berisi nilai yang tidak tepat pada scale target, response berisi legacy field tetapi exact field menjadi `undefined`. Client tidak menerima error code, kualitas data, atau alasan omission. Sebaliknya, bila REAL kebetulan roundtrip pada scale target, exact field tampak authoritative padahal tetap turunan representasi legacy, bukan kolom exact storage. Ini adalah semantic mislabeling selama migrasi: berguna untuk compatibility, bukan bukti exactness.

**Rekomendasi**

- Response exact harus membaca exact columns/storage bila tersedia.
- Untuk row legacy-only/dirty, expose eksplisit `exactStatus: 'legacy_only'|'dirty_legacy'|'unavailable'` atau omit seluruh DTO exact dengan metadata, bukan omit field diam-diam.
- Dokumentasikan projection sebagai transitional compatibility dan jangan gunakan untuk keputusan financial exact.

### R2-06 — high: precision fallback membuat conflicting exact+legacy pair lolos pada drawer money

**Evidence**

- `minorUnitsOfLegacyMoney` throw `legacy drawer money precision unsupported` untuk legacy decimal scale >2 yang tidak truncatable (`src/payments.ts:563-570`).
- `exactOrLegacyMinor` menangkap error tersebut dan tidak rethrow; hanya conflict mismatch yang dilempar ulang (`src/payments.ts:573-582`).
- Sale-level exact/legacy matcher lebih ketat (`src/payments.ts:585+`), tetapi drawer open/close path memakai helper fallback ini.

**Repro reasoning**

Kirim pair uang drawer dengan legacy `100.001` dan exact minor `"10000"` (100.00). Nilai legacy tidak dapat dikonversi exact ke sen; seharusnya pair tidak dapat dibuktikan agree dan harus reject fail-closed. Implementasi malah menelan precision error, menganggap exact authoritative, dan melanjutkan operasi. Ini membuka disagreement channel pada input money yang justru paling sensitif.

**Rekomendasi**

- Saat exact dan legacy sama-sama ada, kegagalan konversi legacy harus selalu rejection `conflict/unsupported`, tanpa fallback exact.
- Exact-only atau legacy-only boleh dinormalisasi, tetapi pair harus membuktikan equality.
- Tambahkan regression test API drawer open/close untuk `legacy=100.001` + `exactMinor='10000'`.

### R2-07 — medium: credit policy permission terlalu lebar untuk global blast radius

**Evidence**

- Customer-level update memakai `customer.credit_policy.write` (`src/customer-credit/service.ts:286-309`).
- Global update memakai permission sama (`src/customer-credit/service.ts:612-628`).
- Route registry juga memetakan `/api/customer-credit-global-policy` ke permission yang sama (`src/identity/permission-registry.ts:243-244`).
- Permission registry mendeskripsikan permission ini sebagai “Configure customer credit policy and enforcement matrix values” (`src/identity/permission-registry.ts:91`).

**Repro reasoning**

Actor yang seharusnya hanya mengelola risk policy satu customer dapat mengubah global default credit enabled, due days, limit unlimited/allow, dan enforcement matrix untuk seluruh tenant. Ini bukan bypass route; server memang mengizinkannya. Masalahnya permission design: tidak ada split `customer.credit_policy.write` vs `customer.credit_global_policy.write`, threshold, atau approval gate untuk perubahan global.

UI permission-driven rendering relatif konsisten (editor read-only tanpa permission), tetapi rendering yang konsisten tidak memperbaiki blast radius authorization.

**Rekomendasi**

- Pisahkan permission global policy dan tier/customer policy, atau tambahkan approval/policy rule wajib untuk global/default-credit-enabled changes.
- Tambahkan role-matrix negative test actor dengan customer-level permission yang gagal menulis global policy.

### R2-08 — high: manual hold tidak approval-backed meski UI menyiratkan sebaliknya

**Evidence**

- `setManualHold` hanya `assertCapability(...,'customer.credit_hold.write')`, lalu update policy + append event + audit (`src/customer-credit/service.ts:312-329`). Tidak ada `evaluateActionPolicy`, `validateApprovalForConsumption`, atau `consumeApproval`.
- UI menulis: “Keputusan approval/re-auth tetap ditangani identity system server-side” (`src/client/screens/customer/ManualHoldPanel.tsx:89`).
- Permission memang exact dan registry justification ada (`src/identity/permission-registry.ts:92`, `:644-646`), tetapi justification hanya menyatakan exact authorization, bukan approval backing.

**Repro reasoning**

User dengan `customer.credit_hold.write` dapat set atau clear hold dalam satu POST. Tidak ada approval object transaction-bound, one-time proof, re-auth, atau policy decision tambahan. Bila caller menyertakan approval payload pun, service tidak memvalidasinya sebagai authority. UI copy memberi rasa aman palsu bahwa identity system akan menangani approval/re-auth.

Perlu dibedakan: spec v1 menyatakan manual hold block-only dan berpermission/audit; approval backing tidak eksplisit di semua dokumen. Karena itu temuan ini adalah gap terhadap invariant approval-backed yang diminta review dan terhadap copy UI, bukan bukti route bypass.

**Rekomendasi**

- Tentukan owner decision: permission-only atau approval-backed.
- Bila approval-backed: implement `evaluateActionPolicy` + approval object consumption untuk set/clear hold, dengan payload hash customer/version/reason/validUntil.
- Bila permission-only disetujui: hapus/copy down klaim approval/re-auth dari UI dan dokumen.

### R2-09 — medium: opname race fix memperkecil race UI, bukan membuktikan race hilang

**Evidence positif**

- Server memakai `expectedSessionVersion` dan update conditional `WHERE id=? AND version=?` pada mutation (`src/opname/session-service.ts:170-172`, `:265-266`; posting `src/opname/posting-service.ts:98-100`, `:233-238`). Ini adalah authority fail-closed yang kuat bila seluruh mutation berada dalam transaction yang benar.
- Client kini menunggu `refreshList()` dan `open(detail.sessionId)` sebelum success notice; refresh gagal membuang detail stale (`src/client/screens/OpnameScreen.tsx`, diff batch).
- Error code server `opname_stale_version`/`opname_invalid_state` kini dipetakan ke recovery copy.

**Kekurangan**

- Beberapa regression test penting membaca source TypeScript sebagai string dan mencari pola `disabled={busy`/urutan statement (`tests/client-opname-model.test.ts` diff batch), bukan mengeksekusi interleaving event nyata.
- React `setBusy(true)` adalah state asynchronous; double-click/aksi multi-tab/multi-user tetap mungkin terjadi. Server stale-version rejection mencegah corrupt state, tetapi UX race tidak hilang sebagai invariant.
- Actor lain dapat mengubah session antara render dan submit; ini inherent optimistic concurrency. Klaim yang valid seharusnya “server rejects stale writer deterministically”, bukan “race eliminated”.

**Repro reasoning**

Dua client membuka version N. Keduanya submit decision berbeda. Karena version update conditional, satu menang dan satu menerima `opname_stale_version`; tidak ada double-commit. Itu safety server-side. Namun dalam satu browser, event kedua dapat dikirim sebelum render sempat disable bila timing sangat rapat; lagi-lagi server menolak, tetapi user tetap mengalami race/recovery.

**Rekomendasi**

- Ubah klaim test/docs menjadi optimistic-concurrency hardening.
- Tambahkan behavioral test dengan mocked API latency yang menekan dua aksi sebelum resolution/refresh dan assert hanya satu request atau recovery state benar.
- Pertahankan server tests concurrency ordering; jangan bergantung pada source-string regex sebagai bukti utama.

### R2-10 — medium: residual round-1 exactness fallback masih ada pada integrity evidence target

**Evidence**

- Main evidence select sudah memakai exact fraud evidence dan legacy display terpisah (`src/attachments/reporting.ts:186-215`).
- Namun `linkTarget` untuk integrity exception masih memakai `COALESCE(fpe.amount_minor, CAST(ROUND(pa.amount * 100) AS INTEGER))` (`src/attachments/reporting.ts:318-333`).
- UI membedakan exact/legacy/unknown (`src/client/screens/admin/AttachmentsScreen.tsx:35-39`), positif, tetapi hanya jika backend tidak memanufaktur exact palsu.

**Repro reasoning**

Pada integrity exception yang menautkan payment allocation tanpa fraud exact evidence, `amount_minor` dapat diisi hasil rounding REAL. `amountUnknown` menjadi false karena kolom non-null, sehingga UI menampilkan nominal sebagai exact. Ini adalah residual F-05 round 1 pada jalur berbeda.

**Rekomendasi**

- Hilangkan fallback rounding di `linkTarget`; pakai `fpe.amount_minor` saja dan expose legacy amount display terpisah.
- Tambahkan regression test integrity-exception linked-to-legacy-payment yang assert `amountMinor=null`, `amountUnknown=true`.

## Verifikasi terhadap temuan round 1

| Round 1 | Status round 2 | Catatan |
|---|---|---|
| F-01 exactness qty retur/reversal | **mostly fixed** | `legacyQuantityNumber` kini fail-closed bila exact scale-6 tidak representable (`src/sales-returns/exact-math.ts:66-74`); reversal memakai exact bigint stock dan inverse `qty_scaled` (`src/sales-returns/reversal.ts:27-38`, `:113-120`). Legacy shadow masih ada sebagai projection, tetapi tidak lagi authority stock reversal. |
| F-02 opname read permission | **fixed** | nav/model kini exact `inventory.opname.read`; role matrix server test ditambahkan. |
| F-03 opname stale copy | **fixed** | server codes dikenali dan copy recovery exact. |
| F-04 retur admin permission inversion | **fixed/mitigated** | nav admin kini `sales_return.claim.read` (`src/client/auth.ts:31-32`). |
| F-05 attachment exactness | **partially fixed** | main paths diperbaiki, tetapi residual R2-10 tetap ada. |
| F-06 mutation route alternative read | **fixed/mitigated** | tidak saya temukan alternative read pada route mutation yang direview ulang. |
| F-07 test evidence | **partially improved** | API role matrix/stale tests membaik; beberapa client race/copy tests masih source-string proxy (R2-09). |

## Verdict per area

### 1. EM-1 static guards — **not clean**

Guard terpasang di `verify` dan baseline fingerprint sempit adalah kemajuan nyata. Tetapi scanner lexical dapat dilewati pola umum (R2-03), dan baseline regeneration/stale handling tidak punya kontrol teknis memadai (R2-04). Verdict: useful ratchet, bukan proof of exactness.

### 2. Backup durability v19 — **fail / blocker production**

R2-01 dan R2-02 menunjukkan v19 saat ini adalah schema + doktrin, bukan durability/continuity runtime. Runbook sendiri benar menolak klaim production sebelum evidence OI-2; implementasi belum memenuhi floor itu.

### 3. EM-2 exact/legacy API consistency — **not clean**

Contract frozen dan parser canonical kuat; conflicting pair sale umumnya fail-closed. Namun response exact bukan authoritative (R2-05) dan drawer precision fallback membuka disagreement channel nyata (R2-06). Verdict: migration compatibility berguna, tetapi exact API belum dapat dipercaya sebagai exact authority.

### 4. cc master/policy/hold UI chain — **not clean**

Permission-driven rendering umumnya konsisten dan redaction/plan boundaries terlihat. Namun global policy blast radius terlalu lebar (R2-07), manual hold tidak approval-backed sementara UI menyiratkan approval server-side (R2-08). Server authorization tetap authoritative, jadi ini bukan client-only cosmetic issue.

### 5. QA opname race fix — **improved, not fully proven**

Round-1 permission/error-copy issues fixed. Server version conditional update adalah safety mechanism utama. Client fix menurunkan probability stale re-arm, tetapi evidence masih sebagian source-string test dan race antar client tetap hanya diselesaikan oleh rejection, bukan dicegah. Verdict: materially improved, jangan klaim race eliminated.

### 6. Regression doctrine — **improved with residual exactness debt**

Reversal-only refund kini jauh lebih kuat: inverse movement, lineage `reversal_of`, no destructive delete, verified claim blocks reversal, exact bigint stock reasoning. Namun R2-10 menunjukkan exactness regression round 1 belum sepenuhnya tertutup. Verdict: doctrine directionally correct, evidence-of-claim belum clean.

## Verdict akhir

**Tidak bersih / blocker untuk klaim production readiness.** Dua blocker terbesar adalah backup durability/continuity yang belum aktif pada runtime (R2-01/R2-02) dan exact-money boundary yang masih dapat memproyeksikan atau menerima nilai melalui legacy fallback (R2-05/R2-06). EM-1 guard dan opname hardening adalah kemajuan nyata, tetapi keduanya harus diposisikan sebagai defense-in-depth/ratchet, bukan bukti invariant. Customer credit UI/backend memerlukan keputusan eksplisit tentang approval backing dan pemisahan blast-radius global policy sebelum dapat dianggap production-clean.
