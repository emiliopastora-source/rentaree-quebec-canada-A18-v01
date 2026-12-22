/**
 * Recorridos 3D: los únicos sitios cuyos recorridos se guardan y se muestran.
 *
 * Una sola lista para las dos cosas. El escáner la aplica al guardar, y el pipe
 * safeTourUrl y tourEmbed() la vuelven a aplicar al pintar, porque lo que llega
 * de la base no se da por bueno: alguien puede escribir en ella con la API.
 * Antes eran dos listas (una expresión regular en el panel del escáner y otra en
 * el pipe) que había que cambiar a la vez.
 */
export const RECORRIDO_HOSTS: readonly string[] = ['matterport.com', 'kuula.co', 'poly.cam'];

/**
 * La URL (sin espacios alrededor) si es un recorrido permitido; si no, null.
 *
 * Permitido = https, sin usuario ni contraseña, y el host es uno de la lista o
 * un subdominio suyo (my.matterport.com). Exigir https no es un detalle: el pipe
 * marca la URL como segura para un iframe, y una URL javascript: con un host
 * permitido (javascript://matterport.com/…) ejecutaría código en la página.
 */
export function urlRecorrido(url: string | null | undefined): string | null {
  const limpia = url?.trim();
  if (!limpia) return null;
  let u: URL;
  try {
    u = new URL(limpia);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname;
  return RECORRIDO_HOSTS.some((d) => host === d || host.endsWith(`.${d}`)) ? limpia : null;
}
