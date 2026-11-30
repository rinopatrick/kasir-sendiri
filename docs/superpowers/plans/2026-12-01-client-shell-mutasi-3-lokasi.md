# Client Shell + Mutasi 3 Lokasi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first React/Vite client shell for cashier sale entry, human-readable stock drill-down, and draft→dikirim→diterima transfer workflow across utama/cabang/gudang with global in-transit stock.

**Architecture:** Node TypeScript API/service layer over the immutable posting ledger. Transfer headers store workflow state and lane once; movement rows remain inventory truth. React + Vite renders dense operational tables with hash navigation and fetch calls.

**Tech Stack:** Node >=26, TypeScript, node:sqlite, node:test, React, React DOM, Vite, plain CSS.

## Global constraints

- D1 online-first; offline only emergency continuity.
- D6 Node.js + TypeScript end-to-end.
- D8 moving average cost; negative stock blocked by default; no discount percent cap; raw values.
- D9 familiarity-first, dense tables, keyboard-first, modern clean, no generic AI UI.
- D10 draft transfer moves no stock; `dikirim → diterima`; one global in-transit pseudo-location; lane lives in transfer header.
- Movements immutable. UI must use posting/service functions, never direct movement writes.
- TDD red-green-refactor, no exceptions. Run `npm run verify` before merge.

Approved spec: `docs/specs/2026-12-01-client-shell-mutasi-3-lokasi.md`

---

## Task 1: Transfer lifecycle schema and service

**Files**
- Modify `src/db/schema.ts`
- Modify `src/posting.ts`
- Create `src/transfers.ts`
- Test `tests/transfers.test.ts`

**Interfaces**
- Produces `IN_TRANSIT_LOCATION_ID = 0`
- Produces `createTransferDraft(db, input): number`
- Produces `sendTransfer(db, transferId, input, policy): PostingResult`
- Produces `receiveTransfer(db, transferId, input, policy): PostingResult`
- Produces `listTransfers(db): TransferDocument[]`

- [ ] **Step 1: Write failing lifecycle tests**

Tests must prove:

```ts
test('draft transfer does not move stock')
test('send moves source stock into global in-transit, receive moves it to destination')
test('invalid transitions and insufficient stock are rejected')
```

Minimum assertions:

```ts
assert.equal(stock(db, 1), 5);          // after purchase, before send
assert.equal(stock(db, 0), 0);          // in-transit empty while draft
sendTransfer(db, id, action, policy);
assert.equal(stock(db, 1), 3);
assert.equal(stock(db, 0), 2);
assert.equal(stock(db, 2), 0);
receiveTransfer(db, id, action, policy);
assert.equal(stock(db, 0), 0);
assert.equal(stock(db, 2), 2);
assert.equal(listTransfers(db)[0].status, 'diterima');
assert.throws(() => receiveTransfer(db, draftId, action, policy), /must be dikirim/);
```

Run: `npm test -- tests/transfers.test.ts` — expected module-missing failure.

- [ ] **Step 2: Add migration 0004**

Change `SCHEMA_VERSION` to `4` and add:

```sql
INSERT OR IGNORE INTO locations(id, name) VALUES (0, 'in-transit');
CREATE TABLE transfer_documents (
  id INTEGER PRIMARY KEY,
  ref_id TEXT NOT NULL UNIQUE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty REAL NOT NULL CHECK (qty > 0),
  from_loc INTEGER NOT NULL REFERENCES locations(id),
  to_loc INTEGER NOT NULL REFERENCES locations(id),
  status TEXT NOT NULL CHECK (status IN ('draft', 'dikirim', 'diterima')),
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  sent_by TEXT,
  sent_at TEXT,
  received_by TEXT,
  received_at TEXT,
  CHECK (from_loc <> to_loc)
);
CREATE INDEX transfer_documents_status_idx ON transfer_documents(status);
CREATE INDEX transfer_documents_item_idx ON transfer_documents(item_id);
```

Add `if (versionInTransaction < 4) db.exec(MIGRATION_0004);` to the migration chain.

- [ ] **Step 3: Make posting transactions nestable**

Refactor `transacted` in `src/posting.ts` so service-level outer transactions can call `postTransfer` atomically. Use a `WeakMap<DatabaseSync, number>` transaction depth and SAVEPOINT for nested calls:

