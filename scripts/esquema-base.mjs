// Regenera supabase/esquema/esquema.sql, la foto del esquema de producción (node scripts/esquema-base.mjs).
//
// Sin argumentos ejecuta «supabase db dump» contra el proyecto (hace falta la CLI con sesión iniciada:
// «supabase login»). Con un argumento trata un volcado ya hecho: node scripts/esquema-base.mjs volcado.sql
//
// El volcado no se restaura tal cual en otro Supabase, por dos cosas que este script corrige:
//
// 1. Lleva líneas «ALTER TABLE … ALTER COLUMN … SET (pg_attver=…)», un artefacto de la plataforma que un
//    Postgres corriente rechaza («unrecognized parameter»). Se quitan.
// 2. Supabase da todos los privilegios a anon, authenticated y service_role sobre lo que se crea en public
//    (los ALTER DEFAULT PRIVILEGES del final del volcado). Las migraciones los quitaron con REVOKE, pero
//    pg_dump solo escribe los GRANT que difieren de lo que tendría el dueño, no esos REVOKE. Restaurado así,
//    anon leería properties entera (contact_* incluido), auditoria_admin y expediente_counters, y podría
//    ejecutar las RPC de escritura y las funciones trigger. Se añade un REVOKE general antes de los GRANT.
//
// supabase/esquema/plataforma.sql (buckets, políticas de Storage, triggers en auth) no sale del volcado:
// se mantiene a mano. CLAUDE.md (sección Supabase) explica cómo comprobar los dos contra producción.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PROYECTO = 'tynndbmnxeuhqasyppnq';
const raiz = new URL('..', import.meta.url).pathname;
const destino = join(raiz, 'supabase/esquema/esquema.sql');

function volcar() {
  const dir = mkdtempSync(join(tmpdir(), 'esquema-'));
  const archivo = join(dir, 'volcado.sql');
  try {
    execFileSync('supabase', ['db', 'dump', '--project-ref', PROYECTO, '-f', archivo], { stdio: 'inherit' });
    return readFileSync(archivo, 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const CABECERA = `-- Esquema de producción de Rentaree (public y private), volcado con «supabase db dump».
-- Es una foto, no una migración: los cambios se hacen con una migración en supabase/migrations/ y luego se
-- regenera este archivo con «node scripts/esquema-base.mjs». No se edita a mano.
-- Para reconstruir una base: este archivo y después plataforma.sql (ver CLAUDE.md, sección Supabase).
`;

const REVOCAR = `-- Añadido por scripts/esquema-base.mjs: quita los privilegios por defecto de Supabase (ver los
-- ALTER DEFAULT PRIVILEGES del final), que pg_dump no revoca. Los GRANT que siguen dejan los de producción.
REVOKE ALL ON ALL TABLES IN SCHEMA "public", "private" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public", "private" FROM "anon", "authenticated", "service_role";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "public", "private" FROM PUBLIC, "anon", "authenticated", "service_role";


`;

function tratar(volcado) {
  const lineas = volcado.split('\n').filter((l) => !/^ALTER TABLE .* SET \(pg_attver=\d+\);$/.test(l));
  const primerPermiso = lineas.findIndex((l) => /^(GRANT|REVOKE) /.test(l));
  if (primerPermiso < 0) throw new Error('El volcado no tiene sección de permisos: ¿está completo?');
  // El REVOKE general solo es correcto si todo se ha creado ya: ningún CREATE después de los permisos.
  const tardio = lineas.slice(primerPermiso).find((l) => /^CREATE /.test(l));
  if (tardio) throw new Error(`Hay un CREATE después de los permisos: ${tardio}`);
  if (lineas.some((l) => /pg_attver/.test(l))) throw new Error('Queda un pg_attver con otra forma.');
  lineas.splice(primerPermiso, 0, ...REVOCAR.split('\n'));
  return CABECERA + lineas.join('\n').replace(/^\n+/, '\n').replace(/\n+$/, '\n');
}

const entrada = process.argv[2];
const volcado = entrada ? readFileSync(entrada, 'utf8') : volcar();
writeFileSync(destino, tratar(volcado));
console.log(`Escrito ${destino.slice(raiz.length)}`);
