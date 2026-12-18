import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  receipts,
  type CachedReelAudioSegment,
  type ElevenLabsAlignment,
} from "@/db/schema";
import { synthesizeElevenLabsWithTimestamps } from "@/lib/elevenlabs";
import { normalizeLocale } from "@/lib/i18n";
import {
  DEFAULT_VOICE_SETTINGS,
  getContrastingClapBackVoiceId,
  getPersonaServerById,
} from "@/lib/personas-server";
import { getElevenLabsVoiceSettings } from "@/lib/receipt-ocr";
import {
  getObjectBuffer,
  isS3Configured,
  uploadAudioBufferByKey,
  uploadRoastReelVideo,
} from "@/lib/s3";
import { publishTableEvent } from "@/lib/sse-bus";
import {
  generateAssCaptions,
  type AssCaptionSegment,
} from "@/utils/generateAssCaptions";

export const runtime = "nodejs";
export const maxDuration = 60;

const execFileAsync = promisify(execFile);
const REEL_TTL_MS = 72 * 60 * 60 * 1000;
const INTER_CLIP_PAUSE_SEC = 0.35;
const MAX_BG_BYTES = 8 * 1024 * 1024;

function sha256Hex(input: Buffer | string): string {
  return createHash("sha256").update(input).digest("hex");
}

