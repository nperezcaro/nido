// File bytes (ADR-009). Content-addressed per workspace: the key is `<workspaceId>/<sha256 hex>`, so identical
// content in a workspace is stored once. Sizes are enforced while streaming; nothing is buffered whole.

export type BlobBody = ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;

export interface PutOptions {
  workspaceId: string;
  contentType: string;
  /** Reject (and store nothing) once the stream passes this many bytes. */
  maxBytes: number;
}

export interface StoredBlob {
  key: string;
  /** Lowercase hex. */
  sha256: string;
  size: number;
  /** false when this exact content already existed in the workspace (nothing new was stored). */
  created: boolean;
}

export interface BlobObject {
  body: ReadableStream<Uint8Array>;
  size: number;
  contentType: string;
}

export interface BlobStore {
  put(body: BlobBody, options: PutOptions): Promise<StoredBlob>;
  get(key: string): Promise<BlobObject | null>;
  exists(key: string): Promise<boolean>;
  /** Idempotent: deleting a missing key is fine. */
  delete(key: string): Promise<void>;
  /** Readiness: the store answers with valid credentials. */
  ping(): Promise<void>;
}

export class BlobTooLargeError extends Error {
  override readonly name = "BlobTooLargeError";
  readonly code = "blob_too_large";
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`upload exceeds ${maxBytes} bytes`);
    this.maxBytes = maxBytes;
  }
}

export function blobKey(workspaceId: string, sha256: string): string {
  return `${workspaceId}/${sha256}`;
}
