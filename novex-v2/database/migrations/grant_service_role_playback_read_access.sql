-- The server-side analytics Worker uses the Supabase secret key.
-- Grant only the read access needed for title/episode duration and ownership checks.
GRANT SELECT ON TABLE public.titles, public.episodes, public.seasons, public.video_assets, public.content_licenses TO service_role;
