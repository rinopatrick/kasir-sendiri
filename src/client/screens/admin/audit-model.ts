import type { AuditEventRow, AuditOutcome } from '../../types.ts';

export interface AuditFilterDraft {
  action: string;
  actionPrefix: string;
  actorUserId: string;
  objectType: string;
  objectId: string;
  outcome: string;
  occurredFrom: string;
  occurredTo: string;
  limit: string;
}

export const emptyAuditFilterDraft: AuditFilterDraft = Object.freeze({
  action: '',
  actionPrefix: '',
  actorUserId: '',
  objectType: '',
  objectId: '',
  outcome: '',
  occurredFrom: '',
  occurredTo: '',
  limit: '50',
});

export type AuditFilterSerialization =
  | { ok: true; query: string }
  | { ok: false; error: string };

const AUDIT_FILTER_TEXT_MAX_LENGTH = 500;
const AUDIT_FILTER_LIMIT_MAX = 200;

function normalizedFilterText(value: string, label: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (trimmed.length > AUDIT_FILTER_TEXT_MAX_LENGTH) {
    return { ok: false, error: `Filter ${label} terlalu panjang.` };
  }
  return { ok: true, value: trimmed };
}

function validDateText(value: string): boolean {
  return value !== '' && Number.isFinite(Date.parse(value));
}

/**
 * Serializes the operator-facing audit filter into the exact single-valued
 * query contract of GET /api/audit. This is input hygiene only: visibility,
 * redaction, caps, and self-audit remain server-owned. Contradictory filters
 * (exact action plus prefix, reversed dates) and invalid limit shapes are
 * rejected before any request is made.
 */
export function serializeAuditFilterDraft(draft: AuditFilterDraft): AuditFilterSerialization {
  const fields: Array<[keyof AuditFilterDraft & ('action' | 'actionPrefix' | 'actorUserId' | 'objectType' | 'objectId' | 'occurredFrom' | 'occurredTo'), string, string]> = [
    ['action', draft.action, 'action'],
    ['actionPrefix', draft.actionPrefix, 'prefix action'],
    ['actorUserId', draft.actorUserId, 'actor user'],
    ['objectType', draft.objectType, 'object type'],
    ['objectId', draft.objectId, 'object ID'],
    ['occurredFrom', draft.occurredFrom, 'tanggal awal'],
    ['occurredTo', draft.occurredTo, 'tanggal akhir'],
  ];
  const normalized = new Map<string, string>();
  for (const [key, raw, label] of fields) {
    const value = normalizedFilterText(raw, label);
    if (!value.ok) return value;
    normalized.set(key, value.value);
  }

  const action = normalized.get('action') ?? '';
  const actionPrefix = normalized.get('actionPrefix') ?? '';
  if (action !== '' && actionPrefix !== '') {
    return { ok: false, error: 'Filter action exact dan prefix action tidak dapat dipakai bersamaan.' };
  }

  const outcome = draft.outcome.trim();
  if (outcome !== '' && outcome !== 'success' && outcome !== 'denied' && outcome !== 'error') {
    return { ok: false, error: 'Outcome audit harus success, denied, atau error.' };
  }

  const occurredFrom = normalized.get('occurredFrom') ?? '';
  const occurredTo = normalized.get('occurredTo') ?? '';
  if (occurredFrom !== '' && !validDateText(occurredFrom)) return { ok: false, error: 'Tanggal awal audit tidak valid.' };
  if (occurredTo !== '' && !validDateText(occurredTo)) return { ok: false, error: 'Tanggal akhir audit tidak valid.' };
  if (occurredFrom !== '' && occurredTo !== '' && Date.parse(occurredFrom) > Date.parse(occurredTo)) {
    return { ok: false, error: 'Tanggal awal audit tidak boleh setelah tanggal akhir.' };
  }

  const limitText = draft.limit.trim();
  let limit = '';
  if (limitText !== '') {
    if (!/^\d+$/u.test(limitText)) return { ok: false, error: 'Limit audit harus berupa bilangan bulat positif maksimal 200.' };
    const parsed = Number(limitText);
    if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > AUDIT_FILTER_LIMIT_MAX) {
      return { ok: false, error: 'Limit audit harus berupa bilangan bulat positif maksimal 200.' };
    }
    limit = String(parsed);
  }

  const params = new URLSearchParams();
  const appendIfPresent = (key: string, value: string): void => {
    if (value !== '') params.append(key, value);
  };
  appendIfPresent('action', action);
  appendIfPresent('actionPrefix', actionPrefix);
  appendIfPresent('actorUserId', normalized.get('actorUserId') ?? '');
  appendIfPresent('objectType', normalized.get('objectType') ?? '');
  appendIfPresent('objectId', normalized.get('objectId') ?? '');
  appendIfPresent('outcome', outcome);
  appendIfPresent('occurredFrom', occurredFrom);
  appendIfPresent('occurredTo', occurredTo);
  appendIfPresent('limit', limit);
  return { ok: true, query: params.toString() };
}

