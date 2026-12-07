export class AttachmentError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;
  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export type BlobIntegrityFailure = 'missing' | 'hash_mismatch' | 'size_mismatch' | 'path_unsafe';
