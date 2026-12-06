begin;

create table private.mauli_system_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on private.mauli_system_admins from public, anon, authenticated;
insert into private.mauli_system_admins(user_id)
select id from auth.users where lower(email) = lower('matej.halan@gmail.com') and email_confirmed_at is not null
on conflict (user_id) do nothing;

create table public.family_creation_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete cascade,
  family_name text not null check (char_length(btrim(family_name)) between 1 and 120),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  family_id uuid references public.families(id),
  constraint family_creation_request_review_fields check (
    (status = 'pending' and reviewed_at is null and reviewed_by is null and family_id is null) or
    (status = 'approved' and reviewed_at is not null and reviewed_by is not null and family_id is not null) or
    (status = 'rejected' and reviewed_at is not null and reviewed_by is not null and family_id is null)
  )
);
create unique index family_creation_requests_one_pending_per_user_idx
  on public.family_creation_requests(requested_by) where status = 'pending';
create index family_creation_requests_pending_created_idx
  on public.family_creation_requests(created_at desc) where status = 'pending';
alter table public.family_creation_requests enable row level security;
revoke all on public.family_creation_requests from public, anon, authenticated;
grant select on public.family_creation_requests to authenticated;

create or replace function public.is_mauli_system_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.mauli_system_admins a where a.user_id = (select auth.uid()))
$$;
revoke all on function public.is_mauli_system_admin() from public, anon;
grant execute on function public.is_mauli_system_admin() to authenticated;
create policy family_creation_requests_select on public.family_creation_requests for select to authenticated
using (requested_by = (select auth.uid()) or public.is_mauli_system_admin());

create or replace function public.get_my_families()
returns table (family_id uuid, family_name text)
language sql stable security definer set search_path = ''
as $$
  select f.id, f.name
  from public.family_members fm
  join public.families f on f.id = fm.family_id
  where fm.user_id = (select auth.uid()) and fm.status = 'active'
  order by f.created_at, f.name
$$;
revoke all on function public.get_my_families() from public, anon;
grant execute on function public.get_my_families() to authenticated;

create or replace function public.request_my_family_creation(p_family_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email_confirmed timestamptz;
  v_request_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_family_name is null or char_length(btrim(p_family_name)) not between 1 and 120 then
    raise exception 'Family name must contain 1 to 120 characters';
  end if;
  select u.email_confirmed_at into v_email_confirmed from auth.users u where u.id = v_user_id;
  if v_email_confirmed is null then raise exception 'A verified email address is required'; end if;
  if exists (select 1 from public.families f where f.created_by = v_user_id) then
    raise exception 'This account has already founded a family';
  end if;
  select r.id into v_request_id from public.family_creation_requests r
    where r.requested_by = v_user_id and r.status = 'pending' for update;
  if v_request_id is not null then raise exception 'A family creation request is already waiting for approval'; end if;
  insert into public.family_creation_requests(requested_by, family_name)
    values (v_user_id, btrim(p_family_name)) returning id into v_request_id;
  return v_request_id;
end;
$$;
revoke all on function public.request_my_family_creation(text) from public, anon;
grant execute on function public.request_my_family_creation(text) to authenticated;

create or replace function public.list_pending_family_creation_requests()
returns table (request_id uuid, family_name text, requester_name text, requester_email text, requested_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.family_name,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(initcap(regexp_replace(split_part(u.email, '@', 1), '[._+-]+', ' ', 'g')), ''), 'Používateľ'),
    u.email, r.created_at
  from public.family_creation_requests r
  join auth.users u on u.id = r.requested_by
  left join public.profiles p on p.user_id = r.requested_by
  where r.status = 'pending' and public.is_mauli_system_admin()
  order by r.created_at
$$;
revoke all on function public.list_pending_family_creation_requests() from public, anon;
grant execute on function public.list_pending_family_creation_requests() to authenticated;

create or replace function public.approve_family_creation_request(p_request_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_request public.family_creation_requests%rowtype;
  v_family_id uuid;
  v_member_id uuid;
  v_group_id uuid;
begin
  if not exists (select 1 from private.mauli_system_admins a where a.user_id = v_admin_id) then
    raise exception 'System administrator approval required';
  end if;
  select * into v_request from public.family_creation_requests r where r.id = p_request_id and r.status = 'pending' for update;
  if not found then raise exception 'Pending family request not found'; end if;
  if exists (select 1 from public.families f where f.created_by = v_request.requested_by) then
    raise exception 'Requester has already founded a family';
  end if;

  insert into public.families(name, created_by) values (v_request.family_name, v_request.requested_by) returning id into v_family_id;
  insert into public.family_members(family_id, user_id, status) values (v_family_id, v_request.requested_by, 'active') returning id into v_member_id;
  insert into public.permission_groups(family_id, name, is_system) values (v_family_id, 'Owner', true) returning id into v_group_id;
  insert into public.member_permission_groups(family_id, member_id, group_id) values (v_family_id, v_member_id, v_group_id);
  insert into public.permission_group_rules(family_id, group_id, module_key, operation)
  select v_family_id, v_group_id, m.module_key, o.operation
  from unnest(array[
    'dashboard','finance_expenses','finance_income','savings','properties','consumption',
    'inventory','shopping','calendar','tasks','equipment','vehicles','garden','recipes',
    'documents','family_settings','family_members','permission_groups'
  ]::text[]) as m(module_key)
  cross join unnest(array['read','create','update','delete']::text[]) as o(operation);
  update public.family_creation_requests set status = 'approved', reviewed_at = now(), reviewed_by = v_admin_id, family_id = v_family_id where id = v_request.id;
  return v_family_id;
end;
$$;
revoke all on function public.approve_family_creation_request(uuid) from public, anon;
grant execute on function public.approve_family_creation_request(uuid) to authenticated;

create or replace function public.reject_family_creation_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from private.mauli_system_admins a where a.user_id = (select auth.uid())) then
    raise exception 'System administrator approval required';
  end if;
  update public.family_creation_requests set status = 'rejected', reviewed_at = now(), reviewed_by = (select auth.uid())
  where id = p_request_id and status = 'pending';
  if not found then raise exception 'Pending family request not found'; end if;
end;
$$;
revoke all on function public.reject_family_creation_request(uuid) from public, anon;
grant execute on function public.reject_family_creation_request(uuid) to authenticated;

revoke all on function public.create_my_first_family(text) from public, anon, authenticated;

commit;

