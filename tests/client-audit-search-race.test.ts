import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createAuditSearchRunner,
  reconcileAuditSelection,
  type AuditSearchOutcome,
} from '../src/client/screens/admin/audit-model.ts';
import type { AuditEventRow } from '../src/client/types.ts';

function auditRow(id: number): AuditEventRow {
  return {
    id,
    occurredAt: '2026-01-01T10:00:00.000Z',
    actorUserId: 'usr_owner',
    actorSessionId: 'ses_owner',
    actorDeviceId: 'dev_backoffice',
    locationId: 1,
    isRemote: false,
    action: 'auth.user.created',
    objectType: 'auth_user',
    objectId: 'usr_1',
    outcome: 'success',
    reason: null,
    beforeJson: null,
    afterJson: null,
    approvalId: null,
    correlationId: null,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function harness() {
  const requests: Array<{ query: string; control: Deferred<AuditEventRow[]> }> = [];
  const outcomes: AuditSearchOutcome[] = [];
  const loadingTransitions: boolean[] = [];
  const runner = createAuditSearchRunner({
    fetchEvents: (query) => {
      const control = deferred<AuditEventRow[]>();
      requests.push({ query, control });
      return control.promise;
    },
    applyOutcome: (outcome) => outcomes.push(outcome),
    applyLoading: (loading) => loadingTransitions.push(loading),
  });
  return { runner, requests, outcomes, loadingTransitions };
}

test('a single audit search applies its rows and settles loading exactly once', async () => {
  const { runner, requests, outcomes, loadingTransitions } = harness();
  const pending = runner.search('limit=50');
  assert.deepEqual(loadingTransitions, [true], 'loading starts with the request');
  requests[0].control.resolve([auditRow(1), auditRow(2)]);
  assert.equal(await pending, true, 'an applied search resolves true');
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].type, 'success');
  if (outcomes[0].type === 'success') assert.deepEqual(outcomes[0].rows.map((row) => row.id), [1, 2]);
  assert.deepEqual(loadingTransitions, [true, false], 'loading settles exactly once for the latest request');
});

test('a superseded audit response never overwrites events error or loading of the newest query', async () => {
  const { runner, requests, outcomes, loadingTransitions } = harness();
  // Deep-link/back-forward overlap: the operator navigates to a filtered hash
  // while the unfiltered search is still in flight.
  const first = runner.search('limit=50');
  const second = runner.search('actionPrefix=auth.&limit=50');
  // The older request completes LAST, exactly the race that used to clobber
  // the newer filter results.
  requests[1].control.resolve([auditRow(9)]);
  assert.equal(await second, true);
  requests[0].control.resolve([auditRow(1)]);
  assert.equal(await first, false, 'the superseded request reports that it was dropped');

  assert.equal(outcomes.length, 1, 'only the newest query outcome may be applied');
  assert.equal(outcomes[0].type, 'success');
  if (outcomes[0].type === 'success') assert.deepEqual(outcomes[0].rows.map((row) => row.id), [9]);
  assert.deepEqual(loadingTransitions, [true, true, false], 'the superseded completion must not re-toggle loading');
});

test('a stale failure never overwrites the error state of a newer successful search', async () => {
  const { runner, requests, outcomes } = harness();
  const failing = runner.search('action=auth.user.created');
  const succeeding = runner.search('limit=50');
  requests[1].control.resolve([auditRow(3)]);
  await succeeding;
  requests[0].control.reject(new Error('boom'));
  assert.equal(await failing, false);
  assert.equal(outcomes.length, 1, 'stale failure is dropped rather than replacing fresh results');
  assert.equal(outcomes[0].type, 'success');
});

test('the latest failing search applies its error outcome and settles loading', async () => {
  const { runner, requests, outcomes, loadingTransitions } = harness();
  const pending = runner.search('limit=50');
  requests[0].control.reject(new Error('network down'));
  assert.equal(await pending, true, 'a failure of the latest request is still the authoritative outcome');
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].type, 'failure');
  assert.deepEqual(loadingTransitions, [true, false]);
});

test('out-of-order completion across hash reset and manual reload settles deterministically on the final query', async () => {
  const { runner, requests, outcomes } = harness();
  // Reset filter fires an immediate empty-filter search while a hash-driven
  // effect search and a manual reload overlap with it.
  const reset = runner.search('');
  const hashEffect = runner.search('');
  const reload = runner.search('');
  requests[1].control.resolve([auditRow(2)]);
  await hashEffect;
  requests[0].control.resolve([auditRow(1)]);
  await reset;
  requests[2].control.resolve([auditRow(3)]);
  assert.equal(await reload, true);
  assert.equal(outcomes.length, 1, 'exactly one outcome — the final query — may settle state');
  if (outcomes[0].type === 'success') assert.deepEqual(outcomes[0].rows.map((row) => row.id), [3]);
});

test('invalidate drops every in-flight completion so an unmounted screen settles nothing', async () => {
  const { runner, requests, outcomes } = harness();
  const pending = runner.search('limit=50');
  runner.invalidate();
  requests[0].control.resolve([auditRow(1)]);
  assert.equal(await pending, false);
  assert.equal(outcomes.length, 0);
});

test('reconcileAuditSelection keeps a still-present selection and otherwise falls back deterministically', () => {
  const rows = [auditRow(5), auditRow(7)];
  assert.equal(reconcileAuditSelection(rows, 7), 7, 'a selection surviving the newest results is preserved');
  assert.equal(reconcileAuditSelection(rows, 99), 5, 'a vanished selection falls back to the first newest row');
  assert.equal(reconcileAuditSelection(rows, null), 5);
  assert.equal(reconcileAuditSelection([], 7), null);
});

test('audit screen wires the generation-guarded runner and invalidates it on unmount', () => {
  const source = readFileSync(new URL('../src/client/screens/admin/AuditScreen.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes('createAuditSearchRunner'), 'screen must use the generation-guarded runner');
  assert.ok(source.includes('reconcileAuditSelection'), 'selection reconciliation must stay inside the guarded outcome');
  assert.ok(source.includes('.invalidate()'), 'unmount or teardown must invalidate in-flight requests');
});
