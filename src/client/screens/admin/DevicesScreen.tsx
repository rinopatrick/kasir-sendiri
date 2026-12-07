import { useEffect, useRef, useState } from 'react';
import { createAdminDeviceEnrollment, listAdminDevices, revokeAdminDevice } from '../../admin-api.ts';
import { actorScopeKey, hasPermission, humanizeApiError } from '../../auth.ts';
import { formatDateTime } from '../../format.ts';
import type { AdminDevice, AuthMe, DeviceEnrollmentResponse, DeviceType, LocationRow } from '../../types.ts';
import { focusIdFromSearch } from './admin-model.ts';
import { AdminLocationControl } from './AdminLocationControl.tsx';
import {
  REVOKE_DEVICE_CONFIRMATION_COPY,
  captureFreshEnrollmentResponse,
  deviceRevokeSubmission,
  deviceStatusLabel,
  deviceTypeLabel,
  retireFreshEnrollmentResponse,
  visibleEnrollmentCode,
} from './device-model.ts';
import { useAdminDetailFocus } from './useAdminDetailFocus.ts';

function upsertDevice(devices: readonly AdminDevice[], updated: AdminDevice): AdminDevice[] {
  const exists = devices.some((device) => device.id === updated.id);
  const next = exists ? devices.map((device) => device.id === updated.id ? updated : device) : [...devices, updated];
  return next.sort((left, right) => left.enrolledAt.localeCompare(right.enrolledAt) || left.id.localeCompare(right.id));
}

function deviceLocationLabel(locations: readonly LocationRow[], locationId: number | null): string {
  if (locationId === null) return 'tanpa lokasi';
  return locations.find((location) => location.id === locationId)?.name ?? `lokasi ID ${locationId}`;
}

function parseDeviceLocation(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d+$/u.test(trimmed)) return { ok: false, error: 'ID lokasi perangkat harus berupa bilangan bulat positif.' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) return { ok: false, error: 'ID lokasi perangkat harus berupa bilangan bulat positif.' };
  return { ok: true, value };
}

