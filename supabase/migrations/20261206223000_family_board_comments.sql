begin;

create table public.family_board_comments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  post_id uuid not null,
  author_member_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1200),
  created_at timestamptz not null default now(),
  foreign key (family_id, post_id) references public.family_board_posts(family_id, id) on delete cascade,
  foreign key (family_id, author_member_id) references public.family_members(family_id, id) on delete cascade
);
create index family_board_comments_post_created_idx on public.family_board_comments(family_id, post_id, created_at);
alter table public.family_board_comments enable row level security;
revoke all on public.family_board_comments from public, anon, authenticated;
grant select, insert, delete on public.family_board_comments to authenticated;

create policy family_board_comments_select on public.family_board_comments for select to authenticated
using (
  private.has_family_permission(family_id, 'dashboard', 'read')
  and exists (
    select 1 from public.family_board_posts p
    where p.family_id = family_board_comments.family_id
      and p.id = family_board_comments.post_id
      and private.can_view_board_post(p.family_id, p.id, p.created_by, p.visible_to_all)
  )
);
create policy family_board_comments_insert on public.family_board_comments for insert to authenticated
with check (
  private.has_family_permission(family_id, 'dashboard', 'create')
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
create policy family_board_comments_delete on public.family_board_comments for delete to authenticated
using (
  private.has_family_permission(family_id, 'dashboard', 'update')
  or private.has_family_permission(family_id, 'dashboard', 'delete')
  or (
    private.has_family_permission(family_id, 'dashboard', 'create')
    and exists (
      select 1 from public.family_members m
      where m.family_id = family_board_comments.family_id
        and m.id = family_board_comments.author_member_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
  )
);

create or replace function public.get_board_family_identities(p_family_id uuid)
returns table (member_id uuid, user_id uuid, display_name text)
language sql stable security definer set search_path = ''
as $$
  select fm.id, fm.user_id, coalesce(nullif(btrim(p.display_name), ''), 'Člen domácnosti')
  from public.family_members fm
  left join public.profiles p on p.user_id = fm.user_id
  where fm.family_id = p_family_id and fm.status = 'active'
    and private.has_family_permission(p_family_id, 'dashboard', 'read')
$$;
revoke all on function public.get_board_family_identities(uuid) from public, anon;
grant execute on function public.get_board_family_identities(uuid) to authenticated;

create or replace function public.can_comment_on_family_board(p_family_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_family_permission(p_family_id, 'dashboard', 'create')
    or private.has_family_permission(p_family_id, 'dashboard', 'update')
$$;
revoke all on function public.can_comment_on_family_board(uuid) from public, anon;
grant execute on function public.can_comment_on_family_board(uuid) to authenticated;

commit;

