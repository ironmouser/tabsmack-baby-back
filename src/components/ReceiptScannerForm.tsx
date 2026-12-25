"use client";

import { useState, useRef, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import { analytics } from "@/lib/analytics";
import { downsampleImageFile } from "@/lib/image-downsample";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { ExplicitModeConfirmModal } from "@/components/ExplicitModeConfirmModal";
import { StageBackdrop } from "@/components/StageBackdrop";
import {
  FlameBadge,
  ReceiptCard,
  ReceiptPerforation,
} from "@/components/ReceiptPrimitives";
import { RoastIntensityGrid } from "@/components/RoastIntensityGrid";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import { TableUpgradeDrawer } from "@/components/TableUpgradeDrawer";
import { SlimPrePaymentUpgradeBanner } from "@/components/UpgradePlacements";
import { useUpgradePromptState } from "@/lib/upgrade-prompt-state";
import type { AppLocale } from "@/lib/i18n";
import { getPersonaMetaById, type TableTier } from "@/lib/personas";
import type { SplitMode } from "@/lib/split-math";
import type { GroupWithMembers } from "@/lib/groups-data";

export type WizardStep = "capture" | "review" | "setup" | "roast" | "launch";

const HANDLES_SKIP_KEY = "tabsmack_skip_handles_prompt";

interface ReceiptScannerFormProps {
  currentUser?: {
    id: number;
    name: string;
  } | null;
  initialGroups?: GroupWithMembers[];
  initialHandles?: PaymentHandlesValue;
  onHandlesUpdated?: (handles: PaymentHandlesValue) => void;
  onStepChange?: (step: WizardStep) => void;
}

interface ScannedReceiptResponse {
  slug: string;
  receipt: {
    id: number;
    slug: string;
    restaurantName: string;
    subtotalCents: number;
    taxCents: number;
    surchargeCents: number;
    discountCents: number;
    tipPercent: number;
    hasAutoGratuity: boolean;
  };
  items: Array<{
    id: number;
    name: string;
    priceCents: number;
  }>;
  hostDiner?: {
    id: number;
    firstName: string;
  };
}

const CURRENCY_FORMAT = { style: "currency", currency: "USD" } as const;

const TIP_OPTIONS = [0, 15, 18, 20, 25] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "?";
}

