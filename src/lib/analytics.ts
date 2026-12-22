export type ShareMethod =
  | "sms"
  | "instagram"
  | "tiktok"
  | "whatsapp"
  | "copy_link"
  | "native_share";

export type ShareContentType =
  | "smackshot"
  | "roastreel"
  | "audio_clip"
  | "bill_split";

export type UpgradeType = "text" | "audio";

type GtagParams = Record<string, string | number | boolean>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (
      command: string,
      eventNameOrTarget: string | Date,
      params?: GtagParams
    ) => void;
  }
}

function trackEvent(eventName: string, params: GtagParams = {}) {
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    window.gtag("event", eventName, params);
  }
}

export function getPartySizeBucket(size: number): string {
  if (size <= 2) return "1-2";
  if (size <= 4) return "3-4";
  if (size <= 6) return "5-6";
  return "7+";
}

export function toSmackLevelLabel(level: number | string): string {
  if (typeof level === "string") return level;
  switch (level) {
    case 1:
      return "mild";
    case 2:
      return "spicy";
    case 3:
      return "ruthless";
    case 4:
      return "unhinged";
    default:
      return String(level);
  }
}

export function toUpgradeType(tier: "text_upgrade" | "audio_upgrade"): UpgradeType {
  return tier === "audio_upgrade" ? "audio" : "text";
}

export const analytics = {
  receiptScanned(opts: {
    itemCount: number;
    hasAutoGratuity: boolean;
    language: string;
  }) {
    trackEvent("receipt_scanned", {
      item_count: opts.itemCount,
      has_auto_gratuity: String(opts.hasAutoGratuity),
      language: opts.language,
    });
  },

  tableCreated(partySize: number) {
    trackEvent("table_created", {
      party_size: partySize,
      party_size_bucket: getPartySizeBucket(partySize),
    });
  },

  groupOptIn(optedIn: boolean, optInCount: number, partySize: number) {
    trackEvent("group_opt_in", {
      opted_in: String(optedIn),
      opt_in_count: optInCount,
      party_size: partySize,
    });
  },

  ammoSubmitted(ammoCount: number, totalCharLength: number, roundNumber: number) {
    // Never send raw ammo text to GA4 (PII risk + 100-char parameter limit)
    trackEvent("ammo_submitted", {
      ammo_count: ammoCount,
      ammo_char_length: totalCharLength,
      round_number: roundNumber,
    });
  },

  upgradeSelected(opts: {
    upgradeType: UpgradeType;
    persona: string;
    smackLevel: number | string;
    isRunback: boolean;
    roundNumber: number;
    partySize: number;
    is18Plus: boolean;
  }) {
    trackEvent("upgrade_selected", {
      upgrade_type: opts.upgradeType,
      persona: opts.persona,
      smack_level: toSmackLevelLabel(opts.smackLevel),
      is_runback: String(opts.isRunback),
      round_number: opts.roundNumber,
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
    });
  },

  beginCheckout(opts: {
    value: number;
    upgradeType: UpgradeType;
    persona: string;
    smackLevel: number | string;
    isRunback: boolean;
    roundNumber: number;
    usedAmmo: boolean;
    partySize: number;
    is18Plus: boolean;
  }) {
    trackEvent("begin_checkout", {
      value: opts.value,
      currency: "USD",
      upgrade_type: opts.upgradeType,
      persona: opts.persona,
      smack_level: toSmackLevelLabel(opts.smackLevel),
      is_runback: String(opts.isRunback),
      round_number: opts.roundNumber,
      used_ammo: String(opts.usedAmmo),
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
    });
  },

  purchase(opts: {
    value: number;
    upgradeType: UpgradeType;
    persona: string;
    smackLevel: number | string;
    isRunback: boolean;
    roundNumber: number;
    usedAmmo: boolean;
    partySize: number;
    is18Plus: boolean;
    transactionId?: string;
  }) {
    if (opts.value <= 0) return;
    trackEvent("purchase", {
      value: opts.value,
      currency: "USD",
      upgrade_type: opts.upgradeType,
      persona: opts.persona,
      smack_level: toSmackLevelLabel(opts.smackLevel),
      is_runback: String(opts.isRunback),
      round_number: opts.roundNumber,
      used_ammo: String(opts.usedAmmo),
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
      ...(opts.transactionId ? { transaction_id: opts.transactionId } : {}),
    });
  },

  promoUpgradeRedeemed(opts: {
    coupon: string;
    upgradeType: UpgradeType;
    persona: string;
    smackLevel: number | string;
    partySize: number;
    is18Plus: boolean;
  }) {
    trackEvent("promo_upgrade_redeemed", {
      coupon: opts.coupon.slice(0, 100),
      upgrade_type: opts.upgradeType,
      persona: opts.persona,
      smack_level: toSmackLevelLabel(opts.smackLevel),
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
    });
  },

  roastGenerated(opts: {
    persona: string;
    language: string;
    smackLevel: number | string;
    roundNumber: number;
    usedAmmo: boolean;
    partySize: number;
    is18Plus: boolean;
  }) {
    trackEvent("roast_generated", {
      persona: opts.persona,
      language: opts.language,
      smack_level: toSmackLevelLabel(opts.smackLevel),
      round_number: opts.roundNumber,
      used_ammo: String(opts.usedAmmo),
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
    });
  },

  roastRunback(opts: {
    roundNumber: number;
    persona: string;
    changedPersona: boolean;
    smackLevel: number | string;
    usedAmmo: boolean;
    partySize: number;
    is18Plus: boolean;
  }) {
    trackEvent("roast_runback", {
      round_number: opts.roundNumber,
      persona: opts.persona,
      changed_persona: String(opts.changedPersona),
      smack_level: toSmackLevelLabel(opts.smackLevel),
      used_ammo: String(opts.usedAmmo),
      party_size: opts.partySize,
      is_18_plus: String(opts.is18Plus),
    });
  },

  banterReaction(opts: {
    reactionCount: number;
    roundNumber: number;
    partySize: number;
    smackLevel: number | string;
  }) {
    trackEvent("banter_reaction", {
      reaction_count: opts.reactionCount,
      round_number: opts.roundNumber,
      party_size: opts.partySize,
      smack_level: toSmackLevelLabel(opts.smackLevel),
    });
  },

  clapBackSent(opts: {
    roundNumber: number;
    partySize: number;
    smackLevel: number | string;
  }) {
    trackEvent("clap_back_sent", {
      round_number: opts.roundNumber,
      party_size: opts.partySize,
      smack_level: toSmackLevelLabel(opts.smackLevel),
    });
  },

  share(opts: {
    method: ShareMethod;
    contentType: ShareContentType;
    persona?: string;
    smackLevel?: number | string;
  }) {
    trackEvent("share", {
      method: opts.method,
      content_type: opts.contentType,
      ...(opts.persona ? { persona: opts.persona } : {}),
      ...(opts.smackLevel !== undefined
        ? { smack_level: toSmackLevelLabel(opts.smackLevel) }
        : {}),
    });
  },
};
