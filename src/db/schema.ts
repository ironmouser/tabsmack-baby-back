import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";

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
]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  venmoHandle: text("venmo_handle"),
  cashappHandle: text("cashapp_handle"),
  zelleContact: text("zelle_contact"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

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
  imageKey: text("image_key"),
  // Contextual Ad Routing tags (extracted during OCR)
  cuisine: text("cuisine"),
  hasAlcohol: boolean("has_alcohol").default(false).notNull(),
  ticketSize: text("ticket_size"),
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
  clapBackUsed: boolean("clap_back_used").default(false).notNull(),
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

export const banterEvents = pgTable("banter_events", {
  id: serial("id").primaryKey(),
  receiptId: integer("receipt_id")
    .notNull()
    .references(() => receipts.id, { onDelete: "cascade" }),
  type: banterEventTypeEnum("type").notNull(),
  authorName: text("author_name").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
