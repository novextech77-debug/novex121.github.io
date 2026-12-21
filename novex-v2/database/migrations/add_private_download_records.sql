-- Private download-link audit trail.
-- Actual MP4 completion cannot be reliably observed by the browser.
create table if not exists public.download_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title_id uuid not null references public.titles(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete set null,
  title_snapshot text not null,
  file_name text not null,
  status text not null default 'link_issued'
    check (status in ('link_issued','preparation_failed')),
  country_code text,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists download_records_user_issued_idx
  on public.download_records(user_id, issued_at desc);
create index if not exists download_records_title_issued_idx
  on public.download_records(title_id, issued_at desc);
alter table public.download_records enable row level security;
revoke all on table public.download_records from anon, authenticated;
grant all on table public.download_records to service_role;
