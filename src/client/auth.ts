import { apiGet, apiPost } from './api.ts';
import { ApiError, type AuthMe } from './types.ts';

export interface AuthStatus {
  hasUsers: boolean;
  requiresSetup: boolean;
  pinLoginAvailable: boolean;
}

export interface AuthStateInput {
  loading: boolean;
  requiresSetup?: boolean;
  me?: AuthMe | null;
}

export type AuthShellState = 'loading' | 'setup' | 'login' | 'authenticated';

export interface ClientModule {
  href: '#/kasir' | '#/stok' | '#/transfer' | '#/admin/users' | '#/admin/roles' | '#/admin/policies' | '#/admin/devices' | '#/approvals' | '#/audit' | '#/piutang' | '#/akuntansi' | '#/admin/backup' | '#/admin/attachments' | '#/opname' | '#/retur' | '#/admin/retur' | '#/pelanggan' | '#/fraud';
  label: string;
  permissions: readonly string[];
}

export const CLIENT_MODULES: readonly ClientModule[] = Object.freeze([
  Object.freeze({ href: '#/kasir' as const, label: 'Kasir', permissions: Object.freeze(['sale.create', 'drawer.open', 'drawer.close', 'drawer.read']) }),
  Object.freeze({ href: '#/stok' as const, label: 'Stok', permissions: Object.freeze(['inventory.stock.read', 'inventory.movement.read']) }),
  Object.freeze({ href: '#/opname' as const, label: 'Opname', permissions: Object.freeze(['inventory.opname.read']) }),
  Object.freeze({ href: '#/transfer' as const, label: 'Transfer', permissions: Object.freeze(['inventory.transfer.read', 'inventory.transfer.create']) }),
  Object.freeze({ href: '#/piutang' as const, label: 'Piutang', permissions: Object.freeze(['piutang.reminder.view', 'piutang.read']) }),
  Object.freeze({ href: '#/fraud' as const, label: 'Fraud', permissions: Object.freeze(['fraud.read']) }),
  Object.freeze({ href: '#/pelanggan' as const, label: 'Pelanggan', permissions: Object.freeze(['customer.read']) }),
  Object.freeze({ href: '#/retur' as const, label: 'Retur', permissions: Object.freeze(['sales_return.read', 'sales_return.create']) }),
  Object.freeze({ href: '#/admin/retur' as const, label: 'Retur Admin', permissions: Object.freeze(['sales_return.claim.read']) }),
  Object.freeze({ href: '#/admin/users' as const, label: 'Pengguna', permissions: Object.freeze(['auth.user.read']) }),
  Object.freeze({ href: '#/admin/roles' as const, label: 'Peran', permissions: Object.freeze(['auth.role.read']) }),
  Object.freeze({ href: '#/admin/policies' as const, label: 'Kebijakan', permissions: Object.freeze(['auth.policy.read']) }),
  Object.freeze({ href: '#/admin/devices' as const, label: 'Perangkat', permissions: Object.freeze(['auth.device.read']) }),
  Object.freeze({ href: '#/approvals' as const, label: 'Persetujuan', permissions: Object.freeze(['approval.read']) }),
  Object.freeze({ href: '#/audit' as const, label: 'Audit', permissions: Object.freeze(['audit.read']) }),
  Object.freeze({ href: '#/akuntansi' as const, label: 'Akuntansi', permissions: Object.freeze(['accounting.journal.read', 'accounting.reconciliation.read']) }),
  Object.freeze({ href: '#/admin/backup' as const, label: 'Backup', permissions: Object.freeze(['backup.read']) }),
  Object.freeze({ href: '#/admin/attachments' as const, label: 'Bukti', permissions: Object.freeze(['attachment.read']) }),
]);

interface AuthWireUser {
  id: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
}

interface AuthWireDevice {
  id: string;
  type: AuthMe['deviceType'];
  locationId: number | null;
}

interface AuthWireSession {
  isRemote: boolean;
}

