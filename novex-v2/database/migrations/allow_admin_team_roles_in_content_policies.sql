-- Treat active Novex admin and super-admin team memberships as full content-team access.
-- This keeps the RLS helper aligned with the admin dashboard's accepted team roles.
create or replace function private.has_novex_team_role(required_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_novex_admin()
    or exists (
      select 1
      from public.novex_team_members tm
      where tm.user_id = (select auth.uid())
        and tm.is_active
        and tm.role in ('admin', 'super_admin')
    )
    or exists (
      select 1
      from public.novex_team_members tm
      where tm.user_id = (select auth.uid())
        and tm.is_active
        and tm.role = any(required_roles)
    );
$function$;

drop policy if exists "Admins can delete titles" on public.titles;
create policy "Admins can delete titles"
on public.titles for delete to authenticated
using (private.has_novex_team_role(array['admin'::text, 'super_admin'::text]));
