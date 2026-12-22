import {
  Component,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  ChangeDetectionStrategy
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { PropertyService } from '../property.service';
import { PropertyMedia } from '../../../core/models/database.types';
import {
  PHOTO_ACCEPT,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_COUNT,
  PHOTO_MIME_TYPES,
} from '../../../core/config/constants';

/** Foto elegida pero todavía no subida. */
interface StagedPhoto {
  id: string;
  file: File;
  url: string; // object URL para la miniatura
}

/** Archivo rechazado: clave + parámetros, para poder re-traducir el motivo. */
interface RejectedFile {
  key: string;
  params: { name: string; mb?: number; max?: number };
}

/**
 * Selector de fotos: arrastrar y soltar, miniaturas, reordenar y eliminar.
 * No sube nada por su cuenta — expone las fotos elegidas con `staged()` y el
 * componente padre las sube cuando ya existe el id de la propiedad
 * (en el formulario la propiedad todavía no existe al elegir las fotos).
 *
 * `existing` son las fotos ya guardadas; se borran al momento (`existingRemove`).
 * La primera de la galería es la portada de la tarjeta.
 */
@Component({
  selector: 'app-photo-picker',
  imports: [TranslocoDirective, MatButtonModule],
  template: `
    <ng-container *transloco="let t">
    <div class="drop" [class.drop--over]="dragOver()" [class.drop--off]="full() || disabled()"
      (dragover)="onDragOver($event)" (dragleave)="dragOver.set(false)" (drop)="onDrop($event)">
      <input #input type="file" multiple [accept]="accept" [disabled]="full() || disabled()"
        (change)="onInput($event)" hidden />
      <svg class="drop__i" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>
      </svg>
      <p class="drop__title">{{ t('property.photos.dropTitle') }}</p>
      <p class="drop__note">{{ t('property.photos.dropNote', { mb: maxMb, max: maxCount }) }}</p>
      <button mat-stroked-button type="button" [disabled]="full() || disabled()" (click)="input.click()">
        {{ t('property.photos.choose') }}
      </button>
      @if (full()) { <p class="drop__note">{{ t('property.photos.full', { max: maxCount }) }}</p> }
    </div>

    <!-- Región viva presente siempre. Los rechazos guardan clave + parámetros:
         se re-traducen al cambiar de idioma. -->
    <div class="rej" role="alert">
      @for (r of rejected(); track r.key + r.params.name) {
        <p class="msg msg--error">{{ t(r.key, r.params) }}</p>
      }
    </div>

    @if (count() > 0) {
      <ul class="thumbs">
        @for (m of existing(); track m.id; let i = $index) {
          <li class="thumb">
            <img [src]="photoUrl(m)" alt="" />
            <span class="tags">
              @if (i === 0) { <span class="chip chip--dark chip--nodot">{{ t('property.photos.cover') }}</span> }
              <span class="chip chip--ok">{{ t('property.photos.saved') }}</span>
            </span>
            <div class="bar">
              <button type="button" class="ib ib--del" [disabled]="disabled()" (click)="existingRemove.emit(m)"
                [attr.aria-label]="t('property.photos.removeSaved')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>
              </button>
            </div>
          </li>
        }
        @for (p of staged(); track p.id; let i = $index; let last = $last) {
          <li class="thumb">
            <img [src]="p.url" [alt]="p.file.name" />
            @if (existing().length === 0 && i === 0) {
              <span class="tags"><span class="chip chip--dark chip--nodot">{{ t('property.photos.cover') }}</span></span>
            }
            <div class="bar">
              <button type="button" class="ib" [disabled]="i === 0 || disabled()" (click)="move(i, -1)"
                [attr.aria-label]="t('property.photos.movePrev')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
              </button>
              <button type="button" class="ib" [disabled]="last || disabled()" (click)="move(i, 1)"
                [attr.aria-label]="t('property.photos.moveNext')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
              </button>
              <button type="button" class="ib ib--del" [disabled]="disabled()" (click)="remove(i)"
                [attr.aria-label]="t('property.photos.remove')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg>
              </button>
            </div>
          </li>
        }
      </ul>
      <p class="note">{{ t('property.photos.count', { count: count(), max: maxCount }) }}</p>
    }
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    :host { display: block; }
    .drop {
      display: flex; flex-direction: column; align-items: center; gap: var(--s2);
      padding: var(--s5) var(--s4); text-align: center;
      background: var(--linen); border: 1px dashed var(--sand2); border-radius: var(--r);
      transition: border-color var(--dur-fast) ease, background-color var(--dur-fast) ease;
    }
    .drop--over { border-color: var(--bronze); background: var(--bronze-soft); }
    .drop--off { opacity: 0.6; }
    .drop__i { width: 28px; height: 28px; fill: none; stroke: var(--bronze); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
    .drop__title { font-weight: 600; }
    .drop__note { font-size: var(--fs-xs); color: var(--ink3); }
    .rej { display: flex; flex-direction: column; gap: var(--s2); margin-top: var(--s2); }
    .rej:empty { display: none; }

    .thumbs {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: var(--s3); list-style: none; margin: var(--s4) 0 0; padding: 0;
    }
    .thumb { position: relative; aspect-ratio: 4 / 3; overflow: hidden; border-radius: var(--r-sm); background: var(--linen2); }
    .thumb img { width: 100%; height: 100%; object-fit: cover; }
    .tags { position: absolute; left: 6px; top: 6px; display: flex; flex-wrap: wrap; gap: 4px; }
    .tags .chip--ok { background: var(--scrim); }

    /* En táctil la barra está siempre visible: no hay hover que la revele. */
    .bar {
      position: absolute; inset: auto 0 0 0; display: flex; justify-content: center; gap: 4px; padding: 6px;
      background: linear-gradient(transparent, var(--overlay));
    }
    @media (hover: hover) and (pointer: fine) {
      .bar { opacity: 0; transition: opacity var(--dur-fast) ease; }
      .thumb:hover .bar, .thumb:focus-within .bar { opacity: 1; }
      .ib:hover:not(:disabled) { background: var(--espresso); }
      .ib--del:hover:not(:disabled) { background: var(--terra-ink); }
    }
    .ib {
      width: 40px; height: 40px; display: grid; place-items: center; padding: 0;
      border: 0; border-radius: var(--pill); cursor: pointer;
      background: rgb(43 33 25 / 0.72); color: var(--cream);
      transition: transform var(--dur-press) var(--ease-out), background-color var(--dur-fast) ease;
    }
    .ib:active:not(:disabled) { transform: scale(0.94); }
    .ib:disabled { opacity: 0.35; cursor: default; }
    .ib svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .note { margin-top: var(--s2); font-size: var(--fs-xs); color: var(--ink3); }
  `],
})
export class PhotoPickerComponent implements OnDestroy {
  private readonly svc = inject(PropertyService);

