-- Migración avatares_perfil
-- Cada usuario puede poner su propia foto de perfil (avatar).
--   - profiles.avatar_path: ruta en el bucket avatars, <id de usuario>/<archivo>.
--     La restricción impide apuntar a la carpeta de otro usuario.
--   - Bucket público avatars: JPEG, PNG o WebP, hasta 2 MB.
--   - Storage: cada usuario lee, sube, sobrescribe y borra solo en su carpeta.
--     storage_solo_activos (restrictiva) sigue sumándose.

alter table public.profiles add column if not exists avatar_path text;
comment on column public.profiles.avatar_path is
  'Foto de perfil: ruta en el bucket avatars (<id de usuario>/<archivo>). Null = iniciales.';

alter table public.profiles add constraint profiles_avatar_path_propio check (
  avatar_path is null
  or (split_part(avatar_path, '/', 1) = id::text and length(avatar_path) <= 200)
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy avatars_select_propio on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_insert_propio on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_update_propio on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_delete_propio on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
