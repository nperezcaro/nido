// The BlobStore contract: every implementation (in-memory fake, Garage via S3) must pass the same suite.
import { createHash } from "node:crypto";
import { MiB, maxUploadBytes } from "@nido/domain";
import { describe, expect, it } from "vitest";
import { type BlobStore, BlobTooLargeError } from "./blob-store.ts";

const WS_A = "01937b2e-0000-7000-8000-0000000000a1";
const WS_B = "01937b2e-0000-7000-8000-0000000000a2";

async function* bytes(...chunks: (string | Uint8Array)[]): AsyncIterable<Uint8Array> {
  for (const c of chunks) yield typeof c === "string" ? new TextEncoder().encode(c) : c;
}

/** A stream of `total` bytes in 1 MiB chunks that records how much was actually pulled from it. */
function generated(total: number) {
  const pulled = { bytes: 0 };
  async function* source(): AsyncIterable<Uint8Array> {
    const chunk = new Uint8Array(MiB).fill(7);
    while (pulled.bytes < total) {
      const next = Math.min(MiB, total - pulled.bytes);
      pulled.bytes += next;
      yield next === MiB ? chunk : chunk.subarray(0, next);
    }
  }
  return { body: source(), pulled };
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export function blobStoreContract(name: string, makeStore: () => BlobStore, options: { timeoutMs?: number } = {}) {
  const timeout = options.timeoutMs ?? 5_000;

  describe(`BlobStore contract: ${name}`, () => {
    it("stores a stream and returns its key, sha256 and size; get streams it back", async () => {
      const store = makeStore();
      const stored = await store.put(bytes("hola ", "nido"), {
        workspaceId: WS_A,
        contentType: "text/plain",
        maxBytes: 100,
      });
      expect(stored).toEqual({
        key: `${WS_A}/${sha256("hola nido")}`,
        sha256: sha256("hola nido"),
        size: 9,
        created: true,
      });
      const object = await store.get(stored.key);
      expect(object?.size).toBe(9);
      expect(object?.contentType).toBe("text/plain");
      expect(await readAll(object?.body ?? new ReadableStream())).toBe("hola nido");
    });

    it("stores identical content once per workspace", async () => {
      const store = makeStore();
      const options = { workspaceId: WS_A, contentType: "text/plain", maxBytes: 100 };
      const first = await store.put(bytes("same"), options);
      const second = await store.put(bytes("sa", "me"), options);
      expect(second).toEqual({ ...first, created: false });
    });

    it("keeps workspaces apart: the same content in two workspaces is two objects", async () => {
      const store = makeStore();
      const a = await store.put(bytes("shared"), { workspaceId: WS_A, contentType: "text/plain", maxBytes: 100 });
      const b = await store.put(bytes("shared"), { workspaceId: WS_B, contentType: "text/plain", maxBytes: 100 });
      expect(a.key).not.toBe(b.key);
      expect(b.created).toBe(true);
    });

    it("accepts exactly the limit and rejects one byte more, storing nothing", async () => {
      const store = makeStore();
      const options = { workspaceId: WS_A, contentType: "application/pdf", maxBytes: 10 };
      expect((await store.put(bytes("0123456789"), options)).size).toBe(10);
      await expect(store.put(bytes("0123456789", "X"), options)).rejects.toBeInstanceOf(BlobTooLargeError);
      expect(await store.exists(`${WS_A}/${sha256("0123456789X")}`)).toBe(false);
    });

    it("accepts empty files", async () => {
      const store = makeStore();
      const stored = await store.put(bytes(), { workspaceId: WS_A, contentType: "text/plain", maxBytes: 10 });
      expect(stored).toMatchObject({ size: 0, sha256: sha256("") });
    });

    it(
      "rejects a 31 MiB image while streaming, without reading the rest",
      async () => {
        const store = makeStore();
        const { body, pulled } = generated(31 * MiB);
        const limit = maxUploadBytes("image/jpeg");
        await expect(
          store.put(body, { workspaceId: WS_A, contentType: "image/jpeg", maxBytes: limit }),
        ).rejects.toBeInstanceOf(BlobTooLargeError);
        expect(pulled.bytes).toBeLessThanOrEqual(limit + MiB);
      },
      timeout,
    );

    it(
      "rejects a 96 MiB file while streaming, without reading the rest",
      async () => {
        const store = makeStore();
        const { body, pulled } = generated(96 * MiB);
        const limit = maxUploadBytes("application/zip");
        await expect(
          store.put(body, { workspaceId: WS_A, contentType: "application/zip", maxBytes: limit }),
        ).rejects.toBeInstanceOf(BlobTooLargeError);
        expect(pulled.bytes).toBeLessThanOrEqual(limit + MiB);
      },
      timeout,
    );

    it("reports existence, returns null for a missing key, and deletes idempotently", async () => {
      const store = makeStore();
      const stored = await store.put(bytes("bye"), { workspaceId: WS_B, contentType: "text/plain", maxBytes: 10 });
      expect(await store.exists(stored.key)).toBe(true);
      await store.delete(stored.key);
      await store.delete(stored.key);
      expect(await store.exists(stored.key)).toBe(false);
      expect(await store.get(stored.key)).toBeNull();
      expect(await store.get(`${WS_B}/missing`)).toBeNull();
    });

    it("answers ping", async () => {
      await expect(makeStore().ping()).resolves.toBeUndefined();
    });
  });
}
