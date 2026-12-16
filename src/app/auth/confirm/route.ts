import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth-paths";
import { createSupabaseServerClient } from "@/server/supabase";

const OTP_TYPES: readonly EmailOtpType[] = ["email", "magiclink", "signup", "invite"];

/**
 * The link from the sign-in email lands here and becomes a session cookie.
 * - `?code=` (Supabase's default email): works in the browser that asked for the link.
 * - `?token_hash=&type=` (custom email template): works on any device.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const supabase = await createSupabaseServerClient();

  let signedIn = false;
  if (tokenHash && type && OTP_TYPES.includes(type)) {
    signedIn = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  } else if (code) {
    signedIn = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }
  const target = signedIn ? next : `/login?error=link&next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(new URL(target, request.nextUrl.origin));
}
