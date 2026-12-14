-- Row level security (docs/DATA_MODEL.md, "RLS"). Hand-written: drizzle-kit does not manage it.
-- Every table in public has RLS on (a test checks it); the app's server code runs its queries as
-- the signed-in user (role `authenticated`, see src/db/as-user.ts), so these rules protect it too.
-- `anon` (not signed in) has no policy anywhere and therefore sees and changes nothing.
--
-- Helper functions are SECURITY DEFINER with an empty search_path: they read household_member
-- with the owner's rights, so a policy can ask "is this my household?" without recursing into
-- household_member's own policy.

CREATE FUNCTION public.is_household_member(hid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.household_member m WHERE m.household_id = hid AND m.user_id = auth.uid()
    )
  $$;
--> statement-breakpoint
CREATE FUNCTION public.is_household_owner(hid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.household_member m
      WHERE m.household_id = hid AND m.user_id = auth.uid() AND m.role = 'owner'
    )
  $$;
--> statement-breakpoint
CREATE FUNCTION public.is_baby_member(bid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.baby b
      JOIN public.household_member m ON m.household_id = b.household_id
      WHERE b.id = bid AND m.user_id = auth.uid()
    )
  $$;
--> statement-breakpoint
CREATE FUNCTION public.is_plan_member(pid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.plan p
      JOIN public.household_member m ON m.household_id = p.household_id
      WHERE p.id = pid AND m.user_id = auth.uid()
    )
  $$;
--> statement-breakpoint
-- System recipes (household_id NULL) are readable by every signed-in user; household recipes by members.
CREATE FUNCTION public.can_read_recipe(rid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.recipe r
      WHERE r.id = rid AND (r.household_id IS NULL OR public.is_household_member(r.household_id))
    )
  $$;
--> statement-breakpoint
-- Only a household's own recipes can be changed by its members; system recipes only by the seed.
CREATE FUNCTION public.can_write_recipe(rid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.recipe r
      WHERE r.id = rid AND r.household_id IS NOT NULL AND public.is_household_member(r.household_id)
    )
  $$;
--> statement-breakpoint

-- A new household and its owner in one step (there is no INSERT policy on either table).
CREATE FUNCTION public.create_household(p_name text, p_display_name text DEFAULT NULL)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
  DECLARE
    uid uuid := auth.uid();
    hid uuid;
  BEGIN
    IF uid IS NULL THEN
      RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = '42501';
    END IF;
    INSERT INTO public.household (name, created_by) VALUES (p_name, uid) RETURNING id INTO hid;
    INSERT INTO public.household_member (household_id, user_id, role, display_name)
      VALUES (hid, uid, 'owner', p_display_name);
    RETURN hid;
  END
  $$;
--> statement-breakpoint
-- Joins the household of an invitation: valid for 7 days, used once. The invitee is not a member
-- yet, so this has to run with the owner's rights. Errors: INVITE_NOT_FOUND, INVITE_USED,
-- INVITE_EXPIRED. Opening the link again (same user, or already a member) is not an error.
CREATE FUNCTION public.accept_invite(p_code text, p_display_name text DEFAULT NULL)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
  DECLARE
    uid uuid := auth.uid();
    inv public.household_invite%ROWTYPE;
  BEGIN
    IF uid IS NULL THEN
      RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO inv FROM public.household_invite WHERE code = p_code FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVITE_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;
    IF inv.accepted_by = uid OR EXISTS (
      SELECT 1 FROM public.household_member m
      WHERE m.household_id = inv.household_id AND m.user_id = uid
    ) THEN
      RETURN inv.household_id;
    END IF;
    IF inv.accepted_by IS NOT NULL THEN
      RAISE EXCEPTION 'INVITE_USED' USING ERRCODE = 'P0001';
    END IF;
    IF inv.expires_at <= now() THEN
      RAISE EXCEPTION 'INVITE_EXPIRED' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO public.household_member (household_id, user_id, role, display_name)
      VALUES (inv.household_id, uid, 'member', p_display_name);
    UPDATE public.household_invite SET accepted_by = uid, accepted_at = now() WHERE id = inv.id;
    RETURN inv.household_id;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.create_household(text, text) FROM PUBLIC, anon;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.accept_invite(text, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.create_household(text, text) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.accept_invite(text, text) TO authenticated;
--> statement-breakpoint

-- Table rights for signed-in users (RLS decides which rows). Explicit, not left to Supabase defaults.
GRANT USAGE ON SCHEMA public TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
--> statement-breakpoint

-- Household and people
ALTER TABLE public.household ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY household_read ON public.household FOR SELECT TO authenticated
  USING (public.is_household_member(id));
--> statement-breakpoint
CREATE POLICY household_update ON public.household FOR UPDATE TO authenticated
  USING (public.is_household_member(id)) WITH CHECK (public.is_household_member(id));
--> statement-breakpoint
CREATE POLICY household_delete ON public.household FOR DELETE TO authenticated
  USING (public.is_household_owner(id));
--> statement-breakpoint
ALTER TABLE public.household_member ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY household_member_read ON public.household_member FOR SELECT TO authenticated
  USING (public.is_household_member(household_id));
--> statement-breakpoint
-- Leave a household yourself, or (owner) remove someone. Joining goes through the functions above;
-- there is no UPDATE policy, so nobody can change their own role.
CREATE POLICY household_member_delete ON public.household_member FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_household_owner(household_id));
--> statement-breakpoint
ALTER TABLE public.household_invite ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY household_invite_read ON public.household_invite FOR SELECT TO authenticated
  USING (public.is_household_member(household_id));
