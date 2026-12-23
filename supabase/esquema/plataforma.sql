-- Lo que «supabase db dump» no incluye: los esquemas storage y auth son de la plataforma, así que el volcado
-- deja fuera los buckets, las políticas de storage.objects y los triggers que la app pone en auth.
-- Se aplica después de esquema.sql, que crea las funciones a las que llaman. Se puede volver a aplicar.
-- Sacado de producción el 2026-12-23. Se mantiene a mano: una migración que cambie algo de esto lo cambia
-- también aquí (ver CLAUDE.md, sección Supabase).

-- Buckets: los límites reflejan constants.ts (PHOTO_BUCKET_MAX_BYTES, etc.).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, '{image/jpeg,image/png,image/webp}'::text[]),
       ('floor-plans', 'floor-plans', true, null, '{image/jpeg,image/png,image/webp,application/pdf}'::text[]),
       ('property-photos', 'property-photos', true, 8388608, '{image/jpeg,image/png,image/webp}'::text[]),
       ('property-videos', 'property-videos', true, null, '{video/mp4,video/webm,video/quicktime}'::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Políticas de storage.objects. Sus nombres son históricos: el rol de MCP no puede renombrarlas.
drop policy if exists storage_solo_activos on storage.objects;
create policy storage_solo_activos on storage.objects
  as restrictive for all to authenticated
  using (( SELECT private.is_active() AS is_active))
  with check (( SELECT private.is_active() AS is_active));

drop policy if exists storage_insert_auth on storage.objects;
create policy storage_insert_auth on storage.objects
  as permissive for insert to authenticated
  with check (((bucket_id = ANY (ARRAY['property-photos'::text, 'property-videos'::text, 'floor-plans'::text])) AND private.can_edit_property_path(name)));

drop policy if exists storage_update_auth on storage.objects;
create policy storage_update_auth on storage.objects
  as permissive for update to authenticated
  using (((bucket_id = ANY (ARRAY['property-photos'::text, 'property-videos'::text, 'floor-plans'::text])) AND private.can_edit_property_path(name)))
  with check (((bucket_id = ANY (ARRAY['property-photos'::text, 'property-videos'::text, 'floor-plans'::text])) AND private.can_edit_property_path(name)));

drop policy if exists storage_delete_auth on storage.objects;
create policy storage_delete_auth on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = ANY (ARRAY['property-photos'::text, 'property-videos'::text, 'floor-plans'::text])) AND (private.can_edit_property_path(name) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists storage_select_editor on storage.objects;
create policy storage_select_editor on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = ANY (ARRAY['property-photos'::text, 'property-videos'::text, 'floor-plans'::text])) AND (private.can_edit_property_path(name) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists avatars_select_propio on storage.objects;
create policy avatars_select_propio on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists avatars_delete_propio on storage.objects;
create policy avatars_delete_propio on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.is_admin() AS is_admin))));

drop policy if exists avatars_insert_propio on storage.objects;
create policy avatars_insert_propio on storage.objects
  as permissive for insert to authenticated
  with check (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR (( SELECT private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id)::text = (storage.foldername(objects.name))[1])))))));

drop policy if exists avatars_update_propio on storage.objects;
create policy avatars_update_propio on storage.objects
  as permissive for update to authenticated
  using (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR ( SELECT private.is_admin() AS is_admin))))
  with check (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR (( SELECT private.is_admin() AS is_admin) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id)::text = (storage.foldername(objects.name))[1])))))));

-- Triggers de la app en auth: el perfil de cada usuario nuevo y la foto de Google.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists on_identity_foto_google on auth.identities;
create trigger on_identity_foto_google after insert or update of identity_data on auth.identities
  for each row execute function private.sincronizar_foto_google();
