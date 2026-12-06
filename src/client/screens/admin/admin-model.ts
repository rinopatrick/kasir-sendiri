import type { EffectiveAccessEntry, LocationRow, PermissionEffect, UserStatus } from '../../types.ts';

export const DISABLE_USER_CONFIRMATION_COPY = 'NONAKTIFKAN PENGGUNA';
export const RESET_SECRET_CONFIRMATION_COPY = 'RESET RAHASIA';

export type PermissionEditorEffect = PermissionEffect | 'unset';
export type PermissionMap = Readonly<Record<string, PermissionEffect | undefined>>;

export interface PermissionDiffEntry {
  key: string;
  before: PermissionEditorEffect;
  after: PermissionEditorEffect;
}

/**
 * Computes the exact old→new permission mutation the administrator is about
 * to sign with a reason. The UI sends only these changed entries; it never
 * tries to derive authority server-side, but showing the diff prevents a
 * silent broad template rewrite caused by a stale form or mis-click.
 */
export function permissionDiff(before: PermissionMap, after: PermissionMap): PermissionDiffEntry[] {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const entries: PermissionDiffEntry[] = [];
  for (const key of keys) {
    const beforeEffect = before[key] ?? 'unset';
    const afterEffect = after[key] ?? 'unset';
    if (beforeEffect === afterEffect) continue;
    entries.push({ key, before: beforeEffect, after: afterEffect });
  }
  return entries;
}

export function buildPermissionPatch(diff: readonly PermissionDiffEntry[]): Record<string, PermissionEffect | null> {
  return Object.fromEntries(diff.map((entry) => [entry.key, entry.after === 'unset' ? null : entry.after]));
}

export function mandatoryReasonError(reason: string, label: string): string | null {
  return reason.trim().length === 0 ? `Alasan ${label} wajib diisi.` : null;
}

/**
 * Reads the exact object-focus deep-link parameter shared by the identity
 * admin hash routes (`#/admin/users?focus=…` and siblings). Blank and absent
 * values mean no focus; unknown query keys never become a second contract.
 */
export function focusIdFromSearch(search: string): string | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const focus = params.get('focus');
  return focus !== null && focus.trim() !== '' ? focus : null;
}

export function permissionChangeError(diff: readonly PermissionDiffEntry[], reason: string): string | null {
  if (diff.length === 0) return 'Tidak ada perubahan permission untuk disimpan.';
  return mandatoryReasonError(reason, 'perubahan permission');
}

export type RolePermissionMatrixMode = 'hidden' | 'readonly' | 'editable' | 'protected';

export interface RolePermissionMatrixState {
  mode: RolePermissionMatrixMode;
  canRead: boolean;
  canEdit: boolean;
  explanation: string;
}

export function isOwnerSystemRole(target: { key: string; system: boolean }): boolean {
  return target.system === true && target.key === 'owner';
}

/**
 * Client-side presentation decision only. Route registration and the admin
 * service remain the real boundary; this state merely avoids presenting an
 * edit surface that the exact server permission projection or the owner-role
 * invariant already proves impossible.
 */
export function rolePermissionMatrixState(input: {
  target: { key: string; system: boolean };
  canReadRoles: boolean;
  canManagePermissions: boolean;
}): RolePermissionMatrixState {
  if (!input.canReadRoles) {
    return {
      mode: 'hidden',
      canRead: false,
      canEdit: false,
      explanation: 'Akun ini tidak punya izin membaca role.',
    };
  }
  if (isOwnerSystemRole(input.target)) {
    return {
      mode: 'protected',
      canRead: true,
      canEdit: false,
      explanation: 'Template permission role sistem owner dilindungi dan tidak dapat diedit.',
    };
  }
  if (!input.canManagePermissions) {
    return {
      mode: 'readonly',
      canRead: true,
      canEdit: false,
      explanation: 'Matrix dapat dibaca, tetapi akun ini tidak punya izin mengubah permission.',
    };
  }
  return {
    mode: 'editable',
    canRead: true,
    canEdit: true,
    explanation: 'Perubahan matrix memerlukan alasan dan tetap divalidasi ulang oleh server.',
  };
}

export type UserStatusActionKind = 'hidden' | 'disable' | 'enable' | 'blocked';

