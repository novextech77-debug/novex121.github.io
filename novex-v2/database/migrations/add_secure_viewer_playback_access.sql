-- Secure viewer playback access for Novex Stream 2.0.
-- The private SECURITY DEFINER function exposes only a boolean rights check.
-- Its public RPC wrapper is SECURITY INVOKER and cannot reveal license records.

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
        AND cl.territory_codes @> ARRAY['ZM']::text[]
        AND (cl.starts_at IS NULL OR cl.starts_at <= (now() AT TIME ZONE 'Africa/Lusaka')::date)
        AND (cl.ends_at IS NULL OR cl.ends_at >= (now() AT TIME ZONE 'Africa/Lusaka')::date)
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

-- Viewers may discover only ready primary assets attached to published titles.
-- Stream video IDs are not playback credentials; signed tokens are issued by the media Worker.
GRANT SELECT ON public.video_assets TO authenticated;

DROP POLICY IF EXISTS "Viewers can read ready assets for published titles" ON public.video_assets;
CREATE POLICY "Viewers can read ready assets for published titles"
ON public.video_assets
FOR SELECT
TO authenticated
USING (
  processing_status = 'ready'
  AND is_primary = true
  AND EXISTS (
    SELECT 1
    FROM public.titles AS t
    WHERE t.id = video_assets.title_id
      AND t.status = 'published'
  )
);
