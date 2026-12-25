import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  text,
  integer,
  smallint,
  boolean,
  timestamp,
  uniqueIndex,
  index,
  pgEnum,
  jsonb,
  varchar,
  uuid,
  check,
} from "drizzle-orm/pg-core";

export interface TableSuperlative {
  dinerName: string;
  awardTitle: string;
  reason: string;
}

export interface ElevenLabsAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

export interface CachedReelAudioSegment {
  s3Key: string;
  durationSec: number;
  alignment: ElevenLabsAlignment;
}

export interface BeatTiming {
  index: number;
  text: string;
  startSec: number;
  endSec: number;
}

export const tableTierEnum = pgEnum("table_tier", [
  "free",
  "text_upgrade",
  "audio_upgrade",
]);

export const splitModeEnum = pgEnum("split_mode", ["itemized", "even"]);

export const receiptStatusEnum = pgEnum("receipt_status", ["open", "settled"]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "venmo",
  "cashapp",
  "zelle",
  "cash",
  "card",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "unpaid",
  "pending",
  "paid",
]);

export const banterEventTypeEnum = pgEnum("banter_event_type", [
  "table_roast",
  "cash_roast",
  "unclaimed_interrogation",
  "clap_back",
  "mic_drop",
  "collections_notice",
]);

export const roastTierEnum = pgEnum("roast_tier", ["text", "audio"]);

