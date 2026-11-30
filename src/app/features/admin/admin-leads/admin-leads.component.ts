import { Component, OnInit, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { Lead, LEAD_STATUSES, LeadService, LeadStatus } from '../../../core/services/lead.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { FormErrorComponent } from '../../../shared/components/form-error/form-error.component';
import { PhoneInputDirective } from '../../../shared/directives/phone-input.directive';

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

  readonly statuses = LEAD_STATUSES;
  readonly statusLabelKey = (status: LeadStatus) => STATUS_LABEL_KEYS[status];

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
  }

  save(lead: Lead): void {
    if (this.saving()) return;
    this.saving.set(true);

    this.leadService
      .update(lead.id, {
        status: this.draftStatus,
        internalNotes: this.draftInternalNotes,
        discardReason: this.draftDiscardReason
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
