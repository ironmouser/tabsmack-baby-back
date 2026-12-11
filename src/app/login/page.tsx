import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginCard } from "@/components/LoginCard";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { session } = await getSession();
  if (session) {
    redirect("/");
  }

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
