// Upload size limits (decision-log P30): images ≤ 30 MiB, other files ≤ 95 MiB. Both stay under Cloudflare's
// 100 MB request limit and the `byte_size` check on app.blob.
export const MiB = 1024 * 1024;

const IMAGE_LIMIT = 30 * MiB;
const FILE_LIMIT = 95 * MiB;

export function maxUploadBytes(mimeType: string): number {
  return mimeType.toLowerCase().startsWith("image/") ? IMAGE_LIMIT : FILE_LIMIT;
}
