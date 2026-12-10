begin;
create or replace function public.get_board_family_identities(p_family_id uuid)
returns table (member_id uuid, user_id uuid, display_name text)
language sql stable security definer set search_path = ''
as $$
  select fm.id, fm.user_id,
    coalesce(
      nullif(btrim(p.display_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(initcap(regexp_replace(split_part(u.email, '@', 1), '[._+-]+', ' ', 'g')), ''),
      'Člen domácnosti'
    )
  from public.family_members fm
  join auth.users u on u.id = fm.user_id
  left join public.profiles p on p.user_id = fm.user_id
  where fm.family_id = p_family_id and fm.status = 'active'
    and private.has_family_permission(p_family_id, 'dashboard', 'read')
  order by 3
$$;
revoke all on function public.get_board_family_identities(uuid) from public, anon;
grant execute on function public.get_board_family_identities(uuid) to authenticated;
commit;

