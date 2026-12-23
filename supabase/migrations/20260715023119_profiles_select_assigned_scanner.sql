-- Permite que un propietario lea el perfil del escáner asignado a su solicitud
-- de escaneo (para mostrar el nombre del escáner en la ficha de su propiedad).
create policy profiles_select_assigned_scanner
on public.profiles for select to authenticated
using (
  id in (
    select scanner_id from public.scan_requests
    where requested_by = auth.uid() and scanner_id is not null
  )
);
