import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';

const MARCA = 'Rentaree';

/**
 * Título del documento en cada pantalla (WCAG 2.4.2): es lo primero que lee un
 * lector de pantalla al cambiar de página, y lo que muestra la pestaña.
 *
 * El `title` de cada ruta es una CLAVE de traducción, no un texto: aquí se
 * traduce y se vuelve a traducir al cambiar de idioma (selectTranslate emite de
 * nuevo), igual que las claves guardadas en signals. Formato: "Página · Rentaree".
 * Una ruta sin title deja solo la marca.
 */
@Injectable({ providedIn: 'root' })
export class TituloTraducidoStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private sub?: Subscription;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const clave = this.buildTitle(snapshot);
    this.sub?.unsubscribe();
    if (!clave) {
      this.title.setTitle(MARCA);
      return;
    }
    this.sub = this.transloco
      .selectTranslate<string>(clave)
      .subscribe((texto) => this.title.setTitle(`${texto} · ${MARCA}`));
  }
}
