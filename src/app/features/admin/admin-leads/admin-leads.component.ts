import { Component, OnInit, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { EvaluacionCadena, Lead, LEAD_STATUSES, LeadService, LeadStatus, PoiCategoryResult } from '../../../core/services/lead.service';
import { LAND_TENURE_FROM_STRING, LAND_TENURE_TO_NUMBER } from '../../../core/services/listing-api.adapter';
import { LandTenureType } from '../../../core/models/listing.model';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { FormErrorComponent } from '../../../shared/components/form-error/form-error.component';
import { PhoneInputDirective } from '../../../shared/directives/phone-input.directive';

// Tri-state select value for a ficha bool field — '' means "no sé / sin capturar" (null on the
// wire, EvaluacionCadenasService reports FaltaDato for it), matching espacial-design-rules'
// sí/no/no sé convention for an optional boolean the admin may not have confirmed yet.
type TriState = '' | 'true' | 'false';
const triStateToBool = (value: TriState): boolean | null => (value === '' ? null : value === 'true');
const boolToTriState = (value: boolean | null): TriState => (value == null ? '' : value ? 'true' : 'false');

export const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

// Enum member name -> i18n key, same lookup-map pattern as every other fixed catalog in this
// codebase (e.g. map-view's VIALIDAD_LABEL_KEYS) rather than string-concatenating the key in the
// template, which would silently produce an untranslated 'adminLeads.status.Foo' if a status
// name and its i18n key ever drifted apart.
const STATUS_LABEL_KEYS: Record<LeadStatus, string> = {
  Nuevo: 'adminLeads.status.Nuevo',
  Contactado: 'adminLeads.status.Contactado',
  FichaCompleta: 'adminLeads.status.FichaCompleta',
  CumpleMinimos: 'adminLeads.status.CumpleMinimos',
  ExclusivaFirmada: 'adminLeads.status.ExclusivaFirmada',
  DossierEnviado: 'adminLeads.status.DossierEnviado',
  Cerrado: 'adminLeads.status.Cerrado',
  Descartado: 'adminLeads.status.Descartado'
};

const VEREDICTO_LABEL_KEYS: Record<EvaluacionCadena['veredicto'], string> = {
  Cumple: 'adminLeads.veredicto.Cumple',
  NoCumple: 'adminLeads.veredicto.NoCumple',
  Posible: 'adminLeads.veredicto.Posible',
  SinPerfil: 'adminLeads.veredicto.SinPerfil'
};

const ESTADO_LABEL_KEYS: Record<EvaluacionCadena['criterios'][number]['estado'], string> = {
  Cumple: 'adminLeads.estado.Cumple',
  NoCumple: 'adminLeads.estado.NoCumple',
  FaltaDato: 'adminLeads.estado.FaltaDato'
};

// Reuses the listing-form's own tenure labels (listingForm.tenurePrivado etc.) rather than a
// second copy of the same four strings under a new adminLeads.* key.
const LAND_TENURE_LABEL_KEYS: Record<LandTenureType, string> = {
  privado: 'listingForm.tenurePrivado',
  ejidal: 'listingForm.tenureEjidal',
  comunal: 'listingForm.tenureComunal',
  enRegularizacion: 'listingForm.tenureEnRegularizacion'
};

@Component({
  selector: 'app-admin-leads',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, FormsModule, ReactiveFormsModule, TranslatePipe, FormErrorComponent, PhoneInputDirective],
  templateUrl: './admin-leads.component.html',
  styleUrl: './admin-leads.component.css'
})
export class AdminLeadsComponent implements OnInit {
  readonly leads = signal<Lead[]>([]);
  readonly totalCount = signal(0);
  readonly loading = signal(false);
  readonly statusFilter = signal<LeadStatus | 'all'>('all');
  readonly page = signal(1);
  readonly pageSize = signal<number>(PAGE_SIZE_OPTIONS[1]);
  readonly pageSizeOptions = PAGE_SIZE_OPTIONS;
  readonly expandedId = signal<string | null>(null);
  readonly saving = signal(false);

  // The expanded card's own draft edits — not written back into leads() until the save actually
  // succeeds, so a save failure (or just closing the card) never leaves the list showing a status
  // the backend never confirmed.
  draftStatus: LeadStatus = 'Nuevo';
  draftInternalNotes = '';
  draftDiscardReason = '';
  // "Ficha" fields for the cadena-criteria evaluation below — text inputs (not number) so an
  // empty field can mean "no capturado" instead of coercing to 0, same reasoning as the create
  // form's lotSizeSqm/askingPrice fields.
  draftLotSizeSqm = '';
  draftFrenteM = '';
  draftFondoM = '';
  draftEsEsquina: TriState = '';
  draftNumVialidadesPrincipales = '';
  draftRegimen: LandTenureType | '' = '';
  draftLibreGravamen: TriState = '';
  draftUsoSueloCompatible: TriState = '';
  draftCallePavimentada: TriState = '';

