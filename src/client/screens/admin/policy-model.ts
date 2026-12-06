import type { AdminPolicy, AdminPolicySubjectType } from '../../types.ts';

const POLICY_ACTION_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/u;
const INTEGER_TEXT_PATTERN = /^-?\d+$/u;
const MAX_POLICY_LIMIT_DIGITS = 30;
const MAX_POLICY_PRIORITY = 1_000_000;

export type IntegerMinorNormalization =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Normalizes a decimal integer string without ever passing through Number.
 * Minor units are exact quantities: accepting decimal/exponent notation here
 * would silently invent a rounding policy the server does not have. The digit
 * cap mirrors the server contract; BigInt conversion canonicalizes leading
 * zeros while preserving every significant digit exactly.
 */
export function normalizeIntegerMinorText(raw: string): IntegerMinorNormalization {
  const trimmed = raw.trim();
  const digitCount = trimmed.replace(/^-/u, '').length;
  if (!INTEGER_TEXT_PATTERN.test(trimmed) || digitCount > MAX_POLICY_LIMIT_DIGITS) {
    return { ok: false, error: 'Nilai harus berupa bilangan bulat unit minor exact, tanpa desimal atau notasi eksponen.' };
  }
  return { ok: true, value: BigInt(trimmed).toString() };
}

export interface PolicyFormDraft {
  actionType: string;
  subjectType: AdminPolicySubjectType;
  subjectId: string;
  locationId: string;
  limitValue: string;
  requiresApproval: boolean;
  deny: boolean;
  priority: string;
  active: boolean;
  reason: string;
}

export interface PolicyMutationBody {
  actionType: string;
  subjectType: AdminPolicySubjectType;
  subjectId: string | null;
  locationId: number | null;
  metric: 'amount_minor';
  operator: 'gt';
  limitValue: string | null;
  requiresApproval: boolean;
  deny: boolean;
  priority: number;
  active: boolean;
  reason: string;
}

export type PolicyMutationSubmission =
  | { ok: true; body: PolicyMutationBody }
  | { ok: false; error: string };

function normalizeLocationId(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+$/u.test(trimmed)) return { ok: false, error: 'ID lokasi harus berupa bilangan bulat positif.' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) return { ok: false, error: 'ID lokasi harus berupa bilangan bulat positif.' };
  return { ok: true, value };
}

function normalizePriority(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!INTEGER_TEXT_PATTERN.test(trimmed)) return { ok: false, error: 'Prioritas harus berupa bilangan bulat.' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_POLICY_PRIORITY) {
    return { ok: false, error: 'Prioritas berada di luar batas aman server.' };
  }
  return { ok: true, value };
}

/**
 * Converts the operator-facing policy form into the exact server mutation
 * shape. This is input hygiene only: subject existence, location existence,
 * audit, and policy enforcement remain server decisions.
 */
export function policyMutationSubmission(draft: PolicyFormDraft): PolicyMutationSubmission {
  if (draft.requiresApproval && draft.deny) {
    return { ok: false, error: 'Kebijakan tidak dapat sekaligus menolak dan mewajibkan approval.' };
  }
  const reason = draft.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan perubahan kebijakan wajib diisi.' };

  const actionType = draft.actionType.trim().normalize('NFKC');
  if (!POLICY_ACTION_PATTERN.test(actionType) || actionType.length > 128) {
    return { ok: false, error: 'Action type harus memakai huruf kecil/angka dengan pemisah titik, underscore, atau strip.' };
  }

  const subjectIdText = draft.subjectId.trim().normalize('NFKC');
  let subjectId: string | null;
  if (draft.subjectType === 'global') {
    if (subjectIdText !== '') return { ok: false, error: 'Subject global tidak boleh punya subject ID.' };
    subjectId = null;
  } else {
    if (subjectIdText === '') return { ok: false, error: 'Subject ID wajib diisi untuk subject role atau user.' };
    if (subjectIdText.length > 128) return { ok: false, error: 'Subject ID terlalu panjang.' };
    subjectId = subjectIdText;
  }

  const locationId = normalizeLocationId(draft.locationId);
  if (!locationId.ok) return locationId;
  const limitValue = draft.limitValue.trim() === ''
    ? { ok: true as const, value: null }
    : normalizeIntegerMinorText(draft.limitValue);
  if (!limitValue.ok) return limitValue;
  const priority = normalizePriority(draft.priority);
  if (!priority.ok) return priority;

  return {
    ok: true,
    body: {
      actionType,
      subjectType: draft.subjectType,
      subjectId,
      locationId: locationId.value,
      metric: 'amount_minor',
      operator: 'gt',
      limitValue: limitValue.value,
      requiresApproval: draft.requiresApproval,
      deny: draft.deny,
      priority: priority.value,
      active: draft.active,
      reason,
    },
  };
}

