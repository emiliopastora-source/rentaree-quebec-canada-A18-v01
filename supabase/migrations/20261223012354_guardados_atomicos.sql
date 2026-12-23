-- Guardados de una sola transacción, llamados por RPC desde ScanService. Antes
-- eran un DELETE y un INSERT separados desde el navegador: si fallaba el INSERT,
-- el conjunto anterior ya se había borrado.
-- SECURITY INVOKER: corren con los permisos de quien llama, así que RLS (y los
-- *_solo_activos) siguen decidiendo. La comprobación del principio solo da un
-- error claro en vez de un RLS mudo.

-- Recorridos 3D: la lista completa, en orden, reemplaza a la guardada. La
-- restricción property_media_recorrido_permitido rechaza una URL no permitida,
-- y con ella todo el guardado.
create or replace function public.guardar_recorridos(p_propiedad uuid, p_urls text[])
returns void
language plpgsql
security invoker
set search_path to ''
as $f$
begin
  if not private.can_measure_property(p_propiedad) then
    raise exception 'No puedes guardar los recorridos de esta propiedad.' using errcode = '42501';
  end if;

  delete from public.property_media
   where property_id = p_propiedad and media_type = 'tour_3d';

  insert into public.property_media (property_id, media_type, embed_url, sort_order)
  select p_propiedad, 'tour_3d'::public.media_type, u.url, (row_number() over (order by u.orden) - 1)::int
    from (
      select trim(t.url) as url, t.orden
        from unnest(coalesce(p_urls, '{}'::text[])) with ordinality as t(url, orden)
    ) u
   where u.url <> '';
end;
$f$;

-- Piezas medidas: la lista completa reemplaza a la guardada. Una pieza sin nombre
-- no se guarda. La superficie la recalcula el trigger de property_dimensions.
create or replace function public.guardar_medidas(p_propiedad uuid, p_piezas jsonb)
returns void
language plpgsql
security invoker
set search_path to ''
as $f$
begin
  if not private.can_measure_property(p_propiedad) then
    raise exception 'No puedes guardar las medidas de esta propiedad.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_piezas, '[]'::jsonb)) <> 'array' then
    raise exception 'Las piezas tienen que ser una lista.' using errcode = '22023';
  end if;

  delete from public.property_dimensions where property_id = p_propiedad;

  insert into public.property_dimensions (property_id, room_name, width, length, height, area, unit)
  select p_propiedad,
         trim(x->>'room_name'),
         (x->>'width')::numeric,
         (x->>'length')::numeric,
         (x->>'height')::numeric,
         (x->>'area')::numeric,
         coalesce(nullif(trim(x->>'unit'), ''), 'm')
    from jsonb_array_elements(coalesce(p_piezas, '[]'::jsonb)) as x
   where trim(coalesce(x->>'room_name', '')) <> '';
end;
$f$;

-- Asignar (o quitar) el escáner de una visita: scan_requests.scanner_id y
-- properties.scanned_by se mueven juntos, porque scanned_by es lo que le da
-- permiso sobre la propiedad.
create or replace function public.asignar_escaner(p_solicitud uuid, p_escaner uuid)
returns void
language plpgsql
security invoker
set search_path to ''
as $f$
declare
  v_propiedad uuid;
begin
  if not private.is_admin() then
    raise exception 'Solo la administración asigna escáneres.' using errcode = '42501';
  end if;
  if p_escaner is not null and not exists (
    select 1 from public.profiles pr
     where pr.id = p_escaner and pr.active and pr.role in ('escaner', 'administrador')
  ) then
    raise exception 'La persona elegida no es un escáner activo.' using errcode = '22023';
  end if;

  update public.scan_requests
     set scanner_id = p_escaner,
         status = case when p_escaner is null then 'solicitado' else 'agendado' end::public.scan_status
   where id = p_solicitud
  returning property_id into v_propiedad;

  if v_propiedad is null then
    raise exception 'No se encontró la solicitud de escaneo.' using errcode = 'P0002';
  end if;

  update public.properties set scanned_by = p_escaner where id = v_propiedad;
end;
$f$;

-- La app las llama por RPC con sesión: solo authenticated.
revoke all on function public.guardar_recorridos(uuid, text[]) from public, anon;
revoke all on function public.guardar_medidas(uuid, jsonb) from public, anon;
revoke all on function public.asignar_escaner(uuid, uuid) from public, anon;
grant execute on function public.guardar_recorridos(uuid, text[]) to authenticated;
grant execute on function public.guardar_medidas(uuid, jsonb) to authenticated;
grant execute on function public.asignar_escaner(uuid, uuid) to authenticated;
