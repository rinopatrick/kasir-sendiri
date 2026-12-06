import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addExactLocationId,
  locationIdsOutsideActorScope,
  offeredLocationScopeIds,
  parseExactLocationIdEntry,
} from '../src/client/screens/admin/admin-model.ts';
import type { LocationRow } from '../src/client/types.ts';

const catalog: LocationRow[] = [
  { id: 0, name: 'dalam perjalanan' },
  { id: 1, name: 'utama' },
  { id: 2, name: 'cabang' },
  { id: 3, name: 'gudang' },
];

test('all-scope actors are offered the physical catalog as convenience options, never the in-transit pseudo-location', () => {
  const actor = { locationScopeMode: 'all' as const, locationScopeIds: [] };
  assert.deepEqual(offeredLocationScopeIds(actor, catalog), [1, 2, 3]);
});

test('all-scope actors without a lawful bootstrap catalog get an honestly empty offer list rather than a fabricated one', () => {
  // Identity-only administrators deliberately receive no bootstrap locations.
  // The empty offer list is not a dead end: exact numeric ID entry remains
  // available because the server imposes no scope ceiling on all-scope actors.
  const actor = { locationScopeMode: 'all' as const, locationScopeIds: [] };
  assert.deepEqual(offeredLocationScopeIds(actor, []), []);
});

test('selected-scope actors are offered exactly their authoritative session scope even when the catalog is unavailable', () => {
  // The actor scope in the /api/auth/me payload is bootstrap-independent
  // authoritative data, so least-privilege assignment never depends on the
  // operational catalog for selected-scope actors.
  const actor = { locationScopeMode: 'selected' as const, locationScopeIds: [3, 1, 1] };
  assert.deepEqual(offeredLocationScopeIds(actor, []), [1, 3]);
  assert.deepEqual(offeredLocationScopeIds(actor, catalog), [1, 3]);
  assert.deepEqual(offeredLocationScopeIds({ locationScopeMode: 'selected', locationScopeIds: [] }, catalog), []);
});

test('all-scope actors never treat target-user locations as outside their scope because the server imposes no ceiling', () => {
  // Regression guard: deriving "outside scope" from the bootstrap catalog
  // falsely locked the editor for identity-only administrators, making
  // least-privilege scope assignment impossible without bootstrap.read.
  const actor = { locationScopeMode: 'all' as const, locationScopeIds: [] };
  assert.deepEqual(locationIdsOutsideActorScope(actor, [1, 2, 99]), []);
  assert.deepEqual(locationIdsOutsideActorScope(actor, []), []);
});

test('selected-scope actors treat exactly the locations beyond their own scope as outside scope', () => {
  const actor = { locationScopeMode: 'selected' as const, locationScopeIds: [1, 2] };
  assert.deepEqual(locationIdsOutsideActorScope(actor, [1, 2]), []);
  assert.deepEqual(locationIdsOutsideActorScope(actor, [1, 3, 2, 4]), [3, 4]);
});

test('exact location id entry accepts positive safe integers and rejects every other shape before any server call', () => {
  assert.deepEqual(parseExactLocationIdEntry(' 7 '), { ok: true, value: 7 });
  assert.equal(parseExactLocationIdEntry('').ok, false);
  assert.equal(parseExactLocationIdEntry('   ').ok, false);
  assert.equal(parseExactLocationIdEntry('abc').ok, false);
  assert.equal(parseExactLocationIdEntry('0').ok, false, 'the in-transit pseudo-location is never a user scope location');
  assert.equal(parseExactLocationIdEntry('-2').ok, false);
  assert.equal(parseExactLocationIdEntry('1.5').ok, false);
  assert.equal(parseExactLocationIdEntry('1e3').ok, false);
  assert.equal(parseExactLocationIdEntry(String(Number.MAX_SAFE_INTEGER + 1)).ok, false);
});

