-- MAULI DRAFT MIGRATION — REVIEW ONLY.
-- Do not apply to a Supabase project until this migration and its policies are reviewed.
-- Scope: identity/family bootstrap, property plans, utility readings/tariffs, task calendar,
-- and private file authorization. Existing project data and Storage bucket setup are not handled.

begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (display_name is null or char_length(display_name) between 1 and 120)
);

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid not null unique references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','revoked')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, user_id)
);
create index family_members_user_status_idx on public.family_members(user_id, status, family_id);

create table public.permission_groups (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, name)
);

create table public.permission_group_rules (
  family_id uuid not null,
  group_id uuid not null,
  module_key text not null check (module_key in (
    'dashboard','finance_expenses','finance_income','savings','properties','consumption',
    'inventory','shopping','calendar','tasks','equipment','vehicles','garden','recipes',
    'documents','family_settings','family_members','permission_groups'
  )),
  operation text not null check (operation in ('read','create','update','delete')),
  primary key (group_id, module_key, operation),
  foreign key (family_id, group_id) references public.permission_groups(family_id, id) on delete cascade
);
create index permission_group_rules_lookup_idx on public.permission_group_rules(family_id, module_key, operation, group_id);

create table public.member_permission_groups (
  family_id uuid not null,
  member_id uuid not null,
  group_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (member_id, group_id),
  foreign key (family_id, member_id) references public.family_members(family_id, id) on delete cascade,
  foreign key (family_id, group_id) references public.permission_groups(family_id, id) on delete cascade
);
create index member_permission_groups_family_group_idx on public.member_permission_groups(family_id, group_id, member_id);

create or replace function private.is_active_family_member(p_family_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id = p_family_id and fm.user_id = (select auth.uid()) and fm.status = 'active'
  );
$$;

create or replace function private.has_family_permission(p_family_id uuid, p_module_key text, p_operation text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members fm
    join public.member_permission_groups mpg on mpg.family_id = fm.family_id and mpg.member_id = fm.id
    join public.permission_group_rules pgr on pgr.family_id = mpg.family_id and pgr.group_id = mpg.group_id
    where fm.family_id = p_family_id and fm.user_id = (select auth.uid()) and fm.status = 'active'
      and pgr.module_key = p_module_key and pgr.operation = p_operation
  );
$$;

revoke all on function private.is_active_family_member(uuid) from public, anon;
revoke all on function private.has_family_permission(uuid,text,text) from public, anon;
grant execute on function private.is_active_family_member(uuid) to authenticated;
grant execute on function private.has_family_permission(uuid,text,text) to authenticated;

-- The first authenticated user can bootstrap exactly one family for their account.
-- Membership and owner permissions are created atomically; later invite/admin RPCs are separate work.
create or replace function public.create_my_first_family(p_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_family_id uuid;
  v_member_id uuid;
  v_group_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'Family name must contain 1 to 120 characters';
  end if;
  if exists (select 1 from public.families where created_by = v_user_id) then
    raise exception 'User has already created their first family';
  end if;

  insert into public.families(name, created_by) values (btrim(p_name), v_user_id) returning id into v_family_id;
  insert into public.family_members(family_id, user_id, status) values (v_family_id, v_user_id, 'active') returning id into v_member_id;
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
  return v_family_id;
end;
$$;
revoke all on function public.create_my_first_family(text) from public, anon;
grant execute on function public.create_my_first_family(text) to authenticated;

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  property_type text not null default 'house' check (property_type in ('house','apartment','other')),
  address text,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (family_id, id)
);
create index properties_family_idx on public.properties(family_id, created_at desc);

create table public.property_areas (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  property_id uuid not null,
  parent_area_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  area_type text not null default 'room' check (area_type in ('floor','room','outside','other')),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, property_id),
  foreign key (family_id, property_id) references public.properties(family_id, id) on delete cascade,
  foreign key (family_id, parent_area_id, property_id) references public.property_areas(family_id, id, property_id) on delete set null (parent_area_id)
);
create index property_areas_property_idx on public.property_areas(family_id, property_id);

