import { useEffect, useMemo, useState } from 'react';
import { ApiError, type AuthMe, type Bootstrap, type ItemRow } from '../types.ts';
import { actorScopeKey, humanizeApiError } from '../auth.ts';
import { formatDateTime, rupiahAccountingMinor } from '../format.ts';
import * as api from '../opname-api.ts';
import { requestApproval } from '../approval-audit-api.ts';
import { canonicalCountInput, countInputProblem, countProgress, opnameCapabilities, opnameErrorCopy, visibleBookkeeping, valuationTotalState, type OpnameSessionDetail } from './opname-model.ts';
import { clearOpnameCountDraft, opnameCountDraftHasContent, removeOpnameCountLineDraft, restoreOpnameCountDraft, writeOpnameCountDraft, type OpnameCountDraftScope, type OpnameCountLineDraft } from './opname-draft.ts';
import type { KeyValueStorage } from './kasir-draft.ts';

type Draft = { qty: string; note: string; zeroConfirmed: boolean; key: string; state?: 'idle'|'saving'|'unknown'|'saved'; error?: string; reviewReason?: api.OpnameReasonCode; reviewNote?: string; savedAt?: string };
type ApprovalHandoffState = { actionType: string; reason: string; payload: Record<string, unknown> };
function payloadField(payload: Record<string, unknown>, key: string): string { const value=payload[key]; return typeof value==='string'||typeof value==='number' ? String(value) : '—'; }
const newKey = () => crypto.randomUUID();
const draftFor = (): Draft => ({ qty:'', note:'', zeroConfirmed:false, key:newKey(), state:'idle', reviewReason:'selisih_opname', reviewNote:'' });
function localDraftStorage(): KeyValueStorage | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage; } catch { return null; }
}
function errorCopy(error: unknown): string {
  return opnameErrorCopy(error instanceof ApiError ? error : null, () => humanizeApiError(error, 'Aksi opname gagal.'));
}
export function OpnameScreen({ bootstrap, me }: { bootstrap: Bootstrap; me: AuthMe }) {
  const caps = opnameCapabilities(me.permissions);
  const stockRead = me.permissions.includes('inventory.stock.read');
  const costRead = me.permissions.includes('inventory.cost.read');
  const [sessions,setSessions]=useState<import("./opname-model.ts").OpnameSessionSummary[]>([]);
  const [detail,setDetail]=useState<OpnameSessionDetail|null>(null);
  const [locationId,setLocationId]=useState(me.locationId ?? bootstrap.accessibleLocationIds[0] ?? 0);
  const [countMode,setCountMode]=useState<'blind'|'visible'>('blind');
  const [showCreate,setShowCreate]=useState(false);
  const [selectedItems,setSelectedItems]=useState<number[]>([]);
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [notice,setNotice]=useState(''); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const [approvalFocus,setApprovalFocus]=useState<string|null>(null);
  const [approvalHandoff,setApprovalHandoff]=useState<ApprovalHandoffState|null>(null);
  const [approvalHandoffProblem,setApprovalHandoffProblem]=useState('');
  const [sessionReason,setSessionReason]=useState('');
  const [approvalIdInput,setApprovalIdInput]=useState('');
  const [approvalCodeInput,setApprovalCodeInput]=useState('');
  const [cancelArmed,setCancelArmed]=useState(false);
  const [draftRecovery,setDraftRecovery]=useState<{restoredLineCount:number;droppedStaleLineCount:number;savedAt:string|null}|null>(null);
  const locations = bootstrap.locations.filter(l=>bootstrap.accessibleLocationIds.includes(l.id));
  const itemsById = useMemo(()=>new Map<number,ItemRow>(bootstrap.items.map(i=>[i.id,i])),[bootstrap.items]);
  async function refreshList(){ try{setSessions((await api.listOpnameSessions(locationId||undefined)).sessions)}catch(e){setError(humanizeApiError(e,'Gagal memuat sesi opname.'))} }
  function countDraftScope(d:OpnameSessionDetail): OpnameCountDraftScope {
    return { userId:me.userId, deviceId:me.deviceId, locationId:d.locationId, sessionId:d.sessionId };
  }
  function baseDraftsForDetail(d:OpnameSessionDetail, restoredLines:Record<string,OpnameCountLineDraft>={}): Record<string,Draft> {
    return Object.fromEntries(d.lines.map(l=>{
      const base=draftFor();
      const restored=restoredLines[l.id];
      return [l.id,restored?{...base,...restored}:base];
    }));
  }
  async function open(id:string): Promise<boolean>{
    try{
      const d=await api.getOpnameSession(id);
      const storage=localDraftStorage();
      const restored=storage===null?null:restoreOpnameCountDraft(storage,countDraftScope(d),d);
      setDetail(d);
      setDrafts(baseDraftsForDetail(d,restored?.lines??{}));
      setDraftRecovery(restored!==null&&(restored.restoredLineCount>0||restored.droppedStaleLineCount>0)
        ? {restoredLineCount:restored.restoredLineCount,droppedStaleLineCount:restored.droppedStaleLineCount,savedAt:restored.savedAt}
        : null);
      setError('');
      return true
    }catch(e){setError(humanizeApiError(e,'Gagal membuka sesi opname.'));return false}
  }
  useEffect(()=>{ if(caps.read) void refreshList() },[locationId,me.userId]);
  useEffect(()=>{
    setSessions([]); setDetail(null); setDrafts({}); setNotice(''); setError('');
    setApprovalFocus(null); setApprovalHandoff(null); setApprovalHandoffProblem(''); setSessionReason(''); setApprovalIdInput(''); setApprovalCodeInput(''); setCancelArmed(false); setSelectedItems([]); setDraftRecovery(null);
    setLocationId(me.locationId ?? bootstrap.accessibleLocationIds[0] ?? 0);
  },[actorScopeKey(me)]);
  async function run(work:()=>Promise<unknown>,ok:string){ setBusy(true);setError('');setNotice(''); try{await work();await refreshList(); const detailRefreshed = detail ? await open(detail.sessionId) : true; if(detailRefreshed) setNotice(ok); else setDetail(null)}catch(e){setError(errorCopy(e))}finally{setBusy(false)} }
  function create(){ const itemIds=selectedItems.length?selectedItems:bootstrap.items.map(i=>i.id); void run(async()=>{const s=await api.createOpnameSession({locationId,countMode,itemIds,idempotencyKey:newKey()},me);await open(s.sessionId);setShowCreate(false)},'Sesi opname dibuat.') }
  useEffect(()=>{
    if(!detail) return;
    const storage=localDraftStorage();
    if(storage===null) return;
    const scope=countDraftScope(detail);
    const serverLines=new Map(detail.lines.map(line=>[line.id,line]));
    const persistable:Record<string,OpnameCountLineDraft>={};
    for(const [lineId,draft] of Object.entries(drafts)){
      const serverLine=serverLines.get(lineId);
      if(serverLine===undefined||!opnameCountDraftHasContent(draft)) continue;
      persistable[lineId]={
        qty:draft.qty,
        note:draft.note,
        zeroConfirmed:draft.zeroConfirmed,
        key:draft.key,
        sessionVersion:detail.version,
        lineVersion:serverLine.version,
        serverCountedQty:serverLine.countedQty??null,
        savedAt:draft.savedAt??new Date().toISOString(),
      };
    }
    try{
      if(Object.keys(persistable).length===0) clearOpnameCountDraft(storage,scope);
      else writeOpnameCountDraft(storage,scope,persistable);
    }catch{/* durable recovery is best-effort and must never block counting */}
  },[drafts,detail,me.userId,me.deviceId]);
  function setDraft(id:string,patch:Partial<Draft>){
    const contentEdited=['qty','note','zeroConfirmed','key'].some(key=>key in patch);
    setDrafts(d=>({...d,[id]:{...(d[id]??draftFor()),...patch,...(contentEdited?{savedAt:new Date().toISOString()}:{})}}))
  }
  function continueRecoveredCountDraft():void{setDraftRecovery(null)}
  function deleteRecoveredCountDraft():void{
    if(detail){
      const storage=localDraftStorage();
      if(storage!==null) try{clearOpnameCountDraft(storage,countDraftScope(detail))}catch{/* scoped stale data still fails closed */}
      setDrafts(baseDraftsForDetail(detail));
    }
    setDraftRecovery(null);
    setNotice('Draft opname dipulihkan dihapus.');
  }
  async function postWithApprovalHandoff(reason:string): Promise<unknown> {
    setApprovalFocus(null); setApprovalHandoff(null); setApprovalHandoffProblem('');
    if (!detail) return;
    try {
      const approval=approvalIdInput.trim()!==''&&approvalCodeInput.trim()!==''?{approvalId:approvalIdInput.trim(),code:approvalCodeInput.trim()}:undefined;
      return await api.postOpnameSession(detail.sessionId,{expectedSessionVersion:detail.version,idempotencyKey:newKey(),reason,...(approval?{approval}:{})},me);
    } catch (err) {
      const request = err instanceof ApiError ? err.details?.approvalRequest as { actionType?: string; reason?: string; payload?: Record<string, unknown> } | undefined : undefined;
      if (err instanceof ApiError && err.code==='approval_required' && request?.actionType && request.reason && request.payload) {
        const handoff = { actionType:request.actionType, reason:request.reason, payload:request.payload };
        setApprovalHandoff(handoff);
        if (!me.permissions.includes('approval.request')) {
          setApprovalHandoffProblem('Akun ini tidak dapat membuat permintaan approval. Serahkan payload exact ini ke pengguna dengan hak approval.request.');
          return 'approval-handoff-manual';
        }
        try {
          const created = await requestApproval(handoff, me.csrfToken);
          setApprovalFocus(created.approval.id);
          return 'approval-requested';
        } catch {
          setApprovalHandoffProblem('Permintaan approval belum dapat dikonfirmasi server. Cocokkan payload exact ini di UX Persetujuan sebelum mencoba lagi; jangan membuat payload berbeda.');
          return 'approval-request-unconfirmed';
        }
      }
      throw err;
    }
  }
  async function submitPosting(reason:string): Promise<void> {
    if (!detail) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const outcome = await postWithApprovalHandoff(reason);
      if (outcome==='approval-requested') setNotice('Permintaan approval posting dibuat. Menunggu keputusan approver.');
      else if (outcome==='approval-handoff-manual'||outcome==='approval-request-unconfirmed') setNotice('');
      else { setNotice('Posting opname selesai.'); setApprovalIdInput(''); setApprovalCodeInput(''); }
      await refreshList(); await open(detail.sessionId);
    } catch(e){setError(errorCopy(e))} finally{setBusy(false)}
  }
  function saveCount(lineId:string){ if(!detail)return; const d=drafts[lineId]??draftFor(); const problem=countInputProblem(d.qty,d.zeroConfirmed); if(problem){setDraft(lineId,{error:problem==='missing'?'Qty belum diisi; kosong bukan nol.':problem==='invalid'?'Qty harus canonical desimal scale-6.':'Konfirmasi eksplisit bahwa hitungan benar-benar nol.'});return}
    const countedQty=canonicalCountInput(d.qty)!; setDraft(lineId,{state:'saving',error:undefined});
    api.submitOpnameCount(detail.sessionId,{lineId,countedQty,note:d.note||undefined,idempotencyKey:d.key,expectedSessionVersion:detail.version},me)
      .then(async()=>{
        const storage=localDraftStorage();
        if(storage!==null) try{removeOpnameCountLineDraft(storage,countDraftScope(detail),lineId)}catch{/* local cleanup is best-effort */}
        setDraft(lineId,{state:'saved',qty:'',note:'',zeroConfirmed:false,key:newKey(),error:undefined});
        await open(detail.sessionId)
      })
      .catch(e=>{setDraft(lineId,{state:e instanceof ApiError?'idle':'unknown',error:errorCopy(e)})}) }
  const reviewLines = detail?.lines ?? [];
  if(!caps.read) return <section className="module-screen"><h1>Stock Opname</h1><p className="empty-state">Akun ini tidak memiliki akses opname.</p></section>;
  const picker=<div className="opname-item-picker">{bootstrap.items.map(i=><label key={i.id}><input type="checkbox" checked={selectedItems.includes(i.id)} onChange={e=>setSelectedItems(s=>e.target.checked?[...s,i.id]:s.filter(x=>x!==i.id))}/> {i.sku} — {i.name}</label>)}</div>;
  return <section className="module-screen opname-screen"><div className="opname-heading"><div><h1>Stock Opname</h1><p className="muted">Qty exact scale-6; kosong bukan nol.</p></div>{caps.create&&<div className="opname-create"><button type="button" className="primary-action" aria-expanded={showCreate} onClick={()=>setShowCreate(open=>!open)}>Sesi baru</button>{showCreate&&<form className="scan-form" onSubmit={e=>{e.preventDefault();create()}}><label>Lokasi<select value={locationId} onChange={e=>setLocationId(Number(e.target.value))}>{locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Mode<select value={countMode} onChange={e=>setCountMode(e.target.value as 'blind'|'visible')}><option value="blind">Blind count</option><option value="visible">Visible count</option></select></label><fieldset><legend>Item</legend>{picker}<p className="muted">Tanpa pilihan berarti semua item.</p></fieldset><button disabled={busy||!locationId}>Buat draft</button></form>}</div>}</div>
  {draftRecovery&&<section className="draft-recovery-banner" role="status" aria-label="Draft opname dipulihkan"><div className="draft-recovery-copy"><strong>Draft opname dipulihkan.</strong><span>{draftRecovery.restoredLineCount} baris qty belum tersimpan dipulihkan{draftRecovery.droppedStaleLineCount>0?`; ${draftRecovery.droppedStaleLineCount} draft basi dihapus karena server sudah lebih baru`:''}{draftRecovery.savedAt?` · Disimpan ${formatDateTime(draftRecovery.savedAt)}`:''}. Server tetap otoritas; periksa ulang sebelum Simpan.</span></div><div className="draft-recovery-actions"><button type="button" onClick={continueRecoveredCountDraft}>Lanjutkan draft</button><button type="button" className="danger-action" onClick={deleteRecoveredCountDraft}>Hapus draft</button></div></section>}
  {error&&<p className="error-banner" role="alert">{error}</p>}{notice&&<p className="attachment-success" role="status">{notice}</p>}{approvalFocus&&<p className="admin-warning">Posting menunggu keputusan approval untuk payload exact sesi ini. <a href={`#/approvals?focus=${encodeURIComponent(approvalFocus)}`}>Buka approval di UX Persetujuan</a>.</p>}{approvalHandoff&&<aside className="opname-approval-panel" aria-label="Payload approval posting opname"><h2>Approval posting opname</h2><dl><div><dt>Dokumen</dt><dd>{payloadField(approvalHandoff.payload,'documentNo')}</dd></div><div><dt>Sesi</dt><dd><button className="qty-link" onClick={()=>detail&&void open(detail.sessionId)}>{payloadField(approvalHandoff.payload,'sessionId')}</button></dd></div><div><dt>Versi sesi</dt><dd>{payloadField(approvalHandoff.payload,'sessionVersion')}</dd></div><div><dt>Hash review</dt><dd className="opname-hash">{payloadField(approvalHandoff.payload,'reviewPayloadHash')}</dd></div><div><dt>Jumlah baris</dt><dd>{payloadField(approvalHandoff.payload,'lineCount')}</dd></div><div><dt>Adjust nonzero</dt><dd>{payloadField(approvalHandoff.payload,'nonZeroAdjustmentCount')}</dd></div><div><dt>Total variance</dt><dd>{rupiahAccountingMinor(payloadField(approvalHandoff.payload,'totalAbsoluteVarianceMinor'))}</dd></div><div><dt>Alasan</dt><dd>{approvalHandoff.reason}</dd></div></dl>{approvalHandoffProblem&&<p className="error-banner" role="alert">{approvalHandoffProblem}</p>}</aside>}
  {!detail?<div className="table-scroll"><table className="dense-table"><thead><tr><th>Dokumen</th><th>Status</th><th>Mode</th><th className="num">Progress</th><th>Diperbarui</th></tr></thead><tbody>{sessions.map(s=><tr key={s.sessionId}><td><button className="qty-link" onClick={()=>void open(s.sessionId)}>{s.documentNo}</button></td><td>{s.status}</td><td>{s.countMode}</td><td className="num">{countProgress(s)}</td><td>{s.updatedAt?.slice(0,16).replace('T',' ')}</td></tr>)}</tbody></table>{sessions.length===0&&<p className="empty-state">Belum ada sesi opname.</p>}</div>:<>
  <div className="opname-session-head"><button onClick={()=>setDetail(null)}>← Daftar</button><div><h2>{detail.documentNo}</h2><p className="muted">{detail.status} · {detail.countMode} · versi {detail.version} · {countProgress(detail)}</p></div><div className="opname-actions"><label className="opname-session-reason">Alasan posting/pembatalan<input aria-label="Alasan posting atau pembatalan" value={sessionReason} onChange={e=>{setSessionReason(e.target.value);setCancelArmed(false)}}/></label>
  {caps.create&&detail.status==='draft'&&<button disabled={busy} onClick={()=>void run(()=>api.activateOpnameSession(detail.sessionId,detail.version,me),'Sesi aktif.')}>Aktifkan</button>}
  {caps.count&&detail.status==='counting'&&<button disabled={busy} onClick={()=>void run(()=>api.submitOpnameReviewCoverage(detail.sessionId,detail.version,me),'Hitungan dikirim ke review.')}>Kirim review</button>}
  {caps.review&&detail.status==='in_review'&&<button disabled={busy} onClick={()=>void run(()=>api.approveOpnameReview(detail.sessionId,detail.version,me),'Review disetujui.')}>Setujui review</button>}
  {caps.post&&detail.status==='approved'&&<><label className="opname-session-reason">Approval ID<input aria-label="Approval ID posting opname" value={approvalIdInput} onChange={e=>setApprovalIdInput(e.target.value)}/></label><label className="opname-session-reason">Kode approval<input aria-label="Kode approval posting opname" type="password" value={approvalCodeInput} onChange={e=>setApprovalCodeInput(e.target.value)}/></label><button className="primary-action" disabled={busy||sessionReason.trim()===''||((approvalIdInput.trim()==='')!==(approvalCodeInput.trim()===''))} onClick={()=>void submitPosting(sessionReason.trim())}>Posting</button></>}
  {caps.cancel&&!['posted','cancelled'].includes(detail.status)&&<button className="danger-action" disabled={busy||sessionReason.trim()===''} onClick={()=>{if(!cancelArmed){setCancelArmed(true);return}void run(()=>api.cancelOpnameSession(detail.sessionId,{expectedSessionVersion:detail.version,reason:sessionReason.trim()},me),'Sesi dibatalkan.')}}>{cancelArmed?'Konfirmasi batalkan':'Batalkan'}</button>}</div></div>
  <div className="table-scroll"><table className="dense-table opname-table"><thead><tr><th>Item</th><th>Hitung</th><th>Catatan</th><th className="num">Buku</th><th className="num">Variance</th><th className="num">Nilai</th><th>Status/review</th></tr></thead><tbody>{reviewLines.map(line=>{const item=itemsById.get(line.itemId);const d=drafts[line.id]??draftFor();const shown=visibleBookkeeping(line,detail.countMode,stockRead||caps.review,costRead);const canCount=caps.count&&detail.status==='counting'&&line.state!=='posted';const canReview=caps.review&&detail.status==='in_review';return <tr key={line.id}><td data-label="Item"><strong>{item?.sku??`#${line.itemId}`}</strong><br/>{item?.name??'Item'} <span className="muted">/ {line.unitSnapshot}</span></td><td data-label="Hitung">{canCount?<div className="opname-count-cell"><input inputMode="decimal" aria-label={`Qty hitung ${item?.sku??line.id}`} value={d.qty} disabled={d.state==='saving'||d.state==='unknown'} onChange={e=>setDraft(line.id,{qty:e.target.value,state:'idle'})}/><button disabled={d.state==='saving'} onClick={()=>saveCount(line.id)} aria-label={`Simpan hitungan ${item?.sku??line.id}`}>{d.state==='unknown'?'Simpan ulang':'Simpan'}</button><label className="opname-zero"><input type="checkbox" aria-label={`Konfirmasi nol ${item?.sku??line.id}`} checked={d.zeroConfirmed} disabled={d.state==='saving'||d.state==='unknown'} onChange={e=>setDraft(line.id,{zeroConfirmed:e.target.checked})}/> benar-benar nol</label>{line.countedQty&&<span className="muted">terkirim {line.countedQty}</span>}{d.error&&<span className="error-text">{d.error}</span>}</div>:line.countedQty??<span className="muted">belum dihitung</span>}</td><td data-label="Catatan">{canCount?<input aria-label={`Catatan hitung ${item?.sku??line.id}`} value={d.note} disabled={d.state==='saving'||d.state==='unknown'} onChange={e=>setDraft(line.id,{note:e.target.value})}/>:line.reviewNote??'—'}</td><td data-label="Buku" className="num">{shown.bookQty??<span className="muted">disembunyikan</span>}</td><td data-label="Variance" className="num">{shown.varianceQty??<span className="muted">disembunyikan</span>}</td><td data-label="Nilai" className="num">{shown.varianceAmountMinor?rupiahAccountingMinor(shown.varianceAmountMinor):<span className="muted">tidak tersedia</span>}</td><td data-label="Status/review"><strong>{line.state}</strong>{canReview&&<div className="opname-review-actions"><label>Alasan review<select aria-label={`Alasan review ${item?.sku??line.id}`} value={d.reviewReason} onChange={e=>setDraft(line.id,{reviewReason:e.target.value as api.OpnameReasonCode})}><option value="selisih_opname">Selisih opname</option><option value="rusak">Rusak</option><option value="hilang">Hilang</option><option value="expired">Expired</option><option value="koreksi_admin">Koreksi admin</option><option value="lainnya">Lainnya</option></select></label><label>Catatan/alasan review<input aria-label={`Catatan review ${item?.sku??line.id}`} value={d.reviewNote} onChange={e=>setDraft(line.id,{reviewNote:e.target.value})}/></label><div className="opname-review-buttons"><button aria-label={`Recount ${item?.sku??line.id}`} disabled={busy||(d.reviewNote??'').trim()===''} onClick={()=>{const reason=(d.reviewNote??'').trim();if(reason)void run(()=>api.recountOpnameLine(detail.sessionId,line.id,{reason,expectedSessionVersion:detail.version},me),'Recount diminta.')}}>Recount</button><button aria-label={`Terima ${item?.sku??line.id}`} disabled={busy} onClick={()=>void run(()=>api.decideOpnameLine(detail.sessionId,line.id,{decision:'accept',observationId:line.finalObservationId??undefined,reasonCode:d.reviewReason,note:d.reviewNote||undefined,expectedSessionVersion:detail.version},me),'Baris diterima.')}>Terima</button><button aria-label={`Exclude ${item?.sku??line.id}`} disabled={busy} onClick={()=>void run(()=>api.decideOpnameLine(detail.sessionId,line.id,{decision:'exclude',reasonCode:d.reviewReason,note:d.reviewNote||undefined,expectedSessionVersion:detail.version},me),'Baris dikecualikan.')}>Exclude</button></div></div>}</td></tr>})}</tbody></table></div>
  {['in_review','approved','posted'].includes(detail.status)&&valuationTotalState(detail.lines,detail.totalAbsoluteVarianceMinor)!=='hidden'&&<p className="opname-total">Nilai variance review: <strong>{valuationTotalState(detail.lines,detail.totalAbsoluteVarianceMinor)==='unavailable'?'tidak tersedia lengkap':rupiahAccountingMinor(detail.totalAbsoluteVarianceMinor!)}</strong></p>}</>}
  </section>;
}
