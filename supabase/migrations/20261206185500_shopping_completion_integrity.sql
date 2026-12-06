begin;

-- Purchase totals and completed status are written only by the atomic purchase RPC.
revoke update on public.shopping_lists from authenticated;
grant update (name) on public.shopping_lists to authenticated;

drop policy if exists shopping_items_insert on public.shopping_list_items;
create policy shopping_items_insert on public.shopping_list_items for insert to authenticated
with check (
  private.has_family_permission(family_id, 'shopping', 'create')
  and created_by = (select auth.uid())
  and (assigned_member_id is null or exists (
    select 1 from public.family_members m
    where m.family_id = shopping_list_items.family_id and m.id = shopping_list_items.assigned_member_id and m.status = 'active'
  ))
);

drop policy if exists shopping_items_update on public.shopping_list_items;
create policy shopping_items_update on public.shopping_list_items for update to authenticated
using (private.has_family_permission(family_id, 'shopping', 'update'))
with check (
  private.has_family_permission(family_id, 'shopping', 'update')
  and (assigned_member_id is null or exists (
    select 1 from public.family_members m
    where m.family_id = shopping_list_items.family_id and m.id = shopping_list_items.assigned_member_id and m.status = 'active'
  ))
);

commit;
