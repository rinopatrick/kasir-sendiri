# Accounting Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun `accounting-core` production-grade: COA extensible, journal double-entry immutable/balanced/idempotent, posting rules exact-money, reversal-only correction, custody channel, drawer reconciliation, opening-balance contract, dan read/audit boundary yang siap menjadi prerequisite receivables.

**Architecture:** Tambahkan modul `src/accounting/*` sebagai satu-satunya writer journal. Modul bisnis existing (`payments`, `posting`, `transfers`) tetap menulis operational ledger, tetapi production use case mereka memanggil `postBusinessDocument` dalam transaction yang sama. Schema baru additive melalui migrasi berikutnya; data operational lama tidak direwrite. Semua uang journal memakai integer minor unit IDR sen (`bigint`) dan konversi dari `REAL` legacy hanya lewat exact decimal/rational boundary.

**Tech Stack:** TypeScript, Node.js `node:sqlite` `DatabaseSync`, `node:test`, `node:assert/strict`, Vite/React untuk permukaan admin minimal, permission/audit/approval infrastructure `src/identity/*` yang sudah ada.

## Status lane dan sumber otoritas

Dokumen ini documentation-only. Implementation lane berikutnya wajib membaca ulang sumber otoritas bila konflik ditemukan.

> **Owner amendment 2026-12-06:** semua owner gate di dokumen ini sudah diputuskan melalui `docs/decisions/0012-accounting-access-owner-decisions.md`. Bila rekomendasi lama di plan ini berbeda dengan ADR 0012, ADR 0012 menang.

- `docs/specs/2026-12-03-accounting-core.md` — kontrak owner-approved accounting-core.
- `docs/specs/2026-12-03-identity-access.md` dan `docs/superpowers/plans/2026-12-03-identity-access.md` — actor, permission, approval, audit, session/device/location context.
- `docs/decisions/0004-posting-engine-provisional-controls.md` — residual implementation posting existing.
- `docs/decisions/0005-posting-policy-final-first.md` — moving average, negative stock, discount floor.
- `docs/decisions/0006-transfer-instant-no-in-transit.md` — transfer instan atomik tanpa status in-transit.
- `docs/decisions/0011-credit-prerequisites-and-capability-map.md` — dependency order dan boundary receivables.
- `docs/specs/2026-12-02-credit-receivables-capability-map.md` — data ownership lintas modul.

## Scope exact

Termasuk dalam implementation slice ini:

1. Schema additive accounting: COA, posting-rule versions, journal header/line, dimensions, channel custody mapping, settlement evidence, drawer variance decision, opening balance batch minimal.
2. Exact decimal/rational money helper shared, termasuk konversi deterministic legacy `number/REAL` ke minor unit sen.
3. Internal posting service `postBusinessDocument` + pure posting-rule builders + reversal/correction journal.
4. Retrofit atomic posting untuk dokumen yang sudah ada: sale document tunai/non-tunai, purchase, transfer instan, adjustment, inventory reversal, drawer close variance decision, settlement evidence, opening balance.
5. Permission registry, route registry, permissioned read API, semantic reverse/correct endpoint, audit events, approval hooks untuk reversal/drawer decision bila policy mensyaratkan.
6. Read model minimum: journal list/detail, trial balance, GL detail, inventory valuation reconciliation, cash/bank position, clearing aging, cutover batch detail.
7. Permukaan admin minimum untuk journal/investigasi dan drawer exception decision; bukan full financial statement UI.
8. Test unit/integration/API/invariant/security/performance smoke dalam `npm run verify`.

Non-scope exact:

- Receivables core, customer/credit policy, deposits/returns/refunds, purchasing/payables workflow lengkap.
- Full historical backfill atau migration import UI; slice ini hanya menyediakan journal/opening-balance contract yang dipakai `migration-cutover`.
- Full financial statement UI, tax filing/e-faktur, multi-currency revaluation, landed cost.
- Workflow settlement manual untuk kasir; kasir tetap hanya menyatakan QRIS/transfer/debit diterima.
- Mengedit operational ledger lama atau mengarang evidence settlement purchase lama.

## Prerequisite identity-access

Implementation tidak boleh dimulai sebelum owner secara eksplisit membuka lane `accounting-core` dan baseline identity-access menyediakan kontrak berikut di branch implementasi:

1. `ActorContext` server-derived dengan `userId`, `sessionId`, `deviceId`, `deviceType`, `locationId`, `isRemote`, `authVersion`.
2. `writeAuditEvent` append-only dan redacted.
3. `evaluateActionPolicy` dan permission registry closed-world.
4. `validateApprovalForConsumption` di luar business transaction serta `consumeApproval` atomik di dalamnya.
5. Router default-deny dan coverage permission untuk semua route baru.
6. Tidak ada authority actor/device/location dari body client.

Baseline worktree saat plan ini ditulis sudah memuat implementation identity-access schema v6, tetapi lane tersebut masih bergerak. Karena itu seluruh integrasi dibuat additive dan anti-conflict; lihat strategi integrasi di bawah.

## Keputusan final yang tidak boleh dibuka diam-diam

1. Double-entry balanced; posted journal immutable; koreksi reversal/correction baru.
2. Journal service satu-satunya writer journal; business module tidak menulis SQL journal langsung.
3. Business document + operational ledger + journal + audit + idempotency commit/rollback atomik.
4. Money journal exact integer minor unit/fixed precision; bukan float authoritative.
5. COA seed owner-approved; counterparty/location/item/channel/bank/session adalah dimensions, bukan akun per entitas.
6. Discount eksplisit adalah contra revenue; price override biasa bukan accounting discount otomatis.
7. PPN default `none`; inclusive/exclusive/rates configurable exact, tanpa inferensi transaksi lama.
8. QRIS/transfer/debit sederhana bagi user; custody internal harus akurat dan settlement movement otomatis/invisible saat evidence valid tersedia.
9. Drawer variance record-first; tidak auto-post buta; decision berpermission menghasilkan journal.
10. Stok/availability/valuation strictly per-location; company-wide aggregate hanya analitik permissioned.
11. Cost basis moving average; negative stock default blocked; transfer instan atomik.
12. Clean cutover ber-evidence; unknown settlement tidak diarang; opening balance offset `3900`.

## Keputusan teknis yang diambil plan ini

Ini bukan owner product decision baru; implementer boleh mengubah hanya bila review menemukan evidence lebih baik dan mencatat alasannya.

