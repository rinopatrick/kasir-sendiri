import { ApiError } from './types.ts';

export interface AuthInvalidSignal {
  status: number;
  code: string;
  path: string;
}

type AuthInvalidListener = (signal: AuthInvalidSignal) => void;

let authInvalidListener: AuthInvalidListener | null = null;

/**
 * Centralized session-invalidation channel. Only codes that mean the server
 * session itself is no longer usable signal the shell: `unauthenticated`
 * (session missing/expired/revoked) and `invalid_csrf` (session rotated or
 * token desynchronized). A failed login (`invalid_credentials`) and a plain
 * permission denial (`forbidden`) deliberately never signal: the first is a
 * credential rejection inside the reauth flow itself, and the second cannot
 * be healed by re-authentication.
 */
export function setAuthInvalidListener(listener: AuthInvalidListener | null): void {
  authInvalidListener = listener;
}

function notifyIfAuthInvalid(path: string, status: number, code: unknown): void {
  if (code !== 'unauthenticated' && code !== 'invalid_csrf') return;
  authInvalidListener?.({ status, code, path });
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin' });
  const body = await response.json();
  if (!response.ok) {
    notifyIfAuthInvalid(path, response.status, body.code);
    throw new ApiError(body.error ?? 'request failed', response.status, body.code);
  }
  return body as T;
}

export async function apiPost<T>(path: string, body: unknown, auth?: { csrfToken?: string }): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      ...(auth?.csrfToken ? { 'x-csrf-token': auth.csrfToken } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    notifyIfAuthInvalid(path, response.status, payload.code);
    throw new ApiError(payload.error ?? 'request failed', response.status, payload.code);
  }
  return payload as T;
}

export async function apiPatch<T>(path: string, body: unknown, auth?: { csrfToken?: string }): Promise<T> {
  const response = await fetch(path, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      ...(auth?.csrfToken ? { 'x-csrf-token': auth.csrfToken } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    notifyIfAuthInvalid(path, response.status, payload.code);
    throw new ApiError(payload.error ?? 'request failed', response.status, payload.code);
  }
  return payload as T;
}
