import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { describe, expect, inject, it } from "vitest";
import { blobStoreContract } from "./blob-store.contract.ts";
import { createS3BlobStore } from "./s3-blob-store.ts";

const config = () => {
  const { garage } = inject("integration");
  return {
    endpoint: garage.s3Url,
    region: garage.region,
    bucket: garage.bucket,
    accessKeyId: garage.accessKeyId,
    secretAccessKey: garage.secretAccessKey,
  };
};

blobStoreContract("Garage (S3)", () => createS3BlobStore(config()), { timeoutMs: 60_000 });

describe("S3 blob store specifics", () => {
  it("leaves no temporary upload objects behind, also after a rejected upload", async () => {
    const c = config();
    const store = createS3BlobStore(c);
    await store
      .put(
        (async function* () {
          yield new Uint8Array(20);
        })(),
        {
          workspaceId: "01937b2e-0000-7000-8000-0000000000a3",
          contentType: "application/pdf",
          maxBytes: 10,
        },
      )
      .catch(() => {});
    const client = new S3Client({ endpoint: c.endpoint, region: c.region, forcePathStyle: true, credentials: c });
    const listed = await client.send(new ListObjectsV2Command({ Bucket: c.bucket, Prefix: "tmp/" }));
    expect(listed.KeyCount ?? 0).toBe(0);
    client.destroy();
  });

  it("fails ping with wrong credentials", async () => {
    const store = createS3BlobStore({ ...config(), secretAccessKey: "wrong" });
    await expect(store.ping()).rejects.toThrow();
  });
});
