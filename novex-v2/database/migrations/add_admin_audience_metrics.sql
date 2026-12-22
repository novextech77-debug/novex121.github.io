-- Admin-only audience counts for Novex Studio.
-- Keep privileged Auth-user counting inside the non-exposed private schema.
-- The public RPC is SECURITY INVOKER and delegates to the guarded private function.
-- Active viewers are distinct accounts with a playback heartbeat in the last 45 seconds.

create or replace function private.get_admin_audience_metrics()
returns table(total_accounts bigint, active_viewers bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_novex_team_role(array['content_manager']::text[]) then
    raise exception 'Not authorized to view audience metrics' using errcode = '42501';
  end if;

  return query
  select
    (select count(*)::bigint from auth.users) as total_accounts,
    (select count(distinct ps.user_id)::bigint
       from public.playback_sessions ps
      where ps.last_heartbeat_at >= now() - interval '45 seconds'
        and ps.completed_at is null) as active_viewers;
end;
$$;

revoke all on function private.get_admin_audience_metrics() from public;
revoke all on function private.get_admin_audience_metrics() from anon;
grant execute on function private.get_admin_audience_metrics() to authenticated;

create or replace function public.get_admin_audience_metrics()
returns table(total_accounts bigint, active_viewers bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_admin_audience_metrics();
$$;

revoke all on function public.get_admin_audience_metrics() from public;
revoke all on function public.get_admin_audience_metrics() from anon;
grant execute on function public.get_admin_audience_metrics() to authenticated;
