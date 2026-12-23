-- pg_trgm sale de public (lint 0014). Los índices GIN de búsqueda
-- (idx_properties_*_trgm) referencian su clase de operadores por OID y siguen
-- funcionando; extensions ya está en el search_path de la base.
alter extension pg_trgm set schema extensions;
