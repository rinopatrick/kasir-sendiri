# Customer Credit Admin UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` untuk menjalankan plan ini task-by-task. Plan ini docs-only; jangan mulai implementation tanpa instruksi owner eksplisit. Steps memakai checkbox (`- [ ]`) untuk tracking.

**Goal:** Membangun admin/backoffice UI customer credit yang operasional untuk master pelanggan, type/tier/contact, policy global/tier/customer, manual hold, merge audit, dan projected exposure tanpa melanggar exact-money, permission, atau boundary receivables.

**Architecture:** React/Vite client memakai hash route `#/pelanggan` dengan query-driven deep links, API customer-credit yang sudah ada, dan read-model backend tipis untuk ringkasan admin. Backend tetap menjadi satu-satunya enforcement permission, exact evaluation, audit, dan exposure projection. Receivables open-items/payment hanya dikonsumsi lewat adapter/read-contract masa depan; plan ini tidak mendesain schema receivables.

**Tech Stack:** TypeScript, React, Vite, Node `node:sqlite`, bigint/canonical decimal integer strings untuk money, `npm run verify`, Playwright browser QA harness yang sudah ada.

## Global Constraints

- Exact-money owner-approved: IDR money minor scale adalah **scale 2 / sen**; wire/canonical JSON memakai decimal integer string, arithmetic memakai bigint/exact integer, tidak ada `REAL`/float/JS `Number` untuk money.
- `GET/POST/PATCH` permission enforcement wajib server-side. Menyembunyikan atau men-disable kontrol UI hanya UX, **bukan enforcement**.
- `credit_enabled=false` hard-stop untuk kredit baru; manual hold V1 block-only; cash sale/payment obligation tidak diblokir oleh hold.
- Resolution policy per field global → tier → customer; UI wajib membedakan `inherit`, `unlimited`, dan `value` secara eksplisit.
- Customer baru default tier `umum` dan default credit disabled, configurable oleh user berpermission dengan audit.
- Contact person optional; `unverified` informational/warning dan tidak auto-block secara default.
- Duplicate merge manual, permissioned, atomic, idempotent, preview-first, tidak auto-merge/delete, dan conservative V1 memakai `keep_canonical`.
- Tidak ada implementation schema/runtime di lane dokumen ini. Migration production tetap serial di orchestrator/integration branch.
- Implementation runtime/schema serial terhadap exact-money/receivables sesuai ADR 0014; lane tidak boleh menganggap nomor migration lokal final.
- Semua perubahan UI mengikuti `frontend-ui-engineering` + `no-ai-design-slop`; anti-slop review wajib sebelum merge UI.

## Sumber otoritas dan current state

### Sumber yang dibaca

- `docs/specs/2026-12-03-customer-credit-policy.md` — domain, UI minimum, acceptance, owner decisions.
- `docs/superpowers/plans/2026-12-06-customer-credit-policy.md` — implementation runtime customer-credit yang sudah ada dan provisional money contract lama.
- `src/customer-credit/policy.ts`, `service.ts`, `merge.ts`, `duplicate-warning.ts`, `money.ts` — runtime current.
- `src/server/customer-credit-routes.ts` — API route current.
- `src/identity/permission-registry.ts` dan `src/identity/authorization.ts` — exact permission keys, route coverage, role seeds.
- `docs/decisions/0014-exact-money-and-control-floor-owner-decisions.md` — scale 2/6/6, control floor, sequencing, gates yang tidak boleh dibuka ulang.
- `docs/design/receivables-core-implementation-plan.md` — boundary customer-credit/receivables, exact exposure adapter, permission hardening, open gates.
- `src/client/App.tsx`, `src/client/auth.ts`, `src/client/format.ts`, existing admin screens/tests — pola hash route, modules, accessibility, browser QA.

### Runtime current yang relevan

Existing API routes sudah mencakup:

- `GET/POST /api/customers`, `POST /api/customers/inline`, `GET/PATCH /api/customers/:id`, `POST /api/customers/:id/contacts`.
- `GET /api/customers/:id/effective-policy`, `PATCH /api/customers/:id/credit-policy`, `POST /api/customers/:id/hold`, `POST /api/customers/:id/credit-evaluation`.
- `GET/PATCH /api/customer-credit-global-policy`, `GET/POST /api/customer-tiers`, `GET /api/customer-types`, `PATCH /api/customer-tiers/:id/credit-policy`.
- `POST /api/customer-merges/preview`, `POST /api/customer-merges`.
- `GET /api/customer-credit-money-contract`.

Exact permission keys yang sudah registered: `customer.read`, `customer.write`, `customer.inline_create`, `customer.credit_policy.write`, `customer.credit_hold.write`, `customer.credit_evaluation.create`, `customer.merge.write`. Audit detail memakai permission existing `audit.read`.

Gap current yang harus ditangani implementation UI/backend-read-model tanpa mengarang data:

1. `listCustomers` belum mendukung filter lengkap tier/status/hold/credit-enabled/verification dan belum mengembalikan exposure piutang.
2. Exposure global across locations belum ada karena open-items receivables belum implemented. UI/read model harus menampilkan `unavailable`, bukan nol.
3. Public/manual evaluation current menerima explicit `openDocuments`. UI production tidak boleh menganggap input client sebagai exposure truth; backend harus menolak field itu untuk evaluasi admin dan memakai server-side exposure adapter bila ada.
4. `src/client/format.ts::rupiah(value: number)` legacy tidak boleh dipakai untuk exact money baru.
5. `CUSTOMER_CREDIT_MONEY_CONTRACT.scaleStatus` masih `provisional` dari plan lama. ADR 0014 sudah memutuskan scale 2; alignment/migration semantics adalah exact-money cross-lane work, bukan keputusan UI.
6. Customer type table/read route sudah ada, tetapi belum ada write service/route untuk membuat/mengubah type custom. Spec mewajibkan type configurable/extensible, jadi vertical slice UI harus menambah backend write kecil permissioned sebelum menampilkan editor type sebagai operasional.
7. Permission registry mendeskripsikan `customer.read` sebagai read **non-secret** customer/credit summary, tetapi response current dapat memuat `notes`, `creditNotes`, dan `holdReason` tanpa redaction berbasis capability. UI/backoffice read model harus memakai capability write yang sudah ada sebagai boundary sensitif: `customer.write` untuk internal master/contact notes, `customer.credit_policy.write` untuk credit notes, dan `customer.credit_hold.write` untuk sensitive hold reason; cashier cukup melihat hold aktif tanpa catatan internal. Plan ini sengaja tidak menambah permission/role grant baru karena ADR 0014 tidak otomatis menyetujui role grant baru.
8. Runtime current belum menjaga invariant operasional seed: `saveCustomerTier` dapat menonaktifkan tier system/default `umum`, padahal `defaultTier` kemudian membuat customer creation gagal; hal yang sama berlaku konseptual untuk type seed `individual` yang dipakai inline create. Backend write master harus menolak deactivation seed system/default, bukan hanya menyembunyikan kontrol UI.
9. Route `POST /api/customers/inline` registered dengan alternative `customer.write`, tetapi service `createCustomer(..., inline:true)` saat ini memeriksa hanya `customer.inline_create`. Actor admin dengan `customer.write` tetapi tanpa inline key dapat lolos route lalu gagal service. Authorization hardening harus menyamakan service dengan registry alternative, tanpa melonggarkan privileged-field restrictions.
10. Merge preview/commit route exact permission adalah `customer.merge.write`, tetapi implementation memanggil `getCustomerDetail` yang menassert `customer.read` untuk policy conflicts. Actor dengan merge permission saja dapat ditolak secara tidak konsisten. Backend harus memakai internal detail read scoped-to-merge setelah `customer.merge.write` lolos; jangan menambah hidden permission dependency yang tidak tercantum matrix.

