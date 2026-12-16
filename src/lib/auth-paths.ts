/**
 * Where sign-in sends people. Shared by proxy.ts (Node, before rendering) and the pages.
 */

/** Pages that work without signing in; every other page sends a visitor to /login first. */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/auth/");
}

/**
 * The page to continue to after sign-in. Only a path inside this app: "//other.site",
 * "https://…" or a backslash trick would turn the login link into a redirect to another site.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\s]/.test(value))
    return "/";
  return value;
}

/** /login, remembering the page the visitor wanted. */
export function loginPath(next: string): string {
  const safe = safeNextPath(next);
  return safe === "/" ? "/login" : `/login?next=${encodeURIComponent(safe)}`;
}
