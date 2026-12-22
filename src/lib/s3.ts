import "server-only";

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  GetBucketLifecycleConfigurationCommand,
  PutBucketLifecycleConfigurationCommand,
  type LifecycleRule,
} from "@aws-sdk/client-s3";

const execFileAsync = promisify(execFile);

/**
 * Pads an MP3 buffer with trailing silence via ffmpeg (`apad=pad_dur=0.4`) so
 * iOS Safari and HTML5 `<audio>` players do not clip the final MP3 frame.
 * Falls back to the original buffer if ffmpeg is unavailable or fails.
 */
export async function padMp3TrailingSilence(
  buffer: Buffer,
  padSeconds = 0.4
): Promise<Buffer> {
  if (buffer.byteLength === 0 || padSeconds <= 0) {
    return buffer;
  }

  const ffmpegBin = process.env.FFMPEG_PATH?.trim() || "ffmpeg";
  const workDir = path.join("/tmp", `tabsmack-pad-${randomUUID()}`);
  const inputPath = path.join(workDir, "input.mp3");
  const outputPath = path.join(workDir, "output.mp3");

  try {
    await fs.mkdir(workDir, { recursive: true });
    await fs.writeFile(inputPath, buffer);
    await execFileAsync(
      ffmpegBin,
      [
        "-y",
        "-i",
        inputPath,
        "-af",
        `apad=pad_dur=${padSeconds}`,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        outputPath,
      ],
      { timeout: 15_000 }
    );
    const padded = await fs.readFile(outputPath);
    return padded.byteLength > 0 ? padded : buffer;
  } catch (err) {
    console.warn(
      "[s3] ffmpeg trailing silence padding failed; uploading original MP3:",
      err
    );
    return buffer;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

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
 * Uploads an ElevenLabs MP3 buffer to `roasts/<slug>/<roastId>.mp3` (or legacy
 * `roasts/<slug>.mp3` when `roastId` is omitted) in the private S3 bucket and
 * returns the same-origin proxy URL.
 */
export async function uploadRoastAudio(params: {
  buffer: Buffer;
  slug: string;
  roastId?: string;
}): Promise<string> {
  if (!isS3Configured()) {
    throw new Error("S3 storage is not configured for roast audio upload");
  }

  const bucket = getS3Bucket()!;
  const key = params.roastId
    ? `roasts/${params.slug}/${params.roastId}.mp3`
    : `roasts/${params.slug}.mp3`;
  const bodyBuffer = await padMp3TrailingSilence(params.buffer, 0.4);

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bodyBuffer,
      ContentType: "audio/mpeg",
      CacheControl: "private, max-age=31536000, immutable",
    })
  );

  return params.roastId
    ? `/api/receipts/${params.slug}/audio?roastId=${encodeURIComponent(params.roastId)}`
    : `/api/receipts/${params.slug}/audio`;
}

function isS3MissingObjectError(err: unknown): boolean {
  const e = err as { name?: string; message?: string };
  if (e?.name === "NoSuchKey" || e?.name === "NotFound") {
    return true;
  }
  // Without s3:ListBucket on the bucket, AWS S3 returns AccessDenied ("...perform: s3:ListBucket...")
  // for GetObject requests on non-existent keys instead of 404 NoSuchKey.
  if (
    e?.name === "AccessDenied" &&
    typeof e.message === "string" &&
    e.message.includes("s3:ListBucket")
  ) {
    return true;
  }
  return false;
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
    if (isS3MissingObjectError(err)) {
      return null;
    }
    throw err;
  }
}

let lifecycleConfigured = false;

/**
 * Best-effort idempotent setup of the 72-hour (3-day) S3 Lifecycle Rule on the `reels/` prefix.
 * Preserves any existing lifecycle rules on the bucket.
 */
