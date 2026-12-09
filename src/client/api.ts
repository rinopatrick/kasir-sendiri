import { ApiError, type AttachmentCreateResult, type AttachmentDetail, type AttachmentPaymentEvidenceReport, type CreateAttachmentInput, type ReviewAttachmentInput, type TombstoneAttachmentInput } from './types.ts';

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

function apiErrorDetails(payload: unknown): Record<string, unknown> | undefined {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return undefined;
  const { error: _error, code: _code, ...details } = payload as Record<string, unknown>;
  return Object.keys(details).length === 0 ? undefined : details;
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
    throw new ApiError(body.error ?? 'request failed', response.status, body.code, apiErrorDetails(body));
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
    throw new ApiError(payload.error ?? 'request failed', response.status, payload.code, apiErrorDetails(payload));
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
    throw new ApiError(payload.error ?? 'request failed', response.status, payload.code, apiErrorDetails(payload));
  }
  return payload as T;
}

export async function createAttachment(input: CreateAttachmentInput, auth?: { csrfToken?: string }): Promise<AttachmentCreateResult> {
  return await apiPost<AttachmentCreateResult>('/api/attachments', input, auth);
}

export async function listAttachments(filter: { objectType?: string; objectId?: string; purpose?: string } = {}): Promise<{ items: AttachmentDetail[] }> {
  const query = new URLSearchParams();
  if (filter.objectType !== undefined) query.set('objectType', filter.objectType);
  if (filter.objectId !== undefined) query.set('objectId', filter.objectId);
  if (filter.purpose !== undefined) query.set('purpose', filter.purpose);
  const suffix = query.size === 0 ? '' : `?${query.toString()}`;
  return await apiGet<{ items: AttachmentDetail[] }>(`/api/attachments${suffix}`);
}

export async function readAttachmentDetail(id: string): Promise<AttachmentDetail> {
  return await apiGet<AttachmentDetail>(`/api/attachments/${encodeURIComponent(id)}`);
}

export async function reviewAttachment(id: string, input: ReviewAttachmentInput, auth?: { csrfToken?: string }): Promise<AttachmentDetail> {
  return await apiPost<AttachmentDetail>(`/api/attachments/${encodeURIComponent(id)}/review`, input, auth);
}

export function attachmentBytesUrl(id: string): string {
  return `/api/attachments/${encodeURIComponent(id)}/bytes`;
}

export async function tombstoneAttachment(id: string, input: TombstoneAttachmentInput, auth?: { csrfToken?: string }): Promise<AttachmentDetail> {
  return await apiPost<AttachmentDetail>(`/api/attachments/${encodeURIComponent(id)}/tombstone`, input, auth);
}

export async function readPaymentEvidenceReport(filter: { locationId?: number } = {}): Promise<AttachmentPaymentEvidenceReport> {
  const query = new URLSearchParams();
  if (filter.locationId !== undefined) query.set('locationId', String(filter.locationId));
  const suffix = query.size === 0 ? '' : `?${query.toString()}`;
  return await apiGet<AttachmentPaymentEvidenceReport>(`/api/attachment-reports/payment-evidence${suffix}`);
}