1. **Minor unit:** journal memakai sen IDR scale 2. SQLite menyimpan `INTEGER` signed 64-bit; TypeScript domain memakai `bigint` hanya untuk arithmetic internal. Semua canonical payload, idempotency payload/result, audit payload, API JSON, dan test snapshots memakai **string decimal minor** seperti `"12500"`. Jangan pernah memasukkan bigint ke `canonicalPayloadHash`, `executePosting`, `JSON.stringify`, atau `writeAuditEvent` — ketiganya menolak atau gagal serialize bigint.
2. **SQLite bigint IO:** write path boleh bind bigint untuk kolom minor karena `node:sqlite` mendukung bigint; read path wajib memakai statement `.setReadBigInts(true)` atau helper query accounting yang melakukannya secara seragam. Tidak boleh membaca kolom minor sebagai `number` default karena precision loss silent. Boundary API mengubah bigint hasil baca menjadi string.
3. **Legacy conversion:** `number` legacy dibaca lewat shortest round-trip decimal (`JSON.stringify(value)`), di-parse exact, lalu rounding half-up ke sen hanya pada boundary line/document yang ditentukan rule. Tidak ada konversi via `Math.round(value * 100)` langsung.
4. **Tax division:** inclusive/exclusive memakai rational bigint exact, bukan pembagian float atau fixed-point pendek. Pembulatan half-up ke sen terjadi per line/rate group.
5. **Canonical hash dan idempotency journal:** journal memakai `canonicalPayloadHash` dari `src/lib/canonical-json.ts` (versioned) atas payload yang sudah string-shaped. Journal **tidak** memakai `executePosting` untuk envelope idempotencynya — `executePosting` men-stringify payload/result dengan JSON dan akan gagal atau menyimpan bentuk yang tidak diinginkan. Idempotency authoritative journal adalah `accounting_journal_entries.idempotency_key UNIQUE` + perbandingan `payload_hash` dalam transaction yang sama: key sama + hash sama → replay result; key sama + hash beda → conflict error sebelum side effect. `posting_requests`/`executePosting` tetap milik operational business posting existing.
6. **Journal idempotency key exact:** `acct:` diikuti SHA-256 hex dari `canonicalJson([sourceType, sourceId, String(sourceEventVersion), callerIdempotencyKey])`. Hash mencegah collision/truncation dan menghindari panjang key caller. Key journal turunan memakai elemen tambahan `"reverse"` atau `"correct"` pada input array sebelum digest.
7. **Journal number:** `journal_no` immutable berformat `JRN/<yyyymmdd>/<sequence harian 6 digit zero-padded>` yang diterbitkan dalam transaction memakai table counter `accounting_journal_sequences`. Nomor bukan security boundary; id tetap primary key opaque `jrn_<uuid>`.
8. **Custody seed conservative:** `cash` → `cash_drawer`; channel non-tunai existing (`qris`, `transfer_debit`) default `provider_custody` kecuali admin berpermission mengonfigurasi `bank_direct` karena channel itu memang berarti uang sudah terverifikasi di bank/e-money. Ini conservative truth, bukan hardcode toko.
9. **Settlement evidence contract V1:** dokumen internal `channel_settlement_evidence` berisi `evidenceRef`, channel/bank, gross/fee/net minor, `settledAt`, `source`, hash, dan idempotency key. Adapter bank mutation/provider spesifik deferred, tetapi evidence manual backoffice berpermission lewat endpoint permissioned adalah jalur production minimum V1.
10. **No legacy rewrite:** tabel `movements`, `sale_documents`, `payment_allocations`, `cash_sessions` tidak dimigrasi nilainya. Mereka tetap evidence operational; journal baru mulai real-time setelah cutover/posting integration.
11. **Actor context mandatory:** semua production write path accounting-integrated (`postSaleDocument`, `postInstantTransfer`, `postPurchase`, `postAdjust`, `postReversal`, reversal/correction journal, drawer decision, settlement evidence, cutover) wajib menerima full `ActorContext` identity. Tidak ada fallback system actor, tidak ada fabrikasi actor, dan tidak ada skip journal bila context absen — absent context adalah hard-fail. Test fixtures bermigrasi ke `tests/helpers/identity-actor-context.ts` yang membuat user/device/session nyata karena `validateActorSession` memvalidasi session live; `scripts/posting-gate.ts` harus memakai fixture itu atau dinyatakan development-harness non-production di internal surface registry.
12. **Counterparty minimum:** accounting memiliki slim generic dimension registry `accounting_counterparties` hanya untuk referential integrity (`id`, `type`, `display_name`, `external_ref`, `active`). Customer rich master/credit policy tetap milik `customer-credit-policy`; registry ini bukan customer module dan tidak menyimpan limit/term/tier. Journal line yang memakai counterparty wajib refer ke row registry ini; purchase `on_account` wajib membawa counterparty supplier.
13. **Manual journal:** metadata `allow_manual_posting` disimpan untuk forward compatibility, tetapi V1 tidak membangun manual journal bebas. Semua journal masuk lewat semantic document/resmi atau semantic correction endpoint.
14. **Opening float:** V1 tidak mengarang sumber custody float lama. Opening float existing tetap operational evidence; cash position reconciliation menandai float tanpa dokumen custody sebagai review difference. Dokumen cash movement/custody baru hanya dibuat bila owner/admin memasukkan sumber eksplisit.
15. **Approval multi-location:** payload approval accounting membawa `locationId` integer utama (wajib, untuk compatibility queue scoping identity yang mengekstrak `$.locationId`) plus `locationIds` array lengkap untuk dokumen multi-location. Money dalam payload approval memakai decimal-text string, bukan number/bigint. Validator accounting menolak payload multi-location yang tidak membawa keduanya secara konsisten.
16. **Cash change exact:** untuk behavior legacy, net cash effect adalah `cashTenderedMinor - changeMinor`. Bila positif → `Dr 1000`; nol → tidak ada line kas; **negatif → `Cr 1000` sebesar magnitude**, sehingga overpay non-cash dengan kembalian tunai tetap balanced tanpa plug (contoh: QRIS 100000 untuk sale 90000, kembalian 10000 tunai → `Dr 1020 100000 / Cr 1000 10000 / Cr 4000 90000`). Non-cash tender tetap debit penuh sesuai custody channel karena memang uang masuk ke custody itu.
17. **Exact divergence rule:** journal sale diturunkan dari input lines/payments/change yang dikonversi exact, bukan dari total float. Setelah conversion, wajib berlaku identitas `sum(paymentsMinor) - changeMinor = collectibleMinor = sum(netLineMinor)` tanpa toleransi. Stored float `sale_documents.total/total_paid/change_amount` diverifikasi terkonversi half-up ke sen yang sama; bila tidak sama, posting hard-fail daripada menambah plug.
18. **Reconciliation exact doctrine:** inventory valuation reconciliation membandingkan journal `1200` dengan movement cost evidence yang dikonversi exact per item/location (konversi half-up yang sama seperti saat posting), bukan moving average live bertipe float. Post-cutover tolerance nol; residual legacy hanya boleh dijelaskan oleh opening balance/adjustment document, tidak boleh muncul sebagai noise `unexplained_difference`.
19. **Audit key naming:** payload audit accounting tidak boleh memakai key yang mengandung substring sensitif `session` atau `code` karena redaction identity (`SENSITIVE_KEY_PARTS`) akan me-redact-nya silent. Gunakan `drawerId`, `channelKey`, `accountKey`, `journalId`, `journalNo`, `sourceId`; identifier penting juga masuk `objectType`/`objectId`. Approval code/secret tidak pernah masuk audit. Bila exact-key exception dibutuhkan, negosiasikan additive `NON_SECRET_AUDIT_KEYS` dengan lane identity — jangan mengubah semantics redaction.
20. **Dual-nature seed accounts:** `5100` dan `5300` diseed sebagai `type='expense'`, `normal_balance='debit'`; gain/overage dicatat sebagai credit pada akun yang sama sehingga net balance terbaca sebagai expense/income adjustment tanpa akun tambahan.
21. **Backdating:** `documentDate` boleh lebih awal dari `postedAt` hanya untuk source type migration/backfill (`opening_balance`) atau bila actor punya permission/policy backdating eksplisit dari identity-access. Dokumen operasional baru yang backdate di luar policy ditolak; V1 tidak membuka endpoint backdating bebas.

## Owner questions historis — resolved by ADR 0012

Pertanyaan berikut adalah decision finansial/produk yang pada awalnya terbuka saat plan ini ditulis. Semuanya sudah dijawab owner pada 2026-12-06 melalui `docs/decisions/0012-accounting-access-owner-decisions.md`; teks di bawah dipertahankan sebagai konteks historis dan bukan open gate lagi.

1. **Cost moving average dalam dunia strictly per-location.** Evidence final menggabungkan cost basis moving average dengan stock/valuation strictly per-location, tetapi tidak menyebut exact apakah moving average dihitung per item-location atau tetap company-wide lalu dialokasikan. Rekomendasi plan: hitung per item-location, dan transfer membawa cost dari lokasi asal ke lokasi tujuan; ini paling konsisten dengan valuation per-location tetapi mengubah cost floor existing. Task 6 tidak boleh memilih implementasi final sebelum owner mengonfirmasi.
2. **Konfirmasi taxonomy reversal sale/purchase.** ADR 0010 sudah menyatakan reversal inventory bukan refund uang otomatis, tetapi spec accounting juga meminta reversal movement memicu reversal/correction journal. Rekomendasi plan: reversal sale existing menjadi *inventory-only correction* (`Dr 1200 / Cr 5000` atau inverse sesuai arah) dan bukan pembatalan pendapatan/refund; reversal purchase hanya inverse inventory+settlement document yang memang ada; refund/cancellation finansial menunggu `deposits-returns-refunds`. Owner cukup mengonfirmasi taxonomy ini sebelum Task 6/7 reversal integration.
3. **Doctrine `bundle_out`.** Spec melarang implementation memilih diam-diam. Rekomendasi plan: accounting-core V1 tidak mengaktifkan/mapping `bundle_out`; bila ada dokumen bundle_out baru, implementation berhenti dan meminta owner memutuskan apakah ia COGS/usage atau internal repackaging/transformation.
4. **Boundary purchase existing.** `PurchasePosting` existing tidak membawa settlement evidence, sedangkan spec melarang mengarang credit cash/AP. Rekomendasi plan: tambahkan kontrak purchase settlement eksplisit untuk dokumen baru (`paid_now` dengan channel/bank atau `on_account` AP dengan counterparty wajib) dan tolak purchase production tanpa pilihan itu; migration/opening balance menangani pembelian lama ber-evidence. Owner perlu menyetujui kontrak minimal ini atau menunda purchase journal sampai purchasing/payables.
5. **Mekanisme operasional custody `1020 → 1010` di V1.** Rekomendasi plan: satu-satunya jalur V1 adalah posting settlement evidence manual backoffice berpermission melalui `POST /api/accounting/settlement-evidence`, dengan adapter bank/provider otomatis deferred. Owner perlu menyadari bahwa saldo provider custody tidak pernah clear tanpa aksi backoffice tersebut — ini konsekuensi operasional nyata, bukan detail teknis.
6. **Drawer variance decision yang salah.** Rekomendasi plan: decisions immutable tetapi dapat disupersede oleh corrective decision baru yang mem-posting reversal/correction journal dengan reason/approval; tidak ada delete/edit. Alternatif lebih ketat adalah one-shot forever, tetapi itu tidak punya jalur koreksi operasional bila owner salah klik. Owner perlu memilih sebelum Task 9; schema di Task 2 sudah forward-compatible untuk supersede-chain.
7. **Permukaan admin minimum.** Rekomendasi plan: sediakan UI admin tipis untuk journal/detail dan drawer exception decision karena spec melarang full financial statement UI tetapi menuntut review/exception state terlihat. Jika owner menerima API-only untuk V1 internal, Task 12 dapat ditunda tanpa mengubah invariant backend.

