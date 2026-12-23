// Pruebas de la Edge Function admin-usuarios, en Node (npm run test:funciones;
// el CI también las pasa). Empaqueta index.ts con esbuild, que ya trae
// @angular/build, cambia supabase-js por un cliente falso en memoria y
// comprueba el CORS, los permisos y el registro de auditoría. No toca ninguna
// base: lo que hace la base (RLS, triggers) se prueba en SQL.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const out = await build({
  entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
  bundle: true,
  format: 'esm',
  write: false,
  platform: 'neutral',
  plugins: [{
    name: 'falso',
    setup(b) {
      b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'falso', namespace: 'falso' }));
      b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({
        contents: 'export function createClient() { return globalThis.__cliente; }',
        loader: 'js',
      }));
    },
  }],
});

let manejador;
globalThis.Deno = { env: { get: () => 'x' }, serve: (h) => { manejador = h; } };
await import('data:text/javascript,' + encodeURIComponent(out.outputFiles[0].text));

const ADMIN = '11111111-1111-1111-1111-111111111111';
const OTRO = '22222222-2222-2222-2222-222222222222';

/** Cliente falso: perfiles en memoria, anota inserciones y fallos forzados. */
function cliente({ perfiles, fallos = {} }) {
  const registro = [];
  const llamadasAuth = [];
  const c = {
    registro,
    llamadasAuth,
    auth: {
      getUser: async (jwt) => (jwt === 'ok' ? { data: { user: { id: ADMIN } }, error: null } : { data: { user: null }, error: { message: 'x' } }),
      admin: {
        createUser: async () => ({ data: { user: { id: OTRO } }, error: null }),
        updateUserById: async (id, cambios) => {
          llamadasAuth.push(cambios);
          return { error: (cambios.ban_duration === '876000h' && fallos.ban) ? { message: 'ban' } : null };
        },
        deleteUser: async () => ({ error: null }),
      },
    },
    from(tabla) {
      const q = { tabla, op: 'select', valores: null, id: null };
      const resolver = () => {
        if (tabla === 'auditoria_admin') {
          if (fallos.auditoria) return { error: { message: 'auditoria caída' } };
          registro.push(q.valores);
          return { error: null };
        }
        const p = perfiles[q.id];
        if (q.op === 'select') return { data: p ? { ...p } : null, error: null };
        if (fallos.perfil) return { data: null, error: { message: 'perfil' } };
        if (p) Object.assign(p, q.valores);
        return { data: p ? [{ id: q.id }] : [], error: null };
      };
      const b = {
        select() { return b; },
        update(v) { q.op = 'update'; q.valores = v; return b; },
        insert(v) { q.op = 'insert'; q.valores = v; return Promise.resolve(resolver()); },
        eq(_k, v) { q.id = v; return b; },
        single() { return Promise.resolve(resolver()); },
        then(ok, ko) { return Promise.resolve(resolver()).then(ok, ko); },
      };
      return b;
    },
  };
  return c;
}

const perfilBase = () => ({
  [ADMIN]: { role: 'administrador', active: true, email: 'a@x.ca', first_name: 'A', last_name: 'B', phone: '1', language: 'fr' },
  [OTRO]: { role: 'cliente', active: true, email: 'o@x.ca', first_name: 'Juan', last_name: 'P', phone: null, language: null },
});

async function llamar({ origen, metodo = 'POST', jwt = 'ok', cuerpo, perfiles = perfilBase(), fallos }) {
  globalThis.__cliente = cliente({ perfiles, fallos });
  const headers = { Authorization: `Bearer ${jwt}` };
  if (origen) headers.Origin = origen;
  const res = await manejador(new Request('https://fn.local/admin-usuarios', {
    method: metodo,
    headers,
    body: metodo === 'POST' ? JSON.stringify(cuerpo ?? {}) : undefined,
  }));
  const texto = await res.text();
  return { status: res.status, acao: res.headers.get('Access-Control-Allow-Origin'), vary: res.headers.get('Vary'), cuerpo: texto, c: globalThis.__cliente };
}

const datos = { first_name: 'Juan', last_name: 'P', phone: '', role: 'cliente', language: '' };
const casos = [];
const caso = async (nombre, fn) => { try { await fn(); casos.push(`ok   ${nombre}`); } catch (e) { casos.push(`MAL  ${nombre}: ${e.message}`); } };