export async function ensureReelsLifecycleRule(): Promise<void> {
  if (lifecycleConfigured || !isS3Configured()) {
    return;
  }
  lifecycleConfigured = true;

  const bucket = getS3Bucket()!;
  const client = getS3Client();
  const ruleId = "tabsmack-expire-reels-72h";

  try {
    let existingRules: LifecycleRule[] = [];
    try {
      const current = await client.send(
        new GetBucketLifecycleConfigurationCommand({ Bucket: bucket })
      );
      existingRules = current.Rules ?? [];
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name !== "NoSuchLifecycleConfiguration") {
        throw err;
      }
    }

    if (existingRules.some((r) => r.ID === ruleId && r.Status === "Enabled")) {
      return;
    }

    const filtered = existingRules.filter((r) => r.ID !== ruleId);
    const nextRule: LifecycleRule = {
      ID: ruleId,
      Status: "Enabled",
      Filter: { Prefix: "reels/" },
      Expiration: { Days: 3 },
    };

    await client.send(
      new PutBucketLifecycleConfigurationCommand({
        Bucket: bucket,
        LifecycleConfiguration: {
          Rules: [...filtered, nextRule],
        },
      })
    );
  } catch (err) {
    console.warn(
      "[s3] Could not auto-configure reels/ 72h lifecycle rule (configure on bucket if IAM lacks s3:PutLifecycleConfiguration):",
      err
    );
  }
}

/**
 * Uploads a cached ElevenLabs audio segment buffer to a custom S3 key (e.g. `reels-audio/<slug>/<hash>.mp3`).
 */
export async function uploadAudioBufferByKey(params: {
  key: string;
  buffer: Buffer;
}): Promise<void> {
  if (!isS3Configured()) {
    throw new Error("S3 storage is not configured for audio upload");
  }

  const bucket = getS3Bucket()!;
  const bodyBuffer = await padMp3TrailingSilence(params.buffer, 0.4);
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: bodyBuffer,
      ContentType: "audio/mpeg",
      CacheControl: "private, max-age=259200",
    })
  );
}

/**
 * Downloads a raw Buffer from S3 by object key, or returns null if missing.
 */
export async function getObjectBuffer(key: string): Promise<Buffer | null> {
  if (!isS3Configured()) {
    return null;
  }

  const bucket = getS3Bucket()!;
  try {
    const response = await getS3Client().send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
    if (!response.Body) {
      return null;
    }
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  } catch (err: unknown) {
    if (isS3MissingObjectError(err)) {
      return null;
    }
    throw err;
  }
}

/**
 * Uploads a rendered 9:16 RoastReel MP4 to `reels/<slug>.mp4` in S3
 * and returns the same-origin CORS-enabled proxy URL `/api/receipts/<slug>/reel?v=<cacheTag>`.
 */
export async function uploadRoastReelVideo(params: {
  buffer: Buffer;
  slug: string;
  cacheTag: string;
  reelId?: string;
}): Promise<{ s3Key: string; videoUrl: string }> {
  if (!isS3Configured()) {
    throw new Error("S3 storage is not configured for RoastReel upload");
  }

  void ensureReelsLifecycleRule();

  const bucket = getS3Bucket()!;
  const s3Key = params.reelId
    ? `reels/${params.slug}-${params.reelId}.mp4`
    : `reels/${params.slug}.mp4`;

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: s3Key,
      Body: params.buffer,
      ContentType: "video/mp4",
      CacheControl: "public, max-age=259200",
    })
  );

  const idQuery = params.reelId
    ? `id=${encodeURIComponent(params.reelId)}&`
    : "";
  return {
    s3Key,
    videoUrl: `/api/receipts/${params.slug}/reel?${idQuery}v=${encodeURIComponent(params.cacheTag)}`,
  };
}

/**
 * Streams an MP4 object from S3 (`reels/<slug>.mp4`) with HTTP Range support.
 */
export async function getVideoObject(
  key: string,
  rangeHeader?: string | null
): Promise<{
  body: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength?: number;
  contentRange?: string;
  status: 200 | 206;
} | null> {
  const obj = await getAudioObject(key, rangeHeader);
  if (!obj) return null;
  return {
    ...obj,
    contentType: "video/mp4",
  };
}
