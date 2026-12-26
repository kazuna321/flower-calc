-- Structural checks for the initial schema. These do not replace role-by-role RLS tests.
begin;

select plan(45);









































































select ok(to_regclass('public.furniture') is null, 'furniture table is absent');
select ok(to_regclass('public.blueprint_furniture') is null, 'blueprint_furniture table is absent');
select ok(not exists (select 1 from public.categories where scope::text = 'furniture'), 'furniture categories are absent');

select * from finish();
rollback;