  readonly statuses = LEAD_STATUSES;
  readonly statusLabelKey = (status: LeadStatus) => STATUS_LABEL_KEYS[status];
  readonly landTenureOptions: LandTenureType[] = ['privado', 'ejidal', 'comunal', 'enRegularizacion'];
  readonly veredictoLabelKey = (veredicto: EvaluacionCadena['veredicto']) => VEREDICTO_LABEL_KEYS[veredicto];
  readonly estadoLabelKey = (estado: EvaluacionCadena['criterios'][number]['estado']) => ESTADO_LABEL_KEYS[estado];
  readonly landTenureLabelKey = (tenure: LandTenureType) => LAND_TENURE_LABEL_KEYS[tenure];

  // "Evaluación por cadena" section of the expanded card — fetched on demand (one request per
  // active Cadena server-side), not alongside the lead list itself.
  readonly evaluaciones = signal<EvaluacionCadena[] | null>(null);
  readonly loadingEvaluaciones = signal(false);

  // "Qué hay cerca" section — a pasted Google Maps link resolved into Lead.latitude/longitude
  // (savingLocation/locationError), then the POI-proximity report fetched on demand against it
  // (poiResults/loadingPoi/poiError), same on-demand pattern as evaluaciones above.
  draftMapsLink = '';
  readonly savingLocation = signal(false);
  readonly locationError = signal<string | null>(null);
  readonly poiResults = signal<PoiCategoryResult[] | null>(null);
  readonly loadingPoi = signal(false);
  readonly poiError = signal<string | null>(null);