---

## 1. User/operator journey Indonesia yang nyata

### Journey A — Admin membuka master customer institusi baru

Aktor: **Andi**, admin backoffice toko bahan bangunan di counter belakang. Ia menerima aplikasi kredit dari **UD Sumber Rezeki**.

1. Andi membuka `#/pelanggan`, mencari “sumber rezeki” untuk memastikan belum ada customer.
2. Ia memilih **Tambah customer**, mengisi display name `UD Sumber Rezeki`, legal name, type `organization`, tier `umum`, phone, alamat, kota, catatan internal.
3. Sistem menampilkan duplicate warning bila nama/phone mirip; warning tidak memblokir, tetapi Andi dapat membuka kandidat dan membatalkan create bila benar-benar duplikat.
4. Setelah tersimpan, customer masuk tier `umum`, `verificationStatus=unverified`, dan `creditEnabled=false` sesuai default. UI tidak menyebut customer “siap kredit”.
5. Andi menambahkan contact person `Bu Ratna — Pembelian` sebagai primary dan `Pak Bima — Keuangan` sebagai contact aktif kedua. Contact tidak wajib, tetapi first-class bila ada.
6. Setelah dokumen identitas diperiksa di luar sistem, Andi dapat mengubah verification menjadi `verified` dari detail customer. V1 tidak menyimpan attachment/evidence; status tetap informational, reversible oleh `customer.write`, teraudit old→new, dan tidak auto-block/auto-enable credit.
7. Audit create/customer/contact dapat ditelusuri user berpermission `audit.read`.

Acceptance journey: customer tersimpan sekali, duplicate warning non-destructive, source `admin`, status jelas, contact primary jelas, verification workflow ringan tidak merepotkan kasir, dan tidak ada kontrol kredit yang berubah tanpa permission policy.

### Journey B — Owner menata type dan tier tanpa hardcoded level komersial

Aktor: **Rina**, owner. Toko punya tier `umum`, `toko aktif`, dan `kontraktor`, tetapi tidak menganggap nama itu universal.

1. Rina membuka `#/pelanggan?section=pengaturan&tab=tipe` dan memastikan type seed `individual`/`organization` aktif.
2. Karena banyak pelanggan koperasi karyawan, ia membuat custom type `koperasi` sebagai bentuk counterparty tambahan. Key tidak dapat diubah setelah dibuat; menonaktifkan custom type tidak mengubah customer existing, sedangkan seed system tidak dapat dinonaktifkan.
3. Ia membuka tab `tier`, membuat tier `kontraktor` dengan sort order di atas `umum`, tanpa mengubah tier system/default `umum`.
4. Ia menonaktifkan tier lama yang tidak dipakai; customer existing tidak hilang dan tidak berpindah diam-diam.
5. Semua create/update teraudit old→new. UI tidak menampilkan tier sebagai “level harga” karena pricing/discount engine di luar scope.

Acceptance journey: type/tier configurable, active/inactive jelas, seed `umum` tetap default, tidak ada hardcoded count/nama komersial.

### Journey C — Admin mengatur global policy default

Aktor: **Rina**. Ia ingin default payment term 10 hari dan batas konservatif untuk semua customer.

1. Rina membuka `#/pelanggan?section=pengaturan&tab=global`.
2. Ia melihat `defaultDueDays=10`, `defaultCreditEnabled=false`, serta action per dimension.
3. Ia mengisi `max_outstanding_amount` dengan input rupiah `50.000.000,00`; client menormalisasi ke `"5000000000"` minor string scale-2. Tidak ada `Number`.
4. Ia memilih action `warn` atau `block` per dimension secara eksplisit. Untuk limit yang tidak dipakai, ia memilih unlimited/null global, bukan angka nol magic.
5. Sebelum simpan, UI menjelaskan bahwa tier/customer override dapat menimpa per field. Setelah simpan, audit mencatat old→new dan reason.

Acceptance journey: null/zero semantics jelas, default due 10 configurable, audit penuh, input money exact.

### Journey D — Admin mengatur tier dan customer override lalu membaca lineage

Aktor: **Andi**. Tier `kontraktor` boleh outstanding lebih besar, tetapi UD Sumber Rezeki perlu limit khusus.

1. Andi membuka policy tier `kontraktor`, mengatur `max_open_document_count` value eksplisit dan action `warn`; dimension lain tetap `inherit`.
2. Ia membuka customer `UD Sumber Rezeki`, tab `kredit`, mengaktifkan `credit_enabled` dengan reason wajib.
3. Ia mengatur `defaultDueDays=14` dan `max_outstanding_amount` customer value eksplisit. Dimension lain tetap `inherit`.
4. Panel effective policy menunjukkan lineage per field: global/tier/customer, nilai final, action final, dan apakah unlimited.
5. Andi menyimpan; server menguji permission `customer.credit_policy.write`. Bila permission hilang, server tetap 403 walau tombol disembunyikan/disabled di UI.

Acceptance journey: resolution per field benar, `inherit`/`unlimited`/value tidak ambigu, effective response dapat dipertanggungjawabkan.

### Journey E — Owner melakukan manual hold lalu melepasnya

Aktor: **Rina**. UD Sumber Rezeki telat membayar dan owner meminta kredit baru distop sementara.

1. Rina membuka customer, tab `hold`, memilih **Tahan kredit** dan mengisi reason manusiawi plus optional valid-until.
2. UI menampilkan state hold aktif dengan siapa/waktu/mengapa. Catatan internal sensitif tidak disebar ke kasir tanpa permission yang sesuai; kasir tetap melihat bahwa customer sedang hold.
3. Cash sale dan payment obligation tidak dilarang oleh UI/hold. Hanya credit baru diblokir.
4. Setelah pembayaran/klarifikasi, Rina unset hold dengan reason; event immutable `customer_manual_hold_events` dan audit old→new mencatat perubahan.

Acceptance journey: hold block-only, reason wajib, metadata actor/time jelas, tidak ada mode warn-only V1.

### Journey F — Admin menyelesaikan duplicate customer dengan audit merge

Aktor: **Andi**. Kasir pernah membuat inline `UD Sumber Rezeki (Bu Ratna)` sementara admin sudah membuat `UD Sumber Rezeki`.