export interface AuthMePayload {
  user: AuthWireUser;
  roles: string[];
  permissions: string[];
  device: AuthWireDevice;
  locationId?: number | null;
  locationScope: { mode: 'all' | 'selected'; locationIds: number[] };
  session: AuthWireSession;
  csrfToken: string | null;
}

export interface BootstrapOwnerInput {
  username: string;
  displayName: string;
  password: string;
  deviceName: string;
  locationId: number;
}

export interface ChangeSecretInput {
  currentPassword: string;
  password: string;
}

export function nextAuthState(state: AuthStateInput): AuthShellState {
  if (state.loading) return 'loading';
  if (state.requiresSetup === true) return 'setup';
  if (state.me == null) return 'login';
  return 'authenticated';
}

export function requiresForcedCredentialChange(me: AuthMe): boolean {
  return me.mustChangePassword === true;
}

/**
 * Routing decision for a successful relock re-authentication. A must-change
 * identity must not unlock the shell: the operational tree would swap for the
 * forced-change interstitial and the preserved draft — the entire reason the
 * relock overlay exists — would be destroyed. The overlay therefore keeps the
 * account inside its own flow and completes the forced change there; only an
 * identity free of the forced-change gate may unlock the screen.
 */
export type RelockLoginOutcome = 'unlock' | 'forced-change';

export function decideRelockLogin(me: AuthMe): RelockLoginOutcome {
  return requiresForcedCredentialChange(me) ? 'forced-change' : 'unlock';
}

export type SessionRecoveryDecision = 'ignore' | 'renew' | 'relock';

/**
 * Recovery decision for a session-invalidating response after the shell has
 * re-read /api/auth/me. `relock` — not a shell reset — is the answer for a
 * dead session because the shared-counter workflow depends on drafts surviving
 * relock: the operational tree stays mounted behind the lock overlay, a same-user
 * re-authentication resumes where the counter left off, and a different user
 * receives a freshly scoped workspace rather than the previous user's memory.
 * `renew` covers the stale-CSRF case where the session was secretly valid all along.
 */
export function decideSessionRecovery(input: {
  hasSession: boolean;
  alreadyLocked: boolean;
  refreshOutcome: 'renewed' | 'invalid';
}): SessionRecoveryDecision {
  if (!input.hasSession) return 'ignore';
  if (input.alreadyLocked) return 'ignore';
  return input.refreshOutcome === 'renewed' ? 'renew' : 'relock';
}

/**
 * PIN entry visibility is a server-resolved composite (global pin.enabled
 * config, active counter device resolved from the HttpOnly device cookie, and
 * non-remote context). The client deliberately never falls back to remembered
 * device state: a fresh reload cannot reproduce memory, and device type alone
 * says nothing about the admin-controlled pin.enabled switch.
 */
export function pinLoginAvailable(status: AuthStatus | null | undefined): boolean {
  return status?.pinLoginAvailable === true;
}

/**
 * PIN availability is a live server-resolved composite (global pin.enabled
 * config, the enrolled counter device resolved from the HttpOnly cookie, and
 * the non-remote network context). Admins can flip the config and devices can
 * be enrolled or revoked behind a running shell, so a startup snapshot goes
 * stale. The shell must therefore re-resolve availability exactly when an
 * authentication surface is presented — the login screen or the relock
 * overlay; the authenticated operational shell never displays PIN entry and
 * needs no refresh.
 */
export function pinAvailabilityRefreshRequired(state: AuthShellState, locked: boolean): boolean {
  return state === 'login' || locked;
}

/**
 * Identity inputs that determine server-side operational scoping. The scoped
 * bootstrap (accessible locations, stock, transfers, banks, drawer sessions)
 * is derived from the user location scope, the device binding, the network
 * context, and the effective permission projection — so any change in those
 * inputs must invalidate and re-fetch the bootstrap, while a mere credential
 * rotation (same user re-authenticating through a relock) must not: the scope
 * is unchanged and the operational tree keeps its drafts without a reload
 * flash. Display-name/username edits deliberately do not participate because
 * they move no server-side scope boundary.
 */
