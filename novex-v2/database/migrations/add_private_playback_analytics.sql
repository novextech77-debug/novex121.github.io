-- Private playback analytics. Browser roles receive no table privileges.
create table if not exists public.playback_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title_id uuid not null references public.titles(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete set null,
  client_session_key uuid not null,
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz,
  watched_seconds integer not null default 0 check (watched_seconds >= 0),
  last_sequence_no integer not null default 0 check (last_sequence_no >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint playback_sessions_user_client_key unique(user_id, client_session_key)
);
create index if not exists playback_sessions_started_at_idx on public.playback_sessions(started_at desc);
create index if not exists playback_sessions_title_started_idx on public.playback_sessions(title_id, started_at desc);
create index if not exists playback_sessions_episode_started_idx on public.playback_sessions(episode_id, started_at desc);
create index if not exists playback_sessions_user_started_idx on public.playback_sessions(user_id, started_at desc);
alter table public.playback_sessions enable row level security;
revoke all on public.playback_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.playback_sessions to service_role;
create policy "No direct viewer or browser access to playback analytics" on public.playback_sessions for all to anon, authenticated using (false) with check (false);
