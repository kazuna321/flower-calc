-- Behavioral row-level security checks using simulated Supabase JWT claims.
-- These tests run inside a transaction and roll back all fixtures.
begin;

select plan(29);

insert into auth.users (
  id, aud, role, email, encrypted_password,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous
) values
  ('00000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'rls-user@example.invalid', '', '{}'::jsonb, '{}'::jsonb, now(), now(), false),
  ('00000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'rls-other@example.invalid', '', '{}'::jsonb, '{}'::jsonb, now(), now(), false),
  ('00000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'rls-admin@example.invalid', '', '{}'::jsonb, '{}'::jsonb, now(), now(), false),
  ('00000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'rls-anonymous@example.invalid', '', '{}'::jsonb, '{}'::jsonb, now(), now(), true);

insert into public.user_roles (user_id, role)
values ('00000000-0000-4000-8000-000000000003', 'admin');

insert into public.categories (id, scope, name, slug)
values ('10000000-0000-4000-8000-000000000001', 'blueprint', 'RLS 測試分類', 'rls-test-category');

insert into public.tags (id, name)
values ('30000000-0000-4000-8000-000000000001', 'RLS 測試標籤');

insert into public.blueprints (id, title, category_id, status)
values
  ('20000000-0000-4000-8000-000000000001', 'RLS public blueprint', '10000000-0000-4000-8000-000000000001', 'draft'),
  ('20000000-0000-4000-8000-000000000002', 'RLS private blueprint', '10000000-0000-4000-8000-000000000001', 'private'),
  ('20000000-0000-4000-8000-000000000003', 'RLS draft blueprint', '10000000-0000-4000-8000-000000000001', 'draft');

insert into public.blueprint_images (blueprint_id, object_path, is_cover)
values
  ('20000000-0000-4000-8000-000000000001', 'rls-test/public-cover.webp', true),
  ('20000000-0000-4000-8000-000000000002', 'rls-test/private-cover.webp', true),
  ('20000000-0000-4000-8000-000000000003', 'rls-test/draft-image.webp', false);

insert into storage.objects (bucket_id, name)
values
  ('catalog-images', 'rls-test/public-cover.webp'),
  ('catalog-images', 'rls-test/private-cover.webp'),
  ('catalog-images', 'rls-test/draft-image.webp');

update public.blueprints
set status = 'public'
where id = '20000000-0000-4000-8000-000000000001';

insert into public.favorites (user_id, blueprint_id)
values
  ('00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001');

insert into public.blueprint_tags (blueprint_id, tag_id)
values ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001');

-- Anonymous visitors can read public catalogue data and public images, but not private or draft data.
set local role anon;
select is((select count(*)::integer from public.blueprints), 1, 'anon sees only public blueprints');
select is((select count(*)::integer from public.categories where slug = 'rls-test-category'), 1, 'anon can read categories');
select is((select count(*)::integer from public.blueprint_images), 1, 'anon can read image metadata only for public blueprints');
select is((select count(*)::integer from storage.objects where bucket_id = 'catalog-images'), 1, 'anon can read only public blueprint images');
reset role;

-- An anonymous Auth session is still an authenticated user and can manage only its own favorites.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1","is_anonymous":true}', true);
set local role authenticated;
insert into public.favorites (user_id, blueprint_id)
values ('00000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001');
select is((select count(*)::integer from public.favorites), 1, 'anonymous Auth user can favorite a public blueprint');
reset role;

-- A normal signed-in user can see public blueprints and only their own favorites.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
select is((select count(*)::integer from public.blueprints), 1, 'normal user sees only public blueprints');
select is((select count(*)::integer from public.favorites), 1, 'normal user sees only their own favorites');
select is((select count(*)::integer from public.admin_audit_logs), 0, 'normal user cannot read admin audit logs');
select is((select count(*)::integer from storage.objects where bucket_id = 'catalog-images'), 1, 'normal user can read only public blueprint images');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalog-images', 'rls-test/normal-user-upload.webp') $$,
  '42501', null, 'normal user cannot upload catalog images'
);
reset role;

-- An admin without a completed second factor must not receive admin access.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
select is((select count(*)::integer from public.blueprints), 1, 'admin at aal1 sees only public blueprints');
select is((select count(*)::integer from public.admin_audit_logs), 0, 'admin at aal1 cannot read audit logs');
select is((select count(*)::integer from storage.objects where bucket_id = 'catalog-images'), 1, 'admin at aal1 cannot read private blueprint images');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalog-images', 'rls-test/admin-aal1-upload.webp') $$,
  '42501', null, 'admin at aal1 cannot upload catalog images'
);
reset role;

-- The same admin receives private data and audit access only at aal2.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select is((select count(*)::integer from public.blueprints), 3, 'admin at aal2 can read public, private, and draft blueprints');
select ok((select count(*)::integer from public.admin_audit_logs) > 0, 'admin at aal2 can read audit logs');
select is((select count(*)::integer from storage.objects where bucket_id = 'catalog-images'), 3, 'admin at aal2 can read public, private, and draft blueprint images');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('catalog-images', 'rls-test/admin-aal2-upload.webp') $$,
  'admin at aal2 can upload catalog images'
);
insert into public.blueprint_images (blueprint_id, object_path, is_cover)
values ('20000000-0000-4000-8000-000000000001', 'rls-test/public-cover-replacement.webp', false);
select lives_ok(
  'select public.admin_set_blueprint_cover(''20000000-0000-4000-8000-000000000001'', (select id from public.blueprint_images where object_path = ''rls-test/public-cover-replacement.webp''))',
  'MFA admin can replace a public blueprint cover atomically'
);
select is((select status::text from public.blueprints where id = '20000000-0000-4000-8000-000000000001'),
  'public', 'replacing a cover does not unpublish the blueprint');
reset role;
select is((select count(*)::integer from public.favorites where blueprint_id = '20000000-0000-4000-8000-000000000001'),
  3, 'replacing a cover preserves existing favorites');
set local role authenticated;
select ok(not has_function_privilege('anon', 'public.admin_set_blueprint_cover(uuid,uuid)', 'EXECUTE'),
  'anonymous role cannot execute the cover-management function');
delete from public.tags where id = '30000000-0000-4000-8000-000000000001';
select is((select count(*)::integer from public.blueprint_tags where tag_id = '30000000-0000-4000-8000-000000000001'), 0, 'deleting a tag removes its blueprint links only');
update public.blueprints set status = 'private'
where id = '20000000-0000-4000-8000-000000000001';
select is((select count(*)::integer from public.favorites where blueprint_id = '20000000-0000-4000-8000-000000000001'), 0, 'hiding a public blueprint removes its favorites');
reset role;
update public.blueprints set status = 'public'
where id = '20000000-0000-4000-8000-000000000001';
insert into public.favorites (user_id, blueprint_id)
values
  ('00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok(
  'select public.admin_set_blueprint_cover(''20000000-0000-4000-8000-000000000001'', null)',
  'MFA admin can remove the last cover from a public blueprint safely'
);
reset role;
select is((select status::text from public.blueprints where id = '20000000-0000-4000-8000-000000000001'),
  'draft', 'removing the last cover automatically demotes a public blueprint to draft');
select is((select count(*)::integer from public.favorites where blueprint_id = '20000000-0000-4000-8000-000000000001'),
  0, 'demoting a blueprint without a cover removes its public favorites');
set local role authenticated;
reset role;

select ok(not has_table_privilege('authenticated', 'public.user_roles', 'SELECT'), 'authenticated clients cannot read user_roles directly');
select ok(not has_table_privilege('anon', 'public.favorites', 'SELECT'), 'anonymous API role cannot read favorites');

select * from finish();
rollback;
