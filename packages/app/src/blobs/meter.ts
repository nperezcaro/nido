// Passes a stream through while hashing (sha256) and counting it. Throws BlobTooLargeError as soon as the count
// passes the limit, which also stops the source: the rest of an oversized upload is never read.
import { createHash } from "node:crypto";
import { type BlobBody, BlobTooLargeError } from "./blob-store.ts";

export interface Metered {
  chunks: AsyncIterable<Uint8Array>;
  /** Valid once `chunks` has been fully consumed. */
  result(): { sha256: string; size: number };
}

export function meter(body: BlobBody, maxBytes: number): Metered {
  const hash = createHash("sha256");
  let size = 0;
  async function* chunks(): AsyncIterable<Uint8Array> {
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new BlobTooLargeError(maxBytes);
      hash.update(chunk);
      yield chunk;
    }
  }
  return { chunks: chunks(), result: () => ({ sha256: hash.digest("hex"), size }) };
}