1. Dari warning atau `#/pelanggan?section=duplikat`, Andi memilih canonical eksplisit `UD Sumber Rezeki` dan merged-away `UD Sumber Rezeki (Bu Ratna)`.
2. Ia menjalankan preview. UI menampilkan counts contact persons, credit evaluations, manual hold events, policy conflicts, dan status `unavailable` untuk receivables/history/payment/future references sampai read model receivables tersedia. UI tidak menulis angka nol untuk data yang belum dapat dihitung.
3. Policy conflicts menunjukkan canonical versus merged-away untuk `creditEnabled`, due days, tier, hold, dimensions. Conservative V1 hanya `keep_canonical`; UI tidak menawarkan silent upgrade.
4. Andi mengisi reason dan idempotency key yang digenerate client sekali per workflow, lalu commit. Retry karena network mengembalikan `idempotentReplay=true`, bukan merge ganda.
5. Merged-away berstatus terminal `merged`, menampilkan `merged_into`, dan tidak dapat dipakai dokumen baru. Audit merge dapat dibuka user `audit.read`.

Acceptance journey: canonical eksplisit, preview dampak jujur, no auto-merge/delete, audit dan lineage utuh.

### Journey G — Backoffice mengevaluasi projected exposure sebelum menyetujui limit/transaksi

Aktor: **Rina**. Sales mengusulkan transaksi kredit Rp15.000.000 untuk UD Sumber Rezeki.

1. Rina membuka tab `evaluasi` customer, mengisi proposed financed amount `15.000.000,00` yang menjadi minor string `"1500000000"` scale-2, transaction date, due date final, dan source document hash/reference.
2. UI tidak meminta Rina mengisi open documents secara manual. Backend memakai server-side exposure adapter dari receivables open-items global across locations bila adapter sudah tersedia.
3. Jika adapter belum tersedia, panel menampilkan **“Exposure piutang belum tersedia; evaluasi proyeksi tidak dapat dianggap final”** dan tombol evaluasi final disabled dengan alasan. Tidak ada nol palsu.
4. Jika adapter tersedia, response menunjukkan decision `allowed/warned/blocked/override_required`, projected outstanding/count, current max overdue days, effective limit/action per dimension, lineage, reasons bahasa Indonesia, approvalCanOverride, policy hash, dan input hash.
5. Limit equality dijelaskan benar: enforcement hanya saat projected value `>` limit; sama dengan limit masih boleh.

Acceptance journey: projected exposure tidak dapat dimanipulasi client, reason manusiawi, evaluation evidence tersimpan dan teraudit.

---

## 2. Sitemap/routes client dan API

### Client hash routes

Current client memakai hash routing dan `CLIENT_MODULES`. Tambahkan satu module:

| Route | Tujuan | Query/deep link |
|---|---|---|
| `#/pelanggan` | daftar customer dan search/filter | `q`, `tier`, `status`, `hold`, `credit`, `verification` |
| `#/pelanggan?focus=<customerId>&tab=ringkasan` | detail identity/exposure summary | `focus`, `tab` |
| `#/pelanggan?focus=<customerId>&tab=kontak` | contact persons | `focus`, `tab` |
| `#/pelanggan?focus=<customerId>&tab=kredit` | customer credit policy + effective lineage | `focus`, `tab` |
| `#/pelanggan?focus=<customerId>&tab=hold` | manual hold state/history/actions | `focus`, `tab` |
| `#/pelanggan?focus=<customerId>&tab=evaluasi` | projected exposure evaluation | `focus`, `tab` |
| `#/pelanggan?focus=<customerId>&tab=audit` | audit drilldown object customer/merge/policy | `focus`, `tab` |
| `#/pelanggan?section=pengaturan&tab=global` | global credit policy | `section=pengaturan`, `tab` |
| `#/pelanggan?section=pengaturan&tab=tier` | tier master + tier policy | `section=pengaturan`, `tab`, optional `focusTier` |
| `#/pelanggan?section=pengaturan&tab=tipe` | customer type master | `section=pengaturan`, `tab` |
| `#/pelanggan?section=duplikat` | duplicate resolution workspace | `section=duplikat`, optional `canonical`, `candidates` |

Deep-link query keys adalah filter/focus/shareable state, bukan authority. Route unknown/invalid fail closed ke list dengan notice manusiawi.

### API/read-model surface

Gunakan route existing bila cukup. Tambahkan read model backend tipis **tanpa schema receivables** serta write route type master minimum karena spec mewajibkan type configurable:

- `GET /api/customers/:id/admin-summary` permission `customer.read`: detail customer, contacts, effective policy, duplicate warnings, hold metadata dan bounded recent manual-hold events, exposure read model, dan redaction flags. Field internal sensitif diredaction server-side per capability existing: customer/contact `notes` hanya untuk `customer.write`, `creditNotes` hanya untuk `customer.credit_policy.write`, dan sensitive `holdReason` plus reason fields pada manual-hold events hanya untuk `customer.credit_hold.write`; tanpa capability terkait response memakai `null` plus redaction flags, sementara fakta `holdActive` dan event timestamps tetap terlihat.
- Tidak ada permission/role grant customer baru dalam plan ini. Boundary sensitif memakai exact keys yang sudah registered agar tidak melampaui conservative floor ADR 0014.
- `POST /api/customer-types` permission `customer.write`: create custom type baru dengan key immutable; system seed `individual`/`organization` tidak dapat diduplikasi.
- `PATCH /api/customer-types/:id` permission `customer.write`: update name/description/active/sort order dengan reason untuk audit. System seed `individual`/`organization` tidak dapat diduplikasi/dihapus/diubah key-nya/dinonaktifkan karena creation path bergantung pada seed aktif; name/description/sort metadata dapat dikelola admin berpermission. Custom type dapat dinonaktifkan dengan UI warning bahwa customer existing tidak berubah dan type inactive tidak dapat dipilih untuk customer baru. Semua perubahan audit old→new.
- Exposure adapter contract internal backend, bukan endpoint baru receivables:

```ts
export interface CustomerExposureReadModel {
  status: 'exact' | 'unavailable';
  outstandingAmountMinor: string | null;
  openDocumentCount: number | null;
  maxOverdueDays: number | null;
  asOfBusinessDate: string | null;
  source: 'receivables-open-items' | 'unavailable';
  reason: string | null;
}

export interface CustomerExposureProvider {
  readModel(customerId: string): CustomerExposureReadModel;
  openDocuments(customerId: string): readonly OpenReceivableDocumentInput[] | null;
}
```

`null` berarti tidak diketahui/unavailable, bukan nol. `OpenReceivableDocumentInput` adalah type existing dari `src/customer-credit/policy.ts`; jangan membuat shape paralel. `readModel` untuk display summary; `openDocuments` untuk evaluation engine yang sudah ada dan harus tetap server-side. Provider exact diisi oleh read model receivables global across locations ketika receivables-core tersedia; sebelum itu `readModel.status='unavailable'` dan `openDocuments` null.

---

## 3. Exact permission matrix untuk setiap affordance

Remote restriction tetap dievaluasi identity-access server-side. Beberapa write keys current `remoteRestricted=true`; UI tidak boleh memutuskan remote boleh/tidak sendiri.