create table public.stored_files (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  bucket_id text not null default 'family-private' check (bucket_id = 'family-private'),
  object_path text not null,
  module_key text not null check (module_key in ('properties','consumption')),
  purpose text not null check (purpose in ('floorplan','meter_photo')),
  mime_type text not null check (mime_type in ('image/png','image/jpeg','image/webp','application/pdf')),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (bucket_id, object_path),
  check ((purpose = 'floorplan' and module_key = 'properties') or (purpose = 'meter_photo' and module_key = 'consumption')),
  check ((purpose = 'floorplan') or mime_type in ('image/png','image/jpeg','image/webp')),
  check (object_path !~ '(^/|\.\.)')
);
create index stored_files_family_module_idx on public.stored_files(family_id, module_key, created_at desc);

create table public.property_plans (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  property_id uuid not null,
  area_id uuid,
  stored_file_id uuid not null,
  floor_label text not null,
  layer_name text not null default 'default',
  version integer not null default 1 check (version > 0),
  image_width integer check (image_width is null or image_width > 0),
  image_height integer check (image_height is null or image_height > 0),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, property_id),
  unique (family_id, property_id, layer_name, version),
  foreign key (family_id, property_id) references public.properties(family_id, id) on delete cascade,
  foreign key (family_id, area_id, property_id) references public.property_areas(family_id, id, property_id) on delete set null (area_id),
  foreign key (family_id, stored_file_id) references public.stored_files(family_id, id) on delete restrict
);
create index property_plans_property_idx on public.property_plans(family_id, property_id, floor_label);

create table public.property_plan_markers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  property_id uuid not null,
  property_plan_id uuid not null,
  area_id uuid,
  x_fraction numeric(8,7) not null check (x_fraction between 0 and 1),
  y_fraction numeric(8,7) not null check (y_fraction between 0 and 1),
  label text not null check (char_length(label) between 1 and 120),
  created_at timestamptz not null default now(),
  foreign key (family_id, property_plan_id, property_id) references public.property_plans(family_id, id, property_id) on delete cascade,
  foreign key (family_id, area_id, property_id) references public.property_areas(family_id, id, property_id) on delete set null (area_id)
);
create index property_plan_markers_plan_idx on public.property_plan_markers(family_id, property_plan_id);

create table public.meters (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  property_id uuid not null,
  area_id uuid,
  name text not null check (char_length(name) between 1 and 120),
  utility_type text not null check (utility_type in ('electricity','gas','water','other')),
  unit text not null check (char_length(unit) between 1 and 20),
  status text not null default 'active' check (status in ('active','inactive','replaced')),
  installed_at date,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, unit),
  foreign key (family_id, property_id) references public.properties(family_id, id) on delete cascade,
  foreign key (family_id, area_id, property_id) references public.property_areas(family_id, id, property_id) on delete set null (area_id),
  check ((utility_type = 'electricity' and unit = 'kWh') or (utility_type in ('gas','water') and unit = 'm3') or utility_type = 'other')
);
create index meters_family_status_idx on public.meters(family_id, status);

create table public.meter_readings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  meter_id uuid not null,
  value numeric(18,6) not null check (value >= 0),
  unit text not null,
  read_at timestamptz not null,
  entry_method text not null check (entry_method in ('manual','ocr')),
  photo_file_id uuid,
  recorded_by uuid not null default auth.uid() references auth.users(id),
  recorded_at timestamptz not null default now(),
  supersedes_reading_id uuid,
  correction_note text,
  unique (family_id, id),
  unique (family_id, meter_id, id),
  foreign key (family_id, meter_id, unit) references public.meters(family_id, id, unit) on delete restrict,
  foreign key (family_id, photo_file_id) references public.stored_files(family_id, id) on delete restrict,
  foreign key (family_id, meter_id, supersedes_reading_id) references public.meter_readings(family_id, meter_id, id) on delete restrict,
  check ((entry_method = 'ocr' and photo_file_id is not null) or entry_method = 'manual'),
  check (supersedes_reading_id is null or (supersedes_reading_id <> id and correction_note is not null))
);
create index meter_readings_meter_date_idx on public.meter_readings(family_id, meter_id, read_at desc);
create index meter_readings_photo_idx on public.meter_readings(family_id, photo_file_id) where photo_file_id is not null;

