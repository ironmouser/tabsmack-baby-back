import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateRoastRound } from "@/lib/roast-generator";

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Valid receipt slug is required" },
      { status: 400 }
    );
  }

  const parsedReq = GenerateRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: "Valid receipt slug is required" },
      { status: 400 }
    );
  }

  const outcome = await generateRoastRound(parsedReq.data);

  if (!outcome.ok) {
    return NextResponse.json(
      {
        error: outcome.error,
        ...(outcome.script !== undefined ? { script: outcome.script } : {}),
        ...(outcome.superlatives !== undefined
          ? { superlatives: outcome.superlatives }
          : {}),
      },
      { status: outcome.status }
    );
  }

  return NextResponse.json({
    roastId: outcome.roastId,
    roundNumber: outcome.roundNumber,
    script: outcome.script,
    audioUrl: outcome.audioUrl,
    superlatives: outcome.superlatives,
    ...(outcome.personaName ? { personaName: outcome.personaName } : {}),
    cached: outcome.cached,
  });
}
