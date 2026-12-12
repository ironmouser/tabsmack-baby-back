import "server-only";

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

let cachedS3Client: S3Client | undefined;

function getS3Bucket(): string | undefined {
  return process.env.S3_BUCKET?.trim() || process.env.AWS_S3_BUCKET?.trim();
}

function getS3Region(): string {
  return (
    process.env.S3_REGION?.trim() ||
    process.env.AWS_S3_REGION?.trim() ||
    "us-east-1"
  );
}

export function isS3Configured(): boolean {
  return Boolean(
    getS3Bucket() &&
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
    region: getS3Region(),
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

  const bucket = getS3Bucket()!;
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

  const bucket = getS3Bucket()!;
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

/**
 * Uploads an ElevenLabs MP3 buffer to `roasts/<slug>.mp3` in the private S3 bucket
 * and returns the same-origin proxy URL `/api/receipts/<slug>/audio`.
 */
export async function uploadRoastAudio(params: {
  buffer: Buffer;
  slug: string;
}): Promise<string> {
  if (!isS3Configured()) {
    throw new Error("S3 storage is not configured for roast audio upload");
  }

  const bucket = getS3Bucket()!;
  const key = `roasts/${params.slug}.mp3`;

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.buffer,
      ContentType: "audio/mpeg",
      CacheControl: "private, max-age=31536000, immutable",
    })
  );

  return `/api/receipts/${params.slug}/audio`;
}

/**
 * Streams an MP3 object from the private S3 bucket with HTTP Range support for iOS Safari `<audio>`.
 */
export async function getAudioObject(
  key: string,
  rangeHeader?: string | null
): Promise<{
  body: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength?: number;
  contentRange?: string;
  status: 200 | 206;
} | null> {
  if (!isS3Configured()) {
    return null;
  }

  const bucket = getS3Bucket()!;
  try {
    const response = await getS3Client().send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(rangeHeader ? { Range: rangeHeader } : {}),
      })
    );

    if (!response.Body) {
      return null;
    }

    return {
      body: response.Body.transformToWebStream(),
      contentType: response.ContentType || "audio/mpeg",
      contentLength: response.ContentLength,
      contentRange: response.ContentRange,
      status: response.ContentRange ? 206 : 200,
    };
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name;
    if (name === "NoSuchKey" || name === "NotFound") {
      return null;
    }
    throw err;
  }
}
