import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';

/** Una pantalla que puede tener cambios sin guardar. */
export interface ConCambiosSinGuardar {
  hayCambiosSinGuardar(): boolean;
}

/**
 * Pide confirmación antes de salir de una pantalla con cambios sin guardar.
 * Usa el diálogo nativo del navegador: es accesible y no necesita Material.
 * Cerrar o recargar la pestaña lo cubre el beforeunload de cada pantalla.
 */
export const cambiosSinGuardarGuard: CanDeactivateFn<ConCambiosSinGuardar> = (pantalla) =>
  !pantalla.hayCambiosSinGuardar() ||
  window.confirm(inject(TranslocoService).translate('common.unsavedChanges'));
