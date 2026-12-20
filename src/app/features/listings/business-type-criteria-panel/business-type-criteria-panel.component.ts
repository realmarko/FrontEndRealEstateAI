import { Component, computed, inject, signal } from '@angular/core';
import {
  BusinessTypeCriteriaDetail,
  BusinessTypeCriteriaService
} from '../../../core/services/business-type-criteria.service';
import { StatePanelComponent } from '../../../shared/components/state-panel/state-panel.component';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

// Admin-only reference panel on /propiedades (see listing-list.component.html, gated behind
// auth.isAdmin() there) — lets an admin or sourcing agent check what a lot needs to even be worth
// screening for a given giro (AutoZone: lote mínimo, frente mínimo, etc.) before opening each
// listing's own full viability report. Reuses the exact same catalog ViabilityAnalysisService
// scores against (GET /api/business-type-criteria, already public) — not a separate source of
// truth, so a threshold tuned in admin/mapa-oportunidad or via the criteria PUT endpoint shows up
// here immediately, nothing to keep in sync by hand.
@Component({
  selector: 'app-business-type-criteria-panel',
  standalone: true,
  imports: [StatePanelComponent, SkeletonLoaderComponent, TranslatePipe],
  templateUrl: './business-type-criteria-panel.component.html',
  styleUrl: './business-type-criteria-panel.component.css'
})
export class BusinessTypeCriteriaPanelComponent {
  private readonly criteriaService = inject(BusinessTypeCriteriaService);

  // Collapsed by default — this is a reference panel for the rare "should I even screen this
  // listing for X" question, not something every admin visit to /propiedades needs open; the
  // HTTP request only fires the first time it's expanded (see toggleOpen).
  readonly open = signal(false);
  private fetched = false;

  readonly loading = signal(false);
  readonly loadError = signal(false);
  readonly criteria = signal<BusinessTypeCriteriaDetail[]>([]);
  readonly search = signal('');

  readonly filteredCriteria = computed(() => {
    const term = this.search().trim().toLowerCase();
    const sorted = [...this.criteria()].sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
    if (!term) return sorted;
    return sorted.filter((c) => c.displayName.toLowerCase().includes(term));
  });

  toggleOpen(): void {
    const next = !this.open();
    this.open.set(next);
    if (next && !this.fetched) {
      this.load();
    }
  }

  retry(): void {
    this.load();
  }

  private load(): void {
    this.fetched = true;
    this.loading.set(true);
    this.loadError.set(false);
    this.criteriaService.fetchDetailed().subscribe({
      next: (list) => {
        this.criteria.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
        this.fetched = false; // let retry() actually try again instead of silently no-op'ing
      }
    });
  }

  setSearch(term: string): void {
    this.search.set(term);
  }

  // null = sin preferencia (not applicable) is distinguished from true/false throughout this
  // panel, matching ViabilityAnalysisService's own "not applicable vs. unevaluated" convention for
  // these same nullable-bool fields — see BusinessTypeCriteria.PrefersCornerLot's own comment.
  protected cornerLotLabel(value: boolean | null): string | null {
    if (value === null) return null;
    return value ? 'listings.criteriaPanel.cornerLotPrefers' : 'listings.criteriaPanel.cornerLotAvoids';
  }

  protected highTrafficLabel(value: boolean | null): string | null {
    if (value === null) return null;
    return value ? 'listings.criteriaPanel.highTrafficPrefers' : 'listings.criteriaPanel.highTrafficAvoids';
  }

  protected fmt(value: number): string {
    return value.toLocaleString('es-MX');
  }

  protected acceptableLandUseList(value: string): string[] {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }
}
