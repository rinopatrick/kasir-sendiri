import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listAuditEvents } from '../../approval-audit-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import { TableScrollRegion } from '../../TableScrollRegion.tsx';
import type { AuditEventRow, AuthMe, LocationRow } from '../../types.ts';
import {
  auditFilterDraftFromSearch,
  auditObjectDrillTarget,
  auditOutcomeLabel,
  auditPayloadViewModel,
  createAuditSearchRunner,
  emptyAuditFilterDraft,
  reconcileAuditSelection,
  serializeAuditFilterDraft,
  type AuditFilterDraft,
} from './audit-model.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';
import {
  deviceReferenceLabel,
  locationReferenceLabel,
  useIdentityCatalogs,
  userReferenceLabel,
} from './useIdentityCatalogs.ts';

function patchDraft(patch: Partial<AuditFilterDraft>): (current: AuditFilterDraft) => AuditFilterDraft {
  return (current) => ({ ...current, ...patch });
}

function AuditPayloadPanel({ title, panelId, json }: { title: string; panelId: string; json: string | null }) {
  const view = auditPayloadViewModel(json);
  return <section className="admin-subpanel" aria-labelledby={panelId}>
    <h3 id={panelId}>{title}</h3>
    {view.state === 'empty' && <p className="empty-state">Tidak ada payload.</p>}
    {view.state === 'invalid' && <p className="error-banner" role="alert">{view.error}</p>}
    {view.state === 'valid' && view.text !== null && <pre className="audit-json"><code>{view.text}</code></pre>}
  </section>;
}

