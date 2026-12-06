begin;

revoke insert, update on public.family_board_posts from authenticated;
grant insert (family_id, title, body, image_file_id) on public.family_board_posts to authenticated;
grant update (title, body, image_file_id, updated_at) on public.family_board_posts to authenticated;

drop policy if exists family_board_recipients_insert on public.family_board_recipients;
create policy family_board_recipients_insert on public.family_board_recipients for insert to authenticated
with check (
  (
    private.has_family_permission(family_id, 'dashboard', 'update') or
    (
      private.has_family_permission(family_id, 'dashboard', 'create')
      and exists (
        select 1 from public.family_board_posts p
        where p.family_id = family_board_recipients.family_id
          and p.id = family_board_recipients.post_id
          and p.created_by = (select auth.uid())
      )
    )
  )
  and exists (
    select 1 from public.family_members m
    where m.family_id = family_board_recipients.family_id
      and m.id = family_board_recipients.member_id
      and m.status = 'active'
  )
);

drop policy if exists family_board_recipients_delete on public.family_board_recipients;
create policy family_board_recipients_delete on public.family_board_recipients for delete to authenticated
using (private.has_family_permission(family_id, 'dashboard', 'update'));

commit;

