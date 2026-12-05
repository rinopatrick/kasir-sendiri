import { ApiError } from './types.ts';

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin' });
  const body = await response.json();
  if (!response.ok) throw new ApiError(body.error ?? 'request failed', response.status, body.code);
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
  if (!response.ok) throw new ApiError(payload.error ?? 'request failed', response.status, payload.code);
  return payload as T;
}