create table public.utility_tariffs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  meter_id uuid not null,
  valid_from date not null,
  valid_to date,
  unit_rate numeric(14,6) not null check (unit_rate >= 0),
  fixed_amount numeric(14,2) not null default 0 check (fixed_amount >= 0),
  fixed_period text not null default 'month' check (fixed_period in ('month','year','billing_period')),
  currency char(3) not null default 'EUR',
  created_at timestamptz not null default now(),
  foreign key (family_id, meter_id) references public.meters(family_id, id) on delete cascade,
  check (valid_to is null or valid_to >= valid_from)
);
create index utility_tariffs_meter_dates_idx on public.utility_tariffs(family_id, meter_id, valid_from, valid_to);

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  details text,
  recurrence text not null check (recurrence in ('daily','weekly')),
  interval_count smallint not null default 1 check (interval_count between 1 and 52),
  starts_on date not null,
  ends_on date,
  local_time time,
  timezone text not null default 'Europe/Bratislava',
  assigned_member_id uuid,
  is_active boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, assigned_member_id) references public.family_members(family_id, id) on delete set null (assigned_member_id),
  check (ends_on is null or ends_on >= starts_on)
);
create index task_templates_due_idx on public.task_templates(family_id, is_active, starts_on, ends_on);

create table public.task_occurrences (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  template_id uuid not null,
  scheduled_for date not null,
  status text not null default 'pending' check (status in ('pending','completed','skipped','cancelled')),
  completed_by uuid references auth.users(id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (template_id, scheduled_for),
  foreign key (family_id, template_id) references public.task_templates(family_id, id) on delete restrict,
  check ((status = 'completed' and completed_by is not null and completed_at is not null) or (status <> 'completed' and completed_by is null and completed_at is null))
);
create index task_occurrences_calendar_idx on public.task_occurrences(family_id, scheduled_for, status);

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  details text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'Europe/Bratislava',
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index calendar_events_family_start_idx on public.calendar_events(family_id, starts_at);

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null default 'Domáci nákup' check (char_length(name) between 1 and 80),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (family_id),
  unique (family_id, id)
);

create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  list_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  quantity text not null default '1 ks' check (char_length(quantity) between 1 and 30),
  is_checked boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, list_id) references public.shopping_lists(family_id, id) on delete cascade
);
create index shopping_list_items_order_idx on public.shopping_list_items(family_id, list_id, created_at);

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;
create trigger profiles_touch_updated_at before update on public.profiles
for each row execute function private.touch_updated_at();
create trigger task_templates_touch_updated_at before update on public.task_templates
for each row execute function private.touch_updated_at();
-- RLS is explicit per operation. History tables intentionally have no client UPDATE/DELETE grants.
alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.permission_groups enable row level security;
alter table public.permission_group_rules enable row level security;
alter table public.member_permission_groups enable row level security;
alter table public.properties enable row level security;
alter table public.property_areas enable row level security;
alter table public.stored_files enable row level security;
alter table public.property_plans enable row level security;
alter table public.property_plan_markers enable row level security;
alter table public.meters enable row level security;
alter table public.meter_readings enable row level security;
alter table public.utility_tariffs enable row level security;
alter table public.task_templates enable row level security;
alter table public.task_occurrences enable row level security;
alter table public.calendar_events enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_list_items enable row level security;

create policy profiles_select_self on public.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_insert_self on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy families_select on public.families for select to authenticated using (private.is_active_family_member(id));
create policy members_select on public.family_members for select to authenticated using (private.has_family_permission(family_id,'family_members','read'));
create policy permission_groups_select on public.permission_groups for select to authenticated using (private.has_family_permission(family_id,'permission_groups','read'));
create policy permission_rules_select on public.permission_group_rules for select to authenticated using (private.has_family_permission(family_id,'permission_groups','read'));
create policy member_groups_select on public.member_permission_groups for select to authenticated using (private.has_family_permission(family_id,'permission_groups','read'));

