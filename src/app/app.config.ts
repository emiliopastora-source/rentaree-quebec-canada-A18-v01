import { ApplicationConfig, inject, isDevMode, provideZoneChangeDetection, provideEnvironmentInitializer } from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideTransloco } from '@jsverse/transloco';

import { routes } from './app.routes';
import { TranslocoHttpLoader } from './core/i18n/transloco-loader';
import { DEFAULT_LANGUAGE, LANGUAGES, LanguageService } from './core/i18n/language.service';
import { TituloTraducidoStrategy } from './core/i18n/titulo-traducido.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    // El title de cada ruta es una clave: se traduce y sigue al idioma activo.
    { provide: TitleStrategy, useClass: TituloTraducidoStrategy },
    provideHttpClient(withXhr()),
    // Sin provideAnimationsAsync(): desde la v20 Material anima con CSS y no
    // necesita @angular/animations, y la app anima con motion (core/util/motion.ts).
    // Los providers de Material (fechas, campos, avisos) viven en
    // material.routes.ts para no meter Material en el paquete inicial.
    provideTransloco({
      config: {
        availableLangs: LANGUAGES,
        defaultLang: DEFAULT_LANGUAGE,
        fallbackLang: DEFAULT_LANGUAGE,
        // Si falta una clave en en/es, cae a fr en vez de mostrar la clave cruda.
        missingHandler: { useFallbackTranslation: true },
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
      },
      loader: TranslocoHttpLoader,
    }),
    // El idioma se fija al arrancar, antes de pintar nada. Si LanguageService se
    // creara por primera vez dentro de una vista *transloco (el selector de la
    // landing), su constructor cambiaría el idioma activo en plena creación de
    // esa vista; Transloco la volvería a pintar a medio crear y la landing en
    // francés fallaba.
    provideEnvironmentInitializer(() => inject(LanguageService)),
  ],
};
