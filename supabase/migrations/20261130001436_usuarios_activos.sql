-- Baja lógica de usuarios: un administrador desactiva (no borra) a un usuario.
-- La Edge Function admin-usuarios además lo banea en Auth; esto es la segunda
-- capa, en la base: un usuario inactivo no lee ni escribe nada.

alter table public.profiles add column if not exists active boolean not null default true;

-- ¿El usuario que hace la consulta está activo? Sin perfil = no.
create or replace function public.is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.active from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.is_active() from public, anon;
grant execute on function public.is_active() to authenticated;

-- Políticas RESTRICTIVAS: se suman (AND) a las permisivas existentes, sin tocarlas.
-- (select ...) hace que la función se evalúe una vez por consulta, no por fila.
create policy properties_solo_activos on public.properties
  as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

create policy media_solo_activos on public.property_media
  as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

create policy dimensions_solo_activos on public.property_dimensions
  as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

create policy scan_solo_activos on public.scan_requests
  as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

-- Perfiles: el inactivo sigue leyendo SU fila (la app la lee para saber que
-- está desactivado y mostrar el aviso), pero no puede modificar nada.
create policy profiles_activos_select on public.profiles
  as restrictive for select to authenticated
  using ((select public.is_active()) or id = (select auth.uid()));

create policy profiles_activos_update on public.profiles
  as restrictive for update to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

create policy storage_solo_activos on storage.objects
  as restrictive for all to authenticated
  using ((select public.is_active())) with check ((select public.is_active()));

-- Campos que solo cambia la administración. Con la service_role (Edge Function)
-- auth.uid() es null y el trigger no interviene.
create or replace function public.protect_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'No tienes permiso para cambiar el rol de acceso.';
  end if;
  if new.active is distinct from old.active then
    if not public.is_admin() then
      raise exception 'No tienes permiso para activar o desactivar usuarios.';
    end if;
    if new.id = auth.uid() then
      raise exception 'No puedes desactivar tu propia cuenta.';
    end if;
  end if;
  -- El correo de acceso vive en Auth: el del perfil solo lo sincroniza la Edge Function.
  if new.email is distinct from old.email then
    raise exception 'El correo de acceso solo se cambia desde la administración.';
  end if;
  return new;
end;
$$;
