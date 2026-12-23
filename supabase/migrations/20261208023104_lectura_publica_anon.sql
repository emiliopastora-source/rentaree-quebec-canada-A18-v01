-- Visitantes sin sesión (rol anon): ven la carte vivante, el listado y la ficha.
-- Leen los anuncios disponibles con sus medios y sus medidas, pero no el
-- contacto del anuncio (alquilar exige sesión) y no escriben nada.

-- 1. Sin escritura para anon. RLS ya la negaba (no hay políticas para anon);
--    esto la quita también de los privilegios.
revoke insert, update, delete, truncate
  on public.properties, public.property_media, public.property_dimensions, public.scan_requests
  from anon;

-- 2. properties: anon lee todas las columnas menos las cuatro del contacto.
--    Una columna nueva no se concede sola a anon: hay que añadirla aquí.
revoke select on public.properties from anon;
grant select (
  id, expediente, owner_id, property_type, status, title, description,
  price, currency, bedrooms, bathrooms, area, area_unit,
  unit_number, street, city, province, postal_code, country, neighbourhood,
  latitude, longitude, scanned_by, created_at, updated_at
) on public.properties to anon;

-- 3. Solo lo disponible. Las de medios y medidas no usan los helpers de
--    private (anon no tiene USAGE ahí): la subconsulta pasa por la RLS de
--    properties para anon, que ya limita a 'disponible'.
create policy properties_select_publico on public.properties
  for select to anon
  using (status = 'disponible');

create policy media_select_publico on public.property_media
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_media.property_id and p.status = 'disponible'
  ));

create policy dimensions_select_publico on public.property_dimensions
  for select to anon
  using (exists (
    select 1 from public.properties p
    where p.id = property_dimensions.property_id and p.status = 'disponible'
  ));
