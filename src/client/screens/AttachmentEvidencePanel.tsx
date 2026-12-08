import { useEffect, useRef, useState } from 'react';
import { attachmentBytesUrl, createAttachment } from '../api.ts';
import { rupiahExactMinor } from '../format.ts';
import type { AttachmentCaptureSource } from '../types.ts';
import {
  AttachmentNormalizationError,
  attachmentFailureCopy,
  beginNormalization,
  beginUpload,
  browserEvidenceImageCodec,
  cancelDiscard,
  classifyAttachmentUploadFailure,
  confirmDiscard,
  emptyEvidenceState,
  failNormalization,
  failUpload,
  finishNormalization,
  finishUpload,
  hasPendingEvidenceDraft,
  normalizeEvidenceImage,
  requestDiscard,
  selectEvidenceFile,
  type EvidenceUploadState,
  type PaymentEvidenceTarget,
} from './attachment-model.ts';

type EvidenceStateMap = Record<string, EvidenceUploadState>;

function initialEvidenceStates(targets: readonly PaymentEvidenceTarget[]): EvidenceStateMap {
  return Object.fromEntries(targets.map((target) => [target.allocationId, emptyEvidenceState(target.allocationId)]));
}

function normalizedFileName(fileName: string | null): string {
  const base = (fileName ?? 'bukti-pembayaran').replace(/\.[^.]+$/, '').trim() || 'bukti-pembayaran';
  return `${base}.jpg`;
}

