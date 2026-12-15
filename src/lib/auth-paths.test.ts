import { describe, expect, it } from "vitest";
import { isPublicPath, loginPath, safeNextPath } from "./auth-paths";

describe("auth paths", () => {
  it("only the login page and the auth callbacks are open without signing in", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/invite/abc")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
  });

  it("continues only to a page of this app after sign-in", () => {
    expect(safeNextPath("/invite/abc?x=1")).toBe("/invite/abc?x=1");
    for (const unsafe of [
      null,
      undefined,
      "",
      "invite",
      "//evil.com",
      "/\\evil.com",
      "https://evil.com",
      "/a b",
    ]) {
      expect(safeNextPath(unsafe)).toBe("/");
    }
  });

  it("the login link remembers where the visitor was going", () => {
    expect(loginPath("/")).toBe("/login");
    expect(loginPath("//evil.com")).toBe("/login");
    expect(loginPath("/invite/abc")).toBe("/login?next=%2Finvite%2Fabc");
  });
});
