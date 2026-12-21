-- TMDB uses season_number = 0 for specials. Keep positive episode numbering,
-- but allow season zero so imported specials can be represented.
alter table public.seasons drop constraint if exists seasons_season_number_check;
alter table public.seasons add constraint seasons_season_number_check check (season_number >= 0);
