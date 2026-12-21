-- Add supporting indexes for foreign-key columns identified by Supabase performance advisors.
-- These indexes improve joins and parent-row delete/update checks as the catalogue grows.
create index if not exists content_licenses_title_id_idx on public.content_licenses(title_id);
create index if not exists content_licenses_verified_by_idx on public.content_licenses(verified_by);
create index if not exists content_reviews_video_asset_id_idx on public.content_reviews(video_asset_id);
create index if not exists favorites_title_id_idx on public.favorites(title_id);
create index if not exists limited_time_free_offers_created_by_idx on public.limited_time_free_offers(created_by);
create index if not exists novex_audit_logs_actor_id_idx on public.novex_audit_logs(actor_id);
create index if not exists novex_team_invitations_invited_by_idx on public.novex_team_invitations(invited_by);
create index if not exists novex_team_members_invited_by_idx on public.novex_team_members(invited_by);
create index if not exists novex_upload_jobs_requested_by_idx on public.novex_upload_jobs(requested_by);
create index if not exists novex_upload_jobs_video_asset_id_idx on public.novex_upload_jobs(video_asset_id);
create index if not exists title_genres_genre_id_idx on public.title_genres(genre_id);
create index if not exists title_ratings_user_id_idx on public.title_ratings(user_id);
create index if not exists user_devices_user_id_idx on public.user_devices(user_id);
create index if not exists video_assets_created_by_idx on public.video_assets(created_by);
create index if not exists video_processing_events_video_asset_id_idx on public.video_processing_events(video_asset_id);
create index if not exists watch_progress_episode_id_idx on public.watch_progress(episode_id);
create index if not exists watch_progress_title_id_idx on public.watch_progress(title_id);
create index if not exists watchlists_title_id_idx on public.watchlists(title_id);
