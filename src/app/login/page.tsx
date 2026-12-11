import { Suspense } from "react";
import { LoginCard } from "@/components/LoginCard";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const isDev = process.env.NODE_ENV === "development";

  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100dvh-3rem)] items-center justify-center text-sm text-[#6B6860]">
          Loading...
        </div>
      }
    >
      <LoginCard isDev={isDev} />
    </Suspense>
  );
}
