-- Límites en el servidor, alineados con el cliente (PHOTO_ACCEPT y
-- PHOTO_MAX_BYTES en core/config/constants.ts). Sin SVG ni HTML: un bucket
-- público serviría ese contenido tal cual. Solo afectan a subidas nuevas.
update storage.buckets
  set file_size_limit = 8388608,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'property-photos';
update storage.buckets
  set allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime']
  where id = 'property-videos';
update storage.buckets
  set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
  where id = 'floor-plans';