/** Reads exact supported prefill keys from a hash-route query; unknown keys are ignored rather than becoming a second filter contract. */
export function auditFilterDraftFromSearch(search: string): AuditFilterDraft {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return {
    action: params.get('action') ?? '',
    actionPrefix: params.get('actionPrefix') ?? '',
    actorUserId: params.get('actorUserId') ?? '',
    objectType: params.get('objectType') ?? '',
    objectId: params.get('objectId') ?? '',
    outcome: params.get('outcome') ?? '',
    occurredFrom: params.get('occurredFrom') ?? '',
    occurredTo: params.get('occurredTo') ?? '',
    limit: params.get('limit') ?? '50',
  };
}

// ---------------------------------------------------------------------------
// Redacted payload presentation
// ---------------------------------------------------------------------------

const SECRET_KEY_PARTS = ['password', 'pin', 'token', 'secret', 'session', 'csrf', 'code', 'verifier', 'authorization', 'cookie'] as const;
const REDACTED = '[redacted]';

function secretLookingKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SECRET_KEY_PARTS.some((part) => lower.includes(part));
}

function redactForDisplay(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => redactForDisplay(entry));
  if (typeof value === 'object' && value !== null) {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      Object.defineProperty(output, key, {
        value: secretLookingKey(key) ? REDACTED : redactForDisplay(entry),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return output;
  }
  return value;
}

export interface AuditPayloadViewModel {
  state: 'empty' | 'valid' | 'invalid';
  text: string | null;
  error: string | null;
}

/**
 * Displays only parsed, recursively redacted audit payload JSON. The server is
 * the redaction authority, but the viewer fails closed as a second boundary:
 * malformed JSON is never echoed raw, and any secret-looking key that somehow
 * survives upstream is redacted again before rendering.
 */
export function auditPayloadViewModel(json: string | null): AuditPayloadViewModel {
  if (json === null) return { state: 'empty', text: null, error: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    return { state: 'invalid', text: null, error: 'Payload audit tidak dapat ditampilkan karena JSON tersimpan tidak valid.' };
  }
  try {
    return { state: 'valid', text: JSON.stringify(redactForDisplay(parsed), null, 2), error: null };
  } catch {
    return { state: 'invalid', text: null, error: 'Payload audit tidak dapat ditampilkan dengan aman.' };
  }
}

export interface AuditObjectDrillTarget {
  href: string;
  label: string;
  requiredPermission: string;
}

function auditHistoryTarget(objectType: string, objectId: string): AuditObjectDrillTarget {
  return {
    href: `#/audit?objectType=${encodeURIComponent(objectType)}&objectId=${encodeURIComponent(objectId)}`,
    label: 'Filter audit objek ini',
    requiredPermission: 'audit.read',
  };
}

/**
 * Chooses the most useful existing surface for a recognized audit object.
 * Approval objects deep-link to the approval detail focus route. Objects with
 * a real administration/operations module link there; objects without a detail
 * module drill into a filtered audit history for that exact object rather
 * than becoming dead text.
 */
export function auditObjectDrillTarget(
  event: Pick<AuditEventRow, 'objectType' | 'objectId' | 'approvalId'>,
): AuditObjectDrillTarget | null {
  const approvalId = event.objectType === 'approval' && event.objectId !== null && event.objectId !== ''
    ? event.objectId
    : event.approvalId;
  if (approvalId !== null && approvalId !== '') {
    return {
      href: `#/approvals?focus=${encodeURIComponent(approvalId)}`,
      label: `Buka approval ${approvalId}`,
      requiredPermission: 'approval.read',
    };
  }
  if (event.objectType === null || event.objectType === '' || event.objectId === null || event.objectId === '') return null;

  const moduleTargets: Record<string, Omit<AuditObjectDrillTarget, 'href'> & { href: string }> = {
    auth_user: { href: '#/admin/users', label: 'Buka modul pengguna', requiredPermission: 'auth.user.read' },
    auth_role: { href: '#/admin/roles', label: 'Buka modul peran', requiredPermission: 'auth.role.read' },
    auth_policy_rule: { href: '#/admin/policies', label: 'Buka modul kebijakan', requiredPermission: 'auth.policy.read' },
    auth_device: { href: '#/admin/devices', label: 'Buka modul perangkat', requiredPermission: 'auth.device.read' },
    auth_device_enrollment: { href: '#/admin/devices', label: 'Buka modul perangkat', requiredPermission: 'auth.device.read' },
    inventory_item: { href: '#/stok', label: 'Buka modul stok', requiredPermission: 'inventory.stock.read' },
  };
  return moduleTargets[event.objectType] ?? auditHistoryTarget(event.objectType, event.objectId);
}

export function auditOutcomeLabel(outcome: AuditOutcome): string {
  if (outcome === 'success') return 'sukses';
  if (outcome === 'denied') return 'ditolak';
  return 'error';
}