create policy properties_select on public.properties for select to authenticated using (private.has_family_permission(family_id,'properties','read'));
create policy properties_insert on public.properties for insert to authenticated with check (private.has_family_permission(family_id,'properties','create') and created_by = (select auth.uid()));
create policy properties_update on public.properties for update to authenticated using (private.has_family_permission(family_id,'properties','update')) with check (private.has_family_permission(family_id,'properties','update'));
create policy properties_delete on public.properties for delete to authenticated using (private.has_family_permission(family_id,'properties','delete'));

create policy areas_select on public.property_areas for select to authenticated using (private.has_family_permission(family_id,'properties','read'));
create policy areas_insert on public.property_areas for insert to authenticated with check (private.has_family_permission(family_id,'properties','create'));
create policy areas_update on public.property_areas for update to authenticated using (private.has_family_permission(family_id,'properties','update')) with check (private.has_family_permission(family_id,'properties','update'));
create policy areas_delete on public.property_areas for delete to authenticated using (private.has_family_permission(family_id,'properties','delete'));

create policy files_select on public.stored_files for select to authenticated using (private.has_family_permission(family_id,module_key,'read'));
create policy files_insert on public.stored_files for insert to authenticated with check (private.has_family_permission(family_id,module_key,'create') and uploaded_by = (select auth.uid()));

create policy plans_select on public.property_plans for select to authenticated using (private.has_family_permission(family_id,'properties','read'));
create policy plans_insert on public.property_plans for insert to authenticated with check (private.has_family_permission(family_id,'properties','create'));
create policy plans_update on public.property_plans for update to authenticated using (private.has_family_permission(family_id,'properties','update')) with check (private.has_family_permission(family_id,'properties','update'));
create policy plans_delete on public.property_plans for delete to authenticated using (private.has_family_permission(family_id,'properties','delete'));
create policy markers_select on public.property_plan_markers for select to authenticated using (private.has_family_permission(family_id,'properties','read'));
create policy markers_insert on public.property_plan_markers for insert to authenticated with check (private.has_family_permission(family_id,'properties','create'));
create policy markers_update on public.property_plan_markers for update to authenticated using (private.has_family_permission(family_id,'properties','update')) with check (private.has_family_permission(family_id,'properties','update'));
create policy markers_delete on public.property_plan_markers for delete to authenticated using (private.has_family_permission(family_id,'properties','delete'));

create policy meters_select on public.meters for select to authenticated using (private.has_family_permission(family_id,'consumption','read'));
create policy meters_insert on public.meters for insert to authenticated with check (private.has_family_permission(family_id,'consumption','create') and created_by = (select auth.uid()));
create policy meters_update on public.meters for update to authenticated using (private.has_family_permission(family_id,'consumption','update')) with check (private.has_family_permission(family_id,'consumption','update'));
create policy meters_delete on public.meters for delete to authenticated using (private.has_family_permission(family_id,'consumption','delete'));
create policy readings_select on public.meter_readings for select to authenticated using (private.has_family_permission(family_id,'consumption','read'));
create policy readings_insert on public.meter_readings for insert to authenticated with check (private.has_family_permission(family_id,'consumption','create') and recorded_by = (select auth.uid()));
create policy tariffs_select on public.utility_tariffs for select to authenticated using (private.has_family_permission(family_id,'consumption','read'));
create policy tariffs_insert on public.utility_tariffs for insert to authenticated with check (private.has_family_permission(family_id,'consumption','create'));
create policy tariffs_update on public.utility_tariffs for update to authenticated using (private.has_family_permission(family_id,'consumption','update')) with check (private.has_family_permission(family_id,'consumption','update'));
create policy tariffs_delete on public.utility_tariffs for delete to authenticated using (private.has_family_permission(family_id,'consumption','delete'));

