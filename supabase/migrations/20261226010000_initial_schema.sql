-- 星嶼資料庫 initial database schema
-- Apply only after reviewing the README. Never put a Supabase service-role key in the browser.

create extension if not exists pgcrypto;

create type public.blueprint_status as enum ('draft', 'public', 'private');
create type public.category_scope as enum ('blueprint', 'furniture');
create type public.furniture_currency as enum ('coins', 'footprints', 'other');

create sequence public.furniture_code_seq start 1;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  scope public.category_scope not null,
  name text not null check (char_length(btrim(name)) > 0),
  slug text not null check (char_length(btrim(slug)) > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scope, slug),
  unique (scope, name)
);

insert into public.categories (scope, name, slug, sort_order) values
  ('furniture', '座椅', 'seating', 1),
  ('furniture', '桌子', 'tables', 2),
  ('furniture', '收納', 'storage', 3),
  ('furniture', '裝飾', 'decoration', 4),
  ('furniture', '照明', 'lighting', 5),
  ('furniture', '植物', 'plants', 6),
  ('furniture', '建築材料', 'building-materials', 7),
  ('furniture', '其他', 'other', 8);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tags_name_lower_uidx on public.tags (lower(name));

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role = 'admin'),
  created_at timestamptz not null default now()
);

create table public.blueprints (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) > 0),
  author text,
  source_url text check (source_url is null or source_url ~* '^https?://'),
  blueprint_code text,
  notes text,
  category_id uuid not null references public.categories(id) on delete restrict,
  status public.blueprint_status not null default 'draft',
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.blueprint_images (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.blueprints(id) on delete cascade,
  bucket_id text not null default 'catalog-images' check (bucket_id = 'catalog-images'),
  object_path text not null unique,
  alt_text text,
  sort_order integer not null default 0,
  is_cover boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index blueprint_images_one_cover_per_blueprint
  on public.blueprint_images (blueprint_id)
  where is_cover;

create table public.blueprint_tags (
  blueprint_id uuid not null references public.blueprints(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blueprint_id, tag_id)
);

create table public.furniture (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(btrim(name)) > 0),
  category_id uuid not null references public.categories(id) on delete restrict,
  subcategory text,
  set_name text,
  acquisition_method text,
  unit_price numeric(12,2) check (unit_price is null or unit_price >= 0),
  currency public.furniture_currency not null default 'other',
  image_path text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index furniture_name_lower_uidx on public.furniture (lower(name));

-- Generate furniture codes inside a privileged trigger; clients cannot consume the sequence directly.
create or replace function private.assign_furniture_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.code := 'FUR-' || lpad(nextval('public.furniture_code_seq'::regclass)::text, 4, '0');
  return new;
end;
$$;

create trigger furniture_assign_code
before insert on public.furniture
for each row execute function private.assign_furniture_code();

revoke all on function private.assign_furniture_code() from public, anon, authenticated;

create table public.blueprint_furniture (
  blueprint_id uuid not null references public.blueprints(id) on delete cascade,
  furniture_id uuid not null references public.furniture(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (blueprint_id, furniture_id)
);

create table public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  blueprint_id uuid not null references public.blueprints(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blueprint_id)
);

create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  entity_type text not null,
  entity_id uuid,
  result text not null default 'success' check (result = 'success'),
  created_at timestamptz not null default now()
);

create index blueprints_public_created_idx
  on public.blueprints (created_at desc) where status = 'public';
create index blueprints_category_status_created_idx
  on public.blueprints (category_id, status, created_at desc);
create index blueprint_images_blueprint_sort_idx
  on public.blueprint_images (blueprint_id, sort_order);
create index blueprint_tags_tag_idx on public.blueprint_tags (tag_id, blueprint_id);
create index blueprint_furniture_furniture_idx
  on public.blueprint_furniture (furniture_id, blueprint_id);
create index favorites_user_created_idx
  on public.favorites (user_id, created_at desc);
create index admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);
create index furniture_category_active_idx
  on public.furniture (category_id, is_active);

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger categories_set_updated_at before update on public.categories
for each row execute function private.set_updated_at();
create trigger tags_set_updated_at before update on public.tags
for each row execute function private.set_updated_at();
create trigger blueprints_set_updated_at before update on public.blueprints
for each row execute function private.set_updated_at();
create trigger furniture_set_updated_at before update on public.furniture
for each row execute function private.set_updated_at();
create trigger blueprint_furniture_set_updated_at before update on public.blueprint_furniture
for each row execute function private.set_updated_at();

-- Enforce that each record points to a category from the matching category group.
create or replace function private.enforce_category_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actual_scope text;
begin
  select c.scope::text into actual_scope
  from public.categories c
  where c.id = new.category_id;

  if actual_scope is distinct from tg_argv[0] then
    raise exception 'Category must belong to the % category group', tg_argv[0]
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger blueprints_check_category_scope
before insert or update of category_id on public.blueprints
for each row execute function private.enforce_category_scope('blueprint');
create trigger furniture_check_category_scope
before insert or update of category_id on public.furniture
for each row execute function private.enforce_category_scope('furniture');

