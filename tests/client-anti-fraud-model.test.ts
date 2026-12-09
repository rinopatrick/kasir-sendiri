import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ApiError } from '../src/client/types.ts';

function mockFetchSequence(responses: Array<{ body: unknown; status?: number }>): Array<{ path: string; init?: RequestInit }> {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (path: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ path: String(path), init });
    const next = responses.shift() ?? { body: {}, status: 200 };
    return { ok: (next.status ?? 200) < 400, status: next.status ?? 200, json: async () => next.body } as Response;
  }) as typeof fetch;
  return calls;
}

test('fraud API client uses contract routes, exact query filters, keyset cursor, and CSRF mutations', async () => {
  const originalFetch = globalThis.fetch;
  const calls = mockFetchSequence([
    { body: { items: [], nextCursor: null } },
    { body: { id: 7 } },
    { body: { date: '2026-01-02' } },
    { body: { state: 'healthy' } },
    { body: { scanRunId: 3 } },
    { body: { reviewId: 9 } },
    { body: { versions: [] } },
    { body: { policyVersionId: 4 } },
    { body: { activePolicyVersionId: 4 } },
  ]);
  try {
    const api = await import('../src/client/fraud-api.ts');
    await api.listFraudFindings({ severity: 'critical', actorUserId: 'u-1', locationId: 2, deviceId: 'dev-1', sourceType: 'sale_document', date: '2026-01-02', cursor: 'cursor-1', limit: 50 });
    await api.getFraudFinding(7);
    await api.getFraudDigest('2026-01-02');
    await api.getFraudHealth();
    await api.runManualFraudScan({}, 'csrf-token');
    await api.addFraudFindingReview(7, { disposition: 'investigating', reason: 'Memeriksa bukti sumber.', expectedPreviousReviewId: null }, 'csrf-token');
    await api.getFraudPolicy();
    await api.createFraudPolicyVersion({ input: { rules: [] }, reason: 'Preview policy' }, 'csrf-token');
    await api.activateFraudPolicyVersion(4, 'owner-decision-2026-01', 'csrf-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(calls.map((call) => [call.init?.method ?? 'GET', call.path]), [
    ['GET', '/api/fraud/findings?severity=critical&actorUserId=u-1&locationId=2&deviceId=dev-1&sourceType=sale_document&date=2026-01-02&cursor=cursor-1&limit=50'],
    ['GET', '/api/fraud/findings/7'],
    ['GET', '/api/fraud/digest?date=2026-01-02'],
    ['GET', '/api/fraud/health'],
    ['POST', '/api/fraud/scans'],
    ['POST', '/api/fraud/findings/7/reviews'],
    ['GET', '/api/fraud/policy'],
    ['POST', '/api/fraud/policy-versions'],
    ['POST', '/api/fraud/policy-versions/4/activate'],
  ]);
  for (const mutation of calls.filter((call) => call.init?.method === 'POST')) {
    assert.equal((mutation.init?.headers as Record<string, string>)['x-csrf-token'], 'csrf-token');
  }
  const reviewBody = JSON.parse(String(calls[5].init?.body)) as Record<string, unknown>;
  assert.deepEqual(reviewBody, { disposition: 'investigating', reason: 'Memeriksa bukti sumber.', expectedPreviousReviewId: null });
});

test('exact fraud values preserve money minor strings and never float-format exact evidence', async () => {
  const { fraudExactValueLabel } = await import('../src/client/screens/admin/fraud-model.ts');
  assert.equal(fraudExactValueLabel('money_minor', '123456'), 'Rp1.234,56');
  assert.equal(fraudExactValueLabel('money_minor', '-1200'), '-Rp12');
  assert.equal(fraudExactValueLabel('quantity', '1.250000'), '1.250000');
  assert.equal(fraudExactValueLabel('percent', '12.5000'), '12.5000%');
  assert.equal(fraudExactValueLabel('count', '0003'), '0003');
});

test('finding grouping and digest copy never describe partial coverage as a clean zero state', async () => {
  const model = await import('../src/client/screens/admin/fraud-model.ts');
  const groups = model.groupFraudFindings([
    { id: 1, ruleId: 'af01.cash_variance', severity: 'warning', coverage: 'complete', firstObservedAt: '2026-01-02T10:00:00.000Z' },
    { id: 2, ruleId: 'af01.cash_variance', severity: 'critical', coverage: 'partial', firstObservedAt: '2026-01-02T11:00:00.000Z' },
    { id: 3, ruleId: 'af04.security_change', severity: 'critical', coverage: 'complete', firstObservedAt: '2026-01-03T09:00:00.000Z' },
  ]);
  assert.deepEqual(groups.map((group) => [group.day, group.severity, group.ruleId, group.items.map((item) => item.id)]), [
    ['2026-01-03', 'critical', 'af04.security_change', [3]],
    ['2026-01-02', 'critical', 'af01.cash_variance', [2]],
    ['2026-01-02', 'warning', 'af01.cash_variance', [1]],
  ]);
  assert.equal(model.digestZeroStateCopy({ completeness: 'incomplete', coverage: 'partial', totals: { findings: 0, warning: 0, critical: 0 } }), null);
  assert.match(model.digestCoverageCopy({ completeness: 'incomplete', coverage: 'partial', totals: { findings: 0, warning: 0, critical: 0 } }), /belum lengkap|partial/i);
  assert.equal(model.digestZeroStateCopy({ completeness: 'complete', coverage: 'complete', totals: { findings: 0, warning: 0, critical: 0 } }), 'Cakupan scan lengkap; tidak ada temuan pada hari digest ini.');
});

