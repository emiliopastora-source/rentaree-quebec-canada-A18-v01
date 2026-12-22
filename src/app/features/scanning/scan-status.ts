import { ScanStatus } from '../../core/models/database.types';

/**
 * Estado de una visita de escaneo, compartido por el panel del escáner, la
 * administración y la ficha de la propiedad. Vive aparte de los componentes
 * para que importarlo no arrastre ninguna pantalla a otro chunk.
 */

/** Clave de traducción del estado de una solicitud de escaneo. */
export function scanStatusKey(status: ScanStatus): string {
  return `scan.status.${status}`;
}

/**
 * Variante de .chip para un estado de visita. El color sigue al significado:
 * terminado = sage, planificado = ocre (pendiente), cancelado = terracota,
 * solicitado = neutro. Nunca espresso: ese es el color de la acción.
 */
export function scanStatusChip(status: ScanStatus): string {
  switch (status) {
    case 'completado': return 'chip chip--ok';
    case 'agendado': return 'chip chip--warn';
    case 'cancelado': return 'chip chip--bad';
    default: return 'chip';
  }
}
