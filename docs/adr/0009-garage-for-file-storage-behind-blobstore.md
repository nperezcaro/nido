# ADR-009 Garage for file storage behind `BlobStore`

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** MinIO's community edition is archived. Two users store modest amounts of files.

**Decision.** Garage (S3-compatible), single node on the macbookpro, replication factor 1, cluster-internal only. A bootstrap Job sets up the layout, key and bucket. The app uses the AWS S3 SDK (path-style) behind a `BlobStore` port, with an in-memory fake for unit tests and a shared contract suite run against both the fake and Garage. Backups go through the S3 API with `rclone`. Images keep their original plus `display` and `thumb` WebP variants (`app.blob_variant`, GPS removed); limits are 30 MB for images and 95 MB for other files.

**Consequences.** Garage is one more stateful service, though a light one. All downloads are proxied through the API for permission checks.