export function actorScopeKey(me: AuthMe): string {
  return JSON.stringify([
    me.userId,
    me.deviceId,
    me.locationId,
    me.isRemote,
    me.locationScopeMode,
    me.locationScopeMode === 'selected' ? [...me.locationScopeIds].sort((a, b) => a - b) : [],
    [...me.permissions].sort(),
  ]);
}

export function bootstrapMatchesScope(bootstrapScopeKey: string | undefined, currentScopeKey: string): boolean {
  return bootstrapScopeKey === currentScopeKey;
}

export function hasPermission(me: AuthMe, permission: string): boolean {
  return me.permissions.includes(permission);
}

export function hasAnyPermission(me: AuthMe, permissions: readonly string[]): boolean {
  const granted = new Set(me.permissions);
  return permissions.some((permission) => granted.has(permission));
}

export function visibleModules(me: AuthMe): ClientModule[] {
  return CLIENT_MODULES.filter((module) => hasAnyPermission(me, module.permissions));
}

export function visibleModuleHrefs(me: AuthMe): string[] {
  return visibleModules(me).map((module) => module.href);
}

export interface ClientHashRouteParts {
  path: string;
  search: string;
}

/**
 * Splits the exact hash base path from optional query parameters. Module
 * identity remains the exact base route (`#/audit`), while drill links may
 * carry a constrained query string (`#/audit?objectType=...`) without turning
 * it into a different module route.
 */
export function splitClientHashRoute(hash: string): ClientHashRouteParts {
  const withoutHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIndex = withoutHash.indexOf('?');
  const path = queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const search = queryIndex === -1 ? '' : withoutHash.slice(queryIndex + 1);
  return { path: `#${path}`, search };
}

function validationMessage(message: string): string {
  const exact = new Map<string, string>([
    ['insufficient stock', 'Stok tidak cukup untuk transaksi ini. Periksa qty atau stok lokasi.'],
    ['payment total is less than sale total', 'Nominal pembayaran masih kurang dari total belanja.'],
    ['open drawer session required', 'Buka sesi laci dulu sebelum menyimpan penjualan.'],
    ['drawer session location mismatch', 'Sesi laci tidak cocok dengan lokasi kerja.'],
    ['drawer session device mismatch', 'Sesi laci ini hanya dapat dipakai dari perangkat yang sama.'],
    ['sale lines required', 'Scan atau tambah item dulu sebelum menyimpan penjualan.'],
    ['payments required', 'Isi nominal pembayaran dulu.'],
    ['settlement bank required', 'Pilih bank settlement untuk kanal non-tunai.'],
    ['transfer locations must differ', 'Lokasi asal dan tujuan transfer harus berbeda.'],
    ['locationId does not reference an existing location', 'ID lokasi tidak ditemukan. Periksa nomor lokasi toko.'],
    ['resource already exists', 'Data yang sama sudah ada. Periksa lagi isian Anda.'],
  ]);
  const known = exact.get(message);
  if (known !== undefined) return known;
  const passwordLength = /^password must be at least (\d+) characters$/.exec(message);
  if (passwordLength) return `Password minimal ${passwordLength[1]} karakter.`;
  const pinLength = /^PIN must be exactly (\d+) digits$/.exec(message);
  if (pinLength) return `PIN harus tepat ${pinLength[1]} digit angka.`;
  return 'Input belum valid. Periksa isian, lalu coba lagi.';
}

