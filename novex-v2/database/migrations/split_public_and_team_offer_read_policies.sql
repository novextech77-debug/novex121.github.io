-- Avoid requiring authenticated-only helper execution for anonymous catalogue reads.
drop policy if exists "View active limited time free offers" on public.limited_time_free_offers;
create policy "Public can view active limited time free offers"
on public.limited_time_free_offers for select to anon
using (enabled = true and starts_at <= now() and ends_at > now());
create policy "Authenticated users and content team can view active offers"
on public.limited_time_free_offers for select to authenticated
using (
  (enabled = true and starts_at <= now() and ends_at > now())
  or private.has_novex_team_role(array['content_manager'::text, 'admin'::text, 'super_admin'::text])
);
