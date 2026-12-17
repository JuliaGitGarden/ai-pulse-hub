-- ============================================================================
-- AI Pulse Hub — Initial Schema Migration (0001)
-- Supports:
--   • 6 mutually exclusive categories + canonical grouped tag catalog
--   • BEFORE INSERT OR UPDATE trigger enforcing tag_catalog referential integrity
--   • Weighted Full-Text Search (English prose + exact 'simple' tag tokens)
--   • Multi-user private bookmarks (up to 4 invited users via Supabase Auth + RLS)
--   • 60-day automated cleanup preserving items bookmarked by any user
-- ============================================================================

-- 1. Canonical Tag Catalog
CREATE TABLE public.tag_catalog (
  slug        TEXT PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]+$'),
  label       TEXT NOT NULL,
  tag_group   TEXT NOT NULL CHECK (tag_group IN ('ecosystem', 'domain', 'content_type')),
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Immutable array_to_string wrapper required for GENERATED STORED tsvector
CREATE OR REPLACE FUNCTION public.immutable_array_to_string(arr TEXT[], sep TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE PARALLEL SAFE
AS $$
  SELECT array_to_string(arr, sep);
$$;

-- 3. Core Aggregated Pulse Items
CREATE TABLE public.pulse_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL CHECK (char_length(btrim(title)) > 0),
  summary_bullets TEXT[] NOT NULL CHECK (cardinality(summary_bullets) BETWEEN 1 AND 3),
  source_url      TEXT NOT NULL,
  canonical_url   TEXT NOT NULL UNIQUE,
  source_name     TEXT NOT NULL CHECK (char_length(btrim(source_name)) > 0),
  external_id     TEXT,
  category        TEXT NOT NULL CHECK (category IN (
                    'models_releases',
                    'product_updates',
                    'tools_mcps_skills',
                    'hot_github_repos',
                    'tutorials_guides',
                    'social_buzz'
                  )),
  tags            TEXT[] NOT NULL DEFAULT '{}',
  submitted_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ingested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_at    TIMESTAMPTZ GENERATED ALWAYS AS (GREATEST(published_at, ingested_at)) STORED,

  search_vector   TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple',  coalesce(public.immutable_array_to_string(tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(source_name, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(public.immutable_array_to_string(summary_bullets, ' '), '')), 'C')
  ) STORED
);

-- 4. Tag Referential Integrity Triggers
-- Ensures every element in pulse_items.tags exists in tag_catalog(slug),
-- deduplicates repeated slugs on the same row, and blocks deleting in-use catalog slugs.
CREATE OR REPLACE FUNCTION public.enforce_pulse_item_tags_exist()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  invalid_tags TEXT[];
BEGIN
  IF NEW.tags IS NULL OR cardinality(NEW.tags) = 0 THEN
    NEW.tags := '{}';
    RETURN NEW;
  END IF;

  SELECT array_agg(DISTINCT t ORDER BY t)
  INTO invalid_tags
  FROM unnest(NEW.tags) AS t
  WHERE NOT EXISTS (
    SELECT 1 FROM public.tag_catalog tc WHERE tc.slug = t
  );

  IF invalid_tags IS NOT NULL AND cardinality(invalid_tags) > 0 THEN
    RAISE EXCEPTION 'Invalid tag slug(s) %: every element in pulse_items.tags must exist in public.tag_catalog(slug).', invalid_tags
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  -- Canonicalize tag order and strip accidental duplicates on the item
  SELECT coalesce(array_agg(DISTINCT t ORDER BY t), '{}')
  INTO NEW.tags
  FROM unnest(NEW.tags) AS t;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_enforce_pulse_item_tags
BEFORE INSERT OR UPDATE OF tags ON public.pulse_items
FOR EACH ROW
EXECUTE FUNCTION public.enforce_pulse_item_tags_exist();

CREATE OR REPLACE FUNCTION public.prevent_in_use_tag_deletion()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.pulse_items p WHERE p.tags @> ARRAY[OLD.slug]
  ) THEN
    RAISE EXCEPTION 'Cannot delete tag_catalog slug "%" while referenced by pulse_items.', OLD.slug
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_prevent_in_use_tag_deletion
BEFORE DELETE ON public.tag_catalog
FOR EACH ROW
EXECUTE FUNCTION public.prevent_in_use_tag_deletion();

-- 5. Per-User Bookmarks (Supports up to 4 invited users independently)
CREATE TABLE public.user_bookmarks (
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_id    UUID NOT NULL REFERENCES public.pulse_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_id)
);

