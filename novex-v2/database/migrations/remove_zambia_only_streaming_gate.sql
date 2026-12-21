-- Remove the Zambia-only territory gate. Novex accepts creator-declared distribution rights
-- and optional territory/date limits; an active admin-reviewed declaration is required.
CREATE OR REPLACE FUNCTION private.novex_viewer_can_stream_title(p_title_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.content_licenses AS cl
      WHERE cl.title_id = p_title_id
        AND cl.status = 'verified'
        AND cl.streaming_allowed = true
        AND (cl.starts_at IS NULL OR cl.starts_at <= CURRENT_DATE)
        AND (cl.ends_at IS NULL OR cl.ends_at >= CURRENT_DATE)
    );
$$;

REVOKE ALL ON FUNCTION private.novex_viewer_can_stream_title(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.novex_viewer_can_stream_title(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.novex_viewer_can_stream_title(p_title_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public, private, auth
AS $$
  SELECT private.novex_viewer_can_stream_title(p_title_id);
$$;

REVOKE ALL ON FUNCTION public.novex_viewer_can_stream_title(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.novex_viewer_can_stream_title(uuid) TO authenticated;
