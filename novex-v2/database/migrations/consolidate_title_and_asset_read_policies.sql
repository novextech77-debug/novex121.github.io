-- Consolidate duplicate SELECT policies without broadening public access.
-- Anonymous visitors see published titles only. Authenticated users can also
-- see drafts when they are authorized Novex content-team members.
drop policy if exists "Content team can view all titles" on public.titles;
drop policy if exists "Anyone can view published titles" on public.titles;
create policy "Public can view published titles"
on public.titles for select to anon
using (status = 'published'::public.title_status);
create policy "Authenticated viewers and content team can view titles"
on public.titles for select to authenticated
using (
  status = 'published'::public.title_status
  or private.has_novex_team_role(array['content_manager'::text, 'reviewer'::text])
);

-- Keep one SELECT policy for authenticated video viewers and content staff.
drop policy if exists "Content team and reviewers can view video assets" on public.video_assets;
drop policy if exists "Viewers can read ready assets for published titles" on public.video_assets;
create policy "Viewers and content team can view video assets"
on public.video_assets for select to authenticated
using (
  (
    processing_status = 'ready'
    and is_primary = true
    and exists (
      select 1 from public.titles t
      where t.id = video_assets.title_id
        and t.status = 'published'::public.title_status
    )
  )
  or private.has_novex_team_role(array['content_manager'::text, 'reviewer'::text])
);
