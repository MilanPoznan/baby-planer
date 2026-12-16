# DATA MODEL — Postgres (Supabase) preko Drizzle ORM

Konvencije: `snake_case`, `uuid` PK (`gen_random_uuid()`), `created_at timestamptz default now()`,
`updated_at` gde menja stanje. Enum-i su Postgres enum-i (Drizzle `pgEnum`) sa vrednostima iz
`src/domain/enums.ts` (jedan izvor istine). Svaka tabela koja pripada domaćinstvu ima `household_id` i RLS politiku.

**Implementacija (M3):** šema je `src/db/schema.ts`, migracije `src/db/migrations` (`pnpm db:generate`),
repository sloj `src/db/*.ts` mapira redove ↔ domenske tipove. Lokalna baza i testovi: PGlite (Postgres u
WebAssembly-ju, bez servera); aplikacija i `--remote` skripte koriste Supabase. Kolone sa korisnikom
(`created_by`, `given_by`, `checked_by`…) su veza na Supabase `auth.users` (brisanje naloga → `null`;
`household_member.user_id` → briše se članstvo). PGlite dobija mali "Supabase shim" (`auth.users`,
`auth.uid()`, uloge `anon`/`authenticated`) pre migracija, pa iste migracije rade na oba mesta.
CI proverava da migracije odgovaraju šemi.

## Katalog (sistemski, čitljiv svima, piše samo seed/admin)

### `ingredient`
| kolona | tip | napomena |
|---|---|---|
| id | uuid | |
| slug | text unique | npr. `jogurt`; globalno jedinstven (i korisnički sastojci, M6 generiše slug) |
| name_sr | text | prikazni naziv |
| aliases | text[] | "jogurt nezaslađen", "grčki jogurt" |
| category | enum | vegetable, fruit, dairy, meat, fish, grain, legume, egg, other |
| allergens | allergen[] | obavezno; prazan niz = nema |
| may_contain | allergen[] default '{}' | tragovi, samo informativno (npr. testenina: jaja) |
| min_age_months | int default 0 | med = 12 |
| blocked | bool default false | so, šećer, visokožive ribe, celi orašasti plodovi |
| choking_hazard | bool | → napomena o seckanju |
| iron_source | enum null | `strong` / `moderate` |
| vitamin_c | bool | bonus uz gvožđe |
| calcium_rich | bool | |
| omega3 | bool | masna riba |
| rice_product | bool default false | pirinač i proizvodi od pirinča (limit §5.1) |
| limit_per_week | int null | tuna = 1 |
| default_unit | enum | g, ml, pcs, tbsp, tsp, slice (CHECK: nikad pinch) |
| unit_factors | jsonb default '{}' | `{ "pcs": 150 }` = 1 kom je 150 × default_unit; kašika/kašičica ↔ ml su univerzalne |
| status | enum | `verified` / `unverified` (korisnički); bez podrazumevane vrednosti |
| needs_review | bool default true | dok stručnjak ne pregleda unos |
| note | text null | napomena za roditelja/pregled (npr. "proveriti deklaraciju") |
| household_id | uuid null | null = sistemski; ne-null = korisnički sastojak |

## Domaćinstvo i ljudi

### `household`
id, name, timezone default 'Europe/Belgrade', created_by, created_at.

### `household_invite` (M4)
id, household_id, code (unique, 32 heks znaka, generiše baza), created_by, created_at,
expires_at default `now() + 7 dana`, accepted_by, accepted_at. Link `/invite/<code>` važi 7 dana i za
**jednu** osobu; član domaćinstva koji otvori svoj link ga ne troši. Prihvata se samo kroz
`accept_invite()` (vidi RLS).

### `household_member`
household_id, user_id (Supabase `auth.users`), role (`owner|member`), display_name, joined_at. PK (household_id, user_id).