Pertanyaan di spec accounting §“Pertanyaan teknis” lainnya dijawab oleh keputusan teknis di atas; detail adapter settlement eksternal dan batching import production tetap milik lane `migration-cutover`/integration berikutnya, bukan owner product decision yang menghambat core.

## Global Constraints

- Node built-in test runner: `npm test` menjalankan `node --test tests/*.test.ts`.
- Verification wajib: `npm run verify` (`npm run typecheck && npm test`).
- Tidak ada dependency baru kecuali owner/reviewer menyetujui; implementasi exact math memakai `bigint` internal.
- Semua schema change additive; jangan mengedit migration lama yang sudah released.
- Semua route baru harus terdaftar di permission registry/router dan masuk `permission-coverage.test.ts`.
- Semua permission key accounting baru harus non-orphan sebelum boot.
- Error messages domain baru yang boleh keluar HTTP harus masuk whitelist mapping eksplisit; jangan membocorkan payload/secret.
- Audit payload besar harus ringkas: journal audit menyimpan journal id/hash/count/totals/link, bukan seluruh line besar.
- Tidak ada direct DB write di luar service pemiliknya.
- Tidak ada update/delete posted journal, movement, sale document, payment allocation, atau audit.

## File structure target

```text
src/lib/exact-number.ts                 → ExactDecimal/Rational, parsing, half-up minor conversion
src/accounting/types.ts                 → types/constants public accounting
src/accounting/money.ts                 → boundary conversion dan arithmetic minor-unit
src/accounting/schema-seed.ts           → seed COA/posting rules/channel custody defaults
src/accounting/coa.ts                   → account read/manage + validation/deactivation rules
src/accounting/posting-rules.ts         → pure builders exact debit/credit lines per semantic document
src/accounting/journal-service.ts       → validation/persistence/idempotency/reversal/audit
src/accounting/business-posting.ts      → postBusinessDocument dispatcher/versioning boundary
src/accounting/custody.ts               → channel custody mapping + settlement evidence service
src/accounting/drawer-reconciliation.ts → variance decision document + journal integration
src/accounting/cutover.ts               → opening balance batch validation/posting contract
src/accounting/read-models.ts           → TB/GL/reconciliation/cash-bank/clearing read models
src/accounting/permissions.ts           → permission keys + internal surface registration helpers
src/payments.ts                         → integrate sale document journal atomically
src/posting.ts                          → per-location cost + production wrapper integration
src/transfers.ts                        → pass ActorContext + journal transfer atomically
src/server/http.ts                      → accounting endpoints + error mapping + approval validators
src/identity/permission-registry.ts     → additive accounting permission keys/surfaces/routes
src/client/api.ts                       → accounting API types/helpers
src/client/screens/admin/AccountingScreen.tsx → journal/investigation/exception UI minimum
tests/accounting-money.test.ts
tests/accounting-schema.test.ts
tests/accounting-coa.test.ts
tests/accounting-posting-rules.test.ts
tests/accounting-journal-service.test.ts
tests/accounting-sale-integration.test.ts
tests/accounting-inventory-integration.test.ts
tests/accounting-custody.test.ts
tests/accounting-drawer-reconciliation.test.ts
tests/accounting-cutover.test.ts
tests/accounting-api.test.ts
tests/accounting-security.test.ts
tests/accounting-performance.test.ts
tests/helpers/accounting-fixtures.ts
tests/helpers/identity-actor-context.ts
```

Jika salah satu file implementation terbukti terlalu besar saat execution, pecah hanya setelah reviewer menyetujui boundary baru. Jangan menggabungkan posting-rules, persistence journal, dan HTTP menjadi satu file.

## Contracts yang harus konsisten lintas task

```ts
// src/accounting/types.ts
export type AccountingCurrency = 'IDR';
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'contra_revenue' | 'expense' | 'income';
export type NormalBalance = 'debit' | 'credit';
export type TaxMode = 'none' | 'inclusive' | 'exclusive';
export type ChannelCustody = 'cash_drawer' | 'bank_direct' | 'provider_custody';

export interface AccountingActorContext {
  userId: string;
  sessionId: string;
  deviceId: string;
  locationId: number | null;
  isRemote: boolean;
  approvalId?: string;
}

export interface JournalDimensions {
  counterpartyType?: string;
  counterpartyId?: string;
  locationId?: number;
  originLocationId?: number;
  itemId?: number;
  paymentChannelCode?: string;
  bankId?: number;
  cashSessionId?: number;
  sourceLineId?: string;
  transferReference?: string;
  taxRateBasisPoints?: number;
  taxRule?: string;
}

export interface JournalLineInput {
  accountSlot: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
  dimensions?: JournalDimensions;
  memo?: string;
}

export interface BusinessDocumentPostingInput<TPayload> {
  sourceType: string;
  sourceId: string;
  sourceEventVersion: number;
  documentDate: string;
  idempotencyKey: string;
  actor: AccountingActorContext;
  payload: TPayload;
  reason?: string;
}

export interface PostedJournalResult {
  journalId: string;
  journalNo: string;
  lineCount: number;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  replay: boolean;
}
```

```ts
// Additional cross-task contracts

// API/audit/canonical boundary: semua minor amount string decimal.
export interface PostedJournalApiResult {
  journalId: string;
  journalNo: string;
  lineCount: number;
  totalDebitMinor: string;
  totalCreditMinor: string;
  replay: boolean;
}

export interface ReverseJournalInput {
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}

export interface CorrectJournalInput {
  reason: string;
  idempotencyKey: string;
  correctionLines: JournalLineInput[]; // balanced, dims kompatibel dengan journal asal
  approval?: { approvalId: string; code: string };
}

export type PurchaseSettlement =
  | { kind: 'paid_now'; channelCode: string; bankId?: number }
  | { kind: 'on_account'; counterpartyType: string; counterpartyId: string };

// Canonical approval payloads (money decimal-text, locationId integer untuk queue scoping):
// accounting.journal.reverse  → { journalId, journalNo, locationId, locationIds, totalDebitMinor, reason }
// accounting.journal.correct  → { journalId, journalNo, locationId, locationIds, totalDebitMinor, reason }
// accounting.drawer_variance_decision → { drawerId, locationId, varianceMinor, decision, reason }
```

`PostedJournalResult` internal service boleh memakai `bigint` karena tidak pernah melewati JSON/idempotency envelope; konversi ke `PostedJournalApiResult` terjadi di service/API boundary. `AccountingActorContext` diturunkan hanya dari full `ActorContext` identity pada HTTP/service boundary — reversal, correction, drawer decision, settlement evidence, dan cutover meneruskan full `ActorContext` apa adanya karena `consumeApproval`/`requireCapability` membutuhkan `credentialKind`, `roles`, dan field lengkap lainnya. Jangan pernah membentuk context dari field body client.

## Integration/conflict strategy dengan lane identity-access

1. **Migration additive:** mulai dari `MIGRATION_0007` bila masih bebas. Sebelum implementation, cek `SCHEMA_VERSION` di main/worktree induk. Jika identity lane sudah memakai v7, rename menjadi `MIGRATION_0008` dan update semua test expectation. Jangan pernah mengubah isi migration identity yang sudah ada.
2. **Prefix tabel:** semua tabel baru memakai `accounting_*` agar tidak bertabrakan dengan `auth_*`, `approvals`, atau tabel operational.
3. **Permission additive:** tambahkan key baru di akhir `PERMISSION_DEFINITIONS`; jangan rename/reorder key identity existing. Masukkan accounting read/mutation internal surfaces sekaligus supaya `validatePermissionRegistry` tidak orphan.
4. **Approval registry ganda:** untuk setiap action type accounting baru, daftarkan validator di service-side registry dan HTTP registry dalam task yang sama. Jangan setengah-setengah.
5. **Actor bridge:** gunakan `ActorContext` identity untuk journal context, tetapi biarkan legacy capability-only `Actor` tetap menjadi input permission domain sampai identity lane stabil. Production use case baru wajib menerima keduanya atau wrapper yang menurunkan keduanya dari satu `ActorContext`.
6. **No identity semantics rewrite:** jangan mengubah session, approval, audit retention/redaction, role seed, atau policy engine di lane accounting. Jika diperlukan key/action baru, tambahkan additive dan test negative.
7. **Merge order:** bila identity lane mengubah `postSaleDocument` atau transfer integration, accounting lane harus rebase dengan menjaga atomicity: approval consume, business writes, journal write, audit write tetap dalam satu outer transaction.
8. **Test scan:** perluas `tests/permission-coverage.test.ts` agar scan mencakup `src/accounting/**`; jangan menunggu file baru luput.

---

## Task 1: Exact number dan minor-unit money foundation