```ts
const transactionDepths = new WeakMap<DatabaseSync, number>();

export function transacted<T>(db: DatabaseSync, work: () => T): T {
  const depth = transactionDepths.get(db) ?? 0;
  if (depth === 0) {
    db.exec('BEGIN IMMEDIATE');
    transactionDepths.set(db, 1);
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
    finally { transactionDepths.delete(db); }
  }
  const name = `posting_sp_${depth}`;
  db.exec(`SAVEPOINT ${name}`);
  transactionDepths.set(db, depth + 1);
  try { const result = work(); db.exec(`RELEASE SAVEPOINT ${name}`); return result; }
  catch (error) {
    db.exec(`ROLLBACK TO SAVEPOINT ${name}`);
    db.exec(`RELEASE SAVEPOINT ${name}`);
    throw error;
  } finally { transactionDepths.set(db, depth); }
}
```

- [ ] **Step 4: Implement `src/transfers.ts`**

Core shape:

```ts
import type { DatabaseSync } from 'node:sqlite';
import { postTransfer, transacted, type Actor, type PostingPolicy, type PostingResult } from './posting.ts';

export const IN_TRANSIT_LOCATION_ID = 0;
export type TransferStatus = 'draft' | 'dikirim' | 'diterima';
export interface TransferDocument {
  id: number; refId: string; itemId: number; qty: number;
  fromLoc: number; toLoc: number; status: TransferStatus; note: string | null;
  createdBy: string; createdAt: string;
  sentBy: string | null; sentAt: string | null;
  receivedBy: string | null; receivedAt: string | null;
}
```

Implementation rules:
- validate positive integer ids, positive finite qty, distinct physical source/destination
- `createTransferDraft` inserts only header; no movement write
- `sendTransfer` requires status `draft`, then inside one outer transaction:
  - `postTransfer` from `transfer.fromLoc` to `IN_TRANSIT_LOCATION_ID`
  - update status/sent actor/time
- `receiveTransfer` requires status `dikirim`, then inside one outer transaction:
  - `postTransfer` from `IN_TRANSIT_LOCATION_ID` to `transfer.toLoc`
  - update status/received actor/time
- both movement legs use the same transfer `refId`, while idempotency keys stay distinct per action

Run `npm test -- tests/transfers.test.ts`, then `npm run verify`. Expected PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/schema.ts src/posting.ts src/transfers.ts tests/transfers.test.ts
git commit -m "Add lifecycle-aware transfer posting"
```

---

## Task 2: Operational read models

**Files**
- Create `src/read-models.ts`
- Test `tests/read-models.test.ts`

**Interfaces**

```ts
export interface LocationRow { id: number; name: string }
export interface ItemRow { id: number; sku: string; name: string; price: number; unit: string }
export interface StockSummaryRow extends ItemRow {
  quantities: Record<string, number>;
  total: number;
}
export interface MovementRow {
  id: number; type: string; qty: number;
  fromLocationName: string | null; toLocationName: string | null;
  refId: string | null; createdAt: string; actorId: string;
  unitCost: number | null; unitPrice: number | null; discountPercent: number | null;
  reversalOf: number | null; note: string | null;
}
export function getLocations(db: DatabaseSync): LocationRow[]
export function getItems(db: DatabaseSync): ItemRow[]
export function getStockSummary(db: DatabaseSync): StockSummaryRow[]
export function getItemMovements(db: DatabaseSync, itemId: number, locationId?: number): MovementRow[]
```

- [ ] **Step 1: Write failing tests**

Prove:
1. purchase +10 and sale -3 yields quantity `7` for location `1` and total `7`;
2. movement rows are newest first, signed, and include human location names;
3. optional location filter only returns rows affecting that location.

Run: `npm test -- tests/read-models.test.ts` — expected module-missing failure.

- [ ] **Step 2: Implement read models**

Implementation requirements:
- `getStockSummary` reads `items` and groups `movement_stock` by `item_id`; never writes or mutates stock.
- `getItemMovements` joins `movements` to `locations` twice for `from`/`to` names and orders by movement id descending.
- Validate positive integer `itemId`; optional `locationId` may be zero because in-transit id is zero.
- SQLite row objects are converted into the camelCase interfaces above.

Run tests then `npm run verify`. Expected PASS.

- [ ] **Step 3: Commit**

```bash
git add src/read-models.ts tests/read-models.test.ts
git commit -m "Add operational stock read models"
```

---

## Task 3: Local HTTP API

**Files**
- Create `src/server/http.ts`
- Create `src/server/seed.ts`
- Create `src/server/index.ts`
- Test `tests/http-api.test.ts`

**Endpoints**

```text
GET  /api/bootstrap
GET  /api/stock/summary
GET  /api/items/:itemId/movements?locationId=1
GET  /api/transfers
POST /api/sales
POST /api/transfers
POST /api/transfers/:id/send
POST /api/transfers/:id/receive
```

- [ ] **Step 1: Write failing API tests**

Use `server.listen(0)` and global `fetch`.

Required assertions:
1. `POST /api/sales` with valid body returns `201` and movement ids.
2. insufficient stock returns `400` with JSON `{ error: 'insufficient stock' }` or the exact service message.
3. `POST /api/transfers` creates draft without moving stock.
4. send increases in-transit but not destination.
5. receive decreases in-transit and increases destination.
6. unknown route returns `404 { error: 'not found' }`.

- [ ] **Step 2: Implement dev seed**

`src/server/seed.ts`:

```ts
import type { DatabaseSync } from 'node:sqlite';

