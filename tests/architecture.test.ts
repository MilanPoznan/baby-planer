import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Guards the CLAUDE.md rule "src/domain is pure TypeScript" by checking that the
// ESLint config actually rejects forbidden code inside src/domain.
const eslint = new ESLint();

async function domainLintErrors(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: "src/domain/__guard__.ts" });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId ?? "");
}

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