### `baby`
id, household_id, name, birth_date, stage_override (enum null), allergen_introduction_paused bool,
meat_meals_per_week smallint (podrazumevano 5, CHECK 0–14; bira se pri onboardingu, BUSINESS_LOGIC §5.2), notes.
UNIQUE (id, household_id) — cilj složenog FK iz `plan` (plan uvek pripada domaćinstvu svoje bebe).
`dietary_pattern` (vegetarian/vegan) je odložen u backlog; dodaje se kad planer bude imao pravila za to.

### `baby_allergen_status`
baby_id, allergen, status (`unknown|introduced_ok|reaction|avoid`), first_introduced_on date null,
last_reaction_severity (`none|mild|severe`) null, notes, updated_at. PK (baby_id, allergen).

### `baby_allergen_event` (dnevnik uvođenja)
id, baby_id, allergen, occurred_on, recipe_id null, plan_item_id null, reaction (`none|mild|severe`), notes, created_by.

### `baby_excluded_ingredient`
baby_id, ingredient_id, reason (`dislike|intolerance|family_choice`). PK (baby_id, ingredient_id).

## Recepti

### `recipe`
id, household_id null (null = sistemski), slug (NOT NULL, globalno unique — planer i plan ga koriste kao
identitet; M6 generiše jedinstven slug za korisničke recepte), name, description null, prep_minutes (> 0),
base_servings (> 0), main (enum: egg, dairy, grain, meat, fish, legume, vegetable, fruit), finger_food bool,
freezable bool, source (`system|user`; CHECK: `system` ⇔ `household_id IS NULL`),
status (`draft|active|archived`, default `draft`), needs_review bool default true,
created_by null, cloned_from null, deleted_at null.
Planer koristi samo `active` recepte bez `deleted_at`. Sistemski recept koji nestane iz `data/seed` se
arhivira (ne briše), jer stari planovi pokazuju na njega.
Izvedena polja (materialized/računata u domain-u, ne unose se): alergeni, `iron_rich`, `omega3`, `calcium_rich`, `quick`.

### `recipe_meal_type` — (recipe_id, meal_type enum: breakfast|snack|lunch|dinner)
### `recipe_stage` — (recipe_id, stage enum, texture_note null, portion_note null)

### `recipe_ingredient`
recipe_id, ingredient_id, amount numeric (> 0), unit enum (g, ml, pcs, tbsp, tsp, pinch, slice), note null
(npr. "sitno iseckano"), position int. PK (recipe_id, position); UNIQUE (recipe_id, ingredient_id).

### `recipe_step` — (recipe_id, position, text)

### View `recipe_allergen` — recipe_id, allergen (DISTINCT iz `recipe_ingredient` ⨝ `ingredient.allergens`).
Recept nema kolonu za alergene; test proverava da se view poklapa sa domenskom derivacijom za svaki recept.

## Planovi

### `plan`
id, household_id, baby_id, week_start date (CHECK: ponedeljak), stage, seed int, config_snapshot jsonb
(korišćen `PlannerConfig`, da isti seed reprodukuje plan i kad se podrazumevane vrednosti promene),
score double precision, score_breakdown jsonb (`ScoreLine[]`), status (`active|archived`), generated_by, generated_at.
UNIQUE (baby_id, week_start) WHERE status='active'; FK (baby_id, household_id) → baby (id, household_id).
Ponovno generisanje nedelje arhivira prethodni aktivni plan.

### `plan_item`
id, plan_id, day smallint (0–6), slot enum (breakfast, snack_am, lunch, snack_pm, dinner),
recipe_id, locked bool default false, status (`planned|cooked|skipped`), note null,
swapped_from_recipe_id null, last_changed_by, last_changed_at.
UNIQUE (plan_id, day, slot); CHECK day BETWEEN 0 AND 6.

### `meal_feedback`
id, baby_id, recipe_id, plan_item_id null, rating (`loved|ok|disliked|refused`), notes null, given_by, given_on date,
seq bigint identity (redosled upisa: dve ocene istog dana ⇒ važi kasnije upisana; `created_at` to ne može da
odluči jer redovi iz iste transakcije dele vreme).
Indeks (baby_id, recipe_id, given_on desc).

