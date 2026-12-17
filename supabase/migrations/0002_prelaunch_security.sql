-- Supabase projects can have broad default table grants. GRANT alone is additive.
REVOKE ALL ON public.tag_catalog, public.pulse_items, public.user_bookmarks,
  public.pipeline_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.tag_catalog, public.pulse_items TO anon, authenticated;
GRANT INSERT (title, summary_bullets, source_url, canonical_url, source_name,
  category, tags, submitted_by) ON public.pulse_items TO authenticated;
GRANT SELECT, DELETE ON public.user_bookmarks TO authenticated;
GRANT INSERT (user_id, item_id) ON public.user_bookmarks TO authenticated;
GRANT SELECT (ran_at, job_type, status) ON public.pipeline_runs TO authenticated;

-- An expired item's UUID can have been public in the past. Knowing it cannot
-- authorize a new bookmark after it leaves the public window.
ALTER POLICY user_bookmarks_insert_own ON public.user_bookmarks
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.pulse_items p
      WHERE p.id = user_bookmarks.item_id
        AND p.effective_at >= now() - INTERVAL '60 days'
    )
  );

-- Validate new URLs without breaking retention updates on legacy rows.
CREATE FUNCTION public.enforce_pulse_item_web_urls()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.source_url !~* '^https?://[^[:space:]]+$'
      OR NEW.canonical_url !~* '^https?://[^[:space:]]+$' THEN
    RAISE EXCEPTION 'Source and canonical URLs must use HTTP or HTTPS.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_pulse_item_web_urls
  BEFORE INSERT OR UPDATE OF source_url, canonical_url ON public.pulse_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_pulse_item_web_urls();
REVOKE EXECUTE ON FUNCTION public.enforce_pulse_item_web_urls() FROM PUBLIC, anon, authenticated;

-- All relations in trigger bodies are schema-qualified.
ALTER FUNCTION public.enforce_pulse_item_tags_exist() SET search_path = '';
-- Catalog maintenance is infrequent and service-only. Serialize the reference
-- check against item writes, including for a rename of an existing slug.
CREATE OR REPLACE FUNCTION public.prevent_in_use_tag_deletion()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  LOCK TABLE public.pulse_items IN SHARE MODE;
  IF EXISTS (SELECT FROM public.pulse_items WHERE tags @> ARRAY[OLD.slug]) THEN
    RAISE EXCEPTION 'Cannot remove a referenced catalog slug.' USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF TG_OP = 'UPDATE' THEN RETURN NEW; END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER trg_prevent_in_use_tag_rename
  BEFORE UPDATE OF slug ON public.tag_catalog
  FOR EACH ROW WHEN (OLD.slug IS DISTINCT FROM NEW.slug)
  EXECUTE FUNCTION public.prevent_in_use_tag_deletion();
ALTER FUNCTION public.immutable_array_to_string(text[], text) SET search_path = '';
REVOKE EXECUTE ON FUNCTION public.enforce_pulse_item_tags_exist(),
  public.prevent_in_use_tag_deletion() FROM PUBLIC, anon, authenticated;

-- After cleanup a unique-key conflict on a known URL must not reveal that
-- somebody retained an otherwise invisible item. Keep its saved version intact.
ALTER TABLE public.pulse_items
  DROP CONSTRAINT pulse_items_canonical_url_key,
  ADD COLUMN dedup_released_at timestamptz,
  ADD UNIQUE NULLS NOT DISTINCT (canonical_url, dedup_released_at);

UPDATE public.pulse_items SET dedup_released_at = now()
WHERE effective_at < now() - interval '60 days';

CREATE OR REPLACE FUNCTION public.purge_expired_pulse_items()
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.pulse_items p
    WHERE p.effective_at < now() - interval '60 days'
      AND NOT EXISTS (SELECT FROM public.user_bookmarks b WHERE b.item_id = p.id);
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  UPDATE public.pulse_items SET dedup_released_at = now()
    WHERE effective_at < now() - interval '60 days' AND dedup_released_at IS NULL;
  INSERT INTO public.pipeline_runs (job_type, status, items_purged)
    VALUES ('cleanup', 'success', deleted_count);
  RETURN deleted_count;
END;
$$;

-- Reserve the manual sync window before contacting any upstream. One row
-- serializes concurrent requests across Vercel instances.
CREATE TABLE public.manual_sync_cooldown (
  singleton boolean PRIMARY KEY CHECK (singleton),
  claimed_at timestamptz NOT NULL
);
ALTER TABLE public.manual_sync_cooldown ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.manual_sync_cooldown FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.manual_sync_cooldown TO service_role;

CREATE FUNCTION public.claim_manual_sync()
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT FROM public.pipeline_runs WHERE job_type = 'ingest'
      AND status IN ('success', 'partial') AND ran_at >= now() - interval '2 minutes') THEN
    RETURN false;
  END IF;
  INSERT INTO public.manual_sync_cooldown AS c VALUES (true, now())
    ON CONFLICT (singleton) DO UPDATE SET claimed_at = EXCLUDED.claimed_at
    WHERE c.claimed_at < now() - interval '2 minutes';
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_manual_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_manual_sync() TO service_role;

-- PostgREST receives the bounded scout batch in a JSON body. Long article
-- URLs cannot exhaust proxy request-line limits or change a filter expression.
CREATE FUNCTION public.existing_ingestion_urls(urls text[])
RETURNS TABLE(canonical_url text) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT p.canonical_url FROM public.pulse_items p
  WHERE p.dedup_released_at IS NULL AND p.canonical_url = ANY(urls)
$$;
REVOKE EXECUTE ON FUNCTION public.existing_ingestion_urls(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.existing_ingestion_urls(text[]) TO service_role;
