-- Lectura de perfiles (revisión, 2026-12-23).
-- - profiles_select dejaba a CUALQUIER escáner leer el perfil de todos los
--   usuarios: nombre, correo y teléfono. Ninguna pantalla lo necesita: el panel
--   del escáner muestra el contacto del anuncio (properties.contact_*), no el
--   perfil de nadie. Ahora un escáner lee solo el suyo, como un cliente.
-- - Se funde con profiles_select_assigned_scanner (quien pidió una visita lee el
--   perfil del escáner asignado), que se borra: dos políticas permisivas para
--   la misma orden se evalúan las dos en cada consulta.
-- - auth.uid() y private.is_admin() van dentro de (select ...): Postgres los
--   calcula una vez por consulta, no una vez por fila (aviso auth_rls_initplan).

alter policy profiles_select on public.profiles
  using (
    id = (select auth.uid())
    or (select private.is_admin())
    or id in (
      select sr.scanner_id
        from public.scan_requests sr
       where sr.requested_by = (select auth.uid())
         and sr.scanner_id is not null
    )
  );

drop policy profiles_select_assigned_scanner on public.profiles;