**Files:**
- Create: `src/lib/exact-number.ts`
- Create: `src/accounting/money.ts`
- Test: `tests/accounting-money.test.ts`
- Modify: `src/payments.ts` hanya untuk mengganti private duplicate helpers menjadi import shared setelah green.

**Interfaces:**
- Produces:
  - `parseExactDecimal(value: number | string): ExactDecimal`
  - `addExactDecimal`, `subtractExactDecimal`, `multiplyExactDecimal`
  - `divideExactDecimal(left, right): ExactRatio`
  - `roundHalfUpToMinorUnits(value: ExactDecimal | ExactRatio, scale?: number): bigint`
  - `rupiahToMinorUnits(value: number | string): bigint` (scale default 2)
  - `minorUnitsToApiString(value: bigint): string`

- [ ] **Step 1: Write failing tests**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExactDecimal, rupiahToMinorUnits, roundHalfUpToMinorUnits, divideExactDecimal } from '../src/lib/exact-number.ts';

test('legacy decimal boundary converts exactly without binary float drift', () => {
  assert.equal(rupiahToMinorUnits(0.1 + 0.2), 30n);
  assert.equal(rupiahToMinorUnits('4999.995'), 500000n);
  assert.equal(rupiahToMinorUnits('0.005'), 1n);
});

test('inclusive tax division is exact rational before rounding', () => {
  const net = parseExactDecimal('100000');
  const divisor = parseExactDecimal('1.11');
  assert.equal(roundHalfUpToMinorUnits(divideExactDecimal(net, divisor)), 9009009n);
});
```

- [ ] **Step 2:** Run `node --test tests/accounting-money.test.ts`; expected FAIL module tidak ada.
- [ ] **Step 3:** Implement exact decimal/rational helpers. Pindahkan logic yang terbukti di `payments.ts` ke `src/lib/exact-number.ts`, tambahkan rational division, lalu export.
- [ ] **Step 4:** Run test; expected PASS.
- [ ] **Step 5:** Refactor `payments.ts` agar import helper shared tanpa mengubah behavior; run `npm test -- tests/payments.test.ts` atau `node --test tests/payments.test.ts`.
- [ ] **Step 6:** Commit `refactor: share exact decimal money helpers`.

## Task 2: Schema accounting additive, seed COA, immutability constraints

**Files:**
- Modify: `src/db/schema.ts`
- Create: `src/accounting/schema-seed.ts`
- Test: `tests/accounting-schema.test.ts`
- Modify expectations: `tests/identity-schema.test.ts`, `tests/movements.test.ts` hanya version/columns tambahan.

**Interfaces:**
- Produces schema tables: `accounting_accounts`, `accounting_posting_rule_sets`, `accounting_posting_rule_lines`, `accounting_counterparties`, `accounting_channel_custody_versions`, `accounting_journal_entries`, `accounting_journal_lines`, `accounting_settlement_evidence`, `accounting_drawer_variance_decisions`, `accounting_opening_balance_batches`, `accounting_opening_balance_lines`.

- [ ] **Step 1: Write failing schema tests**

```ts
test('schema exposes accounting tables and next user version', () => {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  assert.equal(version.user_version, NEXT_VERSION);
  for (const table of ['accounting_accounts', 'accounting_journal_entries', 'accounting_journal_lines']) {
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
  }
});

test('posted journal rows reject update and delete', () => {
  // insert minimal valid journal through service fixture after Task 4 or direct SQL here;
  // assert UPDATE/DELETE raises /journal immutable/
});
```

- [ ] **Step 2:** Run test; expected FAIL karena tabel/version belum ada.
- [ ] **Step 3:** Tambahkan migration baru additive. Bentuk minimum SQL:

```sql
CREATE TABLE accounting_accounts (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','revenue','contra_revenue','expense','income')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit','credit')),
  parent_id INTEGER REFERENCES accounting_accounts(id),
  allow_manual_posting INTEGER NOT NULL DEFAULT 0 CHECK (allow_manual_posting IN (0,1)),
  is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE TABLE accounting_journal_entries (
  id TEXT PRIMARY KEY,
  journal_no TEXT NOT NULL UNIQUE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_event_version INTEGER NOT NULL,
  document_date TEXT NOT NULL,
  posted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  posting_rule_set_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_session_id TEXT,
  actor_device_id TEXT NOT NULL,
  actor_location_id INTEGER,
  is_remote INTEGER CHECK (is_remote IS NULL OR is_remote IN (0,1)),
  approval_id TEXT,
  reversal_of TEXT REFERENCES accounting_journal_entries(id),
  correction_of TEXT REFERENCES accounting_journal_entries(id),
  reason TEXT,
  memo TEXT,
  idempotency_key TEXT NOT NULL UNIQUE
);
CREATE TABLE accounting_journal_lines (
  journal_id TEXT NOT NULL REFERENCES accounting_journal_entries(id),
  line_no INTEGER NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  account_code_snapshot TEXT NOT NULL,
  account_name_snapshot TEXT NOT NULL,
  normal_balance_snapshot TEXT NOT NULL CHECK (normal_balance_snapshot IN ('debit','credit')),
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  counterparty_type TEXT,
  counterparty_id TEXT,
  location_id INTEGER REFERENCES locations(id),
  origin_location_id INTEGER REFERENCES locations(id),
  item_id INTEGER REFERENCES items(id),
  payment_channel_code TEXT REFERENCES payment_channels(code),
  bank_id INTEGER REFERENCES banks(id),
  cash_session_id INTEGER REFERENCES cash_sessions(id),
  source_line_id TEXT,
  transfer_reference TEXT,
  tax_rate_basis_points INTEGER,
  tax_rule TEXT,
  memo TEXT,
  metadata_json TEXT,
  PRIMARY KEY (journal_id, line_no),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
```

Tambahkan trigger `BEFORE UPDATE/DELETE` pada entries/lines dengan pesan `journal immutable: write reversal or correction rows instead`, unique partial index `accounting_journal_one_full_reversal_idx` pada `reversal_of`, dan indexes source/date/account/dimensions.

DDL di atas harus menambahkan `REFERENCES accounting_posting_rule_sets(id)` pada `posting_rule_set_id`. DDL exact untuk tabel sisanya (urutan create mengikuti dependency FK):

```sql
CREATE TABLE accounting_journal_sequences (
  sequence_date TEXT PRIMARY KEY,
  next_seq INTEGER NOT NULL CHECK (next_seq > 0)
);
CREATE TABLE accounting_counterparties (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  display_name TEXT NOT NULL,
  external_ref TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_by TEXT
);
CREATE TABLE accounting_posting_rule_sets (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('active','superseded')),
  canonical_hash TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (source_type, version)
);
CREATE UNIQUE INDEX accounting_rule_set_one_active_idx
  ON accounting_posting_rule_sets(source_type) WHERE status = 'active';
