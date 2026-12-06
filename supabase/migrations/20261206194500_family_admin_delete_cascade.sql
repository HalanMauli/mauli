begin;
alter table public.family_creation_requests
  drop constraint if exists family_creation_requests_family_id_fkey,
  add constraint family_creation_requests_family_id_fkey
    foreign key (family_id) references public.families(id) on delete cascade;
commit;
