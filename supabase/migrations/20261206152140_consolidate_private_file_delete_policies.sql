begin;

drop policy if exists floorplan_files_delete on public.stored_files;
drop policy if exists meter_photo_files_delete on public.stored_files;
create policy household_private_files_delete on public.stored_files
for delete to authenticated
using (
  (purpose = 'floorplan' and private.has_family_permission(family_id, 'properties', 'delete'))
  or (purpose = 'meter_photo' and private.has_family_permission(family_id, 'consumption', 'delete'))
);

drop policy if exists mauli_private_files_delete on storage.objects;
drop policy if exists mauli_private_meter_photos_delete on storage.objects;
create policy mauli_private_files_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'family-private'
  and array_length(storage.foldername(name), 1) = 2
  and private.path_family_uuid(name) is not null
  and (
    ((storage.foldername(name))[2] = 'properties'
      and private.has_family_permission(private.path_family_uuid(name), 'properties', 'delete'))
    or ((storage.foldername(name))[2] = 'consumption'
      and private.has_family_permission(private.path_family_uuid(name), 'consumption', 'delete'))
  )
);

commit;