test('detail view model is redaction-aware, immutable, and explains detective rather than proof status', async () => {
  const model = await import('../src/client/screens/admin/fraud-model.ts');
  const detail = model.fraudFindingDetailViewModel({
    id: 7,
    ruleId: 'af02.margin_pattern',
    ruleVersion: 2,
    severity: 'critical',
    coverage: 'partial',
    coverageReason: 'HPP snapshot missing',
    scopeLocationId: 2,
    scopeActorUserId: 'user-with-a-very-long-identifier',
    scopeDeviceId: 'device-with-a-very-long-identifier',
    windowStart: '2026-01-02T00:00:00.000Z',
    windowEnd: '2026-01-03T00:00:00.000Z',
    observedValue: '123456',
    observedKind: 'money_minor',
    thresholdValue: '100000',
    thresholdKind: 'money_minor',
    firstObservedAt: '2026-01-02T10:00:00.000Z',
    detectedAt: '2026-01-03T00:01:00.000Z',
    generationId: 'gen-1',
    policyVersion: 3,
    sources: [
      { sourceType: 'sale_document', sourceId: 'SALE-1', sourceGeneration: 'gen-1', sourceRole: 'primary', access: 'allowed' },
      { sourceType: 'inventory_movement', sourceId: '91', sourceGeneration: 'gen-1', sourceRole: 'cost evidence', access: 'redacted', redactionReason: 'inventory.cost.read required' },
    ],
    reviews: [{ id: 5, previousReviewId: null, disposition: 'acknowledged', reason: 'Mulai dicek', reviewerUserId: 'owner-1', reviewedAt: '2026-01-03T01:00:00.000Z' }],
    auditTimeline: [{ id: 10, occurredAt: '2026-01-03T01:00:00.000Z', action: 'fraud.review', outcome: 'success' }],
  }, { canReadCost: false, canReadAudit: false, canReadApprovals: true });
  assert.equal(detail.observedLabel, 'Rp1.234,56');
  assert.equal(detail.thresholdLabel, 'Rp1.000');
  assert.equal(detail.costEvidenceState, 'redacted');
  assert.match(model.FRAUD_DETECTIVE_COPY, /sinyal detektif/i);
  assert.match(detail.immutabilityCopy, /tidak dapat diedit atau dihapus/i);
  assert.equal(detail.sources[1].state, 'redacted');
  assert.equal(detail.auditAccessState, 'unavailable');
});

test('review submission validates disposition, reason length, CAS token, and preserves actionable server states', async () => {
  const model = await import('../src/client/screens/admin/fraud-model.ts');
  assert.deepEqual(model.fraudReviewSubmission({ disposition: 'open', reason: 'alasan', expectedPreviousReviewId: null }), { ok: false, error: 'Pilih disposisi review yang valid.' });
  assert.deepEqual(model.fraudReviewSubmission({ disposition: 'acknowledged', reason: '   ', expectedPreviousReviewId: null }), { ok: false, error: 'Alasan review wajib diisi.' });
  assert.equal(model.fraudReviewSubmission({ disposition: 'acknowledged', reason: 'x'.repeat(501), expectedPreviousReviewId: null }).ok, false);
  const valid = model.fraudReviewSubmission({ disposition: 'escalated', reason: '  Eskalasi ke owner lain.  ', expectedPreviousReviewId: 8 });
  assert.deepEqual(valid, { ok: true, body: { disposition: 'escalated', reason: 'Eskalasi ke owner lain.', expectedPreviousReviewId: 8 } });
  assert.match(model.fraudReviewErrorCopy(new ApiError('stale review CAS', 409, 'conflict')), /reviewer lain|terbaru/i);
  assert.match(model.fraudReviewErrorCopy(new ApiError('denied', 403, 'forbidden')), /hak akses|server menolak/i);
  assert.match(model.fraudReviewErrorCopy(new ApiError('self explanation', 422, 'validation')), /server menolak|validasi/i);
});

