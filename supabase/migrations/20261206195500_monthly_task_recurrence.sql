begin;
alter table public.task_templates drop constraint if exists task_templates_recurrence_check;
alter table public.task_templates add constraint task_templates_recurrence_check
  check (recurrence in ('daily','weekly','monthly'));
commit;
