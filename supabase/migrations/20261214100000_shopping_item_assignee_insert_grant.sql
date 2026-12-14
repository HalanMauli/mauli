begin;

grant insert (assigned_member_id) on public.shopping_list_items to authenticated;

commit;

