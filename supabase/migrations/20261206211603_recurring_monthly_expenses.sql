begin;

create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  currency char(3) not null default 'EUR',
  category text not null default 'Ostatné' check (char_length(btrim(category)) between 1 and 80),
  starts_on date not null,
  ends_on date,
  paid_by_member_id uuid,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, paid_by_member_id) references public.family_members(family_id, id) on delete set null (paid_by_member_id),
  check (ends_on is null or ends_on >= starts_on)
);

create index recurring_expenses_family_start_idx on public.recurring_expenses(family_id, starts_on, ends_on);
create trigger recurring_expenses_touch_updated_at before update on public.recurring_expenses
for each row execute function private.touch_updated_at();
alter table public.recurring_expenses enable row level security;
revoke all on public.recurring_expenses from public, anon, authenticated;
grant select, delete on public.recurring_expenses to authenticated;
grant insert (family_id, title, amount, currency, category, starts_on, ends_on, paid_by_member_id) on public.recurring_expenses to authenticated;
grant update (title, amount, currency, category, starts_on, ends_on, paid_by_member_id) on public.recurring_expenses to authenticated;
create policy recurring_expenses_select on public.recurring_expenses for select to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'read'));
create policy recurring_expenses_insert on public.recurring_expenses for insert to authenticated
  with check (
    private.has_family_permission(family_id, 'finance_expenses', 'create')
    and created_by = (select auth.uid())
    and (paid_by_member_id is null or exists (
      select 1 from public.family_members m where m.family_id = recurring_expenses.family_id and m.id = recurring_expenses.paid_by_member_id and m.status = 'active'
    ))
  );
create policy recurring_expenses_update on public.recurring_expenses for update to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'update'))
  with check (
    private.has_family_permission(family_id, 'finance_expenses', 'update')
    and (paid_by_member_id is null or exists (
      select 1 from public.family_members m where m.family_id = recurring_expenses.family_id and m.id = recurring_expenses.paid_by_member_id and m.status = 'active'
    ))
  );
create policy recurring_expenses_delete on public.recurring_expenses for delete to authenticated
  using (private.has_family_permission(family_id, 'finance_expenses', 'delete'));

commit;

