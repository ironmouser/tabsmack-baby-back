import "server-only";

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

let cachedS3Client: S3Client | undefined;

export function isS3Configured(): boolean {
  return Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
  );
}

function getS3Client(): S3Client {
  if (cachedS3Client) {
    return cachedS3Client;
  }

  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error("S3 credentials are not configured");
  }

  cachedS3Client = new S3Client({
    region: process.env.S3_REGION?.trim() || "us-east-1",
    endpoint: process.env.S3_ENDPOINT?.trim() || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT?.trim()),
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return cachedS3Client;
}

function extensionFromMime(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes("png")) return "png";
  if (normalized.includes("webp")) return "webp";
  if (normalized.includes("heic")) return "heic";
  if (normalized.includes("heif")) return "heif";
  return "jpg";
}

/**
 * Uploads a receipt image buffer to S3 under `receipts/<slug>.<ext>`.
 * Returns the object key, or `null` if S3 is not configured.
 */
export async function uploadReceiptImage(params: {
  buffer: Buffer;
  mimeType: string;
  slug: string;
}): Promise<string | null> {
  if (!isS3Configured()) {
    return null;
  }

  const bucket = process.env.S3_BUCKET!;
  const ext = extensionFromMime(params.mimeType);
  const key = `receipts/${params.slug}.${ext}`;

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.buffer,
      ContentType: params.mimeType,
      CacheControl: "private, max-age=31536000, immutable",
    })
  );

  return key;
}

export async function getReceiptImage(key: string): Promise<{
  body: ReadableStream<Uint8Array>;
  contentType: string;
} | null> {
  if (!isS3Configured()) {
    return null;
  }

  const bucket = process.env.S3_BUCKET!;
  const response = await getS3Client().send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );

  if (!response.Body) {
    return null;
  }

  return {
    body: response.Body.transformToWebStream(),
    contentType: response.ContentType || "image/jpeg",
  };
}
