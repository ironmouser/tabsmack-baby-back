import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  groups,
  receipts,
  lineItems,
  receiptDiners,
  banterEvents,
} from "@/db/schema";
import {
  scanReceiptImage,
  generateTableRoast,
  UnableToCaptureReceiptError,
} from "@/lib/receipt-ocr";
import { uploadReceiptImage } from "@/lib/s3";
import {
  getSession,
  GUEST_USER_COOKIE_NAME,
  parseVerifiedGuestHostUserId,
  setSignedUserIdCookie,
} from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { normalizeLocale } from "@/lib/i18n";
import { resolveServerLocale } from "@/lib/i18n-server";
import type { SplitMode } from "@/lib/split-math";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
};

function resolveImageMimeType(file: File): string | null {
  if (file.type && file.type.startsWith("image/")) {
    return file.type;
  }
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext && ext in EXTENSION_MIME_MAP) {
    return EXTENSION_MIME_MAP[ext];
  }
  return null;
}

function generateSlug(length = 6): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(length);
  let slug = "";
  for (let i = 0; i < length; i++) {
    slug += alphabet[bytes[i] % alphabet.length];
  }
  return slug;
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, {
    keyPrefix: "receipts:scan",
    limit: 10,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many scan requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing receipt image file" },
        { status: 400 }
      );
    }

    const resolvedMimeType = resolveImageMimeType(file);
    if (!resolvedMimeType) {
      return NextResponse.json(
        { error: "Uploaded file must be an image" },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds 10MB limit" },
        { status: 413 }
      );
    }

    const tipPercentRaw = Number(formData.get("tipPercent") ?? 20);
    const tipPercent = Number.isFinite(tipPercentRaw)
      ? Math.min(100, Math.max(0, Math.round(tipPercentRaw)))
      : 20;

    const smackLevelRaw = Number(formData.get("smackLevel") ?? 2);
    const smackLevel = [1, 2, 3, 4].includes(smackLevelRaw)
      ? smackLevelRaw
      : 2;

    const splitModeRaw = formData.get("splitMode");
    const splitMode: SplitMode =
      splitModeRaw === "even" ? "even" : "itemized";

    const ownerNameRaw = formData.get("ownerName");
    const ownerName =
      typeof ownerNameRaw === "string" && ownerNameRaw.trim().length > 0
        ? ownerNameRaw.trim().slice(0, 40)
        : "Host";

    const groupIdRaw = formData.get("groupId");
    const groupId =
      typeof groupIdRaw === "string" && /^\d+$/.test(groupIdRaw)
        ? Number(groupIdRaw)
        : null;

    const localeRaw = formData.get("locale");
    const locale =
      typeof localeRaw === "string" && localeRaw.trim()
        ? normalizeLocale(localeRaw)
        : await resolveServerLocale();

    // Process image in-memory via OCR and upload to S3 (if configured)
    const arrayBuffer = await file.arrayBuffer();
    const imageBuffer = Buffer.from(arrayBuffer);
    const slug = generateSlug(6);

    const [scanned, imageKey] = await Promise.all([
      scanReceiptImage(imageBuffer, resolvedMimeType),
      uploadReceiptImage({
        buffer: imageBuffer,
        mimeType: resolvedMimeType,
        slug,
      }).catch((err) => {
        console.error("S3 upload failed (continuing without stored image):", err);
        return null;
      }),
    ]);

    let tableRoast: string;
    try {
      tableRoast = await generateTableRoast({
        restaurantName: scanned.restaurantName,
        items: scanned.items,
        subtotalCents: scanned.subtotalCents,
        splitMode,
        smackLevel,
        locale,
        printedTime: scanned.printedTime,
        serverName: scanned.serverName,
        hasAlcohol: scanned.hasAlcohol,
        taxCents: scanned.taxCents,
        surchargeCents: scanned.surchargeCents,
      });
    } catch {
      tableRoast =
        locale === "es"
          ? `Bienvenidos a ${scanned.restaurantName}. A ver a quién le da amnesia de repente con la última ronda.`
          : `Welcome to ${scanned.restaurantName}. Time to see who suddenly develops amnesia about that last round.`;
    }

    const { session } = await getSession();
    const cookieStore = await cookies();
    const parsedCookieUserId = parseVerifiedGuestHostUserId(
      cookieStore.get(GUEST_USER_COOKIE_NAME)?.value
    );

    const result = await db.transaction(async (tx) => {
      let ownerId: number | null = session?.user.id ?? null;
      let resolvedOwnerName = session?.user.name || ownerName;

      if (ownerId === null && parsedCookieUserId !== null) {
        const [existingUser] = await tx
          .select()
          .from(users)
          .where(eq(users.id, parsedCookieUserId))
          .limit(1);
        if (existingUser) {
          ownerId = existingUser.id;
          resolvedOwnerName = existingUser.name;
        }
      }

      if (ownerId === null) {
        const [newUser] = await tx
          .insert(users)
          .values({ name: resolvedOwnerName })
          .returning();
        ownerId = newUser.id;
      }

      let verifiedGroupId: number | null = null;
      if (groupId !== null) {
        const [ownedGroup] = await tx
          .select({ id: groups.id })
          .from(groups)
          .where(and(eq(groups.id, groupId), eq(groups.ownerId, ownerId)))
          .limit(1);
        verifiedGroupId = ownedGroup?.id ?? null;
      }

      const [receipt] = await tx
        .insert(receipts)
        .values({
          slug,
          ownerId,
          groupId: verifiedGroupId,
          restaurantName: scanned.restaurantName,
          subtotalCents: scanned.subtotalCents,
          taxCents: scanned.taxCents,
          surchargeCents: scanned.surchargeCents,
          discountCents: scanned.discountCents,
          tipPercent,
          hasAutoGratuity: scanned.hasAutoGratuity,
          splitMode,
          smackLevel,
          status: "open",
          locale,
          imageKey,
          cuisine: scanned.cuisine,
          hasAlcohol: scanned.hasAlcohol,
          ticketSize: scanned.ticketSize,
          printedTime: scanned.printedTime,
          serverName: scanned.serverName,
        })
        .returning();

      const insertedItems =
        scanned.items.length > 0
          ? await tx
              .insert(lineItems)
              .values(
                scanned.items.map((item) => ({
                  receiptId: receipt.id,
                  name: item.name,
                  priceCents: item.priceCents,
                  isSharedEvenly: false,
                }))
              )
              .returning()
          : [];

      const [hostDiner] = await tx
        .insert(receiptDiners)
        .values({
          receiptId: receipt.id,
          firstName: resolvedOwnerName,
          paymentMethod: "card",
          paymentStatus: "paid",
        })
        .returning();

      const [roastEvent] = await tx
        .insert(banterEvents)
        .values({
          receiptId: receipt.id,
          type: "table_roast",
          authorName: "TabSmack AI",
          content: tableRoast,
        })
        .returning();

      return {
        ownerId,
        receipt,
        items: insertedItems,
        hostDiner,
        roastEvent,
      };
    });

    const response = NextResponse.json(
      {
        slug: result.receipt.slug,
        receipt: result.receipt,
        items: result.items,
        hostDiner: result.hostDiner,
        banter: [result.roastEvent],
      },
      { status: 201 }
    );

    setSignedUserIdCookie(response, result.ownerId);

    return response;
  } catch (error) {
    if (
      error instanceof UnableToCaptureReceiptError ||
      error instanceof SyntaxError
    ) {
      return NextResponse.json(
        {
          code: "UNABLE_TO_CAPTURE",
          error: "Unable to capture receipt",
        },
        { status: 422 }
      );
    }
    console.error("Receipt scan failed:", error);
    return NextResponse.json(
      { error: "Failed to scan receipt" },
      { status: 500 }
    );
  }
}
