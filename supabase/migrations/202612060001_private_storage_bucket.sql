-- Private bucket for household floorplans and meter photos.
-- Object access is restricted by the family/module policies created in the core migration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'family-private',
  'family-private',
  false,
  20971520,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