async function probeAudioDurationSeconds(
  filePath: string,
  fallbackDurationSec: number
): Promise<number> {
  const ffprobeBin = process.env.FFPROBE_PATH?.trim() || "ffprobe";
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { timeout: 10_000 }
    );
    const parsed = Number.parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  } catch {
    // Fall back to timestamp/bitrate duration estimate if ffprobe is unavailable
  }
  return fallbackDurationSec;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const slugRaw =
      formData.get("slug") ?? formData.get("tableSessionId") ?? "";
    const slug = typeof slugRaw === "string" ? slugRaw.trim() : "";

    if (!slug) {
      return NextResponse.json(
        { error: "Valid table slug is required" },
        { status: 400 }
      );
    }

    // 1. Pre-check paywall BEFORE running ElevenLabs or FFmpeg
    const [receipt] = await db
      .select()
      .from(receipts)
      .where(eq(receipts.slug, slug))
      .limit(1);

    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    if (receipt.tier !== "audio_upgrade") {
      return NextResponse.json(
        {
          error: "Full Table + RoastReel upgrade required",
          code: "PAYMENT_REQUIRED",
          currentTier: receipt.tier,
        },
        { status: 402 }
      );
    }

    if (!isS3Configured()) {
      return NextResponse.json(
        { error: "S3 storage is not configured for RoastReel uploads." },
        { status: 503 }
      );
    }

    const bgFile = formData.get("background");
    if (!(bgFile instanceof File)) {
      return NextResponse.json(
        { error: "Missing 9:16 background PNG (background)" },
        { status: 400 }
      );
    }
    if (bgFile.size > MAX_BG_BYTES) {
      return NextResponse.json(
        { error: "Background PNG exceeds 8MB limit" },
        { status: 413 }
      );
    }

    const roastTextRaw = formData.get("roastText");
    const clapBackTextRaw = formData.get("clapBackText");
    const socialSafeRaw = formData.get("socialSafe");
    const creatorNameRaw = formData.get("creatorName");

    const roastText =
      typeof roastTextRaw === "string" && roastTextRaw.trim()
        ? roastTextRaw.trim().slice(0, 600)
        : (receipt.roastScript ?? "").trim().slice(0, 600);

    if (!roastText) {
      return NextResponse.json(
        { error: "Roast quote text is required to build a RoastReel" },
        { status: 400 }
      );
    }

    const clapBackText =
      typeof clapBackTextRaw === "string"
        ? clapBackTextRaw.trim().slice(0, 200)
        : "";
    const socialSafe = socialSafeRaw === "true" || socialSafeRaw === "1";
    const creatorName =
      typeof creatorNameRaw === "string" && creatorNameRaw.trim()
        ? creatorNameRaw.trim().slice(0, 40)
        : receipt.upgradedByName || "The Table";

    const bgBuffer = Buffer.from(await bgFile.arrayBuffer());
    const bgHash = sha256Hex(bgBuffer).slice(0, 16);
    const roastLocale = normalizeLocale(receipt.locale);
    const cacheKey = sha256Hex(
      JSON.stringify({
        bgHash,
        roastText,
        clapBackText,
        socialSafe,
        persona: receipt.selectedPersona,
        locale: roastLocale,
      })
    );

    // 2. Return cached MP4 immediately if exact photo + quotes + Social-Safe match
    const existingAgeMs = receipt.roastReelCreatedAt
      ? Date.now() - receipt.roastReelCreatedAt.getTime()
      : Infinity;
    if (
      receipt.roastReelUrl &&
      receipt.roastReelCacheKey === cacheKey &&
      existingAgeMs < REEL_TTL_MS
    ) {
      const expiresAt = new Date(
        (receipt.roastReelCreatedAt?.getTime() ?? Date.now()) + REEL_TTL_MS
      ).toISOString();
      return NextResponse.json({
        videoUrl: receipt.roastReelUrl,
        expiresAt,
        createdBy: receipt.roastReelCreatedBy ?? creatorName,
        cached: true,
      });
    }

    // 3. Resolve or synthesize ElevenLabs audio + character timestamps (cached per quote)
    const persona = getPersonaServerById(receipt.selectedPersona, roastLocale);
    const roastVoiceSettings =
      getElevenLabsVoiceSettings(
        receipt.smackLevel,
        Boolean(receipt.explicitMode)
      ) ?? persona.voiceSettings;

    const audioCache: Record<string, CachedReelAudioSegment> = {
      ...(receipt.reelAudioCacheJson ?? {}),
    };
    let audioCacheDirty = false;

    async function getOrCreateTtsSegment(params: {
      text: string;
      voiceId: string;
      voiceSettings: typeof DEFAULT_VOICE_SETTINGS;
      reuseFullRoastIfMatching: boolean;
    }): Promise<{
      buffer: Buffer;
      alignment: ElevenLabsAlignment;
      durationSec: number;
    }> {
      if (
        params.reuseFullRoastIfMatching &&
        receipt.roastScript &&
        receipt.roastScript.trim() === params.text.trim() &&
        receipt.roastAlignmentJson
      ) {
        const fullMp3 = await getObjectBuffer(`roasts/${slug}.mp3`);
        if (fullMp3) {
          const ends = receipt.roastAlignmentJson.character_end_times_seconds;
          const dur = Math.max(
            ends[ends.length - 1] ?? fullMp3.byteLength / 16_000,
            0.5
          );
          return {
            buffer: fullMp3,
            alignment: receipt.roastAlignmentJson,
            durationSec: dur,
          };
        }
      }

      const segHash = sha256Hex(
        `${params.voiceId}|${roastLocale}|${params.text}`
      ).slice(0, 20);
      const cached = audioCache[segHash];
      if (cached) {
        const cachedBuf = await getObjectBuffer(cached.s3Key);
        if (cachedBuf) {
          return {
            buffer: cachedBuf,
            alignment: cached.alignment,
            durationSec: cached.durationSec,
          };
        }
      }

      const synthesized = await synthesizeElevenLabsWithTimestamps({
        voiceId: params.voiceId,
        text: params.text,
        locale: roastLocale,
        voiceSettings: params.voiceSettings,
      });

      const s3Key = `reels/audio-cache/${slug}/${segHash}.mp3`;
      await uploadAudioBufferByKey({ key: s3Key, buffer: synthesized.buffer });

      audioCache[segHash] = {
        s3Key,
        durationSec: synthesized.estimatedDurationSec,
        alignment: synthesized.alignment,
      };
      audioCacheDirty = true;

      return {
        buffer: synthesized.buffer,
        alignment: synthesized.alignment,
        durationSec: synthesized.estimatedDurationSec,
      };
    }

    const roastSeg = await getOrCreateTtsSegment({
      text: roastText,
      voiceId: persona.elevenLabsVoiceId,
      voiceSettings: roastVoiceSettings,
      reuseFullRoastIfMatching: true,
    });

    const clapBackVoiceId = getContrastingClapBackVoiceId(
      persona.id,
      roastLocale
    );
    const clapBackSeg = clapBackText
      ? await getOrCreateTtsSegment({
          text: clapBackText,
          voiceId: clapBackVoiceId,
          voiceSettings: DEFAULT_VOICE_SETTINGS,
          reuseFullRoastIfMatching: false,
        })
      : null;

    if (audioCacheDirty) {
      await db
        .update(receipts)
        .set({ reelAudioCacheJson: audioCache })
        .where(eq(receipts.id, receipt.id));
    }

    // 4. Render 9:16 MP4 with burned-in .ass kinetic captions in /tmp/<uuid>/
    const workId = randomUUID();
    const workDir = path.join("/tmp", workId);
    await fs.mkdir(workDir, { recursive: true });

    let outputMp4Buffer: Buffer;
    try {
      const bgPath = path.join(workDir, "bg_9x16.png");
      const roastMp3Path = path.join(workDir, "roast.mp3");
      const audioMp3Path = path.join(workDir, "audio.mp3");
      const assPath = path.join(workDir, "captions.ass");
      const outputMp4Path = path.join(workDir, "output.mp4");
      const ffmpegBin = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

      await fs.writeFile(bgPath, bgBuffer);

      const assSegments: AssCaptionSegment[] = [
        {
          style: "RoastStyle",
          alignment: roastSeg.alignment,
          offsetSeconds: 0,
          socialSafe,
        },
      ];

      if (clapBackSeg) {
        const clapBackMp3Path = path.join(workDir, "clapback.mp3");
        await Promise.all([
          fs.writeFile(roastMp3Path, roastSeg.buffer),
          fs.writeFile(clapBackMp3Path, clapBackSeg.buffer),
        ]);

        const exactRoastDur = await probeAudioDurationSeconds(
          roastMp3Path,
          roastSeg.durationSec + 0.12
        );

        await execFileAsync(
          ffmpegBin,
          [
            "-y",
            "-i",
            roastMp3Path,
            "-i",
            clapBackMp3Path,
            "-filter_complex",
            `[0:a]apad=pad_dur=${INTER_CLIP_PAUSE_SEC}[a0];[a0][1:a]concat=n=2:v=0:a=1[aout]`,
            "-map",
            "[aout]",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            audioMp3Path,
          ],
          { cwd: process.cwd(), timeout: 25_000 }
        );

        assSegments.push({
          style: "ClapBackStyle",
          alignment: clapBackSeg.alignment,
          offsetSeconds: exactRoastDur + INTER_CLIP_PAUSE_SEC,
          socialSafe,
        });
      } else {
        await fs.writeFile(audioMp3Path, roastSeg.buffer);
      }

      const assContent = generateAssCaptions(assSegments);
      await fs.writeFile(assPath, assContent, "utf8");

      await execFileAsync(
        ffmpegBin,
        [
          "-y",
          "-loop",
          "1",
          "-i",
          bgPath,
          "-i",
          audioMp3Path,
          "-vf",
          `ass=${assPath}:fontsdir=./fonts,format=yuv420p`,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-tune",
          "stillimage",
          "-crf",
          "24",
          "-threads",
          "2",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-shortest",
          "-movflags",
          "+faststart",
          outputMp4Path,
        ],
        { cwd: process.cwd(), timeout: 45_000 }
      );

      outputMp4Buffer = await fs.readFile(outputMp4Path);
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }

    // 5. Upload MP4 to S3 (`reels/<slug>.mp4`), save to DB, and broadcast to all diners
    const now = new Date();
    const videoUrl = await uploadRoastReelVideo({
      buffer: outputMp4Buffer,
      slug,
      cacheTag: cacheKey.slice(0, 10),
    });

    await db
      .update(receipts)
      .set({
        roastReelUrl: videoUrl,
        roastReelCacheKey: cacheKey,
        roastReelCreatedBy: creatorName,
        roastReelCreatedAt: now,
      })
      .where(eq(receipts.id, receipt.id));

    publishTableEvent(slug, "reel_ready");

    const expiresAt = new Date(now.getTime() + REEL_TTL_MS).toISOString();
    return NextResponse.json({
      videoUrl,
      expiresAt,
      createdBy: creatorName,
      cached: false,
    });
  } catch (error) {
    console.error("[POST /api/reels/generate] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate RoastReel video",
      },
      { status: 500 }
    );
  }
}
