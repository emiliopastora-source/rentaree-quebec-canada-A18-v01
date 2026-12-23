-- Búsqueda del listado en la base: filtra, ordena (también por distancia) y
-- pagina. Antes el navegador pedía todos los anuncios y él mismo ordenaba y
-- aplicaba «solo escaneados», lo que no escala.
-- - SECURITY INVOKER: RLS decide qué filas ve cada uno (anon, las disponibles).
-- - Lee solo las columnas públicas, las que anon tiene concedidas
--   (lectura_publica_anon), nunca el contacto: las tarjetas no lo usan. Una
--   columna nueva de properties que deban ver las tarjetas se añade aquí y en
--   esa concesión.
-- - Devuelve { total, propiedades }: total es el número de anuncios que cumplen
--   los filtros; propiedades, la página pedida, en orden.
-- - p_orden: recientes, cerca (con p_lat y p_lng; sin ellos, recientes),
--   precio-asc o precio-desc. Sin precio o sin coordenadas, al final. Empate:
--   los más recientes primero.
-- - p_cantidad null = todas. p_medios false = sin fotos ni piezas (pines del mapa).
create or replace function public.buscar_propiedades(
  p_texto text default null,
  p_tipos text[] default null,
  p_precio_min numeric default null,
  p_precio_max numeric default null,
  p_solo_mias boolean default false,
  p_solo_escaneadas boolean default false,
  p_orden text default 'recientes',
  p_lat double precision default null,
  p_lng double precision default null,
  p_excluir uuid default null,
  p_desde integer default 0,
  p_cantidad integer default null,
  p_medios boolean default true
)
returns jsonb
language plpgsql
stable
security invoker
set search_path to ''
as $f$
declare
  v_texto text := nullif(trim(coalesce(p_texto, '')), '');
  v_patron text;
  v_orden text := coalesce(p_orden, 'recientes');
  v_cerca boolean;
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  v_resultado jsonb;
begin
  if v_orden not in ('recientes', 'cerca', 'precio-asc', 'precio-desc') then
    raise exception 'Orden desconocido: %', v_orden using errcode = '22023';
  end if;
  if p_cantidad is not null and p_cantidad < 1 then
    raise exception 'La cantidad tiene que ser al menos 1.' using errcode = '22023';
  end if;
  v_cerca := v_orden = 'cerca' and p_lat is not null and p_lng is not null;
  -- El texto se busca tal cual: % y _ no son comodines.
  if v_texto is not null then
    v_patron := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtradas as (
    select p.id, p.expediente, p.owner_id, p.property_type, p.status, p.title, p.description,
           p.price, p.currency, p.bedrooms, p.bathrooms, p.area, p.area_unit,
           p.unit_number, p.street, p.city, p.province, p.postal_code, p.country, p.neighbourhood,
           p.latitude, p.longitude, p.scanned_by, p.created_at, p.updated_at,
           -- Distancia en km (haversine), solo para ordenar.
           case when v_cerca and p.latitude is not null and p.longitude is not null then
             12742 * asin(sqrt(
               power(sin(radians(p.latitude - p_lat) / 2), 2)
               + cos(radians(p_lat)) * cos(radians(p.latitude)) * power(sin(radians(p.longitude - p_lng) / 2), 2)
             ))
           end as distancia
      from public.properties p
     where case when p_solo_mias then p.owner_id = auth.uid() else p.status = 'disponible' end
       and (p_tipos is null or cardinality(p_tipos) = 0 or p.property_type = any (p_tipos::public.property_type[]))
       and (p_precio_min is null or p.price >= p_precio_min)
       and (p_precio_max is null or p.price <= p_precio_max)
       and (p_excluir is null or p.id <> p_excluir)
       and (v_patron is null or p.city ilike v_patron or p.street ilike v_patron or p.neighbourhood ilike v_patron)
       and (not p_solo_escaneadas
            or exists (select 1 from public.property_dimensions d where d.property_id = p.id)
            or exists (select 1 from public.property_media m where m.property_id = p.id and m.media_type = 'tour_3d'))
  ),
  numeradas as (
    select f.*,
           row_number() over (order by
             f.distancia asc nulls last,
             case when v_orden = 'precio-asc' then f.price end asc nulls last,
             case when v_orden = 'precio-desc' then f.price end desc nulls last,
             f.created_at desc, f.id) as n
      from filtradas f
  )
  select jsonb_build_object(
           'total', (select count(*) from filtradas),
           'propiedades', coalesce(jsonb_agg(
             (to_jsonb(x) - 'distancia' - 'n')
             || case when p_medios then jsonb_build_object(
                  'property_media', coalesce((
                    select jsonb_agg(jsonb_build_object(
                             'storage_path', m.storage_path, 'media_type', m.media_type,
                             'sort_order', m.sort_order, 'embed_url', m.embed_url) order by m.sort_order)
                      from public.property_media m where m.property_id = x.id), '[]'::jsonb),
                  'property_dimensions', coalesce((
                    select jsonb_agg(jsonb_build_object('id', d.id))
                      from public.property_dimensions d where d.property_id = x.id), '[]'::jsonb))
                else '{}'::jsonb end
             order by x.n), '[]'::jsonb))
    into v_resultado
    from numeradas x
   where x.n > v_desde and (p_cantidad is null or x.n <= v_desde + p_cantidad);

  return v_resultado;
end;
$f$;

-- La llaman el listado y la ficha (cercanas), con sesión o sin ella.
revoke all on function public.buscar_propiedades(text, text[], numeric, numeric, boolean, boolean, text,
  double precision, double precision, uuid, integer, integer, boolean) from public;
grant execute on function public.buscar_propiedades(text, text[], numeric, numeric, boolean, boolean, text,
  double precision, double precision, uuid, integer, integer, boolean) to anon, authenticated;