## Lista za kupovinu

### `shopping_item`
id, plan_id, household_id, ingredient_id null (null za slobodan tekst), label, amount numeric null
(tačan zbir; zaokruživanje za prikaz je u UI-ju; null = "po ukusu"), unit enum null, category,
checked bool default false, checked_by null, checked_at null, source (`plan|manual`),
no_longer_needed bool default false.
UNIQUE (plan_id, ingredient_id, unit) WHERE source='plan'; FK (plan_id, household_id) → plan (id, household_id);
CHECK: `plan` stavka ima sastojak i jedinicu, `manual` stavka ima `label`.
Realtime uključen za ovu tabelu i `plan_item`.

## RLS (M4, migracija `0004_rls.sql`)
- RLS je uključen na **svim** tabelama; view `recipe_allergen` čita sa pravima pozivaoca (`security_invoker`).
- Pomoćne funkcije (SECURITY DEFINER, `search_path = ''`): `is_household_member`, `is_household_owner`,
  `is_baby_member`, `is_plan_member`, `can_read_recipe`, `can_write_recipe`.
- `household`: čitaju i menjaju članovi, briše samo vlasnik. `household_member`: čitaju članovi; izlazi
  se sam (ili vlasnik uklanja); **nema** direktnog upisa ni promene uloge.
- U domaćinstvo se ulazi samo kroz `create_household(name, display_name)` (pravi domaćinstvo, pozivalac
  je vlasnik) i `accept_invite(code, display_name)` (greške `INVITE_NOT_FOUND|INVITE_USED|INVITE_EXPIRED`).
  Obe smeju samo prijavljeni (`authenticated`), ne `anon`.
- `baby_*`, `plan`, `plan_item`, `meal_feedback`, `shopping_item`: preko bebe/plana do domaćinstva.
- `recipe`/`ingredient`: SELECT ako `household_id IS NULL` (sistemski) ili član; upis samo za svoje
  domaćinstvo; sistemske piše samo seed (vlasnik baze).
- Neprijavljeni (`anon`) ne vide ništa, ni katalog.
- **Kako app poštuje RLS:** server se na bazu kači kao vlasnik baze, pa sav kod aplikacije ide kroz
  `withUser(user, fn)` → `asUser` (`src/db/as-user.ts`): transakcija sa `role authenticated` i
  `request.jwt.claims.sub = user.id`, isto kao Supabase. `user.id` dolazi iz proverene sesije
  (`auth.getClaims()`), nikad iz forme.
- Testovi (`src/db/rls.test.ts`): dva roditelja vide iste podatke, treći nalog ne vidi i ne menja ništa,
  pozivnice (jednokratne, 7 dana), nema samounapređenja u vlasnika.

## Seed (`data/seed/`)
- `ingredients.json` — katalog (slug, nameSr, category, allergens, minAgeMonths, flags, defaultUnit…)
- `recipes/12_18/{breakfast,snack,lunch,dinner}.json` — recepti referenciraju sastojke po `slug`
- JSON koristi camelCase (oblik iz `src/domain/schemas.ts`); mapiranje na snake_case kolone je u M3.
- Seed je idempotentan (upsert po `slug`, upisuje samo promenjene redove), i validira ceo skup pre upisa
  (testovi iz BUSINESS_LOGIC §14; ručno: `pnpm seed:check`). Upis u bazu: `pnpm db:seed`. Odbija se ako
  bi prepisao sastojak/recept nekog domaćinstva sa istim slug-om.
- 60 recepata iz prototipa je preneto (M1), uz `legacyId` (npr. `d11`) radi praćenja; sastojci su mapirani na
  katalog, a ručno upisani alergeni izbačeni. `legacyId` je samo za seed (u bazu ne mora).
