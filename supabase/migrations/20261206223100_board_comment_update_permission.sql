begin;

drop policy family_board_comments_insert on public.family_board_comments;
create policy family_board_comments_insert on public.family_board_comments for insert to authenticated
with check (
  (
    private.has_family_permission(family_id, 'dashboard', 'create')
    or private.has_family_permission(family_id, 'dashboard', 'update')
  )
  and exists (
    select 1 from public.family_members m
    where m.family_id = family_board_comments.family_id
      and m.id = family_board_comments.author_member_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  and exists (
    select 1 from public.family_board_posts p
    where p.family_id = family_board_comments.family_id
      and p.id = family_board_comments.post_id
      and private.can_view_board_post(p.family_id, p.id, p.created_by, p.visible_to_all)
  )
);

commit;

