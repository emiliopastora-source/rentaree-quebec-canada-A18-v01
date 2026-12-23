-- El administrador ve y cambia la foto de cualquier usuario desde su ficha (/admin).
-- Las políticas avatars_* conservan su nombre histórico («propio»), pero dejan pasar
-- también a un administrador: leer y borrar cualquier archivo del bucket; subir y
-- sobrescribir solo dentro de la carpeta de un perfil que exista.
-- storage_solo_activos (restrictiva) sigue exigiendo que quien llama esté activo.

alter policy avatars_select_propio on storage.objects
  using (
    bucket_id = 'avatars'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

alter policy avatars_delete_propio on storage.objects
  using (
    bucket_id = 'avatars'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

alter policy avatars_insert_propio on storage.objects
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        (select private.is_admin())
        and exists (select 1 from public.profiles p where p.id::text = (storage.foldername(name))[1])
      )
    )
  );

alter policy avatars_update_propio on storage.objects
  using (
    bucket_id = 'avatars'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        (select private.is_admin())
        and exists (select 1 from public.profiles p where p.id::text = (storage.foldername(name))[1])
      )
    )
  );
