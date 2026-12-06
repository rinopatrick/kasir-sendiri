import type { DeviceEnrollmentResponse } from '../../types.ts';

export const REVOKE_DEVICE_CONFIRMATION_COPY = 'CABUT PERANGKAT';

const freshEnrollmentResponses = new WeakSet<object>();

/**
 * Marks the exact object received in the immediate POST response as the only
 * object allowed to disclose the plaintext enrollment code. The freshness mark
 * is object identity in a WeakSet, not data inside the object: cloning,
 * serialization, or rehydrating the same fields produces a different object
 * that cannot disclose the code. Nothing is written to storage.
 */
export function captureFreshEnrollmentResponse<T extends DeviceEnrollmentResponse>(response: T): T {
  freshEnrollmentResponses.add(response);
  return response;
}

export function retireFreshEnrollmentResponse(response: DeviceEnrollmentResponse): void {
  freshEnrollmentResponses.delete(response);
}

export function visibleEnrollmentCode(
  candidate: DeviceEnrollmentResponse | null | undefined,
  enrollmentId: string | null | undefined,
): string | null {
  if (candidate === null || candidate === undefined || enrollmentId === null || enrollmentId === undefined) return null;
  if (candidate.enrollmentId !== enrollmentId) return null;
  return freshEnrollmentResponses.has(candidate) ? candidate.code : null;
}

export type DeviceRevokeSubmission =
  | { ok: true; body: { reason: string } }
  | { ok: false; error: string };

/** Client input hygiene for the destructive revoke form; authorization and session revocation remain server-owned. */
export function deviceRevokeSubmission(input: { reason: string; confirmation: string }): DeviceRevokeSubmission {
  const reason = input.reason.trim();
  if (reason.length === 0) return { ok: false, error: 'Alasan pencabutan perangkat wajib diisi.' };
  if (input.confirmation !== REVOKE_DEVICE_CONFIRMATION_COPY) {
    return { ok: false, error: `Ketik persis ${REVOKE_DEVICE_CONFIRMATION_COPY} untuk melanjutkan.` };
  }
  return { ok: true, body: { reason } };
}

export function deviceTypeLabel(type: 'counter' | 'backoffice' | 'owner_remote'): string {
  if (type === 'counter') return 'counter';
  if (type === 'backoffice') return 'backoffice';
  return 'owner remote';
}

export function deviceStatusLabel(status: 'active' | 'revoked'): string {
  return status === 'active' ? 'aktif' : 'dicabut';
}
