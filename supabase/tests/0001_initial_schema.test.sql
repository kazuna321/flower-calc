-- Structural checks for the initial schema. These do not replace role-by-role RLS tests.
begin;

select plan(27);

select ok(to_regclass('public.categories') is not null, 'categories table exists');
select ok(to_regclass('public.tags') is not null, 'tags table exists');
select ok(to_regclass('public.user_roles') is not null, 'user_roles table exists');
select ok(to_regclass('public.blueprints') is not null, 'blueprints table exists');
select ok(to_regclass('public.blueprint_images') is not null, 'blueprint_images table exists');
select ok(to_regclass('public.blueprint_tags') is not null, 'blueprint_tags table exists');
select ok(to_regclass('public.furniture') is not null, 'furniture table exists');
select ok(to_regclass('public.blueprint_furniture') is not null, 'blueprint_furniture table exists');
select ok(to_regclass('public.favorites') is not null, 'favorites table exists');
select ok(to_regclass('public.admin_audit_logs') is not null, 'admin_audit_logs table exists');

select ok((select relrowsecurity from pg_class where oid = 'public.categories'::regclass), 'categories has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.tags'::regclass), 'tags has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.user_roles'::regclass), 'user_roles has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.blueprints'::regclass), 'blueprints has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.blueprint_images'::regclass), 'blueprint_images has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.blueprint_tags'::regclass), 'blueprint_tags has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.furniture'::regclass), 'furniture has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.blueprint_furniture'::regclass), 'blueprint_furniture has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.favorites'::regclass), 'favorites has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.admin_audit_logs'::regclass), 'admin_audit_logs has RLS enabled');

select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'blueprints' and column_name = 'blueprint_code'
), 'blueprints stores the optional blueprint code');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'unit_price'
), 'furniture stores nullable unit prices');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'currency'
), 'furniture stores currency separately');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'favorites' and column_name = 'user_id'
), 'favorites are linked to Auth users');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'admin_audit_logs' and column_name = 'operation'
), 'admin audit logs record operations');

select ok(to_regclass('public.blueprint_images_one_cover_per_blueprint') is not null,
  'only one cover image is allowed per blueprint');
select ok(to_regclass('public.projects') is null, 'the cancelled projects feature is absent');

select * from finish();
rollback;
