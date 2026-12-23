-- Esquema de producción de Rentaree (public y private), volcado con «supabase db dump».
-- Es una foto, no una migración: los cambios se hacen con una migración en supabase/migrations/ y luego se
-- regenera este archivo con «node scripts/esquema-base.mjs». No se edita a mano.
-- Para reconstruir una base: este archivo y después plataforma.sql (ver CLAUDE.md, sección Supabase).

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."ca_province" AS ENUM (
    'AB',
    'BC',
    'MB',
    'NB',
    'NL',
    'NS',
    'NT',
    'NU',
    'ON',
    'PE',
    'QC',
    'SK',
    'YT'
);


ALTER TYPE "public"."ca_province" OWNER TO "postgres";


CREATE TYPE "public"."media_type" AS ENUM (
    'photo',
    'video_3d',
    'tour_3d',
    'floor_plan'
);


ALTER TYPE "public"."media_type" OWNER TO "postgres";


CREATE TYPE "public"."property_status" AS ENUM (
    'borrador',
    'disponible',
    'alquilada',
    'inactiva'
);


ALTER TYPE "public"."property_status" OWNER TO "postgres";


CREATE TYPE "public"."property_type" AS ENUM (
    'cuarto',
    'casa',
    'apartamento',
    'edificio',
    'comercial',
    'condominio',
    'otro'
);


ALTER TYPE "public"."property_type" OWNER TO "postgres";


CREATE TYPE "public"."scan_status" AS ENUM (
    'solicitado',
    'agendado',
    'completado',
    'cancelado'
);


ALTER TYPE "public"."scan_status" OWNER TO "postgres";


CREATE TYPE "public"."user_role" AS ENUM (
    'cliente',
    'escaner',
    'administrador'
);


ALTER TYPE "public"."user_role" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."auditar_admin"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "private"."auditar_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_edit_property"("p_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.owner_id = auth.uid() or p.scanned_by = auth.uid() or private.is_admin())
  );
$$;


ALTER FUNCTION "private"."can_edit_property"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_edit_property_path"("p_name" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  select case
    when split_part(p_name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.can_edit_property(split_part(p_name, '/', 1)::uuid)
    else false
  end;
$_$;


ALTER FUNCTION "private"."can_edit_property_path"("p_name" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "private"."can_edit_property_path"("p_name" "text") IS 'Storage: true si quien llama puede editar la propiedad cuya carpeta encabeza la ruta (dueño, escáner asignado o administrador).';



CREATE OR REPLACE FUNCTION "private"."can_measure_property"("p_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.scanned_by = auth.uid() or private.is_admin())
  );
$$;


ALTER FUNCTION "private"."can_measure_property"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_view_property"("p_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.properties p
    where p.id = p_id
      and (p.status = 'disponible' or p.owner_id = auth.uid() or p.scanned_by = auth.uid() or private.is_admin())
  );
$$;


ALTER FUNCTION "private"."can_view_property"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_role"("roles" "public"."user_role"[]) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = any(roles)
  );
$$;


ALTER FUNCTION "private"."has_role"("roles" "public"."user_role"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_active"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce((select p.active from public.profiles p where p.id = auth.uid()), false);
$$;


ALTER FUNCTION "private"."is_active"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'administrador'
  );
$$;


ALTER FUNCTION "private"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."proteger_columnas_propiedad"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.expediente := null;
    if new.scanned_by is not null and not private.is_admin() then
      raise exception 'Solo la administración asigna el escáner de una propiedad.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.expediente is distinct from old.expediente then
    raise exception 'El expediente no se puede cambiar.' using errcode = '42501';
  end if;
  if new.owner_id is distinct from old.owner_id and not private.is_admin() then
    raise exception 'Solo la administración cambia el propietario de una propiedad.'
      using errcode = '42501';
  end if;
  if new.scanned_by is distinct from old.scanned_by and not private.is_admin() then
    raise exception 'Solo la administración asigna el escáner de una propiedad.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."proteger_columnas_propiedad"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."proteger_columnas_solicitud"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if auth.uid() is null or private.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.scanner_id is not null or new.scheduled_at is not null or new.status <> 'solicitado' then
      raise exception 'Solo la administración asigna y agenda las visitas de escaneo.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.property_id is distinct from old.property_id
     or new.requested_by is distinct from old.requested_by
     or new.scanner_id is distinct from old.scanner_id then
    raise exception 'Solo la administración cambia la propiedad, el solicitante o el escáner de una visita.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."proteger_columnas_solicitud"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."proteger_superficie_medida"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_total numeric;