-- Category groups and generated furniture codes are immutable after creation.
create or replace function private.prevent_category_scope_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.scope is distinct from old.scope then
    raise exception 'Category scope cannot be changed after creation'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger categories_prevent_scope_change
before update of scope on public.categories
for each row execute function private.prevent_category_scope_change();

create or replace function private.prevent_furniture_code_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception 'Furniture codes are generated and cannot be changed'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger furniture_prevent_code_change
before update of code on public.furniture
for each row execute function private.prevent_furniture_code_change();

-- A blueprint cannot become public until its cover image is registered.
create or replace function private.require_blueprint_cover_before_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'public'
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and not exists (
       select 1
       from public.blueprint_images bi
       where bi.blueprint_id = new.id and bi.is_cover
     ) then
    raise exception 'A public blueprint must have a cover image'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger blueprints_require_cover_before_publish
before insert or update of status on public.blueprints
for each row execute function private.require_blueprint_cover_before_publish();

-- Admin authorization is stored in a table that clients cannot edit.
-- Admin access requires a verified second factor (JWT assurance level aal2).
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    and exists (
      select 1
      from public.user_roles ur
      where ur.user_id = (select auth.uid())
        and ur.role = 'admin'
    );
$$;

-- Storage objects are private. A signed URL can be created only for an image
-- attached to a public blueprint, or by an admin who has completed MFA.
create or replace function private.can_read_catalog_image(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select private.is_admin())
    or exists (
      select 1
      from public.blueprint_images bi
      join public.blueprints b on b.id = bi.blueprint_id
      where bi.bucket_id = 'catalog-images'
        and bi.object_path = object_name
        and b.status = 'public'
    )
    or exists (
      select 1
      from public.furniture f
      join public.blueprint_furniture bf on bf.furniture_id = f.id
      join public.blueprints b on b.id = bf.blueprint_id
      where f.image_path = object_name
        and b.status = 'public'
    );
$$;

create or replace function private.log_admin_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_id uuid;
begin
  if tg_op = 'DELETE' then
    target_id := coalesce(
      (to_jsonb(old) ->> 'id')::uuid,
      (to_jsonb(old) ->> 'blueprint_id')::uuid,
      (to_jsonb(old) ->> 'furniture_id')::uuid,
      (to_jsonb(old) ->> 'tag_id')::uuid
    );
  else
    target_id := coalesce(
      (to_jsonb(new) ->> 'id')::uuid,
      (to_jsonb(new) ->> 'blueprint_id')::uuid,
      (to_jsonb(new) ->> 'furniture_id')::uuid,
      (to_jsonb(new) ->> 'tag_id')::uuid
    );
  end if;

  insert into public.admin_audit_logs (
    actor_user_id, operation, entity_type, entity_id, result
  )
  values (
    (select auth.uid()), tg_op, tg_table_name, target_id, 'success'
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger blueprints_admin_audit after insert or update or delete on public.blueprints
for each row execute function private.log_admin_mutation();
create trigger categories_admin_audit after insert or update or delete on public.categories
for each row execute function private.log_admin_mutation();
create trigger tags_admin_audit after insert or update or delete on public.tags
for each row execute function private.log_admin_mutation();
create trigger furniture_admin_audit after insert or update or delete on public.furniture
for each row execute function private.log_admin_mutation();
create trigger blueprint_images_admin_audit after insert or update or delete on public.blueprint_images
for each row execute function private.log_admin_mutation();
create trigger blueprint_tags_admin_audit after insert or update or delete on public.blueprint_tags
for each row execute function private.log_admin_mutation();
create trigger blueprint_furniture_admin_audit after insert or update or delete on public.blueprint_furniture
for each row execute function private.log_admin_mutation();

-- Public blueprints must not remain in anyone's favorites after being hidden.
create or replace function private.remove_favorites_when_blueprint_hidden()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'public' and new.status <> 'public' then
    delete from public.favorites where blueprint_id = new.id;
  end if;
  return new;
end;
$$;

create trigger blueprints_remove_favorites_when_hidden
after update of status on public.blueprints
for each row
when (old.status is distinct from new.status)
execute function private.remove_favorites_when_blueprint_hidden();

-- Removing or moving the cover of a public blueprint first unpublishes it.
-- This prevents a public record from being left without its required cover.
create or replace function private.unpublish_when_cover_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  should_unpublish boolean := false;
begin
  if tg_op = 'DELETE' then
    should_unpublish := old.is_cover;
  else
    should_unpublish := old.is_cover
      and (new.is_cover is not true or new.blueprint_id is distinct from old.blueprint_id);
  end if;

  if should_unpublish then
    update public.blueprints
    set status = 'draft'
    where id = old.blueprint_id and status = 'public';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger blueprint_images_unpublish_if_cover_removed
before delete or update of is_cover, blueprint_id on public.blueprint_images
for each row execute function private.unpublish_when_cover_removed();

create or replace function private.is_furniture_used_by_public_blueprint(target_furniture_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.blueprint_furniture bf
    join public.blueprints b on b.id = bf.blueprint_id
    where bf.furniture_id = target_furniture_id
      and b.status = 'public'
  );
$$;

-- RLS: every application table is protected. Grants and policies are both required.
alter table public.categories enable row level security;
alter table public.tags enable row level security;
alter table public.user_roles enable row level security;
alter table public.blueprints enable row level security;
alter table public.blueprint_images enable row level security;
alter table public.blueprint_tags enable row level security;
alter table public.furniture enable row level security;
alter table public.blueprint_furniture enable row level security;
alter table public.favorites enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Remove any project-level default table grants, then grant only what each role needs.
revoke all on public.categories, public.tags, public.user_roles, public.blueprints,
  public.blueprint_images, public.blueprint_tags, public.furniture,
  public.blueprint_furniture, public.favorites, public.admin_audit_logs
  from anon, authenticated;
revoke all on sequence public.furniture_code_seq from anon, authenticated;

grant select on public.categories, public.tags, public.blueprints,
  public.blueprint_images, public.blueprint_tags, public.furniture,
  public.blueprint_furniture to anon, authenticated;

grant insert, update, delete on public.categories, public.tags,
  public.blueprints, public.blueprint_images, public.blueprint_tags,
  public.furniture, public.blueprint_furniture to authenticated;

grant select, insert, delete on public.favorites to authenticated;
grant select on public.admin_audit_logs to authenticated;

grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.can_read_catalog_image(text) to anon, authenticated;
grant execute on function private.is_furniture_used_by_public_blueprint(uuid) to anon, authenticated;
revoke all on function private.log_admin_mutation() from public, anon, authenticated;
revoke all on function private.remove_favorites_when_blueprint_hidden() from public, anon, authenticated;

create policy "Public can read categories"
on public.categories for select to anon, authenticated
using (true);
create policy "Admins manage categories"
on public.categories for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Public can read tags"
on public.tags for select to anon, authenticated
using (true);
create policy "Admins manage tags"
on public.tags for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Public blueprints and MFA admins can read"
on public.blueprints for select to anon, authenticated
using (status = 'public' or (select private.is_admin()));
create policy "MFA admins insert blueprints"
on public.blueprints for insert to authenticated
with check ((select private.is_admin()));
create policy "MFA admins update blueprints"
on public.blueprints for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));
create policy "MFA admins delete blueprints"
on public.blueprints for delete to authenticated
using ((select private.is_admin()));

