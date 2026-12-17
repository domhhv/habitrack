-- noqa: disable=all
SET local check_function_bodies = off;

ALTER TABLE "public"."habits"
  ADD COLUMN "trait" character varying(32);

ALTER TABLE "public"."habits"
  ADD COLUMN "color" text NOT NULL DEFAULT '#64748b'::text;

/*
 * habits.trait holds at most 32 characters. Stop instead of cutting a longer trait name, so no
 * name is lost or merged with another; shorten those traits first, then run this again.
 */
DO $$
DECLARE
    "v_long_names" TEXT;
BEGIN
    SELECT STRING_AGG(DISTINCT BTRIM("t"."name"), ', ')
    INTO "v_long_names"
    FROM "public"."traits" AS "t"
    JOIN "public"."habits" AS "h" ON "h"."trait_id" = "t"."id"
    WHERE CHAR_LENGTH(BTRIM("t"."name")) > 32;

    IF "v_long_names" IS NOT NULL THEN
        RAISE EXCEPTION 'Trait names longer than 32 characters: %', "v_long_names"
            USING HINT = 'Shorten these traits before dropping the traits table.';
    END IF;
END;
$$;

/*
 * Copy each habit's trait name and color before the traits table goes. The built-in traits
 * (no user_id) get the matching palette colors, custom traits keep a valid hex color.
 */
UPDATE "public"."habits" AS "h"
SET
    "trait" = NULLIF(BTRIM("t"."name"), ''),
    "color" = CASE
        WHEN "t"."user_id" IS NULL AND LOWER("t"."name") = 'good' THEN '#16a34a'
        WHEN "t"."user_id" IS NULL AND LOWER("t"."name") = 'bad' THEN '#dc2626'
        WHEN "t"."user_id" IS NULL THEN '#64748b'
        WHEN LOWER("t"."color") ~ '^#[0-9a-f]{6}$' THEN LOWER("t"."color")
        ELSE '#64748b'
    END
FROM "public"."traits" AS "t"
WHERE "t"."id" = "h"."trait_id";

ALTER TABLE "public"."habits"
  ADD CONSTRAINT "habits_color_check" CHECK ((color ~ '^#[0-9a-f]{6}$'::text));

ALTER TABLE "public"."habits"
  ADD CONSTRAINT "habits_trait_check" CHECK ((((trait)::text = btrim((trait)::text)) AND ((trait)::text <> ''::text)));

ALTER TABLE "public"."habits"
  DROP CONSTRAINT "habits_trait_id_fkey";

ALTER TABLE "public"."traits"
  DROP CONSTRAINT "traits_user_id_fkey";

ALTER TABLE "public"."habits"
  DROP COLUMN "trait_id";

DROP TABLE "public"."traits";

CREATE OR REPLACE FUNCTION public.create_habit_with_metrics (
  p_habit   jsonb,
  p_metrics jsonb
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
DECLARE
    "v_habit_id" UUID;
BEGIN
    INSERT INTO "public"."habits" ("user_id", "name", "description", "trait", "color", "icon_path")
    VALUES (
        (SELECT "auth"."uid"()),
        "p_habit" ->> 'name',
        "p_habit" ->> 'description',
        "p_habit" ->> 'trait',
        COALESCE("p_habit" ->> 'color', '#64748b'),
        "p_habit" ->> 'icon_path'
    )
    RETURNING "id" INTO "v_habit_id";

    PERFORM "public"."save_habit_metrics"("v_habit_id", '{}', "p_metrics", '[]'::JSONB);

    RETURN "v_habit_id";
END;
$function$;
