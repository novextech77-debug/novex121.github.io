-- TMDB metadata support for Novex Stream 2.0.
-- TMDB metadata is discovery/catalogue metadata only; it does not grant streaming rights.
alter table public.titles
  add column if not exists tmdb_id bigint,
  add column if not exists tmdb_media_type text,
  add column if not exists tmdb_poster_path text,
  add column if not exists tmdb_backdrop_path text,
  add column if not exists tmdb_vote_average numeric(4,2);

create unique index if not exists titles_tmdb_source_unique
  on public.titles (tmdb_id, tmdb_media_type)
  where tmdb_id is not null and tmdb_media_type is not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'titles_tmdb_media_type_check'
      and conrelid = 'public.titles'::regclass
  ) then
    alter table public.titles
      add constraint titles_tmdb_media_type_check
      check (tmdb_media_type is null or tmdb_media_type in ('movie','tv'));
  end if;
end $$;
