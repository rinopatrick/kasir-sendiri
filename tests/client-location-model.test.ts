import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultTransferLocations, defaultWorkingLocationId, operableLocations, workingLocationId, transferDestinationLocationId } from '../src/client/locations.ts';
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

test('working location resolution keeps a still-operable user pick across bootstrap refreshes', () => {
  // The picker state is a user preference, not scope truth: as long as the
  // pick remains inside the operable set it survives bootstrap replacement.
  assert.equal(workingLocationId(3, { locationId: 1 }, locations, [1, 2, 3]), 3);
  assert.equal(workingLocationId(2, { locationId: 2 }, locations, [2]), 2);
});

test('working location resolution drops a pick that re-scoping made forbidden', () => {
  // After a user switch the stored pick can name a location the new actor
  // cannot operate. Echoing it back would tee up a guaranteed server
  // rejection and leak the forbidden option as selected state, so the
  // resolution falls back to the new actor's scope default instead.
  assert.equal(workingLocationId(3, { locationId: 1 }, locations, [1, 2]), 1);
  assert.equal(workingLocationId(1, { locationId: null }, locations, [2]), 2);
  assert.equal(workingLocationId(99, { locationId: null }, locations, [2, 3]), 2);
});

test('working location resolution is honestly null when nothing is operable — never a sentinel', () => {
  // Location 0 is the in-transit pseudo-location, not a working location.
  // Coercing an empty operable set to it would post drawer and sale payloads
  // against a fabricated location, so the honest resolution is null even
  // when a stale pick or the session location exists.
  assert.equal(workingLocationId(null, { locationId: null }, locations, []), null);
  assert.equal(workingLocationId(1, { locationId: 1 }, locations, []), null);
  assert.equal(workingLocationId(null, { locationId: 2 }, locations, []), null);
  assert.notEqual(workingLocationId(null, { locationId: null }, locations, []), 0);
});

test('transfer destination resolution keeps a valid differing pick and never collapses onto the source', () => {
  assert.equal(transferDestinationLocationId(3, 1, locations), 3);
  assert.equal(transferDestinationLocationId(1, 1, locations), 2, 'a destination equal to the source is no lane at all');
  assert.equal(transferDestinationLocationId(99, 2, locations), 1, 'unknown destinations fall back to the first real differing location');
  assert.equal(transferDestinationLocationId(null, null, locations), null, 'without a source there is no lane');
  assert.equal(transferDestinationLocationId(2, null, locations), null);
  assert.equal(transferDestinationLocationId(null, 1, [{ id: 1, name: 'utama' }]), null, 'single-location store has no lane');
  // The in-transit pseudo-location is never a transfer lane endpoint pick.
  const withTransit: LocationRow[] = [{ id: 0, name: 'dalam perjalanan' }, ...locations];
  assert.equal(transferDestinationLocationId(0, 1, withTransit), 2);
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
