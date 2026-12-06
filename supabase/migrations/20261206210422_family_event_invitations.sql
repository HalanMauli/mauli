begin;

create table public.family_event_invitations (
  id uuid primary key default gen_random_uuid(),
  source_family_id uuid not null references public.families(id) on delete cascade,
  target_family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  details text check (details is null or char_length(details) <= 2000),
  starts_at timestamptz not null,
  timezone text not null default 'Europe/Bratislava' check (char_length(timezone) between 1 and 80),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  check (source_family_id <> target_family_id),
  check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null and calendar_event_id is null)
    or (status = 'approved' and reviewed_by is not null and reviewed_at is not null)
    or (status = 'rejected' and reviewed_by is not null and reviewed_at is not null and calendar_event_id is null)
  )
);

create index family_event_invitations_target_status_idx
  on public.family_event_invitations(target_family_id, status, created_at desc);
create index family_event_invitations_source_created_idx
  on public.family_event_invitations(source_family_id, created_by, created_at desc);

alter table public.family_event_invitations enable row level security;
create policy family_event_invitations_select on public.family_event_invitations
  for select to authenticated using (
    (created_by = (select auth.uid()) and private.has_family_permission(source_family_id, 'calendar', 'read'))
    or private.has_family_permission(target_family_id, 'permission_groups', 'update')
  );

revoke all on public.family_event_invitations from anon, authenticated;
grant select on public.family_event_invitations to authenticated;

create or replace function public.create_family_event_invitation(
  p_source_family_id uuid,
  p_target_family_id uuid,
  p_title text,
  p_details text,
  p_starts_at timestamptz,
  p_timezone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_source_family_id is null or p_target_family_id is null or p_source_family_id = p_target_family_id then
    raise exception 'Choose a different destination family';
  end if;
  if not private.has_family_permission(p_source_family_id, 'calendar', 'create') then
    raise exception 'Calendar event creation permission required in the source family';
  end if;
  if not private.is_active_family_member(p_target_family_id) then
    raise exception 'You must be an active member of the destination family';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 160 then
    raise exception 'Event title must contain 1 to 160 characters';
  end if;
  if p_details is not null and char_length(p_details) > 2000 then
    raise exception 'Event details are too long';
  end if;
  if p_starts_at is null or p_starts_at <= pg_catalog.now() then
    raise exception 'Event must be in the future';
  end if;

  insert into public.family_event_invitations(source_family_id, target_family_id, title, details, starts_at, timezone, created_by)
  values (p_source_family_id, p_target_family_id, btrim(p_title), nullif(btrim(coalesce(p_details, '')), ''), p_starts_at,
    coalesce(nullif(btrim(p_timezone), ''), 'Europe/Bratislava'), v_user_id)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.respond_to_family_event_invitation(p_invitation_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_invitation public.family_event_invitations%rowtype;
  v_event_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_invitation
  from public.family_event_invitations
  where id = p_invitation_id
  for update;
  if not found then raise exception 'Event invitation not found'; end if;
  if not private.has_family_permission(v_invitation.target_family_id, 'permission_groups', 'update') then
    raise exception 'Only a destination family administrator can respond';
  end if;
  if v_invitation.status <> 'pending' then raise exception 'Invitation has already been processed'; end if;

  if p_approve then
    insert into public.calendar_events(family_id, title, details, starts_at, timezone, created_by)
    values (v_invitation.target_family_id, v_invitation.title, v_invitation.details, v_invitation.starts_at, v_invitation.timezone, v_user_id)
    returning id into v_event_id;
    update public.family_event_invitations
    set status = 'approved', reviewed_by = v_user_id, reviewed_at = pg_catalog.now(), calendar_event_id = v_event_id
    where id = v_invitation.id;
  else
    update public.family_event_invitations
    set status = 'rejected', reviewed_by = v_user_id, reviewed_at = pg_catalog.now()
    where id = v_invitation.id;
  end if;
end;
$$;

revoke all on function public.create_family_event_invitation(uuid,uuid,text,text,timestamptz,text) from public, anon;
revoke all on function public.respond_to_family_event_invitation(uuid,boolean) from public, anon;
grant execute on function public.create_family_event_invitation(uuid,uuid,text,text,timestamptz,text) to authenticated;
grant execute on function public.respond_to_family_event_invitation(uuid,boolean) to authenticated;

commit;

