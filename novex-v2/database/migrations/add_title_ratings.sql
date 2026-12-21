-- Novex Stream 2.0: one rating per signed-in viewer per title.
create table if not exists public.title_ratings (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint title_ratings_one_per_viewer unique (title_id, user_id)
);

alter table public.title_ratings enable row level security;
revoke all on public.title_ratings from anon, authenticated;
grant select on public.title_ratings to anon, authenticated;
grant insert, update, delete on public.title_ratings to authenticated;

create policy "Anyone can read title ratings"
on public.title_ratings for select to anon, authenticated using (true);
create policy "Viewers can rate titles"
on public.title_ratings for insert to authenticated
with check ((select auth.uid()) = user_id);
create policy "Viewers can update their own rating"
on public.title_ratings for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy "Viewers can delete their own rating"
on public.title_ratings for delete to authenticated
using ((select auth.uid()) = user_id);

create trigger set_title_ratings_updated_at
before update on public.title_ratings
for each row execute function private.set_updated_at();

create or replace view public.title_rating_summary
with (security_invoker = true)
as
select title_id, round(avg(rating)::numeric, 2) as average_rating, count(*)::bigint as rating_count
from public.title_ratings
group by title_id;
grant select on public.title_rating_summary to anon, authenticated;
