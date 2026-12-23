"use client";

import { useState } from "react";
import { Flame, Lock, MessageSquare, Sparkles, Volume2, X } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

interface DismissibleBannerProps {
  headline: string;
  body: string;
  cta: string;
  onUpgrade: () => void;
  onDismiss: () => void;
}

/**
 * Slim, dismissible inline banner used for pre-payment upgrade placements
 * (Bill Summary on Claim tab and Tip Setup on Scanner step).
 */
export function SlimPrePaymentUpgradeBanner({
  headline,
  body,
  cta,
  onUpgrade,
  onDismiss,
}: DismissibleBannerProps) {
  const { t } = useLocale();

  return (
    <div className="relative flex items-center justify-between gap-2.5 rounded-2xl bg-[#120D0C]/58 backdrop-blur-[18px] backdrop-saturate-150 py-3 pr-2.5 pl-3.5 text-[#FAF9F6] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-white/[0.14]">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/20 text-[#F04E23]">
          <Flame className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-bold leading-snug text-[#FAF9F6]">
            {headline}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[#FAF9F6]/75">
            {body}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onUpgrade}
          className="min-h-[36px] rounded-full bg-[#F04E23] px-3 text-[11.5px] font-bold text-white shadow-xs active:scale-[0.97] transition-transform"
        >
          {cta}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.upgradePlacements.dismissAria}
          className="flex h-8 w-8 items-center justify-center rounded-full text-[#FAF9F6]/55 hover:bg-white/10 hover:text-white active:scale-95 transition-colors"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Placement 4: Highlighted card shown on Summary tab once the diner is paid/pending
 * and at least 1 other diner at the table is still unpaid.
 */
export function PostSettlementUpgradeCard({
  onUpgrade,
}: {
  onUpgrade: () => void;
}) {
  const { t } = useLocale();
  const copy = t.upgradePlacements.postSettlement;

  return (
    <div className="elev-floating-dark rounded-2xl p-4 text-[#FAF9F6]">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F04E23]/20 text-[#F04E23] ring-1 ring-[#F04E23]/35">
          <Volume2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-extrabold leading-snug text-[#FAF9F6]">
            {copy.headline}
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-[#FAF9F6]/75">
            {copy.body}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onUpgrade}
        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F04E23] px-4 text-[13px] font-bold text-white shadow-sm active:scale-[0.98] transition-transform"
      >
        <Flame className="h-4 w-4" aria-hidden="true" />
        <span>{copy.cta}</span>
      </button>
    </div>
  );
}

/**
 * Placement 5: Subtle locked audio-wave bar pinned above the Roast Chat composer
 * on free-tier tables.
 */
export function InChatLockedAudioBar({
  onUnlockAudio,
}: {
  onUnlockAudio: () => void;
}) {
  const { t } = useLocale();
  const copy = t.upgradePlacements.inChat;

  return (
    <div className="flex items-center justify-between gap-2.5 border-t border-black/[0.06] bg-[#F2F2F7]/90 px-4 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="relative flex h-8 w-10 shrink-0 items-center justify-center gap-[2px] rounded-xl bg-[#18181B] px-1.5 text-[#F04E23]">
          {[9, 15, 11, 17, 10].map((heightPx, idx) => (
            <span
              key={idx}
              style={{ height: `${heightPx}px` }}
              className="w-[2px] rounded-full bg-[#F04E23]/85"
              aria-hidden="true"
            />
          ))}
          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-white text-[#18181B] ring-1 ring-black/10">
            <Lock className="h-2 w-2" aria-hidden="true" />
          </span>
        </div>

        <div className="min-w-0">
          <p className="truncate text-[12px] font-bold leading-tight text-[#18181B]">
            {copy.headline}
          </p>
          <p className="truncate text-[11px] leading-tight text-[#6E6E73]">
            {copy.body}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onUnlockAudio}
        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full bg-[#18181B] px-3 text-[11.5px] font-bold text-white active:scale-[0.97] transition-transform"
      >
        <Sparkles className="h-3 w-3 text-[#F04E23]" aria-hidden="true" />
        <span>{copy.cta}</span>
      </button>
    </div>
  );
}

export interface NudgeTarget {
  dinerId: number;
  firstName: string;
  owedCents: number;
}

interface SmsPaymentNudgeDrawerProps {
  target: NudgeTarget | null;
  onOpenChange: (open: boolean) => void;
  isUpgraded: boolean;
  busy: boolean;
  onRequestUpgrade: () => void;
  onSendReminder: (target: NudgeTarget, includeRoastTeaser: boolean) => Promise<void>;
}

/**
 * Placement 6: SMS Payment Nudge modal triggered when host taps "Remind" on an unpaid friend.
 */
export function SmsPaymentNudgeDrawer({
  target,
  onOpenChange,
  isUpgraded,
  busy,
  onRequestUpgrade,
  onSendReminder,
}: SmsPaymentNudgeDrawerProps) {
  const { t } = useLocale();
  const [attachRoast, setAttachRoast] = useState(true);
  const amountFormatted = target
    ? `$${(target.owedCents / 100).toFixed(2)}`
    : "$0.00";

  return (
    <Drawer
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false);
      }}
    >
      <DrawerContent>
        <DrawerHeader className="text-left">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#F04E23]">
            {t.table.remindBtn}
          </span>
          <DrawerTitle>
            {target ? t.table.nudgeModal.title(target.firstName) : ""}
          </DrawerTitle>
          <DrawerDescription>
            {t.table.nudgeModal.desc(amountFormatted)}
          </DrawerDescription>
        </DrawerHeader>

        <div className="px-5 py-2">
          <div className="rounded-2xl bg-[#18181B] p-4 text-[#FAF9F6] ring-1 ring-white/10">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold leading-snug">
                  {t.table.nudgeModal.roastHeadline}
                </p>
                <p className="mt-0.5 text-[12px] text-[#FAF9F6]/75">
                  {t.table.nudgeModal.roastBody}
                </p>
              </div>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F04E23]/20 text-[#F04E23]">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            {isUpgraded ? (
              <button
                type="button"
                onClick={() => setAttachRoast((v) => !v)}
                className={`mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-full px-3.5 text-[12px] font-bold transition-colors active:scale-[0.98] ${
                  attachRoast
                    ? "bg-[#F04E23] text-white"
                    : "bg-white/10 text-[#FAF9F6]/80"
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.table.nudgeModal.audioAttachedLabel}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestUpgrade}
                className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#F04E23] px-4 text-[12.5px] font-bold text-white shadow-xs active:scale-[0.98] transition-transform"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.table.nudgeModal.addAudioRoastCta}</span>
              </button>
            )}
          </div>
        </div>

        <DrawerFooter>
          <button
            type="button"
            disabled={!target || busy}
            onClick={() => {
              if (!target) return;
              void onSendReminder(target, isUpgraded && attachRoast);
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#18181B] px-4 text-sm font-bold text-white active:scale-[0.98] transition-transform disabled:opacity-60"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            <span>
              {busy ? t.table.openingBtn : t.table.nudgeModal.sendReminderBtn}
            </span>
          </button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
