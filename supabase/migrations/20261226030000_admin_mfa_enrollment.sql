-- Expose only a boolean admin-candidate check so the UI can guide admins through MFA enrollment.
-- This does not grant access to user_roles or private catalog data.
create or replace function public.is_admin_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function public.is_admin_account() from public, anon, authenticated;
grant execute on function public.is_admin_account() to authenticated;
