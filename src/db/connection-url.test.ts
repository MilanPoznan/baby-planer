import { describe, expect, it } from "vitest";
import { encodeDatabaseUrl } from "./connection-url";

const url = (password: string) =>
  `postgresql://postgres.abc:${password}@aws-1-eu-west-2.pooler.supabase.com:5432/postgres`;

describe("encodeDatabaseUrl", () => {
  it("percent-encodes a password with characters that break a URL", () => {
    expect(encodeDatabaseUrl(url("a@b#c/d?e:f g"))).toBe(url("a%40b%23c%2Fd%3Fe%3Af%20g"));
    expect(new URL(encodeDatabaseUrl(url("p@ss#1"))).hostname).toBe(
      "aws-1-eu-west-2.pooler.supabase.com",
    );
  });

  it("keeps plain and already encoded passwords as they are", () => {
    expect(encodeDatabaseUrl(url("Plain123"))).toBe(url("Plain123"));
    expect(encodeDatabaseUrl(url("a%40b"))).toBe(url("a%40b"));
  });

  it("encodes a lone percent sign, and leaves strings that are not connection URLs alone", () => {
    expect(encodeDatabaseUrl(url("100%sure"))).toBe(url("100%25sure"));
    expect(encodeDatabaseUrl("not a url")).toBe("not a url");
  });
});