export function ensureDevSeed(db: DatabaseSync): void {
  db.exec(`
    INSERT OR IGNORE INTO locations(id, name) VALUES
      (1, 'utama'), (2, 'cabang'), (3, 'gudang');
    INSERT OR IGNORE INTO items(id, sku, name, price, barcode, unit) VALUES
      (1, 'SP-59', 'rautan kenko besar SP-59', 12000, 'SP-59', 'pcs'),
      (2, 'BUKU-38', 'buku tulis 38 lembar', 5500, 'BUKU-38', 'pcs');
  `);
}
```

- [ ] **Step 3: Implement HTTP server**

Requirements:
- Node `node:http`, no framework dependency.
- JSON parse errors → `400 { error: 'invalid JSON body' }`.
- service errors → `400 { error: message }`.
- V1 actors are explicit stubs:
  - sale actor `{ id: 'kasir-ui', role: 'cashier', permissions: [] }`
  - transfer actor `{ id: 'owner-ui', role: 'admin', permissions: [] }`
  - device `client-shell`
- sale body `{ itemId, locationId, qty, unitPrice, discountPercent?, idempotencyKey }`
- transfer draft body `{ itemId, fromLoc, toLoc, qty, note? }`
- action body `{ idempotencyKey }`
- `/api/bootstrap` returns `{ locations, items, stock, transfers }`.

`src/server/index.ts` opens `process.env.KASIR_DB ?? 'artifacts/kasir-sendiri.db'`, applies migrations, seeds dev data, listens on `PORT ?? 4174`.

Run tests then `npm run verify`. Expected PASS.

- [ ] **Step 4: Commit**

```bash
git add src/server tests/http-api.test.ts
git commit -m "Add local operational API"
```

---

## Task 4: React/Vite shell foundation

**Files**
- Modify `package.json`
- Create `index.html`, `vite.config.ts`
- Create `src/client/main.tsx`, `src/client/App.tsx`, `src/client/api.ts`, `src/client/types.ts`, `src/client/format.ts`, `src/client/styles.css`
- Test `tests/client-api.test.ts`

- [ ] **Step 1: Install approved dependencies**

```bash
npm install react react-dom
npm install --save-dev vite @vitejs/plugin-react @types/react @types/react-dom
```

Add scripts:

```json
"dev:api": "node src/server/index.ts",
"dev:client": "vite",
"build": "vite build"
```

`vite.config.ts` uses React plugin and proxies `/api` to `http://127.0.0.1:4174`.

- [ ] **Step 2: Write failing formatting tests**

```ts
assert.equal(rupiah(12000), 'Rp12.000');
assert.equal(rupiah(12000.5), 'Rp12.000,5');
assert.equal(movementLocationLabel('utama', null), 'utama → luar');
assert.equal(movementLocationLabel(null, 'gudang'), 'luar → gudang');
```

