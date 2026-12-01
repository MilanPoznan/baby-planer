# DATA MODEL — Postgres (Supabase) preko Drizzle ORM

Konvencije: `snake_case`, `uuid` PK (`gen_random_uuid()`), `created_at timestamptz default now()`,
`updated_at` gde menja stanje. Enum-i kao Postgres enum ili `text` + CHECK (Drizzle `pgEnum`).
Svaka tabela koja pripada domaćinstvu ima `household_id` i RLS politiku.

## Katalog (sistemski, čitljiv svima, piše samo seed/admin)

### `ingredient`
| kolona | tip | napomena |
|---|---|---|
| id | uuid | |
| slug | text unique | npr. `jogurt` |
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
| default_unit | enum | g, ml, pcs, tbsp, tsp, slice (nikad pinch) |
| unit_factors | jsonb default '{}' | `{ "pcs": 150 }` = 1 kom je 150 × default_unit; kašika/kašičica ↔ ml su univerzalne |
| status | enum | `verified` / `unverified` (korisnički) |
| needs_review | bool default true | dok stručnjak ne pregleda unos |
| note | text null | napomena za roditelja/pregled (npr. "proveriti deklaraciju") |
| household_id | uuid null | null = sistemski; ne-null = korisnički sastojak |

## Domaćinstvo i ljudi

### `household`
id, name, invite_code (unique, rotira), timezone default 'Europe/Belgrade', created_by.

### `household_member`
household_id, user_id (Supabase `auth.users`), role (`owner|member`), display_name, joined_at. PK (household_id, user_id).

### `baby`
id, household_id, name, birth_date, stage_override (enum null), allergen_introduction_paused bool,
dietary_pattern enum default `omnivore` (kasnije vegetarian/vegan), notes.

### `baby_allergen_status`
baby_id, allergen, status (`unknown|introduced_ok|reaction|avoid`), first_introduced_on date null,
last_reaction_severity (`none|mild|severe`) null, notes, updated_at. PK (baby_id, allergen).

### `baby_allergen_event` (dnevnik uvođenja)
id, baby_id, allergen, occurred_on, recipe_id null, plan_item_id null, reaction (`none|mild|severe`), notes, created_by.

### `baby_excluded_ingredient`
baby_id, ingredient_id, reason (`dislike|intolerance|family_choice`). PK (baby_id, ingredient_id).

## Recepti

### `recipe`
id, household_id null (null = sistemski), slug null, name, description null, prep_minutes, base_servings,
main (enum: egg, dairy, grain, meat, fish, legume, vegetable, fruit), finger_food bool, freezable bool,
source (`system|user`), status (`draft|active|archived`), needs_review bool default true,
created_by null, cloned_from null, deleted_at null.
Izvedena polja (materialized/računata u domain-u, ne unose se): alergeni, `iron_rich`, `omega3`, `calcium_rich`, `quick`.

### `recipe_meal_type` — (recipe_id, meal_type enum: breakfast|snack|lunch|dinner)
### `recipe_stage` — (recipe_id, stage enum, texture_note null, portion_note null)

### `recipe_ingredient`
recipe_id, ingredient_id, amount numeric, unit enum (g, ml, pcs, tbsp, tsp, pinch, slice), note null
(npr. "sitno iseckano"), position int.

### `recipe_step` — (recipe_id, position, text)

### View `recipe_allergen` — recipe_id, allergen (DISTINCT iz `recipe_ingredient` ⨝ `ingredient.allergens`).

## Planovi

### `plan`
id, household_id, baby_id, week_start date (ponedeljak), stage, seed int, config_snapshot jsonb,
score numeric, score_breakdown jsonb, status (`active|archived`), generated_by, generated_at.
UNIQUE (baby_id, week_start) WHERE status='active'.

### `plan_item`
id, plan_id, day smallint (0–6), slot enum (breakfast, snack_am, lunch, snack_pm, dinner),
recipe_id, locked bool default false, status (`planned|cooked|skipped`), note null,
swapped_from_recipe_id null, last_changed_by, last_changed_at.
UNIQUE (plan_id, day, slot).

### `meal_feedback`
id, baby_id, recipe_id, plan_item_id null, rating (`loved|ok|disliked|refused`), notes null, given_by, given_on date.
Indeks (baby_id, recipe_id, given_on desc).

## Lista za kupovinu

### `shopping_item`
id, plan_id, household_id, ingredient_id null (null za slobodan tekst), label, amount numeric null,
unit enum null, category, checked bool default false, checked_by null, checked_at null,
source (`plan|manual`), no_longer_needed bool default false.
UNIQUE (plan_id, ingredient_id, unit) WHERE source='plan'.
Realtime uključen za ovu tabelu i `plan_item`.

## RLS (osnova)
- Pomoćna funkcija `is_household_member(hid uuid)` (SECURITY DEFINER) — proverava `household_member`.
- Tabele sa `household_id`: SELECT/INSERT/UPDATE/DELETE samo ako `is_household_member(household_id)`.
- `baby_*`, `plan`, `plan_item`, `meal_feedback`, `shopping_item`: preko `baby.household_id`/`plan.household_id`.
- `recipe`: SELECT ako `household_id IS NULL` ili član; INSERT/UPDATE samo za svoje domaćinstvo; sistemske ne menja klijent.
- `ingredient`: SELECT svima; INSERT korisničkih (`household_id` = svoje, `status='unverified'`); sistemske ne menja klijent.
- Pridruživanje domaćinstvu po `invite_code` ide kroz server action / RPC (ne direktan INSERT).
- Obavezni RLS testovi: korisnik A ne vidi ništa od domaćinstva B.

## Seed (`data/seed/`)
- `ingredients.json` — katalog (slug, nameSr, category, allergens, minAgeMonths, flags, defaultUnit…)
- `recipes/12_18/{breakfast,snack,lunch,dinner}.json` — recepti referenciraju sastojke po `slug`
- JSON koristi camelCase (oblik iz `src/domain/schemas.ts`); mapiranje na snake_case kolone je u M3.
- Seed je idempotentan (upsert po `slug`), i validira ceo skup pre upisa (testovi iz BUSINESS_LOGIC §14;
  ručno: `pnpm seed:check`).
- 60 recepata iz prototipa je preneto (M1), uz `legacyId` (npr. `d11`) radi praćenja; sastojci su mapirani na
  katalog, a ručno upisani alergeni izbačeni. `legacyId` je samo za seed (u bazu ne mora).