| Affordance UI | API/internal surface | Exact permission | Catatan enforcement |
|---|---|---|---|
| Melihat module/menu Pelanggan | client module + semua read API | `customer.read` | Hidden menu bukan security; direct API tanpa permission wajib 403. |
| Search/list customer, filter, pagination client | `GET /api/customers` | `customer.read` | Read coverage registry already exact. |
| Melihat global policy read-only | `GET /api/customer-credit-global-policy` | `customer.read` | Write tetap permission terpisah. |
| Melihat tier/type master read-only | `GET /api/customer-tiers`, `GET /api/customer-types` | `customer.read` | Write tetap permission terpisah; planned type write tidak mengubah read key. |
| Melihat detail identity/contact/type/tier/status/verification non-secret | `GET /api/customers/:id` / planned admin-summary | `customer.read` | Response wajib redacted untuk field internal sensitif bila actor tidak punya write capability terkait. |
| Melihat internal customer/contact notes | field `notes` customer/contact dalam admin-summary/detail response | `customer.write` | Kasir read-only tidak menerima catatan internal. |
| Melihat credit notes | field `creditNotes` dalam admin-summary/detail response | `customer.credit_policy.write` | Read-only credit viewer tidak menerima credit notes internal. |
| Melihat sensitive hold reason | field `holdReason` detail dalam admin-summary/detail response | `customer.credit_hold.write` | Kasir tetap melihat `holdActive` tetapi bukan catatan internal. |
| Melihat effective policy/lineage | `GET /api/customers/:id/effective-policy` | `customer.read` | Resolution server-side; field notes yang masuk response harus mengikuti redaction yang sama. |
| Melihat money contract metadata | `GET /api/customer-credit-money-contract` | `customer.read` | Presentation/debug contract, bukan authority. |
| Tambah customer admin | `POST /api/customers` | `customer.write` | Source `admin`; default credit dari policy, bukan input kasir. |
| Edit master customer/status/type/tier assignment | `PATCH /api/customers/:id` | `customer.write` | Merged terminal ditolak server. |
| Tambah/edit contact person | `POST /api/customers/:id/contacts` | `customer.write` | Primary/active transition teraudit. |
| Inline create dari kasir | `POST /api/customers/inline` | `customer.inline_create` atau alternative `customer.write` sesuai route registry | Tidak menampilkan credit controls; service harus hardened agar alternative permission benar-benar konsisten. |
| Membuat/mengubah tier master | `POST /api/customer-tiers` upsert by code | `customer.write` | Backend current sudah upsert dan audit tetapi harus hardened: tier system/default `umum` tidak boleh dihapus/dinonaktifkan/dijadikan non-default diam-diam. |
| Membuat type custom / mengubah metadata type | planned `POST /api/customer-types`, `PATCH /api/customer-types/:id` | `customer.write` | Route harus ditambahkan dan registered sebelum editor type dianggap operasional; key type immutable, system seed tidak dapat diduplikasi/dihapus/diubah key-nya/dinonaktifkan. |
| Edit global credit policy | `PATCH /api/customer-credit-global-policy` | `customer.credit_policy.write` | Sensitif; audit old→new. |
| Edit tier credit policy | `PATCH /api/customer-tiers/:id/credit-policy` | `customer.credit_policy.write` | Sensitif; audit old→new. |
| Edit customer credit policy / `credit_enabled` / due days / dimensions | `PATCH /api/customers/:id/credit-policy` | `customer.credit_policy.write` | Approval/re-auth sesuai identity policy, tidak di-hardcode UI. |
| Set/unset manual hold | `POST /api/customers/:id/hold` | `customer.credit_hold.write` | Reason wajib; block-only V1. |
| Menjalankan projected evaluation admin | `POST /api/customers/:id/credit-evaluation` | `customer.credit_evaluation.create` | Backend wajib memakai server-side exposure adapter; input openDocuments client ditolak 400. |
| Preview merge | `POST /api/customer-merges/preview` | `customer.merge.write` | Tidak bermutasi; tetap permissioned. |
| Commit merge | `POST /api/customer-merges` | `customer.merge.write` | Idempotency key, reason, atomic, `keep_canonical` V1. |
| Melihat audit customer/policy/hold/merge | `GET /api/audit` dengan filter `objectType`/`objectId`/`actionPrefix`; deep link existing `#/audit?objectType=customer&objectId=<id>` atau `objectType=customer_merge` | `audit.read` | Tidak membuat permission audit baru; memakai `audit.read` existing. |
| Mengubah role/permission user | identity admin routes | permission identity-access yang sudah ada, bukan customer-credit UI | Customer UI hanya menampilkan denied state, tidak manage access. |

**Prinsip matrix:** jika user tidak punya permission, prefer hide untuk affordance yang tidak relevan; gunakan disabled hanya bila action biasanya tersedia tetapi sedang invalid/locked/unavailable, selalu dengan alasan. Semua read `GET` memakai `csrf=false`; semua mutation `POST/PATCH` memakai `csrf=true` dan auth required. Server-side negative tests tetap wajib.

---

## 4. Exact-money display/input contract

### Canonical contract

- Canonical money minor string scale-2 sen memakai regex signed `^(0|-?[1-9][0-9]*)$` (no leading zero, no `-0`). Field customer-credit yang domainnya non-negative wajib menolak sign negatif di level validasi domain.
- Contoh: input operator `15.000.000,00` → canonical `"1500000000"`; input `125.000,50` → `"12500050"`.
- Internal arithmetic memakai `bigint` atau primitive exact-money lane; tidak ada `parseFloat`, `Number(...)`, `toFixed` untuk konversi nilai, arithmetic float, atau JSON number money.
- Count/days (`max_open_document_count`, `max_overdue_days`, `defaultDueDays`) adalah integer semantic types berbeda; boleh number safe-integer karena bukan money, tetapi tidak boleh dicampur dengan money.
- Input limit amount hanya non-negative; proposed financed amount positive. Nol literal valid bila domain mengizinkan, tetapi bukan kode “tidak boleh kredit”.
- Storage final mengikuti exact-money lane (`*_minor INTEGER` sesuai boundary receivables/exact-money). Customer-credit v12 current provisional TEXT tidak boleh dijadikan alasan membuat representasi paralel baru.

### Input/display client

Existing `formatMinorUnits` di `src/client/screens/admin/accounting-model.ts` sudah memformat canonical minor-unit strings secara exact tanpa `Number`. Jangan duplikat logic-nya. Pindahkan/extract ke helper bersama `src/client/exact-money.ts` atau re-export dari sana bila move besar tidak layak, lalu tambahkan parser input:

```ts
export type MinorUnitString = string;
export function parseIdrInputToMinorString(input: string): MinorUnitString;
export function formatMinorStringIdr(value: MinorUnitString): string; // exact formatting existing scale-2
export function assertCanonicalMinorString(value: unknown): asserts value is MinorUnitString;
export function assertNonNegativeMinorString(value: unknown): asserts value is MinorUnitString;
```

Parser bekerja pada string/grapheme digits, separator grup `.` opsional tetapi bila dipakai harus mengikuti grouping ribuan benar (`1.234.567`, bukan `12.34`), separator desimal `,` maksimal dua digit, menolak exponent/negative pada field non-negative, dan menormalisasi lewat string + `BigInt`; tidak memakai floating number. Formatter presentation-only dan selalu dua desimal untuk admin/backoffice.

**Open formatting gate yang dicatat eksplisit:** ADR/receivables plan menyebut product/owner polish gate apakah IDR scale-2 selalu dua desimal atau retail/cashier boleh hide trailing `,00`. Untuk admin/backoffice plan ini memakai konservatif **selalu dua desimal** (`Rp15.000.000,00`) agar scale terlihat eksplisit. Keputusan hide trailing zeros untuk cashier/retail tidak boleh diterapkan diam-diam ke admin/backoffice sebelum owner/product memutuskan.

