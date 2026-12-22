import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { urlRecorrido } from './recorridos';

/**
 * Marca una URL como segura para usar en [src] de un <iframe>.
 * Solo se aceptan recorridos 3D de los sitios permitidos (urlRecorrido(), en
 * https); cualquier otra URL se descarta para no abrir la puerta a contenido
 * arbitrario. Es la última barrera: la URL viene de la base.
 */
@Pipe({ name: 'safeTourUrl', standalone: true })
export class SafeTourUrlPipe implements PipeTransform {
  private readonly sanitizer = inject(DomSanitizer);

  transform(url: string | null | undefined): SafeResourceUrl | null {
    const ok = urlRecorrido(url);
    return ok ? this.sanitizer.bypassSecurityTrustResourceUrl(ok) : null;
  }
}