test('policy activation input requires explicit owner decision reference without hiding server denial', async () => {
  const model = await import('../src/client/screens/admin/fraud-model.ts');
  assert.deepEqual(model.fraudPolicyActivationSubmission('  '), { ok: false, error: 'Referensi keputusan owner wajib diisi.' });
  assert.deepEqual(model.fraudPolicyActivationSubmission(' owner-minute-2026-01 '), { ok: true, ownerDecisionRef: 'owner-minute-2026-01' });
  assert.match(model.fraudPolicyErrorCopy(new ApiError('denied', 403, 'forbidden')), /server menolak|hak akses/i);
});

function readClientSource(relativePath: string): string {
  return readFileSync(new URL(`../src/client/${relativePath}`, import.meta.url), 'utf8');
}


test('finding filter serialization constrains text, date, location, and exact deep-link prefill keys', async () => {
  const model = await import('../src/client/screens/admin/fraud-model.ts');
  const valid = model.serializeFraudFindingFilterDraft({
    severity: 'critical', ruleId: 'af01.cash_variance', actorUserId: 'u-1', locationId: '2', deviceId: 'd-1', sourceType: 'sale_document', sourceId: 'S-1', date: '2026-01-02',
  });
  assert.deepEqual(valid, { ok: true, filter: { severity: 'critical', ruleId: 'af01.cash_variance', actorUserId: 'u-1', locationId: 2, deviceId: 'd-1', sourceType: 'sale_document', sourceId: 'S-1', date: '2026-01-02' } });
  assert.equal(model.serializeFraudFindingFilterDraft({ ...model.emptyFraudFindingFilterDraft, date: '02/01/2026' }).ok, false);
  assert.equal(model.serializeFraudFindingFilterDraft({ ...model.emptyFraudFindingFilterDraft, locationId: 'abc' }).ok, false);
  const prefill = model.fraudFilterDraftFromSearch('severity=critical&actorUserId=u-9&locationId=3&deviceId=d-9&sourceType=audit_event&date=2026-01-03&ruleId=af04.sensitive_change');
  assert.equal(prefill.actorUserId, 'u-9');
  assert.equal(prefill.ruleId, 'af04.sensitive_change');
});

test('fraud module is permission gated for fraud.read and never appears for cashier/admin without the key', async () => {
  const { visibleModuleHrefs } = await import('../src/client/auth.ts');
  const me = (permissions: string[]): import('../src/client/types.ts').AuthMe => ({
    userId: 'u', username: 'u', displayName: 'U', mustChangePassword: false, roles: [], permissions,
    deviceId: 'd', deviceType: 'backoffice', locationId: null, locationScopeMode: 'all', locationScopeIds: [], isRemote: false, csrfToken: 'csrf',
  });
  assert.ok(visibleModuleHrefs(me(['fraud.read'])).includes('#/admin/fraud'));
  assert.ok(!visibleModuleHrefs(me(['audit.read', 'accounting.journal.read'])).includes('#/admin/fraud'));
  assert.ok(!visibleModuleHrefs(me([])).includes('#/admin/fraud'));
  const authSource = readClientSource('auth.ts');
  assert.match(authSource, /label: 'Investigasi'/);
  assert.match(authSource, /fraud\.read/);
  const appSource = readClientSource('App.tsx');
  assert.match(appSource, /FraudScreen/);
  assert.match(appSource, /activeRoute === '#\/admin\/fraud'/);
});

test('fraud screen preserves detective/immutable copy, permission-driven review workflow, safe rendering, polling, and keyset pagination', () => {
  const screen = readClientSource('screens/admin/FraudScreen.tsx');
  assert.match(screen, /sinyal detektif/i);
  assert.match(screen, /bukan bukti final/i);
  assert.match(screen, /append-only/i);
  assert.match(screen, /fraud\.review/);
  assert.match(screen, /inventory\.cost\.read/);
  assert.match(screen, /audit\.read/);
  assert.match(screen, /60000/);
  assert.match(screen, /nextCursor/);
  assert.match(screen, /Kursor berikutnya|Berikutnya/);
  assert.match(screen, /digestZeroStateCopy/);
  assert.match(screen, /draft alasan tidak dihapus|Draft alasan tidak dihapus/);
  assert.match(screen, /role="alert"/);
  assert.match(screen, /role="status"/);
  assert.doesNotMatch(screen, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(screen, /Hapus review|Edit review|delete review|edit review/i);
});

test('fraud screen styles are dense, responsive, contrast-safe, and wrap long actor device rule and source identifiers', () => {
  const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  for (const selector of ['.fraud-critical-badge', '.fraud-filter-form', '.fraud-evidence-list', '.fraud-review-timeline', '.fraud-digest-grid']) {
    assert.ok(css.includes(selector), selector);
  }
  assert.match(css, /overflow-wrap\s*:\s*anywhere/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*\.fraud-layout/);
  assert.doesNotMatch(css, /\.fraud-[^{]+\{[^}]*(linear-gradient|box-shadow|border-radius:\s*(?:1[6-9]|[2-9][0-9])px)/);
});
