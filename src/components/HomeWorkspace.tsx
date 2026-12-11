"use client";

import { useState } from "react";
import Image from "next/image";
import { LogOut, Wallet } from "lucide-react";
import { signOut } from "@/lib/auth-client";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";
import {
  PaymentHandlesDrawer,
  type PaymentHandlesValue,
} from "@/components/PaymentHandlesDrawer";
import type { GroupWithMembers } from "@/lib/groups-data";

interface HomeWorkspaceProps {
  user: {
    id: number;
    name: string;
    email: string | null;
  };
  initialGroups: GroupWithMembers[];
  initialHandles: PaymentHandlesValue;
}

export function HomeWorkspace({
  user,
  initialGroups,
  initialHandles,
}: HomeWorkspaceProps) {
  const [handlesOpen, setHandlesOpen] = useState(false);
  const [handles, setHandles] = useState<PaymentHandlesValue>(initialHandles);

  const hasAnyHandle = Boolean(
    handles.venmoHandle || handles.cashappHandle || handles.zelleContact
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Compact Host Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2 shadow-[0_2px_12px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06]">
        <div className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/logos/icon-full-color.png"
            alt="TabSmack"
            width={436}
            height={412}
            className="h-7 w-auto shrink-0"
          />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-[#141416]">
              Hey, {user.name}
            </p>
            <p className="truncate text-[11px] text-[#6B6860]">
              {hasAnyHandle
                ? [
                    handles.venmoHandle && `Venmo @${handles.venmoHandle}`,
                    handles.cashappHandle && `$${handles.cashappHandle}`,
                  ]
                    .filter(Boolean)
                    .join(" • ") || "Zelle configured"
                : "Set your Venmo / Cash App for instant settle"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHandlesOpen(true)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#F7F6F2] px-2.5 text-[12px] font-semibold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
          >
            <Wallet className="h-3 w-3 text-[#FF4D2E]" aria-hidden="true" />
            <span>{hasAnyHandle ? "Handles" : "Add Handles"}</span>
          </button>
          <button
            type="button"
            onClick={() => signOut()}
            aria-label="Sign out"
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl bg-[#F7F6F2] text-[#6B6860] ring-1 ring-black/[0.08] hover:text-[#141416] active:scale-[0.98] transition-transform"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <ReceiptScannerForm
        currentUser={{ id: user.id, name: user.name }}
        initialGroups={initialGroups}
      />

      <PaymentHandlesDrawer
        open={handlesOpen}
        onOpenChange={setHandlesOpen}
        initialHandles={handles}
        onSaved={setHandles}
      />
    </div>
  );
}