begin
  if new.area is not distinct from old.area and new.area_unit is not distinct from old.area_unit then
    return new;
  end if;
  select round(sum(d.area), 2) into v_total
    from public.property_dimensions d
   where d.property_id = new.id;
  if v_total > 0 then
    new.area := v_total;
    new.area_unit := 'm2';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."proteger_superficie_medida"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."recalcular_superficie"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_ids uuid[] := '{}';
  v_id uuid;
  v_total numeric;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    v_ids := v_ids || array(select distinct n.property_id from nuevas n);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    v_ids := v_ids || array(select distinct v.property_id from viejas v);
  end if;

  for v_id in select distinct x from unnest(v_ids) as x loop
    select round(sum(d.area), 2) into v_total
      from public.property_dimensions d
     where d.property_id = v_id;
    update public.properties
       set area = case when v_total > 0 then v_total else area end,
           area_unit = case when v_total > 0 then 'm2' else area_unit end
     where id = v_id;
  end loop;
  return null;
end;
$$;


ALTER FUNCTION "private"."recalcular_superficie"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."sincronizar_foto_google"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "private"."sincronizar_foto_google"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."asignar_escaner"("p_solicitud" "uuid", "p_escaner" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_propiedad uuid;
begin
  if not private.is_admin() then
    raise exception 'Solo la administración asigna escáneres.' using errcode = '42501';
  end if;
  if p_escaner is not null and not exists (
    select 1 from public.profiles pr
     where pr.id = p_escaner and pr.active and pr.role in ('escaner', 'administrador')
  ) then
    raise exception 'La persona elegida no es un escáner activo.' using errcode = '22023';
  end if;

  update public.scan_requests
     set scanner_id = p_escaner,
         status = case when p_escaner is null then 'solicitado' else 'agendado' end::public.scan_status
   where id = p_solicitud
  returning property_id into v_propiedad;

  if v_propiedad is null then
    raise exception 'No se encontró la solicitud de escaneo.' using errcode = 'P0002';
  end if;

  update public.properties set scanned_by = p_escaner where id = v_propiedad;
end;
$$;


ALTER FUNCTION "public"."asignar_escaner"("p_solicitud" "uuid", "p_escaner" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."buscar_propiedades"("p_texto" "text" DEFAULT NULL::"text", "p_tipos" "text"[] DEFAULT NULL::"text"[], "p_precio_min" numeric DEFAULT NULL::numeric, "p_precio_max" numeric DEFAULT NULL::numeric, "p_solo_mias" boolean DEFAULT false, "p_solo_escaneadas" boolean DEFAULT false, "p_orden" "text" DEFAULT 'recientes'::"text", "p_lat" double precision DEFAULT NULL::double precision, "p_lng" double precision DEFAULT NULL::double precision, "p_excluir" "uuid" DEFAULT NULL::"uuid", "p_desde" integer DEFAULT 0, "p_cantidad" integer DEFAULT NULL::integer, "p_medios" boolean DEFAULT true) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_texto text := nullif(trim(coalesce(p_texto, '')), '');
  v_patron text;
  v_orden text := coalesce(p_orden, 'recientes');
  v_cerca boolean;
  v_desde integer := greatest(coalesce(p_desde, 0), 0);
  v_resultado jsonb;
begin
  if v_orden not in ('recientes', 'cerca', 'precio-asc', 'precio-desc') then
    raise exception 'Orden desconocido: %', v_orden using errcode = '22023';
  end if;
  if p_cantidad is not null and p_cantidad < 1 then
    raise exception 'La cantidad tiene que ser al menos 1.' using errcode = '22023';
  end if;
  v_cerca := v_orden = 'cerca' and p_lat is not null and p_lng is not null;
  -- El texto se busca tal cual: % y _ no son comodines.
  if v_texto is not null then
    v_patron := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtradas as (
    select p.id, p.expediente, p.owner_id, p.property_type, p.status, p.title, p.description,
           p.price, p.currency, p.bedrooms, p.bathrooms, p.area, p.area_unit,
           p.unit_number, p.street, p.city, p.province, p.postal_code, p.country, p.neighbourhood,
           p.latitude, p.longitude, p.scanned_by, p.created_at, p.updated_at,
           -- Distancia en km (haversine), solo para ordenar.
           case when v_cerca and p.latitude is not null and p.longitude is not null then
             12742 * asin(sqrt(
               power(sin(radians(p.latitude - p_lat) / 2), 2)
               + cos(radians(p_lat)) * cos(radians(p.latitude)) * power(sin(radians(p.longitude - p_lng) / 2), 2)
             ))
           end as distancia
      from public.properties p
     where case when p_solo_mias then p.owner_id = auth.uid() else p.status = 'disponible' end
       and (p_tipos is null or cardinality(p_tipos) = 0 or p.property_type = any (p_tipos::public.property_type[]))
       and (p_precio_min is null or p.price >= p_precio_min)
       and (p_precio_max is null or p.price <= p_precio_max)
       and (p_excluir is null or p.id <> p_excluir)
       and (v_patron is null or p.city ilike v_patron or p.street ilike v_patron or p.neighbourhood ilike v_patron)
       and (not p_solo_escaneadas
            or exists (select 1 from public.property_dimensions d where d.property_id = p.id)
            or exists (select 1 from public.property_media m where m.property_id = p.id and m.media_type = 'tour_3d'))
  ),
  numeradas as (
    select f.*,
           row_number() over (order by
             f.distancia asc nulls last,
             case when v_orden = 'precio-asc' then f.price end asc nulls last,
             case when v_orden = 'precio-desc' then f.price end desc nulls last,
             f.created_at desc, f.id) as n
      from filtradas f
  )
  select jsonb_build_object(
           'total', (select count(*) from filtradas),
           'propiedades', coalesce(jsonb_agg(
             (to_jsonb(x) - 'distancia' - 'n')
             || case when p_medios then jsonb_build_object(
                  'property_media', coalesce((
                    select jsonb_agg(jsonb_build_object(
                             'storage_path', m.storage_path, 'media_type', m.media_type,
                             'sort_order', m.sort_order, 'embed_url', m.embed_url) order by m.sort_order)
                      from public.property_media m where m.property_id = x.id), '[]'::jsonb),
                  'property_dimensions', coalesce((
                    select jsonb_agg(jsonb_build_object('id', d.id))
                      from public.property_dimensions d where d.property_id = x.id), '[]'::jsonb))
                else '{}'::jsonb end
             order by x.n), '[]'::jsonb))
    into v_resultado
    from numeradas x
   where x.n > v_desde and (p_cantidad is null or x.n <= v_desde + p_cantidad);

  return v_resultado;
end;
$$;


ALTER FUNCTION "public"."buscar_propiedades"("p_texto" "text", "p_tipos" "text"[], "p_precio_min" numeric, "p_precio_max" numeric, "p_solo_mias" boolean, "p_solo_escaneadas" boolean, "p_orden" "text", "p_lat" double precision, "p_lng" double precision, "p_excluir" "uuid", "p_desde" integer, "p_cantidad" integer, "p_medios" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_expediente"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_date_key text := to_char(now() at time zone 'America/Toronto', 'YYYYMM-DD');
  v_seq int;
begin
  if new.expediente is not null then
    return new;
  end if;

  insert into public.expediente_counters (date_key, last_seq)
  values (v_date_key, 1)
  on conflict (date_key)
    do update set last_seq = public.expediente_counters.last_seq + 1
  returning last_seq into v_seq;

  new.expediente := 'EXP-' || v_date_key || '-' || lpad(v_seq::text, 4, '0');
  return new;
end;
$$;


ALTER FUNCTION "public"."generate_expediente"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guardar_medidas"("p_propiedad" "uuid", "p_piezas" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not private.can_measure_property(p_propiedad) then
    raise exception 'No puedes guardar las medidas de esta propiedad.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_piezas, '[]'::jsonb)) <> 'array' then
    raise exception 'Las piezas tienen que ser una lista.' using errcode = '22023';
  end if;

  delete from public.property_dimensions where property_id = p_propiedad;

  insert into public.property_dimensions (property_id, room_name, width, length, height, area, unit)
  select p_propiedad,
         trim(x->>'room_name'),
         (x->>'width')::numeric,
         (x->>'length')::numeric,
         (x->>'height')::numeric,
         (x->>'area')::numeric,
         coalesce(nullif(trim(x->>'unit'), ''), 'm')
    from jsonb_array_elements(coalesce(p_piezas, '[]'::jsonb)) as x
   where trim(coalesce(x->>'room_name', '')) <> '';
end;
$$;


ALTER FUNCTION "public"."guardar_medidas"("p_propiedad" "uuid", "p_piezas" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guardar_recorridos"("p_propiedad" "uuid", "p_urls" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not private.can_measure_property(p_propiedad) then
    raise exception 'No puedes guardar los recorridos de esta propiedad.' using errcode = '42501';
  end if;

  delete from public.property_media
   where property_id = p_propiedad and media_type = 'tour_3d';

  insert into public.property_media (property_id, media_type, embed_url, sort_order)
  select p_propiedad, 'tour_3d'::public.media_type, u.url, (row_number() over (order by u.orden) - 1)::int
    from (
      select trim(t.url) as url, t.orden
        from unnest(coalesce(p_urls, '{}'::text[])) with ordinality as t(url, orden)
    ) u
   where u.url <> '';
end;
$$;


ALTER FUNCTION "public"."guardar_recorridos"("p_propiedad" "uuid", "p_urls" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_full  text := coalesce(new.raw_user_meta_data->>'full_name',
                           new.raw_user_meta_data->>'name', '');
  v_first text;
  v_last  text;
begin
  v_first := coalesce(
    new.raw_user_meta_data->>'first_name',
    new.raw_user_meta_data->>'given_name',
    nullif(split_part(v_full, ' ', 1), ''),
    ''
  );
  v_last := coalesce(
    new.raw_user_meta_data->>'last_name',
    new.raw_user_meta_data->>'family_name',
    nullif(trim(substring(v_full from position(' ' in v_full))), ''),
    ''
  );

  insert into public.profiles (id, first_name, last_name, email, phone, role)
  values (
    new.id,
    v_first,
    v_last,
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    'cliente'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_role_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
$$;


ALTER FUNCTION "public"."protect_role_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin new.updated_at := now(); return new; end;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."auditoria_admin" (
    "id" bigint NOT NULL,
    "creado" timestamp with time zone DEFAULT "now"() NOT NULL,
    "actor" "uuid" NOT NULL,
    "accion" "text" NOT NULL,
    "objetivo" "uuid" NOT NULL,
    "detalle" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "auditoria_admin_accion_check" CHECK (("accion" = ANY (ARRAY['crear_usuario'::"text", 'actualizar_usuario'::"text", 'desactivar_usuario'::"text", 'activar_usuario'::"text", 'editar_perfil'::"text", 'editar_propiedad'::"text"])))
);


ALTER TABLE "public"."auditoria_admin" OWNER TO "postgres";


COMMENT ON TABLE "public"."auditoria_admin" IS 'Acciones de administración: quién (actor), qué (accion, detalle) y sobre quién o qué anuncio (objetivo). Solo se inserta.';



ALTER TABLE "public"."auditoria_admin" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."auditoria_admin_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."expediente_counters" (
    "date_key" "text" NOT NULL,
    "last_seq" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."expediente_counters" OWNER TO "postgres";


COMMENT ON TABLE "public"."expediente_counters" IS 'Contador diario del expediente (EXP-YYYYMM-DD-NNNN). Solo lo usa el trigger generate_expediente; sin acceso desde la API.';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "first_name" "text" DEFAULT ''::"text" NOT NULL,
    "last_name" "text" DEFAULT ''::"text" NOT NULL,
    "email" "text" NOT NULL,
    "phone" "text" DEFAULT ''::"text" NOT NULL,
    "role" "public"."user_role" DEFAULT 'cliente'::"public"."user_role" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "language" "text",
    "active" boolean DEFAULT true NOT NULL,
    "avatar_path" "text",
    "provider_avatar_url" "text",
    CONSTRAINT "profiles_avatar_path_propio" CHECK ((("avatar_path" IS NULL) OR (("split_part"("avatar_path", '/'::"text", 1) = ("id")::"text") AND ("length"("avatar_path") <= 200)))),
    CONSTRAINT "profiles_language_check" CHECK (("language" = ANY (ARRAY['fr'::"text", 'en'::"text", 'es'::"text"]))),
    CONSTRAINT "profiles_provider_avatar_url_google" CHECK ((("provider_avatar_url" IS NULL) OR (("provider_avatar_url" ~ '^https://lh[0-9]+\.googleusercontent\.com/'::"text") AND ("length"("provider_avatar_url") <= 1000))))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON COLUMN "public"."profiles"."avatar_path" IS 'Foto de perfil: ruta en el bucket avatars (<id de usuario>/<archivo>). Null = iniciales.';



COMMENT ON COLUMN "public"."profiles"."provider_avatar_url" IS 'Foto de la cuenta de Google (sincronizada desde auth.identities en cada inicio de sesión). La foto propia (avatar_path) tiene prioridad.';



CREATE TABLE IF NOT EXISTS "public"."properties" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "expediente" "text",
    "owner_id" "uuid" NOT NULL,
    "property_type" "public"."property_type" NOT NULL,
    "status" "public"."property_status" DEFAULT 'borrador'::"public"."property_status" NOT NULL,
    "title" "text",
    "description" "text",
    "price" numeric(10,2),
    "currency" "text" DEFAULT 'CAD'::"text" NOT NULL,
    "bedrooms" integer,
    "bathrooms" numeric(3,1),
    "area" numeric(10,2),
    "area_unit" "text" DEFAULT 'sqft'::"text",
    "contact_first_name" "text" NOT NULL,
    "contact_last_name" "text" NOT NULL,
    "contact_phone" "text" NOT NULL,
    "contact_email" "text" NOT NULL,
    "unit_number" "text",
    "street" "text" NOT NULL,
    "city" "text" DEFAULT 'Montréal'::"text" NOT NULL,
    "province" "public"."ca_province" DEFAULT 'QC'::"public"."ca_province" NOT NULL,
    "postal_code" "text" NOT NULL,
    "country" "text" DEFAULT 'Canada'::"text" NOT NULL,
    "neighbourhood" "text",
    "latitude" double precision,
    "longitude" double precision,
    "scanned_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."properties" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."property_dimensions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "property_id" "uuid" NOT NULL,
    "room_name" "text" NOT NULL,
    "area" numeric(10,2),
    "width" numeric(10,2),
    "length" numeric(10,2),
    "height" numeric(10,2),
    "unit" "text" DEFAULT 'm'::"text" NOT NULL
);


ALTER TABLE "public"."property_dimensions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."property_media" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "property_id" "uuid" NOT NULL,
    "media_type" "public"."media_type" NOT NULL,
    "storage_path" "text",
    "embed_url" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "property_media_recorrido_permitido" CHECK ((("media_type" <> 'tour_3d'::"public"."media_type") OR (("embed_url" IS NOT NULL) AND ("embed_url" ~* '^https://([a-z0-9-]+\.)*(matterport\.com|kuula\.co|poly\.cam)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'::"text"))))
);


ALTER TABLE "public"."property_media" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scan_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "property_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "scanner_id" "uuid",
    "status" "public"."scan_status" DEFAULT 'solicitado'::"public"."scan_status" NOT NULL,
    "scheduled_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."scan_requests" OWNER TO "postgres";


ALTER TABLE ONLY "public"."auditoria_admin"
    ADD CONSTRAINT "auditoria_admin_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."expediente_counters"
    ADD CONSTRAINT "expediente_counters_pkey" PRIMARY KEY ("date_key");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."properties"
    ADD CONSTRAINT "properties_expediente_key" UNIQUE ("expediente");



ALTER TABLE ONLY "public"."properties"
    ADD CONSTRAINT "properties_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."property_dimensions"
    ADD CONSTRAINT "property_dimensions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."property_media"
    ADD CONSTRAINT "property_media_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."scan_requests"
    ADD CONSTRAINT "scan_requests_pkey" PRIMARY KEY ("id");



CREATE INDEX "auditoria_admin_objetivo" ON "public"."auditoria_admin" USING "btree" ("objetivo", "creado" DESC);



CREATE INDEX "idx_dimensions_property" ON "public"."property_dimensions" USING "btree" ("property_id");



CREATE INDEX "idx_media_property" ON "public"."property_media" USING "btree" ("property_id");



CREATE INDEX "idx_properties_city_trgm" ON "public"."properties" USING "gin" ("city" "extensions"."gin_trgm_ops");



CREATE INDEX "idx_properties_hood_trgm" ON "public"."properties" USING "gin" ("neighbourhood" "extensions"."gin_trgm_ops");



CREATE INDEX "idx_properties_owner" ON "public"."properties" USING "btree" ("owner_id");



CREATE INDEX "idx_properties_price" ON "public"."properties" USING "btree" ("price");



CREATE INDEX "idx_properties_scanned_by" ON "public"."properties" USING "btree" ("scanned_by");



CREATE INDEX "idx_properties_status" ON "public"."properties" USING "btree" ("status");



CREATE INDEX "idx_properties_street_trgm" ON "public"."properties" USING "gin" ("street" "extensions"."gin_trgm_ops");



CREATE INDEX "idx_properties_type" ON "public"."properties" USING "btree" ("property_type");



CREATE INDEX "idx_scan_property" ON "public"."scan_requests" USING "btree" ("property_id");



CREATE INDEX "idx_scan_requested_by" ON "public"."scan_requests" USING "btree" ("requested_by");



CREATE INDEX "idx_scan_scanner" ON "public"."scan_requests" USING "btree" ("scanner_id");



CREATE OR REPLACE TRIGGER "profiles_auditar_admin" AFTER UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "private"."auditar_admin"();



CREATE OR REPLACE TRIGGER "profiles_protect_role" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."protect_role_change"();



CREATE OR REPLACE TRIGGER "properties_auditar_admin" AFTER UPDATE OF "owner_id", "scanned_by" ON "public"."properties" FOR EACH ROW EXECUTE FUNCTION "private"."auditar_admin"();



CREATE OR REPLACE TRIGGER "properties_proteger_columnas" BEFORE INSERT OR UPDATE ON "public"."properties" FOR EACH ROW EXECUTE FUNCTION "private"."proteger_columnas_propiedad"();



CREATE OR REPLACE TRIGGER "properties_superficie_medida" BEFORE UPDATE OF "area", "area_unit" ON "public"."properties" FOR EACH ROW EXECUTE FUNCTION "private"."proteger_superficie_medida"();



CREATE OR REPLACE TRIGGER "properties_updated_at" BEFORE UPDATE ON "public"."properties" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "property_dimensions_superficie_del" AFTER DELETE ON "public"."property_dimensions" REFERENCING OLD TABLE AS "viejas" FOR EACH STATEMENT EXECUTE FUNCTION "private"."recalcular_superficie"();



CREATE OR REPLACE TRIGGER "property_dimensions_superficie_ins" AFTER INSERT ON "public"."property_dimensions" REFERENCING NEW TABLE AS "nuevas" FOR EACH STATEMENT EXECUTE FUNCTION "private"."recalcular_superficie"();



CREATE OR REPLACE TRIGGER "property_dimensions_superficie_upd" AFTER UPDATE ON "public"."property_dimensions" REFERENCING OLD TABLE AS "viejas" NEW TABLE AS "nuevas" FOR EACH STATEMENT EXECUTE FUNCTION "private"."recalcular_superficie"();



CREATE OR REPLACE TRIGGER "scan_requests_proteger_columnas" BEFORE INSERT OR UPDATE ON "public"."scan_requests" FOR EACH ROW EXECUTE FUNCTION "private"."proteger_columnas_solicitud"();



CREATE OR REPLACE TRIGGER "set_expediente" BEFORE INSERT ON "public"."properties" FOR EACH ROW EXECUTE FUNCTION "public"."generate_expediente"();



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."properties"
    ADD CONSTRAINT "properties_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."properties"
    ADD CONSTRAINT "properties_scanned_by_fkey" FOREIGN KEY ("scanned_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."property_dimensions"
    ADD CONSTRAINT "property_dimensions_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."property_media"
    ADD CONSTRAINT "property_media_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scan_requests"
    ADD CONSTRAINT "scan_requests_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scan_requests"
    ADD CONSTRAINT "scan_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scan_requests"
    ADD CONSTRAINT "scan_requests_scanner_id_fkey" FOREIGN KEY ("scanner_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE "public"."auditoria_admin" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "auditoria_admin_select" ON "public"."auditoria_admin" FOR SELECT TO "authenticated" USING (( SELECT "private"."is_admin"() AS "is_admin"));



CREATE POLICY "auditoria_admin_solo_activos" ON "public"."auditoria_admin" AS RESTRICTIVE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "dimensions_delete" ON "public"."property_dimensions" FOR DELETE TO "authenticated" USING ("private"."can_measure_property"("property_id"));



CREATE POLICY "dimensions_insert" ON "public"."property_dimensions" FOR INSERT TO "authenticated" WITH CHECK ("private"."can_measure_property"("property_id"));



CREATE POLICY "dimensions_select" ON "public"."property_dimensions" FOR SELECT TO "authenticated" USING ("private"."can_view_property"("property_id"));



CREATE POLICY "dimensions_select_publico" ON "public"."property_dimensions" FOR SELECT TO "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."properties" "p"
  WHERE (("p"."id" = "property_dimensions"."property_id") AND ("p"."status" = 'disponible'::"public"."property_status")))));



CREATE POLICY "dimensions_solo_activos" ON "public"."property_dimensions" AS RESTRICTIVE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "dimensions_update" ON "public"."property_dimensions" FOR UPDATE TO "authenticated" USING ("private"."can_measure_property"("property_id")) WITH CHECK ("private"."can_measure_property"("property_id"));



ALTER TABLE "public"."expediente_counters" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "expediente_counters_solo_trigger" ON "public"."expediente_counters" AS RESTRICTIVE TO "authenticated", "anon" USING (false) WITH CHECK (false);



CREATE POLICY "media_select" ON "public"."property_media" FOR SELECT TO "authenticated" USING ("private"."can_view_property"("property_id"));



CREATE POLICY "media_select_publico" ON "public"."property_media" FOR SELECT TO "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."properties" "p"
  WHERE (("p"."id" = "property_media"."property_id") AND ("p"."status" = 'disponible'::"public"."property_status")))));



