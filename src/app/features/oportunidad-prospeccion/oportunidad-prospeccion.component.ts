import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { GeomarketingService, OportunidadProspeccionRow } from '../../core/services/geomarketing.service';
import { BusinessTypeCriteriaService } from '../../core/services/business-type-criteria.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { StatePanelComponent } from '../../shared/components/state-panel/state-panel.component';
import { SeoService } from '../../core/services/seo.service';

const PAGE_SIZE = 20;
const MUNICIPIO_DEBOUNCE_MS = 300;

// "Cualquiera" (null) plus three fixed thresholds — a dual-range slider would imply a real upper
// bound (there isn't one: 100 is already the ceiling), so a segmented control matches
// espacial-design-rules #22 better than reusing the price-range control pattern.
const MIN_PUNTAJE_OPTIONS: { value: number | null; labelKey: string }[] = [
  { value: null, labelKey: 'oportunidadProspeccion.minPuntajeAny' },
  { value: 50, labelKey: 'oportunidadProspeccion.minPuntaje50' },
  { value: 70, labelKey: 'oportunidadProspeccion.minPuntaje70' },
  { value: 90, labelKey: 'oportunidadProspeccion.minPuntaje90' }
];

@Component({
  selector: 'app-oportunidad-prospeccion',
  standalone: true,
  imports: [TranslatePipe, SkeletonLoaderComponent, StatePanelComponent],
  templateUrl: './oportunidad-prospeccion.component.html',
  styleUrl: './oportunidad-prospeccion.component.css'
})
export class OportunidadProspeccionComponent {
  private readonly geomarketingService = inject(GeomarketingService);
  private readonly businessTypeCriteriaService = inject(BusinessTypeCriteriaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly minPuntajeOptions = MIN_PUNTAJE_OPTIONS;

  // Giro picker mirrors map-view's own oportunidadGiroOptions: BusinessTypeCriteria options
  // narrowed to only the keys that already have a region-wide recompute (see
  // GeomarketingService.availableOportunidadGiros's own comment) — never let a visitor land on a
  // giro that would just 404.
  readonly giroOptions = computed(() => {
    const available = this.geomarketingService.availableOportunidadGiros();
    return this.businessTypeCriteriaService.options().filter((option) => available.includes(option.key));
  });

  readonly municipalities = this.geomarketingService.municipalities;

  readonly selectedGiro = signal<string>(this.route.snapshot.queryParamMap.get('giro') ?? '');
  readonly selectedMunicipio = signal<string>('');
  readonly selectedMinPuntaje = signal<number | null>(null);

  readonly rows = signal<OportunidadProspeccionRow[]>([]);
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly loadError = signal(false);
  // 404 from the backend — this giro has never been recomputed, distinct from a 200 with zero
  // rows (filters narrowed a real result set down to nothing) — each needs its own copy, the
  // first points at the admin recompute step, the second just says "try looser filters".
  readonly giroHasNoData = signal(false);

  readonly hasMore = computed(() => this.rows().length < this.totalCount());

  private refreshSequence = 0;
  private municipioDebounceTimeout?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(SeoService).set({
      title: 'Modo prospección — Mapa de oportunidad',
      description: 'Lista rankeada de las mejores zonas para un giro comercial, según el mapa de oportunidad de Espacial.com.mx.',
      path: '/mapa-oportunidad'
    });

    // Defaults to the first available giro once the two independent HTTP calls behind
    // giroOptions() resolve (BusinessTypeCriteriaService.options / availableOportunidadGiros) —
    // same race as map-view's own oportunidadGiroOptions effect — but only when nothing valid is
    // already selected (so the ?giro= query param from /map's "Ver lista completa" link wins).
    effect(() => {
      const options = this.giroOptions();
      if (options.length && !options.some((option) => option.key === this.selectedGiro())) {
        this.selectedGiro.set(options[0].key);
      }
    });

    // Any filter change resets to page 1 and refetches — same one-signal-per-filter +
    // computed/effect pattern as listing-list.component.ts, adapted for a server-paginated list
    // instead of a client-side filter over an already-loaded array.
    effect(() => {
      const giro = this.selectedGiro();
      this.selectedMunicipio();
      this.selectedMinPuntaje();
      if (!giro) return;
      // untracked: fetch() reads page(), which must not make loadMore() re-run this reset.
      untracked(() => {
        this.page.set(1);
        this.fetch(false);
      });
    });
  }

  selectGiro(key: string): void {
    this.selectedGiro.set(key);
  }

  // Debounced — the datalist input fires on every keystroke, unlike the giro/minPuntaje pills,
  // which are discrete choices that should refetch immediately. Same 300ms as owners-list's own
  // search box.
  selectMunicipio(name: string): void {
    clearTimeout(this.municipioDebounceTimeout);
    this.municipioDebounceTimeout = setTimeout(() => this.selectedMunicipio.set(name), MUNICIPIO_DEBOUNCE_MS);
  }

  selectMinPuntaje(value: number | null): void {
    this.selectedMinPuntaje.set(value);
  }

  retry(): void {
    this.fetch(false);
  }

  loadMore(): void {
    this.page.update((p) => p + 1);
    this.fetch(true);
  }

  viewOnMap(row: OportunidadProspeccionRow): void {
    this.router.navigate(['/map'], {
      queryParams: { lat: row.lat, lng: row.lng, oportunidadGiro: this.selectedGiro() }
    });
  }

  private fetch(append: boolean): void {
    const giro = this.selectedGiro();
    const sequence = ++this.refreshSequence;
    this.loadError.set(false);
    if (append) {
      this.loadingMore.set(true);
    } else {
      this.loading.set(true);
      this.giroHasNoData.set(false);
      // The rows on screen belong to the previous filters — "load more" must not extend them.
      this.rows.set([]);
      this.totalCount.set(0);
    }

    this.geomarketingService
      .oportunidadProspeccion(giro, {
        municipio: this.selectedMunicipio() || undefined,
        minPuntaje: this.selectedMinPuntaje() ?? undefined,
        page: this.page(),
        pageSize: PAGE_SIZE
      })
      .subscribe({
        next: (result) => {
          if (sequence !== this.refreshSequence) return;
          this.loading.set(false);
          this.loadingMore.set(false);
          this.giroHasNoData.set(false);
          this.totalCount.set(result.totalCount);
          this.rows.set(append ? [...this.rows(), ...result.items] : result.items);
        },
        error: (err) => {
          if (sequence !== this.refreshSequence) return;
          this.loading.set(false);
          this.loadingMore.set(false);
          if (err.status === 404) {
            this.giroHasNoData.set(true);
            this.rows.set([]);
            this.totalCount.set(0);
          } else {
            // Step back so the next "load more" asks for the failed page again, not the one after.
            if (append) this.page.update((p) => p - 1);
            this.loadError.set(true);
          }
        }
      });
  }
}
