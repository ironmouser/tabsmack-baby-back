import { NextRequest, NextResponse } from "next/server";
import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  banterEvents,
  itemClaims,
  lineItems,
  receiptDiners,
  receipts,
  roastAmmo,
} from "@/db/schema";
import { callOpenRouter, getRoastModel } from "@/lib/ai";
import { checkRateLimit } from "@/lib/rate-limit";
import { synthesizeElevenLabsWithTimestamps } from "@/lib/elevenlabs";
import { normalizeLocale } from "@/lib/i18n";
import { getPersonaServerById } from "@/lib/personas-server";
import {
  getElevenLabsVoiceSettings,
  getExplicitModePromptBlock,
  getGlobalAntiTameRule,
  getToneDescription,
} from "@/lib/receipt-ocr";
import {
  getRecentRoastAngles,
  recordRecentRoastAngleInBackground,
} from "@/lib/roast-angle-cache";
import {
  buildRoastUserPrompt,
  computeReceiptFacts,
  containsBannedCliche,
  formatUserAmmoLines,
  parseRoastJsonResponse,
  pickRandomTargetFocus,
  ROAST_GENERATION_SAMPLING,
} from "@/lib/roast-variety";
import { uploadRoastAudio } from "@/lib/s3";
import { publishTableEvent } from "@/lib/sse-bus";