CREATE POLICY "media_solo_activos" ON "public"."property_media" AS RESTRICTIVE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "media_write_delete" ON "public"."property_media" FOR DELETE TO "authenticated" USING (("private"."can_edit_property"("property_id") AND (("media_type" <> 'tour_3d'::"public"."media_type") OR "private"."can_measure_property"("property_id"))));



CREATE POLICY "media_write_insert" ON "public"."property_media" FOR INSERT TO "authenticated" WITH CHECK (("private"."can_edit_property"("property_id") AND (("media_type" <> 'tour_3d'::"public"."media_type") OR "private"."can_measure_property"("property_id"))));



CREATE POLICY "media_write_update" ON "public"."property_media" FOR UPDATE TO "authenticated" USING (("private"."can_edit_property"("property_id") AND (("media_type" <> 'tour_3d'::"public"."media_type") OR "private"."can_measure_property"("property_id")))) WITH CHECK (("private"."can_edit_property"("property_id") AND (("media_type" <> 'tour_3d'::"public"."media_type") OR "private"."can_measure_property"("property_id"))));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_activos_select" ON "public"."profiles" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ((( SELECT "private"."is_active"() AS "is_active") OR ("id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "profiles_activos_update" ON "public"."profiles" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "profiles_select" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin") OR ("id" IN ( SELECT "sr"."scanner_id"
   FROM "public"."scan_requests" "sr"
  WHERE (("sr"."requested_by" = ( SELECT "auth"."uid"() AS "uid")) AND ("sr"."scanner_id" IS NOT NULL))))));



