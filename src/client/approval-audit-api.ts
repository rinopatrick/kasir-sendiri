import { apiGet, apiPost } from './api.ts';
import type { ApprovalDecisionResponse, ApprovalRecord, ApprovalStatus, AuditEventRow } from './types.ts';

function approvalPath(approvalId: string): string {
  return `/api/approvals/${encodeURIComponent(approvalId)}`;
}

export async function listApprovals(status?: ApprovalStatus): Promise<ApprovalRecord[]> {
  const query = status === undefined ? '' : `?status=${encodeURIComponent(status)}`;
  return apiGet<ApprovalRecord[]>(`/api/approvals${query}`);
}

export async function getApproval(approvalId: string): Promise<ApprovalRecord> {
  const response = await apiGet<{ approval: ApprovalRecord }>(approvalPath(approvalId));
  return response.approval;
}


export async function requestApproval(input: { actionType: string; reason: string; payload: Record<string, unknown> }, csrfToken: string): Promise<{ approval: ApprovalRecord }> {
  return apiPost<{ approval: ApprovalRecord }>('/api/approvals', input, { csrfToken });
}

export async function decideApproval(
  approvalId: string,
  input: { decision: 'approve' | 'reject'; reason: string; password: string },
  csrfToken: string,
): Promise<ApprovalDecisionResponse> {
  return apiPost<ApprovalDecisionResponse>(`${approvalPath(approvalId)}/decision`, {
    decision: input.decision,
    reason: input.reason,
    password: input.password,
  }, { csrfToken });
}

export async function listAuditEvents(query = ''): Promise<AuditEventRow[]> {
  return apiGet<AuditEventRow[]>(`/api/audit${query === '' ? '' : `?${query}`}`);
}
