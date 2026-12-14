import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { visibleModuleHrefs } from '../src/client/auth.ts';
import {
  bucketSummaryRows,
  followupDraftError,
  reminderCapabilities,
  reminderDigestState,
  reminderLocationId,
  type ReminderDigest,
} from '../src/client/screens/piutang-model.ts';
import type { AuthMe, LocationRow } from '../src/client/types.ts';

import { fetchReminderConfig, fetchReminderDigest, fetchReminderRecipients, postFollowUp, postRecipient, postRecipientRevoke, postReminderRun, postSnooze, updateReminderConfig } from '../src/client/piutang-api.ts';
import { rupiahExactMinor } from '../src/client/format.ts';

function jsonResponse(status: number, payload: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => payload } as Response;
}

const calls: string[] = [];
function installFetch(handler: (path: string, init?: RequestInit) => Response): void {
  calls.length = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push(String(input));
    return handler(String(input), init);
  }) as typeof fetch;
}


const base: AuthMe = {
  userId: 'u', username: 'u', displayName: 'u', mustChangePassword: false,
  roles: [], permissions: [], deviceId: 'd', deviceType: 'backoffice', locationId: null,
  locationScopeMode: 'all', locationScopeIds: [], isRemote: false, csrfToken: 'csrf',
};

const locations: LocationRow[] = [{ id: 1, name: 'utama' }, { id: 2, name: 'cabang' }];

function digest(overrides: Partial<ReminderDigest> = {}): ReminderDigest {
  return {
    sourceStatus: 'available',
    businessDate: '2026-12-06',
    generatedAt: '2026-12-06T00:00:00.000Z',
    timezone: 'Asia/Jakarta',
    buckets: {
      h7: { count: 1, amountMinor: '1200000000' },
      h1: { count: 0, amountMinor: '0' },
      due_today: { count: 2, amountMinor: '300000000' },
      overdue: { count: 1, amountMinor: '980000000' },
    },
    totalCount: 4,
    totalAmountMinor: '2480000000',
    items: [],
    priorityCustomers: [],
    ...overrides,
  };
}

test('piutang module appears for view permission and not for unrelated write permissions', () => {
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['piutang.reminder.view'] }), ['#/piutang']);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['piutang.reminder.configure'] }), []);
  assert.deepEqual(visibleModuleHrefs({ ...base, permissions: ['piutang.followup.create'] }), []);
});

test('reminder capabilities keep read, configuration, recipient administration, and follow-up separate', () => {
  assert.deepEqual(reminderCapabilities({ ...base, permissions: ['piutang.reminder.view'] }), {
    canView: true, canConfigure: false, canManageRecipients: false, canFollowUp: false,
  });
  assert.deepEqual(reminderCapabilities({ ...base, permissions: [
    'piutang.reminder.view', 'piutang.reminder.configure', 'piutang.reminder.manage_recipients', 'piutang.followup.create',
  ] }), { canView: true, canConfigure: true, canManageRecipients: true, canFollowUp: true });
});

test('reminder location resolution uses operable bootstrap scope and never invents a forbidden location', () => {
  assert.equal(reminderLocationId(null, { ...base, locationId: 2 }, locations, [1, 2]), 2);
  assert.equal(reminderLocationId(2, { ...base, locationId: null }, locations, [1, 2]), 2);
  assert.equal(reminderLocationId(2, { ...base, locationId: null }, locations, [1]), 1);
  assert.equal(reminderLocationId(null, { ...base, locationId: null }, locations, []), null);
});

test('digest state distinguishes missing receivables source, empty scope, and real data', () => {
  assert.equal(reminderDigestState(digest({ sourceStatus: 'unavailable' })), 'source-unavailable');
  assert.equal(reminderDigestState(digest({ totalCount: 0 })), 'empty');
  assert.equal(reminderDigestState(digest()), 'data');
});

test('bucket summary rows use owner-facing Indonesian labels in reminder order', () => {
  assert.deepEqual(bucketSummaryRows(digest()), [
    { key: 'h7', label: 'H-7', count: 1, amountMinor: '1200000000' },
    { key: 'h1', label: 'H-1', count: 0, amountMinor: '0' },
    { key: 'due_today', label: 'Jatuh tempo hari ini', count: 2, amountMinor: '300000000' },
    { key: 'overdue', label: 'Overdue', count: 1, amountMinor: '980000000' },
  ]);
});

test('piutang exact minor display formats sen and large integers presentation-only', () => {
  assert.equal(rupiahExactMinor('123456789'), 'Rp1.234.567,89');
  assert.equal(rupiahExactMinor('5555'), 'Rp55,55');
  assert.equal(rupiahExactMinor('980000000'), 'Rp9.800.000');
});

