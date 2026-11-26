// In-memory BlobStore for unit tests of code that stores files. Same semantics as the Garage adapter.
import { type BlobStore, blobKey } from "./blob-store.ts";
import { meter } from "./meter.ts";

export function createMemoryBlobStore(): BlobStore {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    async put(body, options) {
      const metered = meter(body, options.maxBytes);
      const parts: Uint8Array[] = [];
      for await (const chunk of metered.chunks) parts.push(chunk);
      const { sha256, size } = metered.result();
      const key = blobKey(options.workspaceId, sha256);
      const created = !objects.has(key);
      if (created) objects.set(key, { bytes: Buffer.concat(parts), contentType: options.contentType });
      return { key, sha256, size, created };
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        body: new Blob([object.bytes]).stream(),
        size: object.bytes.byteLength,
        contentType: object.contentType,
      };
    },
    async exists(key) {
      return objects.has(key);
    },
    async delete(key) {
      objects.delete(key);
    },
    async ping() {},
  };
}
