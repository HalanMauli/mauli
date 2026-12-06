begin;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 2048),
  p256dh text not null check (char_length(p256dh) between 40 and 160),
  auth text not null check (char_length(auth) between 16 and 80),
  device_label text not null default 'Moje zariadenie' check (char_length(device_label) between 1 and 80),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (user_id, id)
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_owner_select on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_subscriptions_owner_insert on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_subscriptions_owner_update on public.push_subscriptions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_subscriptions_owner_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.push_subscriptions to authenticated;

create table public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  category text not null check (category ~ '^[a-z][a-z0-9_-]{1,39}$'),
  push_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, family_id, category)
);
alter table public.notification_preferences enable row level security;
create policy notification_preferences_owner_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()) and private.is_active_family_member(family_id));
create policy notification_preferences_owner_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_active_family_member(family_id));
create policy notification_preferences_owner_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid()) and private.is_active_family_member(family_id))
  with check (user_id = (select auth.uid()) and private.is_active_family_member(family_id));
create policy notification_preferences_owner_delete on public.notification_preferences for delete to authenticated
  using (user_id = (select auth.uid()) and private.is_active_family_member(family_id));
grant select, insert, update, delete on public.notification_preferences to authenticated;

create table public.push_notification_queue (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('board','task','event','shopping','invitation')),
  module_key text not null check (module_key in ('dashboard','tasks','calendar','shopping','permission_groups')),
  required_operation text not null check (required_operation in ('read','update')),
  route text not null check (route in ('board','calendar','shopping')),
  source_type text not null check (source_type in ('family_board_posts','task_occurrences','calendar_events','shopping_list_items','family_event_invitations')),
  source_id uuid not null,
  available_at timestamptz not null default now(),
  attempt_count smallint not null default 0 check (attempt_count between 0 and 10),
  claimed_at timestamptz,
  sent_at timestamptz,
  cancelled_at timestamptz,
  last_status smallint,
  created_at timestamptz not null default now(),
  unique (family_id, recipient_user_id, category, source_type, source_id)
);
create index push_notification_queue_due_idx on public.push_notification_queue(available_at, claimed_at) where sent_at is null and cancelled_at is null;
alter table public.push_notification_queue enable row level security;
revoke all on public.push_notification_queue from public, anon, authenticated;
grant select, update on public.push_notification_queue to service_role;

create or replace function private.user_has_family_permission(p_family_id uuid, p_user_id uuid, p_module_key text, p_operation text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.family_members fm
    join public.member_permission_groups mpg on mpg.family_id = fm.family_id and mpg.member_id = fm.id
    join public.permission_group_rules pgr on pgr.family_id = mpg.family_id and pgr.group_id = mpg.group_id
    where fm.family_id = p_family_id and fm.user_id = p_user_id and fm.status = 'active'
      and pgr.module_key = p_module_key and pgr.operation = p_operation
  );
$$;
revoke all on function private.user_has_family_permission(uuid,uuid,text,text) from public, anon, authenticated;

create or replace function private.queue_push_notification(
  p_family_id uuid, p_user_id uuid, p_category text, p_module_key text,
  p_operation text, p_route text, p_source_type text, p_source_id uuid, p_available_at timestamptz default now()
) returns void
language plpgsql security definer
set search_path = public, private, pg_temp
as $$
begin
  if p_user_id is null or not private.user_has_family_permission(p_family_id, p_user_id, p_module_key, p_operation) then return; end if;
  insert into public.push_notification_queue(family_id, recipient_user_id, category, module_key, required_operation, route, source_type, source_id, available_at)
  values (p_family_id, p_user_id, p_category, p_module_key, p_operation, p_route, p_source_type, p_source_id, greatest(p_available_at, now()))
  on conflict (family_id, recipient_user_id, category, source_type, source_id) do update
    set available_at = excluded.available_at, claimed_at = null, cancelled_at = null
    where public.push_notification_queue.sent_at is null;