export const roastStatusEnum = pgEnum("roast_status", [
  "generating",
  "ready",
  "failed",
]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true }),
  image: text("image"),
  role: text("role").default("user").notNull(),
  plan: text("plan").default("free").notNull(),
  disabled: boolean("disabled").default(false).notNull(),
  onboardingCompleted: boolean("onboarding_completed").default(false).notNull(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  venmoHandle: text("venmo_handle"),
  cashappHandle: text("cashapp_handle"),
  zelleContact: text("zelle_contact"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refreshToken: text("refresh_token"),
    accessToken: text("access_token"),
    expiresAt: integer("expires_at"),
    tokenType: text("token_type"),
    scope: text("scope"),
    idToken: text("id_token"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("accounts_provider_account_idx").on(
      table.provider,
      table.providerAccountId
    ),
  ]
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    id: serial("id").primaryKey(),
    identifier: text("identifier").notNull(),
    token: text("token").notNull().unique(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("verification_tokens_identifier_token_idx").on(
      table.identifier,
      table.token
    ),
  ]
);

export const groups = pgTable("groups", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const groupMembers = pgTable("group_members", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  firstName: text("first_name").notNull(),
  phone: text("phone").notNull(),
  cashPaymentCount: integer("cash_payment_count").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const receipts = pgTable("receipts", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  ownerId: integer("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: integer("group_id").references(() => groups.id, {
    onDelete: "set null",
  }),
  restaurantName: text("restaurant_name").notNull(),
  subtotalCents: integer("subtotal_cents").notNull(),
  taxCents: integer("tax_cents").notNull(),
  surchargeCents: integer("surcharge_cents").default(0).notNull(),
  discountCents: integer("discount_cents").default(0).notNull(),
  tipPercent: integer("tip_percent").default(20).notNull(),
  hasAutoGratuity: boolean("has_auto_gratuity").default(false).notNull(),
  splitMode: splitModeEnum("split_mode").default("itemized").notNull(),
  smackLevel: integer("smack_level").default(2).notNull(),
  status: receiptStatusEnum("status").default("open").notNull(),
  locale: text("locale").default("en").notNull(),
  imageKey: text("image_key"),
  // Contextual Ad Routing tags (extracted during OCR)
  cuisine: text("cuisine"),
  hasAlcohol: boolean("has_alcohol").default(false).notNull(),
  ticketSize: text("ticket_size"),
  printedTime: text("printed_time"),
  serverName: text("server_name"),
  // Two-tier Table Roast Upgrade ($1.99 Text / $2.99 Audio + 1 free Encore Text)
  tier: tableTierEnum("tier").default("free").notNull(),
  freeEncoreTextCredits: integer("free_encore_text_credits").default(0).notNull(),
  selectedPersona: text("selected_persona").default("east_coast").notNull(),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  roastScript: text("roast_script"),
  roastAudioUrl: text("roast_audio_url"),
  roastAlignmentJson: jsonb("roast_alignment_json").$type<ElevenLabsAlignment>(),
  reelAudioCacheJson:
    jsonb("reel_audio_cache_json").$type<Record<string, CachedReelAudioSegment>>(),
  roastReelUrl: text("roast_reel_url"),
  roastReelCacheKey: text("roast_reel_cache_key"),
  roastReelCreatedBy: text("roast_reel_created_by"),
  roastReelCreatedAt: timestamp("roast_reel_created_at", {
    withTimezone: true,
  }),
  superlativesJson: jsonb("superlatives_json").$type<TableSuperlative[]>(),
  upgradedByName: text("upgraded_by_name"),
  upgradedByDinerId: integer("upgraded_by_diner_id"),
  explicitMode: boolean("explicit_mode").default(false).notNull(),
  explicitConfirmedAt: timestamp("explicit_confirmed_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const receiptDiners = pgTable("receipt_diners", {
  id: serial("id").primaryKey(),
  receiptId: integer("receipt_id")
    .notNull()
    .references(() => receipts.id, { onDelete: "cascade" }),
  groupMemberId: integer("group_member_id").references(() => groupMembers.id, {
    onDelete: "set null",
  }),
  firstName: text("first_name").notNull(),
  paymentMethod: paymentMethodEnum("payment_method"),
  paymentStatus: paymentStatusEnum("payment_status").default("unpaid").notNull(),
  tipPercentOverride: integer("tip_percent_override"),
  clapBackUsed: boolean("clap_back_used").default(false).notNull(),
  collectionsNotifiedAt: timestamp("collections_notified_at", {
    withTimezone: true,
  }),
  collectionsSessionId: text("collections_session_id"),
});

export const lineItems = pgTable("line_items", {
  id: serial("id").primaryKey(),
  receiptId: integer("receipt_id")
    .notNull()
    .references(() => receipts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  isSharedEvenly: boolean("is_shared_evenly").default(false).notNull(),
});

export const itemClaims = pgTable(
  "item_claims",
  {
    id: serial("id").primaryKey(),
    lineItemId: integer("line_item_id")
      .notNull()
      .references(() => lineItems.id, { onDelete: "cascade" }),
    dinerId: integer("diner_id")
      .notNull()
      .references(() => receiptDiners.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("item_claims_line_item_diner_idx").on(
      table.lineItemId,
      table.dinerId
    ),
  ]
);

export const banterEvents = pgTable(
  "banter_events",
  {
    id: serial("id").primaryKey(),
    receiptId: integer("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    roastId: uuid("roast_id").references(() => roasts.id, {
      onDelete: "set null",
    }),
    type: banterEventTypeEnum("type").notNull(),
    authorName: text("author_name").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("banter_events_roast_id_idx").on(table.roastId)]
);

export const banterReactions = pgTable(
  "banter_reactions",
  {
    id: serial("id").primaryKey(),
    banterEventId: integer("banter_event_id")
      .notNull()
      .references(() => banterEvents.id, { onDelete: "cascade" }),
    dinerId: integer("diner_id")
      .notNull()
      .references(() => receiptDiners.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("banter_reactions_event_diner_emoji_idx").on(
      table.banterEventId,
      table.dinerId,
      table.emoji
    ),
  ]
);

export const affiliateClicks = pgTable("affiliate_clicks", {
  id: serial("id").primaryKey(),
  receiptId: integer("receipt_id")
    .notNull()
    .references(() => receipts.id, { onDelete: "cascade" }),
  cardType: text("card_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const recentRoastAngles = pgTable(
  "recent_roast_angles",
  {
    id: serial("id").primaryKey(),
    language: text("language").notNull(),
    angle: text("angle").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("recent_roast_angles_language_created_at_idx").on(
      table.language,
      table.createdAt
    ),
  ]
);

export const roastAmmo = pgTable(
  "roast_ammo",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    submittedByDinerId: integer("submitted_by_diner_id").references(
      () => receiptDiners.id,
      { onDelete: "set null" }
    ),
    submittedByGuestId: varchar("submitted_by_guest_id", { length: 64 }),
    targetDinerId: integer("target_diner_id").references(
      () => receiptDiners.id,
      { onDelete: "cascade" }
    ),
    scope: text("scope").notNull().default("table"),
    text: varchar("text", { length: 80 }).notNull(),
    isAnonymous: boolean("is_anonymous").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("roast_ammo_session_created_at_idx").on(
      table.sessionId,
      table.createdAt
    ),
  ]
);

export const roasts = pgTable(
  "roasts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    personaId: text("persona_id").notNull(),
    tier: roastTierEnum("tier").notNull(),
    unlockedBy: text("unlocked_by").notNull(),
    unlockedByDinerId: integer("unlocked_by_diner_id"),
    status: roastStatusEnum("status").default("generating").notNull(),
    script: text("script"),
    summary: text("summary"),
    audioUrl: text("audio_url"),
    alignmentJson: jsonb("alignment_json").$type<ElevenLabsAlignment>(),
    beatTimings: jsonb("beat_timings").$type<BeatTiming[] | null>(),
    superlativesJson: jsonb("superlatives_json").$type<TableSuperlative[]>(),
    featuredDinerIds: jsonb("featured_diner_ids")
      .$type<string[]>()
      .default([])
      .notNull(),
    errorMessage: text("error_message"),
    explicitMode: boolean("explicit_mode").default(false).notNull(),
    explicitConfirmedAt: timestamp("explicit_confirmed_at", {
      withTimezone: true,
    }),
    smackLevel: integer("smack_level").default(2).notNull(),
    locale: text("locale").default("en").notNull(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("roasts_session_round_idx").on(
      table.sessionId,
      table.roundNumber
    ),
    index("roasts_session_id_idx").on(table.sessionId),
    index("roasts_stripe_payment_intent_id_idx").on(
      table.stripePaymentIntentId
    ),
  ]
);

export const roastReels = pgTable(
  "roast_reels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    receiptId: integer("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    roastId: uuid("roast_id").references(() => roasts.id, {
      onDelete: "set null",
    }),
    s3Key: text("s3_key").notNull(),
    videoUrl: text("video_url").notNull(),
    cacheKey: text("cache_key").notNull(),
    quoteText: text("quote_text").notNull(),
    clapBackText: text("clap_back_text"),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("roast_reels_receipt_created_at_idx").on(
      table.receiptId,
      table.createdAt
    ),
  ]
);

export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    rating: smallint("rating").notNull(),
    comment: varchar("comment", { length: 500 }),
    source: varchar("source", { length: 32 }).notNull(),
    locale: varchar("locale", { length: 8 }).notNull(),
    theme: varchar("theme", { length: 16 }).notNull(),
    userAgent: varchar("user_agent", { length: 256 }),
    tableId: varchar("table_id", { length: 64 }),
    ipHash: varchar("ip_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      "feedback_rating_check",
      sql`${table.rating} >= 1 AND ${table.rating} <= 5`
    ),
    index("feedback_created_at_idx").on(table.createdAt),
    index("feedback_ip_hash_idx").on(table.ipHash),
  ]
);