---

## 5. Integration boundaries dengan future receivables open-items/payment

- Customer-credit UI tidak membuat open-items, invoice, allocation, payment, reversal, deposit, write-off, atau journal.
- Exposure exact dikonsumsi lewat adapter `receivables-open-items` global across locations. Sebelum adapter ada: `status='unavailable'`, amounts/counts `null`, reason manusiawi; UI disables final projected evaluation.
- Admin evaluation route tidak boleh menerima `openDocuments` dari client sebagai truth. Client hanya mengirim proposed amount/date/due date/source document hash. Backend mengisi exposure server-side.
- Posting sale credit masa depan memakai helper internal customer-credit seperti `evaluateCustomerCreditForPosting` sesuai receivables plan; helper itu bukan route publik dan tidak menuntut kasir punya `customer.credit_evaluation.create` secara implisit.
- Payment terhadap invoice customer inactive/archived tetap urusan receivables; customer UI tidak boleh menampilkan seolah hold/credit disabled memblokir pembayaran kewajiban lama.
- Merge impact untuk receivables/history/payment/future references mengikuti read model yang tersedia. Jika unavailable, UI menampilkan status itu. Jangan mendahului schema receivables atau memalsukan counts.
- Counterparty accounting 1:1 customer id adalah integration task receivables/accounting. UI customer tidak membuat shadow counterparty atau men-edit journal.

---

## 6. Vertical task breakdown

Setiap task TDD red-green-refactor, commit kecil, dan berhenti pada owner gate bila menemukan keputusan yang belum exact. `npm run verify` adalah gate utama; tambahkan `npm run test:browser` untuk task browser evidence. Task implementation runtime/schema tetap serial; lihat §8 untuk paralel aman.

Task 1-2 adalah prerequisite contract/backend yang tidak dapat dihindari. Task 3-7 adalah vertical feature slices: masing-masing mengkonsumsi/menyesuaikan read-model atau service backend, membangun UI, dan menghasilkan browser evidence untuk slice itu. Task 8-9 adalah hardening dan final acceptance end-to-end.

### Task 1 — Exact-money client/server contract guard

**Files:**
- Create: `src/client/exact-money.ts`
- Create: `tests/client-exact-money.test.ts`
- Modify: `src/client/screens/admin/accounting-model.ts` untuk reuse/move `formatMinorUnits` tanpa duplikasi.
- Do not modify: `src/customer-credit/money.ts` storage/scale semantics di lane UI; alignment legacy/canonical storage adalah exact-money cross-lane handoff.
- Test: `tests/client-accounting-model.test.ts`, `tests/customer-credit-policy.test.ts`, `tests/customer-credit-http.test.ts`

**Interfaces:**
- Produces `parseIdrInputToMinorString`, `formatMinorStringIdr`, `assertCanonicalMinorString`, `assertNonNegativeMinorString`.
- Consumes canonical scale-2 decision ADR 0014; does not consume legacy `rupiah(number)`.

**Acceptance criteria:**
- Parser membulatkan **tidak pernah**; input lebih dari 2 desimal ditolak.
- `"1500000000"` round-trip menjadi `Rp15.000.000,00` untuk admin/backoffice.
- Tidak ada pemakaian `rupiah(number)` untuk customer-credit exact money.
- Money wire strings tetap string di test HTTP.

**Verification:**
- `node --test tests/client-exact-money.test.ts`
- `npm run typecheck`
- grep/static test membuktikan tidak ada `parseFloat`/`Number` conversion di `src/client/exact-money.ts` dan customer-credit UI baru.

**Steps:**
- [ ] Tulis failing tests untuk valid/invalid separators, leading zeros, empty, exponent, negative, >2 decimal, round-trip.
- [ ] Implement string/BigInt parser-formatter minimum.
- [ ] Tambahkan static guard/no regression test.
- [ ] Jalankan verification commands.
- [ ] Commit `feat: add exact money client primitives`.

### Task 2 — Customer master/type read model + backend write prerequisites

**Files:**
- Create: `src/customer-credit/read-models.ts`
- Modify: `src/customer-credit/service.ts`
- Modify: `src/server/customer-credit-routes.ts`
- Modify: `src/identity/permission-registry.ts`
- Test: `tests/customer-credit-read-models.test.ts`, `tests/customer-credit-http.test.ts`

**Interfaces:**
- Produces `getCustomerAdminSummary(db, actor, customerId, exposureProvider?: CustomerExposureProvider)`.
- Produces response `CustomerAdminSummary` dengan `exposure: CustomerExposureReadModel`, bounded `manualHoldEvents`, redaction flags per sensitive field, dan sensitive fields null saat actor tidak punya write capability terkait.
- Produces `saveCustomerType(db, actor, input)` dan `updateCustomerType(db, actor, typeId, patch)` untuk type custom/master metadata.
- Uses only existing registered customer permissions; no new permission/role grant is introduced.
- Extends `listCustomers` query: `q`, `tier`, `status`, `hold`, `credit`, `verification`; tetap bounded deterministic order/limit.

**Acceptance criteria:**
- Filter kombinasi bekerja server-side dan tidak bocor ke user tanpa `customer.read`.
- `exposure` default `unavailable` dengan null values; tidak ada zero fabrication.
- Actor dengan hanya `customer.read` menerima redaction flags dan tidak menerima internal customer/contact `notes`, `creditNotes`, atau sensitive `holdReason`; actor menerima setiap field hanya bila punya write capability terkait (`customer.write`, `customer.credit_policy.write`, `customer.credit_hold.write`). Fakta `holdActive` tidak pernah disembunyikan.
- Endpoint `GET /api/customers/:id/admin-summary` terdaftar dengan exact permission `customer.read`, auth required, CSRF false.
- `POST /api/customer-types` dan `PATCH /api/customer-types/:id` terdaftar dengan exact permission `customer.write`, auth required, CSRF true; key immutable, duplicate key conflict, system seed `individual`/`organization` tidak dapat diduplikasi/dihapus/diubah key-nya/dinonaktifkan; perubahan name/description/sort metadata memakai reason dan audit.
- `saveCustomerTier` menolak deactivation tier system/default `umum` dengan error domain yang jelas; custom tier tetap dapat dinonaktifkan tanpa memindahkan customer existing.
- Actor dengan `customer.write` tetapi tanpa `customer.inline_create` dapat memakai inline create sesuai alternative registry, tetap hanya untuk unprivileged minimal payload; actor tanpa kedua key tetap 403 dan privileged fields tetap ditolak.
- Route coverage permission registry tetap 100%.

**Verification:**
- `node --test tests/customer-credit-read-models.test.ts tests/customer-credit-http.test.ts tests/permission-coverage.test.ts`
- `npm run verify`

**Steps:**
- [ ] Tulis failing tests filter matrix, unavailable exposure, type create/update, system type/tier seed invariant, sensitive redaction matrix, inline alternative permission, dan negative permission.
- [ ] Implement read model/service/query validation/type write service plus seed invariant and inline authorization hardening.
- [ ] Daftarkan route/permission registry.
- [ ] Jalankan verification.
- [ ] Commit `feat: add customer admin read model and type writes`.