export function humanizeApiError(error: unknown, fallback = 'Terjadi kesalahan. Coba lagi atau hubungi pemilik toko.'): string {
  if (!(error instanceof ApiError)) {
    return 'Tidak dapat terhubung ke server lokal. Pastikan server KasirSendiri aktif.';
  }
  const draftNote = 'Isian yang sudah ada tidak dihapus.';
  switch (error.code) {
    case 'invalid_credentials':
      return 'username atau password tidak cocok.';
    case 'locked':
      return 'Login terkunci sementara. Tunggu beberapa menit, lalu coba lagi.';
    case 'unauthenticated':
      return `Sesi berakhir. Masuk lagi untuk melanjutkan; ${draftNote}`;
    case 'forbidden':
      return `Server menolak aksi ini karena hak akses akun tidak cukup. ${draftNote}`;
    case 'invalid_csrf':
      return `Sesi baru saja disegarkan. Ulangi aksi terakhir; ${draftNote}`;
    case 'password_change_required':
      return 'Password akun ini wajib diganti sebelum memakai modul lain.';
    case 'reauthentication_failed':
      return 'Password konfirmasi tidak cocok.';
    case 'APPROVAL_REQUIRED':
    case 'approval_required':
      return `Aksi ini membutuhkan approval. ${draftNote}`;
    case 'approval_invalid':
      return `Kode atau payload approval tidak cocok. ${draftNote}`;
    case 'approval_mismatch':
      return `Payload approval tidak cocok dengan transaksi ini. Minta approval baru untuk payload yang sama. ${draftNote}`;
    case 'approval_expired':
      return `Approval sudah kedaluwarsa. Minta approval baru. ${draftNote}`;
    case 'approval_consumed':
      return `Approval ini sudah dipakai. Minta approval baru bila aksi harus diulang. ${draftNote}`;
    case 'remote_path_refused':
      return 'Path jaringan/remote ditolak. Backup hanya boleh memakai media lokal.';
    case 'backup_signing_key_unavailable':
      return 'Backup manual tidak dapat dibuat karena kunci penandatanganan backup produksi belum dikonfigurasi. Endpoint sengaja fail-closed; selesaikan provisioning key custody, lalu coba lagi.';
    case 'validation':
    case 'invalid_request':
      return validationMessage(error.message);
    case 'conflict':
      return `Data berbenturan dengan perubahan lain. Muat ulang data, lalu coba lagi; ${draftNote}`;
    case 'not_found':
      return 'Data tidak ditemukan atau sudah berubah.';
    default:
      if (error.status >= 500) return 'Server sedang bermasalah. Coba lagi; bila berulang, hubungi pemilik toko.';
      return fallback;
  }
}

export function authMeFromPayload(payload: AuthMePayload): AuthMe {
  if (typeof payload.csrfToken !== 'string' || payload.csrfToken.length === 0) {
    throw new Error('auth response missing csrf token');
  }
  return {
    userId: payload.user.id,
    username: payload.user.username,
    displayName: payload.user.displayName,
    mustChangePassword: payload.user.mustChangePassword,
    roles: [...payload.roles],
    permissions: [...payload.permissions],
    deviceId: payload.device.id,
    deviceType: payload.device.type,
    locationId: payload.locationId === undefined ? payload.device.locationId : payload.locationId,
    locationScopeMode: payload.locationScope.mode,
    locationScopeIds: [...payload.locationScope.locationIds],
    isRemote: payload.session.isRemote,
    csrfToken: payload.csrfToken,
  };
}

export async function getAuthStatus(): Promise<AuthStatus> {
  return apiGet<AuthStatus>('/api/auth/status');
}

export async function getAuthMe(): Promise<AuthMe> {
  return authMeFromPayload(await apiGet<AuthMePayload>('/api/auth/me'));
}

export async function login(username: string, password: string): Promise<AuthMe> {
  await apiPost('/api/auth/login', { username, password });
  return getAuthMe();
}

export async function loginPin(username: string, pin: string): Promise<AuthMe> {
  await apiPost('/api/auth/login-pin', { username, pin });
  return getAuthMe();
}

export async function bootstrapOwner(input: BootstrapOwnerInput): Promise<AuthMe> {
  await apiPost('/api/auth/bootstrap-owner', input);
  return getAuthMe();
}

export async function changeSecret(input: ChangeSecretInput, csrfToken: string): Promise<AuthMe> {
  await apiPost('/api/auth/change-secret', input, { csrfToken });
  return getAuthMe();
}

export async function logout(csrfToken?: string): Promise<void> {
  await apiPost('/api/auth/logout', {}, { csrfToken });
}
