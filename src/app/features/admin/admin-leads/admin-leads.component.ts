import { Component, OnInit, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { Lead, LEAD_STATUSES, LeadService, LeadStatus } from '../../../core/services/lead.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';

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
  imports: [DatePipe, CurrencyPipe, FormsModule, TranslatePipe],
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
