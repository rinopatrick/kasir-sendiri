import test from 'node:test';
import assert from 'node:assert/strict';
import { customerCapabilities, customerDuplicateReasonLabel, customerEditableNullableText, customerListViewState, customerStatusLabel, customerRouteFromSearch, customerSearchFromRoute } from '../src/client/screens/customer-model.ts';

test('customer route parser reads list filters detail focus settings and duplicate sections', () => {
  assert.deepEqual(customerRouteFromSearch('q=ud&tier=umum&status=active&hold=inactive&credit=enabled&verification=verified'), {
    section: 'list', filters: { q: 'ud', tier: 'umum', status: 'active', hold: 'inactive', credit: 'enabled', verification: 'verified' }, notice: null,
  });
  assert.deepEqual(customerRouteFromSearch('focus=cust-1&tab=kontak'), {
    section: 'detail', customerId: 'cust-1', tab: 'kontak', filters: {}, notice: null,
  });
  assert.deepEqual(customerRouteFromSearch('section=pengaturan&tab=tier'), {
    section: 'settings', tab: 'tier', filters: {}, notice: null,
  });
  assert.deepEqual(customerRouteFromSearch('section=duplikat'), {
    section: 'duplicates', filters: {}, notice: null,
  });
});

test('customer route parser fails closed with readable notice for invalid deep links', () => {
  for (const search of ['focus=', 'focus=x&tab=rahasia', 'section=asing', 'status=deleted', 'hold=yes']) {
    const route = customerRouteFromSearch(search);
    assert.equal(route.section, 'list');
    assert.match(route.notice ?? '', /tautan|filter|route/i);
  }
});

test('customer route serializer is stable omits empty filters and round-trips deep links', () => {
  const route = {
    section: 'detail' as const,
    customerId: 'cust 1/ä',
    tab: 'kredit' as const,
    filters: { q: 'UD Sumber', tier: 'umum' },
    notice: null,
  };
  const serialized = customerSearchFromRoute(route);
  assert.equal(serialized, 'q=UD+Sumber&tier=umum&focus=cust+1%2F%C3%A4&tab=kredit');
  assert.deepEqual(customerRouteFromSearch(serialized), route);
  assert.equal(customerSearchFromRoute({ section: 'list', filters: {}, notice: null }), '');
});

test('customer capabilities and list view state expose permission empty error loading and retry semantics', () => {
  const me = { permissions: ['customer.read'] };
  assert.deepEqual(customerCapabilities(me), { canRead: true, canWrite: false });
  assert.deepEqual(customerCapabilities({ permissions: ['customer.read', 'customer.write'] }).canWrite, true);
  assert.equal(customerListViewState({ loading: true, error: null, rows: [] }), 'loading');
  assert.equal(customerListViewState({ loading: false, error: 'x', rows: [] }), 'error');
  assert.equal(customerListViewState({ loading: false, error: null, rows: [] }), 'empty');
  assert.equal(customerListViewState({ loading: false, error: null, rows: [{ id: '1' }] }), 'data');
});

test('customer duplicate reason labels are explicit Indonesian text rather than color-only meaning', () => {
  assert.equal(customerDuplicateReasonLabel('similar_name'), 'Nama mirip');
  assert.equal(customerDuplicateReasonLabel('same_phone'), 'Telepon sama');
  assert.equal(customerDuplicateReasonLabel('future_reason'), 'future_reason');
});


test('customer lifecycle status labels use explicit Indonesian operational copy', () => {
  assert.equal(customerStatusLabel('active'), 'Aktif');
  assert.equal(customerStatusLabel('inactive'), 'Nonaktif');
  assert.equal(customerStatusLabel('archived'), 'Arsip');
  assert.equal(customerStatusLabel('merged'), 'Merged');
});

test('customer editable nullable text maps blank edit input to null clear instead of absent no-op', () => {
  assert.equal(customerEditableNullableText(' 0812 '), '0812');
  assert.equal(customerEditableNullableText('   '), null);
  assert.equal(customerEditableNullableText(null), null);
});
