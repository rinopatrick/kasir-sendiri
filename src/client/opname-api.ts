import { apiGet, apiPost } from './api.ts';
import type { OpnameSessionDetail, OpnameSessionSummary } from './screens/opname-model.ts';

type Auth = { csrfToken?: string };
export type OpnameReasonCode = 'selisih_opname' | 'rusak' | 'hilang' | 'expired' | 'koreksi_admin' | 'lainnya';
export interface CreateOpnameSessionBody { locationId: number; countMode: 'blind' | 'visible'; itemIds: number[]; idempotencyKey: string }
export interface SubmitOpnameCountBody { lineId: string; countedQty: string; note?: string; idempotencyKey: string; expectedSessionVersion: number }
export interface OpnameReasonBody { reason: string; expectedSessionVersion: number }
export interface DecideOpnameLineBody { decision: 'accept' | 'exclude'; observationId?: string; reasonCode?: OpnameReasonCode; note?: string; expectedSessionVersion: number }
export interface PostOpnameSessionBody { expectedSessionVersion: number; idempotencyKey: string; reason: string; approval?: { approvalId: string; code: string } }

const enc = encodeURIComponent;
export async function listOpnameSessions(locationId?: number): Promise<{ sessions: OpnameSessionSummary[]; nextCursor: string | null }> {
  const q = locationId === undefined ? '' : `?locationId=${locationId}`;
  return apiGet(`/api/opname/sessions${q}`);
}
export const getOpnameSession = (id: string) => apiGet<OpnameSessionDetail>(`/api/opname/sessions/${enc(id)}`);
export const createOpnameSession = (body: CreateOpnameSessionBody, auth: Auth) => apiPost<OpnameSessionDetail>('/api/opname/sessions', body, auth);
const action = <T>(id: string, name: string, body: unknown, auth: Auth) => apiPost<T>(`/api/opname/sessions/${enc(id)}/${name}`, body, auth);
export const activateOpnameSession = (id: string, expectedSessionVersion: number, auth: Auth) => action<OpnameSessionDetail>(id, 'activate', { expectedSessionVersion }, auth);
export const submitOpnameCount = (id: string, body: SubmitOpnameCountBody, auth: Auth) => action<Record<string, unknown>>(id, 'counts', body, auth);
export const submitOpnameReviewCoverage = (id: string, expectedSessionVersion: number, auth: Auth) => action<OpnameSessionDetail>(id, 'submit-review', { expectedSessionVersion }, auth);
export const approveOpnameReview = (id: string, expectedSessionVersion: number, auth: Auth) => action<OpnameSessionDetail>(id, 'approve-review', { expectedSessionVersion }, auth);
export const postOpnameSession = (id: string, body: PostOpnameSessionBody, auth: Auth) => action<unknown>(id, 'post', body, auth);
export const cancelOpnameSession = (id: string, body: OpnameReasonBody, auth: Auth) => action<OpnameSessionDetail>(id, 'cancel', body, auth);
export const recountOpnameLine = (id: string, lineId: string, body: OpnameReasonBody, auth: Auth) => apiPost<OpnameSessionDetail>(`/api/opname/sessions/${enc(id)}/lines/${enc(lineId)}/recount`, body, auth);
export const decideOpnameLine = (id: string, lineId: string, body: DecideOpnameLineBody, auth: Auth) => apiPost<OpnameSessionDetail>(`/api/opname/sessions/${enc(id)}/lines/${enc(lineId)}/decision`, body, auth);
