# data/seed

System ingredient catalog and recipes: the source of truth for seeding (upsert by `slug`, idempotent).

```
ingredients.json                 catalog (73 ingredients)
recipes/12_18/breakfast.json     20
recipes/12_18/lunch.json         20
recipes/12_18/dinner.json        20
recipes/12_18/snack.json         32
```

Rules for editing (shape: `src/domain/schemas.ts`, rules: `docs/BUSINESS_LOGIC.md`):

- Recipes never list allergens or derived tags (`iron_rich`, `omega3`, `calcium_rich`, `quick`);
  they are computed from the catalog. A recipe with an `allergens` field is rejected.
- Every ingredient declares `allergens` explicitly (`[]` = none).
- Recipe amounts are raw, for `baseServings` portions; units must convert to the ingredient's `defaultUnit`.
- New or changed content stays `needsReview: true` until a pediatrician/nutritionist reviews it.
- After a new recipe, add its expected allergens to `src/seed/expected-allergens.ts`.

Check everything with `pnpm seed:check` (and `pnpm test`).