end;
$$;
revoke all on function private.queue_push_notification(uuid,uuid,text,text,text,text,text,uuid,timestamptz) from public, anon, authenticated;

create or replace function private.cancel_push_notification(p_source_type text, p_source_id uuid)
returns void language sql security definer set search_path = public, pg_temp
as $$
  update public.push_notification_queue set cancelled_at = now(), claimed_at = null
  where source_type = p_source_type and source_id = p_source_id and sent_at is null;
$$;
revoke all on function private.cancel_push_notification(text,uuid) from public, anon, authenticated;

create or replace function private.enqueue_calendar_event_push()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp
as $$
declare recipient record;
begin
  if tg_op = 'DELETE' then perform private.cancel_push_notification('calendar_events', old.id); return old; end if;
  for recipient in select user_id from public.family_members where family_id = new.family_id and status = 'active' loop
    perform private.queue_push_notification(new.family_id, recipient.user_id, 'event', 'calendar', 'read', 'calendar', 'calendar_events', new.id, new.starts_at - interval '1 hour');
  end loop;
  return new;
end;
$$;
create trigger push_calendar_event_insert after insert or update of starts_at on public.calendar_events for each row execute function private.enqueue_calendar_event_push();
create trigger push_calendar_event_delete after delete on public.calendar_events for each row execute function private.enqueue_calendar_event_push();

create or replace function private.enqueue_board_push()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp
as $$
declare recipient record; post_row record;
begin
  if tg_table_name = 'family_board_recipients' then
    select id, family_id, created_by, visible_to_all into post_row from public.family_board_posts where id = new.post_id and family_id = new.family_id;
    if not found or post_row.created_by = (select user_id from public.family_members where id = new.member_id and family_id = new.family_id) then return new; end if;
    select user_id into recipient from public.family_members where id = new.member_id and family_id = new.family_id and status = 'active';
    perform private.queue_push_notification(new.family_id, recipient.user_id, 'board', 'dashboard', 'read', 'board', 'family_board_posts', new.post_id, now());
    return new;
  end if;
  if new.visible_to_all then
    for recipient in select user_id from public.family_members where family_id = new.family_id and status = 'active' and user_id <> new.created_by loop
      perform private.queue_push_notification(new.family_id, recipient.user_id, 'board', 'dashboard', 'read', 'board', 'family_board_posts', new.id, now());
    end loop;
  end if;
  return new;
end;
$$;
create trigger push_board_post_insert after insert on public.family_board_posts for each row execute function private.enqueue_board_push();
create trigger push_board_recipient_insert after insert on public.family_board_recipients for each row execute function private.enqueue_board_push();

create or replace function private.enqueue_shopping_item_push()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp
as $$
declare recipient record;
begin
  if tg_op = 'DELETE' then perform private.cancel_push_notification('shopping_list_items', old.id); return old; end if;
  if new.assigned_member_id is not null then
    select fm.user_id into recipient from public.family_members fm where fm.family_id = new.family_id and fm.id = new.assigned_member_id and fm.status = 'active';
    if recipient.user_id is not null and recipient.user_id <> new.created_by then
      perform private.queue_push_notification(new.family_id, recipient.user_id, 'shopping', 'shopping', 'read', 'shopping', 'shopping_list_items', new.id, now());
    end if;
  else
    for recipient in select user_id from public.family_members where family_id = new.family_id and status = 'active' and user_id <> new.created_by loop
      perform private.queue_push_notification(new.family_id, recipient.user_id, 'shopping', 'shopping', 'read', 'shopping', 'shopping_list_items', new.id, now());
    end loop;
  end if;
  return new;
end;
$$;
create trigger push_shopping_item_insert after insert on public.shopping_list_items for each row execute function private.enqueue_shopping_item_push();
create trigger push_shopping_item_delete after delete on public.shopping_list_items for each row execute function private.enqueue_shopping_item_push();