export interface PolicyPreviewInput {
  policies: readonly AdminPolicy[];
  actionType: string;
  userId: string;
  roleIds: readonly string[];
  /**
   * Role ids the role catalog proves active. The server evaluates role-subject
   * rules against the user's ACTIVE roles only, so when this set is provided
   * every supplied role id outside it is excluded from matching — a present
   * but empty set is authoritative and matches nothing. When undefined the
   * catalog is lawfully unavailable and the client cannot disprove active
   * status: supplied exact ids are then treated as active, and the UI copy
   * must say the server still evaluates active roles only.
   */
  activeRoleIds?: readonly string[];
  locationId: number | null;
  amountMinor: string;
}

export type PolicyPreviewResult =
  | {
    ok: true;
    decision: 'allow' | 'deny' | 'require-approval';
    rule: AdminPolicy | null;
    orderedCandidates: AdminPolicy[];
    thresholdExceeded: boolean | null;
    explanation: string;
  }
  | { ok: false; error: string };

function subjectRank(subjectType: AdminPolicySubjectType): number {
  if (subjectType === 'user') return 0;
  if (subjectType === 'role') return 1;
  return 2;
}

function locationRank(rule: AdminPolicy, locationId: number | null): number {
  return rule.locationId !== null && rule.locationId === locationId ? 0 : 1;
}

