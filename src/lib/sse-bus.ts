import "server-only";

import { EventEmitter } from "events";

export type TableEventType =
  | "claim_toggled"
  | "item_shared_toggled"
  | "diner_joined"
  | "payment_updated"
  | "banter_posted"
  | "banter_reacted"
  | "table_upgraded"
  | "roast_started"
  | "roast_ready"
  | "roast_failed"
  | "roast_duplicate_refunded"
  | "reel_ready"
  | "settings_updated"
  | "ammo_added";

export interface TableSseEvent {
  type: TableEventType;
  timestamp: number;
  roast_id?: string;
  round_number?: number;
  persona_id?: string;
  tier?: "text" | "audio";
  unlocked_by?: string;
  status?: "generating" | "ready" | "failed";
  script?: string | null;
  audio_url?: string | null;
  error_message?: string;
  diner_client_id?: string | null;
  unlocked_by_original?: string;
  message?: string;
  splitMode?: "itemized" | "even";
}

const globalForSse = globalThis as unknown as {
  tabsmackSseBus: EventEmitter | undefined;
};

const bus = globalForSse.tabsmackSseBus ?? new EventEmitter();
bus.setMaxListeners(200);

if (process.env.NODE_ENV !== "production") {
  globalForSse.tabsmackSseBus = bus;
}

export function publishTableEvent(
  slug: string,
  type: TableEventType,
  data?: Omit<TableSseEvent, "type" | "timestamp">
): void {
  const payload: TableSseEvent = {
    type,
    timestamp: Date.now(),
    ...(data ?? {}),
  };
  bus.emit(`receipt:${slug}`, payload);
}

export function subscribeTableEvents(
  slug: string,
  listener: (event: TableSseEvent) => void
): () => void {
  const channel = `receipt:${slug}`;
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}