create policy task_templates_select on public.task_templates for select to authenticated using (private.has_family_permission(family_id,'tasks','read'));
create policy task_templates_insert on public.task_templates for insert to authenticated with check (private.has_family_permission(family_id,'tasks','create') and created_by = (select auth.uid()));
create policy task_templates_update on public.task_templates for update to authenticated using (private.has_family_permission(family_id,'tasks','update')) with check (private.has_family_permission(family_id,'tasks','update'));
create policy task_templates_delete on public.task_templates for delete to authenticated using (private.has_family_permission(family_id,'tasks','delete'));
create policy occurrences_select on public.task_occurrences for select to authenticated using (private.has_family_permission(family_id,'tasks','read'));
create policy occurrences_insert on public.task_occurrences for insert to authenticated with check (private.has_family_permission(family_id,'tasks','create') and status = 'pending' and completed_by is null and completed_at is null);
create policy occurrences_update on public.task_occurrences for update to authenticated using (private.has_family_permission(family_id,'tasks','update') and status <> 'completed') with check (private.has_family_permission(family_id,'tasks','update') and (status <> 'completed' or completed_by = (select auth.uid())));
create policy occurrences_delete on public.task_occurrences for delete to authenticated using (private.has_family_permission(family_id,'tasks','delete') and status <> 'completed');

create policy calendar_select on public.calendar_events for select to authenticated using (private.has_family_permission(family_id,'calendar','read'));
create policy calendar_insert on public.calendar_events for insert to authenticated with check (private.has_family_permission(family_id,'calendar','create') and created_by = (select auth.uid()));
create policy calendar_update on public.calendar_events for update to authenticated using (private.has_family_permission(family_id,'calendar','update')) with check (private.has_family_permission(family_id,'calendar','update'));
create policy calendar_delete on public.calendar_events for delete to authenticated using (private.has_family_permission(family_id,'calendar','delete'));

create policy shopping_lists_select on public.shopping_lists for select to authenticated using (private.has_family_permission(family_id,'shopping','read'));
create policy shopping_lists_insert on public.shopping_lists for insert to authenticated with check (private.has_family_permission(family_id,'shopping','create') and created_by = (select auth.uid()));
create policy shopping_lists_update on public.shopping_lists for update to authenticated using (private.has_family_permission(family_id,'shopping','update')) with check (private.has_family_permission(family_id,'shopping','update'));
create policy shopping_lists_delete on public.shopping_lists for delete to authenticated using (private.has_family_permission(family_id,'shopping','delete'));
create policy shopping_items_select on public.shopping_list_items for select to authenticated using (private.has_family_permission(family_id,'shopping','read'));
create policy shopping_items_insert on public.shopping_list_items for insert to authenticated with check (private.has_family_permission(family_id,'shopping','create') and created_by = (select auth.uid()));
create policy shopping_items_update on public.shopping_list_items for update to authenticated using (private.has_family_permission(family_id,'shopping','update')) with check (private.has_family_permission(family_id,'shopping','update'));
create policy shopping_items_delete on public.shopping_list_items for delete to authenticated using (private.has_family_permission(family_id,'shopping','delete'));

