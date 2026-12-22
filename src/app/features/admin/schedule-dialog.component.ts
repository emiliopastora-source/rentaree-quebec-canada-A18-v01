import { Component, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslocoDirective } from '@jsverse/transloco';
import { LanguageService, LOCALES } from '../../core/i18n/language.service';

export interface ScheduleDialogData {
  expediente: string | null;
  address: string;
  scheduledAt: string | null;
}

/** undefined = cancelado; { iso: null } = quitar la fecha. */
export interface ScheduleDialogResult {
  iso: string | null;
}

/** Franjas de 30 min entre las 07:00 y las 20:00 ("HH:mm"). */
const SLOTS = Array.from({ length: 27 }, (_, i) => {
  const m = 7 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Planificar (o replanificar) una visita de escaneo. Es la única escritura del
 * panel de administración con botón de confirmar: fecha y hora son dos campos
 * y guardar a medio elegir dejaría una cita a una hora que nadie escogió.
 */
@Component({
  selector: 'app-schedule-dialog',
  imports: [
    ReactiveFormsModule, MatDialogModule, MatButtonModule, MatDatepickerModule,
    MatFormFieldModule, MatInputModule, MatSelectModule, TranslocoDirective,
  ],
  template: `
    <ng-container *transloco="let t">
      <h2 mat-dialog-title>{{ t('admin.schedule.title') }}</h2>
      <mat-dialog-content>
        <p class="ctx">
          <span class="eyebrow eyebrow--muted tnum">{{ data.expediente }}</span>
          {{ data.address }}
        </p>
        <form id="sched-form" class="grid" [formGroup]="form" (ngSubmit)="save()">
          <mat-form-field>
            <mat-label>{{ t('admin.schedule.date') }}</mat-label>
            <input matInput formControlName="date" [matDatepicker]="dp" [min]="today" autocomplete="off" />
            <mat-datepicker-toggle matIconSuffix [for]="dp" [attr.aria-label]="t('admin.schedule.openCalendar')" />
            <mat-datepicker #dp [touchUi]="touch" />
            <mat-hint>{{ t('admin.schedule.dateHint') }}</mat-hint>
            <mat-error>
              @if (form.controls.date.hasError('matDatepickerParse')) {
                {{ t('admin.schedule.errors.parse') }}
              } @else if (form.controls.date.hasError('matDatepickerMin')) {
                {{ t('admin.schedule.errors.past') }}
              } @else {
                {{ t('property.form.errors.required') }}
              }
            </mat-error>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ t('admin.schedule.time') }}</mat-label>
            <mat-select formControlName="time">
              @for (s of slots(); track s) {
                <mat-option [value]="s">{{ label(s) }}</mat-option>
              }
            </mat-select>
            <mat-error>{{ t('property.form.errors.required') }}</mat-error>
          </mat-form-field>
        </form>
      </mat-dialog-content>
      <mat-dialog-actions>
        @if (data.scheduledAt) {
          <button mat-button type="button" class="clear" (click)="clear()">{{ t('admin.schedule.clear') }}</button>
        }
        <button mat-button type="button" mat-dialog-close>{{ t('common.cancel') }}</button>
        <button mat-flat-button type="submit" form="sched-form">{{ t('admin.schedule.save') }}</button>
      </mat-dialog-actions>
    </ng-container>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [`
    .ctx { display: flex; flex-direction: column; gap: 2px; margin-bottom: var(--s4); color: var(--ink); font-weight: 600; }
    .grid { display: grid; gap: var(--s3); padding-top: var(--s1); }
    .clear { margin-right: auto; color: var(--terra-ink); }
    @media (min-width: 480px) { .grid { grid-template-columns: 1.3fr 1fr; align-items: start; } }
  `],
})
export class ScheduleDialogComponent {
  readonly data = inject<ScheduleDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ScheduleDialogComponent, ScheduleDialogResult>);
  private readonly lang = inject(LanguageService).lang;

  /** En táctil el calendario se abre a pantalla, con celdas más grandes. */
  readonly touch = matchMedia('(pointer: coarse)').matches;
  readonly today = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  })();

  private readonly initial = this.data.scheduledAt ? new Date(this.data.scheduledAt) : null;
  private readonly initialTime = this.initial
    ? `${pad(this.initial.getHours())}:${pad(this.initial.getMinutes())}`
    : '10:00';

  readonly form = inject(FormBuilder).group({
    date: [this.initial ? new Date(this.initial.getFullYear(), this.initial.getMonth(), this.initial.getDate()) : null as Date | null, Validators.required],
    time: [this.initialTime, Validators.required],
  });

  /** Si la hora guardada no cae en una franja (10:15), se añade para no perderla. */
  readonly slots = computed(() =>
    SLOTS.includes(this.initialTime) ? SLOTS : [...SLOTS, this.initialTime].sort(),
  );

  /** "14:30" en el idioma activo (2:30 PM en inglés). */
  label(slot: string): string {
    const [h, m] = slot.split(':').map(Number);
    return new Intl.DateTimeFormat(LOCALES[this.lang()], { timeStyle: 'short' }).format(new Date(2000, 0, 1, h, m));
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { date, time } = this.form.getRawValue();
    const [h, m] = (time ?? '10:00').split(':').map(Number);
    const at = new Date(date!.getFullYear(), date!.getMonth(), date!.getDate(), h, m);
    this.ref.close({ iso: at.toISOString() });
  }

  clear(): void {
    this.ref.close({ iso: null });
  }
}
