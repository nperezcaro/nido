// BlobStore on Garage through the AWS S3 SDK (ADR-009), path-style. put() streams to a temporary key while hashing
// and counting (multipart, a few MiB in memory at a time), then copies server-side to the content-addressed key, or
// just discards the upload when that content is already stored. Oversized uploads abort mid-stream.
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { type BlobStore, BlobTooLargeError, blobKey } from "./blob-store.ts";
import { meter } from "./meter.ts";

export interface S3BlobStoreConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const isNotFound = (error: unknown): boolean => {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === "NoSuchKey" || e.name === "NotFound" || e.$metadata?.httpStatusCode === 404;
};

export function createS3BlobStore(config: S3BlobStoreConfig): BlobStore {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  const Bucket = config.bucket;

  const exists = async (key: string): Promise<boolean> => {
    try {
      await client.send(new HeadObjectCommand({ Bucket, Key: key }));
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  };

  return {
    async put(body, options) {
      const metered = meter(body, options.maxBytes);
      const tmpKey = `tmp/${randomUUID()}`;
      const upload = new Upload({
        client,
        params: { Bucket, Key: tmpKey, Body: Readable.from(metered.chunks), ContentType: options.contentType },
        partSize: 5 * 1024 * 1024,
        queueSize: 2,
        leavePartsOnError: false,
      });
      try {
        await upload.done();
      } catch (error) {
        await client.send(new DeleteObjectCommand({ Bucket, Key: tmpKey })).catch(() => {});
        if (error instanceof BlobTooLargeError || (error as { name?: string }).name === "BlobTooLargeError") {
          throw new BlobTooLargeError(options.maxBytes);
        }
        throw error;
      }

      try {
        const { sha256, size } = metered.result();
        const key = blobKey(options.workspaceId, sha256);
        const created = !(await exists(key));
        if (created) {
          await client.send(new CopyObjectCommand({ Bucket, Key: key, CopySource: `${Bucket}/${tmpKey}` }));
        }
        return { key, sha256, size, created };
      } finally {
        await client.send(new DeleteObjectCommand({ Bucket, Key: tmpKey }));
      }
    },

    async get(key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if (!res.Body) return null;
        return {
          body: res.Body.transformToWebStream() as ReadableStream<Uint8Array>,
          size: res.ContentLength ?? 0,
          contentType: res.ContentType ?? "application/octet-stream",
        };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    exists,

    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },

    async ping() {
      await client.send(new HeadBucketCommand({ Bucket }));
    },
  };
}