function CreateEnrollmentForm({ me, locations }: { me: AuthMe; locations: readonly LocationRow[] }) {
  const [deviceName, setDeviceName] = useState('');
  const [deviceType, setDeviceType] = useState<DeviceType>('counter');
  const [locationIdText, setLocationIdText] = useState('');
  const [freshEnrollment, setFreshEnrollment] = useState<DeviceEnrollmentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deviceNameRef = useRef<HTMLInputElement | null>(null);
  const closeSecretRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (freshEnrollment !== null) closeSecretRef.current?.focus();
  }, [freshEnrollment]);

  function clearForm(): void {
    setDeviceName('');
    setDeviceType('counter');
    setLocationIdText('');
    setError(null);
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const locationId = parseDeviceLocation(locationIdText);
    if (!locationId.ok) {
      setError(locationId.error);
      return;
    }
    if (deviceName.trim() === '') {
      setError('Nama perangkat wajib diisi.');
      return;
    }
    if (deviceType === 'counter' && locationId.value === null) {
      setError('Perangkat counter wajib terikat ke lokasi.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await createAdminDeviceEnrollment({
        deviceName: deviceName.trim(),
        deviceType,
        locationId: locationId.value,
      }, me.csrfToken);
      setFreshEnrollment(captureFreshEnrollmentResponse(response));
      clearForm();
    } catch (err) {
      setError(humanizeApiError(err, 'Enrollment perangkat belum dibuat. Periksa isian, lalu coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  function dismissEnrollment(): void {
    if (freshEnrollment !== null) retireFreshEnrollmentResponse(freshEnrollment);
    setFreshEnrollment(null);
    window.setTimeout(() => deviceNameRef.current?.focus(), 0);
  }

  const visibleCode = visibleEnrollmentCode(freshEnrollment, freshEnrollment?.enrollmentId ?? null);

  return <>
    {freshEnrollment !== null && <div className="secret-result" role="group" aria-labelledby="enrollment-secret-title">
      <h4 id="enrollment-secret-title">Kode enrollment baru</h4>
      <p>Kode plaintext hanya ada pada respons pembuatan ini. Salin sekarang dan masukkan di perangkat sebelum kedaluwarsa; server tidak pernah mengembalikannya lagi.</p>
      <dl className="admin-summary">
        <div><dt>Enrollment</dt><dd><code>{freshEnrollment.enrollmentId}</code></dd></div>
        <div><dt>Kedaluwarsa</dt><dd>{formatDateTime(freshEnrollment.expiresAt)}</dd></div>
      </dl>
      {visibleCode !== null
        ? <output className="secret-output" aria-label="Kode enrollment plaintext">{visibleCode}</output>
        : <p className="admin-warning">Kode tidak dapat ditampilkan lagi karena objek respons segar tidak tersedia. Buat enrollment baru bila kode belum disalin.</p>}
      <button ref={closeSecretRef} type="button" onClick={dismissEnrollment}>Sudah disalin, hapus tampilan kode</button>
    </div>}
    {freshEnrollment === null && <form className="admin-form" onSubmit={submit}>
      <div className="admin-field-grid">
        <label>Nama perangkat<input ref={deviceNameRef} value={deviceName} autoComplete="off" maxLength={128} onChange={(event) => setDeviceName(event.target.value)} required /></label>
        <label>Jenis perangkat<select value={deviceType} onChange={(event) => setDeviceType(event.target.value as DeviceType)}>
          <option value="counter">Counter</option>
          <option value="backoffice">Backoffice</option>
          <option value="owner_remote">Owner remote</option>
        </select></label>
        <AdminLocationControl
          label="Lokasi perangkat"
          blankLabel="Tanpa lokasi"
          value={locationIdText}
          locations={locations}
          emptyInputPlaceholder="kosong = tanpa lokasi"
          onChange={setLocationIdText}
        />
      </div>
      <p className="field-help">Counter wajib punya lokasi; backoffice/owner remote dapat tanpa lokasi. Server memeriksa keberadaan lokasi dan scope wewenang lagi.</p>
      <button type="submit" disabled={busy}>{busy ? 'Membuat…' : 'Buat kode enrollment'}</button>
      {error && <p className="error-banner" role="alert">{error}</p>}
    </form>}
  </>;
}

function RevokeDevicePanel({ device, me, onRevoked }: {
  device: AdminDevice;
  me: AuthMe;
  onRevoked: (device: AdminDevice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement | null>(null);

  function clear(): void {
    setReason('');
    setConfirmation('');
    setError(null);
  }

  function cancel(): void {
    setOpen(false);
    clear();
    window.setTimeout(() => openButtonRef.current?.focus(), 0);
  }

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const submission = deviceRevokeSubmission({ reason, confirmation });
    if (!submission.ok) {
      setError(submission.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await revokeAdminDevice(device.id, submission.body.reason, me.csrfToken);
      setOpen(false);
      clear();
      onRevoked(updated);
    } catch (err) {
      setError(humanizeApiError(err, 'Perangkat belum dicabut. Coba lagi.'));
    } finally {
      setBusy(false);
    }
  }

  return <div className="admin-action-block">
    {!open ? <button ref={openButtonRef} type="button" onClick={() => { setOpen(true); setError(null); }}>Cabut perangkat</button> : <form className="admin-form" onSubmit={submit}>
      <p className="admin-warning">Pencabutan langsung mencabut sesi pada perangkat ini dan tidak dapat dibatalkan dari layar ini. Aksi teraudit; ketik konfirmasi exact untuk melanjutkan.</p>
      {device.id === me.deviceId && <p className="admin-warning">Ini adalah perangkat yang sedang Anda pakai. Setelah dicabut, sesi Anda sendiri akan ikut berakhir.</p>}
      <label>Alasan pencabutan<input autoFocus value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} required /></label>
      <label>Ketik persis <strong>{REVOKE_DEVICE_CONFIRMATION_COPY}</strong><input value={confirmation} autoComplete="off" onChange={(event) => setConfirmation(event.target.value)} required /></label>
      <div className="admin-button-row">
        <button type="submit" disabled={busy}>{busy ? 'Mencabut…' : 'Cabut perangkat'}</button>
        <button type="button" className="secondary-action" disabled={busy} onClick={cancel}>Batal</button>
      </div>
    </form>}
    {error && <p className="error-banner" role="alert">{error}</p>}
  </div>;
}

export function DevicesScreen({ me, locations, routeSearch }: { me: AuthMe; locations: readonly LocationRow[]; routeSearch: string }) {
  const scopeKey = actorScopeKey(me);
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(() => focusIdFromSearch(routeSearch));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadGeneration, setReloadGeneration] = useState(0);
  const { detailHeadingRef, focusDetailSoon } = useAdminDetailFocus();
  const canManageDevices = hasPermission(me, 'auth.device.manage');

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setError(null);
      try {
        const rows = await listAdminDevices();
        if (cancelled) return;
        setDevices(rows);
        setSelectedDeviceId((current) => current !== null && rows.some((device) => device.id === current)
          ? current
          : rows[0]?.id ?? null);
      } catch (err) {
        if (!cancelled) setError(humanizeApiError(err, 'Gagal memuat daftar perangkat.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
    // scopeKey is the explicit invalidation boundary for actor/user/device/permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, reloadGeneration]);

  // Audit drill-down deep-links carry the exact object id in the focus route
  // parameter. Applying it is selection-only: if the device is not visible in
  // this actor's rows the ordinary load reconciliation falls back honestly.
  useEffect(() => {
    const focus = focusIdFromSearch(routeSearch);
    if (focus !== null) setSelectedDeviceId(focus);
  }, [routeSearch]);

  const selectedDevice = devices.find((device) => device.id === selectedDeviceId) ?? null;

  function deviceRevoked(updated: AdminDevice): void {
    setDevices((current) => upsertDevice(current, updated));
    setNotice(`Perangkat ${updated.name} dicabut; sesi perangkat itu sudah dicabut server.`);
    setError(null);
    focusDetailSoon();
  }

  return <section className="module-screen admin-screen">
    <h1>Perangkat</h1>
    <p className="admin-copy">Administrasi enrollment dan pencabutan perangkat. Kode enrollment plaintext hanya tampil sekali pada respons pembuatan; server tetap menjadi otoritas scope, status perangkat, dan pencabutan sesi.</p>
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {error && <p className="error-banner" role="alert">{error}</p>}
    {locations.length === 0 && <p className="field-help">Catalog nama lokasi tidak tersedia untuk akun ini. ID lokasi ditampilkan dan diinput apa adanya; layar tidak membuat fetch bootstrap yang tidak diizinkan.</p>}
    <div className="admin-layout">
      <div className="admin-list-panel">
        <div className="admin-section-heading">
          <h2>Daftar perangkat</h2>
          <button type="button" className="secondary-action" disabled={loading} onClick={() => setReloadGeneration((generation) => generation + 1)}>{loading ? 'Memuat…' : 'Muat ulang'}</button>
        </div>
        {canManageDevices && <section className="admin-subpanel" aria-labelledby="create-enrollment-title">
          <h3 id="create-enrollment-title">Buat enrollment</h3>
          <CreateEnrollmentForm me={me} locations={locations} />
        </section>}
        {!canManageDevices && <p className="field-help">Enrollment dan pencabutan disembunyikan karena akun ini tidak punya <code>auth.device.manage</code>.</p>}
        {loading && devices.length === 0 && <p className="loading" role="status">Memuat daftar perangkat…</p>}
        {devices.length > 0 && <div className="table-scroll" role="region" aria-label="Daftar perangkat" tabIndex={0}><table className="dense-table small admin-devices-table">
          <thead><tr><th>Nama</th><th>Jenis</th><th>Lokasi</th><th>Status</th><th>Didaftarkan</th><th>Aksi</th></tr></thead>
          <tbody>{devices.map((device) => <tr key={device.id} className={device.id === selectedDeviceId ? 'admin-row-selected' : undefined}>
            <td>{device.name}{device.id === me.deviceId ? <span className="muted"> · perangkat ini</span> : null}<br /><code>{device.id}</code></td>
            <td>{deviceTypeLabel(device.type)}</td>
            <td>{deviceLocationLabel(locations, device.locationId)}</td>
            <td>{deviceStatusLabel(device.status)}</td>
            <td>{formatDateTime(device.enrolledAt)}</td>
            <td><button type="button" aria-label={`Kelola perangkat ${device.name}`} onClick={() => { setSelectedDeviceId(device.id); focusDetailSoon(); }}>Kelola</button></td>
          </tr>)}</tbody>
        </table></div>}
        {!loading && devices.length === 0 && !error && <p className="empty-state">Belum ada perangkat ter-enroll.</p>}
      </div>

      <aside className="admin-detail-panel" aria-label="Detail perangkat">
        {selectedDevice === null ? <p className="empty-state">Pilih perangkat untuk melihat detail dan aksi pencabutan.</p> : <>
          <h2 ref={detailHeadingRef} tabIndex={-1}>Detail {selectedDevice.name}</h2>
          <dl className="admin-summary">
            <div><dt>ID</dt><dd><code>{selectedDevice.id}</code></dd></div>
            <div><dt>Jenis</dt><dd>{deviceTypeLabel(selectedDevice.type)}</dd></div>
            <div><dt>Lokasi</dt><dd>{deviceLocationLabel(locations, selectedDevice.locationId)}</dd></div>
            <div><dt>Status</dt><dd>{deviceStatusLabel(selectedDevice.status)}</dd></div>
            <div><dt>Didaftarkan oleh</dt><dd>{selectedDevice.enrolledBy ?? '—'}</dd></div>
            <div><dt>Didaftarkan pada</dt><dd>{formatDateTime(selectedDevice.enrolledAt)}</dd></div>
            {selectedDevice.revokedAt !== null && <div><dt>Dicabut pada</dt><dd>{formatDateTime(selectedDevice.revokedAt)}</dd></div>}
            {selectedDevice.revocationReason !== null && <div><dt>Alasan pencabutan</dt><dd>{selectedDevice.revocationReason}</dd></div>}
          </dl>
          {canManageDevices && selectedDevice.status === 'active' && <section className="admin-subpanel" aria-labelledby="revoke-device-title">
            <h3 id="revoke-device-title">Pencabutan perangkat</h3>
            <RevokeDevicePanel device={selectedDevice} me={me} onRevoked={deviceRevoked} />
          </section>}
          {selectedDevice.status === 'revoked' && <p className="field-help">Perangkat ini sudah dicabut. Pencabutan ulang oleh server bersifat idempotent, tetapi tidak ada aksi baru yang perlu ditawarkan di sini.</p>}
        </>}
      </aside>
    </div>
  </section>;
}
