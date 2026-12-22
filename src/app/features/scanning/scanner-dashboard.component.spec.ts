import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { AuthService } from '../../core/auth/auth.service';
import { AppHeaderComponent } from '../../core/layout/app-header.component';
import { Property, ScanStatus } from '../../core/models/database.types';
import { PropertyService } from '../properties/property.service';
import { PropertyMapComponent } from '../properties/quebec-city/property-map.component';
import { PhotoPickerComponent } from '../properties/shared/photo-picker.component';
import { ScanRequestFull, ScanService } from './scan.service';
import { ScannerDashboardComponent } from './scanner-dashboard.component';

const propiedad = {
  id: 'p1',
  expediente: 'EXP-202612-22-0001',
  contact_first_name: 'Marie',
  contact_last_name: 'Tremblay',
  contact_phone: '514 555 0101',
  contact_email: 'marie@example.com',
  unit_number: null,
  street: '123 rue Saint-Denis',
  city: 'Montréal',
  neighbourhood: null,
  latitude: null,
  longitude: null,
} as unknown as Property;

const visita = (status: ScanStatus): ScanRequestFull =>
  ({
    id: 'v1',
    property_id: 'p1',
    status,
    scheduled_at: '2026-12-23T15:00:00Z',
    properties: propiedad,
  }) as unknown as ScanRequestFull;

/**
 * El panel del escáner con los servicios simulados. Sin cabecera, mapa ni
 * selector de fotos: no intervienen en guardar.
 */
describe('ScannerDashboardComponent: guardar', () => {
  let fixture: ComponentFixture<ScannerDashboardComponent>;
  let scan: jasmine.SpyObj<ScanService>;
  let snack: jasmine.SpyObj<MatSnackBar>;

  async function montar(status: ScanStatus): Promise<void> {
    scan = jasmine.createSpyObj<ScanService>('ScanService', [
      'listRequests',
      'listTours',
      'listDimensions',
      'saveTours',
      'saveDimensions',
      'updateStatus',
    ]);
    scan.listRequests.and.resolveTo([visita(status)]);
    scan.listTours.and.resolveTo([]);
    scan.listDimensions.and.resolveTo([
      { id: 'd1', property_id: 'p1', room_name: 'Salon', width: 4, length: 5, area: 20, height: null, unit: 'm' },
    ]);
    scan.saveTours.and.resolveTo();
    scan.saveDimensions.and.resolveTo();
    scan.updateStatus.and.resolveTo();
    snack = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);

    TestBed.configureTestingModule({
      imports: [
        ScannerDashboardComponent,
        TranslocoTestingModule.forRoot({
          langs: { fr: {} },
          translocoConfig: { availableLangs: ['fr'], defaultLang: 'fr' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ScanService, useValue: scan },
        { provide: PropertyService, useValue: { listPhotos: () => Promise.resolve([]) } },
        { provide: AuthService, useValue: {} },
        { provide: MatSnackBar, useValue: snack },
      ],
    });
    TestBed.overrideComponent(ScannerDashboardComponent, {
      remove: { imports: [AppHeaderComponent, PropertyMapComponent, PhotoPickerComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA] },
    });

    fixture = TestBed.createComponent(ScannerDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // Abre la visita.
    boton('.req__t').click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function boton(selector: string): HTMLButtonElement {
    return fixture.nativeElement.querySelector(selector) as HTMLButtonElement;
  }

  /** Botones de la barra de acciones, por su texto (sin traducciones, el texto es la clave). */
  function acciones(): Record<string, HTMLButtonElement> {
    const botones = [...fixture.nativeElement.querySelectorAll('.actions button')] as HTMLButtonElement[];
    return Object.fromEntries(botones.map((b) => [b.textContent!.trim(), b]));
  }

  async function pulsar(texto: string): Promise<void> {
    acciones()[texto].click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('«Enregistrer sans terminer» guarda sin cambiar el estado de la visita', async () => {
    await montar('agendado');
    expect(Object.keys(acciones())).toEqual(['scanner.save', 'scanner.saveDraft']);

    await pulsar('scanner.saveDraft');

    expect(scan.saveTours).toHaveBeenCalledOnceWith('p1', []);
    expect(scan.saveDimensions).toHaveBeenCalledTimes(1);
    expect(scan.updateStatus).not.toHaveBeenCalled();
    expect(snack.open).toHaveBeenCalledOnceWith('scanner.savedDraft');
  });

  it('«Enregistrer et terminer» guarda y marca la visita como completada', async () => {
    await montar('agendado');

    await pulsar('scanner.save');

    expect(scan.saveDimensions).toHaveBeenCalledTimes(1);
    expect(scan.updateStatus).toHaveBeenCalledOnceWith('v1', 'completado');
    expect(snack.open).toHaveBeenCalledOnceWith('scanner.saved');
  });

  it('una visita ya terminada no ofrece guardar sin terminar', async () => {
    await montar('completado');
    expect(Object.keys(acciones())).toEqual(['scanner.save']);
  });

  it('un recorrido no permitido no se guarda y se explica', async () => {
    await montar('agendado');
    fixture.componentInstance.tours.set([{ embed_url: 'javascript://matterport.com/%0aalert(1)' }]);
    fixture.detectChanges();

    // No se pinta: en su lugar, el aviso (y el botón para quitarlo).
    expect(fixture.nativeElement.querySelector('.tour iframe')).toBeNull();
    expect(fixture.nativeElement.querySelector('.tour__no')?.textContent.trim()).toBe('scanner.errors.tourHost');
    expect(fixture.nativeElement.querySelector('.tour__del')).not.toBeNull();

    await pulsar('scanner.saveDraft');

    expect(scan.saveTours).not.toHaveBeenCalled();
    expect(fixture.componentInstance.errorKey()).toBe('scanner.errors.tourHost');
  });
});