Implement `src/client/format.ts` with `Intl.NumberFormat('id-ID', { maximumFractionDigits: 8 })`.

- [ ] **Step 3: Implement typed fetch helpers**

```ts
export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? 'request failed');
  return body as T;
}
export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'request failed');
  return payload as T;
}
```

- [ ] **Step 4: Implement shell**

Hash routes:
- `#/kasir`
- `#/stok`
- `#/transfer`

Shell rules:
- top module navigation, dense workspace
- load `/api/bootstrap`
- explicit loading/error states
- no router dependency
- visible focus styles
- plain CSS only

Initial visual constraints:
- warm neutral operational background
- dark neutral nav
- no gradient, no hero, no decorative cards
- table-first composition

Run `npm run verify && npm run build`. Expected PASS.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json index.html vite.config.ts src/client tests/client-api.test.ts
git commit -m "Add React client shell foundation"
```

---

## Task 5: Kasir screen

**Files**
- Create `src/client/screens/kasir-model.ts`
- Create `src/client/screens/KasirScreen.tsx`
- Modify `src/client/App.tsx`, `src/client/styles.css`
- Test `tests/kasir-model.test.ts`

**Interfaces**

```ts
export interface SaleLine { item: ItemRow; qty: number; unitPrice: number; discountPercent: number }
export function lineSubtotal(line: SaleLine): number
export function saleTotal(lines: SaleLine[]): number
export function KasirScreen(props: { bootstrap: Bootstrap; onPosted: () => void }): JSX.Element
```

- [ ] **Step 1: Write failing model tests**

```ts
const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, unit: 'pcs' };
assert.equal(saleTotal([{ item, qty: 2, unitPrice: 12000, discountPercent: 10 }]), 21600);
assert.equal(lineSubtotal({ item, qty: 1, unitPrice: 10000, discountPercent: 33.333 }), 6666.7);
```

Implement raw-value formulas:

```ts
export function lineSubtotal(line: SaleLine): number {
  return line.qty * line.unitPrice * (1 - line.discountPercent / 100);
}
export function saleTotal(lines: SaleLine[]): number {
  return lines.reduce((sum, line) => sum + lineSubtotal(line), 0);
}
```

- [ ] **Step 2: Implement screen behavior**

Required behavior:
- scan input autofocused
- Enter finds exact barcode or SKU case-insensitively
- qty numeric and positive
- lines table columns `Kode | Item | Qty | Harga | Diskon % | Subtotal`
- large total bar with `Simpan Penjualan`
- posting uses one POST per line sequentially
- one client-generated submission UUID prefixes per-line idempotency keys
- success clears lines and scan input
- API error appears verbatim in an error banner
- no payment detail/kembalian in V1

- [ ] **Step 3: Style dense cashier layout**

CSS requirements:
- scan form horizontal on desktop
- compact rows 32–36px
- numeric columns right-aligned
- sticky/high-contrast total bar
- no cards, gradients, or decorative panels

Run `npm run verify && npm run build`. Manual smoke: scan `SP-59`, qty 1, save, stock decreases.

- [ ] **Step 4: Commit**

```bash
git add src/client/screens tests/kasir-model.test.ts
git commit -m "Add cashier sale entry screen"
```

---

## Task 6: Stock table and movement drill-down

**Files**
- Create `src/client/screens/stock-model.ts`
- Create `src/client/screens/StockScreen.tsx`
- Modify `src/client/App.tsx`, `src/client/styles.css`
- Test `tests/stock-model.test.ts`

**Interfaces**

```ts
export function locationColumns(locations: LocationRow[]): LocationRow[]
export function movementDescription(row: MovementRow): string
export function StockScreen(props: { bootstrap: Bootstrap }): JSX.Element
```

- [ ] **Step 1: Write failing model tests**

`locationColumns` must return physical locations in id order and append in-transit last:

```ts
assert.deepEqual(
  locationColumns([
    { id: 0, name: 'in-transit' }, { id: 3, name: 'gudang' },
    { id: 1, name: 'utama' }, { id: 2, name: 'cabang' },
  ]).map((column) => column.name),
  ['utama', 'cabang', 'gudang', 'in-transit'],
);
```

- [ ] **Step 2: Implement stock summary**

Columns: `Kode | Item | utama | cabang | gudang | in-transit | total`.

Every quantity cell is a button with accessible label, for example `Drill down SP-59 di utama`. Clicking it loads movements for that item/location.

- [ ] **Step 3: Implement drill-down table**

Columns: `Tanggal | Type | Qty | Dari/Ke | Actor | Ref | Cost | Price | Note`.

Rules:
- signed qty displayed exactly (`+3` positive, `-3` negative)
- reversal rows show `reversal_of #id`
- loading/error/empty states explicit
- no raw JSON anywhere

