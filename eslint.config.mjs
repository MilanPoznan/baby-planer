import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

// src/domain must stay pure, deterministic TypeScript (see CLAUDE.md "Arhitektura").
const domainPurity = {
  files: ["src/domain/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: [
              "next",
              "next/*",
              "react",
              "react/*",
              "react-dom",
              "@supabase/*",
              "drizzle-orm",
              "drizzle-orm/*",
              "node:*",
              "@/app/*",
              "@/db/*",
              "@/components/*",
              "@/lib/*",
            ],
            message:
              "src/domain is pure TypeScript: no framework, database or Node imports. Pass data in as parameters.",
          },
        ],
      },
    ],
    "no-restricted-properties": [
      "error",
      {
        object: "Math",
        property: "random",
        message: "Non-deterministic. Pass a seeded RNG as a parameter.",
      },
      {
        object: "Date",
        property: "now",
        message: "Non-deterministic. Pass 'today' as a parameter.",
      },
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message: "Non-deterministic. Pass 'today' as a parameter.",
      },
    ],
  },
};

// App code reaches the database only as the signed-in user (row level security, see CLAUDE.md).
const appDatabaseAccess = {
  files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["@/db/postgres", "@/db/pglite", "@/db/as-user", "postgres", "drizzle-orm/*"],
            message:
              "App code uses the database only through withUser() from @/server/db (row level security).",
          },
        ],
      },
    ],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  domainPurity,
  appDatabaseAccess,
  prettier,
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts", "prototype/**"]),
]);

export default eslintConfig;