create or replace function private.enqueue_task_occurrence_push()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp
as $$
declare template_row record; recipient record; due_at timestamptz;
begin
  if tg_op = 'UPDATE' then
    if new.status <> 'pending' then perform private.cancel_push_notification('task_occurrences', new.id); return new; end if;
  end if;
  if new.status <> 'pending' then return new; end if;
  select assigned_member_id, created_by, timezone, local_time into template_row from public.task_templates where id = new.template_id and family_id = new.family_id and is_active;
  if not found or new.scheduled_for < (now() at time zone template_row.timezone)::date then return new; end if;
  due_at := (new.scheduled_for + coalesce(template_row.local_time, time '08:00')) at time zone template_row.timezone;
  if template_row.assigned_member_id is not null then
    select user_id into recipient from public.family_members where id = template_row.assigned_member_id and family_id = new.family_id and status = 'active';
    if recipient.user_id is not null then
      perform private.queue_push_notification(new.family_id, recipient.user_id, 'task', 'tasks', 'read', 'calendar', 'task_occurrences', new.id, due_at);
    end if;
  else
    for recipient in select user_id from public.family_members where family_id = new.family_id and status = 'active' and user_id <> template_row.created_by loop
      perform private.queue_push_notification(new.family_id, recipient.user_id, 'task', 'tasks', 'read', 'calendar', 'task_occurrences', new.id, due_at);
    end loop;
  end if;
  return new;
end;
$$;
create trigger push_task_occurrence_insert after insert on public.task_occurrences for each row execute function private.enqueue_task_occurrence_push();
create trigger push_task_occurrence_update after update of status on public.task_occurrences for each row execute function private.enqueue_task_occurrence_push();

create or replace function private.enqueue_family_invitation_push()
returns trigger language plpgsql security definer set search_path = public, private, pg_temp
as $$
declare recipient record;
begin
  if tg_op = 'UPDATE' then
    if new.status <> 'pending' then perform private.cancel_push_notification('family_event_invitations', new.id); end if;
    return new;
  end if;
  for recipient in
    select distinct fm.user_id from public.family_members fm
      join public.member_permission_groups mpg on mpg.family_id = fm.family_id and mpg.member_id = fm.id
      join public.permission_group_rules pgr on pgr.family_id = mpg.family_id and pgr.group_id = mpg.group_id
    where fm.family_id = new.target_family_id and fm.status = 'active' and pgr.module_key = 'permission_groups' and pgr.operation = 'update'
  loop
    perform private.queue_push_notification(new.target_family_id, recipient.user_id, 'invitation', 'permission_groups', 'update', 'calendar', 'family_event_invitations', new.id, now());
  end loop;
  return new;
end;
$$;
create trigger push_family_invitation_insert after insert on public.family_event_invitations for each row execute function private.enqueue_family_invitation_push();
create trigger push_family_invitation_update after update of status on public.family_event_invitations for each row execute function private.enqueue_family_invitation_push();

create or replace function public.push_service_secret(p_name text)
returns text language plpgsql security definer set search_path = public, vault, pg_temp
as $$
declare result text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'service role required'; end if;
  if p_name not in ('mauli_push_public_key','mauli_push_private_key','mauli_push_cron_token') then raise exception 'unknown push secret'; end if;
  select decrypted_secret into result from vault.decrypted_secrets where name = p_name limit 1;
  return result;
end;
$$;
revoke all on function public.push_service_secret(text) from public, anon, authenticated;
grant execute on function public.push_service_secret(text) to service_role;

create or replace function public.store_push_vapid_keys(p_public_key text, p_private_key text)
returns void language plpgsql security definer set search_path = public, vault, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'service role required'; end if;
  if p_public_key !~ '^[A-Za-z0-9_-]{80,100}$' or p_private_key !~ '^[A-Za-z0-9_-]{40,60}$' then raise exception 'invalid VAPID key format'; end if;
  perform pg_advisory_xact_lock(hashtext('mauli-push-vapid-init'));
  if not exists (select 1 from vault.decrypted_secrets where name = 'mauli_push_private_key') then
    perform vault.create_secret(p_public_key, 'mauli_push_public_key', 'Mauli Web Push public key');
    perform vault.create_secret(p_private_key, 'mauli_push_private_key', 'Mauli Web Push private key');
  end if;
