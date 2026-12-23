-- expediente_counters solo la escribe el trigger generate_expediente, que
-- corre como su dueño y no pasa por RLS ni por estos permisos. Nadie más la
-- lee ni la escribe: se retiran los permisos de tabla y se deja explícito.
revoke all on table public.expediente_counters from anon, authenticated;

create policy expediente_counters_solo_trigger on public.expediente_counters
  as restrictive
  for all to anon, authenticated
  using (false)
  with check (false);

comment on table public.expediente_counters is
  'Contador diario del expediente (EXP-YYYYMM-DD-NNNN). Solo lo usa el trigger generate_expediente; sin acceso desde la API.';