  // The "Nuevo lead" form — for a terreno the operator got by phone/WhatsApp/in person, entered
  // directly instead of going through the public /vende-tu-terreno form. Same fields/validation
  // as SellLandLandingComponent's own form, since it posts to the same shape (SellerLeadInput).
  readonly showCreateForm = signal(false);
  readonly creating = signal(false);
  private readonly fb = inject(FormBuilder);
  readonly createForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(200)]],
    phone: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(10)]],
    email: ['', [Validators.email, Validators.maxLength(320)]],
    location: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
    lotSizeSqm: ['', [Validators.pattern(/^[\d,\s]*$/)]],
    askingPrice: ['', [Validators.pattern(/^[\d,\s]*$/)]],
    notes: ['', [Validators.maxLength(2000)]]
  });

  private loadSequence = 0;

  constructor(
    private readonly leadService: LeadService,
    private readonly notification: NotificationService,
    seo: SeoService
  ) {
    seo.set({ title: 'Captación de terrenos (admin)', description: 'Leads de dueños de terrenos y su seguimiento.', path: '/admin/captacion-terrenos' });
  }

  ngOnInit(): void {
    this.load();
  }

  setFilter(filter: LeadStatus | 'all'): void {
    if (filter === this.statusFilter()) return;
    this.statusFilter.set(filter);
    this.page.set(1);
    this.load();
  }

  setPageSize(size: number): void {
    if (size === this.pageSize()) return;
    this.pageSize.set(size);
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages()) return;
    this.page.set(page);
    this.load();
  }

  totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount() / this.pageSize()));
  }

  toggleExpanded(lead: Lead): void {
    if (this.expandedId() === lead.id) {
      this.expandedId.set(null);
      return;
    }
    this.expandedId.set(lead.id);
    this.draftStatus = lead.status;
    this.draftInternalNotes = lead.internalNotes ?? '';
    this.draftDiscardReason = lead.discardReason ?? '';
    this.draftLotSizeSqm = lead.lotSizeSqm != null ? String(lead.lotSizeSqm) : '';
    this.draftFrenteM = lead.frenteM != null ? String(lead.frenteM) : '';
    this.draftFondoM = lead.fondoM != null ? String(lead.fondoM) : '';
    this.draftEsEsquina = boolToTriState(lead.esEsquina);
    this.draftNumVialidadesPrincipales = lead.numVialidadesPrincipales != null ? String(lead.numVialidadesPrincipales) : '';
    this.draftRegimen = lead.regimen ? LAND_TENURE_FROM_STRING[lead.regimen] : '';
    this.draftLibreGravamen = boolToTriState(lead.libreGravamen);
    this.draftUsoSueloCompatible = boolToTriState(lead.usoSueloCompatible);
    this.draftCallePavimentada = boolToTriState(lead.callePavimentada);
    this.evaluaciones.set(null);
    this.draftMapsLink = '';
    this.locationError.set(null);
    this.poiResults.set(null);
    this.poiError.set(null);
  }

  save(lead: Lead): void {
    if (this.saving()) return;
    this.saving.set(true);

    const parseNumber = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

    this.leadService
      .update(lead.id, {
        status: this.draftStatus,
        internalNotes: this.draftInternalNotes,
        discardReason: this.draftDiscardReason,
        lotSizeSqm: parseNumber(this.draftLotSizeSqm),
        frenteM: parseNumber(this.draftFrenteM),
        fondoM: parseNumber(this.draftFondoM),
        esEsquina: triStateToBool(this.draftEsEsquina),
        numVialidadesPrincipales: parseNumber(this.draftNumVialidadesPrincipales),
        regimen: this.draftRegimen ? LAND_TENURE_TO_NUMBER[this.draftRegimen] : null,
        libreGravamen: triStateToBool(this.draftLibreGravamen),
        usoSueloCompatible: triStateToBool(this.draftUsoSueloCompatible),
        callePavimentada: triStateToBool(this.draftCallePavimentada)
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          this.leads.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
          this.notification.success('adminLeads.saved');
          this.expandedId.set(null);
        },
        error: () => this.notification.error('adminLeads.saveError')
      });
  }

  evaluar(lead: Lead): void {
    if (this.loadingEvaluaciones()) return;
    this.loadingEvaluaciones.set(true);
    this.leadService
      .evaluaciones(lead.id)
      .pipe(finalize(() => this.loadingEvaluaciones.set(false)))
      .subscribe({
        next: (result) => {
          // The admin may have closed this card (or opened a different one) before the response
          // came back — only apply it if they're still looking at the lead it's for.
          if (this.expandedId() === lead.id) this.evaluaciones.set(result);
        },
        error: () => this.notification.error('adminLeads.evaluacionesError')
      });
  }

  guardarUbicacion(lead: Lead): void {
    if (this.savingLocation() || !this.draftMapsLink.trim()) return;
    this.savingLocation.set(true);
    this.locationError.set(null);

    this.leadService
      .setLocation(lead.id, this.draftMapsLink.trim())
      .pipe(finalize(() => this.savingLocation.set(false)))
      .subscribe({
        next: (updated) => {
          this.leads.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
          if (this.expandedId() === lead.id) {
            this.draftMapsLink = '';
            this.poiResults.set(null);
          }
          this.notification.success('adminLeads.locationSaved');
        },
        error: (err) => {
          if (this.expandedId() === lead.id) {
            this.locationError.set(err?.error?.message ?? null);
          }
        }
      });
  }

  analizarCercania(lead: Lead): void {
    if (this.loadingPoi()) return;
    this.loadingPoi.set(true);
    this.poiError.set(null);

    this.leadService
      .poiProximity(lead.id)
      .pipe(finalize(() => this.loadingPoi.set(false)))
      .subscribe({
        next: (result) => {
          if (this.expandedId() === lead.id) this.poiResults.set(result);
        },
        error: (err) => {
          if (this.expandedId() === lead.id) this.poiError.set(err?.error?.message ?? null);
        }
      });
  }

  toggleCreateForm(): void {
    this.showCreateForm.update((v) => !v);
    if (!this.showCreateForm()) this.createForm.reset();
  }

  createLead(): void {
    if (this.creating()) return;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    const { name, phone, email, location, lotSizeSqm, askingPrice, notes } = this.createForm.getRawValue();
    // Strips the thousands-separator commas/spaces the pattern validator above accepts, same as
    // SellLandLandingComponent.submit — Number("800,000") is NaN, Number("800000") isn't.
    const parseAmount = (raw: string): number | undefined => {
      const digits = raw.replace(/[,\s]/g, '');
      return digits ? Number(digits) : undefined;
    };

    this.creating.set(true);
    this.leadService
      .create({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        location: location.trim(),
        lotSizeSqm: parseAmount(lotSizeSqm),
        askingPrice: parseAmount(askingPrice),
        notes: notes.trim() || undefined
      })
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (created) => {
          // Prepended, not reloaded from the server — this list is sorted newest-first, so the
          // lead just created belongs at the very top of page 1 under the current filter. Off of
          // page 1, prepending it here would wrongly mix it into whatever page is showing instead
          // of the page-1 slot it actually occupies, so this only touches the visible list when
          // page 1 is what's showing; totalCount still grows either way so the page count stays
          // correct if the admin pages back to 1.
          if (this.page() === 1 && (this.statusFilter() === 'all' || this.statusFilter() === 'Nuevo')) {
            this.leads.update((list) => [created, ...list].slice(0, this.pageSize()));
          }
          this.totalCount.update((count) => count + 1);
          this.notification.success('adminLeads.created');
          this.createForm.reset();
          this.showCreateForm.set(false);
        },
        error: () => this.notification.error('adminLeads.createError')
      });
  }

  private load(): void {
    this.loading.set(true);
    const status = this.statusFilter();
    const pageSize = this.pageSize();
    const sequence = ++this.loadSequence;

    this.leadService
      .list({ status: status === 'all' ? undefined : status, page: this.page(), pageSize })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          if (sequence !== this.loadSequence) return;

          const maxPage = Math.max(1, Math.ceil(result.totalCount / pageSize));
          if (result.items.length === 0 && this.page() > maxPage) {
            this.page.set(maxPage);
            this.load();
            return;
          }

          this.leads.set(result.items);
          this.totalCount.set(result.totalCount);
        },
        error: () => {
          if (sequence !== this.loadSequence) return;
          this.notification.error('adminLeads.loadError');
        }
      });
  }
}
