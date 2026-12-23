-- Las funciones de trigger no se llaman por la API: PostgREST las exponía en
-- /rest/v1/rpc. Sin EXECUTE siguen disparándose: PostgreSQL no comprueba ese
-- permiso al ejecutar un trigger, solo al crearlo.
revoke execute on function public.generate_expediente() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.protect_role_change() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- search_path fijo (lint 0011). now() vive en pg_catalog, que siempre se busca.
alter function public.set_updated_at() set search_path = '';
