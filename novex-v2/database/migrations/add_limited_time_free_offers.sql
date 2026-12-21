create table if not exists public.limited_time_free_offers (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null unique references public.titles(id) on delete cascade,
  label text not null default 'Limited-Time Free',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint limited_time_free_offers_valid_window check (ends_at > starts_at),
  constraint limited_time_free_offers_label_length check (char_length(btrim(label)) between 3 and 60)
);
create index if not exists limited_time_free_offers_active_window_idx on public.limited_time_free_offers (starts_at, ends_at) where enabled = true;
create index if not exists limited_time_free_offers_title_id_idx on public.limited_time_free_offers (title_id);
alter table public.limited_time_free_offers enable row level security;
revoke all on public.limited_time_free_offers from public, anon, authenticated;
grant select on public.limited_time_free_offers to anon, authenticated;
grant insert, update, delete on public.limited_time_free_offers to authenticated;
drop policy if exists "View active limited time free offers" on public.limited_time_free_offers;
create policy "View active limited time free offers" on public.limited_time_free_offers for select to anon, authenticated using ((enabled = true and starts_at <= now() and ends_at > now()) or (select private.has_novex_team_role(array['content_manager','admin','super_admin'])));
drop policy if exists "Content team can create limited time free offers" on public.limited_time_free_offers;
create policy "Content team can create limited time free offers" on public.limited_time_free_offers for insert to authenticated with check ((select private.has_novex_team_role(array['content_manager','admin','super_admin'])) and created_by = (select auth.uid()));
drop policy if exists "Content team can update limited time free offers" on public.limited_time_free_offers;
create policy "Content team can update limited time free offers" on public.limited_time_free_offers for update to authenticated using ((select private.has_novex_team_role(array['content_manager','admin','super_admin']))) with check ((select private.has_novex_team_role(array['content_manager','admin','super_admin'])));
drop policy if exists "Content team can delete limited time free offers" on public.limited_time_free_offers;
create policy "Content team can delete limited time free offers" on public.limited_time_free_offers for delete to authenticated using ((select private.has_novex_team_role(array['content_manager','admin','super_admin'])));
drop trigger if exists set_limited_time_free_offers_updated_at on public.limited_time_free_offers;
create trigger set_limited_time_free_offers_updated_at before update on public.limited_time_free_offers for each row execute function private.set_updated_at();
