begin;

-- Service-role-only RPCs let the Edge Function administer the private allowlist
-- without exposing the system-admin table to authenticated app clients.
create or replace function public.mauli_admin_verify(p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  return exists (select 1 from private.mauli_system_admins a where a.user_id = p_user_id);
end;
$$;

create or replace function public.mauli_admin_list()
returns table (user_id uuid, email text, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  return query
    select a.user_id, u.email::text, a.created_at
    from private.mauli_system_admins a
    join auth.users u on u.id = a.user_id
    order by a.created_at;
end;
$$;

create or replace function public.mauli_admin_add(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  insert into private.mauli_system_admins(user_id) values (p_user_id) on conflict (user_id) do nothing;
end;
$$;

create or replace function public.mauli_admin_remove(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_admin_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  perform pg_advisory_xact_lock(hashtext('mauli_system_admins'));
  select count(*) into v_admin_count from private.mauli_system_admins;
  if not exists (select 1 from private.mauli_system_admins where user_id = p_user_id) then raise exception 'System administrator not found'; end if;
  if v_admin_count <= 1 then raise exception 'At least one system administrator must remain'; end if;
  delete from private.mauli_system_admins where user_id = p_user_id;
end;
$$;

revoke all on function public.mauli_admin_verify(uuid) from public, anon, authenticated;
revoke all on function public.mauli_admin_list() from public, anon, authenticated;
revoke all on function public.mauli_admin_add(uuid) from public, anon, authenticated;
revoke all on function public.mauli_admin_remove(uuid) from public, anon, authenticated;
grant execute on function public.mauli_admin_verify(uuid) to service_role;
grant execute on function public.mauli_admin_list() to service_role;
grant execute on function public.mauli_admin_add(uuid) to service_role;
grant execute on function public.mauli_admin_remove(uuid) to service_role;

commit;