CREATE TABLE accounting_posting_rule_lines (
  rule_set_id TEXT NOT NULL REFERENCES accounting_posting_rule_sets(id),
  slot TEXT NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  required_dimensions_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (rule_set_id, slot)
);
CREATE TABLE accounting_channel_custody_versions (
  id TEXT PRIMARY KEY,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  custody TEXT NOT NULL CHECK (custody IN ('cash_drawer','bank_direct','provider_custody')),
  bank_id INTEGER REFERENCES banks(id),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX accounting_custody_one_active_idx
  ON accounting_channel_custody_versions(channel_code) WHERE active = 1;
CREATE TABLE accounting_settlement_evidence (
  id TEXT PRIMARY KEY,
  evidence_ref TEXT NOT NULL UNIQUE,
  channel_code TEXT NOT NULL REFERENCES payment_channels(code),
  bank_id INTEGER NOT NULL REFERENCES banks(id),
  gross_minor INTEGER NOT NULL CHECK (gross_minor >= 0),
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  net_minor INTEGER NOT NULL CHECK (net_minor >= 0),
  settled_at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual_evidence','bank_mutation','provider_export')),
  payload_hash TEXT NOT NULL,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  actor_user_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (gross_minor = net_minor + fee_minor)
);
CREATE TABLE accounting_drawer_variance_decisions (
  id TEXT PRIMARY KEY,
  cash_session_id INTEGER NOT NULL REFERENCES cash_sessions(id),
  decision TEXT NOT NULL CHECK (decision IN ('accept_short','accept_over','no_variance')),
  variance_minor INTEGER NOT NULL,
  reason TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  approval_id TEXT,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  supersedes_decision_id TEXT REFERENCES accounting_drawer_variance_decisions(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','superseded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX accounting_drawer_one_active_decision_idx
  ON accounting_drawer_variance_decisions(cash_session_id) WHERE status = 'active';
CREATE TABLE accounting_opening_balance_batches (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('draft','approved','posted')),
  cutover_date TEXT NOT NULL,
  source TEXT NOT NULL,
  evidence_summary TEXT NOT NULL,
  journal_id TEXT REFERENCES accounting_journal_entries(id),
  created_by TEXT NOT NULL,
  approved_by TEXT,
  approval_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE accounting_opening_balance_lines (
  batch_id TEXT NOT NULL REFERENCES accounting_opening_balance_batches(id),
  line_no INTEGER NOT NULL,
  account_id INTEGER NOT NULL REFERENCES accounting_accounts(id),
  debit_minor INTEGER NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor INTEGER NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  dimensions_json TEXT NOT NULL DEFAULT '{}',
  evidence_ref TEXT NOT NULL,
  memo TEXT,
  PRIMARY KEY (batch_id, line_no),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0))
);
```

Aturan immutability per tabel: `accounting_journal_entries/lines`, `accounting_settlement_evidence`, `accounting_posting_rule_lines`, dan `accounting_opening_balance_lines` full immutable (trigger `BEFORE UPDATE/DELETE`). `accounting_posting_rule_sets` hanya boleh transition `status` active→superseded; `accounting_channel_custody_versions` hanya boleh flip `active` 1→0 saat versi baru diaktifkan atomically; `accounting_drawer_variance_decisions` hanya boleh transition `status` active→superseded; `accounting_opening_balance_batches` hanya boleh transition status `draft→approved→posted`. Tidak ada delete di semua tabel accounting.

- [ ] **Step 4:** Seed COA exact dari spec (`1000`…`5300`) sebagai system accounts, plus posting rule set seed v1. `3900` wajib ada. Jangan seed akun per customer/item/bank.
- [ ] **Step 5:** Run schema tests + identity/movements schema tests; expected PASS.
- [ ] **Step 6:** Commit `feat: add accounting schema foundation`.

## Task 3: COA, mapping versioning, dan permission registry accounting

**Files:**
- Create: `src/accounting/permissions.ts`, `src/accounting/coa.ts`
- Modify: `src/identity/permission-registry.ts`
- Test: `tests/accounting-coa.test.ts`, update `tests/permission-coverage.test.ts`

**Interfaces:**
- Produces:
  - `listAccounts(db, actor)`
  - `createAccount(db, actor, input)`
  - `setAccountActive(db, actor, accountId, active, reason)`
  - `createPostingRuleSet(db, actor, input)` — append version baru, supersede active lama atomically.
  - `activePostingRuleSet(db, sourceType)`

- Permission keys minimum:

```text
accounting.coa.read
accounting.coa.manage
accounting.journal.read
accounting.journal.reverse
accounting.journal.correct
accounting.company.read
accounting.reconciliation.read
accounting.reconciliation.decide
accounting.cutover.read
accounting.cutover.post
accounting.settlement.import
approval.decide.accounting.journal.reverse
approval.decide.accounting.journal.correct
approval.decide.accounting.drawer_variance_decision
```

Aturan registry exact: `accounting.journal.read/reverse/correct`, `accounting.reconciliation.read/decide`, `accounting.settlement.import`, dan `accounting.cutover.read/post` masuk `LOCATION_REQUIRED_PERMISSION_KEYS` (scoped actor wajib punya akses lokasi terkait). `accounting.coa.*` dan `accounting.company.read` adalah global backoffice keys — `accounting.company.read` wajib untuk aggregate lintas lokasi tanpa filter. Semua mutation keys (`manage`, `reverse`, `correct`, `decide`, `post`, `import`) memakai `remoteRestricted: true` mengikuti pola `inventory.reversal.create`. Tidak satu pun key accounting masuk `PIN_SESSION_ALLOWED_KEYS`.

- [ ] **Step 1: Write failing tests** untuk: default-deny cashier; owner dapat membuat akun extensible; akun system tidak dapat dinonaktifkan bila masih dipakai active rule; control account tidak boleh `allow_manual_posting`; create rule set baru non-retroactive; audit old→new tercatat.
- [ ] **Step 2:** Run; expected FAIL key/module tidak ada.
- [ ] **Step 3:** Implement service. Gunakan `requireCapability`/`ActorContext`, `writeAuditEvent`, dan `transacted`. Validasi account type/normal balance konsisten, code hierarchical stable, no delete bila pernah dipakai journal.
- [ ] **Step 4:** Tambahkan permission definitions additive dan internal surface entries. Jangan masukkan key accounting ke `PIN_SESSION_ALLOWED_KEYS`; accounting backoffice tidak boleh PIN-only.
- [ ] **Step 5:** Run tests + `node --test tests/permission-coverage.test.ts`; expected PASS.
- [ ] **Step 6:** Commit `feat: add accounting coa configuration service`.

## Task 4: Pure posting-rule builders exact

**Files:**
- Create: `src/accounting/posting-rules.ts`
- Test: `tests/accounting-posting-rules.test.ts`

**Interfaces:**
- Consumes money helpers Task 1.
- Produces pure functions:
  - `buildSaleJournalLines(input: SaleAccountingDocument): JournalLineInput[]`
  - `buildPurchaseJournalLines(input: PurchaseAccountingDocument): JournalLineInput[]`
  - `buildTransferJournalLines(input: TransferAccountingDocument): JournalLineInput[]`
  - `buildAdjustmentJournalLines(input: AdjustmentAccountingDocument): JournalLineInput[]`
  - `buildSettlementJournalLines(input: SettlementAccountingDocument): JournalLineInput[]`
  - `buildDrawerVarianceJournalLines(input: DrawerVarianceDocument): JournalLineInput[]`

- [ ] **Step 1: Write failing golden tests** untuk contoh spec: cash sale 100000 discount 10000 cost 60000; credit sale split AR/cash; transfer same amount two locations; negative/positive adjustment; settlement gross 100000 fee 2500 net 97500; drawer short/over; **overpay non-cash dengan kembalian tunai** (QRIS 100000 untuk sale 90000, change 10000 → `Dr 1020 100000 / Cr 1000 10000 / Cr 4000 90000`, balanced tanpa plug); mixed tender dengan net cash negatif (`Cr 1000` sebesar magnitude); purchase `on_account` dengan counterparty wajib (`Dr 1200 / Cr 2000` dimensi counterparty); purchase `paid_now` cash/bank.
- [ ] **Step 2:** Include exact balance assertion helper:

```ts
function assertBalanced(lines: JournalLineInput[]): void {
  const debit = lines.reduce((sum, line) => sum + (line.debitMinor ?? 0n), 0n);
  const credit = lines.reduce((sum, line) => sum + (line.creditMinor ?? 0n), 0n);
  assert.equal(debit, credit);
  assert.ok(debit > 0n);
}
```

- [ ] **Step 3:** Implement pure builders tanpa database. Setiap builder output slots (`sale.asset`, `sale.discount`, `sale.revenue`, `sale.tax`, `sale.cogs`, `inventory.asset`, dst.) dan dimensions wajib. Missing dimension harus throw sebelum persistence.
- [ ] **Step 4:** Implement tax modes. Default `none`; inclusive/exclusive memakai rational exact. Test multi-rate line groups dan rounding allocation deterministic.
- [ ] **Step 5:** Run tests; expected PASS.
- [ ] **Step 6:** Commit `feat: add exact accounting posting rules`.

## Task 5: Journal service atomic/idempotent/immutable/reversal-aware

**Files:**
- Create: `src/accounting/journal-service.ts`, `src/accounting/business-posting.ts`
- Test: `tests/accounting-journal-service.test.ts`

**Interfaces:**
- Produces:
  - `postBusinessDocument<T>(db, input: BusinessDocumentPostingInput<T>): PostedJournalResult`
  - `reverseJournal(db, actor, journalId, input: ReverseJournalInput): PostedJournalResult`
  - `correctJournal(db, actor, journalId, input: CorrectJournalInput): PostedJournalResult`
  - `readJournalEntry(db, actor, journalId)`

- [ ] **Step 1: Write failing tests**:
  1. balanced journal inserted with header/line snapshots;
  2. unbalanced/missing mapping/inactive account/missing dimension ditolak;
  3. retry same idempotency key+payload returns same journal without inserting;
  4. same key different payload conflict;
  5. forced error after business callback rollback meniadakan journal dan audit;
  6. update/delete rows rejected;
  7. reversal exact inverse with same dimensions and unique full reversal;
  8. audit event contains actor/device/session/location/journal hash/totals — semua amount string decimal, tanpa key yang mengandung substring `session`/`code` di detail payload (assert tidak ada `[redacted]` pada key accounting yang wajib terbaca);
  9. canonical payload/idempotency tidak pernah membawa bigint native: payload builder string-shaped, dan test membuktikan journal besar (> `Number.MAX_SAFE_INTEGER`) round-trip exact;
  10. correct journal balanced ter-link `correction_of`, unbalanced correction ditolak;
  11. backdate operational document ditolak, `opening_balance` diterima.

- [ ] **Step 2:** Run; expected FAIL module tidak ada.
- [ ] **Step 3:** Implement persistence. Gunakan `transacted` existing. **Jangan** memakai `executePosting` untuk journal envelope (lihat keputusan teknis 5). Idempotency journal: derive key sesuai keputusan teknis 6, lalu dalam transaction yang sama — bila key ada dan `payload_hash` sama, return stored journal sebagai replay tanpa mengevaluasi ulang policy/approval; bila key ada dan hash beda, throw conflict error sebelum side effect apa pun; bila belum ada, insert. `journal_no` diterbitkan dari `accounting_journal_sequences` dalam transaction yang sama. Simpan `payload_hash` memakai `canonicalPayloadHash` atas semantic payload string-shaped + source type/version + rule set id.
- [ ] **Step 4:** Implement validation balance strictly inside transaction tepat sebelum insert: total debit == total credit, exactly one side nonzero per line, account active, control accounts hanya lewat dokumen resmi, dimensions mandatory oleh rule, no float input.
- [ ] **Step 5:** Implement reversal exact inverse. Reversal tidak membatalkan dokumen bisnis sendiri; caller business correction yang menautkannya. Permission `accounting.journal.reverse`, reason wajib. `correctJournal` mem-posting entry balanced baru dengan `correction_of` menunjuk journal asal — bukan inverse penuh — dan dimensinya harus kompatibel dengan journal asal; permission `accounting.journal.correct`.
- [ ] **Step 5b:** Daftarkan approval action types exact di service-side `CANONICAL_APPROVAL_PAYLOAD_VALIDATORS` dan HTTP validator registry dalam task yang sama: `accounting.journal.reverse` dan `accounting.journal.correct` dengan canonical payload `{ journalId, journalNo, locationId, locationIds, totalDebitMinor, reason }` — `locationId` integer utama (untuk queue scoping `$.locationId` identity), `locationIds` array lengkap, `totalDebitMinor` decimal-text string. Validasi preflight di luar transaction; consume atomik di dalam. Decide capability `approval.decide.accounting.journal.reverse/correct` sudah terdaftar di Task 3.
- [ ] **Step 5c:** Validasi backdating sesuai keputusan teknis 21: dokumen operasional baru dengan `documentDate` backdate di luar policy ditolak; `opening_balance` dikecualikan.
- [ ] **Step 6:** Run tests; expected PASS.
- [ ] **Step 7:** Commit `feat: add immutable accounting journal service`.

## Task 6: Per-location moving-average cost dan inventory posting integration

**Files:**
- Modify: `src/posting.ts`, `src/transfers.ts`
- Create: `tests/accounting-inventory-integration.test.ts`
- Modify: existing posting/transfer tests.

**Interfaces:**
- Produces internal `averageCostAt(db, itemId, locationId): number` transitional legacy-cost reader. Cost disimpan di movement seperti sekarang; konversi exact terjadi di accounting adapter.
- `PurchaseSettlement` union persis seperti di Contracts (`paid_now` + channel/bank, atau `on_account` + counterparty wajib).

**Owner gate:** Task 6 tidak boleh mulai implementasi cost sebelum owner menjawab open question 1. Seluruh test di bawah mengasumsikan rekomendasi plan (moving average per item-location); bila owner memilih company-wide, ganti oracle test sesuai keputusan dan dokumentasikan di ADR kecil.

- [ ] **Step 1: Write failing tests** membuktikan dua lokasi dapat memiliki moving average berbeda dan sale/transfer memakai cost lokasi asal. Edge cases wajib-test yang harus masuk suite yang sama: (a) denominator zero/negative per lokasi — doktrin: bila qty lokasi <= 0 saat purchase masuk, cost masuk menjadi basis baru dan episode negative-stock wajib tercatat sebagai review exception, bukan diam-diam membentuk average negatif; (b) qty lokasi menyentuh nol exact lalu purchase baru — average restart dari cost baru, tidak ada residu debu float karena pembacaan cost memakai konversi exact movement evidence; (c) reversal rows berkontribusi signed qty×cost terhadap average lokasi sehingga reversal menelusuri kembali cost asal; (d) episode negative-stock override mengotori average — harus terdeteksi sebagai exception di reconciliation, bukan silent truth; (e) transisi data legacy yang unit_cost-nya company-wide — cutover baseline per-location dibaca dari movement evidence existing apa adanya dan residualnya dijelaskan opening balance; (f) cost floor oracle berubah makna menjadi per-location dan test floor menyesuaikan.

```ts
postPurchase(db, { itemId: 1, locationId: 1, qty: 1, unitCost: 8000, ... });
postPurchase(db, { itemId: 1, locationId: 2, qty: 1, unitCost: 16000, ... });
postInstantTransfer(db, { itemId: 1, fromLoc: 2, toLoc: 1, qty: 1, ... }, policy);
const rows = db.prepare('SELECT qty, unit_cost FROM movements WHERE type = ? ORDER BY id').all('transfer');
assert.equal(rows[0].unit_cost, 16000);
```

- [ ] **Step 2:** Implement per-location cost. Hati-hati movement transfer punya dua rows (out/in) dengan `from_loc` dan `to_loc`; attribution harus mengikuti sign seperti `movement_stock`.
- [ ] **Step 3:** Integrate journal untuk purchase/transfer/adjustment dalam production wrappers. Purchase input harus menyertakan `PurchaseSettlement` eksplisit; untuk `on_account`, `counterpartyType/counterpartyId` **wajib** dan harus refer ke row `accounting_counterparties` (dimension completeness spec untuk `2000`). Bila caller lama tidak menyediakan settlement, endpoint production menolak — tidak boleh mengarang. Domain/internal test fixture dapat memakai explicit settlement document.
- [ ] **Step 4:** Jadikan full `ActorContext` **mandatory** (bukan optional) pada input production `postInstantTransfer`/`postPurchase`/`postAdjust`/`postReversal` dan wrapper mereka; absent context = hard-fail sebelum side effect. Migrasikan seluruh direct domain test callers ke `tests/helpers/identity-actor-context.ts` (fixture membuat user/device/session nyata) — estimasi refactor ini bagian eksplisit task ini, bukan improvisasi. Update HTTP transfer untuk meneruskan context server-derived. `scripts/posting-gate.ts` memakai fixture yang sama atau didaftarkan sebagai development-harness di internal surface registry.
- [ ] **Step 5:** Reversal inventory: implement correction journal sesuai keputusan/rekomendasi owner. Untuk transfer/adjustment inverse exact aman. Untuk sale inventory reversal gunakan inventory-only correction default di atas, linkage `correction_of`, dan jangan menyentuh payment allocation.
- [ ] **Step 6:** Run integration tests + existing posting/transfer tests; expected PASS.
- [ ] **Step 7:** Commit `feat: journal inventory postings per location`.

## Task 7: Sale document accounting integration atomic

**Files:**
- Modify: `src/payments.ts`, `src/server/http.ts` error mapping bila perlu.
- Test: `tests/accounting-sale-integration.test.ts`; update payment/approval integration tests.

**Interfaces:**
- Consumes `postBusinessDocument` Task 5 dan sale builders Task 4.
- Produces `SaleDocumentResult & { journalId?: string }` hanya bila boundary API boleh mengekspos; internal result boleh selalu menyimpan journal id tetapi jangan bocor ke cashier tanpa permission.

- [ ] **Step 1: Write failing integration tests**:
  - sale cash + discount creates balanced journal dengan Dr `1000` net of cash change, Dr `4100`, Cr `4000`, plus COGS pair;
  - split tender cash/QRIS maps `1000`/`1020` sesuai custody seed;
  - cash change tidak menjadi revenue/expense dan deterministic dialokasikan ke cash channel;
  - missing mapping/inactive account menyebabkan sale document, movements, allocations, approval consumption semuanya rollback;
  - idempotent replay sale mengembalikan result awal tanpa journal duplikat;
  - price override biasa tidak otomatis menjadi accounting discount; explicit `discountPercent` menjadi `4100`;
  - overpay non-cash dengan kembalian tunai menghasilkan `Cr 1000` sesuai keputusan teknis 16 dan tetap balanced;
  - identitas exact `sum(payments) - change = collectible = sum(net lines)` diverifikasi tanpa toleransi; stored float yang terkonversi ke sen berbeda menyebabkan hard-fail;
  - `postSaleDocument` tanpa `actorContext` hard-fail sebelum side effect apa pun.

- [ ] **Step 2:** Run; expected FAIL karena journal integration belum ada.
- [ ] **Step 3:** Di dalam `postSaleDocument`, setelah operational rows berhasil dan sebelum return, assemble semantic document dari rows yang benar-benar akan commit; call `postBusinessDocument`. Jangan menambah transaction baru di luar outer transaction. `actorContext` menjadi parameter mandatory; migrasikan seluruh existing test/dev-harness callers ke helper identity actor-context sebagai bagian eksplisit task ini.
- [ ] **Step 4:** Hitung total exact per line sesuai rule dan keputusan teknis 17: journal diturunkan dari input exact; identitas `sum(paymentsMinor) - changeMinor = collectibleMinor = sum(netLineMinor)` wajib zero-tolerance; stored float `sale_documents.total/total_paid/change_amount` diverifikasi terkonversi half-up ke sen yang sama — bila tidak, posting hard-fail; jangan memakai plug.
- [ ] **Step 5:** Jaga approval semantics: validate preflight tetap di luar transaction; consume tetap sekali di dalam. `approvalId` masuk journal header bila ada.
- [ ] **Step 6:** Run focused tests: `node --test tests/payments.test.ts tests/approval-sale-integration.test.ts tests/accounting-sale-integration.test.ts` (atau dua invocation bila runner tidak menerima multi-file di environment target); expected PASS.
- [ ] **Step 7:** Commit `feat: journal sale documents atomically`.

## Task 8: Channel custody mapping dan settlement evidence

**Files:**
- Create: `src/accounting/custody.ts`
- Modify: schema seed/config service dari Task 3 bila belum lengkap.
- Test: `tests/accounting-custody.test.ts`

**Interfaces:**
- Produces:
  - `getChannelCustody(db, channelCode): ChannelCustodyMapping`
  - `upsertChannelCustody(db, actor, input)` append new version + audit
  - `postSettlementEvidence(db, actor, input): { evidenceId, journalId }`

```ts
export interface SettlementEvidenceInput {
  evidenceRef: string;
  channelCode: string;
  bankId: number;
  grossMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  settledAt: string;
  source: 'manual_evidence' | 'bank_mutation' | 'provider_export';
  idempotencyKey: string;
}
```

- [ ] **Step 1: Write failing tests** custody default, config versioning, non-cash sale memakai `1020`, settlement evidence posts Dr `1010` net + Dr `5200` fee / Cr `1020` gross, duplicate evidence idempotent, gross != net+fee ditolak.
- [ ] **Step 2:** Implement service dengan permission exact: config custody memakai `accounting.coa.manage` (`remoteRestricted: true`); posting settlement evidence memakai `accounting.settlement.import` (`remoteRestricted: true`). Tidak ada endpoint kasir. Amount internal service bigint; boundary canonical/audit/API string decimal. Endpoint HTTP didaftarkan di Task 11.
- [ ] **Step 3:** Implement clearing aging read query minimal di `read-models` nanti, tetapi test service sekarang memvalidasi journal exact.
- [ ] **Step 4:** Audit config old→new dan settlement posting summary. Jangan expose istilah clearing ke cashier.
- [ ] **Step 5:** Run tests; expected PASS.
- [ ] **Step 6:** Commit `feat: add channel custody accounting`.

## Task 9: Drawer variance review decision journal

**Files:**
- Create: `src/accounting/drawer-reconciliation.ts`
- Modify: `src/payments.ts` hanya adapter/read linkage bila perlu.
- Test: `tests/accounting-drawer-reconciliation.test.ts`

**Interfaces:**
- Produces:
  - `listDrawerVarianceExceptions(db, actor, filter)`
  - `decideDrawerVariance(db, actor, input): { decisionId, journalId }`

```ts
export interface DrawerVarianceDecisionInput {
  cashSessionId: number;
  decision: 'accept_short' | 'accept_over' | 'no_variance';
  reason: string;
  idempotencyKey: string;
  approval?: { approvalId: string; code: string };
}
```

- [ ] **Step 1: Write failing tests**: close drawer hanya menyimpan variance tanpa journal; exception list menemukannya; short accepted posts Dr `5300` / Cr `1000`; over accepted inverse (`Dr 1000 / Cr 5300`); no variance tidak journal; **sign validation exact**: `accept_short` hanya valid bila variance terkonversi < 0 sen, `accept_over` hanya bila > 0 sen, `no_variance` hanya bila tepat 0 sen — kombinasi lain ditolak; active decision kedua untuk session yang sama ditolak; supersede corrective decision (bila owner memilih supersede-chain di open question 6) menandai decision lama `superseded` atomically dan mem-posting reversal/correction journal; missing reason/permission ditolak; approval policy require-approval dihormati.
- [ ] **Step 2:** Implement decision service. Ambil variance dari `cash_sessions` authoritative, convert exact, bukan dari body amount. Body tidak boleh mengubah amount.
- [ ] **Step 3:** Persist decision table dengan partial unique index one-active-per-session (schema Task 2 sudah forward-compatible untuk supersede-chain); link journal id. Audit decision memakai key aman redaction (`drawerId`, `journalId`, `decision`, `varianceMinor` string, actor/approver/location) — jangan memakai key `cashSessionId` di detail payload karena akan ter-redact; identifier session masuk `objectId`.
- [ ] **Step 4:** Daftarkan action approval `accounting.drawer_variance_decision` di service-side `CANONICAL_APPROVAL_PAYLOAD_VALIDATORS` dan HTTP validator registry dalam task yang sama, canonical payload `{ drawerId, locationId, varianceMinor, decision, reason }` — `locationId` integer untuk queue scoping, `varianceMinor` decimal-text string. Ikuti pola validate preflight di luar transaction/consume atomik di dalam.
- [ ] **Step 5:** Run tests; expected PASS.
- [ ] **Step 6:** Commit `feat: journal drawer variance decisions`.

## Task 10: Opening balance/cutover contract minimal

**Files:**
- Create: `src/accounting/cutover.ts`
- Test: `tests/accounting-cutover.test.ts`

**Interfaces:**
- Produces:
  - `createOpeningBalanceBatch(db, actor, input): batch`
  - `approveOpeningBalanceBatch(db, actor, batchId, approval?)`
  - `postOpeningBalanceBatch(db, actor, batchId, idempotencyKey): PostedJournalResult`

```ts
export interface OpeningBalanceLineInput {
  accountCode: string;
  debitMinor?: bigint;
  creditMinor?: bigint;
  dimensions?: JournalDimensions;
  evidenceRef: string;
  memo?: string;
}
```

- [ ] **Step 1: Write failing tests**: batch unbalanced ditolak; missing evidenceRef ditolak; approved balanced batch posts one journal source `opening_balance` dengan offset otomatis/eksplisit `3900`; unknown settlement tidak boleh menjadi cash/bank; idempotent; posted batch immutable; permission/audit enforced.
- [ ] **Step 2:** Implement minimal batch state `draft → approved → posted`; posted journal immutable, batch tidak dihapus. Batch line adalah evidence configuration, bukan free manual journal. Catatan kontrol: V1 mengizinkan actor yang sama create+approve+post (small-business single-owner reality) **kecuali** identity policy `require-approval` aktif untuk action cutover — dalam hal itu wajib four-eyes lewat approval engine; keputusan ini tertulis agar implementer tidak memilih diam-diam. Lines dengan account `1100`/`2000` wajib counterparty yang refer ke `accounting_counterparties`.
- [ ] **Step 3:** Validasi dimensions per account: inventory lines item/location; AR lines counterparty/origin location; cash location/session bila ada; bank bank; clearing channel/bank.
- [ ] **Step 4:** Jangan implement import UI/dry-run template; itu migration lane. Plan hanya menyediakan contract posting.
- [ ] **Step 5:** Run tests; expected PASS.
- [ ] **Step 6:** Commit `feat: add accounting opening balance contract`.

## Task 11: Read models dan permissioned API boundary

**Files:**
- Create: `src/accounting/read-models.ts`
- Modify: `src/server/http.ts`, `src/identity/permission-registry.ts`, `tests/permission-coverage.test.ts`
- Test: `tests/accounting-api.test.ts`, `tests/accounting-security.test.ts`

**Interfaces/endpoints minimum:**
- `GET /api/accounting/journal` — list permissioned, filter date/source/account/location.
- `GET /api/accounting/journal/:id` — detail lines/dimensions.
- `POST /api/accounting/journal/:id/reverse` — semantic reversal, reason, idempotency key, approval optional.
- `POST /api/accounting/journal/:id/correct` — semantic correction balanced, reason, idempotency key, approval optional.
- `POST /api/accounting/settlement-evidence` — posting evidence settlement manual backoffice (permission `accounting.settlement.import`, `remoteRestricted: true`, idempotency key wajib, denial bounded-audited); inilah jalur production minimum siklus `1020 → 1010` V1.
- `GET /api/accounting/trial-balance?from&to&locationId`
- `GET /api/accounting/gl?accountId&from&to&locationId`
- `GET /api/accounting/reconciliation/inventory?locationId`
- `GET /api/accounting/reconciliation/clearing`
- `GET /api/accounting/reconciliation/cash-bank`
- `GET /api/accounting/cutover-batches/:id`
- Config endpoints COA/rule/custody sesuai Task 3/8.

- [ ] **Step 1: Write failing API integration tests** menggunakan fixture auth existing: unauthenticated 401; cashier forbidden; owner/admin berpermission dapat read; remote restricted manage ditolak tanpa `remote.admin`; unknown query key 400; idempotency conflict 409; denial bounded-audited.
- [ ] **Step 2:** Implement read model queries murni dari posted journal. Tidak ada mutable materialized truth; derived balances boleh dihitung on-demand V1.
- [ ] **Step 3:** Reconciliation inventory valuation harus drill-down per item/location dan membandingkan journal `1200` dengan movement-derived qty×cost evidence. Tampilkan `status: 'matched'|'unexplained_difference'`; jangan auto-correct.
- [ ] **Step 4:** Register route permissions/location selectors dengan scoping exact: (a) journal detail/list visible ke scoped actor hanya bila **semua** line locations berada dalam scope actor — journal lintas lokasi (mis. transfer A→B) tidak terbaca actor yang hanya scoped-A karena akan membocorkan valuation B; actor dengan mode all-locations atau `accounting.company.read` dapat membacanya; (b) TB/GL wajib `locationId` selector dalam scope, atau tanpa filter hanya dengan `accounting.company.read`; (c) reconciliation/clearing/cash-bank mengikuti rule sama; (d) operational transfer view kasir existing tidak berubah — pembatasan ini khusus permukaan accounting.
- [ ] **Step 5:** Tambahkan safe error mapping untuk `journal not found`, `journal already reversed`, `unbalanced journal`, `missing account mapping`, `inactive account`, `idempotency key conflict` tanpa leak payload.
- [ ] **Step 6:** Perluas scan `permission-coverage` ke `src/accounting/**` dan update expected route registry.
- [ ] **Step 7:** Run API/security/coverage tests; expected PASS.
- [ ] **Step 8:** Commit `feat: expose accounting read and correction apis`.

## Task 12: Admin UI minimum journal/investigation/exception

**Files:**
- Modify: `src/client/api.ts`, `src/client/App.tsx`, `src/client/types.ts`
- Create: `src/client/screens/admin/AccountingScreen.tsx`
- Test: client model test baru atau extend admin model tests sesuai pola existing.

**Scope UI tipis:**
- Journal list/detail read-only dengan debit/credit strings, source link/reference, actor/device/location, reversal chain.
- Drawer exception list + decision form reason + approval code bila diminta.
- Tidak ada full balance sheet/P&L, tidak ada istilah “clearing” untuk cashier.

- [ ] **Step 1: Write failing client model tests** untuk formatting minor string, error permission, reversal chain display, exception decision state.
- [ ] **Step 2:** Implement API client typed; amount minor tetap string dan hanya diformat display, tidak dihitung client.
- [ ] **Step 3:** Implement screen mengikuti pola admin existing: heading, loading/empty/error states, focus management, no client-side authority. Wajib invoke skill `frontend-ui-engineering` + `no-ai-design-slop` saat implementasi dan anti-slop review sebelum merge sesuai AGENTS.md D9.
- [ ] **Step 4:** Jalankan `npm run typecheck` + client tests; expected PASS.
- [ ] **Step 5:** Commit `feat: add minimum accounting admin screen`.

## Task 13: Security, invariant, rollback, dan performance hardening final

**Files:**
- Test: `tests/accounting-security.test.ts`, `tests/accounting-performance.test.ts`
- Modify: dokumentasi/errors hanya bila test menemukan gap.

- [ ] **Step 1: Write failing adversarial tests** sebelum fix:
  1. journal line huge values > Number.MAX_SAFE_INTEGER tetap exact sebagai bigint/API string;
  2. NaN/Infinity/exponent malformed ditolak;
  3. control account manual posting ditolak;
  4. replay key conflict tidak consume approval;
  5. rollback setelah approval validation tidak meninggalkan business/journal rows;
  6. audit redaction tidak menyimpan approval code atau secret;
  7. permission location-scope tidak bocor dalam journal/GL/clearing reads;
  8. reversal chain tidak dapat double-full-reverse;
  9. inactive/missing mapping hard-fails atomically;
  10. bigint DB round-trip: insert minor > `Number.MAX_SAFE_INTEGER`, baca kembali lewat statement `.setReadBigInts(true)`, nilai exact sama; membaca tanpa mode bigint terdeteksi/ditolak helper;
  11. audit redaction-safe naming: seluruh audit accounting yang wajib terbaca tidak memiliki key ter-`[redacted]`; approval code tidak pernah tersimpan;
  12. approval validators accounting terdaftar di kedua registry (service + HTTP) dan decide keys non-orphan;
  13. settlement evidence endpoint: replay idempoten, evidence_ref duplikat konflik, `gross != net + fee` ditolak DB+service;
  14. actor context absent pada setiap production write path hard-fail sebelum side effect.

- [ ] **Step 2:** Property-style invariant harness deterministic: generate fixture sale/purchase/transfer/adjustment combinations bounded, assert semua journals balanced dan inventory valuation reconciliation tidak memiliki unexplained difference untuk skenario post-cutover.
- [ ] **Step 3:** Performance smoke: seed misalnya 1.000 journal entries × 4 lines dalam memory DB; trial balance/GL p95 dalam batas lokal yang ditetapkan test (mulai 250ms untuk memory DB workstation dev; adjust hanya berdasarkan measurement, bukan untuk menutupi regression).
- [ ] **Step 4:** Fix root causes; jangan melemahkan assertions.
- [ ] **Step 5:** Run full `npm run verify`; expected PASS.
- [ ] **Step 6:** Commit `test: harden accounting invariants`.

---

## Verification matrix

| Layer | Check wajib | Test utama |
|---|---|---|
| Unit money | exact decimal parse, half-up sen, rational tax division, bigint bounds | `accounting-money.test.ts` |
| Unit rules | golden debit/credit semua posting type, dimensions mandatory, tax modes, rounding allocation | `accounting-posting-rules.test.ts` |
| Schema | migration version, exact columns, indexes/constraints/triggers, seed COA, immutability | `accounting-schema.test.ts` |
| Service | idempotency replay/conflict, balance validation, atomic rollback, reversal uniqueness | `accounting-journal-service.test.ts` |
| Integration sale | cash/noncash/split/change/discount/override/approval/rollback/no duplicate journal | `accounting-sale-integration.test.ts` |
| Integration inventory | per-location valuation, purchase/transfer/adjust/reversal journal linkage | `accounting-inventory-integration.test.ts` |
| Custody | default/config mapping, settlement fee/net/gross, aging truth | `accounting-custody.test.ts` |
| Drawer | record-first close, decision permission/reason/approval, exact short/over journal | `accounting-drawer-reconciliation.test.ts` |
| Cutover | balanced opening batch, evidence refs, `3900` offset, idempotency | `accounting-cutover.test.ts` |
| API | auth/unauth/forbidden/location-scope/error envelope/idempotency conflict/read endpoints | `accounting-api.test.ts` |
| Invariant | no unbalanced journal, no update/delete, no negative AR/deposit silent, reconciliation drill-down | security + invariant harness |
| Security | no client-asserted actor, no secret in audit, approval exact payload, remote restriction | `accounting-security.test.ts` |
| Approval hooks | validator ganda terdaftar, payload canonical exact, consume atomik/rollback semantics | `accounting-security.test.ts` + approval integration |
| Actor bridging | context mandatory di semua write path, fixture identity nyata, dev harness terdaftar | `accounting-sale-integration.test.ts` + inventory integration |
| Bigint/string boundary | DB read-bigints round-trip, canonical/audit/API string-shaped | `accounting-security.test.ts` |
| Performance smoke | TB/GL/read journal pada dataset bounded tanpa N+1 kasar | `accounting-performance.test.ts` |
| Regression | seluruh tests existing tetap pass | `npm run verify` |

## Rollback dan idempotency requirements yang harus dibuktikan

1. Semua posting baru menggunakan outer transaction yang sama dengan business writes. Test harus menyuntik kegagalan setelah journal validation dan membuktikan operational rows tidak tersisa.
2. Idempotency journal authoritative di `accounting_journal_entries.idempotency_key` dengan derivasi exact keputusan teknis 6 (prefix `acct:` + digest canonical), tidak bertabrakan dengan `posting_requests` operational karena memang tidak memakai tabel itu.
3. Replay mengembalikan committed outcome dan tidak mengevaluasi ulang policy/approval yang bisa berubah; conflict payload berbeda harus 409/domain error sebelum side effect.
4. Migration rollback strategy: karena SQLite additive migration tidak di-downgrade, rollback production adalah restore backup pre-migration. Implementation harus mendokumentasikan runbook backup sebelum migrate; jangan menulis down migration palsu.
5. Cutover batch idempotent/dry-run friendly: posting opening balance dapat dipanggil ulang dengan key sama tanpa duplikasi.

## Self-review checklist sebelum meminta owner approval implementation

- [ ] Setiap acceptance criteria spec accounting-core dipetakan ke minimal satu task/test.
- [ ] Tidak ada task yang memakai `REAL/float` sebagai journal truth.
- [ ] Tidak ada path production yang menulis journal langsung selain `journal-service`.
- [ ] Semua permission accounting non-orphan dan coverage test pass.
- [ ] Semua dokumen bisnis uang/inventory baru punya journal atau documented out-of-scope legacy.
- [ ] Unknown settlement/purchase evidence tidak pernah diarang.
- [ ] `bundle_out` tidak dipetakan diam-diam; bila muncul, implementation berhenti untuk owner decision.
- [ ] Tidak ada workflow settlement manual tambahan bagi kasir.
- [ ] Drawer variance tidak auto-post buta.
- [ ] Read model drill-down sampai source document/dimensions.
- [ ] Plan tidak mengimplementasikan receivables/customer policy/deposit/refund/migration UI.

## Execution handoff

Implementasi harus serial task-by-task. Setiap task mengikuti red-green-refactor, commit kecil, dan review gate. Jangan mulai sebelum owner memberi instruksi eksplisit dan prerequisite identity-access dianggap cukup stabil oleh owner.
