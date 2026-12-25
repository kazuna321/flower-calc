-- Verify the browser-facing admin status RPC does not expose user_roles.
begin;

select plan(3);

select ok(
  to_regprocedure('public.is_current_user_admin()') is not null,
  'admin status RPC exists'
);
select ok(
  has_function_privilege('authenticated', 'public.is_current_user_admin()', 'EXECUTE'),
  'authenticated users can call the narrow admin status RPC'
);
select ok(
  not has_table_privilege('authenticated', 'public.user_roles', 'SELECT'),
  'authenticated users cannot read the user_roles table directly'
);

select * from finish();
rollback;
