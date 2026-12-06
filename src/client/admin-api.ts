import { apiGet, apiPatch, apiPost } from './api.ts';
import type {
  AdminRole,
  AdminUser,
  EffectiveAccessResponse,
  PermissionEffect,
  ResetSecretResponse,
} from './types.ts';

export interface CreateAdminUserInput {
  username: string;
  displayName: string;
  password: string;
  roles: string[];
  locationScopeMode: 'all' | 'selected';
  locationIds: number[];
  reason?: string;
}

export interface UpdateAdminUserInput {
  username?: string;
  displayName?: string;
  roles?: string[];
  permissions?: Record<string, PermissionEffect | null>;
  locationScopeMode?: 'all' | 'selected';
  locationIds?: number[];
  reason?: string;
}

export interface CreateAdminRoleInput {
  key: string;
  name: string;
  description?: string;
  permissions?: Record<string, PermissionEffect | null>;
  reason?: string;
}

export interface UpdateAdminRoleInput {
  name?: string;
  description?: string;
  active?: boolean;
  permissions?: Record<string, PermissionEffect | null>;
  reason: string;
}

function userPath(userId: string): string {
  return `/api/auth/users/${encodeURIComponent(userId)}`;
}

function rolePath(roleId: string): string {
  return `/api/auth/roles/${encodeURIComponent(roleId)}`;
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  return apiGet<AdminUser[]>('/api/auth/users');
}

export async function createAdminUser(input: CreateAdminUserInput, csrfToken: string): Promise<AdminUser> {
  return apiPost<AdminUser>('/api/auth/users', input, { csrfToken });
}

export async function updateAdminUser(userId: string, input: UpdateAdminUserInput, csrfToken: string): Promise<AdminUser> {
  return apiPatch<AdminUser>(userPath(userId), input, { csrfToken });
}

export async function setAdminUserStatus(userId: string, disabled: boolean, reason: string | undefined, csrfToken: string): Promise<AdminUser> {
  const body = reason === undefined || reason.trim() === '' ? {} : { reason };
  return apiPost<AdminUser>(`${userPath(userId)}/${disabled ? 'disable' : 'enable'}`, body, { csrfToken });
}

export async function resetAdminUserSecret(userId: string, input: unknown, csrfToken: string): Promise<ResetSecretResponse> {
  return apiPost<ResetSecretResponse>(`${userPath(userId)}/reset-secret`, input, { csrfToken });
}

export async function listAdminRoles(): Promise<AdminRole[]> {
  return apiGet<AdminRole[]>('/api/auth/roles');
}

export async function createAdminRole(input: CreateAdminRoleInput, csrfToken: string): Promise<AdminRole> {
  return apiPost<AdminRole>('/api/auth/roles', input, { csrfToken });
}

export async function updateAdminRole(roleId: string, input: UpdateAdminRoleInput, csrfToken: string): Promise<AdminRole> {
  return apiPatch<AdminRole>(rolePath(roleId), input, { csrfToken });
}

export async function getAdminEffectiveAccess(userId: string): Promise<EffectiveAccessResponse> {
  return apiGet<EffectiveAccessResponse>(`/api/auth/effective-access?userId=${encodeURIComponent(userId)}`);
}
