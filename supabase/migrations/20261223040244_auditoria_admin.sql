-- Registro de las acciones de administración (punto 27 de la revisión).
-- Hasta ahora no quedaba rastro de quién cambió el rol de alguien, lo
-- desactivó o le asignó un anuncio.
-- - La Edge Function admin-usuarios inserta una fila por acción (crear,
--   actualizar, desactivar, activar), con la clave service_role.
-- - El trigger auditar_admin registra lo que un administrador cambia con su
--   propia sesión: el perfil de otro usuario (el rol desde la tabla de /admin,
--   la foto desde su ficha) y quién posee o escanea un anuncio (owner_id,
--   scanned_by; asignar_escaner escribe este último).
-- - Las escrituras de service_role no llevan auth.uid(): el trigger las deja a
--   la Edge Function, que sabe quién la llamó. Así no hay filas dobles.
-- - Se guardan los nombres de los campos cambiados. El valor anterior y el
--   nuevo, solo de los que no son datos personales: rol, activo e ids.
-- - Solo lo leen los administradores activos. Nadie lo modifica ni lo borra por
--   la API, ni siquiera service_role: solo inserta.

create table public.auditoria_admin (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  actor uuid not null,
  accion text not null check (accion in (
    'crear_usuario', 'actualizar_usuario', 'desactivar_usuario', 'activar_usuario',
    'editar_perfil', 'editar_propiedad'
  )),
  objetivo uuid not null,
  detalle jsonb not null default '{}'::jsonb
);

comment on table public.auditoria_admin is
  'Acciones de administración: quién (actor), qué (accion, detalle) y sobre quién o qué anuncio (objetivo). Solo se inserta.';

create index auditoria_admin_objetivo on public.auditoria_admin (objetivo, creado desc);

alter table public.auditoria_admin enable row level security;

revoke all on table public.auditoria_admin from anon, authenticated, service_role;
grant select on table public.auditoria_admin to authenticated;
grant select, insert on table public.auditoria_admin to service_role;

create policy auditoria_admin_select on public.auditoria_admin
  for select to authenticated
  using ((select private.is_admin()));

create policy auditoria_admin_solo_activos on public.auditoria_admin
  as restrictive for all to authenticated
  using ((select private.is_active()))
  with check ((select private.is_active()));

create or replace function private.auditar_admin()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f$
declare
  v_actor uuid := auth.uid();
  v_campos jsonb;
begin
  -- Solo un administrador con su propia sesión (ver la cabecera).
  if v_actor is null or not private.is_admin() then
    return null;
  end if;
  -- Su propio perfil no es una acción de administración.
  if tg_table_name = 'profiles' and new.id = v_actor then
    return null;
  end if;

  select jsonb_object_agg(
           n.key,
           case when n.key in ('role', 'active', 'owner_id', 'scanned_by')
                then jsonb_build_object('de', o.value, 'a', n.value)
                else 'true'::jsonb
           end)
    into v_campos
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
   where n.value is distinct from o.value
     and case tg_table_name
           when 'properties' then n.key in ('owner_id', 'scanned_by')
           else n.key <> 'updated_at'
         end;

  if v_campos is null then
    return null;
  end if;

  insert into public.auditoria_admin (actor, accion, objetivo, detalle)
  values (
    v_actor,
    case tg_table_name when 'profiles' then 'editar_perfil' else 'editar_propiedad' end,
    new.id,
    jsonb_build_object('campos', v_campos)
  );
  return null;
end;
$f$;

revoke all on function private.auditar_admin() from public, anon, authenticated;

create trigger profiles_auditar_admin
  after update on public.profiles
  for each row execute function private.auditar_admin();

create trigger properties_auditar_admin
  after update of owner_id, scanned_by on public.properties
  for each row execute function private.auditar_admin();