export function AuditScreen({ me, locations, routeSearch, operationalCatalogsLoading }: {
  me: AuthMe;
  locations: readonly LocationRow[] | null;
  routeSearch: string;
  operationalCatalogsLoading: boolean;
}) {
  const scopeKey = actorScopeKey(me);
  const catalogs = useIdentityCatalogs(me);
  const [draft, setDraft] = useState<AuditFilterDraft>(() => auditFilterDraftFromSearch(routeSearch));
  const [events, setEvents] = useState<AuditEventRow[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const filterSubmitRef = useRef<HTMLButtonElement | null>(null);
  const suppressNextRouteEffectRef = useRef(false);
  const selectedRowButtonRef = useRef<HTMLButtonElement | null>(null);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();

  // Every search — manual filter, deep-link/hash transition, reset, reload —
  // funnels through one generation-guarded runner. Only the newest started
  // request may settle events/error/loading/selection; superseded completions
  // are dropped deterministically instead of overwriting newer filter results
  // in whichever order the network happens to answer.
  const searchRunner = useMemo(() => createAuditSearchRunner({
    fetchEvents: listAuditEvents,
    applyOutcome: (outcome) => {
      if (outcome.type === 'success') {
        setEvents(outcome.rows);
        setSelectedEventId((current) => reconcileAuditSelection(outcome.rows, current));
      } else {
        setError(humanizeApiError(outcome.error, 'Gagal memuat audit. Periksa filter, lalu coba lagi.'));
      }
    },
    applyLoading: setLoading,
  }), []);

  useEffect(() => () => searchRunner.invalidate(), [searchRunner]);

  const executeSearch = useCallback(async (candidate: AuditFilterDraft): Promise<boolean> => {
    const serialized = serializeAuditFilterDraft(candidate);
    if (!serialized.ok) {
      setFilterError(serialized.error);
      return false;
    }
    setError(null);
    setFilterError(null);
    return searchRunner.search(serialized.query);
  }, [searchRunner]);

  useEffect(() => {
    if (suppressNextRouteEffectRef.current) {
      suppressNextRouteEffectRef.current = false;
      return;
    }
    const nextDraft = auditFilterDraftFromSearch(routeSearch);
    setDraft(nextDraft);
    void executeSearch(nextDraft);
    // scopeKey is the explicit invalidation boundary for actor/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, routeSearch, executeSearch]);

  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? null;
  const locationRows = locations ?? [];

  async function submitFilter(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const serialized = serializeAuditFilterDraft(draft);
    if (!serialized.ok) {
      setFilterError(serialized.error);
    } else if (serialized.query !== routeSearch) {
      // Hash query parameters are the clean deep-link/audit-drill contract.
      // Keep the base path exactly #/audit and let the route effect perform the
      // same serialized search, so manual filtering and drill links share one
      // source of truth and browser back/forward remains meaningful.
      window.location.hash = `#/audit${serialized.query === '' ? '' : `?${serialized.query}`}`;
    } else {
      await executeSearch(draft);
    }
    // Applying a filter must not strand keyboard focus in a rerendered table or
    // detail panel. The submit control normally remains connected; if validation
    // or results changed the tree, focus returns to that stable control.
    window.setTimeout(() => {
      if (activeElement !== null && activeElement.isConnected) activeElement.focus();
      else filterSubmitRef.current?.focus();
    }, 0);
  }

  function resetFilters(): void {
    setDraft(emptyAuditFilterDraft);
    if (routeSearch !== '') {
      // This reset initiated the hash transition itself. Applying the empty
      // draft and search immediately avoids a race where the hash effect could
      // overwrite keystrokes made while the transition is being delivered.
      suppressNextRouteEffectRef.current = true;
      window.location.hash = '#/audit';
    }
    void executeSearch(emptyAuditFilterDraft);
    window.setTimeout(() => filterSubmitRef.current?.focus(), 0);
  }

  function selectEvent(eventId: number): void {
    setSelectedEventId(eventId);
    focusDetailSoon();
  }

  function returnFocusToRow(): void {
    selectedRowButtonRef.current?.focus();
  }

  return <section className="module-screen admin-screen">
    <h1>Audit</h1>
    <p className="admin-copy">Jejak audit append-only yang sudah diredaksi server. Filter dikirim sebagai query exact; viewer juga fail-closed terhadap JSON malformed dan key yang tampak seperti secret.</p>
    {catalogs.error && <p className="error-banner" role="alert">{catalogs.error}</p>}
    {catalogs.unavailableExplanation && <p className="field-help">{catalogs.unavailableExplanation}</p>}
    {locations === null && operationalCatalogsLoading && <p className="loading" role="status">Memuat katalog lokasi operasional…</p>}
    {locations === null && !operationalCatalogsLoading && <p className="field-help">Katalog nama lokasi dari bootstrap operasional tidak tersedia untuk akun atau scope ini. ID lokasi exact ditampilkan apa adanya; layar tidak membuat request bootstrap yang tidak diizinkan.</p>}

    <form className="admin-form" onSubmit={submitFilter} aria-labelledby="audit-filter-title">
      <h2 id="audit-filter-title">Filter audit</h2>
      <div className="admin-field-grid">
        <label>Action exact<input value={draft.action} maxLength={500} autoComplete="off" onChange={(event) => setDraft(patchDraft({ action: event.target.value }))} /></label>
        <label>Prefix action<input value={draft.actionPrefix} maxLength={500} autoComplete="off" onChange={(event) => setDraft(patchDraft({ actionPrefix: event.target.value }))} /></label>
        <label>Actor user ID<input value={draft.actorUserId} maxLength={500} autoComplete="off" onChange={(event) => setDraft(patchDraft({ actorUserId: event.target.value }))} /></label>
        <label>Object type<input value={draft.objectType} maxLength={500} autoComplete="off" onChange={(event) => setDraft(patchDraft({ objectType: event.target.value }))} /></label>
        <label>Object ID<input value={draft.objectId} maxLength={500} autoComplete="off" onChange={(event) => setDraft(patchDraft({ objectId: event.target.value }))} /></label>
        <label>Outcome<select value={draft.outcome} onChange={(event) => setDraft(patchDraft({ outcome: event.target.value }))}>
          <option value="">semua outcome</option>
          <option value="success">success</option>
          <option value="denied">denied</option>
          <option value="error">error</option>
        </select></label>
        <label>Dari tanggal<input type="datetime-local" value={draft.occurredFrom} onChange={(event) => setDraft(patchDraft({ occurredFrom: event.target.value }))} /></label>
        <label>Sampai tanggal<input type="datetime-local" value={draft.occurredTo} onChange={(event) => setDraft(patchDraft({ occurredTo: event.target.value }))} /></label>
        <label>Limit<input type="number" min="1" max="200" step="1" value={draft.limit} onChange={(event) => setDraft(patchDraft({ limit: event.target.value }))} /></label>
      </div>
      <div className="admin-button-row">
        <button ref={filterSubmitRef} type="submit" disabled={loading}>{loading ? 'Memuat…' : 'Terapkan filter'}</button>
        <button type="button" className="secondary-action" disabled={loading} onClick={resetFilters}>Reset filter</button>
        <button type="button" className="secondary-action" disabled={loading} onClick={() => {
          void executeSearch(draft);
          window.setTimeout(() => filterSubmitRef.current?.focus(), 0);
        }}>Muat ulang</button>
      </div>
      {filterError && <p className="error-banner" role="alert">{filterError}</p>}
    </form>

    {error && <p className="error-banner" role="alert">{error}</p>}
    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading"><h2>Event audit</h2>{loading && <p className="loading" role="status">Memuat audit…</p>}</div>
        {events.length > 0 && <TableScrollRegion label="Daftar event audit"><table className="dense-table small">
          <thead><tr><th>Seq</th><th>Waktu</th><th>Actor</th><th>Device</th><th>Action</th><th>Object</th><th>Outcome</th><th>Aksi</th></tr></thead>
          <tbody>{events.map((event) => <tr key={event.id} className={event.id === selectedEventId ? 'admin-row-selected' : undefined}>
            <td className="num">{event.id}</td>
            <td>{formatDateTime(event.occurredAt)}</td>
            <td>{userReferenceLabel(event.actorUserId, catalogs.users)}</td>
            <td>{deviceReferenceLabel(event.actorDeviceId, catalogs.devices)}</td>
            <td><code>{event.action}</code></td>
            <td>{event.objectType === null ? '—' : <><code>{event.objectType}</code><br /><code>{event.objectId ?? '—'}</code></>}</td>
            <td>{auditOutcomeLabel(event.outcome)}</td>
            <td><button
              ref={event.id === selectedEventId ? selectedRowButtonRef : undefined}
              type="button"
              aria-label={`Buka detail event audit ${event.id}`}
              onClick={() => selectEvent(event.id)}
            >Detail</button></td>
          </tr>)}</tbody>
        </table></TableScrollRegion>}
        {!loading && events.length === 0 && !error && !filterError && <p className="empty-state">Tidak ada event audit yang cocok dengan filter.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail event audit">
        {selectedEvent === null ? <p className="empty-state">Pilih event audit untuk melihat detail payload.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Event audit #{selectedEvent.id}</h2>
          <div className="admin-button-row"><button type="button" className="secondary-action" onClick={returnFocusToRow}>Kembali ke baris tabel</button></div>
          <dl className="admin-summary">
            <div><dt>Sequence</dt><dd>{selectedEvent.id}</dd></div>
            <div><dt>Waktu</dt><dd>{formatDateTime(selectedEvent.occurredAt)}</dd></div>
            <div><dt>Actor</dt><dd>{userReferenceLabel(selectedEvent.actorUserId, catalogs.users)}</dd></div>
            <div><dt>Device</dt><dd>{deviceReferenceLabel(selectedEvent.actorDeviceId, catalogs.devices)}</dd></div>
            <div><dt>Lokasi</dt><dd>{locationReferenceLabel(selectedEvent.locationId, locationRows)}</dd></div>
            <div><dt>Remote</dt><dd>{selectedEvent.isRemote === null ? '—' : selectedEvent.isRemote ? 'ya' : 'tidak'}</dd></div>
            <div><dt>Action</dt><dd><code>{selectedEvent.action}</code></dd></div>
            <div><dt>Object</dt><dd>{selectedEvent.objectType === null ? '—' : <><code>{selectedEvent.objectType}</code> / <code>{selectedEvent.objectId ?? '—'}</code></>}</dd></div>
            <div><dt>Outcome</dt><dd>{auditOutcomeLabel(selectedEvent.outcome)} <code>{selectedEvent.outcome}</code></dd></div>
            <div><dt>Alasan</dt><dd>{selectedEvent.reason ?? '—'}</dd></div>
            <div><dt>Approval</dt><dd>{selectedEvent.approvalId ?? '—'}</dd></div>
            <div><dt>Correlation</dt><dd>{selectedEvent.correlationId ?? '—'}</dd></div>
          </dl>
          <ObjectDrillLink event={selectedEvent} me={me} />
          <AuditPayloadPanel title="Before redacted" panelId="audit-payload-before" json={selectedEvent.beforeJson} />
          <AuditPayloadPanel title="After redacted" panelId="audit-payload-after" json={selectedEvent.afterJson} />
        </>}
      </aside>
    </div>
  </section>;
}

function ObjectDrillLink({ event, me }: { event: AuditEventRow; me: AuthMe }) {
  const target = auditObjectDrillTarget(event);
  if (target === null) return null;
  const allowed = hasPermission(me, target.requiredPermission);
  return <section className="admin-subpanel" aria-labelledby="audit-object-drill-title">
    <h3 id="audit-object-drill-title">Drill-down object</h3>
    {allowed
      ? <p><a href={target.href}>{target.label}</a></p>
      : <p className="field-help">Link drill-down disembunyikan karena akun ini tidak punya <code>{target.requiredPermission}</code>. Object exact tetap tercantum pada detail event.</p>}
  </section>;
}