end;
$$;
revoke all on function public.store_push_vapid_keys(text,text) from public, anon, authenticated;
grant execute on function public.store_push_vapid_keys(text,text) to service_role;

create or replace function public.claim_push_notifications(p_limit integer default 100)
returns table(id uuid, recipient_user_id uuid, category text, route text, family_id uuid, source_type text, source_id uuid)
language plpgsql security definer set search_path = public, private, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'service role required'; end if;
  update public.push_notification_queue q set cancelled_at = now(), claimed_at = null
  where q.sent_at is null and q.cancelled_at is null and q.available_at <= now()
    and (not private.user_has_family_permission(q.family_id, q.recipient_user_id, q.module_key, q.required_operation)
      or exists (select 1 from public.notification_preferences np where np.user_id = q.recipient_user_id and np.family_id = q.family_id and np.category = q.category and not np.push_enabled)
      or not exists (select 1 from public.push_subscriptions ps where ps.user_id = q.recipient_user_id));
  return query
  with picked as (
    select q.id from public.push_notification_queue q
    where q.sent_at is null and q.cancelled_at is null and q.available_at <= now()
      and (q.claimed_at is null or q.claimed_at < now() - interval '10 minutes')
    order by q.available_at, q.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 200))
  ), claimed as (
    update public.push_notification_queue q set claimed_at = now(), attempt_count = least(q.attempt_count + 1, 10)
    from picked where q.id = picked.id
    returning q.id, q.recipient_user_id, q.category, q.route, q.family_id, q.source_type, q.source_id, q.module_key, q.required_operation
  )
  select c.id, c.recipient_user_id, c.category, c.route, c.family_id, c.source_type, c.source_id
  from claimed c
  where private.user_has_family_permission(c.family_id, c.recipient_user_id, c.module_key, c.required_operation)
    and not exists (select 1 from public.notification_preferences np where np.user_id = c.recipient_user_id and np.family_id = c.family_id and np.category = c.category and not np.push_enabled)
    and exists (select 1 from public.push_subscriptions ps where ps.user_id = c.recipient_user_id);
end;
$$;
revoke all on function public.claim_push_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_push_notifications(integer) to service_role;

create or replace function public.finish_push_notification(p_id uuid, p_http_status smallint)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'service role required'; end if;
  update public.push_notification_queue q
    set last_status = p_http_status,
        sent_at = case when p_http_status between 200 and 299 then now() else null end,
        cancelled_at = case when p_http_status in (404,410) or q.attempt_count >= 5 then now() else q.cancelled_at end,
        available_at = case when p_http_status between 200 and 299 then q.available_at else now() + make_interval(mins => least(60, power(2, least(q.attempt_count, 6))::integer)) end,
        claimed_at = null
  where q.id = p_id and q.sent_at is null and q.cancelled_at is null;
end;
$$;
revoke all on function public.finish_push_notification(uuid,smallint) from public, anon, authenticated;
grant execute on function public.finish_push_notification(uuid,smallint) to service_role;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'mauli_push_cron_token', 'Mauli push dispatcher authentication token');
select cron.schedule(
  'mauli-dispatch-push', '* * * * *',
  $$select net.http_post(
    url := 'https://jeglqggdsyxxnrwchhwi.supabase.co/functions/v1/dispatch-push',
    headers := jsonb_build_object('Content-Type','application/json','x-mauli-cron-token',(select decrypted_secret from vault.decrypted_secrets where name = 'mauli_push_cron_token')),
    body := '{}'::jsonb
  );$$
);

commit;

