CREATE TYPE "public"."allergen" AS ENUM('egg', 'milk', 'gluten', 'peanut', 'tree_nut', 'sesame', 'fish', 'soy', 'shellfish');--> statement-breakpoint
CREATE TYPE "public"."allergen_status" AS ENUM('unknown', 'introduced_ok', 'reaction', 'avoid');--> statement-breakpoint
CREATE TYPE "public"."exclusion_reason" AS ENUM('dislike', 'intolerance', 'family_choice');--> statement-breakpoint
CREATE TYPE "public"."ingredient_category" AS ENUM('vegetable', 'fruit', 'dairy', 'meat', 'fish', 'grain', 'legume', 'egg', 'other');--> statement-breakpoint
CREATE TYPE "public"."ingredient_status" AS ENUM('verified', 'unverified');--> statement-breakpoint
CREATE TYPE "public"."iron_source" AS ENUM('strong', 'moderate');--> statement-breakpoint
CREATE TYPE "public"."item_status" AS ENUM('planned', 'cooked', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."recipe_main" AS ENUM('egg', 'dairy', 'grain', 'meat', 'fish', 'legume', 'vegetable', 'fruit');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('breakfast', 'snack', 'lunch', 'dinner');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('owner', 'member');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."rating" AS ENUM('loved', 'ok', 'disliked', 'refused');--> statement-breakpoint
CREATE TYPE "public"."reaction_severity" AS ENUM('none', 'mild', 'severe');--> statement-breakpoint
CREATE TYPE "public"."recipe_source" AS ENUM('system', 'user');--> statement-breakpoint
CREATE TYPE "public"."recipe_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."shopping_source" AS ENUM('plan', 'manual');--> statement-breakpoint
CREATE TYPE "public"."slot" AS ENUM('breakfast', 'snack_am', 'lunch', 'snack_pm', 'dinner');--> statement-breakpoint
CREATE TYPE "public"."stage" AS ENUM('under_12', '12_18', '18_24', '24_36');--> statement-breakpoint
CREATE TYPE "public"."unit" AS ENUM('g', 'ml', 'pcs', 'tbsp', 'tsp', 'pinch', 'slice');--> statement-breakpoint
CREATE TABLE "baby" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"name" text NOT NULL,
	"birth_date" date NOT NULL,
	"stage_override" "stage",
	"allergen_introduction_paused" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "baby_id_household_unique" UNIQUE("id","household_id")
);
--> statement-breakpoint
CREATE TABLE "baby_allergen_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"baby_id" uuid NOT NULL,
	"allergen" "allergen" NOT NULL,
	"occurred_on" date NOT NULL,
	"recipe_id" uuid,
	"plan_item_id" uuid,
	"reaction" "reaction_severity" DEFAULT 'none' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "baby_allergen_status" (
	"baby_id" uuid NOT NULL,
	"allergen" "allergen" NOT NULL,
	"status" "allergen_status" NOT NULL,
	"first_introduced_on" date,
	"last_reaction_severity" "reaction_severity",
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "baby_allergen_status_baby_id_allergen_pk" PRIMARY KEY("baby_id","allergen")
);
--> statement-breakpoint
CREATE TABLE "baby_excluded_ingredient" (
	"baby_id" uuid NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"reason" "exclusion_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "baby_excluded_ingredient_baby_id_ingredient_id_pk" PRIMARY KEY("baby_id","ingredient_id")
);
--> statement-breakpoint
CREATE TABLE "household" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"timezone" text DEFAULT 'Europe/Belgrade' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "household_member" (
	"household_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "member_role" DEFAULT 'member' NOT NULL,
	"display_name" text,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_member_household_id_user_id_pk" PRIMARY KEY("household_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "ingredient" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_sr" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"category" "ingredient_category" NOT NULL,
	"allergens" "allergen"[] NOT NULL,
	"may_contain" "allergen"[] DEFAULT '{}'::allergen[] NOT NULL,
	"min_age_months" integer DEFAULT 0 NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"choking_hazard" boolean DEFAULT false NOT NULL,
	"iron_source" "iron_source",
	"vitamin_c" boolean DEFAULT false NOT NULL,
	"calcium_rich" boolean DEFAULT false NOT NULL,
	"omega3" boolean DEFAULT false NOT NULL,
	"rice_product" boolean DEFAULT false NOT NULL,
	"limit_per_week" integer,
	"default_unit" "unit" NOT NULL,
	"unit_factors" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "ingredient_status" NOT NULL,
	"needs_review" boolean DEFAULT true NOT NULL,
	"note" text,
	"household_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ingredient_slug_unique" UNIQUE("slug"),
	CONSTRAINT "ingredient_default_unit_not_pinch" CHECK ("ingredient"."default_unit" <> 'pinch'),
	CONSTRAINT "ingredient_min_age_not_negative" CHECK ("ingredient"."min_age_months" >= 0),
	CONSTRAINT "ingredient_limit_per_week_positive" CHECK ("ingredient"."limit_per_week" IS NULL OR "ingredient"."limit_per_week" > 0)
);
--> statement-breakpoint
CREATE TABLE "meal_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"baby_id" uuid NOT NULL,
	"recipe_id" uuid NOT NULL,
	"plan_item_id" uuid,
	"rating" "rating" NOT NULL,
	"notes" text,
	"given_by" uuid,
	"given_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"baby_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"stage" "stage" NOT NULL,
	"seed" integer NOT NULL,
	"config_snapshot" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"score_breakdown" jsonb NOT NULL,
	"status" "plan_status" DEFAULT 'active' NOT NULL,
	"generated_by" uuid,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_id_household_unique" UNIQUE("id","household_id"),
	CONSTRAINT "plan_week_starts_monday" CHECK (extract(isodow from "plan"."week_start") = 1)
);
--> statement-breakpoint
CREATE TABLE "plan_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"day" smallint NOT NULL,
	"slot" "slot" NOT NULL,
	"recipe_id" uuid NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"status" "item_status" DEFAULT 'planned' NOT NULL,
	"note" text,
	"swapped_from_recipe_id" uuid,
	"last_changed_by" uuid,
	"last_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_item_one_per_slot" UNIQUE("plan_id","day","slot"),
	CONSTRAINT "plan_item_day_in_week" CHECK ("plan_item"."day" BETWEEN 0 AND 6)
);
--> statement-breakpoint
CREATE TABLE "recipe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"prep_minutes" integer NOT NULL,
	"base_servings" integer NOT NULL,
	"main" "recipe_main" NOT NULL,
	"finger_food" boolean DEFAULT false NOT NULL,
	"freezable" boolean DEFAULT false NOT NULL,
	"source" "recipe_source" NOT NULL,
	"status" "recipe_status" DEFAULT 'draft' NOT NULL,
	"needs_review" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"cloned_from" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipe_slug_unique" UNIQUE("slug"),
	CONSTRAINT "recipe_prep_minutes_positive" CHECK ("recipe"."prep_minutes" > 0),
	CONSTRAINT "recipe_base_servings_positive" CHECK ("recipe"."base_servings" > 0),
	CONSTRAINT "recipe_source_matches_owner" CHECK (("recipe"."source" = 'system') = ("recipe"."household_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "recipe_ingredient" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"ingredient_id" uuid NOT NULL,
	"amount" numeric NOT NULL,
	"unit" "unit" NOT NULL,
	"note" text,
	CONSTRAINT "recipe_ingredient_recipe_id_position_pk" PRIMARY KEY("recipe_id","position"),
	CONSTRAINT "recipe_ingredient_once" UNIQUE("recipe_id","ingredient_id"),
	CONSTRAINT "recipe_ingredient_amount_positive" CHECK ("recipe_ingredient"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "recipe_meal_type" (
	"recipe_id" uuid NOT NULL,
	"meal_type" "meal_type" NOT NULL,
	CONSTRAINT "recipe_meal_type_recipe_id_meal_type_pk" PRIMARY KEY("recipe_id","meal_type")
);
--> statement-breakpoint
CREATE TABLE "recipe_stage" (
	"recipe_id" uuid NOT NULL,
	"stage" "stage" NOT NULL,
	"texture_note" text,
	"portion_note" text,
	CONSTRAINT "recipe_stage_recipe_id_stage_pk" PRIMARY KEY("recipe_id","stage")
);
--> statement-breakpoint
CREATE TABLE "recipe_step" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "recipe_step_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "shopping_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"ingredient_id" uuid,
	"label" text,
	"amount" numeric,
	"unit" "unit",
	"category" "ingredient_category" NOT NULL,
	"checked" boolean DEFAULT false NOT NULL,
	"checked_by" uuid,
	"checked_at" timestamp with time zone,
	"source" "shopping_source" NOT NULL,
	"no_longer_needed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopping_item_source_fields" CHECK (("shopping_item"."source" = 'plan' AND "shopping_item"."ingredient_id" IS NOT NULL AND "shopping_item"."unit" IS NOT NULL)
          OR ("shopping_item"."source" = 'manual' AND "shopping_item"."label" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "baby" ADD CONSTRAINT "baby_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_allergen_event" ADD CONSTRAINT "baby_allergen_event_baby_id_baby_id_fk" FOREIGN KEY ("baby_id") REFERENCES "public"."baby"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_allergen_event" ADD CONSTRAINT "baby_allergen_event_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_allergen_event" ADD CONSTRAINT "baby_allergen_event_plan_item_id_plan_item_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."plan_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_allergen_status" ADD CONSTRAINT "baby_allergen_status_baby_id_baby_id_fk" FOREIGN KEY ("baby_id") REFERENCES "public"."baby"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_excluded_ingredient" ADD CONSTRAINT "baby_excluded_ingredient_baby_id_baby_id_fk" FOREIGN KEY ("baby_id") REFERENCES "public"."baby"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baby_excluded_ingredient" ADD CONSTRAINT "baby_excluded_ingredient_ingredient_id_ingredient_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient" ADD CONSTRAINT "ingredient_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_feedback" ADD CONSTRAINT "meal_feedback_baby_id_baby_id_fk" FOREIGN KEY ("baby_id") REFERENCES "public"."baby"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_feedback" ADD CONSTRAINT "meal_feedback_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_feedback" ADD CONSTRAINT "meal_feedback_plan_item_id_plan_item_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."plan_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_baby_id_household_id_baby_id_household_id_fk" FOREIGN KEY ("baby_id","household_id") REFERENCES "public"."baby"("id","household_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_item" ADD CONSTRAINT "plan_item_plan_id_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plan"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_item" ADD CONSTRAINT "plan_item_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_item" ADD CONSTRAINT "plan_item_swapped_from_recipe_id_recipe_id_fk" FOREIGN KEY ("swapped_from_recipe_id") REFERENCES "public"."recipe"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe" ADD CONSTRAINT "recipe_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe" ADD CONSTRAINT "recipe_cloned_from_recipe_id_fk" FOREIGN KEY ("cloned_from") REFERENCES "public"."recipe"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "recipe_ingredient_ingredient_id_ingredient_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredient"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_meal_type" ADD CONSTRAINT "recipe_meal_type_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_stage" ADD CONSTRAINT "recipe_stage_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_step" ADD CONSTRAINT "recipe_step_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_item" ADD CONSTRAINT "shopping_item_ingredient_id_ingredient_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredient"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_item" ADD CONSTRAINT "shopping_item_plan_id_household_id_plan_id_household_id_fk" FOREIGN KEY ("plan_id","household_id") REFERENCES "public"."plan"("id","household_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "baby_household_id_index" ON "baby" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "baby_allergen_event_baby_id_occurred_on_index" ON "baby_allergen_event" USING btree ("baby_id","occurred_on" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "household_member_user_id_index" ON "household_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meal_feedback_baby_id_recipe_id_given_on_index" ON "meal_feedback" USING btree ("baby_id","recipe_id","given_on" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "plan_one_active_per_week" ON "plan" USING btree ("baby_id","week_start") WHERE "plan"."status" = 'active';--> statement-breakpoint
CREATE INDEX "plan_household_id_index" ON "plan" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "plan_item_recipe_id_index" ON "plan_item" USING btree ("recipe_id");--> statement-breakpoint
CREATE INDEX "recipe_household_id_index" ON "recipe" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "recipe_ingredient_ingredient_id_index" ON "recipe_ingredient" USING btree ("ingredient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_item_plan_line" ON "shopping_item" USING btree ("plan_id","ingredient_id","unit") WHERE "shopping_item"."source" = 'plan';--> statement-breakpoint
CREATE INDEX "shopping_item_plan_id_index" ON "shopping_item" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "shopping_item_household_id_index" ON "shopping_item" USING btree ("household_id");--> statement-breakpoint
CREATE VIEW "public"."recipe_allergen" AS (SELECT DISTINCT ri.recipe_id, a.allergen
      FROM recipe_ingredient ri
      JOIN ingredient i ON i.id = ri.ingredient_id
      CROSS JOIN LATERAL unnest(i.allergens) AS a(allergen));