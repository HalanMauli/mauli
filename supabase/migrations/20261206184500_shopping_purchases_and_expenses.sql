begin;

alter table public.shopping_lists
  drop constraint if exists shopping_lists_family_id_key,
  add column if not exists status text not null default 'active' check (status in ('active','completed')),
  add column if not exists total_amount numeric(14,2),
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by_member_id uuid;
create unique index if not exists shopping_lists_one_active_per_family_idx
  on public.shopping_lists(family_id) where status = 'active';
alter table public.shopping_lists
  add constraint shopping_lists_completed_by_member_fk
  foreign key (family_id, completed_by_member_id) references public.family_members(family_id, id) on delete set null (completed_by_member_id);
alter table public.shopping_lists add constraint shopping_lists_total_amount_check
  check (total_amount is null or total_amount > 0);

alter table public.shopping_list_items add column if not exists assigned_member_id uuid;
alter table public.shopping_list_items add constraint shopping_list_items_assigned_member_fk
  foreign key (family_id, assigned_member_id) references public.family_members(family_id, id) on delete set null (assigned_member_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null default 'EUR',
  category text not null default 'Ostatné' check (char_length(btrim(category)) between 1 and 80),
  spent_on date not null default current_date,
  paid_by_member_id uuid,
  shopping_list_id uuid,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, shopping_list_id),
  foreign key (family_id, paid_by_member_id) references public.family_members(family_id, id) on delete set null (paid_by_member_id),
  foreign key (family_id, shopping_list_id) references public.shopping_lists(family_id, id) on delete set null (shopping_list_id)
);
create index expenses_family_spent_idx on public.expenses(family_id, spent_on desc);
create trigger expenses_touch_updated_at before update on public.expenses
for each row execute function private.touch_updated_at();
alter table public.expenses enable row level security;
revoke all on public.expenses from public, anon, authenticated;
grant select, delete on public.expenses to authenticated;
grant insert (family_id, title, amount, currency, category, spent_on, paid_by_member_id) on public.expenses to authenticated;
grant update (title, amount, currency, category, spent_on, paid_by_member_id) on public.expenses to authenticated;
create policy expenses_select on public.expenses for select to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'read'));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (
    private.has_family_permission(family_id, 'finance_expenses', 'create')
    and created_by = (select auth.uid())
    and (paid_by_member_id is null or exists (
      select 1 from public.family_members m where m.family_id = expenses.family_id and m.id = expenses.paid_by_member_id and m.status = 'active'
    ))
  );
create policy expenses_update on public.expenses for update to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'update'))
  with check (
    private.has_family_permission(family_id, 'finance_expenses', 'update')
    and (paid_by_member_id is null or exists (
      select 1 from public.family_members m where m.family_id = expenses.family_id and m.id = expenses.paid_by_member_id and m.status = 'active'
    ))
  );
create policy expenses_delete on public.expenses for delete to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'delete'));

revoke update on public.shopping_lists from authenticated;
grant update (name, status, total_amount, completed_at, completed_by_member_id) on public.shopping_lists to authenticated;
revoke update on public.shopping_list_items from authenticated;
grant update (name, quantity, is_checked, assigned_member_id) on public.shopping_list_items to authenticated;

create or replace function public.get_shopping_family_members(p_family_id uuid)
returns table (member_id uuid, user_id uuid, display_name text)
language sql stable security definer set search_path = ''
as $$
  select fm.id, fm.user_id,
    coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(initcap(regexp_replace(split_part(u.email, '@', 1), '[._+-]+', ' ', 'g')), ''), 'Člen domácnosti')
  from public.family_members fm
  join auth.users u on u.id = fm.user_id
  left join public.profiles p on p.user_id = fm.user_id
  where fm.family_id = p_family_id and fm.status = 'active'
    and private.has_family_permission(p_family_id, 'shopping', 'read')
  order by 3
$$;
revoke all on function public.get_shopping_family_members(uuid) from public, anon;
grant execute on function public.get_shopping_family_members(uuid) to authenticated;

create or replace function public.complete_shopping_purchase(
  p_list_id uuid,
  p_total_amount numeric,
  p_paid_by_member_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_family_id uuid;
  v_list_name text;
  v_list_status text;
  v_member_id uuid;
  v_expense_id uuid;
  v_item_count integer;
  v_unchecked_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_total_amount is null or p_total_amount <= 0 then raise exception 'Purchase amount must be greater than zero'; end if;
  select l.family_id, l.name, l.status into v_family_id, v_list_name, v_list_status
    from public.shopping_lists l where l.id = p_list_id for update;
  if not found or v_list_status <> 'active' then raise exception 'Active shopping list not found'; end if;
  if not private.has_family_permission(v_family_id, 'shopping', 'update') then raise exception 'Shopping update permission required'; end if;
  if not private.has_family_permission(v_family_id, 'finance_expenses', 'create') then raise exception 'Expense create permission required'; end if;
  select count(*), count(*) filter (where not i.is_checked) into v_item_count, v_unchecked_count
    from public.shopping_list_items i where i.family_id = v_family_id and i.list_id = p_list_id;
  if v_item_count = 0 then raise exception 'Shopping list is empty'; end if;
  if v_unchecked_count > 0 then raise exception 'All purchased items must be marked complete'; end if;
  select fm.id into v_member_id from public.family_members fm
    where fm.family_id = v_family_id and fm.user_id = v_user_id and fm.status = 'active';
  if p_paid_by_member_id is not null then
    if not exists (select 1 from public.family_members m where m.family_id = v_family_id and m.id = p_paid_by_member_id and m.status = 'active') then
      raise exception 'Payer must be an active family member';
    end if;
    v_member_id := p_paid_by_member_id;
  end if;
  if v_member_id is null then raise exception 'Active family membership required'; end if;

  insert into public.expenses(family_id, title, amount, category, spent_on, paid_by_member_id, shopping_list_id, created_by)
    values (v_family_id, coalesce(nullif(btrim(v_list_name), ''), 'Nákup'), p_total_amount, 'Nákup', current_date, v_member_id, p_list_id, v_user_id)
    returning id into v_expense_id;
  update public.shopping_lists set status = 'completed', total_amount = p_total_amount, completed_at = now(), completed_by_member_id = v_member_id
    where id = p_list_id and family_id = v_family_id;
  return v_expense_id;
end;
$$;
revoke all on function public.complete_shopping_purchase(uuid,numeric,uuid) from public, anon;
grant execute on function public.complete_shopping_purchase(uuid,numeric,uuid) to authenticated;

commit;