export interface UserStatusActionView {
  kind: UserStatusActionKind;
  label: string | null;
  destructive: boolean;
  reasonRequired: boolean;
  confirmationCopy: string | null;
  blockedReason: string | null;
}

/**
 * Presentation decision for the only status transitions exposed by the
 * server contract. In particular the self-disable block mirrors the service
 * invariant so the UI does not tee up a guaranteed conflict; every other
 * power/anti-escalation decision remains server-side.
 */
export function userStatusActionView(
  user: { id: string; status: UserStatus },
  actorUserId: string,
  canManageUsers: boolean,
): UserStatusActionView {
  if (!canManageUsers) {
    return {
      kind: 'hidden',
      label: null,
      destructive: false,
      reasonRequired: false,
      confirmationCopy: null,
      blockedReason: 'Akun ini tidak punya izin mengelola pengguna.',
    };
  }
  if (user.status === 'active') {
    if (user.id === actorUserId) {
      return {
        kind: 'blocked',
        label: 'Nonaktifkan pengguna',
        destructive: true,
        reasonRequired: true,
        confirmationCopy: null,
        blockedReason: 'Anda tidak dapat menonaktifkan akun sendiri.',
      };
    }
    return {
      kind: 'disable',
      label: 'Nonaktifkan pengguna',
      destructive: true,
      reasonRequired: true,
      confirmationCopy: DISABLE_USER_CONFIRMATION_COPY,
      blockedReason: null,
    };
  }
  return {
    kind: 'enable',
    label: 'Aktifkan pengguna',
    destructive: false,
    reasonRequired: false,
    confirmationCopy: null,
    blockedReason: null,
  };
}

export function destructiveConfirmationSatisfied(input: string, expectedCopy: string): boolean {
  return input === expectedCopy;
}

export type ResetPinMode = 'unchanged' | 'set' | 'clear';

export interface ResetSecretDraft {
  reason: string;
  resetPassword: boolean;
  pinMode: ResetPinMode;
  pin: string;
}

export interface ResetSecretRequestBody {
  reason: string;
  resetPassword: boolean;
  pin?: string | null;
}

export type ResetSecretSubmission =
  | { ok: true; body: ResetSecretRequestBody }
  | { ok: false; error: string };

/**
 * Validates the reset-secret form without inventing policy. Password/PIN
 * length, verifier storage, session revocation, and audit are server-owned;
 * the client only prevents the two meaningless submissions (no reason or no
 * secret operation selected) and preserves explicit PIN clear-vs-set intent.
 */
export function resetSecretSubmission(draft: ResetSecretDraft): ResetSecretSubmission {
  const reason = draft.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan reset secret wajib diisi.' };
  if (!draft.resetPassword && draft.pinMode === 'unchanged') {
    return { ok: false, error: 'Pilih reset password atau perubahan PIN.' };
  }
  const body: ResetSecretRequestBody = { reason, resetPassword: draft.resetPassword };
  if (draft.pinMode === 'clear') body.pin = null;
  if (draft.pinMode === 'set') {
    const pin = draft.pin.trim();
    if (pin.length === 0) return { ok: false, error: 'PIN baru wajib diisi bila memilih set PIN.' };
    if (!/^[0-9]+$/u.test(pin)) return { ok: false, error: 'PIN baru hanya boleh berisi angka.' };
    body.pin = pin;
  }
  return { ok: true, body };
}

export function userStatusLabel(status: UserStatus): string {
  if (status === 'active') return 'aktif';
  if (status === 'disabled') return 'nonaktif';
  return 'ditangguhkan';
}

export function permissionEffectLabel(effect: PermissionEditorEffect | 'default-deny'): string {
  if (effect === 'allow') return 'izin';
  if (effect === 'deny') return 'tolak';
  if (effect === 'default-deny') return 'default tolak';
  return 'tidak diatur';
}

