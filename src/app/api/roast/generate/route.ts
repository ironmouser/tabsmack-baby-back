import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  banterEvents,
  itemClaims,
  lineItems,
  receiptDiners,
  receipts,
  roastAmmo,
  roasts,
} from "@/db/schema";
import { callOpenRouter, getRoastModel } from "@/lib/ai";
import { checkRateLimit } from "@/lib/rate-limit";
import { computeBeatTimings } from "@/lib/beat-timings";
import { synthesizeElevenLabsWithTimestamps } from "@/lib/elevenlabs";
import { normalizeLocale } from "@/lib/i18n";
import { getPersonaServerById } from "@/lib/personas-server";
import {
  countProfanityMatches,
  getElevenLabsVoiceSettings,
  getExplicitModePromptBlock,
  getGlobalAntiTameRule,
  getToneDescription,
  hasExplicitProfanityFloor,
} from "@/lib/receipt-ocr";
import {
  getRecentRoastAngles,
  recordRecentRoastAngleInBackground,
} from "@/lib/roast-angle-cache";
import {
  buildCompactRoastSummary,
  buildEncoreContextBlock,
  buildRoastUserPrompt,
  computeReceiptFacts,
  containsBannedCliche,
  formatUserAmmoLines,
  parseRoastJsonResponse,
  pickRandomTargetFocus,
  ROAST_GENERATION_SAMPLING,
  sampleSlangForPersona,
  selectSpotlightDiners,
} from "@/lib/roast-variety";
import { uploadRoastAudio } from "@/lib/s3";
import { publishTableEvent } from "@/lib/sse-bus";

