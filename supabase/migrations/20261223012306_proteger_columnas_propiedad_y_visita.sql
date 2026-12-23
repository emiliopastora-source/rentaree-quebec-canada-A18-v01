-- owner_id, scanned_by y expediente no se cambian desde la API.
-- - scanned_by da al escáner permiso de edición y de medida (can_edit_property,
--   can_measure_property). Solo la administración lo asigna: un propietario que
--   se lo pusiera a sí mismo podría escribir recorridos y medidas.
-- - owner_id: solo la administración (traspaso de un anuncio).
-- - expediente: lo genera set_expediente al insertar. Desde la API nunca se
--   envía ni se cambia; uno enviado se descarta y se genera.
-- Como protect_role_change, no actúa sin auth.uid() (SQL como dueño de las
-- tablas, service_role). El trigger se llama properties_proteger_columnas para
-- ejecutarse antes que set_expediente: los BEFORE van por orden alfabético.
create or replace function private.proteger_columnas_propiedad()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f$
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.expediente := null;
    if new.scanned_by is not null and not private.is_admin() then
      raise exception 'Solo la administración asigna el escáner de una propiedad.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.expediente is distinct from old.expediente then
    raise exception 'El expediente no se puede cambiar.' using errcode = '42501';
  end if;
  if new.owner_id is distinct from old.owner_id and not private.is_admin() then
    raise exception 'Solo la administración cambia el propietario de una propiedad.'
      using errcode = '42501';
  end if;
  if new.scanned_by is distinct from old.scanned_by and not private.is_admin() then
    raise exception 'Solo la administración asigna el escáner de una propiedad.'
      using errcode = '42501';
  end if;
  return new;
end;
$f$;

revoke all on function private.proteger_columnas_propiedad() from public, anon, authenticated;

create trigger properties_proteger_columnas
  before insert or update on public.properties
  for each row execute function private.proteger_columnas_propiedad();

-- Solicitudes de escaneo. Quien no es administrador:
-- - al crearla, la pide sin escáner, sin fecha y en 'solicitado', y solo para
--   una propiedad que puede editar. Antes podía poner cualquier scanner_id, y
--   profiles_select_assigned_scanner le dejaba leer el perfil de esa persona
--   (teléfono, correo): bastaba con el owner_id de cualquier anuncio.
-- - al actualizarla (solo el escáner asignado llega, por scan_update), no
--   cambia de propiedad, de solicitante ni de escáner. El estado sí.
create or replace function private.proteger_columnas_solicitud()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f$
begin
  if auth.uid() is null or private.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.scanner_id is not null or new.scheduled_at is not null or new.status <> 'solicitado' then
      raise exception 'Solo la administración asigna y agenda las visitas de escaneo.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.property_id is distinct from old.property_id
     or new.requested_by is distinct from old.requested_by
     or new.scanner_id is distinct from old.scanner_id then
    raise exception 'Solo la administración cambia la propiedad, el solicitante o el escáner de una visita.'
      using errcode = '42501';
  end if;
  return new;
end;
$f$;

revoke all on function private.proteger_columnas_solicitud() from public, anon, authenticated;

create trigger scan_requests_proteger_columnas
  before insert or update on public.scan_requests
  for each row execute function private.proteger_columnas_solicitud();

alter policy scan_insert on public.scan_requests
  with check (requested_by = auth.uid() and private.can_edit_property(property_id));
