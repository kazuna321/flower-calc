-- Align the furniture catalogue categories with the ten top-level groups used by the source catalogue.
-- Preserve the existing broad categories by merging the old storage category into tables & cabinets.

do $$
declare
  tables_category_id uuid;
  storage_category_id uuid;
begin
  select id into tables_category_id
  from public.categories
  where scope = 'furniture' and slug = 'tables';

  select id into storage_category_id
  from public.categories
  where scope = 'furniture' and slug = 'storage';

  if tables_category_id is not null and storage_category_id is not null then
    update public.furniture
    set category_id = tables_category_id
    where category_id = storage_category_id;

    delete from public.categories
    where id = storage_category_id;
  end if;
end;
$$;

update public.categories
set name = '桌子與櫃體', slug = 'tables-cabinets', sort_order = 2
where scope = 'furniture' and slug = 'tables';

update public.categories
set name = '裝飾擺設', slug = 'decorative-objects', sort_order = 6
where scope = 'furniture' and slug = 'decoration';

update public.categories
set name = '牆面與地板', slug = 'wall-flooring', sort_order = 7
where scope = 'furniture' and slug = 'building-materials';

update public.categories
set name = '座椅', sort_order = 1
where scope = 'furniture' and slug = 'seating';

update public.categories
set name = '照明', sort_order = 4
where scope = 'furniture' and slug = 'lighting';

update public.categories
set name = '植物', sort_order = 8
where scope = 'furniture' and slug = 'plants';

update public.categories
set name = '其他', sort_order = 10
where scope = 'furniture' and slug = 'other';

insert into public.categories (scope, name, slug, sort_order)
values
  ('furniture', '臥室與衛浴', 'bedroom-bathroom', 3),
  ('furniture', '家電', 'appliances', 5),
  ('furniture', '戶外家具', 'outdoor', 9)
on conflict (scope, slug) do update
set name = excluded.name,
    sort_order = excluded.sort_order,
    is_active = true;
