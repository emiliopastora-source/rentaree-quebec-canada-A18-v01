-- Migración avatar_google
-- Quien entra con Google ve por defecto la foto de su cuenta de Google. Si sube
-- una foto propia (profiles.avatar_path), esa manda; si la quita, vuelve la de Google.
-- La URL sale de auth.identities (identity_data), que escribe Auth con los datos
-- de Google en cada inicio de sesión. NO de raw_user_meta_data: ese lo puede
-- reescribir el propio usuario con auth.updateUser({ data }).

alter table public.profiles add column if not exists provider_avatar_url text;
comment on column public.profiles.provider_avatar_url is
  'Foto de la cuenta de Google (sincronizada desde auth.identities en cada inicio de sesión). La foto propia (avatar_path) tiene prioridad.';

alter table public.profiles add constraint profiles_provider_avatar_url_google check (
  provider_avatar_url is null
  or (provider_avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/' and length(provider_avatar_url) <= 1000)
);

create or replace function private.sincronizar_foto_google()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
begin
  if new.provider <> 'google' then
    return new;
  end if;
  v_url := coalesce(new.identity_data->>'avatar_url', new.identity_data->>'picture');
  if v_url is null
     or v_url !~ '^https://lh[0-9]+\.googleusercontent\.com/'
     or length(v_url) > 1000 then
    v_url := null;
  end if;
  begin
    update public.profiles
       set provider_avatar_url = v_url
     where id = new.user_id
       and provider_avatar_url is distinct from v_url;
  exception when others then
    raise warning 'sincronizar_foto_google: %', sqlerrm;
  end;
  return new;
end;
$$;
revoke execute on function private.sincronizar_foto_google() from public, anon, authenticated;

create trigger on_identity_foto_google
  after insert or update of identity_data on auth.identities
  for each row execute function private.sincronizar_foto_google();

create or replace function public.protect_role_change()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
  -- La foto de Google la copia el inicio de sesión con Google, no la API.
  if new.provider_avatar_url is distinct from old.provider_avatar_url then
    raise exception 'La foto de Google solo se sincroniza desde el inicio de sesión con Google.';
  end if;
  return new;
end;
$function$;

update public.profiles p
   set provider_avatar_url = i.url
  from (
    select distinct on (user_id) user_id,
           coalesce(identity_data->>'avatar_url', identity_data->>'picture') as url
      from auth.identities
     where provider = 'google'
     order by user_id, updated_at desc
  ) i
 where p.id = i.user_id
   and i.url ~ '^https://lh[0-9]+\.googleusercontent\.com/'
   and length(i.url) <= 1000;