Run `npm run verify && npm run build`. Manual smoke: after sale, drill down and explain `+purchase -sale = stock` from rows.

- [ ] **Step 4: Commit**

```bash
git add src/client/screens tests/stock-model.test.ts
git commit -m "Add stock table with movement drill-down"
```

---

## Task 7: Transfer screen and final slice verification

**Files**
- Create `src/client/screens/transfer-model.ts`
- Create `src/client/screens/TransferScreen.tsx`
- Modify `src/client/App.tsx`, `src/client/styles.css`
- Test `tests/transfer-model.test.ts`

**Interfaces**

```ts
export function nextTransferAction(status: TransferStatus): 'send' | 'receive' | null
export function transferLane(transfer: TransferDocument, locations: LocationRow[]): string
export function TransferScreen(props: { bootstrap: Bootstrap; onChanged: () => void }): JSX.Element
```

- [ ] **Step 1: Write failing model tests**

```ts
assert.equal(nextTransferAction('draft'), 'send');
assert.equal(nextTransferAction('dikirim'), 'receive');
assert.equal(nextTransferAction('diterima'), null);
```

- [ ] **Step 2: Implement transfer creation form**

Fields: item select, source select, destination select, qty, note, `Buat Draft` button. Physical locations only; in-transit is not selectable. Validate item selected, positive qty, and source != destination with Indonesian operational error text.

- [ ] **Step 3: Implement transfer table**

Columns: `Ref | Item | Qty | Lane | Status | Dibuat | Dikirim | Diterima | Aksi`.

Actions:
- draft → `Kirim`
- dikirim → `Terima`
- diterima → `—`
- each action uses fresh UUID idempotency key
- after mutation call `onChanged()` so bootstrap/stock refresh

- [ ] **Step 4: End-to-end verification**

Run:

```bash
npm run verify
npm run build
node src/server/index.ts
npm run dev:client
```

Manual scenario:
1. prepare purchase stock in utama;
2. create draft utama→cabang: stock unchanged;
3. click Kirim: utama down, in-transit up, cabang unchanged;
4. click Terima: in-transit down, cabang up;
5. drill down in-transit/cabang and confirm rows are human-readable.

- [ ] **Step 5: Anti-slop review**

Invoke `frontend-ui-engineering` and `no-ai-design-slop`. Checklist:
- dense operational table, not marketing layout
- no purple gradients, generic cards, hero, decorative illustrations
- actions close to rows/context
- keyboard focus visible
- contrast/readability adequate
- Indonesian labels operational and concise

- [ ] **Step 6: Final commit**

```bash
git add src/client/screens tests/transfer-model.test.ts
git commit -m "Add transfer lifecycle screen"
```

---

## Self-review

### Spec coverage

- Cashier scan/input, qty, total → Task 5
- Stock 3 locations + in-transit table → Task 6
- Human movement drill-down → Task 6
- Draft→dikirim→diterima lifecycle → Tasks 1, 3, 7
- Global in-transit pseudo-location → Task 1
- React+Vite → Task 4
- Posting engine integration/D8 validation → Tasks 3, 5
- Anti-slop review → Task 7

### Deliberate deferrals

- No browser automation dependency yet; verification uses integration API tests, model tests, build, and manual smoke.
- No purchase-entry UI. Seed/test stock setup remains API/test-level in this slice.
- No payment detail/kembalian; this is the immediate next iteration, not open backlog.

### Type consistency checkpoints

- API/client names use camelCase: `itemId`, `fromLoc`, `toLoc`, `unitPrice`, `discountPercent`.
- Transfer statuses exact: `draft`, `dikirim`, `diterima`.
- `IN_TRANSIT_LOCATION_ID` exactly `0`.
