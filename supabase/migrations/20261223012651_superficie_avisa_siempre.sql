-- Guardar piezas siempre toca su propiedad, aunque la suma no cambie o ya no
-- queden piezas: ese UPDATE es el evento de Realtime que avisa a la carte
-- vivante, porque property_dimensions no está en la publicación. Con suma
-- mayor que cero escribe la superficie; si no, deja area y area_unit como
-- estaban.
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
    update public.properties
       set area = case when v_total > 0 then v_total else area end,
           area_unit = case when v_total > 0 then 'm2' else area_unit end
     where id = v_id;
  end loop;
  return null;
end;
$f$;
