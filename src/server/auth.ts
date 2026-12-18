import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { loginPath } from "@/lib/auth-paths";
import { createSupabaseServerClient } from "./supabase";

export interface CurrentUser {
  id: string;
  email: string | null;
}

/**
 * The signed-in user, or null. `getClaims()` verifies the session token (signature and expiry),
 * so the id is safe to pass to `asUser`. Cached for the duration of one request.
 *
 * `connection()` first: the session check reads the clock (token expiry), and with partial
 * prefetching Next would otherwise run it while prerendering, where cookies are known but the
 * time is not ("unstable value Date.now()"). Everything after a session read is per request anyway.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
});

/** The signed-in user; a visitor goes to /login and comes back to `next` afterwards. */
export async function requireUser(next: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(loginPath(next));
  return user;
}
