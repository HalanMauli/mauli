begin;

alter table public.push_notification_queue
  drop constraint if exists push_notification_queue_source_type_check;
alter table public.push_notification_queue
  add constraint push_notification_queue_source_type_check
  check (source_type in ('family_board_posts','family_board_comments','task_occurrences','calendar_events','shopping_list_items','family_event_invitations'));

create or replace function private.user_can_view_board_post(p_family_id uuid, p_post_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_board_posts p
    where p.family_id = p_family_id and p.id = p_post_id
      and (
        p.visible_to_all
        or p.created_by = p_user_id
        or exists (
          select 1
          from public.family_board_recipients r
          join public.family_members m on m.family_id = r.family_id and m.id = r.member_id
          where r.family_id = p_family_id and r.post_id = p_post_id
            and m.user_id = p_user_id and m.status = 'active'
        )
      )
  );
$$;
revoke all on function private.user_can_view_board_post(uuid,uuid,uuid) from public, anon, authenticated;

create or replace function private.enqueue_board_comment_push()
returns trigger
language plpgsql
security definer
set search_path = 'public', 'private', 'pg_temp'
as $$
declare
  commenter_user_id uuid;
  recipient record;
begin
  select m.user_id into commenter_user_id
  from public.family_members m
  where m.family_id = new.family_id and m.id = new.author_member_id and m.status = 'active';

  if commenter_user_id is null then return new; end if;

  for recipient in
    select m.user_id
    from public.family_members m
    where m.family_id = new.family_id
      and m.status = 'active'
      and m.user_id <> commenter_user_id
      and private.user_has_family_permission(new.family_id, m.user_id, 'dashboard', 'read')
      and private.user_can_view_board_post(new.family_id, new.post_id, m.user_id)
  loop
    perform private.queue_push_notification(
      new.family_id, recipient.user_id, 'board', 'dashboard', 'read', 'board',
      'family_board_comments', new.id, now()
    );
  end loop;

  return new;
end;
$$;
revoke all on function private.enqueue_board_comment_push() from public, anon, authenticated;

create trigger push_family_board_comment_insert
  after insert on public.family_board_comments
  for each row execute function private.enqueue_board_comment_push();

commit;