### Task 3 — Customer master/type/tier/contact vertical UI

**Files:**
- Create: `src/client/customer-api.ts`
- Create: `src/client/screens/CustomerScreen.tsx`
- Create: `src/client/screens/customer-model.ts`
- Create: `src/client/screens/customer/CustomerList.tsx`
- Create: `src/client/screens/customer/CustomerDetail.tsx`
- Create: `src/client/screens/customer/ContactPersonsPanel.tsx`
- Create: `src/client/screens/customer/TypeTierSettingsPanel.tsx`
- Modify: `src/client/auth.ts`, `src/client/App.tsx`, `src/client/styles.css`
- Test: `tests/client-customer-model.test.ts`, `tests/customer-credit-http.test.ts`, browser scenario vertical slice ini

**Interfaces:**
- Consumes Task 1 formatter dan Task 2 endpoints.
- Produces route state parser `customerRouteFromSearch(search)` dan serializer stabil untuk deep links.

**Acceptance criteria:**
- Operator dapat search/filter/list, open detail, create/edit customer admin, manage contact person, dan mengubah verification `unverified`/`verified` dengan audit; verification tidak auto-block/auto-enable credit.
- Operator berpermission dapat membuat/mengubah type custom dan tier master dari `section=pengaturan`; system seed/protected states terlihat dan tidak dapat diedit seolah custom.
- Badges `credit`, `hold`, `unverified`, status lifecycle tidak bergantung hanya pada warna.
- Empty state berisi tindakan nyata (“Tambah customer”), loading skeleton tidak melompat, error punya retry.
- Kontrol write muncul/disabled sesuai permission matrix; server tetap enforcement.
- Browser evidence slice ini menunjukkan create customer + contact + custom tier/type di desktop atau mobile, dengan data seeded nyata.

**Verification:**
- `node --test tests/client-customer-model.test.ts`
- `npm run verify`
- Browser scenario desktop/mobile membuka `#/pelanggan` dengan seeded customer nyata.

**Steps:**
- [ ] Tulis failing model tests route parser, filter serialization, empty/error/permission state.
- [ ] Implement API client/types.
- [ ] Implement list/detail/contact/type-tier settings components dengan existing design system.
- [ ] Wire hash module/permission visible modules.
- [ ] Jalankan browser scenario vertical slice dan perbaiki defect lewat failing test.
- [ ] Jalankan tests + typecheck.
- [ ] Commit `feat: add customer master admin UI`.

### Task 4 — Global/tier/customer credit policy editor vertical

**Files:**
- Create: `src/client/screens/customer/CreditPolicyEditor.tsx`
- Create: `src/client/screens/customer/EffectivePolicyPanel.tsx`
- Create: `src/client/screens/customer/PolicyDimensionInput.tsx`
- Modify: `src/client/screens/CustomerScreen.tsx`, `src/client/customer-api.ts`, `src/client/styles.css`
- Test: `tests/client-customer-policy-model.test.ts`, backend existing policy/service/http tests

**Interfaces:**
- Consumes `GlobalCreditPolicy`, tier/type lists, customer detail, effective policy response.
- Produces patch shapes exact untuk global/tier/customer; tri-state `{mode:'inherit'|'unlimited'|'value', value?: string|number|null}` sesuai runtime API.

**Acceptance criteria:**
- Setiap dimension/action punya lineage global/tier/customer dan state `inherit/unlimited/value` tidak ambigu.
- `credit_enabled` perubahan memerlukan reason; due days positive integer; max overdue days/count integer non-money.
- Global null/unlimited dan zero literal terlihat berbeda.
- Save success/failure tidak menghilangkan draft; conflict/validation server dipetakan ke copy Indonesia yang actionable.
- Negative API tests tetap membuktikan 403 untuk tanpa `customer.credit_policy.write`.

**Verification:**
- `node --test tests/client-customer-policy-model.test.ts`
- `npm run verify`
- Browser evidence edit global/tier/customer dan effective lineage visible.

**Steps:**
- [ ] Tulis failing tests patch serialization tri-state dan validation client.
- [ ] Implement policy editor per level.
- [ ] Implement effective lineage panel.
- [ ] Wire save/re-auth/approval-neutral flow (approval decision tetap identity system, bukan UI custom).
- [ ] Jalankan verification.
- [ ] Commit `feat: add customer credit policy editors`.

### Task 5 — Manual hold vertical

**Files:**
- Create: `src/client/screens/customer/ManualHoldPanel.tsx`
- Modify: `src/client/screens/CustomerScreen.tsx`, `src/client/customer-api.ts`
- Test: `tests/client-customer-hold-model.test.ts`, `tests/customer-credit-service.test.ts` bila perlu regression backend

**Acceptance criteria:**
- Set/unset hold dengan reason, optional valid-until date, actor/time/history visible.
- Copy eksplisit: hold hanya memblokir kredit baru; cash sale/payment tidak diblokir.
- Merged/inactive customer tidak dapat diubah seenaknya; error server ditampilkan.
- Permission-less user tidak melihat tombol write, tetapi direct API negative tests sudah menolak.

**Verification:**
- `node --test tests/client-customer-hold-model.test.ts`
- `npm run verify`
- Browser evidence hold aktif/nonaktif dengan reason terlihat.

**Steps:**
- [ ] Tulis failing model test form state/disabled/error.
- [ ] Implement panel + API wiring.
- [ ] Verifikasi server regression bila menyentuh service.
- [ ] Commit `feat: add manual customer credit hold UI`.

### Task 6 — Projected exposure evaluation hardening + UI

**Files:**
- Modify: `src/customer-credit/service.ts`
- Modify: `src/server/customer-credit-routes.ts`
- Create: `src/client/screens/customer/CreditEvaluationPanel.tsx`
- Test: `tests/customer-credit-evaluation-exposure.test.ts`, `tests/client-customer-evaluation-model.test.ts`, browser final

**Interfaces:**
- Backend input admin tidak menerima `openDocuments` client; internal service memakai `CustomerExposureProvider.openDocuments` server-side.
- Produces UI state `evaluationAvailability: 'ready'|'unavailable'` dengan reason.

**Acceptance criteria:**
- Request berisi `openDocuments` dari client ditolak 400 secara documented/tested; ini fail-closed dan tidak trusting client.
- Tanpa adapter exact, UI disables evaluasi final dengan copy unavailable. Tidak ada evaluasi yang tampak final dari exposure kosong palsu.
- Dengan adapter exact, output menunjukkan decision, dimension lineage, projected amount/count, overdue days, reasons, approvalCanOverride, hashes.
- Boundary equality (`projected == limit`) tidak memicu enforcement; `>` memicu sesuai action.
- Evaluation tersimpan/audit.

**Verification:**
- `node --test tests/customer-credit-evaluation-exposure.test.ts tests/client-customer-evaluation-model.test.ts`
- `npm run verify`
- Browser evidence unavailable state dan/atau adapter fixture exact state.

**Steps:**
- [ ] Tulis failing backend tests client-supplied exposure rejection behavior exact.
- [ ] Tulis unavailable adapter tests.
- [ ] Implement backend hardening.
- [ ] Implement evaluation panel copy/states.
- [ ] Jalankan verification.
- [ ] Commit `feat: harden projected customer credit evaluation UI`.