const GenerateRequestSchema = z.object({
  slug: z.string().trim().min(1),
  roastId: z.string().uuid().optional(),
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

  let activeRoastForError:
    | { id: string; roundNumber: number; slug: string }
    | null = null;

  try {
    const body = await req.json();
    const parsedReq = GenerateRequestSchema.safeParse(body);
    if (!parsedReq.success) {
      return NextResponse.json(
        { error: "Valid receipt slug is required" },
        { status: 400 }
      );
    }

    const { slug, roastId } = parsedReq.data;
    const [receipt] = await db
      .select()
      .from(receipts)
      .where(eq(receipts.slug, slug))
      .limit(1);

    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    // Resolve target roast record (specific roastId, latest round, or legacy receipt fallback)
    const [targetRoast] = roastId
      ? await db
          .select()
          .from(roasts)
          .where(and(eq(roasts.id, roastId), eq(roasts.sessionId, receipt.id)))
          .limit(1)
      : await db
          .select()
          .from(roasts)
          .where(eq(roasts.sessionId, receipt.id))
          .orderBy(desc(roasts.roundNumber))
          .limit(1);

    if (roastId && !targetRoast) {
      return NextResponse.json({ error: "Roast round not found" }, { status: 404 });
    }

    if (!targetRoast && receipt.tier === "free") {
      return NextResponse.json(
        { error: "Upgrade required for persona roast generation" },
        { status: 403 }
      );
    }

    if (targetRoast) {
      activeRoastForError = {
        id: targetRoast.id,
        roundNumber: targetRoast.roundNumber,
        slug,
      };
    }

    const needsAudio = targetRoast
      ? targetRoast.tier === "audio"
      : receipt.tier === "audio_upgrade";
    const existingScript = targetRoast
      ? targetRoast.script
      : receipt.roastScript;
    const existingAudioUrl = targetRoast
      ? targetRoast.audioUrl
      : receipt.roastAudioUrl;
    const existingSuperlatives = targetRoast
      ? (targetRoast.superlativesJson ?? [])
      : (receipt.superlativesJson ?? []);
    const alreadyGenerated =
      Boolean(existingScript) && (!needsAudio || Boolean(existingAudioUrl));

    if (alreadyGenerated) {
      return NextResponse.json({
        roastId: targetRoast?.id ?? null,
        roundNumber: targetRoast?.roundNumber ?? 1,
        script: existingScript,
        audioUrl: existingAudioUrl,
        superlatives: existingSuperlatives,
        cached: true,
      });
    }

    const roastLocale = normalizeLocale(targetRoast?.locale ?? receipt.locale);
    const persona = getPersonaServerById(
      targetRoast?.personaId ?? receipt.selectedPersona,
      roastLocale
    );

    // 1. Generate script + superlatives via OpenRouter (DeepSeek V4.1 Flash, ZDR) if not yet saved
    let script = existingScript;
    let superlatives = existingSuperlatives;
    let dinerNames: string[] | null = null;

    if (!script) {
      const [items, diners, ammoRows, priorRoundRows] = await Promise.all([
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
            createdAt: roastAmmo.createdAt,
          })
          .from(roastAmmo)
          .where(eq(roastAmmo.sessionId, receipt.id))
          .orderBy(asc(roastAmmo.createdAt)),
        db
          .select({
            id: roasts.id,
            roundNumber: roasts.roundNumber,
            personaId: roasts.personaId,
            summary: roasts.summary,
            script: roasts.script,
            featuredDinerIds: roasts.featuredDinerIds,
            createdAt: roasts.createdAt,
          })
          .from(roasts)
          .where(and(eq(roasts.sessionId, receipt.id), eq(roasts.status, "ready")))
          .orderBy(asc(roasts.roundNumber)),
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

      const ammoByDinerId = new Map<number, string[]>();
      for (const row of ammoRows) {
        if (row.scope === "diner" && row.targetDinerId !== null) {
          const clean = row.text.trim();
          if (!clean) continue;
          const list = ammoByDinerId.get(row.targetDinerId) ?? [];
          list.push(clean);
          ammoByDinerId.set(row.targetDinerId, list);
        }
      }

      const dinerSummaries = diners.map((d) => {
        const claimed = items.filter((i) =>
          (claimersByItem.get(i.id) ?? []).includes(d.id)
        );
        const dinerAmmo = ammoByDinerId.get(d.id) ?? [];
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
          ...(dinerAmmo.length > 0 ? { ammo: dinerAmmo } : {}),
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

      const isExplicit = Boolean(targetRoast?.explicitMode ?? receipt.explicitMode);
      const effectiveSmackLevel = targetRoast?.smackLevel ?? receipt.smackLevel;
      const toneBlock = getToneDescription(
        effectiveSmackLevel,
        roastLocale,
        isExplicit
      );
      const modeBlock = isExplicit
        ? `${toneBlock}\n\n${getExplicitModePromptBlock(roastLocale)}`
        : toneBlock;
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
      dinerNames = diners.map((d) => d.firstName);
      const slangTerms = sampleSlangForPersona(persona.id, roastLocale, 3);
      const userAmmoLines = formatUserAmmoLines({
        ammoRows,
        dinerNameById,
        locale: roastLocale,
      });

      const currentRoundNumber = targetRoast?.roundNumber ?? 1;
      const completedPriorRounds = priorRoundRows.filter(
        (r) => !targetRoast || r.id !== targetRoast.id
      );
      const lastCompletedRoundAt =
        completedPriorRounds.length > 0
          ? completedPriorRounds[completedPriorRounds.length - 1].createdAt
          : null;
      const freshAmmoByDinerId = new Set<string>();
      for (const row of ammoRows) {
        if (
          row.scope === "diner" &&
          row.targetDinerId !== null &&
          (!lastCompletedRoundAt || row.createdAt > lastCompletedRoundAt)
        ) {
          freshAmmoByDinerId.add(String(row.targetDinerId));
        }
      }

      const spotlightInputs = diners.map((d, idx) => {
        const summary = dinerSummaries[idx];
        return {
          id: String(d.id),
          name: d.firstName,
          claimedSubtotalDollars: summary?.claimedSubtotalDollars ?? 0,
          itemCount: summary?.items.length ?? 0,
        };
      });
      const { spotlightDiners, alreadyRoasted } = selectSpotlightDiners(
        spotlightInputs,
        completedPriorRounds,
        freshAmmoByDinerId,
        3
      );

      const priorSummaries = completedPriorRounds
        .map((r) => r.summary?.trim() || r.script?.trim().slice(0, 140) || "")
        .filter(Boolean);
      const samePersonaEncore = completedPriorRounds.some(
        (r) => r.personaId === persona.id
      );
      const encoreContext = buildEncoreContextBlock({
        locale: roastLocale,
        roundNumber: currentRoundNumber,
        priorSummaries,
        samePersonaEncore,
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
          encoreContext,
          userAmmoLines,
          slangTerms,
          slangMaxUse: 2,
          spotlightDiners,
          alreadyRoastedDiners: alreadyRoasted,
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
      const bannedOpts = { locale: roastLocale, personaId: persona.id };
      if (
        parsedRoast &&
        containsBannedCliche(parsedRoast.finalRoast, bannedOpts)
      ) {
        const retryAvoid = parsedRoast.chosenAngle
          ? [parsedRoast.chosenAngle, ...recentAngles].slice(0, 12)
          : recentAngles;
        const retried = await requestRoast(retryAvoid, 1.1);
        if (retried && !containsBannedCliche(retried.finalRoast, bannedOpts)) {
          parsedRoast = retried;
        }
      }

      let chosenAngleForSummary: string | null = null;
      const validDinerIds = new Set(diners.map((d) => String(d.id)));
      let featuredDinerIds: string[] = spotlightDiners.map((d) => d.id);
      if (parsedRoast) {
        script = parsedRoast.finalRoast;
        superlatives = parsedRoast.superlatives;
        chosenAngleForSummary = parsedRoast.chosenAngle;
        const validatedIds = parsedRoast.featuredDinerIds.filter((id) =>
          validDinerIds.has(id)
        );
        if (validatedIds.length > 0) {
          featuredDinerIds = validatedIds;
        }
        recordRecentRoastAngleInBackground(roastLocale, parsedRoast.chosenAngle);

        // Profanity floor check for paid 18+ upgrades: ensure at least 2 natural curse words
        if (isExplicit && script && !hasExplicitProfanityFloor(script, roastLocale, 2)) {
          try {
            const rewritePrompt =
              roastLocale === "es"
                ? `Reescribe este roast de mesa 18+ (Comedy Central Roast) conservando EXACTAMENTE la misma voz, los mismos nombres, platillos, precios y saltos de párrafo (\\n\\n), pero elevando el tono picante y tejiendo de forma natural entre 2 y 4 groserías adultas (carajo, mierda, cabrón, joder, pinche, pendejo, mamada, maldito). Sin censura, sin sustitutos tibios, sin guiones largos y sin comillas envolviendo el texto. Devuelve SOLO el texto reescrito:\n\n${script}`
                : `Rewrite this 18+ adult table roast (R-rated Comedy Central Roast energy) keeping the EXACT same persona voice, diner names, receipt items, prices, and paragraph breaks (\\n\\n), but dial up the raunchy adult punchlines and weave in 2 to 4 natural curse words (fuck, fucking, shit, ass, bitch, damn, bullshit, hell). No PG substitutes, no em-dashes, no surrounding quotes. Return ONLY the rewritten script:\n\n${script}`;
            const rewriteCompletion = await callOpenRouter({
              model: getRoastModel(),
              temperature: 1.0,
              max_tokens: 360,
              messages: [
                {
                  role: "system",
                  content: `${persona.systemPrompt}\n\n${getExplicitModePromptBlock(roastLocale)}`,
                },
                { role: "user", content: rewritePrompt },
              ],
            });
            const rewritten = (
              rewriteCompletion.choices[0]?.message?.content ?? ""
            )
              .trim()
              .replace(/^["'“”]+|["'“”]+$/g, "");
            if (
              rewritten &&
              countProfanityMatches(rewritten, roastLocale) >
                countProfanityMatches(script, roastLocale)
            ) {
              script = rewritten;
            }
          } catch (rewriteErr) {
            console.warn(
              "[POST /api/roast/generate] 18+ profanity rewrite pass failed:",
              rewriteErr
            );
          }
        }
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

      if (targetRoast) {
        const compactSummary = buildCompactRoastSummary({
          roundNumber: targetRoast.roundNumber,
          personaName: persona.name,
          chosenAngle: chosenAngleForSummary,
          superlatives,
          script,
        });
        await db
          .update(roasts)
          .set({
            script,
            summary: compactSummary,
            superlativesJson: superlatives,
            featuredDinerIds,
            ...(!needsAudio ? { status: "ready" as const } : {}),
            updatedAt: new Date(),
          })
          .where(eq(roasts.id, targetRoast.id));
      }
    }

    // 2. Generate ElevenLabs MP3 & upload to S3 (audio tier only)
    let roastAudioUrl: string | null = existingAudioUrl ?? null;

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

      if (!dinerNames) {
        const dinerRows = await db
          .select({ firstName: receiptDiners.firstName })
          .from(receiptDiners)
          .where(eq(receiptDiners.receiptId, receipt.id));
        dinerNames = dinerRows.map((d) => d.firstName);
      }

      const { buffer: audioBuffer, alignment } =
        await synthesizeElevenLabsWithTimestamps({
          voiceId: persona.elevenLabsVoiceId,
          text: script,
          locale: roastLocale,
          voiceSettings:
            getElevenLabsVoiceSettings(
              targetRoast?.smackLevel ?? receipt.smackLevel,
              Boolean(targetRoast?.explicitMode ?? receipt.explicitMode)
            ) ?? persona.voiceSettings,
          dinerNames,
        });
      const beatTimings = computeBeatTimings(script, alignment);
      roastAudioUrl = await uploadRoastAudio({
        buffer: audioBuffer,
        slug,
        roastId: targetRoast?.id,
      });

      await db
        .update(receipts)
        .set({ roastAudioUrl, roastAlignmentJson: alignment })
        .where(eq(receipts.id, receipt.id));

      if (targetRoast) {
        await db
          .update(roasts)
          .set({
            audioUrl: roastAudioUrl,
            alignmentJson: alignment,
            beatTimings,
            status: "ready",
            updatedAt: new Date(),
          })
          .where(eq(roasts.id, targetRoast.id));
      }
    } else if (targetRoast && targetRoast.status !== "ready") {
      await db
        .update(roasts)
        .set({
          status: "ready",
          updatedAt: new Date(),
        })
        .where(eq(roasts.id, targetRoast.id));
    }

    await db.insert(banterEvents).values({
      receiptId: receipt.id,
      roastId: targetRoast?.id ?? null,
      type: "table_roast",
      authorName: persona.name,
      content: script,
    });

    if (targetRoast) {
      publishTableEvent(slug, "roast_ready", {
        roast_id: targetRoast.id,
        round_number: targetRoast.roundNumber,
        persona_id: targetRoast.personaId,
        tier: targetRoast.tier,
        unlocked_by: targetRoast.unlockedBy,
        status: "ready",
        script,
        audio_url: roastAudioUrl,
      });
    } else {
      publishTableEvent(slug, "roast_ready");
    }
    publishTableEvent(slug, "banter_posted");

    return NextResponse.json({
      roastId: targetRoast?.id ?? null,
      roundNumber: targetRoast?.roundNumber ?? 1,
      script,
      audioUrl: roastAudioUrl,
      superlatives,
      personaName: persona.name,
      cached: false,
    });
  } catch (error) {
    console.error("[POST /api/roast/generate] Error:", error);
    if (activeRoastForError) {
      const errorMessage =
        error instanceof Error ? error.message : "Failed to generate table roast";
      try {
        await db
          .update(roasts)
          .set({
            status: "failed",
            errorMessage,
            updatedAt: new Date(),
          })
          .where(eq(roasts.id, activeRoastForError.id));
      } catch (dbErr) {
        console.error("[POST /api/roast/generate] Failed to persist roast error:", dbErr);
      }
      publishTableEvent(activeRoastForError.slug, "roast_failed", {
        roast_id: activeRoastForError.id,
        round_number: activeRoastForError.roundNumber,
        status: "failed",
        error_message: errorMessage,
      });
    }
    return NextResponse.json(
      { error: "Failed to generate table roast" },
      { status: 500 }
    );
  }
}
