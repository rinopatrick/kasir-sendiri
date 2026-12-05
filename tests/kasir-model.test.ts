import test from 'node:test';
import assert from 'node:assert/strict';
import { drawerPanelState, lineSubtotal, paymentSettlement, paymentTotal, saleTotal } from '../src/client/screens/kasir-model.ts';

const item = { id: 1, sku: 'SP-59', name: 'rautan kenko besar SP-59', price: 12000, unit: 'pcs' };
test('sale total uses raw discounted values', () => {
  assert.equal(saleTotal([{ item, qty: 2, unitPrice: 12000, discountPercent: 10 }]), 21600);
  assert.ok(Math.abs(lineSubtotal({ item, qty: 1, unitPrice: 10000, discountPercent: 33.333 }) - 6666.7) < 1e-9);
});

test('payment total sums independent channel rows and computes shortage or change', () => {
  const rows = [{ channelCode: 'cash', amount: 15000 }, { channelCode: 'qris', amount: 10000, bankId: 1 }];
  assert.equal(paymentTotal(rows), 25000);
  assert.deepEqual(paymentSettlement(24000, rows), { totalPaid: 25000, shortage: 0, change: 1000 });
  assert.deepEqual(paymentSettlement(30000, rows), { totalPaid: 25000, shortage: 5000, change: 0 });
});

test('drawer panel degrades to the honest empty state when no location is operable — even with full permissions', () => {
  // A null working location means the actor has no operable location at all.
  // No permission or session coincidence may re-arm the drawer actions,
  // because every drawer payload would target a fabricated location.
  assert.deepEqual(
    drawerPanelState({ activeLocationId: null, hasOpenSession: false, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'no-operable-location' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: null, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: true }),
    { kind: 'no-operable-location' },
  );
});

test('drawer panel renders the open form only with a real working location and open permission', () => {
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 1, hasOpenSession: false, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'open-form' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 1, hasOpenSession: false, canOpenDrawer: false, canCloseDrawer: false }),
    { kind: 'open-forbidden' },
  );
});

test('drawer panel renders the close form only when the actor may close the open session', () => {
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 2, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: true }),
    { kind: 'close-form' },
  );
  assert.deepEqual(
    drawerPanelState({ activeLocationId: 2, hasOpenSession: true, canOpenDrawer: true, canCloseDrawer: false }),
    { kind: 'session-readonly' },
  );
});