### Task 7 — Duplicate warning, merge workspace, dan merge audit UI

**Files:**
- Create: `src/client/screens/customer/DuplicateMergeWorkspace.tsx`
- Create: `src/client/screens/customer/MergeImpactPreview.tsx`
- Modify: `src/client/screens/CustomerScreen.tsx`, `src/client/customer-api.ts`
- Test: `tests/client-customer-merge-model.test.ts`, `tests/customer-merge.test.ts`

**Acceptance criteria:**
- Kandidat duplicate menampilkan alasan deterministic similarity, bukan “mirip” generik.
- Actor dengan `customer.merge.write` tetapi tanpa `customer.read` dapat preview/commit merge karena detail dibaca lewat internal scoped-to-merge read; actor tanpa `customer.merge.write` tetap 403.
- Canonical dan merged-away dipilih eksplisit; canonical tidak dapat ikut merged-away; maksimum sesuai backend.
- Preview menampilkan impact counts yang tersedia dan status unavailable untuk data receivables/history/payment/future references.
- Policy conflicts terlihat; V1 hanya `keep_canonical` dan copy menjelaskan credit policy tidak naik diam-diam.
- Commit memakai idempotency key stabil per attempt workflow; retry/replay tidak double-merge.
- Merged-away terminal state/lineage visible; audit drill ke `audit.read` bila user berpermission.

**Verification:**
- `node --test tests/client-customer-merge-model.test.ts tests/customer-merge.test.ts`
- `npm run verify`
- Browser evidence preview→confirm→replay-safe state.

**Steps:**
- [ ] Tulis failing model/backend tests selection/validation/idempotency lifecycle dan merge-only permission consistency.
- [ ] Implement backend scoped-to-merge detail read hardening untuk gap current yang sudah teridentifikasi.
- [ ] Implement duplicate workspace dan preview.
- [ ] Implement commit confirmation + audit links.
- [ ] Jalankan verification.
- [ ] Commit `feat: add customer duplicate merge workspace`.

### Task 8 — Operational states, accessibility, mobile/backoffice hardening

**Files:**
- Modify: semua customer screen/components yang dibuat Task 3-7.
- Modify: `src/client/styles.css`.
- Test: `tests/client-accessibility.test.ts`, focused model tests.

**Acceptance criteria:**
- WCAG 2.2 AA: semua controls keyboard reachable, focus visible, labels exact, form errors programmatically associated, tab/accordion mengikuti ARIA APG, status async memakai `aria-live` sopan.
- Tabel desktop punya sticky/header/alignment angka yang benar; di mobile 360px tidak overflow tak terbaca. Bila horizontal scroll dipakai, region focusable dan diberi label.
- Touch target minimal ±44px; aksi penting tidak hover-only; contrast normal text >= 4.5:1.
- Loading/empty/error/denied/disabled/stale/save-success states ada untuk list, detail, policy, hold, evaluation, merge.
- Session invalid/relock existing shell tidak menghapus draft; mutation in-flight tidak double-submit.

**Verification:**
- `node --test tests/client-accessibility.test.ts`
- `npm run verify`
- Browser QA desktop + mobile; axe/regression checks existing tidak regresi.

**Steps:**
- [ ] Tulis/perluas accessibility regression tests dari defects yang ditemukan.
- [ ] Perbaiki semantic/keyboard/focus/contrast/responsive states.
- [ ] Jalankan browser inspection nyata; perbaiki clipping/overflow.
- [ ] Commit `fix: harden customer admin UI accessibility`.

### Task 9 — Browser evidence, anti-slop review, final acceptance

**Files:**
- Modify: `tests/browser-qa/run.ts` untuk scenario customer vertical slices; bila helper diperlukan, create `tests/browser-qa/customer-credit-scenes.ts`.
- Evidence output: `artifacts/browser-qa/latest/report.json`, `artifacts/browser-qa/latest/report.md`, dan screenshots di `artifacts/browser-qa/latest/screenshots/` sesuai harness existing; jangan commit artifact besar/secrets.
- Test: browser QA + full verify.

**Acceptance criteria:**
- Browser evidence mencakup desktop backoffice 1366px dan mobile harness 390px plus inspeksi narrow 360px untuk: list/detail, policy editor effective lineage, hold, duplicate preview, evaluation unavailable/exact fixture.
- Console bebas error; tidak ada screenshot halaman kosong sebagai bukti.
- Anti-slop review selesai: tidak ada purple/indigo default, excessive gradients, rounded-everything, stock card grid, fake metrics/zero, nested cards dekoratif, ikon tanpa makna, copy lorem/placeholder, atau dekorasi yang tidak menjawab state.
- Final `npm run verify` dan `npm run test:browser` hijau tanpa skip/mocked permission pada acceptance akhir.

**Verification:**
- `npm run test:browser`
- `npm run verify`

**Steps:**
- [ ] Tambah browser scenario/selectors/fixtures nyata.
- [ ] Jalankan browser harness, catat defect, perbaiki lewat TDD task kecil.
- [ ] Lakukan anti-slop review visual pada screenshot/rendered UI dan koreksi highest-impact issue.
- [ ] Jalankan full verify.
- [ ] Commit `test: add customer admin browser evidence`.

---

## 7. Accessibility/mobile/backoffice dan state requirements

### Accessibility minimum

- Satu `h1` per screen; heading order tidak lompat; tab memakai `role=tablist/tab/tabpanel` atau pola existing yang sudah accessible.
- Input punya visible label; help/error memakai `aria-describedby`; error summary tidak menggantikan inline error.
- Tombol disabled punya alasan yang dapat diakses; jangan hanya menghilangkan pointer events.
- Badge status memakai text/icon plus warna; overdue/block tidak warna saja.
- Focus setelah create/edit/delete pindah ke confirmation/detail yang relevan dan tidak hilang di background.
- Tabel data memakai semantic table; responsive transformation tidak merusak reading order.

### Mobile/backoffice minimum

- Layout utama usable pada 360px tanpa horizontal page scroll; panel detail boleh accordion/tabs.
- Filter penting tetap reachable; tidak menaruh aksi destruktif/berpermission di lokasi tap yang mudah salah.
- Numeric money right-aligned di desktop dan tetap monospaced/tabular bila font system mendukung.
- Copy Indonesia ringkas tetapi tidak ambigu; gunakan istilah operasional toko (“tahan kredit”, “tanpa limit”, “ikut tier/global”).

### State matrix minimum

| Surface | Loading | Empty | Error | Denied | Disabled/unavailable | Success |
|---|---|---|---|---|---|---|
| List | skeleton rows | belum ada customer / tidak ada hasil filter | retry | copy permission | filter invalid reset | refresh non-destructive |
| Detail | skeleton panel | customer tidak ditemukan | retry/back | tab write hidden/disabled | merged terminal read-only | save confirmation |
| Contacts | skeleton | belum ada contact, optional explanation | retry | write hidden | inactive/merged | primary/audit visible |
| Policy | skeleton effective panel | config belum override | field-level server validation | write hidden | approval/re-auth state bila policy meminta | lineage updated |
| Hold | skeleton | tidak sedang hold | retry | write hidden | valid-until invalid/merged | hold state updated |
| Evaluation | pending deterministic | exposure unavailable explained | retry | permission hidden | unavailable adapter | result evidence/hash visible |
| Merge | preview loading | no candidates | retry/conflict | merge hidden | conflicts/requirements unmet | commit/idempotent replay visible |

