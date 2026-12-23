-- El trigger que numera el expediente inserta en expediente_counters, que tiene
-- RLS activado y ninguna política: al correr con los permisos del usuario
-- (authenticated) el insert era rechazado y se abortaba el alta de la propiedad.
-- Con SECURITY DEFINER la función corre como su dueño y salta el RLS del contador,
-- que sigue cerrado a los clientes (no se le añade ninguna política).
create or replace function public.generate_expediente()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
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
$function$;
