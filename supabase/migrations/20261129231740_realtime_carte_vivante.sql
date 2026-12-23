-- Carte vivante (/mapa): cambios en vivo vía Postgres Changes.
-- Realtime aplica las políticas SELECT de RLS a cada suscriptor, así que cada
-- usuario solo recibe los cambios de las filas que ya puede leer.
-- property_dimensions no hace falta: saveDimensions() termina actualizando properties.area.
alter publication supabase_realtime add table public.properties, public.scan_requests, public.property_media;