revoke all on public.profiles, public.families, public.family_members, public.permission_groups, public.permission_group_rules, public.member_permission_groups, public.properties, public.property_areas, public.stored_files, public.property_plans, public.property_plan_markers, public.meters, public.meter_readings, public.utility_tariffs, public.task_templates, public.task_occurrences, public.calendar_events, public.shopping_lists, public.shopping_list_items from anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (user_id, display_name) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select on public.families, public.family_members, public.permission_groups, public.permission_group_rules, public.member_permission_groups to authenticated;
grant select, delete on public.properties, public.property_areas, public.property_plans, public.property_plan_markers, public.meters, public.utility_tariffs, public.task_templates, public.task_occurrences, public.calendar_events to authenticated;
grant select, delete on public.shopping_lists, public.shopping_list_items to authenticated;
grant insert (family_id, name, property_type, address) on public.properties to authenticated;
grant insert (family_id, property_id, parent_area_id, name, area_type) on public.property_areas to authenticated;
grant insert (family_id, bucket_id, object_path, module_key, purpose, mime_type, size_bytes) on public.stored_files to authenticated;
grant insert (family_id, property_id, area_id, stored_file_id, floor_label, layer_name, version, image_width, image_height) on public.property_plans to authenticated;
grant insert (family_id, property_id, property_plan_id, area_id, x_fraction, y_fraction, label) on public.property_plan_markers to authenticated;
grant insert (family_id, property_id, area_id, name, utility_type, unit, status, installed_at) on public.meters to authenticated;
grant insert (family_id, meter_id, value, unit, read_at, entry_method, photo_file_id, supersedes_reading_id, correction_note) on public.meter_readings to authenticated;
grant insert (family_id, meter_id, valid_from, valid_to, unit_rate, fixed_amount, fixed_period, currency) on public.utility_tariffs to authenticated;
grant insert (family_id, title, details, recurrence, interval_count, starts_on, ends_on, local_time, timezone, assigned_member_id, is_active) on public.task_templates to authenticated;
grant insert (family_id, template_id, scheduled_for) on public.task_occurrences to authenticated;
grant insert (family_id, title, details, starts_at, ends_at, timezone) on public.calendar_events to authenticated;
grant insert (family_id, name) on public.shopping_lists to authenticated;
grant insert (family_id, list_id, name, quantity) on public.shopping_list_items to authenticated;
grant update (name, property_type, address) on public.properties to authenticated;
grant update (parent_area_id, name, area_type) on public.property_areas to authenticated;
grant update (area_id, floor_label, layer_name, version, image_width, image_height) on public.property_plans to authenticated;
grant update (area_id, x_fraction, y_fraction, label) on public.property_plan_markers to authenticated;
grant update (property_id, area_id, name, status, installed_at) on public.meters to authenticated;
grant update (valid_from, valid_to, unit_rate, fixed_amount, fixed_period, currency) on public.utility_tariffs to authenticated;
grant update (title, details, recurrence, interval_count, starts_on, ends_on, local_time, timezone, assigned_member_id, is_active) on public.task_templates to authenticated;
grant update (status, completed_by, completed_at) on public.task_occurrences to authenticated;
grant update (title, details, starts_at, ends_at, timezone) on public.calendar_events to authenticated;
grant update (name) on public.shopping_lists to authenticated;
grant update (name, quantity, is_checked) on public.shopping_list_items to authenticated;
grant select on public.stored_files to authenticated;
grant select, insert on public.meter_readings to authenticated;

-- Storage bucket creation is a separate dashboard/configuration step, not performed here.
-- Required private bucket: family-private; max size 20 MiB; MIME allowlist matches stored_files.
-- Object path: <family-uuid>/<properties|consumption>/<random-uuid> (no original filename).
create or replace function private.path_family_uuid(p_path text)
returns uuid language plpgsql immutable security definer set search_path = ''
as $$
begin
  return split_part(p_path, '/', 1)::uuid;
exception when others then return null;
end;
$$;
revoke all on function private.path_family_uuid(text) from public, anon;
grant execute on function private.path_family_uuid(text) to authenticated;

create policy mauli_private_files_select on storage.objects for select to authenticated
using (bucket_id = 'family-private'
  and array_length(storage.foldername(name),1) = 2
  and private.path_family_uuid(name) is not null
  and private.has_family_permission(private.path_family_uuid(name), (storage.foldername(name))[2], 'read'));
create policy mauli_private_files_insert on storage.objects for insert to authenticated
with check (bucket_id = 'family-private'
  and array_length(storage.foldername(name),1) = 2
  and private.path_family_uuid(name) is not null
  and (storage.foldername(name))[2] in ('properties','consumption')
  and private.has_family_permission(private.path_family_uuid(name), (storage.foldername(name))[2], 'create'));
-- No client UPDATE policy: overwrite is disabled. Deletion is mediated by file metadata cleanup later.

commit;












