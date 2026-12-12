import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('cashier scan path stays indexed instead of scanning the full catalog per input', () => {
  const source = readFileSync(new URL('../src/client/screens/KasirScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('useMemo(() => buildItemSkuLookup(bootstrap.items), [bootstrap.items])'), 'lookup must be rebuilt only when the bootstrap item array changes');
  assert.ok(source.includes('const item = findItemByScan(itemBySku, scan);'), 'scan submission must use the indexed lookup seam');
  assert.equal(source.includes('bootstrap.items.find((candidate) => candidate.sku.toLowerCase() === needle)'), false, 'per-input linear catalog scan must not return');
});
