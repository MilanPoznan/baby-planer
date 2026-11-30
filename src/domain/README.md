# src/domain

Pure, deterministic TypeScript: stages, rules, planner, scoring, allergens, shopping list, units.

- No imports from Next.js, React, Supabase, Drizzle or Node built-ins (enforced by ESLint).
- No `Math.random()`, `Date.now()` or `new Date()`: the RNG seed and "today" are parameters.
- 100% test coverage (`pnpm test:coverage`).

Source of truth for the rules: `docs/BUSINESS_LOGIC.md`.