export function ReceiptScannerForm({
  currentUser = null,
  initialGroups = [],
  initialHandles,
  onHandlesUpdated,
  onStepChange,
}: ReceiptScannerFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { locale: uiLocale, t } = useLocale();

  const [step, setStep] = useState<WizardStep>("capture");

  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);
  const [scanned, setScanned] = useState<ScannedReceiptResponse | null>(null);
  const [roastLocale, setRoastLocale] = useState<AppLocale>(uiLocale);
  const [roastLocaleTouched, setRoastLocaleTouched] = useState(false);

  useEffect(() => {
    if (!roastLocaleTouched) {
      setRoastLocale(uiLocale);
    }
  }, [uiLocale, roastLocaleTouched]);

  const hostDisplayName =
    currentUser?.name?.trim() || scanned?.hostDiner?.firstName || "Host";

  const [groups, setGroups] = useState<GroupWithMembers[]>(initialGroups);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(
    initialGroups[0]?.id ?? null
  );
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);

  const [tipPercent, setTipPercent] = useState<number>(20);
  const [editingTip, setEditingTip] = useState(false);
  const [editingItems, setEditingItems] = useState(false);
  const [itemsModified, setItemsModified] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemDollars, setNewItemDollars] = useState("");
  const [splitMode, setSplitMode] = useState<SplitMode>("itemized");
  const [smackLevel, setSmackLevel] = useState<number>(2);
  const [selectedCrew, setSelectedCrew] = useState<string[]>(() => {
    const firstMembers = initialGroups[0]?.members.map((m) => m.firstName) ?? [];
    return Array.from(new Set([hostDisplayName, ...firstMembers]));
  });
  const [customCrew, setCustomCrew] = useState<
    Array<{ id: string; name: string; initials: string; groupMemberId?: number }>
  >([]);
  const [newFriendName, setNewFriendName] = useState("");
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [savingFriend, setSavingFriend] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [tableTier, setTableTier] = useState<TableTier>("free");
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>("east_coast");
  const [explicitMode, setExplicitMode] = useState<boolean>(false);
  const [confirm18Open, setConfirm18Open] = useState<boolean>(false);
  const [upgradeSource, setUpgradeSource] = useState<
    "after_dark" | "cheapskates_banner" | null
  >(null);
  const [captureFailure, setCaptureFailure] = useState<boolean>(false);
  const [handles, setHandles] = useState<PaymentHandlesValue>(
    initialHandles ?? {
      venmoHandle: null,
      cashappHandle: null,
      zelleContact: null,
    }
  );
  const [handlesPromptOpen, setHandlesPromptOpen] = useState<boolean>(false);
  const [roastBannerDismissed, setRoastBannerDismissed] =
    useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const syncedCrewRef = useRef<Set<string>>(new Set());
  const handledRedirectPiRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const paymentIntentId = url.searchParams.get("payment_intent");
    const redirectStatus = url.searchParams.get("redirect_status");
    if (
      !paymentIntentId ||
      handledRedirectPiRef.current === paymentIntentId
    ) {
      return;
    }
    handledRedirectPiRef.current = paymentIntentId;

    url.searchParams.delete("payment_intent");
    url.searchParams.delete("payment_intent_client_secret");
    url.searchParams.delete("redirect_status");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    if (redirectStatus === "failed") {
      toast.error(t.upgrade.redirectFailedToast);
      return;
    }

    void (async () => {
      try {
        const retryDelaysMs = [1500, 2000, 2500, 3000];
        for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
          const res = await fetch("/api/stripe/confirm-intent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paymentIntentId }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            slug?: string;
            paymentStatus?: string;
          };
          if (
            res.status === 402 &&
            data.paymentStatus === "processing" &&
            attempt < retryDelaysMs.length
          ) {
            await new Promise((resolve) =>
              window.setTimeout(resolve, retryDelaysMs[attempt])
            );
            continue;
          }
          if (res.ok && data.slug) {
            toast.success(t.upgrade.upgradedToast);
            router.replace(`/s/${data.slug}?tab=roast&share=1`);
          }
          break;
        }
      } catch {
        // Ignore; table page or webhook recovery will pick up
      }
    })();
  }, [router, t.upgrade.redirectFailedToast, t.upgrade.upgradedToast]);

  useEffect(() => {
    if (initialHandles) {
      setHandles(initialHandles);
    }
  }, [initialHandles]);

  const { markUpgraded } = useUpgradePromptState(
    scanned?.slug ?? "",
    tableTier
  );

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? null;

  const allCrew = (() => {
    const crew: Array<{
      id: string;
      name: string;
      initials: string;
      groupMemberId?: number;
      isHost?: boolean;
    }> = [
      {
        id: "host",
        name: hostDisplayName,
        initials: getInitials(hostDisplayName),
        isHost: true,
      },
    ];
    const seen = new Set<string>([hostDisplayName.toLowerCase()]);

    if (selectedGroup) {
      for (const member of selectedGroup.members) {
        const key = member.firstName.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          crew.push({
            id: `member-${member.id}`,
            name: member.firstName,
            initials: getInitials(member.firstName),
            groupMemberId: member.id,
          });
        }
      }
    }

    for (const custom of customCrew) {
      const key = custom.name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        crew.push(custom);
      }
    }

    return crew;
  })();

  function handleSelectGroup(group: GroupWithMembers) {
    setSelectedGroupId(group.id);
    setSelectedCrew(
      Array.from(
        new Set([hostDisplayName, ...group.members.map((m) => m.firstName)])
      )
    );
  }

  function toggleCrewMember(name: string) {
    if (name.toLowerCase() === hostDisplayName.toLowerCase()) {
      return;
    }
    setSelectedCrew((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;

    const existing = groups.find(
      (g) => g.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      handleSelectGroup(existing);
      setNewGroupName("");
      setShowNewGroup(false);
      return;
    }

    if (currentUser) {
      setSavingGroup(true);
      try {
        const res = await fetch("/api/groups", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not create group");
        }
        const created: GroupWithMembers = data.group;
        setGroups((prev) => [created, ...prev]);
        handleSelectGroup(created);
        setNewGroupName("");
        setShowNewGroup(false);
        toast.success(t.scanner.groupSavedToast(created.name));
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not create group"
        );
      } finally {
        setSavingGroup(false);
      }
      return;
    }

    const localGroup: GroupWithMembers = {
      id: -Date.now(),
      name: trimmed,
      members: [],
    };
    setGroups((prev) => [localGroup, ...prev]);
    handleSelectGroup(localGroup);
    setNewGroupName("");
    setShowNewGroup(false);
  }

  async function handleAddCustomFriend(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFriendName.trim();
    if (!trimmed) return;

    if (currentUser && selectedGroupId !== null && selectedGroupId > 0) {
      setSavingFriend(true);
      try {
        const res = await fetch(`/api/groups/${selectedGroupId}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ firstName: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not add friend to group");
        }
        const savedMember = data.member as GroupWithMembers["members"][number];
        setGroups((prev) =>
          prev.map((g) =>
            g.id === selectedGroupId
              ? { ...g, members: [...g.members, savedMember] }
              : g
          )
        );
        setSelectedCrew((prev) =>
          prev.includes(savedMember.firstName)
            ? prev
            : [...prev, savedMember.firstName]
        );
        setNewFriendName("");
        setShowAddFriend(false);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not add friend"
        );
      } finally {
        setSavingFriend(false);
      }
      return;
    }

    const initials = getInitials(trimmed);
    const id = `custom-${Date.now()}`;
    setCustomCrew((prev) => [...prev, { id, name: trimmed, initials }]);
    setSelectedCrew((prev) =>
      prev.includes(trimmed) ? prev : [...prev, trimmed]
    );
    setNewFriendName("");
    setShowAddFriend(false);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setCaptureFailure(false);
    setIsScanning(true);

    try {
      const uploadFile =
        file.size > 9.5 * 1024 * 1024
          ? await downsampleImageFile(file, {
              maxBytes: 9.5 * 1024 * 1024,
              maxDim: 2400,
            })
          : file;

      const formData = new FormData();
      formData.append("image", uploadFile);
      formData.append("tipPercent", "20");
      formData.append("smackLevel", "2");
      formData.append("splitMode", "itemized");
      formData.append("locale", roastLocale);

      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        body: formData,
      });

      const rawBody = await res.text();
      let data: Partial<ScannedReceiptResponse> & {
        error?: string;
        code?: string;
      } = {};
      if (rawBody) {
        try {
          data = JSON.parse(rawBody);
        } catch {
          // Non-JSON response (e.g. proxy 502/504/413 HTML page)
        }
      }

      if (!res.ok) {
        if (res.status === 422 || data.code === "UNABLE_TO_CAPTURE") {
          setCaptureFailure(true);
          setError(t.scanner.unableToCaptureMessage);
          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
          return;
        }
        throw new Error(
          data.error ||
            (res.status === 413
              ? "Image exceeds 10MB limit"
              : "Could not scan receipt")
        );
      }

      if (!data.slug || !data.receipt || !data.items) {
        throw new Error("Could not scan receipt");
      }

      const scannedPayload = data as ScannedReceiptResponse;
      syncedCrewRef.current = new Set();
      setScanned(scannedPayload);
      analytics.receiptScanned({
        itemCount: scannedPayload.items.length,
        hasAutoGratuity: scannedPayload.receipt.hasAutoGratuity,
        language: roastLocale,
      });
      if (scannedPayload.receipt.hasAutoGratuity) {
        setTipPercent(0);
        toast(t.scanner.autoGratToast);
      } else {
        setTipPercent(20);
        toast.success(
          uiLocale === "es"
            ? "¡Ticket escaneado! Revisa platillos y propina."
            : "Receipt scanned! Review items & tip."
        );
      }
      setStep("review");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to scan receipt. Try again.";
      setCaptureFailure(true);
      setError(message);
      toast.error(message);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } finally {
      setIsScanning(false);
    }
  }

  const hasAnyHandle = Boolean(
    handles.venmoHandle || handles.cashappHandle || handles.zelleContact
  );

  function handleLaunchSplitClick() {
    if (!scanned || isLaunching) return;
    const hasSkipped =
      typeof window !== "undefined" &&
      window.localStorage.getItem(HANDLES_SKIP_KEY) === "1";

    if (!hasAnyHandle && !hasSkipped) {
      setHandlesPromptOpen(true);
      return;
    }
    void executeLaunchSplit();
  }

  async function syncWizardSettingsToReceipt() {
    if (!scanned) return;
    const shouldSendItems = itemsModified;
    const patchRes = await fetch(`/api/receipts/${scanned.slug}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tipPercent,
        splitMode,
        smackLevel,
        locale: roastLocale,
        ...(selectedGroup ? { groupName: selectedGroup.name } : {}),
        ...(shouldSendItems
          ? {
              items: scanned.items.map((item) => ({
                name: item.name,
                priceCents: item.priceCents,
              })),
            }
          : {}),
      }),
    });

    if (!patchRes.ok) {
      const patchErr = await patchRes.json().catch(() => ({}));
      throw new Error(patchErr.error || "Could not finalize split settings");
    }

    if (shouldSendItems) {
      setItemsModified(false);
    }

    const hostName = (
      scanned.hostDiner?.firstName ?? hostDisplayName
    ).toLowerCase();
    const unsyncedExtras = allCrew.filter(
      (member) =>
        selectedCrew.includes(member.name) &&
        member.name.toLowerCase() !== hostName &&
        !syncedCrewRef.current.has(member.name.toLowerCase())
    );

    if (unsyncedExtras.length > 0) {
      const results = await Promise.allSettled(
        unsyncedExtras.map(async (member) => {
          const r = await fetch(`/api/receipts/${scanned.slug}/diners`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              firstName: member.name,
              ...(member.groupMemberId
                ? { groupMemberId: member.groupMemberId }
                : {}),
            }),
          });
          if (r.ok) {
            syncedCrewRef.current.add(member.name.toLowerCase());
          }
        })
      );
      void results;
    }
  }

  async function executeLaunchSplit() {
    if (!scanned) return;
    setError(null);
    setIsLaunching(true);

    try {
      await syncWizardSettingsToReceipt();

      if (tableTier !== "free") {
        await fetch("/api/roast/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: scanned.slug }),
        })
          .then((r) => {
            if (r.ok) {
              analytics.roastGenerated({
                persona: selectedPersonaId,
                language: roastLocale,
                smackLevel,
                roundNumber: 1,
                usedAmmo: false,
                partySize: Math.max(1, selectedCrew.length),
                is18Plus: explicitMode,
              });
            }
          })
          .catch(() => {
            // Non-blocking: table page can also retry if needed
          });
      }

      analytics.tableCreated(Math.max(1, selectedCrew.length));

      toast.success(
        uiLocale === "es"
          ? "¡Mesa lista! Comparte el link con tu grupo."
          : "Table is live! Share the link with your crew."
      );
      router.push(`/s/${scanned.slug}?share=1`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to launch split.";
      setError(message);
      toast.error(message);
      setIsLaunching(false);
    }
  }

  function updateScannedItems(
    updater: (
      items: ScannedReceiptResponse["items"]
    ) => ScannedReceiptResponse["items"]
  ) {
    setScanned((prev) => {
      if (!prev) return prev;
      const nextItems = updater(prev.items);
      const nextSubtotal = nextItems.reduce((sum, i) => sum + i.priceCents, 0);
      return {
        ...prev,
        items: nextItems,
        receipt: {
          ...prev.receipt,
          subtotalCents: nextSubtotal,
        },
      };
    });
    setItemsModified(true);
  }

  function handleAddMissingItem(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newItemName.trim();
    const dollars = Number(newItemDollars);
    if (!trimmed || !Number.isFinite(dollars) || dollars < 0) return;
    const priceCents = Math.round(dollars * 100);
    updateScannedItems((items) => [
      ...items,
      { id: -Date.now(), name: trimmed, priceCents },
    ]);
    setNewItemName("");
    setNewItemDollars("");
  }

  function handleRetakePhoto() {
    setScanned(null);
    setEditingItems(false);
    setItemsModified(false);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setStep("capture");
  }

  const reviewNetFoodCents = scanned
    ? Math.max(0, scanned.receipt.subtotalCents - scanned.receipt.discountCents)
    : 0;
  const reviewAutoGratPct =
    scanned && scanned.receipt.hasAutoGratuity && reviewNetFoodCents > 0
      ? Math.round((scanned.receipt.surchargeCents / reviewNetFoodCents) * 100)
      : 0;
  const reviewTipCents = scanned
    ? Math.round((reviewNetFoodCents * tipPercent) / 100)
    : 0;
  const reviewGrandTotalCents = scanned
    ? reviewNetFoodCents +
      scanned.receipt.taxCents +
      scanned.receipt.surchargeCents +
      reviewTipCents
    : 0;

  return (
    <>
      <StageBackdrop
        variant={
          step === "capture"
            ? null
            : step === "roast"
              ? "brick"
              : "bokeh"
        }
      />
      {/* Editorial Wordmark & Wizard Step Indicator on Warm Cream Canvas */}
      {step !== "capture" && (
      <div className="relative z-10 pt-1 text-center">
        <div className="flex justify-center">
          <Image
            src="/logos/logo-default-full-color.png"
            alt="TabSmack"
            width={1908}
            height={868}
            priority
            className="h-10 w-auto dark:hidden"
          />
          <Image
            src="/logos/logo-full-on-dark-background.png"
            alt="TabSmack"
            width={1908}
            height={868}
            priority
            className="hidden h-10 w-auto dark:block"
          />
        </div>
        <p className="mt-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
          {step === "review"
            ? t.scanner.stepReview
            : step === "setup"
              ? t.scanner.stepSetup
              : step === "roast"
                ? t.scanner.stepRoastSettings
                : t.scanner.stepTipSplit}
        </p>

        {/* Step Micro Indicator */}
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 font-mono text-[11px] font-semibold text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
          {(
            [
              {
                id: "capture",
                label: t.scanner.stepperEvidence,
              },
              {
                id: "review",
                label: t.scanner.stepperDamage,
              },
              {
                id: "setup",
                label: t.scanner.stepperSuspects,
              },
              {
                id: "roast",
                label: t.scanner.stepperRoast,
              },
              ...(step === "launch"
                ? [
                    {
                      id: "launch" as const,
                      label: uiLocale === "es" ? "5. Lanzar" : "5. Tab Split",
                    },
                  ]
                : []),
            ] as const
          ).map((item, idx, arr) => (
            <span key={item.id} className="flex items-center gap-1.5">
              <span
                className={
                  step === item.id
                    ? "font-bold text-[#FF4D1C]"
                    : "text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]"
                }
              >
                {item.label}
              </span>
              {idx < arr.length - 1 && <span aria-hidden="true">&middot;</span>}
            </span>
          ))}
        </div>
      </div>
      )}

      <div className="relative z-10">
      <AnimatePresence mode="wait">
        {step === "capture" && (
          <motion.div
            key="step-capture"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col gap-3.5"
          >
            <h2 className="section-title px-0.5">{t.scanner.startNewSplitTitle}</h2>
            <section className="relative overflow-hidden rounded-[24px] bg-white dark:bg-[#110c0b] border border-[#EBE8E2] dark:border-white/[0.08] px-5 pt-3 pb-7 text-center shadow-[0_2px_12px_rgba(24,24,27,0.04)] dark:shadow-none">
              {/* Ambient Coral Radial Glow (Light & Dark Mode) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_24%,rgba(240,78,35,0.16)_0%,rgba(240,78,35,0.05)_48%,transparent_76%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_24%,rgba(240,78,35,0.26)_0%,rgba(240,78,35,0.08)_46%,transparent_75%)]"
              />

              <div className="relative z-10 flex flex-col items-center">
                <Image
                  src="/images/receipt-image.png"
                  alt="Receipt"
                  width={180}
                  height={220}
                  priority
                  className="mx-auto h-28 w-auto object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.22)] dark:drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)]"
                />

                {captureFailure ? (
                  <>
                    <h3 className="mt-5 text-[21px] font-extrabold tracking-[-0.02em] text-[#18181B] dark:text-[#E4DFDB]">
                      {t.scanner.unableToCaptureTitle}
                    </h3>
                    <p
                      role="alert"
                      className="mt-2 rounded-xl bg-[#f0ece920] px-3.5 py-3 text-[13px] leading-relaxed font-medium text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]"
                    >
                      {error || t.scanner.unableToCaptureMessage}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureFailure(false);
                        setError(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = "";
                        }
                      }}
                      className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_8px_24px_-4px_rgba(240,78,35,0.45)] transition-transform duration-150 active:scale-[0.98]"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>{t.scanner.tryAgainBtn}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <h3 className="mt-5 text-[26px] font-light tracking-[-0.02em] text-[#18181B] dark:text-white">
                      {t.scanner.snapHeading}
                    </h3>
                    <p className="mx-auto mt-1.5 max-w-[260px] text-[13.5px] leading-relaxed text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                      {t.scanner.snapSub}
                    </p>

                    {error && (
                      <p
                        role="alert"
                        className="mt-4 rounded-xl bg-[#f0ece920] px-3.5 py-2.5 text-[13px] font-medium text-[#F04E23] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]"
                      >
                        {error}
                      </p>
                    )}

                    <label
                      htmlFor="receipt-upload"
                      className={`snap-btn mt-5 flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_8px_24px_-4px_rgba(240,78,35,0.45)] transition-transform duration-150 active:scale-[0.98] ${
                        isScanning ? "pointer-events-none opacity-80" : ""
                      }`}
                    >
                      {isScanning ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>{t.scanner.scanningBtn}</span>
                        </>
                      ) : (
                        <>
                          <span className="scan-slot" aria-hidden="true">
                            <Camera className="scan-cam-base h-5 w-5" />
                            <Camera className="scan-cam-snap h-5 w-5 fill-white/35" strokeWidth={2.4} />
                            <svg
                              className="scan-pointer"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              stroke="#F04E23"
                              strokeWidth="1.75"
                              strokeLinejoin="round"
                            >
                              <path d="M5 3l14 9-6.5 1.5L9.5 20z" />
                            </svg>
                          </span>
                          <span>{t.scanner.snapBtn}</span>
                        </>
                      )}
                      <input
                        ref={fileInputRef}
                        id="receipt-upload"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={isScanning}
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>

                    <p className="mt-3.5 text-[12px] font-medium text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                      {t.scanner.noLoginHint}
                    </p>
                  </>
                )}
              </div>
            </section>
          </motion.div>
        )}

        {step === "review" && scanned && (
          <motion.div
            key="step-review"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col gap-5"
          >
            {/* Auto-Gratuity Alert */}
            {scanned.receipt.hasAutoGratuity && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#f0ece920] p-3.5 text-[13px] font-semibold text-[#F04E23] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.scanner.autoGratToast}</span>
              </div>
            )}

            {/* Scanned Receipt Summary Card (Uber-style Section Title + Tier 3 Hero Receipt) */}
            <div className="flex flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="section-title">{t.scanner.verifyReceiptTitle}</h2>
                <span className="text-[12px] font-medium text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                  {t.scanner.itemsCount(scanned.items.length)}
                </span>
              </div>
              <section className="elev-3 rounded-2xl p-4.5">
                <div className="flex items-center justify-between gap-2 border-b border-black/[0.08] pb-2.5">
                  <span className="truncate text-[12px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                    {scanned.receipt.restaurantName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingItems((v) => !v)}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg bg-[#FAF9F6] dark:bg-white/[0.06] px-2.5 text-[12px] font-semibold text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] active:scale-[0.98]"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {editingItems ? t.common.done : t.scanner.editItems}
                    </span>
                  </button>
                </div>

              <div className="mt-2 flex max-h-60 flex-col divide-y divide-black/[0.05] overflow-y-auto">
                {scanned.items.map((item) =>
                  editingItems ? (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 py-2"
                    >
                      <input
                        type="text"
                        maxLength={80}
                        value={item.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateScannedItems((items) =>
                            items.map((x) =>
                              x.id === item.id ? { ...x, name: val } : x
                            )
                          );
                        }}
                        className="min-h-[36px] min-w-0 flex-1 rounded-lg bg-[#FAF9F6] dark:bg-white/[0.06] px-2.5 text-[13px] text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        defaultValue={(item.priceCents / 100).toFixed(2)}
                        onBlur={(e) => {
                          const parsed = Number(e.target.value);
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            const cents = Math.round(parsed * 100);
                            updateScannedItems((items) =>
                              items.map((x) =>
                                x.id === item.id ? { ...x, priceCents: cents } : x
                              )
                            );
                          }
                        }}
                        className="min-h-[36px] w-20 rounded-lg bg-[#FAF9F6] dark:bg-white/[0.06] px-2 text-right text-[13px] tabular-nums text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={scanned.items.length <= 1}
                        onClick={() =>
                          updateScannedItems((items) =>
                            items.filter((x) => x.id !== item.id)
                          )
                        }
                        aria-label={t.scanner.removeAria(item.name)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] hover:text-[#F04E23] disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-[14px]"
                    >
                      <span className="truncate font-medium text-[#18181B] dark:text-[#E4DFDB]">
                        {item.name}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                        <NumberFlow
                          value={item.priceCents / 100}
                          format={CURRENCY_FORMAT}
                        />
                      </span>
                    </div>
                  )
                )}
              </div>

              {editingItems && (
                <form
                  onSubmit={handleAddMissingItem}
                  className="mt-2 flex items-center gap-2 border-t border-black/[0.06] pt-2.5"
                >
                  <input
                    type="text"
                    maxLength={80}
                    placeholder={t.scanner.addMissingPlaceholder}
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    className="min-h-[38px] min-w-0 flex-1 rounded-lg bg-[#FAF9F6] dark:bg-white/[0.06] px-2.5 text-[13px] text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] placeholder:text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={newItemDollars}
                    onChange={(e) => setNewItemDollars(e.target.value)}
                    className="min-h-[38px] w-20 rounded-lg bg-[#FAF9F6] dark:bg-white/[0.06] px-2 text-right text-[13px] tabular-nums text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] placeholder:text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-lg bg-[#18181B] px-3 text-[12px] font-semibold text-white"
                  >
                    {t.scanner.addBtn}
                  </button>
                </form>
              )}

              <div className="mt-3 space-y-1.5 border-t border-dashed border-black/[0.14] pt-3.5 text-[13px] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                <div className="flex justify-between tabular-nums">
                  <span>{t.scanner.subtotal}</span>
                  <NumberFlow
                    value={scanned.receipt.subtotalCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                {scanned.receipt.discountCents > 0 && (
                  <div className="flex justify-between tabular-nums text-[#16A34A]">
                    <span>{t.scanner.discount}</span>
                    <span>
                      -
                      <NumberFlow
                        value={scanned.receipt.discountCents / 100}
                        format={CURRENCY_FORMAT}
                      />
                    </span>
                  </div>
                )}
                <div className="flex justify-between tabular-nums">
                  <span>{t.scanner.tax}</span>
                  <NumberFlow
                    value={scanned.receipt.taxCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                {scanned.receipt.surchargeCents > 0 && (
                  <div className="flex justify-between tabular-nums">
                    <span>
                      {scanned.receipt.hasAutoGratuity
                        ? t.scanner.autoGratLine(reviewAutoGratPct)
                        : t.scanner.serviceFees}
                    </span>
                    <NumberFlow
                      value={scanned.receipt.surchargeCents / 100}
                      format={CURRENCY_FORMAT}
                    />
                  </div>
                )}
                <div className="flex justify-between tabular-nums">
                  <span>
                    {scanned.receipt.hasAutoGratuity
                      ? t.scanner.extraTipLine(tipPercent)
                      : t.scanner.tipLine(tipPercent)}
                  </span>
                  <NumberFlow
                    value={reviewTipCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
                <Separator className="my-1.5 bg-black/[0.08]" />
                <div className="flex justify-between text-[15px] font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                  <span>{t.scanner.estimatedTotal}</span>
                  <NumberFlow
                    value={reviewGrandTotalCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </div>
              </div>
              </section>
            </div>

            <div aria-hidden="true" className="border-t border-dashed border-black/15 dark:border-white/[0.16]" />

            {/* Tip Selector (Uber-style Title + Tier 1 Grounded Control Group) */}
            <div className="flex flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="section-title">{t.scanner.defaultTipTitle}</h2>
                <span className="text-[12px] font-medium text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                  {scanned.receipt.hasAutoGratuity
                    ? t.scanner.tipZeroRec
                    : t.scanner.tipStandard}
                </span>
              </div>
              <section className="elev-1 rounded-2xl p-4">
                <div className="grid grid-cols-5 gap-1.5">
                  {TIP_OPTIONS.map((tip) => {
                    const isSelected = tipPercent === tip;
                    return (
                      <button
                        key={tip}
                        type="button"
                        onClick={() => setTipPercent(tip)}
                        className={`min-h-[44px] rounded-xl text-[13px] font-semibold tabular-nums transition-all duration-150 active:scale-[0.98] ${
                          isSelected
                            ? "bg-[#F04E23] text-white shadow-sm"
                            : "bg-white dark:bg-white/[0.06] text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1]"
                        }`}
                      >
                        {tip}%
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingItems(false);
                setStep("setup");
              }}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_20px_rgba(255,77,46,0.28)] active:scale-[0.98] transition-transform duration-150"
            >
              <span>{t.scanner.confirmTipCta}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleRetakePhoto}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] hover:text-[#18181B] dark:text-[#E4DFDB] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.scanner.retakePhoto}</span>
            </button>
          </motion.div>
        )}

        {step === "setup" && scanned && (
          <motion.div
            key="step-setup"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col gap-5"
          >
            {/* Grouped Card 1: THE CREW (Uber-style Section Title + Tier 2 Raised Card) */}
            <div className="flex flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="section-title">{t.scanner.whosAtTableTitle}</h2>
                <span className="shrink-0 font-mono text-[12px] font-bold text-[#FF4D1C]">
                  {t.scanner.presentCount(selectedCrew.length)}
                </span>
              </div>

              <div className="elev-2 flex flex-col gap-4 rounded-2xl p-4">
                {/* SELECT GROUP */}
                <section>
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                    {t.scanner.selectGroupLabel}
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {groups.map((group) => {
                      const isSelected = selectedGroupId === group.id;
                      return (
                        <button
                          key={group.id}
                          type="button"
                          disabled={isLaunching}
                          onClick={() => handleSelectGroup(group)}
                          className={`min-h-[38px] rounded-full px-3.5 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] ${
                            isSelected
                              ? "bg-[#F04E23] text-white shadow-xs"
                              : "bg-black/[0.04] dark:bg-white/[0.06] text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1]"
                          }`}
                        >
                          {group.name}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={isLaunching || savingGroup}
                      onClick={() => setShowNewGroup((v) => !v)}
                      className="flex min-h-[38px] items-center gap-1 rounded-full bg-black/[0.04] dark:bg-white/[0.06] px-3.5 text-[13px] font-semibold text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1] active:scale-[0.98] transition-transform duration-150"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.scanner.newGroupBtn}
                    </button>
                  </div>
                  {groups.length === 0 && !showNewGroup && (
                    <p className="mt-2 text-[13px] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                      {t.scanner.noGroupsHint}
                    </p>
                  )}

                  <AnimatePresence>
                    {showNewGroup && (
                      <motion.form
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        onSubmit={handleAddGroup}
                        className="mt-2.5 flex gap-2 overflow-hidden"
                      >
                        <input
                          type="text"
                          maxLength={28}
                          placeholder={t.scanner.groupNamePlaceholder}
                          value={newGroupName}
                          onChange={(e) => setNewGroupName(e.target.value)}
                          className="min-h-[44px] flex-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-3 text-sm text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.1] dark:ring-white/[0.12] placeholder:text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] focus:bg-white/80 dark:focus:bg-white/[0.08] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingGroup}
                          className="min-h-[44px] rounded-xl bg-[#18181B] px-4 text-[13px] font-semibold text-white disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
                        >
                          {savingGroup ? t.common.saving : t.scanner.addBtn}
                        </button>
                      </motion.form>
                    )}
                  </AnimatePresence>
                </section>

                {/* THE LINEUP */}
                <section className="border-t border-dashed border-black/15 dark:border-white/[0.16] pt-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                      {t.scanner.whosHereLabel(selectedCrew.length)}
                    </span>
                  </div>

                  <div className="mt-1 flex items-start gap-3 overflow-x-auto px-1 pt-2 pb-1">
                    {allCrew.map((friend) => {
                      const isSelected = selectedCrew.includes(friend.name);
                      return (
                        <motion.button
                          key={friend.id}
                          type="button"
                          disabled={isLaunching}
                          onClick={() => toggleCrewMember(friend.name)}
                          whileTap={{ scale: 0.94 }}
                          className="flex min-h-[44px] shrink-0 flex-col items-center gap-1.5 focus:outline-none"
                        >
                          <motion.div
                            animate={{ scale: isSelected ? 1 : 0.96 }}
                            transition={{
                              type: "spring",
                              stiffness: 500,
                              damping: 26,
                            }}
                            className={`relative flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold tracking-tight transition-all ${
                              isSelected
                                ? "selected-flame-glow border-2 border-[#FF4D1C] bg-[#FAF9F6] dark:bg-white/[0.08] text-[#18181B] dark:text-[#E4DFDB]"
                                : "border border-black/12 dark:border-white/15 bg-[#FAF9F6] dark:bg-white/[0.04] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]"
                            }`}
                          >
                            {friend.initials}
                            <AnimatePresence>
                              {isSelected && (
                                <motion.div
                                  initial={{ scale: 0, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0, opacity: 0 }}
                                  transition={{
                                    type: "spring",
                                    stiffness: 550,
                                    damping: 24,
                                  }}
                                >
                                  <FlameBadge />
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </motion.div>
                          <span
                            className={`text-[12px] font-medium ${
                              isSelected ? "text-[#18181B] dark:text-[#E4DFDB]" : "text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]"
                            }`}
                          >
                            {friend.name}
                          </span>
                        </motion.button>
                      );
                    })}

                    <button
                      type="button"
                      disabled={isLaunching}
                      onClick={() => setShowAddFriend((v) => !v)}
                      className="flex min-h-[44px] shrink-0 flex-col items-center gap-1.5 active:scale-[0.98] transition-transform duration-150"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-dashed border-black/25 dark:border-white/25 bg-[#FAF9F6] dark:bg-white/[0.04] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                        <Plus className="h-4 w-4" />
                      </span>
                      <span className="text-[12px] font-medium text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                        {t.scanner.addFriendShort}
                      </span>
                    </button>
                  </div>

                  <AnimatePresence>
                    {showAddFriend && (
                      <motion.form
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        onSubmit={handleAddCustomFriend}
                        className="mt-2 flex gap-2 overflow-hidden"
                      >
                        <input
                          type="text"
                          maxLength={24}
                          placeholder={t.scanner.friendNamePlaceholder}
                          value={newFriendName}
                          onChange={(e) => setNewFriendName(e.target.value)}
                          className="min-h-[44px] flex-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-3 text-sm text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.1] dark:ring-white/[0.12] placeholder:text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] focus:bg-white/80 dark:focus:bg-white/[0.08] focus:ring-2 focus:ring-[#F04E23] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingFriend}
                          className="min-h-[44px] rounded-xl bg-[#18181B] px-4 text-[13px] font-semibold text-white disabled:opacity-50 active:scale-[0.98] transition-transform duration-150"
                        >
                          {savingFriend ? t.common.saving : t.scanner.tagBtn}
                        </button>
                      </motion.form>
                    )}
                  </AnimatePresence>
                </section>
              </div>
            </div>

            <div aria-hidden="true" className="border-t border-dashed border-black/15 dark:border-white/[0.16]" />

            {/* Grouped Card 2: SPLIT & ROAST SETTINGS (Uber-style Section Title + Tier 2 Raised Card) */}
            <div className="flex flex-col gap-3.5">
              <div className="px-0.5">
                <h2 className="section-title">{t.scanner.splitRoastTitle}</h2>
              </div>

              <div className="elev-2 flex flex-col gap-4 rounded-2xl p-4">
                {/* CHOSEN TIP SUMMARY WITH OPTIONAL UPDATE */}
                <section>
                  <div className="surface-recessed flex items-start justify-between gap-2.5 rounded-xl px-3.5 py-2.5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5 pt-0.5">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                        {t.scanner.chosenTipLabel}
                      </span>
                      <span className="inline-flex shrink-0 items-center whitespace-nowrap font-mono text-sm font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                        {tipPercent}% (
                        <NumberFlow
                          value={reviewTipCents / 100}
                          format={CURRENCY_FORMAT}
                        />
                        )
                      </span>
                      <span className="inline-flex shrink-0 items-center rounded-full bg-[#FF4D1C]/15 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#FF4D1C] ring-1 ring-[#FF4D1C]/30">
                        {tipPercent < 15
                          ? t.scanner.tipRoastLow
                          : tipPercent <= 17
                            ? t.scanner.tipRoastSafe
                            : tipPercent <= 20
                              ? t.scanner.tipRoastRespectable
                              : t.scanner.tipRoastBigSpender}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isLaunching}
                      onClick={() => setEditingTip((v) => !v)}
                      className="min-h-[30px] shrink-0 rounded-lg bg-black/[0.04] dark:bg-white/[0.08] px-2.5 text-[12px] font-semibold text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.12] hover:bg-black/[0.07] dark:hover:bg-white/[0.12] active:scale-[0.98] transition-transform duration-150"
                    >
                      {editingTip ? t.common.done : t.scanner.updateBtn}
                    </button>
                  </div>

                  <AnimatePresence>
                    {editingTip && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-2 grid grid-cols-5 gap-1.5">
                          {TIP_OPTIONS.map((tip) => (
                            <button
                              key={tip}
                              type="button"
                              disabled={isLaunching}
                              onClick={() => {
                                setTipPercent(tip);
                                setEditingTip(false);
                              }}
                              className={`min-h-[42px] rounded-xl text-[13px] font-semibold tabular-nums transition-all duration-150 active:scale-[0.98] ${
                                tipPercent === tip
                                  ? "bg-[#18181B] text-white"
                                  : "bg-black/[0.04] dark:bg-white/[0.06] text-[#18181B] dark:text-[#E4DFDB] ring-1 ring-black/[0.08] dark:ring-white/[0.1]"
                              }`}
                            >
                              {tip}%
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>

                {/* SPLIT MODE */}
                <section className="border-t border-dashed border-black/15 dark:border-white/[0.16] pt-3.5">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                    {t.scanner.splitModeLabel}
                  </span>
                  <div className="surface-recessed mt-2 grid grid-cols-2 rounded-full p-1">
                    {(
                      [
                        { id: "itemized", label: t.scanner.itemized },
                        { id: "even", label: t.scanner.splitEvenly },
                      ] as const
                    ).map((option) => {
                      const isActive = splitMode === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={isLaunching}
                          onClick={() => setSplitMode(option.id)}
                          className="relative z-10 flex min-h-[40px] items-center justify-center rounded-full px-3 text-[13px] font-semibold transition-colors duration-150 active:scale-[0.98]"
                        >
                          {isActive && (
                            <motion.span
                              layoutId="split-mode-pill"
                              transition={{
                                type: "spring",
                                stiffness: 420,
                                damping: 32,
                              }}
                              className="absolute inset-0 -z-10 rounded-full bg-[#F04E23] shadow-xs"
                            />
                          )}
                          <span
                            className={isActive ? "text-white" : "text-[#18181B] dark:text-[#E4DFDB]"}
                          >
                            {option.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 font-mono text-[11.5px] text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                    {splitMode === "itemized"
                      ? t.scanner.splitSubItemized
                      : selectedCrew.length > 0
                        ? t.scanner.splitSubEvenNamed(selectedCrew[0])
                        : t.scanner.splitSubEvenFallback}
                  </p>
                </section>
              </div>
            </div>

            <button
              type="button"
              disabled={isLaunching}
              onClick={() => setStep("roast")}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_20px_rgba(255,77,46,0.28)] transition-transform duration-150 active:scale-[0.98] disabled:opacity-75"
            >
              <span>{t.scanner.nextToRoastBtn}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={isLaunching}
              onClick={() => setStep("review")}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] hover:text-[#18181B] dark:text-[#E4DFDB] disabled:opacity-50 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.scanner.backToTipItems}</span>
            </button>
          </motion.div>
        )}

        {step === "roast" && scanned && (
          <motion.div
            key="step-roast"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col gap-5"
          >
            <div className="flex flex-col gap-3.5">
              <div className="px-0.5">
                <h2 className="section-title">{t.scanner.roastSettingsTitle}</h2>
              </div>

              <ReceiptCard>
                <RoastIntensityGrid
                  levels={t.scanner.smackLevels}
                  value={smackLevel}
                  onChange={setSmackLevel}
                  disabled={isLaunching}
                  label={t.scanner.roastIntensityLabel}
                />

                <ReceiptPerforation />

                {/* After Dark (18+) Toggle */}
                <div className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2.5 ring-1 ring-black/[0.06] dark:ring-white/[0.08]">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <ShieldAlert
                          className={`h-3.5 w-3.5 shrink-0 ${
                            tableTier === "free"
                              ? "text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]"
                              : "text-[#F04E23]"
                          }`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-[12px] font-bold ${
                            tableTier === "free"
                              ? "text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]"
                              : "text-[#18181B] dark:text-[#E4DFDB]"
                          }`}
                        >
                          {t.explicitMode.toggleLabel}
                        </span>
                        <span className="rounded-full bg-[#18181B] px-1.5 py-0.5 text-[9.5px] font-extrabold tracking-wider text-white">
                          {t.explicitMode.badgeShort}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                        {tableTier === "free"
                          ? t.explicitMode.requiresUpgrade
                          : t.explicitMode.toggleSublabel}
                      </p>
                    </div>
                    {tableTier === "free" ? (
                      <button
                        type="button"
                        disabled={isLaunching}
                        onClick={() => {
                          setUpgradeSource("after_dark");
                          setUpgradeOpen(true);
                        }}
                        className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full bg-[#F04E23] px-3 text-[11px] font-bold text-white shadow-xs transition-transform active:scale-95 disabled:opacity-60"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>{t.explicitMode.upgradeBtn}</span>
                      </button>
                    ) : (
                      <Switch
                        checked={explicitMode}
                        disabled={isLaunching}
                        aria-label={t.explicitMode.toggleLabel}
                        onCheckedChange={async (checked) => {
                          if (checked) {
                            setConfirm18Open(true);
                            return;
                          }
                          setExplicitMode(false);
                          if (scanned) {
                            await fetch(`/api/receipts/${scanned.slug}/settings`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ explicitMode: false }),
                            }).catch(() => {});
                          }
                        }}
                      />
                    )}
                </div>
              </ReceiptCard>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#f0ece920] px-3.5 py-2.5 text-[13px] font-medium text-[#F04E23] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]"
              >
                {error}
              </p>
            )}

            {/* Optional Two-Tier Table Roast Upgrade Trigger (Placement 3: Roast Settings) */}
            {tableTier === "free" ? (
              !roastBannerDismissed ? (
                <SlimPrePaymentUpgradeBanner
                  headline={t.upgradePlacements.tipSetup.headline}
                  body={t.upgradePlacements.tipSetup.body}
                  cta={t.upgradePlacements.tipSetup.cta}
                  onUpgrade={() => {
                    setUpgradeSource("cheapskates_banner");
                    setUpgradeOpen(true);
                  }}
                  onDismiss={() => setRoastBannerDismissed(true)}
                />
              ) : null
            ) : (
              <div className="flex items-center justify-between rounded-2xl bg-[#18181B] px-4 py-3 text-[#FAF9F6] ring-1 ring-[#F04E23]/50">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#F04E23]" aria-hidden="true" />
                  <div>
                    <p className="text-[13px] font-bold">
                      {tableTier === "audio_upgrade"
                        ? t.scanner.audioUnlocked
                        : t.scanner.textUnlocked}
                    </p>
                    <p className="text-[11px] text-[#FAF9F6]/70">
                      {t.scanner.personaPrefix}:{" "}
                      {getPersonaMetaById(selectedPersonaId, roastLocale).name}
                    </p>
                  </div>
                </div>
                <Check className="h-4 w-4 text-[#16A34A] stroke-[3]" />
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#f0ece920] px-3.5 py-2.5 text-[13px] font-medium text-[#F04E23] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={isLaunching}
              onClick={handleLaunchSplitClick}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_20px_rgba(255,77,46,0.28)] transition-transform duration-150 active:scale-[0.98] disabled:opacity-75"
            >
              {isLaunching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t.scanner.launchingBtn}</span>
                </>
              ) : (
                <>
                  <span>{t.scanner.launchSplitBtn}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isLaunching}
              onClick={() => setStep("setup")}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] hover:text-[#18181B] dark:text-[#E4DFDB] disabled:opacity-50 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.scanner.backToDinersBtn}</span>
            </button>
          </motion.div>
        )}

        {step === "launch" && scanned && (
          <motion.div
            key="step-launch"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="flex flex-col gap-5"
          >
            <section className="elev-3 rounded-2xl p-6 text-center">
              <div className="surface-recessed mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-[#F04E23]">
                <Sparkles className="h-7 w-7" aria-hidden="true" />
              </div>

              <h2 className="mt-4 text-xl font-extrabold tracking-tight text-[#18181B] dark:text-[#E4DFDB]">
                {t.scanner.showMeMoneyTitle}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                {t.scanner.showMeMoneySub}
              </p>

              <div className="surface-recessed mt-4 flex items-center justify-between rounded-xl px-4 py-3 text-left text-[13px]">
                <span className="font-medium text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)]">
                  {scanned.receipt.restaurantName}
                </span>
                <span className="font-bold tabular-nums text-[#18181B] dark:text-[#E4DFDB]">
                  <NumberFlow
                    value={reviewGrandTotalCents / 100}
                    format={CURRENCY_FORMAT}
                  />
                </span>
              </div>
            </section>

            {error && (
              <p
                role="alert"
                className="rounded-xl bg-[#f0ece920] px-3.5 py-2.5 text-[13px] font-medium text-[#F04E23] ring-1 ring-[oklab(0.53_0.07_0.04/0.29)]"
              >
                {error}
              </p>
            )}

            {/* Primary LAUNCH SPLIT CTA */}
            <button
              type="button"
              disabled={isLaunching}
              onClick={handleLaunchSplitClick}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#F04E23] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_20px_rgba(255,77,46,0.28)] transition-transform duration-150 active:scale-[0.98] disabled:opacity-75"
            >
              {isLaunching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{t.scanner.launchingBtn}</span>
                </>
              ) : (
                <>
                  <span>{t.scanner.launchSplitBtn}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isLaunching}
              onClick={() => setStep("review")}
              className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-[#71717A] dark:text-[oklab(90.6454%_.00368458_.00677031/0.6)] hover:text-[#18181B] dark:text-[#E4DFDB] disabled:opacity-50 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.scanner.backToTipItems}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {scanned && (
        <TableUpgradeDrawer
          open={upgradeOpen}
          onOpenChange={(nextOpen) => {
            setUpgradeOpen(nextOpen);
            if (!nextOpen) {
              setUpgradeSource(null);
            }
          }}
          slug={scanned.slug}
          hostName={hostDisplayName}
          currentTier={tableTier}
          initialPersonaId={selectedPersonaId}
          initialRoastLocale={roastLocale}
          initialExplicitMode={
            upgradeSource === "after_dark"
              ? true
              : upgradeSource === "cheapskates_banner"
                ? false
                : explicitMode
          }
          initialSmackLevel={smackLevel}
          partySize={Math.max(1, selectedCrew.length)}
          roundNumber={1}
          usedAmmo={false}
          isRunback={false}
          returnUrlPath={`/s/${encodeURIComponent(scanned.slug)}?tab=roast&share=1`}
          onBeforeCheckout={syncWizardSettingsToReceipt}
          onUpgraded={({
            tier,
            personaId,
            locale: upgradedLocale,
            explicitMode: upgradedExplicitMode,
            smackLevel: upgradedSmackLevel,
          }) => {
            setTableTier(tier);
            setSelectedPersonaId(personaId);
            setRoastLocaleTouched(true);
            setRoastLocale(upgradedLocale);
            setExplicitMode(upgradedExplicitMode);
            setSmackLevel(upgradedSmackLevel);
            markUpgraded(scanned.slug);
            setUpgradeSource(null);
            setStep("launch");
          }}
        />
      )}

      <PaymentHandlesDrawer
        open={handlesPromptOpen}
        onOpenChange={setHandlesPromptOpen}
        initialHandles={handles}
        showMissingHandlesCallout={!hasAnyHandle}
        onSaved={(saved) => {
          setHandles(saved);
          onHandlesUpdated?.(saved);
          setHandlesPromptOpen(false);
          void executeLaunchSplit();
        }}
        onSkip={() => {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(HANDLES_SKIP_KEY, "1");
          }
          setHandlesPromptOpen(false);
          void executeLaunchSplit();
        }}
      />

      <ExplicitModeConfirmModal
        open={confirm18Open}
        onCancel={() => setConfirm18Open(false)}
        onConfirm={async () => {
          setConfirm18Open(false);
          setExplicitMode(true);
          if (scanned) {
            await fetch(`/api/receipts/${scanned.slug}/settings`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ explicitMode: true }),
            }).catch(() => {});
          }
        }}
      />
      </div>
    </>
  );
}