const GenerateRequestSchema = z.object({
  slug: z.string().trim().min(1),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, {
    keyPrefix: "roast:generate",
    limit: 10,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many roast generation requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const parsedReq = GenerateRequestSchema.safeParse(body);
    if (!parsedReq.success) {
      return NextResponse.json(
        { error: "Valid receipt slug is required" },
        { status: 400 }
      );
    }

    const { slug } = parsedReq.data;
    const [receipt] = await db
      .select()
      .from(receipts)
      .where(eq(receipts.slug, slug))
      .limit(1);

    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    if (receipt.tier === "free") {
      return NextResponse.json(
        { error: "Upgrade required for persona roast generation" },
        { status: 403 }
      );
    }

    const needsAudio = receipt.tier === "audio_upgrade";
    const alreadyGenerated =
      Boolean(receipt.roastScript) &&
      (!needsAudio || Boolean(receipt.roastAudioUrl));

    if (alreadyGenerated) {
      return NextResponse.json({
        script: receipt.roastScript,
        audioUrl: receipt.roastAudioUrl,
        superlatives: receipt.superlativesJson ?? [],
        cached: true,
      });
    }

    const roastLocale = normalizeLocale(receipt.locale);
    const persona = getPersonaServerById(receipt.selectedPersona, roastLocale);

    // 1. Generate script + superlatives via OpenRouter (DeepSeek V4.1 Flash, ZDR) if not yet saved
    let script = receipt.roastScript;
    let superlatives = receipt.superlativesJson ?? [];

    if (!script) {
      const [items, diners, ammoRows] = await Promise.all([
        db
          .select()
          .from(lineItems)
          .where(eq(lineItems.receiptId, receipt.id))
          .orderBy(asc(lineItems.id)),
        db
          .select()
          .from(receiptDiners)
          .where(eq(receiptDiners.receiptId, receipt.id))
          .orderBy(asc(receiptDiners.id)),
        db
          .select({
            scope: roastAmmo.scope,
            targetDinerId: roastAmmo.targetDinerId,
            text: roastAmmo.text,
          })
          .from(roastAmmo)
          .where(eq(roastAmmo.sessionId, receipt.id))
          .orderBy(asc(roastAmmo.createdAt)),
      ]);

      const itemIds = items.map((i) => i.id);
      const claims =
        itemIds.length > 0
          ? await db
              .select()
              .from(itemClaims)
              .where(inArray(itemClaims.lineItemId, itemIds))
          : [];

      const claimersByItem = new Map<number, number[]>();
      for (const c of claims) {
        const arr = claimersByItem.get(c.lineItemId) ?? [];
        arr.push(c.dinerId);
        claimersByItem.set(c.lineItemId, arr);
      }

      const unclaimedItems = items
        .filter(
          (i) => !i.isSharedEvenly && (claimersByItem.get(i.id)?.length ?? 0) === 0
        )
        .map((i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`);

      const dinerSummaries = diners.map((d) => {
        const claimed = items.filter((i) =>
          (claimersByItem.get(i.id) ?? []).includes(d.id)
        );
        return {
          name: d.firstName,
          paymentMethod: d.paymentMethod,
          items: claimed.map(
            (i) => `${i.name} ($${(i.priceCents / 100).toFixed(2)})`
          ),
          claimedSubtotalDollars: Number(
            (
              claimed.reduce((s, i) => s + i.priceCents, 0) / 100
            ).toFixed(2)
          ),
        };
      });

      const groupedItemsMap = new Map<
        string,
        { name: string; quantity: number; unitPriceDollars: number; totalPriceCents: number }
      >();
      for (const item of items) {
        const key = `${item.name}::${item.priceCents}`;
        const existing = groupedItemsMap.get(key);
        if (existing) {
          existing.quantity += 1;
          existing.totalPriceCents += item.priceCents;
        } else {
          groupedItemsMap.set(key, {
            name: item.name,
            quantity: 1,
            unitPriceDollars: Number((item.priceCents / 100).toFixed(2)),
            totalPriceCents: item.priceCents,
          });
        }
      }
      const lineItemsSummary = Array.from(groupedItemsMap.values()).map((g) => ({
        name: g.name,
        quantity: g.quantity,
        unitPriceDollars: g.unitPriceDollars,
        totalPriceDollars: Number((g.totalPriceCents / 100).toFixed(2)),
      }));

      const maxItemQty = lineItemsSummary.reduce(
        (max, item) => Math.max(max, item.quantity),
        1
      );

      const receiptTimestamp = receipt.printedTime ?? receipt.createdAt.toISOString();
      const billSummary = {
        restaurantName: receipt.restaurantName,
        printedTime: receipt.printedTime ?? null,
        serverName: receipt.serverName ?? null,
        timestamp: receiptTimestamp,
        subtotalDollars: Number((receipt.subtotalCents / 100).toFixed(2)),
        taxDollars: Number((receipt.taxCents / 100).toFixed(2)),
        surchargeDollars: Number((receipt.surchargeCents / 100).toFixed(2)),
        discountDollars: Number((receipt.discountCents / 100).toFixed(2)),
        tipPercentage: receipt.tipPercent,
        hasAutoGratuity: receipt.hasAutoGratuity,
        splitMode: receipt.splitMode,
        computedFacts: computeReceiptFacts({
          items: lineItemsSummary,
          diners: dinerSummaries,
          taxDollars: receipt.taxCents / 100,
          surchargeDollars: receipt.surchargeCents / 100,
        }),
        lineItems: lineItemsSummary,
        unclaimedItems,
        diners: dinerSummaries,
      };

      const isExplicit = Boolean(receipt.explicitMode);
      const modeBlock = isExplicit
        ? getExplicitModePromptBlock(roastLocale)
        : getToneDescription(receipt.smackLevel, roastLocale);
      // Keep system prompt 100% static per (persona, locale, mode) for prefix caching.
      const systemPrompt = `${persona.systemPrompt}\n\n${getGlobalAntiTameRule(roastLocale)}\n\n${modeBlock}`;

      const targetFocus = pickRandomTargetFocus(roastLocale, {
        hasAlcohol: receipt.hasAlcohol,
        maxItemQty,
        itemCount: lineItemsSummary.length,
        hasSurcharges: receipt.surchargeCents > 0,
        hasMultipleDiners: diners.length > 1,
      });
      const recentAngles = await getRecentRoastAngles(roastLocale);

      const dinerNameById = new Map(diners.map((d) => [d.id, d.firstName]));
      const userAmmoLines = formatUserAmmoLines({
        ammoRows,
        dinerNameById,
        locale: roastLocale,
      });

      const requestRoast = async (
        avoidAngles: string[],
        temperatureOverride?: number
      ) => {
        const userPrompt = buildRoastUserPrompt({
          locale: roastLocale,
          targetFocus,
          recentAngles: avoidAngles,
          receiptData: billSummary,
          userAmmoLines,
        });
        const completion = await callOpenRouter({
          model: getRoastModel(),
          response_format: { type: "json_object" },
          ...ROAST_GENERATION_SAMPLING,
          ...(temperatureOverride ? { temperature: temperatureOverride } : {}),
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        });
        const rawText = completion.choices[0]?.message?.content ?? "";
        return rawText ? parseRoastJsonResponse(rawText) : null;
      };

      let parsedRoast = await requestRoast(recentAngles);
      if (parsedRoast && containsBannedCliche(parsedRoast.finalRoast)) {
        const retryAvoid = parsedRoast.chosenAngle
          ? [parsedRoast.chosenAngle, ...recentAngles].slice(0, 12)
          : recentAngles;
        const retried = await requestRoast(retryAvoid, 1.1);
        if (retried && !containsBannedCliche(retried.finalRoast)) {
          parsedRoast = retried;
        }
      }

      if (parsedRoast) {
        script = parsedRoast.finalRoast;
        superlatives = parsedRoast.superlatives;
        recordRecentRoastAngleInBackground(roastLocale, parsedRoast.chosenAngle);
      } else {
        console.error(
          "[POST /api/roast/generate] Falling back after invalid LLM roast payload"
        );
        const topItemName =
          [...items].sort((a, b) => b.priceCents - a.priceCents)[0]?.name ??
          (roastLocale === "es" ? "el platillo más caro" : "the priciest dish");
        script =
          roastLocale === "es"
            ? `En ${receipt.restaurantName} alguien pidió ${topItemName} y dejó ${receipt.tipPercent}% de propina. El ticket ya habla solo.`
            : `At ${receipt.restaurantName}, somebody ordered ${topItemName} on a ${receipt.tipPercent}% tip. The receipt speaks for itself.`;
        superlatives = [];
      }

      await db
        .update(receipts)
        .set({
          roastScript: script,
          superlativesJson: superlatives,
        })
        .where(eq(receipts.id, receipt.id));
    }

    // 2. Generate ElevenLabs MP3 & upload to S3 (audio_upgrade only)
    let roastAudioUrl: string | null = receipt.roastAudioUrl ?? null;

    if (needsAudio && !roastAudioUrl) {
      const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
      if (!elevenLabsKey || !persona.elevenLabsVoiceId) {
        return NextResponse.json(
          {
            error:
              "ElevenLabs voice generation is not configured yet (missing ELEVENLABS_API_KEY or voice ID).",
            script,
            superlatives,
          },
          { status: 503 }
        );
      }

      const { buffer: audioBuffer, alignment } =
        await synthesizeElevenLabsWithTimestamps({
          voiceId: persona.elevenLabsVoiceId,
          text: script,
          locale: roastLocale,
          voiceSettings:
            getElevenLabsVoiceSettings(
              receipt.smackLevel,
              Boolean(receipt.explicitMode)
            ) ?? persona.voiceSettings,
        });
      roastAudioUrl = await uploadRoastAudio({ buffer: audioBuffer, slug });

      await db
        .update(receipts)
        .set({ roastAudioUrl, roastAlignmentJson: alignment })
        .where(eq(receipts.id, receipt.id));
    }

    await db.insert(banterEvents).values({
      receiptId: receipt.id,
      type: "table_roast",
      authorName: persona.name,
      content: script,
    });

    publishTableEvent(slug, "roast_ready");
    publishTableEvent(slug, "banter_posted");

    return NextResponse.json({
      script,
      audioUrl: roastAudioUrl,
      superlatives,
      personaName: persona.name,
      cached: false,
    });
  } catch (error) {
    console.error("[POST /api/roast/generate] Error:", error);
    return NextResponse.json(
      { error: "Failed to generate table roast" },
      { status: 500 }
    );
  }
}
