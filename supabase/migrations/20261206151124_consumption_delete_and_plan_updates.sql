begin;

-- Replacing a plan changes its private-file reference while keeping the plan id
-- and all marker coordinates attached to it.
grant update (stored_file_id) on public.property_plans to authenticated;

-- Allow a family member with consumption.delete to remove individual readings
-- and clean up their private meter photos.
grant delete on public.meter_readings to authenticated;
drop policy if exists readings_delete on public.meter_readings;
create policy readings_delete on public.meter_readings
for delete to authenticated
using (private.has_family_permission(family_id, 'consumption', 'delete'));

drop policy if exists meter_photo_files_delete on public.stored_files;
create policy meter_photo_files_delete on public.stored_files
for delete to authenticated
using (purpose = 'meter_photo' and private.has_family_permission(family_id, 'consumption', 'delete'));

drop policy if exists mauli_private_meter_photos_delete on storage.objects;
create policy mauli_private_meter_photos_delete on storage.objects
for delete to authenticated
using (bucket_id = 'family-private'
  and array_length(storage.foldername(name), 1) = 2
  and private.path_family_uuid(name) is not null
  and (storage.foldername(name))[2] = 'consumption'
  and private.has_family_permission(private.path_family_uuid(name), 'consumption', 'delete'));

commit;

