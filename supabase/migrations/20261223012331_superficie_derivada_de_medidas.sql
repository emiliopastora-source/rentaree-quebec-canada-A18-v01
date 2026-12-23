-- properties.area es la suma de las piezas medidas, en m², en cuanto la suma es
-- mayor que cero. Antes solo lo calculaba la app (ScanService.saveDimensions) y
-- la API aceptaba cualquier valor.

-- 1. Tras cada sentencia sobre property_dimensions se recalcula la superficie de
--    las propiedades tocadas (una vez por sentencia, no por fila: un guardado
--    completo da un solo UPDATE y un solo evento de Realtime).
create or replace function private.recalcular_superficie()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f$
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
    if v_total > 0 then
      update public.properties
         set area = v_total, area_unit = 'm2'
       where id = v_id
         and (area is distinct from v_total or area_unit is distinct from 'm2');
    end if;
  end loop;
  return null;
end;
$f$;

revoke all on function private.recalcular_superficie() from public, anon, authenticated;

create trigger property_dimensions_superficie_ins
  after insert on public.property_dimensions
  referencing new table as nuevas
  for each statement execute function private.recalcular_superficie();
create trigger property_dimensions_superficie_upd
  after update on public.property_dimensions
  referencing old table as viejas new table as nuevas
  for each statement execute function private.recalcular_superficie();
create trigger property_dimensions_superficie_del
  after delete on public.property_dimensions
  referencing old table as viejas
  for each statement execute function private.recalcular_superficie();

-- 2. Con piezas medidas, un UPDATE de area o area_unit (el formulario del
--    propietario, la API) no la cambia: se vuelve a poner la suma.
create or replace function private.proteger_superficie_medida()
returns trigger
language plpgsql
security definer
set search_path to ''
as $f$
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
$f$;

revoke all on function private.proteger_superficie_medida() from public, anon, authenticated;

create trigger properties_superficie_medida
  before update of area, area_unit on public.properties
  for each row execute function private.proteger_superficie_medida();
