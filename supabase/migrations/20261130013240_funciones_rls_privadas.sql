-- Las funciones auxiliares de RLS salen del esquema expuesto (public) a
-- private, que PostgREST no publica: dejan de poder llamarse por /rest/v1/rpc
-- (lints 0028/0029). Las políticas las referencian por OID y siguen igual.
-- authenticated conserva USAGE y EXECUTE: RLS, Realtime y Storage evalúan las
-- políticas con ese rol.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

alter function public.is_admin() set schema private;
alter function public.is_active() set schema private;
alter function public.has_role(public.user_role[]) set schema private;
alter function public.can_edit_property(uuid) set schema private;
alter function public.can_view_property(uuid) set schema private;
alter function public.can_edit_property_path(text) set schema private;

-- Cuerpos que nombran a otra función por texto: se reescriben con private.
create or replace function private.can_edit_property(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.owner_id = auth.uid() or p.scanned_by = auth.uid() or private.is_admin())
  );
$$;

create or replace function private.can_view_property(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.status = 'disponible' or p.owner_id = auth.uid() or private.is_admin())
  );
$$;

create or replace function private.can_edit_property_path(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.can_edit_property(split_part(p_name, '/', 1)::uuid)
    else false
  end;
$$;

create or replace function public.protect_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.role is distinct from old.role and not private.is_admin() then
    raise exception 'No tienes permiso para cambiar el rol de acceso.';
  end if;
  if new.active is distinct from old.active then
    if not private.is_admin() then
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

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