/** Human explanation for the server-provided effective-access row. */
export function effectiveAccessExplanation(entry: EffectiveAccessEntry): string {
  if (entry.source === 'user-override') {
    return `Override khusus user ${entry.effect === 'allow' ? 'mengizinkan' : 'menolak'} permission ini.`;
  }
  if (entry.source === 'role') {
    return `Peran ${entry.sourceId ?? 'tidak dikenal'} ${entry.effect === 'allow' ? 'mengizinkan' : 'menolak'} permission ini.`;
  }
  if (entry.source === 'system') {
    if (entry.reason === 'user does not exist') return 'User tidak ditemukan; sistem menolak permission ini.';
    if (/^user is /u.test(entry.reason)) return `Status user ${entry.reason.slice(8)} membuat sistem menolak permission ini.`;
    return 'Keputusan sistem menolak permission ini.';
  }
  if (entry.reason === 'permission is not registered; default deny') {
    return 'Permission tidak terdaftar; default menolak.';
  }
  return 'Tidak ada override user atau grant peran aktif; default menolak.';
}

export function effectiveAccessResultLabel(entry: EffectiveAccessEntry): string {
  return entry.allowed ? 'diizinkan' : 'ditolak';
}

export function locationScopeSummary(
  input: { locationScopeMode: 'all' | 'selected'; locationIds: number[] },
  locations: readonly LocationRow[],
): string {
  if (input.locationScopeMode === 'all') return 'semua lokasi';
  if (input.locationIds.length === 0) return 'tidak ada lokasi';
  const names = new Map(locations.map((location) => [location.id, location.name]));
  return input.locationIds.map((id) => names.get(id) ?? `lokasi ID ${id}`).join(', ');
}

/**
 * Location ids offered as convenience checkbox options when assigning a user
 * location scope. This is presentation only and deliberately not a ceiling:
 * the server imposes no scope ceiling on all-scope actors, so for them the
 * physical catalog is offered when it is lawfully available and the offered
 * list is honestly empty when it is not — exact numeric ID entry remains the
 * supported path there because the server validates existence and scope
 * again. For selected-scope actors the offer list is exactly their own
 * authoritative scope from the session payload, which never depends on the
 * operational catalog. Device binding intentionally does not narrow this
 * picker because the server invariant is about the actor's user scope, not
 * the current counter assignment.
 */
export function offeredLocationScopeIds(
  actor: { locationScopeMode: 'all' | 'selected'; locationScopeIds: number[] },
  locations: readonly LocationRow[],
): number[] {
  if (actor.locationScopeMode === 'all') {
    return locations.map((location) => location.id).filter((id) => id > 0).sort((left, right) => left - right);
  }
  return [...new Set(actor.locationScopeIds.filter((id) => Number.isSafeInteger(id) && id > 0))].sort((left, right) => left - right);
}

/**
 * Target-user location ids the actor must not silently drop because the
 * server would forbid re-assigning them. An all-scope actor has no server
 * ceiling — every existing location stays re-assignable — so nothing is ever
 * outside their scope, regardless of whether the bootstrap catalog was
 * lawfully available. A selected-scope actor is limited to exactly their own
 * authoritative scope ids from the session payload; the operational catalog
 * is irrelevant to this security-relevant comparison, so a missing catalog
 * can never produce a false lock.
 */
export function locationIdsOutsideActorScope(
  actor: { locationScopeMode: 'all' | 'selected'; locationScopeIds: number[] },
  locationIds: readonly number[],
): number[] {
  if (actor.locationScopeMode === 'all') return [];
  const ownScope = new Set(actor.locationScopeIds);
  return [...new Set(locationIds.filter((id) => !ownScope.has(id)))].sort((left, right) => left - right);
}

/**
 * Parses one exact location ID entered without catalog support. This mirrors
 * the server input shape only — positive safe integer — while existence and
 * the actor's scope ceiling remain server-enforced. The in-transit
 * pseudo-location 0 is never a valid user scope location.
 */
export function parseExactLocationIdEntry(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!/^\d+$/u.test(trimmed)) return { ok: false, error: 'ID lokasi harus berupa bilangan bulat positif; server memeriksa keberadaan dan wewenangnya.' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) return { ok: false, error: 'ID lokasi harus berupa bilangan bulat positif; server memeriksa keberadaan dan wewenangnya.' };
  return { ok: true, value };
}

/** Adds one exact location id to a scope selection, keeping the list unique and sorted. */
export function addExactLocationId(selectedIds: readonly number[], id: number): number[] {
  return [...new Set([...selectedIds, id])].sort((left, right) => left - right);
}
