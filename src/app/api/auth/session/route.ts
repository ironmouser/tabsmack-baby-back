import { NextResponse } from "next/server";
import { getSession, setSessionCookie } from "@/lib/auth";

export async function GET() {
  const { session, refreshedUser } = await getSession();
  if (!session) {
    return NextResponse.json(null);
  }

  const response = NextResponse.json(session);
  if (refreshedUser) {
    setSessionCookie(response, refreshedUser);
  }
  return response;
}