### Anti-slop review checklist wajib sebelum merge UI

- Apakah UI memakai token/component/spacing existing KasirSendiri, bukan membuat design system paralel?
- Apakah setiap badge/status membawa informasi operasional nyata dan bukan dekorasi?
- Apakah nol tidak dipakai untuk data unavailable?
- Apakah cards/panels tidak bertumpuk hanya untuk terlihat “modern”; proximity/hierarchy sudah cukup?
- Apakah copy error memberi tindakan berikutnya, bukan “terjadi kesalahan”?
- Apakah tidak ada fake proof/fake counts/fake audit/fake evaluation?
- Apakah motion tidak mengganggu input, tidak ada animasi dekoratif berat, reduced-motion aman?
- Apakah responsive rendering benar-benar diperiksa, bukan hanya CSS diasumsikan?
- Apakah ikon/dekorasi yang tidak menjelaskan state dihapus?
- Apakah screen tetap terasa seperti backoffice toko Indonesia: dense, cepat dibaca, jujur, dan operasional?

---

## 8. Paralel versus serial saat implementation

Governance repo saat ini: implementation tetap serial. Bila owner secara eksplisit mengizinkan implementation subagents untuk module ini, gunakan tepat satu writing implementation subagent per task, satu per satu; tidak ada parallel write subagents. Review/adversarial/research subagents read-only boleh paralel.

### Wajib serial

1. Exact-money alignment/versioning terhadap customer-credit money contract sebelum UI mengklaim scale final untuk data legacy.
2. Backend read-model/API contract sebelum wiring production UI yang memakai response itu.
3. Evaluation exposure hardening backend sebelum enabling evaluasi final UI.
4. Duplicate merge backend regression sebelum mempercayai browser merge evidence.
5. Migration/schema runtime apa pun melalui orchestrator/integration branch; lane-local numbering tidak final.
6. Browser evidence/anti-slop/final verify setelah UI vertical slices cukup lengkap.
7. Owner gates harus selesai/diterima sebelum final production claim yang bergantung padanya.

### Boleh paralel sebagai non-runtime/read-only/contract work

- Copywriting Indonesia, accessibility review checklist, anti-slop review plan, browser fixture design.
- Client presentational components terhadap fixture/type contract sementara backend read model dibangun, selama tidak merge sebelum integration.
- Unit test design untuk parser exact-money dan policy tri-state.
- Read-only review permission matrix/audit mapping.
- Browser harness scaffolding yang tidak mengubah schema production.

### Tidak boleh paralel meskipun tampak independen

- Menambah schema receivables/open-items dari lane customer UI.
- Membuat representasi exact-money paralel atau conversion factor-100 implisit.
- Mengubah permission registry dan route server di dua lane bersamaan tanpa orchestrator.
- Mengaktifkan evaluation final sementara exposure adapter belum exact.
- Mengimplementasikan payment/open-items UI receivables di lane ini.

---

## 9. Owner gates yang benar-benar masih open

ADR 0014 **tidak dibuka ulang**. Yang sudah decided dan tidak boleh dipertanyakan lagi: money scale 2, quantity scale 6, percent/rate scale 6, default customer credit policy decisions pada spec, manual hold block-only, duplicate merge V1, channel/control-floor receivables yang tercantum di ADR.

Gates yang masih open dan relevan untuk plan ini:

| Gate | Status | Dampak pada UI admin customer credit | Sikap plan |
|---|---|---|---|
| Formatting/display IDR scale 2: selalu dua desimal vs hide trailing `,00` | **Open product/owner polish gate** | Copy/display consistency | Admin/backoffice konservatif selalu dua desimal; jangan putuskan pola cashier/retail di lane ini. |
| Exact-money legacy policy threshold migration/versioning | **Open cross-lane owner gate** | Nilai limit/policy yang dibuat sebelum scale final dapat ambigu | UI tidak boleh mengklaim/migrasikan legacy values; versioning/migration menunggu exact-money owner decision. |
| Exact-money API compatibility window saat wire shape number→string berubah | **Open cross-lane owner gate** | Browser/client compatibility saat deploy bertahap | Customer UI baru memakai exact strings; mixed legacy/exact input ditolak sampai owner menetapkan window. |
| Exact-money migration execution mode/rollback acceptance/legacy cleansing | **Open cross-lane owner gate untuk full migration** | Tidak menghalangi greenfield UI contract, tetapi menghalangi production cleansing global | Tidak ada rollback/cleansing di lane UI. |
| Backoffice non-cash tanpa evidence bank/external settlement | **Open owner gate receivables** | Tidak langsung blocking customer-credit admin UI, tetapi mempengaruhi future payment/open-items links | Jangan menampilkan payment settlement/reconciliation di UI ini. |

---

## 10. Decisions/assumptions plan ini

1. Memakai satu hash module `#/pelanggan` dengan query `section`, `tab`, dan `focus`, mengikuti router existing daripada membangun nested router baru.
2. Tidak menambah permission/role grant customer baru. Tab audit memakai `audit.read` existing; boundary sensitive read memakai write capability existing (`customer.write`, `customer.credit_policy.write`, `customer.credit_hold.write`) karena role grant baru tidak otomatis approved oleh ADR 0014. Bila owner nanti ingin read-only sensitive access tanpa write, itu owner/identity decision terpisah dan bukan diasumsikan plan ini.
3. Type customer management menjadi vertical slice backend+UI: plan menambahkan `POST /api/customer-types` dan `PATCH /api/customer-types/:id` permission `customer.write`, dengan key immutable serta system seed protected dari delete/key-change/deactivation. Tier system/default `umum` juga protected dari deactivation karena creation path bergantung padanya. UI tidak boleh dirilis sebagai editor operasional sebelum invariant itu enforced server-side dan permission-covered.
4. Merge impact fields yang unavailable karena receivables/history belum ada ditampilkan sebagai unavailable, bukan nol.
5. Admin/backoffice formatting selalu dua desimal sampai owner polish gate memutuskan pola lain.
6. Tidak ada export customer/credit di V1 UI ini; export akan menjadi permission-sensitive surface tersendiri.
7. Merge credit-enabled customer tidak menambah approver berbeda hardcoded di UI. Exact enforcement memakai `customer.merge.write`; bila identity-access approval policy nanti mengikat high-risk action, itu policy server/identity umum, bukan decision produk baru lane ini.
8. Plan ini tidak mengubah schema, runtime, tests, package, `main`, dan tidak membuka PR/push/merge.

---

## 11. Docs-only validation saat plan ditulis

- Structural self-review dilakukan terhadap delapan output wajib: journeys, sitemap/matrix, vertical tasks, money contract, accessibility/states/anti-slop, receivables boundaries, owner gates, parallel/serial.
- `git diff --check` dijalankan pada diff lane docs-only dan harus pass sebelum commit.
- Tidak ada perubahan `src/`, schema, tests, package, atau branch `main` dalam lane ini.
