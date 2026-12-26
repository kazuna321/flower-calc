-- Structural checks for the initial schema. These do not replace role-by-role RLS tests.
begin;

select plan(62);

select ok(to_regclass('auth.users') is not null, 'Supabase Auth users table exists');
select ok(to_regclass('auth.identities') is not null, 'Supabase Auth identities table exists');
select ok(to_regclass('auth.mfa_factors') is not null, 'Supabase Auth MFA factors table exists');
select ok(exists (
  select 1 from pg_constraint
  where conrelid = 'public.favorites'::regclass
    and confrelid = 'auth.users'::regclass
    and contype = 'f'
), 'favorites retain a foreign-key relationship to Auth users');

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

select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '座椅'
), 'initial furniture category 座椅 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '桌子與櫃體'
), 'initial furniture category 桌子與櫃體 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '臥室與衛浴'
), 'initial furniture category 臥室與衛浴 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '照明'
), 'initial furniture category 照明 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '家電'
), 'initial furniture category 家電 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '裝飾擺設'
), 'initial furniture category 裝飾擺設 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '牆面與地板'
), 'initial furniture category 牆面與地板 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '植物'
), 'initial furniture category 植物 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '戶外家具'
), 'initial furniture category 戶外家具 exists');
select ok(exists (
  select 1 from public.categories
  where scope = 'furniture' and name = '其他'
), 'initial furniture category 其他 exists');

select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'subcategory'
), 'furniture preserves source subcategories');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'set_name'
), 'furniture preserves set names');
select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'acquisition_method'
), 'furniture preserves acquisition methods');

select ok(exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'furniture' and column_name = 'image_path'
    and is_nullable = 'YES'
), 'furniture image path remains optional for future use');

select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'blueprints'
    and policyname = 'Public blueprints and MFA admins can read'
), 'blueprints has its public-read policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'blueprints'
    and policyname = 'MFA admins insert blueprints'
), 'blueprints has its admin-insert policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'blueprints'
    and policyname = 'MFA admins update blueprints'
), 'blueprints has its admin-update policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'blueprints'
    and policyname = 'MFA admins delete blueprints'
), 'blueprints has its admin-delete policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'favorites'
    and policyname = 'Users read their own favorites'
), 'favorites has its owner-read policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'favorites'
    and policyname = 'Users favorite public blueprints'
), 'favorites has its public-blueprint insert policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'favorites'
    and policyname = 'Users remove their own favorites'
), 'favorites has its owner-delete policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'admin_audit_logs'
    and policyname = 'MFA admins read audit logs'
), 'audit logs are readable only through the admin policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'Read public catalog images or admin images'
), 'Storage has its restricted image-read policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'MFA admins upload catalog images'
), 'Storage has its MFA-admin upload policy');
select ok(not exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'user_roles'
), 'user_roles has no client-facing policies');
select ok(not has_table_privilege('anon', 'public.blueprints', 'INSERT'),
  'anonymous API role cannot insert blueprints');
select ok(not has_table_privilege('anon', 'public.favorites', 'SELECT'),
  'anonymous API role cannot read favorites');
select ok(not has_table_privilege('authenticated', 'public.admin_audit_logs', 'INSERT'),
  'authenticated API role cannot directly insert audit logs');

select ok(to_regprocedure('public.is_admin_account()') is not null,
  'safe admin candidate status function exists');
select ok((select prosecdef from pg_proc where oid = 'public.is_admin_account()'::regprocedure),
  'admin candidate status function is security definer');
select ok(has_function_privilege('authenticated', 'public.is_admin_account()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.is_admin_account()', 'EXECUTE'),
  'admin candidate status function is executable only by authenticated users');

select * from finish();
rollback;
