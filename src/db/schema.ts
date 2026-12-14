/**
 * Database schema (docs/DATA_MODEL.md). Enum values come from the domain, so
 * the database and the planner can never disagree on a list of values.
 *
 * Relative imports on purpose: drizzle-kit loads this file without the `@/` alias.
 * User ids (`created_by`, `given_by`, …) reference Supabase Auth users (`auth.users`). Locally
 * (PGlite) `src/db/supabase-shim.ts` creates a minimal `auth` schema, so the same migrations run.
 * Row level security lives in a hand-written migration (`*_rls.sql`), next to its helper functions.
 */
import { sql } from "drizzle-orm";
import { authUsers } from "drizzle-orm/supabase";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  pgView,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { PlannerConfig } from "../domain/config";
import {
  ALLERGENS,
  ALLERGEN_STATUSES,
  INGREDIENT_CATEGORIES,
  INGREDIENT_STATUSES,
  IRON_SOURCES,
  ITEM_STATUSES,
  MAINS,
  MEAL_TYPES,
  RATINGS,
  SLOTS,
  STAGES,
  UNITS,
  type Unit,
} from "../domain/enums";
import type { ScoreLine } from "../domain/score";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const allergenEnum = pgEnum("allergen", ALLERGENS);
export const allergenStatusEnum = pgEnum("allergen_status", ALLERGEN_STATUSES);
export const ingredientCategoryEnum = pgEnum("ingredient_category", INGREDIENT_CATEGORIES);
export const ingredientStatusEnum = pgEnum("ingredient_status", INGREDIENT_STATUSES);
export const ironSourceEnum = pgEnum("iron_source", IRON_SOURCES);
export const itemStatusEnum = pgEnum("item_status", ITEM_STATUSES);
export const mainEnum = pgEnum("recipe_main", MAINS);
export const mealTypeEnum = pgEnum("meal_type", MEAL_TYPES);
export const ratingEnum = pgEnum("rating", RATINGS);
export const slotEnum = pgEnum("slot", SLOTS);
export const stageEnum = pgEnum("stage", STAGES);
export const unitEnum = pgEnum("unit", UNITS);

export const REACTION_SEVERITIES = ["none", "mild", "severe"] as const;
export const reactionSeverityEnum = pgEnum("reaction_severity", REACTION_SEVERITIES);
export const MEMBER_ROLES = ["owner", "member"] as const;
export const memberRoleEnum = pgEnum("member_role", MEMBER_ROLES);
export const EXCLUSION_REASONS = ["dislike", "intolerance", "family_choice"] as const;
export const exclusionReasonEnum = pgEnum("exclusion_reason", EXCLUSION_REASONS);
export const RECIPE_SOURCES = ["system", "user"] as const;
export const recipeSourceEnum = pgEnum("recipe_source", RECIPE_SOURCES);
export const RECIPE_STATUSES = ["draft", "active", "archived"] as const;
export const recipeStatusEnum = pgEnum("recipe_status", RECIPE_STATUSES);
export const PLAN_STATUSES = ["active", "archived"] as const;
export const planStatusEnum = pgEnum("plan_status", PLAN_STATUSES);
export const SHOPPING_SOURCES = ["plan", "manual"] as const;
export const shoppingSourceEnum = pgEnum("shopping_source", SHOPPING_SOURCES);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Calendar date without time, read and written as "YYYY-MM-DD" (domain LocalDate). */
const localDate = (name: string) => date(name, { mode: "string" });
/** "Who did it": kept when the account is deleted, as an empty reference. */
const userRef = (name: string) =>
  uuid(name).references(() => authUsers.id, { onDelete: "set null" });

// ---------------------------------------------------------------------------
// Household and people
// ---------------------------------------------------------------------------

export const household = pgTable("household", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Europe/Belgrade"),
  createdBy: userRef("created_by"),
  createdAt: createdAt(),
});

export const householdMember = pgTable(
  "household_member",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    role: memberRoleEnum("role").notNull().default("member"),
    displayName: text("display_name"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.householdId, t.userId] }), index().on(t.userId)],
);