test('follow-up draft validation requires invoice outcome and promise date only for promise_to_pay', () => {
  assert.equal(followupDraftError({ invoiceId: '', outcome: 'contacted', promiseDate: '', note: '' }), 'Pilih invoice piutang dulu.');
  assert.equal(followupDraftError({ invoiceId: 'INV-1', outcome: 'promise_to_pay', promiseDate: '', note: '' }), 'Tanggal janji bayar wajib diisi.');
  assert.equal(followupDraftError({ invoiceId: 'INV-1', outcome: 'promise_to_pay', promiseDate: '2026-12-10', note: '' }), null);
  assert.equal(followupDraftError({ invoiceId: 'INV-1', outcome: 'contacted', promiseDate: '', note: 'sudah ditelepon' }), null);
});


test('piutang API client uses exact additive endpoints and CSRF for mutations', async () => {
  installFetch(() => jsonResponse(200, {}));
  await fetchReminderDigest(2);
  await fetchReminderConfig();
  await fetchReminderRecipients();
  assert.deepEqual(calls, [
    '/api/piutang/reminders/digest?locationId=2',
    '/api/piutang/reminders/config',
    '/api/piutang/reminders/recipients',
  ]);
  await updateReminderConfig({ timezone: 'Asia/Jakarta', sendTime: '07:00', h7Enabled: true, h1Enabled: true, dueTodayEnabled: true, overdueEnabled: true, privacyMode: 'ringkas' }, 'csrf');
  await postRecipient({ displayName: 'Owner', channel: 'telegram', privacyMode: 'inherit', scopeMode: 'all', locationIds: [], telegramChatId: '1' }, 'csrf');
  await postRecipientRevoke('recipient-1', 'csrf');
  await postReminderRun('csrf');
  await postSnooze({ targetType: 'invoice', targetId: 'INV-1', locationId: 1, snoozedUntil: '2026-12-08', reason: 'x' }, 'csrf');
  await postFollowUp({ invoiceId: 'INV-1', locationId: 1, outcome: 'contacted', note: 'x' }, 'csrf');
  assert.deepEqual(calls.slice(3), [
    '/api/piutang/reminders/config',
    '/api/piutang/reminders/recipients',
    '/api/piutang/reminders/recipients/recipient-1/revoke',
    '/api/piutang/reminders/run',
    '/api/piutang/reminders/snoozes',
    '/api/piutang/followups',
  ]);
});

test('piutang screen wiring keeps module additive, labeled, and honest about the missing receivables source', () => {
  const app = String(readFileSync(new URL('../src/client/App.tsx', import.meta.url), 'utf8'));
  const screen = String(readFileSync(new URL('../src/client/screens/PiutangScreen.tsx', import.meta.url), 'utf8'));
  assert.ok(app.includes("import { PiutangScreen } from './screens/PiutangScreen';"));
  assert.ok(app.includes("activeRoute === '#/piutang' && <PiutangScreen"));
  assert.match(screen, /aria-labelledby="followup-title"/);
  assert.ok(screen.includes('rupiahAccountingMinor(item.outstandingAmountMinor)'));
  assert.equal(screen.includes('rupiah(item.outstandingAmount)'), false);
  assert.equal(screen.includes('rupiahExactMinor(item.outstandingAmountMinor)'), false, 'piutang is backoffice/accounting and must not hide trailing ,00');
  assert.match(screen, /aria-labelledby="snooze-title"/);
  assert.match(screen, /aria-labelledby="reminder-config-title"/);
  assert.match(screen, /aria-labelledby="recipient-title"/);
  assert.match(screen, /Sumber piutang belum tersedia/);
  assert.match(screen, /role="alert"/);
  assert.match(screen, /role="status"/);
  assert.doesNotMatch(screen, /Lorem|lorem|hero|gradient|shadow-lg|rounded-/);
  assert.match(screen, /recipients\.length > 0 && <TableScrollRegion label="Recipient pengingat piutang">/, 'empty recipient state must not render a header-only table');
  assert.match(screen, /postRecipientRevoke\(recipient\.id, me\.csrfToken\)/, 'recipient revoke action must use the typed API client');
  assert.match(screen, /Konfirmasi cabut/, 'recipient revoke must be an explicit two-step destructive action');
  assert.match(screen, /postReminderRun\(me\.csrfToken\)/, 'manual run must use the typed API client');
  assert.match(screen, /Konfirmasi kirim sekarang/, 'manual run must be explicit because it can send real Telegram messages');
  assert.match(screen, /mengirim Telegram nyata/, 'manual run copy must disclose the external side effect');
  assert.doesNotMatch(screen, /value="in_app"/, 'in-app recipient rows have no delivery semantics in V1 and must not be offered as a fake channel');
  assert.match(screen, /belum membuat atau mengubah Windows Task Scheduler/, 'send-time config must disclose that scheduler installation is deferred');
  const styles = String(readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8'));
  assert.match(styles, /\.piutang-panel \.admin-form input, \.piutang-panel \.admin-form select\{width:100%\}/, 'piutang inputs must fill their allocated form label width');
});
