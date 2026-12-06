begin;

alter table public.calendar_events add constraint calendar_events_family_id_id_key unique (family_id, id);

create table public.family_board_posts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null check (char_length(btrim(body)) between 1 and 1200),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  image_file_id uuid,
  unique (family_id, id),
  foreign key (family_id, image_file_id) references public.stored_files(family_id, id) on delete set null (image_file_id)
);
create index family_board_posts_family_created_idx on public.family_board_posts(family_id, created_at desc);

create table public.family_board_recipients (
  family_id uuid not null,
  post_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (family_id, post_id, member_id),
  foreign key (family_id, post_id) references public.family_board_posts(family_id, id) on delete cascade,
  foreign key (family_id, member_id) references public.family_members(family_id, id) on delete cascade
);

create table public.member_dashboard_events (
  family_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (family_id, user_id, event_id),
  foreign key (family_id, event_id) references public.calendar_events(family_id, id) on delete cascade
);

alter table public.stored_files drop constraint stored_files_check;
alter table public.stored_files drop constraint stored_files_check1;
alter table public.stored_files drop constraint stored_files_module_key_check;
alter table public.stored_files drop constraint stored_files_purpose_check;
alter table public.stored_files add constraint stored_files_module_key_check check (module_key in ('properties','consumption','dashboard'));
alter table public.stored_files add constraint stored_files_purpose_check check (purpose in ('floorplan','meter_photo','family_board_thumbnail'));
alter table public.stored_files add constraint stored_files_check check (
  (purpose = 'floorplan' and module_key = 'properties') or
  (purpose = 'meter_photo' and module_key = 'consumption') or
  (purpose = 'family_board_thumbnail' and module_key = 'dashboard')
);
alter table public.stored_files add constraint stored_files_check1 check (
  (purpose = 'floorplan') or mime_type in ('image/png','image/jpeg','image/webp')
);
alter table public.stored_files add constraint stored_files_board_thumbnail_check check (
  purpose <> 'family_board_thumbnail' or (mime_type = 'image/jpeg' and size_bytes <= 409600)
);

alter table public.family_board_posts enable row level security;
alter table public.family_board_recipients enable row level security;
alter table public.member_dashboard_events enable row level security;

create policy family_board_posts_select on public.family_board_posts for select to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'read'));
create policy family_board_posts_insert on public.family_board_posts for insert to authenticated
with check (private.has_family_permission(family_id, 'dashboard', 'create') and created_by = (select auth.uid()));
create policy family_board_posts_update on public.family_board_posts for update to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'update'))
with check (private.has_family_permission(family_id, 'dashboard', 'update'));
create policy family_board_posts_delete on public.family_board_posts for delete to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'delete'));

create policy family_board_recipients_select on public.family_board_recipients for select to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'read'));
create policy family_board_recipients_insert on public.family_board_recipients for insert to authenticated
with check (
  (private.has_family_permission(family_id, 'dashboard', 'create') or private.has_family_permission(family_id, 'dashboard', 'update'))
  and exists (select 1 from public.family_members m where m.family_id = family_board_recipients.family_id and m.id = family_board_recipients.member_id and m.status = 'active')
);
create policy family_board_recipients_delete on public.family_board_recipients for delete to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'update') or private.has_family_permission(family_id, 'dashboard', 'delete'));

create policy member_dashboard_events_select on public.member_dashboard_events for select to authenticated
using (user_id = (select auth.uid()) and private.has_family_permission(family_id, 'dashboard', 'read') and private.has_family_permission(family_id, 'calendar', 'read'));
create policy member_dashboard_events_insert on public.member_dashboard_events for insert to authenticated
with check (user_id = (select auth.uid()) and private.has_family_permission(family_id, 'dashboard', 'update') and private.has_family_permission(family_id, 'calendar', 'read'));
create policy member_dashboard_events_delete on public.member_dashboard_events for delete to authenticated
using (user_id = (select auth.uid()) and private.has_family_permission(family_id, 'dashboard', 'update') and private.has_family_permission(family_id, 'calendar', 'read'));

grant select, insert, update, delete on public.family_board_posts to authenticated;
grant select, insert, delete on public.family_board_recipients to authenticated;
grant select, insert, delete on public.member_dashboard_events to authenticated;
grant insert (family_id, bucket_id, object_path, module_key, purpose, mime_type, size_bytes) on public.stored_files to authenticated;
grant delete on public.stored_files to authenticated;

drop policy if exists household_private_files_delete on public.stored_files;
create policy household_private_files_delete on public.stored_files for delete to authenticated
using (
  (purpose = 'floorplan' and private.has_family_permission(family_id, 'properties', 'delete')) or
  (purpose = 'meter_photo' and private.has_family_permission(family_id, 'consumption', 'delete')) or
  (purpose = 'family_board_thumbnail' and (private.has_family_permission(family_id, 'dashboard', 'update') or private.has_family_permission(family_id, 'dashboard', 'delete')))
);

create policy board_thumbnail_files_insert on public.stored_files for insert to authenticated
with check (purpose = 'family_board_thumbnail' and uploaded_by = (select auth.uid()) and private.has_family_permission(family_id, 'dashboard', 'update'));
create policy board_thumbnail_files_select on public.stored_files for select to authenticated
using (purpose = 'family_board_thumbnail' and private.has_family_permission(family_id, 'dashboard', 'read'));

create policy mauli_board_thumbnail_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'family-private' and array_length(storage.foldername(name), 1) = 2
  and private.path_family_uuid(name) is not null and (storage.foldername(name))[2] = 'dashboard'
  and private.has_family_permission(private.path_family_uuid(name), 'dashboard', 'update')
);

drop policy if exists mauli_private_files_delete on storage.objects;
create policy mauli_private_files_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'family-private' and array_length(storage.foldername(name), 1) = 2
  and private.path_family_uuid(name) is not null
  and (
    ((storage.foldername(name))[2] = 'properties' and private.has_family_permission(private.path_family_uuid(name), 'properties', 'delete')) or
    ((storage.foldername(name))[2] = 'consumption' and private.has_family_permission(private.path_family_uuid(name), 'consumption', 'delete')) or
    ((storage.foldername(name))[2] = 'dashboard' and (private.has_family_permission(private.path_family_uuid(name), 'dashboard', 'update') or private.has_family_permission(private.path_family_uuid(name), 'dashboard', 'delete')))
  )
);

commit;

