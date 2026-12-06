-- A marker is an annotation on an existing plan, so either property creation
-- permission or ordinary property editing permission is sufficient.
drop policy if exists markers_insert on public.property_plan_markers;
create policy markers_insert on public.property_plan_markers
for insert to authenticated
with check (
  private.has_family_permission(family_id, 'properties', 'create')
  or private.has_family_permission(family_id, 'properties', 'update')
);

-- Deleting a floorplan requires all three linked layers to be removed safely.
drop policy if exists floorplan_files_delete on public.stored_files;
create policy floorplan_files_delete on public.stored_files
for delete to authenticated
using (purpose = 'floorplan' and private.has_family_permission(family_id, 'properties', 'delete'));
grant delete on public.stored_files to authenticated;

drop policy if exists mauli_private_files_delete on storage.objects;
create policy mauli_private_files_delete on storage.objects
for delete to authenticated
using (bucket_id = 'family-private'
  and array_length(storage.foldername(name), 1) = 2
  and private.path_family_uuid(name) is not null
  and (storage.foldername(name))[2] = 'properties'
  and private.has_family_permission(private.path_family_uuid(name), 'properties', 'delete'));
grant delete on storage.objects to authenticated;

