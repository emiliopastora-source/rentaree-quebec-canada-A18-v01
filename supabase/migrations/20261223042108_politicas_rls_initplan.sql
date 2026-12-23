-- Políticas RLS más baratas (avisos de rendimiento de Supabase, 2026-12-23).
-- - auth.uid() y private.is_admin() dentro de (select ...) se evalúan una vez
--   por consulta (un InitPlan), no una vez por fila. Las filas que deja ver o
--   escribir cada política son las mismas: solo cambia el coste, que crece con
--   el número de anuncios y visitas.
-- - private.can_edit_property(property_id) depende de la fila y se queda igual.
-- - Se indexan las dos claves foráneas que las políticas y los joins usan sin
--   índice: properties.scanned_by y scan_requests.requested_by.

alter policy profiles_update on public.profiles
  using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));

alter policy properties_insert on public.properties
  with check (owner_id = (select auth.uid()));

alter policy properties_select on public.properties
  using (
    status = 'disponible'::public.property_status
    or owner_id = (select auth.uid())
    or scanned_by = (select auth.uid())
    or (select private.is_admin())
  );

alter policy properties_update on public.properties
  using (owner_id = (select auth.uid()) or scanned_by = (select auth.uid()) or (select private.is_admin()))
  with check (owner_id = (select auth.uid()) or scanned_by = (select auth.uid()) or (select private.is_admin()));

alter policy scan_select on public.scan_requests
  using (requested_by = (select auth.uid()) or scanner_id = (select auth.uid()) or (select private.is_admin()));

alter policy scan_update on public.scan_requests
  using (scanner_id = (select auth.uid()) or (select private.is_admin()))
  with check (scanner_id = (select auth.uid()) or (select private.is_admin()));

alter policy scan_insert on public.scan_requests
  with check (requested_by = (select auth.uid()) and private.can_edit_property(property_id));

alter policy scan_delete on public.scan_requests
  using ((select private.is_admin()));

create index if not exists idx_properties_scanned_by on public.properties (scanned_by);
create index if not exists idx_scan_requested_by on public.scan_requests (requested_by);
