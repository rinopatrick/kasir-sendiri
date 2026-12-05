import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultTransferLocations, defaultWorkingLocationId, operableLocations } from '../src/client/locations.ts';
import type { LocationRow } from '../src/client/types.ts';

const locations: LocationRow[] = [
  { id: 1, name: 'utama' },
  { id: 2, name: 'cabang' },
  { id: 3, name: 'gudang' },
];

test('working location default prefers the actor session location when it is operable', () => {
  assert.equal(defaultWorkingLocationId({ locationId: 2 }, locations, [1, 2, 3]), 2);
  assert.equal(defaultWorkingLocationId({ locationId: 1 }, locations, [1]), 1);
});

test('working location default never selects a forbidden or unknown location', () => {
  // A session location outside the operable scope is never echoed back as a
  // default: presenting it would tee up a guaranteed server rejection.
  assert.equal(defaultWorkingLocationId({ locationId: 3 }, locations, [1]), 1);
  assert.equal(defaultWorkingLocationId({ locationId: null }, locations, [2, 3]), 2);
  assert.equal(defaultWorkingLocationId({ locationId: 99 }, locations, [2]), 2);
});

test('working location default is null when nothing is operable rather than a forbidden fallback', () => {
  assert.equal(defaultWorkingLocationId({ locationId: null }, locations, []), null);
  assert.equal(defaultWorkingLocationId({ locationId: 1 }, locations, []), null);
  assert.equal(defaultWorkingLocationId({ locationId: null }, [], [1]), null);
});

test('operable location picker rows are restricted to the actor scope in location order', () => {
  assert.deepEqual(operableLocations(locations, [3, 1]).map((row) => row.id), [1, 3]);
  assert.deepEqual(operableLocations(locations, []), []);
  assert.deepEqual(operableLocations(locations, [1, 2, 3]), locations);
});

test('transfer source default follows the actor session location and destination differs', () => {
  assert.deepEqual(defaultTransferLocations({ locationId: 1 }, locations, [1, 2, 3]), { fromLoc: 1, toLoc: 2 });
  assert.deepEqual(defaultTransferLocations({ locationId: 2 }, locations, [1, 2, 3]), { fromLoc: 2, toLoc: 1 });
  assert.deepEqual(defaultTransferLocations({ locationId: null }, locations, [2]), { fromLoc: 2, toLoc: 1 });
});

test('transfer defaults degrade honestly instead of inventing forbidden lanes', () => {
  // Nothing operable: no fabricated source. Single-location store: no
  // fabricated destination, because no real lane exists.
  assert.deepEqual(defaultTransferLocations({ locationId: null }, locations, []), { fromLoc: null, toLoc: null });
  assert.deepEqual(defaultTransferLocations({ locationId: 1 }, [{ id: 1, name: 'utama' }], [1]), { fromLoc: 1, toLoc: null });
  // A destination may legitimately be a location the actor cannot operate in:
  // transfer authority is the source, and goods really do move to other branches.
  assert.deepEqual(defaultTransferLocations({ locationId: 1 }, locations, [1]), { fromLoc: 1, toLoc: 2 });
});
