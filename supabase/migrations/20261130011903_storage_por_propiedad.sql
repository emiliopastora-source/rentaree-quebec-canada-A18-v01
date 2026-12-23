-- Storage: solo quien puede editar la propiedad sube, sobrescribe o borra sus
-- archivos. Ruta de cada archivo: <bucket>/<id de propiedad>/<archivo>.
-- Las políticas storage_*_auth dejaban a cualquier usuario con sesión escribir
-- o borrar en los tres buckets: conservan el nombre y se restringen.
-- storage_solo_activos (restrictiva) sigue sumándose a todas.

-- La primera carpeta de la ruta es el id de la propiedad. Una ruta que no
-- empieza por un uuid no pertenece a ninguna: se niega sin error de conversión.
create or replace function public.can_edit_property_path(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_edit_property(split_part(p_name, '/', 1)::uuid)
    else false
  end;
$$;
comment on function public.can_edit_property_path(text) is
  'Storage: true si quien llama puede editar la propiedad cuya carpeta encabeza la ruta (dueño, escáner asignado o administrador).';
revoke execute on function public.can_edit_property_path(text) from public, anon;
grant execute on function public.can_edit_property_path(text) to authenticated;

alter policy storage_insert_auth on storage.objects
  with check (
    bucket_id in ('property-photos', 'property-videos', 'floor-plans')
    and public.can_edit_property_path(name)
  );

alter policy storage_update_auth on storage.objects
  using (
    bucket_id in ('property-photos', 'property-videos', 'floor-plans')
    and public.can_edit_property_path(name)
  )
  with check (
    bucket_id in ('property-photos', 'property-videos', 'floor-plans')
    and public.can_edit_property_path(name)
  );

-- El administrador puede borrar también archivos huérfanos (propiedad ya borrada).
alter policy storage_delete_auth on storage.objects
  using (
    bucket_id in ('property-photos', 'property-videos', 'floor-plans')
    and (public.can_edit_property_path(name) or (select public.is_admin()))
  );

-- SELECT: Storage la exige para borrar (remove) y para devolver la fila al subir.
-- Sin ella, remove() no borraba nada y dejaba archivos huérfanos.
-- Las lecturas públicas (getPublicUrl) no pasan por RLS: los buckets son públicos.
create policy storage_select_editor on storage.objects
  for select to authenticated
  using (
    bucket_id in ('property-photos', 'property-videos', 'floor-plans')
    and (public.can_edit_property_path(name) or (select public.is_admin()))
  );