test('exact location id merge is unique sorted and idempotent for already-selected ids', () => {
  assert.deepEqual(addExactLocationId([1, 3], 2), [1, 2, 3]);
  assert.deepEqual(addExactLocationId([1, 3], 3), [1, 3], 're-adding a selected id is a no-op rather than a duplicate');
  assert.deepEqual(addExactLocationId([], 5), [5]);
});

test('create-user and access-editor forms use the shared exact-ID capable location scope control', () => {
  const createForm = readFileSync(new URL('../src/client/screens/admin/CreateUserForm.tsx', import.meta.url), 'utf8');
  const accessEditor = readFileSync(new URL('../src/client/screens/admin/UserAccessEditor.tsx', import.meta.url), 'utf8');
  const control = readFileSync(new URL('../src/client/screens/admin/AdminLocationControl.tsx', import.meta.url), 'utf8');
  assert.ok(createForm.includes('LocationScopeMultiSelect'), 'create form must render the exact-ID capable multi-select');
  assert.ok(accessEditor.includes('LocationScopeMultiSelect'), 'access editor must render the exact-ID capable multi-select');
  assert.ok(control.includes('export function LocationScopeMultiSelect'));
  assert.ok(control.includes('inputMode="numeric"'), 'exact ID entry must be a numeric input like the policy/device fallback');
  // The exact-ID input lives inside the outer create/edit form. An unhandled
  // Enter key would submit that form while the typed-but-unadded id is still
  // sitting in the entry box — effectively dropping it. Enter must mean
  // "add this id", never implicit form submission.
  assert.ok(control.includes('onKeyDown'), 'exact ID entry must intercept Enter instead of letting it submit the outer form');
});

test('access editor outside-scope locking derives from the actor ceiling rather than catalog-derived options', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/UserAccessEditor.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('locationIdsOutsideActorScope'), 'editor must use the authoritative ceiling comparison');
  assert.equal(
    source.includes('outsideActorScope.map'),
    true,
    'locked-editor explanation must still name the exact outside-scope ids',
  );
});

test('users screen still passes pre-labeled offered options and the raw catalog for exact-chip labels', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/UsersScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('offeredLocationScopeIds'), 'offered options must use the honest convenience-option model');
  assert.ok(source.includes('offeredLocationScopeIds(me, locations)'));
  const createForm = readFileSync(new URL('../src/client/screens/admin/CreateUserForm.tsx', import.meta.url), 'utf8');
  assert.ok(!createForm.includes('Tidak ada lokasi dalam scope akun Anda yang dapat ditawarkan.'),
    'the dead-end message must not gate the whole form anymore');
  // The shared control may still say it — but only inside the branch where a
  // selected-scope actor genuinely has nothing to offer, never where exact
  // ID entry is available.
  const controlSource = readFileSync(new URL('../src/client/screens/admin/AdminLocationControl.tsx', import.meta.url), 'utf8');
  assert.ok(controlSource.includes('Tidak ada lokasi dalam scope akun Anda yang dapat ditawarkan'),
    'an honestly empty selected-scope offer list keeps its accurate explanation');
});

test('create-user form does not hard-code a false password-length contract and relies on server validation honestly', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/CreateUserForm.tsx', import.meta.url), 'utf8');
  // The server password policy is owner-configurable down to 10 characters
  // (auth_config password.minLength, range 10..128). A hard-coded minLength=12
  // would block lawful passwords whenever the owner lowers the floor, and no
  // lawful client-readable source exists for a plain user administrator, so
  // the form must rely on server validation with honest copy instead.
  assert.equal(source.includes('minLength={12}'), false, 'hard-coded 12 is a false contract once the owner configures 10 or 11');
  assert.equal(/minLength=\{\d+\}/u.test(source), false, 'no hard-coded numeric password floor may be duplicated client-side');
  assert.ok(source.includes('policy server'), 'copy must keep pointing at the server policy as the authority');
});
