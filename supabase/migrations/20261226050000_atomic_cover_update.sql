-- Replace a blueprint cover within one transaction without briefly unpublishing it.
-- This prevents normal cover changes from deleting users' favorites.
create or replace function private.unpublish_when_cover_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  should_unpublish boolean := false;
begin
  if coalesce(current_setting('app.skip_cover_unpublish', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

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

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.admin_set_blueprint_cover(
  target_blueprint_id uuid,
  target_image_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  previous_skip text;
begin
  if not (select private.is_admin()) then
    raise exception 'MFA administrator access required' using errcode = '42501';
  end if;

  select status::text into current_status
  from public.blueprints
  where id = target_blueprint_id
  for update;

  if not found then
    raise exception 'Blueprint not found' using errcode = 'P0002';
  end if;

  if target_image_id is not null and not exists (
    select 1 from public.blueprint_images
    where id = target_image_id and blueprint_id = target_blueprint_id
  ) then
    raise exception 'Cover image must belong to the target blueprint' using errcode = '23514';
  end if;

  if target_image_id is null and current_status = 'public' then
    -- Removing the last cover from a public blueprint must never leave it public.
    -- Demote it first; the status trigger also removes public favorites.
    update public.blueprints
    set status = 'draft'
    where id = target_blueprint_id;
  end if;

  previous_skip := current_setting('app.skip_cover_unpublish', true);
  perform set_config('app.skip_cover_unpublish', 'on', true);

  update public.blueprint_images
  set is_cover = false
  where blueprint_id = target_blueprint_id and is_cover;

  if target_image_id is not null then
    update public.blueprint_images
    set is_cover = true
    where id = target_image_id and blueprint_id = target_blueprint_id;
  end if;

  perform set_config('app.skip_cover_unpublish', coalesce(previous_skip, ''), true);
end;
$$;

revoke all on function public.admin_set_blueprint_cover(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_set_blueprint_cover(uuid, uuid) to authenticated;
