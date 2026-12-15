import { ESLint } from "eslint";
import { describe, expect, it, vi } from "vitest";

// Guards the CLAUDE.md rule "src/domain is pure TypeScript" by checking that the
// ESLint config actually rejects forbidden code inside src/domain.
const eslint = new ESLint();
// The first lint loads the whole ESLint config: ~1 s alone, over 5 s next to the property tests.
vi.setConfig({ testTimeout: 30_000 });

async function lintErrors(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId ?? "");
}
const domainLintErrors = (code: string) => lintErrors(code, "src/domain/__guard__.ts");

describe("src/domain purity guard", () => {
  it.each([
    [
      'import { cookies } from "next/headers";\nexport const x = cookies;\n',
      "no-restricted-imports",
    ],
    [
      'import { createClient } from "@supabase/supabase-js";\nexport const x = createClient;\n',
      "no-restricted-imports",
    ],
    [
      'import { readFileSync } from "node:fs";\nexport const x = readFileSync;\n',
      "no-restricted-imports",
    ],
    ["export const x = Math.random();\n", "no-restricted-properties"],
    ["export const x = Date.now();\n", "no-restricted-properties"],
    ["export const x = new Date();\n", "no-restricted-syntax"],
  ])("rejects %j", async (code, rule) => {
    expect(await domainLintErrors(code)).toContain(rule);
  });

  it("allows deterministic date handling with explicit input", async () => {
    expect(await domainLintErrors('export const d = new Date("2026-11-30");\n')).toEqual([]);
  });
});

describe("app code reaches the database only as the signed-in user", () => {
  it.each([
    'import { openPostgres } from "@/db/postgres";\nexport const x = openPostgres;\n',
    'import { asUser } from "@/db/as-user";\nexport const x = asUser;\n',
    'import postgres from "postgres";\nexport const x = postgres;\n',
  ])("rejects %j in src/app", async (code) => {
    expect(await lintErrors(code, "src/app/__guard__.ts")).toContain("no-restricted-imports");
  });

  it("allows withUser and the repository functions", async () => {
    const code =
      'import { withUser } from "@/server/db";\nimport { loadMyHouseholds } from "@/db/households";\nexport const x = [withUser, loadMyHouseholds];\n';
    expect(await lintErrors(code, "src/app/__guard__.ts")).toEqual([]);
  });
});
