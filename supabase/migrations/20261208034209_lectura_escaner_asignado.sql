-- Quien puede editar una propiedad también puede leerla. El escáner asignado
-- (scanned_by) ya podía editarla (properties_update, can_edit_property) pero
-- solo leerla si estaba disponible: con el anuncio retirado, su panel recibía
-- la visita sin la propiedad, y saveDimensions() no veía las habitaciones que
-- debía reemplazar (un DELETE solo alcanza filas visibles) y las duplicaba.
alter policy properties_select on public.properties
  using (
    status = 'disponible'
    or owner_id = auth.uid()
    or scanned_by = auth.uid()
    or private.is_admin()
  );

create or replace function private.can_view_property(p_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.status = 'disponible' or p.owner_id = auth.uid() or p.scanned_by = auth.uid() or private.is_admin())
  );
$function$;