  /** Fotos ya subidas (vacío en el formulario de alta). */
  readonly existing = input<PropertyMedia[]>([]);
  readonly disabled = input(false);

  /** El padre pide borrar una foto ya guardada. */
  readonly existingRemove = output<PropertyMedia>();

  readonly staged = signal<StagedPhoto[]>([]);
  readonly rejected = signal<RejectedFile[]>([]);
  readonly dragOver = signal(false);

  readonly accept = PHOTO_ACCEPT;
  readonly maxCount = PHOTO_MAX_COUNT;
  readonly maxMb = PHOTO_MAX_BYTES / 1024 / 1024;

  readonly count = computed(() => this.existing().length + this.staged().length);
  readonly full = computed(() => this.count() >= PHOTO_MAX_COUNT);

  /** Los archivos a subir, en el orden elegido. */
  files(): File[] {
    return this.staged().map((p) => p.file);
  }

  /** Tras subirlas, el padre limpia la selección. */
  clear(): void {
    this.staged().forEach((p) => URL.revokeObjectURL(p.url));
    this.staged.set([]);
    this.rejected.set([]);
  }

  ngOnDestroy(): void {
    this.staged().forEach((p) => URL.revokeObjectURL(p.url));
  }

  photoUrl(m: PropertyMedia): string {
    return this.svc.photoUrl(m.storage_path) ?? '';
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    if (!this.full() && !this.disabled()) this.dragOver.set(true);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    if (this.full() || this.disabled()) return;
    this.add(Array.from(e.dataTransfer?.files ?? []));
  }

  onInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.add(Array.from(input.files ?? []));
    input.value = ''; // permite volver a elegir el mismo archivo
  }

  move(i: number, dir: -1 | 1): void {
    this.staged.update((rows) => {
      const next = [...rows];
      const j = i + dir;
      if (j < 0 || j >= next.length) return rows;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  remove(i: number): void {
    const p = this.staged()[i];
    if (p) URL.revokeObjectURL(p.url);
    this.staged.update((rows) => rows.filter((_, idx) => idx !== i));
  }

  /** Valida tipo, tamaño y cupo; lo que no pasa se explica al usuario. */
  private add(files: File[]): void {
    const errors: RejectedFile[] = [];
    const ok: StagedPhoto[] = [];
    let room = PHOTO_MAX_COUNT - this.count();

    for (const file of files) {
      if (!PHOTO_MIME_TYPES.includes(file.type)) {
        errors.push({ key: 'property.photos.rejected.type', params: { name: file.name } });
      } else if (file.size > PHOTO_MAX_BYTES) {
        errors.push({
          key: 'property.photos.rejected.size',
          params: { name: file.name, mb: this.maxMb },
        });
      } else if (room <= 0) {
        errors.push({
          key: 'property.photos.rejected.max',
          params: { name: file.name, max: PHOTO_MAX_COUNT },
        });
      } else {
        room--;
        ok.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
      }
    }

    this.rejected.set(errors);
    if (ok.length) this.staged.update((rows) => [...rows, ...ok]);
  }
}
