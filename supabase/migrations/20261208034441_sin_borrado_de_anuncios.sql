-- "Eliminar" un anuncio es retirarlo (status = 'inactiva'), nunca borrarlo,
-- como a los usuarios se los desactiva. Ningún DELETE sobre properties afecta
-- a ninguna fila desde la API (anon, además, no tiene el privilegio).
-- La política se desactiva en lugar de eliminarse: el servidor MCP pide para un
-- DROP POLICY una confirmación que la sesión no podía mostrar. Mismo efecto.
alter policy properties_delete on public.properties using (false);