await caso('preflight desde rentaree.ca: eco del origen', async () => {
  const r = await llamar({ origen: 'https://rentaree.ca', metodo: 'OPTIONS' });
  assert.equal(r.status, 200); assert.equal(r.acao, 'https://rentaree.ca'); assert.equal(r.vary, 'Origin');
});
await caso('preflight desde localhost:4300', async () => {
  assert.equal((await llamar({ origen: 'http://localhost:4300', metodo: 'OPTIONS' })).acao, 'http://localhost:4300');
});
await caso('preflight desde otra web: sin Allow-Origin', async () => {
  assert.equal((await llamar({ origen: 'https://evil.example', metodo: 'OPTIONS' })).acao, null);
  assert.equal((await llamar({ origen: 'http://localhost.evil.example', metodo: 'OPTIONS' })).acao, null);
  assert.equal((await llamar({ origen: 'https://rentaree.ca.evil.example', metodo: 'OPTIONS' })).acao, null);
});
await caso('sin sesión válida: 401, con CORS', async () => {
  const r = await llamar({ origen: 'https://rentaree.ca', jwt: 'malo', cuerpo: { accion: 'activar', id: OTRO } });
  assert.equal(r.status, 401); assert.equal(r.acao, 'https://rentaree.ca'); assert.equal(r.c.registro.length, 0);
});
await caso('no administrador: 403, sin registro', async () => {
  const p = perfilBase(); p[ADMIN].role = 'cliente';
  const r = await llamar({ origen: 'https://rentaree.ca', cuerpo: { accion: 'activar', id: OTRO }, perfiles: p });
  assert.equal(r.status, 403); assert.equal(r.c.registro.length, 0);
});
await caso('crear: registra crear_usuario con el rol', async () => {
  const r = await llamar({ cuerpo: { accion: 'crear', email: 'n@x.ca', password: '12345678', ...datos, role: 'escaner' } });
  assert.equal(r.status, 201);
  assert.deepEqual(r.c.registro, [{ actor: ADMIN, accion: 'crear_usuario', objetivo: OTRO, detalle: { role: 'escaner' } }]);
});
await caso('actualizar: rol (de/a), teléfono y contraseña (solo el nombre)', async () => {
  const r = await llamar({ cuerpo: { accion: 'actualizar', id: OTRO, ...datos, role: 'escaner', phone: '514', password: 'nuevaclave' } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.c.registro, [{ actor: ADMIN, accion: 'actualizar_usuario', objetivo: OTRO,
    detalle: { campos: { password: true, role: { de: 'cliente', a: 'escaner' }, phone: true } } }]);
  assert.ok(!JSON.stringify(r.c.registro).includes('nuevaclave'));
});
await caso('actualizar sin cambios: sin registro (teléfono null = vacío)', async () => {
  const r = await llamar({ cuerpo: { accion: 'actualizar', id: OTRO, ...datos } });
  assert.equal(r.status, 200); assert.equal(r.c.registro.length, 0);
});
await caso('actualizar: correo cambiado y perfil fallido → registro con perfil: false', async () => {
  const r = await llamar({ cuerpo: { accion: 'actualizar', id: OTRO, ...datos, email: 'nuevo@x.ca' }, fallos: { perfil: true } });
  assert.equal(r.status, 500);
  assert.deepEqual(r.c.registro[0].detalle, { campos: { email: true }, perfil: false });
  assert.ok(!JSON.stringify(r.c.registro).includes('nuevo@x.ca'));
});
await caso('desactivar: registra; si el ban falla, con ban: false', async () => {
  const r = await llamar({ cuerpo: { accion: 'desactivar', id: OTRO } });
  assert.equal(r.status, 200); assert.deepEqual(r.c.registro, [{ actor: ADMIN, accion: 'desactivar_usuario', objetivo: OTRO, detalle: {} }]);
  const r2 = await llamar({ cuerpo: { accion: 'desactivar', id: OTRO }, fallos: { ban: true } });
  assert.equal(r2.status, 500); assert.deepEqual(r2.c.registro[0].detalle, { ban: false });
});
await caso('desactivarse a sí mismo: 400, sin registro', async () => {
  const r = await llamar({ cuerpo: { accion: 'desactivar', id: ADMIN } });
  assert.equal(r.status, 400); assert.equal(r.c.registro.length, 0);
});
await caso('activar: registra activar_usuario', async () => {
  const r = await llamar({ cuerpo: { accion: 'activar', id: OTRO } });
  assert.equal(r.status, 200); assert.equal(r.c.registro[0].accion, 'activar_usuario');
});
await caso('registro caído: la acción responde ok igualmente', async () => {
  const errores = []; const ce = console.error; console.error = (...a) => errores.push(a.join(' '));
  const r = await llamar({ cuerpo: { accion: 'activar', id: OTRO }, fallos: { auditoria: true } });
  console.error = ce;
  assert.equal(r.status, 200); assert.equal(errores.length, 1); assert.match(errores[0], /auditoria_admin activar_usuario/);
});
await caso('método GET: 405 con CORS', async () => {
  const r = await llamar({ origen: 'https://rentaree.ca', metodo: 'GET' });
  assert.equal(r.status, 405); assert.equal(r.acao, 'https://rentaree.ca');
});

console.log(casos.join('\n'));
if (casos.some((c) => c.startsWith('MAL'))) process.exit(1);