-- 6. Pipeline Run Audit Log
CREATE TABLE public.pipeline_runs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type      TEXT NOT NULL CHECK (job_type IN ('ingest', 'cleanup')),
  status        TEXT NOT NULL CHECK (status IN ('success', 'partial', 'error')),
  items_added   INT NOT NULL DEFAULT 0,
  items_purged  INT NOT NULL DEFAULT 0,
  error_summary TEXT,
  ran_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Indexes for Feed, Multi-Tag (@>), FTS, Lifecycle Windows, and Cleanup
CREATE INDEX idx_pulse_items_search       ON public.pulse_items USING GIN (search_vector);
CREATE INDEX idx_pulse_items_tags         ON public.pulse_items USING GIN (tags);
CREATE INDEX idx_pulse_items_cat_eff      ON public.pulse_items (category, effective_at DESC);
CREATE INDEX idx_pulse_items_effective_at ON public.pulse_items (effective_at DESC);
CREATE INDEX idx_pulse_items_published_at ON public.pulse_items (published_at DESC);
CREATE INDEX idx_user_bookmarks_item_id   ON public.user_bookmarks (item_id);

-- 8. Table-Level Least-Privilege Grants & Row Level Security (RLS)
-- PostgreSQL requires BOTH table-level GRANTs and RLS policies.
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.tag_catalog TO anon, authenticated;
GRANT SELECT ON public.pulse_items TO anon, authenticated;
GRANT INSERT ON public.pulse_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_bookmarks TO authenticated;
GRANT SELECT ON public.pipeline_runs TO authenticated;

GRANT ALL ON public.tag_catalog, public.pulse_items, public.user_bookmarks, public.pipeline_runs TO service_role;

ALTER TABLE public.tag_catalog    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pulse_items    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_runs  ENABLE ROW LEVEL SECURITY;

-- tag_catalog: readable by everyone
CREATE POLICY "tag_catalog_select_public"
  ON public.tag_catalog
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- pulse_items:
--   • Anonymous visitors only ever need items <= 60 days old (never touches user_bookmarks).
--   • Authenticated users see items <= 60 days old OR >60-day items they personally bookmarked.
CREATE POLICY "pulse_items_select_anon"
  ON public.pulse_items
  FOR SELECT
  TO anon
  USING (
    effective_at >= (now() - INTERVAL '60 days')
  );

CREATE POLICY "pulse_items_select_authenticated"
  ON public.pulse_items
  FOR SELECT
  TO authenticated
  USING (
    effective_at >= (now() - INTERVAL '60 days')
    OR EXISTS (
      SELECT 1
      FROM public.user_bookmarks ub
      WHERE ub.item_id = pulse_items.id
        AND ub.user_id = auth.uid()
    )
  );

-- Authenticated invited users can submit manual Quick-Add links attributed to themselves
CREATE POLICY "pulse_items_insert_authenticated"
  ON public.pulse_items
  FOR INSERT
  TO authenticated
  WITH CHECK (submitted_by = auth.uid());

-- user_bookmarks: strict per-user isolation
CREATE POLICY "user_bookmarks_select_own"
  ON public.user_bookmarks
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "user_bookmarks_insert_own"
  ON public.user_bookmarks
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "user_bookmarks_delete_own"
  ON public.user_bookmarks
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- pipeline_runs: authenticated users can view sync health; only service_role writes
CREATE POLICY "pipeline_runs_select_authenticated"
  ON public.pipeline_runs
  FOR SELECT
  TO authenticated
  USING (true);

-- 9. 60-Day Retention Cleanup Function
-- Purges items older than 60 days (by GREATEST(published_at, ingested_at))
-- ONLY when zero users have bookmarked the item.
CREATE OR REPLACE FUNCTION public.purge_expired_pulse_items()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.pulse_items p
  WHERE GREATEST(p.published_at, p.ingested_at) < (now() - INTERVAL '60 days')
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_bookmarks ub
      WHERE ub.item_id = p.id
    );

  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  INSERT INTO public.pipeline_runs (job_type, status, items_purged)
  VALUES ('cleanup', 'success', deleted_count);

  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_pulse_items() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_pulse_items() TO service_role;

-- Optional database-side pg_cron backup schedule (supplementing GitHub Actions cron):
-- SELECT cron.schedule('daily-pulse-purge', '15 3 * * *', $$SELECT public.purge_expired_pulse_items();$$);
