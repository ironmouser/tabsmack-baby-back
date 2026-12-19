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
  | "roast_ready"
  | "reel_ready"
  | "settings_updated"
  | "ammo_added";

export interface TableSseEvent {
  type: TableEventType;
  timestamp: number;
}

const globalForSse = globalThis as unknown as {
  tabsmackSseBus: EventEmitter | undefined;
};

const bus = globalForSse.tabsmackSseBus ?? new EventEmitter();
bus.setMaxListeners(200);

if (process.env.NODE_ENV !== "production") {
  globalForSse.tabsmackSseBus = bus;
}

export function publishTableEvent(slug: string, type: TableEventType): void {
  const payload: TableSseEvent = { type, timestamp: Date.now() };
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
