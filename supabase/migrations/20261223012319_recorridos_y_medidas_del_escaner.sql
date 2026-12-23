-- 1. Un recorrido 3D solo se guarda con https y en un servicio permitido: el
--    espejo de urlRecorrido() (src/app/core/util/recorridos.ts). Sin usuario ni
--    contraseña y sin espacios; el host es matterport.com, kuula.co o poly.cam,
--    o un subdominio suyo. Es más estricta que el navegador (no acepta hosts con
--    %-escapes ni punto final), nunca más permisiva.
alter table public.property_media
  add constraint property_media_recorrido_permitido check (
    media_type <> 'tour_3d'
    or (
      embed_url is not null
      and embed_url ~* '^https://([a-z0-9-]+\.)*(matterport\.com|kuula\.co|poly\.cam)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'
    )
  );

-- 2. Recorridos y medidas salen del escaneo: los escriben el escáner asignado
--    (properties.scanned_by) o un administrador, no el propietario.
create or replace function private.can_measure_property(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $f$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.scanned_by = auth.uid() or private.is_admin())
  );
$f$;

revoke all on function private.can_measure_property(uuid) from public, anon;
grant execute on function private.can_measure_property(uuid) to authenticated;

alter policy media_write_insert on public.property_media
  with check (
    private.can_edit_property(property_id)
    and (media_type <> 'tour_3d' or private.can_measure_property(property_id))
  );
alter policy media_write_update on public.property_media
  using (
    private.can_edit_property(property_id)
    and (media_type <> 'tour_3d' or private.can_measure_property(property_id))
  )
  with check (
    private.can_edit_property(property_id)
    and (media_type <> 'tour_3d' or private.can_measure_property(property_id))
  );
alter policy media_write_delete on public.property_media
  using (
    private.can_edit_property(property_id)
    and (media_type <> 'tour_3d' or private.can_measure_property(property_id))
  );

alter policy dimensions_insert on public.property_dimensions
  with check (private.can_measure_property(property_id));
alter policy dimensions_update on public.property_dimensions
  using (private.can_measure_property(property_id))
  with check (private.can_measure_property(property_id));
alter policy dimensions_delete on public.property_dimensions
  using (private.can_measure_property(property_id));