--> statement-breakpoint
CREATE POLICY household_invite_create ON public.household_invite FOR INSERT TO authenticated
  WITH CHECK (
    public.is_household_member(household_id) AND created_by = auth.uid() AND accepted_by IS NULL
  );
--> statement-breakpoint
CREATE POLICY household_invite_delete ON public.household_invite FOR DELETE TO authenticated
  USING (public.is_household_member(household_id));
--> statement-breakpoint

-- Babies and what belongs to them
ALTER TABLE public.baby ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baby_members ON public.baby FOR ALL TO authenticated
  USING (public.is_household_member(household_id))
  WITH CHECK (public.is_household_member(household_id));
--> statement-breakpoint
ALTER TABLE public.baby_allergen_status ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baby_allergen_status_members ON public.baby_allergen_status FOR ALL TO authenticated
  USING (public.is_baby_member(baby_id)) WITH CHECK (public.is_baby_member(baby_id));
--> statement-breakpoint
ALTER TABLE public.baby_allergen_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baby_allergen_event_members ON public.baby_allergen_event FOR ALL TO authenticated
  USING (public.is_baby_member(baby_id)) WITH CHECK (public.is_baby_member(baby_id));
--> statement-breakpoint
ALTER TABLE public.baby_excluded_ingredient ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY baby_excluded_ingredient_members ON public.baby_excluded_ingredient FOR ALL
  TO authenticated
  USING (public.is_baby_member(baby_id)) WITH CHECK (public.is_baby_member(baby_id));
--> statement-breakpoint
ALTER TABLE public.meal_feedback ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY meal_feedback_members ON public.meal_feedback FOR ALL TO authenticated
  USING (public.is_baby_member(baby_id)) WITH CHECK (public.is_baby_member(baby_id));
--> statement-breakpoint

-- Plans and shopping
ALTER TABLE public.plan ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY plan_members ON public.plan FOR ALL TO authenticated
  USING (public.is_household_member(household_id))
  WITH CHECK (public.is_household_member(household_id));
--> statement-breakpoint
ALTER TABLE public.plan_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY plan_item_members ON public.plan_item FOR ALL TO authenticated
  USING (public.is_plan_member(plan_id)) WITH CHECK (public.is_plan_member(plan_id));
--> statement-breakpoint
ALTER TABLE public.shopping_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY shopping_item_members ON public.shopping_item FOR ALL TO authenticated
  USING (public.is_household_member(household_id))
  WITH CHECK (public.is_household_member(household_id));
--> statement-breakpoint

-- Catalog: system rows for everyone signed in, household rows for its members (M6)
ALTER TABLE public.ingredient ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ingredient_read ON public.ingredient FOR SELECT TO authenticated
  USING (household_id IS NULL OR public.is_household_member(household_id));
--> statement-breakpoint
CREATE POLICY ingredient_household_write ON public.ingredient FOR ALL TO authenticated
  USING (household_id IS NOT NULL AND public.is_household_member(household_id))
  WITH CHECK (household_id IS NOT NULL AND public.is_household_member(household_id));
--> statement-breakpoint
ALTER TABLE public.recipe ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_read ON public.recipe FOR SELECT TO authenticated
  USING (household_id IS NULL OR public.is_household_member(household_id));
--> statement-breakpoint
CREATE POLICY recipe_household_write ON public.recipe FOR ALL TO authenticated
  USING (household_id IS NOT NULL AND public.is_household_member(household_id))
  WITH CHECK (household_id IS NOT NULL AND public.is_household_member(household_id));
--> statement-breakpoint
ALTER TABLE public.recipe_meal_type ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_meal_type_read ON public.recipe_meal_type FOR SELECT TO authenticated
  USING (public.can_read_recipe(recipe_id));
--> statement-breakpoint
CREATE POLICY recipe_meal_type_write ON public.recipe_meal_type FOR ALL TO authenticated
  USING (public.can_write_recipe(recipe_id)) WITH CHECK (public.can_write_recipe(recipe_id));
--> statement-breakpoint
ALTER TABLE public.recipe_stage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_stage_read ON public.recipe_stage FOR SELECT TO authenticated
  USING (public.can_read_recipe(recipe_id));
--> statement-breakpoint
CREATE POLICY recipe_stage_write ON public.recipe_stage FOR ALL TO authenticated
  USING (public.can_write_recipe(recipe_id)) WITH CHECK (public.can_write_recipe(recipe_id));
--> statement-breakpoint
ALTER TABLE public.recipe_ingredient ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_ingredient_read ON public.recipe_ingredient FOR SELECT TO authenticated
  USING (public.can_read_recipe(recipe_id));
--> statement-breakpoint
CREATE POLICY recipe_ingredient_write ON public.recipe_ingredient FOR ALL TO authenticated
  USING (public.can_write_recipe(recipe_id)) WITH CHECK (public.can_write_recipe(recipe_id));
--> statement-breakpoint
ALTER TABLE public.recipe_step ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY recipe_step_read ON public.recipe_step FOR SELECT TO authenticated
  USING (public.can_read_recipe(recipe_id));
--> statement-breakpoint
CREATE POLICY recipe_step_write ON public.recipe_step FOR ALL TO authenticated
  USING (public.can_write_recipe(recipe_id)) WITH CHECK (public.can_write_recipe(recipe_id));
