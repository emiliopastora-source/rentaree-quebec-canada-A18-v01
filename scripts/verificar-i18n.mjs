// Comprueba las traducciones (node scripts/verificar-i18n.mjs; lo ejecuta la CI).
//
// 1. fr.json, en.json y es.json tienen exactamente las mismas claves.
// 2. Cada clave escrita en el código de src/app ('property.form.postalCode') existe
//    como texto en los tres. Se reconoce como clave cualquier literal con puntos
//    cuyo primer tramo es una sección de fr.json, así entran también las de
//    errorKey.set(), los labelKey y los títulos de las rutas.
//
// Las claves que se construyen en tiempo de ejecución ('roles.' + rol) no se
// pueden comprobar así: al añadir un valor a esos enums, su clave va a mano.
// Transloco cae en francés si falta una traducción, así que sin este script una
// clave ausente pasaría desapercibida.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const raiz = new URL('..', import.meta.url).pathname;
const idiomas = ['fr', 'en', 'es'];

/** { 'a.b.c': 'texto' } a partir del JSON anidado. */
function aplanar(obj, prefijo = '', fuera = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const clave = prefijo ? `${prefijo}.${k}` : k;
    if (v && typeof v === 'object') aplanar(v, clave, fuera);
    else fuera.set(clave, v);
  }
  return fuera;
}

const textos = Object.fromEntries(
  idiomas.map((l) => [l, aplanar(JSON.parse(readFileSync(join(raiz, `src/assets/i18n/${l}.json`), 'utf8')))]),
);
const errores = [];

// 1. Mismas claves en los tres idiomas.
const base = textos.fr;
for (const l of idiomas.slice(1)) {
  for (const k of base.keys()) if (!textos[l].has(k)) errores.push(`falta en ${l}.json: ${k}`);
  for (const k of textos[l].keys()) if (!base.has(k)) errores.push(`sobra en ${l}.json (no está en fr.json): ${k}`);
}

// 2. Las claves del código existen en los tres.
const secciones = new Set([...base.keys()].map((k) => k.split('.')[0]));
const literal = /'([a-zA-Z][\w-]*(?:\.[\w-]+)+)'/g;

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return archivos(p);
    return p.endsWith('.ts') && !p.endsWith('.spec.ts') ? [p] : [];
  });
}

let usadas = 0;
for (const archivo of archivos(join(raiz, 'src/app'))) {
  const codigo = readFileSync(archivo, 'utf8');
  for (const [, clave] of codigo.matchAll(literal)) {
    if (!secciones.has(clave.split('.')[0])) continue;
    usadas++;
    for (const l of idiomas) {
      if (typeof textos[l].get(clave) !== 'string') {
        errores.push(`${relative(raiz, archivo)}: la clave '${clave}' no existe en ${l}.json`);
      }
    }
  }
}

if (errores.length) {
  console.error([...new Set(errores)].join('\n'));
  console.error(`\n${errores.length} problema(s) en las traducciones.`);
  process.exit(1);
}
console.log(`Traducciones correctas: ${base.size} claves en ${idiomas.join(', ')}; ${usadas} usos en el código.`);