/**
 * Invitation link to a household (M4). Valid for 7 days and for one person; accepted only through
 * `accept_invite()` (the invitee is not a member yet, so row level security can't let them in).
 */
export const householdInvite = pgTable(
  "household_invite",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    /** 122 random bits from a uuid, without dashes: the secret part of the link. */
    code: text("code")
      .notNull()
      .unique("household_invite_code_unique")
      .default(sql`replace(gen_random_uuid()::text, '-', '')`),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '7 days'`),
    acceptedBy: userRef("accepted_by"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [index().on(t.householdId)],
);

export const baby = pgTable(
  "baby",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    birthDate: localDate("birth_date").notNull(),
    stageOverride: stageEnum("stage_override"),
    allergenIntroductionPaused: boolean("allergen_introduction_paused").notNull().default(false),
    /** Meals with meat per week (planner goal §5.2): asked at onboarding, 0 = no goal. */
    meatMealsPerWeek: smallint("meat_meals_per_week").notNull().default(5),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.householdId),
    check("baby_meat_meals_per_week_range", sql`${t.meatMealsPerWeek} BETWEEN 0 AND 14`),
    // Target of composite foreign keys that keep plan.household_id equal to the baby's household.
    unique("baby_id_household_unique").on(t.id, t.householdId),
  ],
);

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export const ingredient = pgTable(
  "ingredient",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Global identity, also for user ingredients (M6 generates a unique slug). */
    slug: text("slug").notNull().unique(),
    nameSr: text("name_sr").notNull(),
    aliases: text("aliases")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    category: ingredientCategoryEnum("category").notNull(),
    /** Required on purpose: an empty list is an explicit "no allergens". */
    allergens: allergenEnum("allergens").array().notNull(),
    mayContain: allergenEnum("may_contain")
      .array()
      .notNull()
      .default(sql`'{}'::allergen[]`),
    minAgeMonths: integer("min_age_months").notNull().default(0),
    blocked: boolean("blocked").notNull().default(false),
    chokingHazard: boolean("choking_hazard").notNull().default(false),
    ironSource: ironSourceEnum("iron_source"),
    vitaminC: boolean("vitamin_c").notNull().default(false),
    calciumRich: boolean("calcium_rich").notNull().default(false),
    omega3: boolean("omega3").notNull().default(false),
    riceProduct: boolean("rice_product").notNull().default(false),
    limitPerWeek: integer("limit_per_week"),
    defaultUnit: unitEnum("default_unit").notNull(),
    unitFactors: jsonb("unit_factors")
      .$type<Partial<Record<Unit, number>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: ingredientStatusEnum("status").notNull(),
    needsReview: boolean("needs_review").notNull().default(true),
    note: text("note"),
    /** null = system ingredient; otherwise a household's own (unverified) ingredient. */
    householdId: uuid("household_id").references(() => household.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("ingredient_default_unit_not_pinch", sql`${t.defaultUnit} <> 'pinch'`),
    check("ingredient_min_age_not_negative", sql`${t.minAgeMonths} >= 0`),
    check(
      "ingredient_limit_per_week_positive",
      sql`${t.limitPerWeek} IS NULL OR ${t.limitPerWeek} > 0`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

export const recipe = pgTable(
  "recipe",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** null = system recipe. */
    householdId: uuid("household_id").references(() => household.id, { onDelete: "cascade" }),
    /** Global identity used by the planner (M6 generates a unique slug for user recipes). */
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    prepMinutes: integer("prep_minutes").notNull(),
    baseServings: integer("base_servings").notNull(),
    main: mainEnum("main").notNull(),
    fingerFood: boolean("finger_food").notNull().default(false),
    freezable: boolean("freezable").notNull().default(false),
    source: recipeSourceEnum("source").notNull(),
    status: recipeStatusEnum("status").notNull().default("draft"),
    needsReview: boolean("needs_review").notNull().default(true),
    createdBy: userRef("created_by"),
    clonedFrom: uuid("cloned_from"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.householdId),
    foreignKey({ columns: [t.clonedFrom], foreignColumns: [t.id] }).onDelete("set null"),
    check("recipe_prep_minutes_positive", sql`${t.prepMinutes} > 0`),
    check("recipe_base_servings_positive", sql`${t.baseServings} > 0`),
    check(
      "recipe_source_matches_owner",
      sql`(${t.source} = 'system') = (${t.householdId} IS NULL)`,
    ),
  ],
);

export const recipeMealType = pgTable(
  "recipe_meal_type",
  {
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    mealType: mealTypeEnum("meal_type").notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.mealType] })],
);

export const recipeStage = pgTable(
  "recipe_stage",
  {
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    stage: stageEnum("stage").notNull(),
    textureNote: text("texture_note"),
    portionNote: text("portion_note"),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.stage] })],
);

export const recipeIngredient = pgTable(
  "recipe_ingredient",
  {
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredient.id),
    amount: numeric("amount", { mode: "number" }).notNull(),
    unit: unitEnum("unit").notNull(),
    note: text("note"),
  },
  (t) => [
    primaryKey({ columns: [t.recipeId, t.position] }),
    unique("recipe_ingredient_once").on(t.recipeId, t.ingredientId),
    index().on(t.ingredientId),
    check("recipe_ingredient_amount_positive", sql`${t.amount} > 0`),
  ],
);

export const recipeStep = pgTable(
  "recipe_step",
  {
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.position] })],
);

/** Recipe allergens, always derived from ingredients (BUSINESS_LOGIC §6); never stored. */
export const recipeAllergen = pgView("recipe_allergen", {
  recipeId: uuid("recipe_id").notNull(),
  allergen: allergenEnum("allergen").notNull(),
})
  // Read with the caller's rights, so row level security of the tables below applies.
  .with({ securityInvoker: true })
  .as(
    sql`SELECT DISTINCT ri.recipe_id, a.allergen
      FROM recipe_ingredient ri
      JOIN ingredient i ON i.id = ri.ingredient_id
      CROSS JOIN LATERAL unnest(i.allergens) AS a(allergen)`,
  );

// ---------------------------------------------------------------------------
// Baby profile
// ---------------------------------------------------------------------------

export const babyAllergenStatus = pgTable(
  "baby_allergen_status",
  {
    babyId: uuid("baby_id")
      .notNull()
      .references(() => baby.id, { onDelete: "cascade" }),
    allergen: allergenEnum("allergen").notNull(),
    status: allergenStatusEnum("status").notNull(),
    firstIntroducedOn: localDate("first_introduced_on"),
    lastReactionSeverity: reactionSeverityEnum("last_reaction_severity"),
    notes: text("notes"),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.babyId, t.allergen] })],
);

/** Allergen introduction log (BUSINESS_LOGIC §7). */
export const babyAllergenEvent = pgTable(
  "baby_allergen_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    babyId: uuid("baby_id")
      .notNull()
      .references(() => baby.id, { onDelete: "cascade" }),
    allergen: allergenEnum("allergen").notNull(),
    occurredOn: localDate("occurred_on").notNull(),
    recipeId: uuid("recipe_id").references(() => recipe.id, { onDelete: "set null" }),
    planItemId: uuid("plan_item_id").references(() => planItem.id, { onDelete: "set null" }),
    reaction: reactionSeverityEnum("reaction").notNull().default("none"),
    notes: text("notes"),
    createdBy: userRef("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.babyId, t.occurredOn.desc())],
);

export const babyExcludedIngredient = pgTable(
  "baby_excluded_ingredient",
  {
    babyId: uuid("baby_id")
      .notNull()
      .references(() => baby.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredient.id, { onDelete: "cascade" }),
    reason: exclusionReasonEnum("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.babyId, t.ingredientId] })],
);

// ---------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------

export const plan = pgTable(
  "plan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    householdId: uuid("household_id").notNull(),
    babyId: uuid("baby_id").notNull(),
    weekStart: localDate("week_start").notNull(),
    stage: stageEnum("stage").notNull(),
    seed: integer("seed").notNull(),
    /** Planner config used, so the same seed reproduces the plan even if defaults change. */
    configSnapshot: jsonb("config_snapshot").$type<PlannerConfig>().notNull(),
    score: doublePrecision("score").notNull(),
    scoreBreakdown: jsonb("score_breakdown").$type<ScoreLine[]>().notNull(),
    status: planStatusEnum("status").notNull().default("active"),
    generatedBy: userRef("generated_by"),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.babyId, t.householdId],
      foreignColumns: [baby.id, baby.householdId],
    }).onDelete("cascade"),
    uniqueIndex("plan_one_active_per_week")
      .on(t.babyId, t.weekStart)
      .where(sql`${t.status} = 'active'`),
    index().on(t.householdId),
    check("plan_week_starts_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    // Target of the composite foreign key from shopping_item.
    unique("plan_id_household_unique").on(t.id, t.householdId),
  ],
);

export const planItem = pgTable(
  "plan_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plan.id, { onDelete: "cascade" }),
    /** 0 = Monday … 6 = Sunday */
    day: smallint("day").notNull(),
    slot: slotEnum("slot").notNull(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id),
    locked: boolean("locked").notNull().default(false),
    status: itemStatusEnum("status").notNull().default("planned"),
    note: text("note"),
    swappedFromRecipeId: uuid("swapped_from_recipe_id").references(() => recipe.id, {
      onDelete: "set null",
    }),
    lastChangedBy: userRef("last_changed_by"),
    lastChangedAt: timestamp("last_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("plan_item_one_per_slot").on(t.planId, t.day, t.slot),
    index().on(t.recipeId),
    check("plan_item_day_in_week", sql`${t.day} BETWEEN 0 AND 6`),
  ],
);

export const mealFeedback = pgTable(
  "meal_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    babyId: uuid("baby_id")
      .notNull()
      .references(() => baby.id, { onDelete: "cascade" }),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipe.id),
    planItemId: uuid("plan_item_id").references(() => planItem.id, { onDelete: "set null" }),
    rating: ratingEnum("rating").notNull(),
    notes: text("notes"),
    givenBy: userRef("given_by"),
    givenOn: localDate("given_on").notNull(),
    /**
     * Insertion order. Two ratings of a recipe on the same day: the one entered last counts (§8).
     * `created_at` can't decide it: rows written in one transaction share it, and PGlite
     * timestamps only have millisecond resolution.
     */
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.babyId, t.recipeId, t.givenOn.desc())],
);

// ---------------------------------------------------------------------------
// Shopping list
// ---------------------------------------------------------------------------

export const shoppingItem = pgTable(
  "shopping_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id").notNull(),
    householdId: uuid("household_id").notNull(),
    /** null for free-text items added by hand. */
    ingredientId: uuid("ingredient_id").references(() => ingredient.id),
    label: text("label"),
    /** Exact sum (display rounding happens in the UI); null = "to taste". */
    amount: numeric("amount", { mode: "number" }),
    unit: unitEnum("unit"),
    category: ingredientCategoryEnum("category").notNull(),
    checked: boolean("checked").notNull().default(false),
    checkedBy: userRef("checked_by"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    source: shoppingSourceEnum("source").notNull(),
    noLongerNeeded: boolean("no_longer_needed").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      columns: [t.planId, t.householdId],
      foreignColumns: [plan.id, plan.householdId],
    }).onDelete("cascade"),
    uniqueIndex("shopping_item_plan_line")
      .on(t.planId, t.ingredientId, t.unit)
      .where(sql`${t.source} = 'plan'`),
    index().on(t.planId),
    index().on(t.householdId),
    check(
      "shopping_item_source_fields",
      sql`(${t.source} = 'plan' AND ${t.ingredientId} IS NOT NULL AND ${t.unit} IS NOT NULL)
          OR (${t.source} = 'manual' AND ${t.label} IS NOT NULL)`,
    ),
  ],
);