function EvidenceFileInputs({ target, disabled, retake, onFile }: {
  target: PaymentEvidenceTarget;
  disabled: boolean;
  retake: boolean;
  onFile: (file: File, captureSource: AttachmentCaptureSource) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  function changed(input: HTMLInputElement, captureSource: AttachmentCaptureSource): void {
    const file = input.files?.[0];
    if (file !== undefined) onFile(file, captureSource);
    input.value = '';
  }
  return <div className="attachment-picker-actions">
    <input
      ref={fileInputRef}
      className="visually-hidden"
      tabIndex={-1}
      type="file"
      accept="image/*"
      aria-label={`Pilih file bukti ${target.channelName}`}
      onChange={(event) => changed(event.currentTarget, 'file_picker')}
    />
    <input
      ref={cameraInputRef}
      className="visually-hidden"
      tabIndex={-1}
      type="file"
      accept="image/*"
      capture="environment"
      aria-label={`Foto bukti ${target.channelName}`}
      onChange={(event) => changed(event.currentTarget, 'mobile_camera')}
    />
    <button type="button" disabled={disabled} aria-label={`Pilih file bukti ${target.channelName}`} onClick={() => fileInputRef.current?.click()}>{retake ? 'Pilih file lain' : 'Pilih file'}</button>
    <button type="button" disabled={disabled} aria-label={`Foto bukti ${target.channelName}`} onClick={() => cameraInputRef.current?.click()}>{retake ? 'Foto ulang' : 'Foto bukti'}</button>
  </div>;
}

export function AttachmentEvidencePanel({ targets, canUpload, csrfToken }: {
  targets: readonly PaymentEvidenceTarget[];
  canUpload: boolean;
  csrfToken: string;
}) {
  const [states, setStates] = useState<EvidenceStateMap>(() => initialEvidenceStates(targets));
  const statesRef = useRef(states);
  const previewUrls = useRef(new Set<string>());

  useEffect(() => {
    statesRef.current = states;
  }, [states]);

  useEffect(() => {
    setStates((current) => Object.fromEntries(targets.map((target) => [
      target.allocationId,
      current[target.allocationId] ?? emptyEvidenceState(target.allocationId),
    ])));
  }, [targets]);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const pending = Object.values(states).some(hasPendingEvidenceDraft);
  useEffect(() => {
    if (!pending) return;
    const warning = 'Ada draft bukti pembayaran yang belum selesai. Tinggalkan halaman?';
    function beforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = warning;
    }
    function navigationClick(event: MouseEvent): void {
      const element = event.target instanceof Element ? event.target : null;
      const anchor = element?.closest('a[href]');
      if (anchor !== null && anchor !== undefined && !window.confirm(warning)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', navigationClick, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', navigationClick, true);
    };
  }, [pending]);

  function releasePreview(url: string | null): void {
    if (url !== null && previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  function updateState(allocationId: string, update: (state: EvidenceUploadState) => EvidenceUploadState): void {
    setStates((current) => {
      const before = current[allocationId] ?? emptyEvidenceState(allocationId);
      const after = update(before);
      if (after === before) return current;
      return { ...current, [allocationId]: after };
    });
  }

  async function fileSelected(target: PaymentEvidenceTarget, file: File, captureSource: AttachmentCaptureSource): Promise<void> {
    const allocationId = target.allocationId;
    releasePreview(statesRef.current[allocationId]?.previewUrl ?? null);
    const idempotencyKey = crypto.randomUUID();
    const previewUrl = URL.createObjectURL(file);
    previewUrls.current.add(previewUrl);
    updateState(allocationId, (state) => selectEvidenceFile(state, { idempotencyKey, fileName: file.name, captureSource, previewUrl }));
    updateState(allocationId, beginNormalization);
    try {
      const normalized = await normalizeEvidenceImage(file, browserEvidenceImageCodec());
      updateState(allocationId, (state) => state.idempotencyKey === idempotencyKey ? finishNormalization(state, normalized) : state);
    } catch (error) {
      const kind = error instanceof AttachmentNormalizationError ? error.kind : 'invalid-image';
      updateState(allocationId, (state) => state.idempotencyKey === idempotencyKey
        ? failNormalization(state, { kind, message: attachmentFailureCopy(kind) })
        : state);
    }
  }

  async function uploadEvidence(target: PaymentEvidenceTarget): Promise<void> {
    const allocationId = target.allocationId;
    const current = statesRef.current[allocationId];
    if (current === undefined) return;
    const state = beginUpload(current);
    if (state === current || state.normalized === null || state.idempotencyKey === null) return;
    updateState(allocationId, () => state);
    try {
      const result = await createAttachment({
        idempotencyKey: state.idempotencyKey,
        target: { type: 'payment_allocation', id: target.allocationId },
        purpose: 'payment_evidence',
        fileName: normalizedFileName(state.fileName),
        captureSource: state.captureSource ?? 'unknown',
        mimeType: 'image/jpeg',
        bytesBase64: state.normalized.bytesBase64,
        normalization: {
          reencoded: true,
          exifStripped: true,
          maxDimensionPx: state.normalized.maxDimensionPx,
          quality: state.normalized.quality,
        },
      }, { csrfToken });
      updateState(allocationId, (latest) => latest.idempotencyKey === state.idempotencyKey ? finishUpload(latest, result) : latest);
    } catch (error) {
      const failure = classifyAttachmentUploadFailure(error);
      updateState(allocationId, (latest) => latest.idempotencyKey === state.idempotencyKey ? failUpload(latest, failure) : latest);
    }
  }

  function discardEvidence(allocationId: string): void {
    releasePreview(statesRef.current[allocationId]?.previewUrl ?? null);
    updateState(allocationId, confirmDiscard);
  }

  return <section className="attachment-evidence-panel" aria-labelledby="attachment-evidence-heading">
    <div className="attachment-panel-heading">
      <div>
        <h2 id="attachment-evidence-heading">Bukti pembayaran non-tunai</h2>
        <p>Opsional. Penjualan tetap tersimpan meskipun bukti belum diupload atau upload gagal.</p>
      </div>
      {!canUpload && <p className="muted">Akun ini tidak punya izin upload bukti.</p>}
    </div>
    <ul className="attachment-target-list">
      {targets.map((target) => {
        const state = states[target.allocationId] ?? emptyEvidenceState(target.allocationId);
        const busy = state.phase === 'normalizing' || state.phase === 'uploading';
        const retake = state.phase !== 'empty';
        const picker = canUpload && !busy && state.phase !== 'success'
          ? <EvidenceFileInputs target={target} disabled={busy} retake={retake} onFile={(file, source) => void fileSelected(target, file, source)} />
          : null;
        const previewUrl = state.phase === 'success' && state.attachmentId !== null
          ? attachmentBytesUrl(state.attachmentId)
          : state.previewUrl;
        return <li className={`attachment-target-row attachment-phase-${state.phase}`} key={target.allocationId}>
          <div className="attachment-target-copy">
            <div className="attachment-target-heading">
              <strong>{target.channelName}</strong>
              <span>{rupiahExactMinor(target.amountMinor)}</span>
              <span className="muted">Alokasi #{target.allocationId}</span>
            </div>
            <p className="attachment-privacy-warning">Foto hanya area bukti pembayaran; hindari wajah/nomor HP yang tidak perlu.</p>
            {state.phase === 'empty' && <p className="muted" aria-live="polite">Belum ada bukti. Penjualan tetap tersimpan.</p>}
            {state.phase === 'normalizing' && <p role="status">Menyiapkan foto bukti…</p>}
            {state.phase === 'ready' && <p role="status">Preview bukti siap. Periksa area bukti sebelum upload.</p>}
            {state.phase === 'uploading' && <p role="status">Mengupload bukti…</p>}
            {(state.phase === 'retryable-error' || state.phase === 'terminal-error') && state.failure !== null && <p className="attachment-error" role="alert">{state.failure.message}</p>}
            {state.phase === 'success' && <div className="attachment-success" role="status">
              <strong>Bukti tersimpan — bukan konfirmasi settlement.</strong>
              <span>Status review: {state.reviewState ?? 'unreviewed'}</span>
              {state.duplicateDetected && <span>{attachmentFailureCopy('duplicate-detected')}</span>}
              {state.duplicateAcrossTargets && <span>Bukti yang sama juga muncul pada target lain.</span>}
            </div>}
            {state.discardConfirmationRequired && <div className="attachment-discard-confirm" role="alert">
              <span>Buang draft bukti ini?</span>
              <button type="button" onClick={() => discardEvidence(target.allocationId)}>Ya, buang draft</button>
              <button type="button" onClick={() => updateState(target.allocationId, cancelDiscard)}>Batal</button>
            </div>}
            <div className="attachment-actions" aria-live="polite">
              {picker}
              {state.phase === 'ready' && <button type="button" className="attachment-primary-action" onClick={() => void uploadEvidence(target)}>Upload bukti</button>}
              {state.phase === 'retryable-error' && <button type="button" className="attachment-primary-action" onClick={() => void uploadEvidence(target)}>Coba lagi</button>}
              {['ready', 'retryable-error', 'terminal-error'].includes(state.phase) && !state.discardConfirmationRequired && <button type="button" onClick={() => updateState(target.allocationId, requestDiscard)}>Buang draft</button>}
            </div>
          </div>
          {previewUrl !== null && previewUrl !== undefined && state.phase !== 'empty' && <figure className="attachment-preview">
            <img src={previewUrl} alt={state.phase === 'success' ? `Bukti pembayaran ${target.channelName} tersimpan` : `Preview bukti ${target.channelName}`} />
            <figcaption>{state.phase === 'success' ? 'Bukti tersimpan' : 'Preview bukti'}</figcaption>
          </figure>}
        </li>;
      })}
    </ul>
  </section>;
}
