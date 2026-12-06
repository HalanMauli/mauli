begin;

-- Keep old posts with no recipient rows visible to everyone. New posts must opt in explicitly.
alter table public.family_board_posts
  add column if not exists visible_to_all boolean not null default false;
update public.family_board_posts p
set visible_to_all = true
where not exists (
  select 1 from public.family_board_recipients r
  where r.family_id = p.family_id and r.post_id = p.id
);

create or replace function private.can_view_board_post(
  p_family_id uuid,
  p_post_id uuid,
  p_created_by uuid,
  p_visible_to_all boolean
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_visible_to_all
    or p_created_by = (select auth.uid())
    or exists (
      select 1
      from public.family_board_recipients r
      join public.family_members m on m.family_id = r.family_id and m.id = r.member_id
      where r.family_id = p_family_id
        and r.post_id = p_post_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    );
$$;
revoke all on function private.can_view_board_post(uuid,uuid,uuid,boolean) from public, anon;
grant execute on function private.can_view_board_post(uuid,uuid,uuid,boolean) to authenticated;

-- A targeted post is readable only by its author and its selected active members.
drop policy if exists family_board_posts_select on public.family_board_posts;
create policy family_board_posts_select on public.family_board_posts for select to authenticated
using (
  private.has_family_permission(family_id, 'dashboard', 'read')
  and private.can_view_board_post(family_id, id, created_by, visible_to_all)
);

-- A recipient can see their own recipient row; the author can edit and review the full audience.
drop policy if exists family_board_recipients_select on public.family_board_recipients;
create policy family_board_recipients_select on public.family_board_recipients for select to authenticated
using (
  private.has_family_permission(family_id, 'dashboard', 'read')
  and (
    exists (
      select 1 from public.family_members m
      where m.family_id = family_board_recipients.family_id
        and m.id = family_board_recipients.member_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
    or exists (
      select 1 from public.family_board_posts p
      where p.family_id = family_board_recipients.family_id
        and p.id = family_board_recipients.post_id
        and p.created_by = (select auth.uid())
    )
  )
);

-- Prevent board thumbnail metadata from listing private images to other family members.
drop policy if exists files_select on public.stored_files;
drop policy if exists board_thumbnail_files_select on public.stored_files;
create policy files_select on public.stored_files for select to authenticated
using (
  (purpose <> 'family_board_thumbnail' and private.has_family_permission(family_id, module_key, 'read'))
  or (
    purpose = 'family_board_thumbnail'
    and private.has_family_permission(family_id, 'dashboard', 'read')
    and (
      uploaded_by = (select auth.uid())
      or exists (
        select 1 from public.family_board_posts p
        where p.family_id = stored_files.family_id
          and p.image_file_id = stored_files.id
      )
    )
  )
);

-- Storage reads are equally scoped. The signed URL can only be created for a visible post's image.
drop policy if exists mauli_private_files_select on storage.objects;
create policy mauli_private_files_select on storage.objects for select to authenticated
using (
  bucket_id = 'family-private'
  and array_length(storage.foldername(name),1) = 2
  and private.path_family_uuid(name) is not null
  and (
    (
      (storage.foldername(name))[2] <> 'dashboard'
      and private.has_family_permission(private.path_family_uuid(name), (storage.foldername(name))[2], 'read')
    )
    or (
      (storage.foldername(name))[2] = 'dashboard'
      and exists (
        select 1 from public.stored_files f
        join public.family_board_posts p on p.family_id = f.family_id and p.image_file_id = f.id
        where f.object_path = name
          and f.purpose = 'family_board_thumbnail'
          and f.family_id = private.path_family_uuid(name)
      )
    )
  )
);

commit;