CREATE POLICY "profiles_update" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin"))) WITH CHECK ((("id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin")));



ALTER TABLE "public"."properties" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "properties_delete" ON "public"."properties" FOR DELETE TO "authenticated" USING (false);



CREATE POLICY "properties_insert" ON "public"."properties" FOR INSERT TO "authenticated" WITH CHECK (("owner_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "properties_select" ON "public"."properties" FOR SELECT TO "authenticated" USING ((("status" = 'disponible'::"public"."property_status") OR ("owner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("scanned_by" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin")));



CREATE POLICY "properties_select_publico" ON "public"."properties" FOR SELECT TO "anon" USING (("status" = 'disponible'::"public"."property_status"));



CREATE POLICY "properties_solo_activos" ON "public"."properties" AS RESTRICTIVE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "properties_update" ON "public"."properties" FOR UPDATE TO "authenticated" USING ((("owner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("scanned_by" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin"))) WITH CHECK ((("owner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("scanned_by" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin")));



ALTER TABLE "public"."property_dimensions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."property_media" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "scan_delete" ON "public"."scan_requests" FOR DELETE TO "authenticated" USING (( SELECT "private"."is_admin"() AS "is_admin"));



CREATE POLICY "scan_insert" ON "public"."scan_requests" FOR INSERT TO "authenticated" WITH CHECK ((("requested_by" = ( SELECT "auth"."uid"() AS "uid")) AND "private"."can_edit_property"("property_id")));



ALTER TABLE "public"."scan_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "scan_select" ON "public"."scan_requests" FOR SELECT TO "authenticated" USING ((("requested_by" = ( SELECT "auth"."uid"() AS "uid")) OR ("scanner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin")));



CREATE POLICY "scan_solo_activos" ON "public"."scan_requests" AS RESTRICTIVE TO "authenticated" USING (( SELECT "private"."is_active"() AS "is_active")) WITH CHECK (( SELECT "private"."is_active"() AS "is_active"));



CREATE POLICY "scan_update" ON "public"."scan_requests" FOR UPDATE TO "authenticated" USING ((("scanner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin"))) WITH CHECK ((("scanner_id" = ( SELECT "auth"."uid"() AS "uid")) OR ( SELECT "private"."is_admin"() AS "is_admin")));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."properties";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."property_media";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."scan_requests";



-- Añadido por scripts/esquema-base.mjs: quita los privilegios por defecto de Supabase (ver los
-- ALTER DEFAULT PRIVILEGES del final), que pg_dump no revoca. Los GRANT que siguen dejan los de producción.
REVOKE ALL ON ALL TABLES IN SCHEMA "public", "private" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public", "private" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public", "private" FROM PUBLIC, "anon", "authenticated", "service_role";



GRANT USAGE ON SCHEMA "private" TO "authenticated";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



















































































































































































































































REVOKE ALL ON FUNCTION "private"."auditar_admin"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."can_edit_property"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_edit_property"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."can_edit_property"("p_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."can_edit_property_path"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_edit_property_path"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "private"."can_edit_property_path"("p_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "private"."can_measure_property"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_measure_property"("p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."can_view_property"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_view_property"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "private"."can_view_property"("p_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "private"."has_role"("roles" "public"."user_role"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."has_role"("roles" "public"."user_role"[]) TO "authenticated";
GRANT ALL ON FUNCTION "private"."has_role"("roles" "public"."user_role"[]) TO "service_role";



REVOKE ALL ON FUNCTION "private"."is_active"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."is_active"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."is_active"() TO "service_role";



REVOKE ALL ON FUNCTION "private"."is_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "private"."is_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "private"."proteger_columnas_propiedad"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."proteger_columnas_solicitud"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."proteger_superficie_medida"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."recalcular_superficie"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."sincronizar_foto_google"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."asignar_escaner"("p_solicitud" "uuid", "p_escaner" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."asignar_escaner"("p_solicitud" "uuid", "p_escaner" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asignar_escaner"("p_solicitud" "uuid", "p_escaner" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."buscar_propiedades"("p_texto" "text", "p_tipos" "text"[], "p_precio_min" numeric, "p_precio_max" numeric, "p_solo_mias" boolean, "p_solo_escaneadas" boolean, "p_orden" "text", "p_lat" double precision, "p_lng" double precision, "p_excluir" "uuid", "p_desde" integer, "p_cantidad" integer, "p_medios" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."buscar_propiedades"("p_texto" "text", "p_tipos" "text"[], "p_precio_min" numeric, "p_precio_max" numeric, "p_solo_mias" boolean, "p_solo_escaneadas" boolean, "p_orden" "text", "p_lat" double precision, "p_lng" double precision, "p_excluir" "uuid", "p_desde" integer, "p_cantidad" integer, "p_medios" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."buscar_propiedades"("p_texto" "text", "p_tipos" "text"[], "p_precio_min" numeric, "p_precio_max" numeric, "p_solo_mias" boolean, "p_solo_escaneadas" boolean, "p_orden" "text", "p_lat" double precision, "p_lng" double precision, "p_excluir" "uuid", "p_desde" integer, "p_cantidad" integer, "p_medios" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."buscar_propiedades"("p_texto" "text", "p_tipos" "text"[], "p_precio_min" numeric, "p_precio_max" numeric, "p_solo_mias" boolean, "p_solo_escaneadas" boolean, "p_orden" "text", "p_lat" double precision, "p_lng" double precision, "p_excluir" "uuid", "p_desde" integer, "p_cantidad" integer, "p_medios" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."generate_expediente"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."generate_expediente"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guardar_medidas"("p_propiedad" "uuid", "p_piezas" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guardar_medidas"("p_propiedad" "uuid", "p_piezas" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."guardar_medidas"("p_propiedad" "uuid", "p_piezas" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guardar_recorridos"("p_propiedad" "uuid", "p_urls" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guardar_recorridos"("p_propiedad" "uuid", "p_urls" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."guardar_recorridos"("p_propiedad" "uuid", "p_urls" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."protect_role_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_role_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";


















GRANT SELECT ON TABLE "public"."auditoria_admin" TO "authenticated";
GRANT SELECT,INSERT ON TABLE "public"."auditoria_admin" TO "service_role";



GRANT ALL ON SEQUENCE "public"."auditoria_admin_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."auditoria_admin_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."auditoria_admin_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."expediente_counters" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."properties" TO "anon";
GRANT ALL ON TABLE "public"."properties" TO "authenticated";
GRANT ALL ON TABLE "public"."properties" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("expediente") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("owner_id") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("property_type") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("status") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("title") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("description") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("price") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("currency") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("bedrooms") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("bathrooms") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("area") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("area_unit") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("unit_number") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("street") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("city") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("province") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("postal_code") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("country") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("neighbourhood") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("latitude") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("longitude") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("scanned_by") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("created_at") ON TABLE "public"."properties" TO "anon";



GRANT SELECT("updated_at") ON TABLE "public"."properties" TO "anon";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."property_dimensions" TO "anon";
GRANT ALL ON TABLE "public"."property_dimensions" TO "authenticated";
GRANT ALL ON TABLE "public"."property_dimensions" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."property_media" TO "anon";
GRANT ALL ON TABLE "public"."property_media" TO "authenticated";
GRANT ALL ON TABLE "public"."property_media" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE "public"."scan_requests" TO "anon";
GRANT ALL ON TABLE "public"."scan_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."scan_requests" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
