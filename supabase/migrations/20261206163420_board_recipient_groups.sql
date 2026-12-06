begin;

create or replace function public.get_board_family_members(p_family_id uuid)
returns table (member_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select fm.id,
    coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(initcap(regexp_replace(split_part(u.email, '@', 1), '[._+-]+', ' ', 'g')), ''),
      'Člen domácnosti'
    )
  from public.family_members fm
  join auth.users u on u.id = fm.user_id
  left join public.profiles p on p.user_id = fm.user_id
  where fm.family_id = p_family_id
    and fm.status = 'active'
    and private.has_family_permission(p_family_id, 'dashboard', 'read')
$$;

revoke all on function public.get_board_family_members(uuid) from public, anon;
grant execute on function public.get_board_family_members(uuid) to authenticated;

create or replace function public.get_board_family_groups(p_family_id uuid)
returns table (group_id uuid, group_name text, member_ids uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select pg.id, pg.name, array_agg(fm.id order by fm.joined_at, fm.id)
  from public.permission_groups pg
  join public.member_permission_groups mpg on mpg.family_id = pg.family_id and mpg.group_id = pg.id
  join public.family_members fm on fm.family_id = mpg.family_id and fm.id = mpg.member_id and fm.status = 'active'
  where pg.family_id = p_family_id
    and private.has_family_permission(p_family_id, 'dashboard', 'read')
  group by pg.id, pg.name
  order by pg.name
$$;

revoke all on function public.get_board_family_groups(uuid) from public, anon;
grant execute on function public.get_board_family_groups(uuid) to authenticated;

commit;

