-- Huella de la estructura de la base: una fila por categoría, con cuántos elementos tiene y un md5 de todos ellos.
-- Se ejecuta igual en producción (MCP execute_sql) y en una base reconstruida con esquema.sql + plataforma.sql;
-- si una categoría difiere, se listan sus líneas (cambiando el select final) para ver cuáles.
-- Cubre public y private, las políticas de storage, los dos triggers de la app en auth, los buckets y los
-- permisos de anon, authenticated y service_role. No mira datos.
with partes(cat, linea) as (
  select 'columnas', format('%s.%s.%s %s %s %s', table_schema, table_name, column_name, data_type, is_nullable, column_default)
  from information_schema.columns where table_schema in ('public', 'private')
  union all
  select 'restricciones', format('%s %s %s', conrelid::regclass, conname, pg_get_constraintdef(oid))
  from pg_constraint where connamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all
  select 'indices', pg_get_indexdef(i.indexrelid)
  from pg_index i join pg_class c on c.oid = i.indexrelid
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all
  select 'funciones', format('%s.%s(%s) %s %s %s %s %s', pronamespace::regnamespace, proname, pg_get_function_identity_arguments(oid),
    md5(prosrc), prosecdef, provolatile, proconfig, pg_get_function_result(oid))
  from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
  union all
  select 'triggers', pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where not t.tgisinternal and (c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
    or t.tgname in ('on_auth_user_created', 'on_identity_foto_google'))
  union all
  select 'politicas', format('%s.%s %s %s %s %s %s %s', schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check)
  from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'rls', format('%s %s %s', oid::regclass, relrowsecurity, relforcerowsecurity)
  from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all
  select 'permisos_tablas', format('%s.%s %s %s', table_schema, table_name, grantee, privilege_type)
  from information_schema.role_table_grants
  where table_schema in ('public', 'private') and grantee in ('anon', 'authenticated', 'service_role')
  union all
  select 'permisos_columnas', format('%s.%s.%s %s %s', table_schema, table_name, column_name, grantee, privilege_type)
  from information_schema.column_privileges
  where table_schema = 'public' and grantee = 'anon'
  union all
  select 'permisos_funciones', format('%s.%s(%s) %s', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), r.rolname)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  where n.nspname in ('public', 'private') and has_function_privilege(r.rolname, p.oid, 'execute')
  union all
  select 'permisos_esquemas', format('%s %s %s', n.nspname, r.rolname, has_schema_privilege(r.rolname, n.oid, 'usage'))
  from pg_namespace n cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  where n.nspname in ('public', 'private')
  union all
  select 'publicacion', format('%s.%s', schemaname, tablename)
  from pg_publication_tables where pubname = 'supabase_realtime'
  union all
  select 'enums', format('%s %s', t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder))
  from pg_type t join pg_enum e on e.enumtypid = t.oid
  where t.typnamespace = 'public'::regnamespace group by t.typname
  union all
  select 'buckets', format('%s %s %s %s %s', id, name, public, file_size_limit, allowed_mime_types)
  from storage.buckets
  union all
  select 'extensiones', format('%s @%s', extname, extnamespace::regnamespace)
  from pg_extension
)
select cat, count(*) as n, md5(string_agg(linea, E'\n' order by linea)) as huella
from partes group by cat order by cat;
