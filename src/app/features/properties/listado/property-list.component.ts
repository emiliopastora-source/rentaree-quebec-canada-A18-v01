import { Component, ElementRef, effect, input, output, viewChildren, ChangeDetectionStrategy } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PropertyCard } from '../property.service';
import { PropertyCardComponent } from '../shared/property-card.component';
import { aparecer } from '../../../core/util/motion';

@Component({
  selector: 'app-property-list',
  imports: [PropertyCardComponent, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (loading()) {
        <div class="grid" [class.grid--cards]="layout() === 'grid'" aria-hidden="true">
          @for (s of skeleton; track s) { <div class="sk" [class.sk--grid]="layout() === 'grid'"></div> }
        </div>
        <p class="sr-only">{{ t('property.list.searching') }}</p>
      } @else if (properties().length === 0) {
        <div class="state">
          <svg viewBox="0 0 120 90" fill="none" aria-hidden="true" class="state__plan">
            <rect x="12" y="12" width="96" height="66" stroke="currentColor" stroke-width="1.5"/>
            <line x1="66" y1="12" x2="66" y2="48" stroke="currentColor" stroke-width="1.5"/>
            <line x1="12" y1="86" x2="108" y2="86" stroke="currentColor" stroke-width="1"/>
            <line x1="12" y1="82" x2="12" y2="90" stroke="currentColor" stroke-width="1"/>
            <line x1="108" y1="82" x2="108" y2="90" stroke="currentColor" stroke-width="1"/>
          </svg>
          <p class="state__title">{{ t('property.list.emptyTitle') }}</p>
          <p class="state__sub">{{ t('property.list.emptySub') }}</p>
        </div>
      } @else {
        <div class="grid" [class.grid--cards]="layout() === 'grid'">
          @for (p of properties(); track p.id) {
            <div #card [attr.data-id]="p.id" (click)="select.emit(p.id)" (mouseenter)="hover.emit(p.id)">
              <app-property-card [property]="p" [selected]="p.id === selectedId()"
                [layout]="layout()" [stretch]="stretch()" />
            </div>
          }
        </div>
      }
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .grid { display: grid; gap: var(--s3); padding: var(--s4) var(--gutter) var(--s6); }
    .grid--cards { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); gap: var(--s4); }

    /* Esqueleto: mantiene la forma de la lista mientras llega la consulta. */
    .sk {
      height: 150px; border-radius: var(--r); border: 1px solid var(--line);
      background: linear-gradient(90deg, var(--linen) 0%, var(--cream) 50%, var(--linen) 100%) 0 0 / 200% 100%;
      animation: sk 1.4s linear infinite;
    }
    .sk--grid { height: auto; aspect-ratio: 4 / 4.4; }
    @keyframes sk { to { background-position: -200% 0; } }

    .state { padding: var(--s7) var(--gutter); text-align: center; color: var(--ink3); }
    .state__plan { width: 120px; margin: 0 auto var(--s4); color: var(--sand2); }
    .state__title { font-family: var(--serif); font-size: var(--fs-h2); font-weight: 600; color: var(--ink); }
    .state__sub { margin-top: var(--s1); font-size: var(--fs-sm); }
  `],
})
export class PropertyListComponent {
  readonly properties = input.required<PropertyCard[]>();
  readonly selectedId = input<string | null>(null);
  readonly loading = input<boolean>(false);
  /** 'list' = filas compactas; 'grid' = cuadrícula de tarjetas. */
  readonly layout = input<'list' | 'grid'>('list');
  /** Sin mapa al lado: la tarjeta entera abre la ficha en vez de seleccionar. */
  readonly stretch = input<boolean>(false);

  readonly select = output<string>();
  readonly hover = output<string>();

  readonly skeleton = [0, 1, 2, 3];

  private readonly cards = viewChildren<ElementRef<HTMLElement>>('card');
  /** Tarjetas que ya hicieron su entrada. */
  private readonly animadas = new WeakSet<HTMLElement>();

  constructor() {
    // Al aplicar un filtro la lista se sustituye en silencio: el contador dice
    // "31 resultados" pero nada indica que las tarjetas son otras. Una entrada
    // escalonada breve lo hace legible. Solo las primeras: escalonar cincuenta
    // convertiría la señal en una espera. `aparecer` no hace nada si el sistema
    // pide movimiento reducido, y entonces `motion` ni se descarga.
    // Con «Voir plus» solo entran las nuevas: las que ya estaban no se repiten.
    effect(() => {
      const nuevas = this.cards()
        .map((r) => r.nativeElement)
        .filter((el) => !this.animadas.has(el));
      nuevas.forEach((el) => this.animadas.add(el));
      if (nuevas.length) void aparecer(nuevas.slice(0, 10), { escalonado: 0.03 });
    });

    // Un pin tocado en el mapa trae su tarjeta a la vista en la lista de al lado.
    effect(() => {
      const id = this.selectedId();
      if (!id) return;
      const el = this.cards().find((r) => r.nativeElement.dataset['id'] === id)?.nativeElement;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    });
  }
}