create policy "Public blueprint images and MFA admins can read"
on public.blueprint_images for select to anon, authenticated
using (
  (select private.is_admin())
  or exists (
    select 1 from public.blueprints b
    where b.id = blueprint_id and b.status = 'public'
  )
);
create policy "MFA admins manage blueprint images"
on public.blueprint_images for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Public blueprint tags and MFA admins can read"
on public.blueprint_tags for select to anon, authenticated
using (
  (select private.is_admin())
  or exists (
    select 1 from public.blueprints b
    where b.id = blueprint_id and b.status = 'public'
  )
);
create policy "MFA admins manage blueprint tags"
on public.blueprint_tags for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Publicly referenced furniture and MFA admins can read"
on public.furniture for select to anon, authenticated
using (
  (select private.is_admin())
  or (select private.is_furniture_used_by_public_blueprint(id))
);
create policy "MFA admins manage furniture"
on public.furniture for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Public blueprint furniture and MFA admins can read"
on public.blueprint_furniture for select to anon, authenticated
using (
  (select private.is_admin())
  or exists (
    select 1 from public.blueprints b
    where b.id = blueprint_id and b.status = 'public'
  )
);
create policy "MFA admins manage blueprint furniture"
on public.blueprint_furniture for all to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy "Users read their own favorites"
on public.favorites for select to authenticated
using (user_id = (select auth.uid()));
create policy "Users favorite public blueprints"
on public.favorites for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.blueprints b
    where b.id = blueprint_id and b.status = 'public'
  )
);
create policy "Users remove their own favorites"
on public.favorites for delete to authenticated
using (user_id = (select auth.uid()));

create policy "MFA admins read audit logs"
on public.admin_audit_logs for select to authenticated
using ((select private.is_admin()));

-- Private image bucket. Public images are delivered using short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'catalog-images',
  'catalog-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "Read public catalog images or admin images"
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'catalog-images'
  and (select private.can_read_catalog_image(name))
);
create policy "MFA admins upload catalog images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'catalog-images'
  and (select private.is_admin())
);
create policy "MFA admins update catalog images"
on storage.objects for update to authenticated
using (
  bucket_id = 'catalog-images'
  and (select private.is_admin())
)
with check (
  bucket_id = 'catalog-images'
  and (select private.is_admin())
);
create policy "MFA admins delete catalog images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'catalog-images'
  and (select private.is_admin())
);

-- Keep public API exposure limited to the intended application operations.
