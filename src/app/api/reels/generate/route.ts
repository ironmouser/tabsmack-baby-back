import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  receiptDiners,
  receipts,
  roastReels,
  roasts,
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
import { findProfanitySpans } from "@/lib/profanity-censor";
import {
  generateAssCaptions,
  groupCharactersIntoWords,
  type AssCaptionSegment,
  type AssTrimWindow,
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

function normalizeScriptForMatch(input: string): string {
  return input.replace(/\r\n?/g, "\n").replace(/\s+/g, " ").trim();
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

    const roastIdRaw = formData.get("roastId");
    const roastId =
      typeof roastIdRaw === "string" && roastIdRaw.trim()
        ? roastIdRaw.trim()
        : null;

    const [targetRoast] = roastId
      ? await db
          .select()
          .from(roasts)
          .where(and(eq(roasts.id, roastId), eq(roasts.sessionId, receipt.id)))
          .limit(1)
      : await db
          .select()
          .from(roasts)
          .where(and(eq(roasts.sessionId, receipt.id), eq(roasts.tier, "audio")))
          .orderBy(desc(roasts.roundNumber))
          .limit(1);

    if (receipt.tier !== "audio_upgrade" && targetRoast?.tier !== "audio") {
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
    const displayQuoteTextRaw = formData.get("displayQuoteText");
    const useFullRoastAudioRaw = formData.get("useFullRoastAudio");
    const clapBackTextRaw = formData.get("clapBackText");
    const censorRaw =
      formData.get("censorProfanity") ?? formData.get("socialSafe");
    const creatorNameRaw = formData.get("creatorName");
    const trimStartRaw = formData.get("trimStart");
    const trimEndRaw = formData.get("trimEnd");

    const effectiveRoastScript = targetRoast?.script ?? receipt.roastScript;
    const effectiveRoastAudioUrl = targetRoast?.audioUrl ?? receipt.roastAudioUrl;
    const effectiveRoastAlignment =
      targetRoast?.alignmentJson ?? receipt.roastAlignmentJson;
    const effectivePersonaId =
      targetRoast?.personaId ?? receipt.selectedPersona;
    const effectiveSmackLevel = targetRoast?.smackLevel ?? receipt.smackLevel;
    const effectiveExplicitMode = Boolean(
      targetRoast?.explicitMode ?? receipt.explicitMode
    );
    const useFullRoastAudio =
      useFullRoastAudioRaw === "true" || useFullRoastAudioRaw === "1";

    const roastText =
      typeof roastTextRaw === "string" && roastTextRaw.trim()
        ? roastTextRaw.replace(/\r\n?/g, "\n").trim().slice(0, 4000)
        : (effectiveRoastScript ?? "")
            .replace(/\r\n?/g, "\n")
            .trim()
            .slice(0, 4000);

    const displayQuoteText =
      typeof displayQuoteTextRaw === "string" && displayQuoteTextRaw.trim()
        ? displayQuoteTextRaw.replace(/\r\n?/g, "\n").trim().slice(0, 400)
        : roastText.slice(0, 400);

    if (!roastText) {
      return NextResponse.json(
        { error: "Roast quote text is required to build a RoastReel" },
        { status: 400 }
      );
    }

    const clapBackText =
      typeof clapBackTextRaw === "string"
        ? clapBackTextRaw.trim().slice(0, 240)
        : "";
    const censorProfanity = censorRaw === "true" || censorRaw === "1";
    const socialSafe = censorProfanity;
    const creatorName =
      typeof creatorNameRaw === "string" && creatorNameRaw.trim()
        ? creatorNameRaw.trim().slice(0, 40)
        : receipt.upgradedByName || "The Table";

    const parsedTrimStart =
      typeof trimStartRaw === "string" && trimStartRaw.trim() !== ""
        ? Number.parseFloat(trimStartRaw)
        : NaN;
    const parsedTrimEnd =
      typeof trimEndRaw === "string" && trimEndRaw.trim() !== ""
        ? Number.parseFloat(trimEndRaw)
        : NaN;
    const hasRequestedTrim =
      Number.isFinite(parsedTrimStart) &&
      Number.isFinite(parsedTrimEnd) &&
      parsedTrimStart >= 0 &&
      parsedTrimEnd > parsedTrimStart + 0.8;

    const bgBuffer = Buffer.from(await bgFile.arrayBuffer());
    const bgHash = sha256Hex(bgBuffer).slice(0, 16);
    const roastLocale = normalizeLocale(targetRoast?.locale ?? receipt.locale);
    const cacheKey = sha256Hex(
      JSON.stringify({
        v: 2,
        bgHash,
        roastId: targetRoast?.id ?? null,
        roastText,
        clapBackText,
        socialSafe,
        trimStart: hasRequestedTrim ? parsedTrimStart.toFixed(2) : null,
        trimEnd: hasRequestedTrim ? parsedTrimEnd.toFixed(2) : null,
        persona: effectivePersonaId,
        locale: roastLocale,
      })
    );

    // 2. Return cached MP4 immediately if exact photo + quotes + Social-Safe match
    const [cachedReel] = await db
      .select()
      .from(roastReels)
      .where(
        and(
          eq(roastReels.receiptId, receipt.id),
          eq(roastReels.cacheKey, cacheKey)
        )
      )
      .orderBy(desc(roastReels.createdAt))
      .limit(1);

    if (
      cachedReel &&
      Date.now() - cachedReel.createdAt.getTime() < REEL_TTL_MS
    ) {
      const expiresAt = new Date(
        cachedReel.createdAt.getTime() + REEL_TTL_MS
      ).toISOString();
      return NextResponse.json({
        id: cachedReel.id,
        videoUrl: cachedReel.videoUrl,
        expiresAt,
        createdBy: cachedReel.createdBy,
        cached: true,
      });
    }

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
    const persona = getPersonaServerById(effectivePersonaId, roastLocale);
    const roastVoiceSettings =
      getElevenLabsVoiceSettings(
        effectiveSmackLevel,
        effectiveExplicitMode
      ) ?? persona.voiceSettings;

    const audioCache: Record<string, CachedReelAudioSegment> = {
      ...(receipt.reelAudioCacheJson ?? {}),
    };
    let audioCacheDirty = false;
    const dinerRows = await db
      .select({ firstName: receiptDiners.firstName })
      .from(receiptDiners)
      .where(eq(receiptDiners.receiptId, receipt.id));
    const dinerNames = dinerRows.map((d) => d.firstName);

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
      const matchesFullRoast =
        params.reuseFullRoastIfMatching &&
        Boolean(effectiveRoastAlignment) &&
        (useFullRoastAudio ||
          (Boolean(effectiveRoastScript) &&
            normalizeScriptForMatch(effectiveRoastScript!) ===
              normalizeScriptForMatch(params.text)));

      if (matchesFullRoast && effectiveRoastAlignment) {
        let roastIdParam: string | null = targetRoast?.id ?? null;
        if (!roastIdParam && effectiveRoastAudioUrl) {
          try {
            const parsedUrl = new URL(
              effectiveRoastAudioUrl,
              "https://tabsmack.local"
            );
            roastIdParam = parsedUrl.searchParams.get("roastId");
          } catch {
            // ignore malformed URL
          }
        }
        const fullMp3 =
          (roastIdParam
            ? await getObjectBuffer(`roasts/${slug}/${roastIdParam}.mp3`)
            : null) ?? (await getObjectBuffer(`roasts/${slug}.mp3`));
        if (fullMp3) {
          const ends = effectiveRoastAlignment.character_end_times_seconds;
          const dur = Math.max(
            ends[ends.length - 1] ?? fullMp3.byteLength / 16_000,
            0.5
          );
          return {
            buffer: fullMp3,
            alignment: effectiveRoastAlignment,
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
        dinerNames,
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

      let estimatedTotalDur = roastSeg.durationSec;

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
        estimatedTotalDur =
          exactRoastDur + INTER_CLIP_PAUSE_SEC + clapBackSeg.durationSec;
      } else {
        await fs.writeFile(audioMp3Path, roastSeg.buffer);
      }

      const totalAudioDur = await probeAudioDurationSeconds(
        audioMp3Path,
        estimatedTotalDur
      );

      let activeTrim: AssTrimWindow | undefined;
      if (hasRequestedTrim && totalAudioDur > 1.5) {
        const effStart = Math.min(
          Math.max(0, parsedTrimStart),
          Math.max(0, totalAudioDur - 1.2)
        );
        const effEnd = Math.min(
          totalAudioDur,
          Math.max(effStart + 1.2, parsedTrimEnd)
        );
        if (effStart > 0.08 || effEnd < totalAudioDur - 0.12) {
          activeTrim = { startSec: effStart, endSec: effEnd };
        }
      }

      const assContent = generateAssCaptions(
        assSegments,
        "Montserrat ExtraBold",
        activeTrim
      );
      await fs.writeFile(assPath, assContent, "utf8");

      const clipDurSec = activeTrim
        ? activeTrim.endSec - activeTrim.startSec
        : totalAudioDur;

      // Compute 1000 Hz audio bleep spans adjusted for the selected trim window
      let bleepSpans: Array<{ startSec: number; endSec: number }> = [];
      if (censorProfanity) {
        const rawWords = assSegments.flatMap((seg) =>
          groupCharactersIntoWords(seg.alignment, {
            offsetSeconds: seg.offsetSeconds ?? 0,
            socialSafe: false,
          }).map((w) => ({
            word: w.word,
            startSec: w.start,
            endSec: w.end,
          }))
        );
        const fullSpans = findProfanitySpans(rawWords, 0.04);
        if (activeTrim) {
          bleepSpans = fullSpans
            .filter(
              (s) =>
                s.endSec > activeTrim.startSec &&
                s.startSec < activeTrim.endSec
            )
            .map((s) => ({
              startSec: Number(Math.max(0, s.startSec - activeTrim.startSec).toFixed(3)),
              endSec: Number(
                Math.min(clipDurSec, s.endSec - activeTrim.startSec).toFixed(3)
              ),
            }))
            .filter((s) => s.endSec > s.startSec + 0.01);
        } else {
          bleepSpans = fullSpans
            .map((s) => ({
              startSec: Number(Math.max(0, s.startSec).toFixed(3)),
              endSec: Number(Math.min(clipDurSec, s.endSec).toFixed(3)),
            }))
            .filter((s) => s.endSec > s.startSec + 0.01);
        }
      }

      // Use sample-accurate filtergraph `atrim` + `asetpts` instead of input `-ss`/`-to` + `-t`
      // so the exact user-cropped clip is rendered and the final audio tail is never truncated.
      const atrimFilter = activeTrim
        ? `atrim=start=${activeTrim.startSec.toFixed(3)}:end=${activeTrim.endSec.toFixed(3)},asetpts=PTS-STARTPTS`
        : null;

      let filterComplex: string;
      if (bleepSpans.length > 0) {
        const enableExpr = bleepSpans
          .map(
            (s) =>
              `between(t,${s.startSec.toFixed(3)},${s.endSec.toFixed(3)})`
          )
          .join("+");
        const voiceChain = atrimFilter
          ? `[1:a]${atrimFilter},volume=enable='${enableExpr}':volume=0[voice]`
          : `[1:a]volume=enable='${enableExpr}':volume=0[voice]`;
        filterComplex = [
          `[0:v]ass=${assPath}:fontsdir=./fonts,format=yuv420p[vout]`,
          voiceChain,
          `sine=frequency=1000:duration=${Math.max(0.5, clipDurSec + 0.5).toFixed(3)},volume=0.25,volume=enable='not(${enableExpr})':volume=0[bleep]`,
          `[voice][bleep]amix=inputs=2:duration=first:normalize=0[aout]`,
        ].join(";");
      } else {
        const voiceChain = atrimFilter
          ? `[1:a]${atrimFilter}[aout]`
          : `[1:a]anull[aout]`;
        filterComplex = [
          `[0:v]ass=${assPath}:fontsdir=./fonts,format=yuv420p[vout]`,
          voiceChain,
        ].join(";");
      }

      const outputDurSec = Math.max(0.5, clipDurSec + 0.05);
      const ffmpegArgs: string[] = [
        "-y",
        "-loop",
        "1",
        "-t",
        outputDurSec.toFixed(3),
        "-i",
        bgPath,
        "-i",
        audioMp3Path,
        "-filter_complex",
        filterComplex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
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
        "-t",
        outputDurSec.toFixed(3),
        "-movflags",
        "+faststart",
        outputMp4Path,
      ];

      await execFileAsync(ffmpegBin, ffmpegArgs, {
        cwd: process.cwd(),
        timeout: 45_000,
      });

      outputMp4Buffer = await fs.readFile(outputMp4Path);
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }

    // 5. Upload MP4 to S3 (`reels/<slug>-<reelId>.mp4`), save to DB, and broadcast to all diners
    const now = new Date();
    const reelId = randomUUID();
    const { s3Key, videoUrl } = await uploadRoastReelVideo({
      buffer: outputMp4Buffer,
      slug,
      cacheTag: cacheKey.slice(0, 10),
      reelId,
    });

    await db.transaction(async (tx) => {
      await tx.insert(roastReels).values({
        id: reelId,
        receiptId: receipt.id,
        roastId,
        s3Key,
        videoUrl,
        cacheKey,
        quoteText: displayQuoteText,
        clapBackText: clapBackText || null,
        createdBy: creatorName,
        createdAt: now,
      });

      await tx
        .update(receipts)
        .set({
          roastReelUrl: videoUrl,
          roastReelCacheKey: cacheKey,
          roastReelCreatedBy: creatorName,
          roastReelCreatedAt: now,
        })
        .where(eq(receipts.id, receipt.id));
    });

    publishTableEvent(slug, "reel_ready");

    const expiresAt = new Date(now.getTime() + REEL_TTL_MS).toISOString();
    return NextResponse.json({
      id: reelId,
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
