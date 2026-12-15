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
} from "@/db/schema";
import { callOpenRouter, getRoastModel } from "@/lib/ai";
import { normalizeLocale } from "@/lib/i18n";
import { getPersonaServerById } from "@/lib/personas-server";
import {
  getElevenLabsVoiceSettings,
  getExplicitModePromptBlock,
  getGlobalAntiTameRule,
  getRoastTemperature,
  getToneDescription,
} from "@/lib/receipt-ocr";
import { uploadRoastAudio } from "@/lib/s3";
import { publishTableEvent } from "@/lib/sse-bus";

const GenerateRequestSchema = z.object({
  slug: z.string().trim().min(1),
});

const DeepSeekRoastSchema = z.object({
  script: z.string().min(1),
  superlatives: z
    .array(
      z.object({
        dinerName: z.string().min(1),
        awardTitle: z.string().min(1),
        reason: z.string().min(1),
      })
    )
    .default([]),
});

export async function POST(req: NextRequest) {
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
      const [items, diners] = await Promise.all([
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

      const billSummary = {
        restaurantName: receipt.restaurantName,
        subtotalDollars: Number((receipt.subtotalCents / 100).toFixed(2)),
        tipPercentage: receipt.tipPercent,
        hasAutoGratuity: receipt.hasAutoGratuity,
        splitMode: receipt.splitMode,
        unclaimedItems,
        diners: dinerSummaries,
      };

      const isExplicit = Boolean(receipt.explicitMode);
      const modeBlock = isExplicit
        ? getExplicitModePromptBlock(roastLocale)
        : getToneDescription(receipt.smackLevel, roastLocale);
      const systemPrompt = `${persona.systemPrompt}\n\n${getGlobalAntiTameRule(roastLocale)}\n\n${modeBlock}`;

      const completion = await callOpenRouter({
        model: getRoastModel(),
        response_format: { type: "json_object" },
        temperature: getRoastTemperature(receipt.smackLevel, isExplicit),
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content:
              roastLocale === "es"
                ? `Rostiza a esta mesa en español basándote en los siguientes datos de la cuenta:\n${JSON.stringify(billSummary)}`
                : `Roast this dinner table based on the following receipt data:\n${JSON.stringify(billSummary)}`,
          },
        ],
      });

      const rawText = completion.choices[0]?.message?.content;
      if (!rawText) {
        throw new Error("OpenRouter returned empty roast response");
      }

      const parsedRoast = DeepSeekRoastSchema.parse(JSON.parse(rawText));
      script = parsedRoast.script;
      superlatives = parsedRoast.superlatives;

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

      const ttsRes = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${persona.elevenLabsVoiceId}?output_format=mp3_44100_128`,
        {
          method: "POST",
          headers: {
            "xi-api-key": elevenLabsKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            text: script,
            model_id: "eleven_turbo_v2_5",
            language_code: roastLocale,
            voice_settings:
              getElevenLabsVoiceSettings(
                receipt.smackLevel,
                Boolean(receipt.explicitMode)
              ) ?? persona.voiceSettings,
          }),
        }
      );

      if (!ttsRes.ok) {
        const errText = await ttsRes.text();
        throw new Error(`ElevenLabs failed (${ttsRes.status}): ${errText}`);
      }

      const audioBuffer = Buffer.from(await ttsRes.arrayBuffer());
      roastAudioUrl = await uploadRoastAudio({ buffer: audioBuffer, slug });

      await db
        .update(receipts)
        .set({ roastAudioUrl })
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