/** Exact presentation mirror of the server's policy ordering comparator. */
function comparePreviewPolicies(locationId: number | null, left: AdminPolicy, right: AdminPolicy): number {
  const subjectDifference = subjectRank(left.subjectType) - subjectRank(right.subjectType);
  if (subjectDifference !== 0) return subjectDifference;
  const locationDifference = locationRank(left, locationId) - locationRank(right, locationId);
  if (locationDifference !== 0) return locationDifference;
  const priorityDifference = right.priority - left.priority;
  if (priorityDifference !== 0) return priorityDifference;
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function policyMatchesScenario(policyRow: AdminPolicy, input: {
  actionType: string;
  userId: string;
  roleIds: ReadonlySet<string>;
  locationId: number | null;
}): boolean {
  if (!policyRow.active || policyRow.actionType !== input.actionType) return false;
  if (policyRow.locationId !== null && (input.locationId === null || policyRow.locationId !== input.locationId)) return false;
  if (policyRow.subjectType === 'global') return policyRow.subjectId === null;
  if (policyRow.subjectType === 'user') return input.userId !== '' && policyRow.subjectId === input.userId;
  return policyRow.subjectId !== null && input.roleIds.has(policyRow.subjectId);
}

function previewExplanation(decision: 'allow' | 'deny' | 'require-approval', rule: AdminPolicy, thresholdExceeded: boolean): string {
  if (!thresholdExceeded) {
    return `Aturan ${rule.id} menjadi kandidat pertama, tetapi nominal tidak melampaui batas; preview tidak menemukan keberatan kebijakan. Permission tetap diperiksa server.`;
  }
  if (decision === 'deny') {
    return `Aturan ${rule.id} menjadi kandidat pertama dan menolak aksi ini menurut preview. Server tetap menjadi otoritas enforcement.`;
  }
  if (decision === 'require-approval') {
    return `Aturan ${rule.id} menjadi kandidat pertama dan mewajibkan approval menurut preview. Server tetap menjadi otoritas enforcement.`;
  }
  return `Aturan ${rule.id} menjadi kandidat pertama dan tidak punya keberatan kebijakan. Permission tetap diperiksa server.`;
}

/**
 * Client-side effective preview for decision support. It mirrors the server's
 * deterministic ordering (user before role before global; exact location
 * before global location; priority descending; id ascending) and bigint `gt`
 * threshold comparison, but it is never an enforcement path and is never sent
 * to the server as evidence of authorization.
 */
export function previewPolicyDecision(input: PolicyPreviewInput): PolicyPreviewResult {
  const actionType = input.actionType.trim();
  if (!POLICY_ACTION_PATTERN.test(actionType)) return { ok: false, error: 'Isi action type yang valid untuk preview.' };
  const amount = normalizeIntegerMinorText(input.amountMinor);
  if (!amount.ok) return { ok: false, error: 'Nominal preview harus berupa bilangan bulat unit minor exact.' };
  const userId = input.userId.trim();
  const suppliedRoleIds = new Set(input.roleIds.map((roleId) => roleId.trim()).filter((roleId) => roleId !== ''));
  // Server evaluation joins auth_user_roles against active roles only. When
  // the catalog proves which roles are active, matching must use exactly that
  // active subset; without catalog data the exact typed ids are the honest
  // simulation input and stay as supplied.
  const activeRoleIds = input.activeRoleIds;
  const roleIds = activeRoleIds === undefined
    ? suppliedRoleIds
    : new Set([...suppliedRoleIds].filter((roleId) => activeRoleIds.includes(roleId)));
  const orderedCandidates = input.policies
    .filter((policyRow) => policyMatchesScenario(policyRow, { actionType, userId, roleIds, locationId: input.locationId }))
    .sort((left, right) => comparePreviewPolicies(input.locationId, left, right));

  if (orderedCandidates.length === 0) {
    return {
      ok: true,
      decision: 'allow',
      rule: null,
      orderedCandidates,
      thresholdExceeded: null,
      explanation: 'Tidak ada kebijakan aktif yang cocok; preview tidak menemukan keberatan kebijakan. Permission tetap diperiksa server.',
    };
  }

  const rule = orderedCandidates[0];
  if (rule.metric !== 'amount_minor' || rule.operator !== 'gt') {
    return {
      ok: true,
      decision: 'deny',
      rule,
      orderedCandidates,
      thresholdExceeded: null,
      explanation: `Aturan ${rule.id} memakai metric/operator yang tidak didukung; server fail-closed menolak aksi ini.`,
    };
  }

  // The server validates the persisted integer text shape before converting
  // and fails closed on malformed rows. The preview must mirror that decision:
  // a direct BigInt() conversion here would throw synchronously on corrupt
  // persisted text and crash the render instead of failing closed.
  if (rule.limitValue !== null && !INTEGER_TEXT_PATTERN.test(rule.limitValue)) {
    return {
      ok: true,
      decision: 'deny',
      rule,
      orderedCandidates,
      thresholdExceeded: null,
      explanation: `Aturan ${rule.id} punya batas tersimpan yang malformed; server fail-closed menolak aksi ini.`,
    };
  }

  const thresholdExceeded = rule.limitValue === null ? true : BigInt(amount.value) > BigInt(rule.limitValue);
  const decision = !thresholdExceeded ? 'allow' : rule.deny ? 'deny' : rule.requiresApproval ? 'require-approval' : 'allow';
  return {
    ok: true,
    decision,
    rule,
    orderedCandidates,
    thresholdExceeded,
    explanation: previewExplanation(decision, rule, thresholdExceeded),
  };
}

export function policyDecisionLabel(policyRow: Pick<AdminPolicy, 'requiresApproval' | 'deny'>): string {
  if (policyRow.deny) return 'tolak';
  if (policyRow.requiresApproval) return 'wajib approval';
  return 'tidak menghalangi';
}

export function policySubjectLabel(policyRow: Pick<AdminPolicy, 'subjectType' | 'subjectId'>): string {
  if (policyRow.subjectType === 'global') return 'global';
  return `${policyRow.subjectType} ${policyRow.subjectId ?? '—'}`;
}
