import { Component, Signal, computed, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Subject, merge, of, timer } from 'rxjs';
import { catchError, debounce, distinctUntilChanged, map, switchMap } from 'rxjs/operators';
import { RouterLink } from '@angular/router';
import { ListingGridComponent } from '../../../shared/components/listing-grid/listing-grid.component';
import { BusinessTypeCriteriaPanelComponent } from '../business-type-criteria-panel/business-type-criteria-panel.component';
import { ListingService } from '../../../core/services/listing.service';
import { BusinessTypeCriteriaOption, BusinessTypeCriteriaService } from '../../../core/services/business-type-criteria.service';
import { BrokerageService } from '../../../core/services/brokerage.service';
import { SavedSearchService } from '../../../core/services/saved-search.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { Listing, ListingFilters, ListingType, PROPERTY_TYPE_FILTER_OPTIONS, PavedStreetFilter, PropertyType, VialidadType } from '../../../core/models/listing.model';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { applyCurrencyMask } from '../../../shared/utils/currency-input';
import { isBrowser } from '../../../core/utils/platform';
import { SkeletonLoaderComponent } from '../../../shared/components/skeleton-loader/skeleton-loader.component';
import { StatePanelComponent } from '../../../shared/components/state-panel/state-panel.component';

const PAGE_SIZE = 24;
const FILTER_DEBOUNCE_MS = 300;

@Component({
  selector: 'app-listing-list',
  standalone: true,
  imports: [
    RouterLink,
    ListingGridComponent,
    BusinessTypeCriteriaPanelComponent,
    TranslatePipe,
    SkeletonLoaderComponent,
    StatePanelComponent
  ],
  templateUrl: './listing-list.component.html',
  styleUrl: './listing-list.component.css'
})
export class ListingListComponent {
  readonly typeFilter = signal<ListingType | 'all'>('all');
  readonly propertyTypeFilter = signal<PropertyType | 'all'>('all');
  protected readonly propertyTypeOptions = PROPERTY_TYPE_FILTER_OPTIONS;
  // 'all' = no viability filter; otherwise a BusinessTypeCriteria.Key (see
  // businessTypeCriteriaService.options for the dropdown's own list of valid keys).
  readonly viabilityFilter = signal<string>('all');
  // Both fields already existed on Listing (fed into the viability engine's own checks) but had
  // no filter UI anywhere — the cheapest item on the competitor/feature review's own list, since
  // no new data or backend work was needed, just exposing what's already captured.
  readonly cornerLotFilter = signal<'all' | 'corner' | 'notCorner'>('all');
  readonly vialidadFilter = signal<VialidadType | 'all'>('all');
  readonly pavedStreetFilter = signal<PavedStreetFilter | 'all'>('all');
  readonly fundingFilter = signal<'all' | 'cash' | 'bankFinancing' | 'infonavitFovissste'>('all');
  // Mirrors /mapa's own minPrice/maxPrice/minBeds/minBaths filters (map-view.component.ts). None
  // of these depend on the map (no polygon/bounds involved), unlike municipalityFilter.
  readonly minPrice = signal<number | null>(null);
  readonly maxPrice = signal<number | null>(null);
  readonly minBeds = signal<number | 'any'>('any');
  readonly minBaths = signal<number | 'any'>('any');
  protected readonly vialidadOptions: VialidadType[] = ['avenidaPrincipal', 'calleSecundaria', 'privada'];
  private static readonly VIALIDAD_LABEL_KEYS: Record<VialidadType, string> = {
    avenidaPrincipal: 'listingForm.vialidadAvenidaPrincipal',
    calleSecundaria: 'listingForm.vialidadCalleSecundaria',
    privada: 'listingForm.vialidadPrivada'
  };

  protected vialidadLabelKey(type: VialidadType): string {
    return ListingListComponent.VIALIDAD_LABEL_KEYS[type];
  }
  readonly search = signal('');
  readonly companyFilter = signal('');
  readonly brokerages = signal<string[]>([]);
  readonly showSaveSearchForm = signal(false);
  readonly saveSearchName = signal('');

  private readonly filters = computed<ListingFilters>(() => {
    const type = this.typeFilter();
    const propertyType = this.propertyTypeFilter();
    const viability = this.viabilityFilter();
    const cornerLot = this.cornerLotFilter();
    const vialidad = this.vialidadFilter();
    const pavedStreet = this.pavedStreetFilter();
    const funding = this.fundingFilter();
    const minBeds = this.minBeds();
    const minBaths = this.minBaths();
    return {
      listingType: type === 'all' ? undefined : type,
      propertyType: propertyType === 'all' ? undefined : propertyType,
      viableForBusinessType: viability === 'all' ? undefined : viability,
      cornerLot: cornerLot === 'all' ? undefined : cornerLot === 'corner',
      vialidadType: vialidad === 'all' ? undefined : vialidad,
      pavedStreet: pavedStreet === 'all' ? undefined : pavedStreet,
      funding: funding === 'all' ? undefined : funding,
      minPrice: this.minPrice() ?? undefined,
      maxPrice: this.maxPrice() ?? undefined,
      minBedrooms: minBeds === 'any' ? undefined : minBeds,
      minBathrooms: minBaths === 'any' ? undefined : minBaths,
      search: this.search().trim() || undefined,
      company: this.companyFilter().trim() || undefined
    };
  });

  private readonly results = signal<Listing[]>([]);
  readonly totalCount = signal(0);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly loadError = signal(false);
  readonly hasMore = computed(() => this.results().length < this.totalCount());

  // The filters and page behind what's on screen — "load more" extends these, never filters the
  // visitor has changed but that haven't been requested yet.
  private applied: ListingFilters = {};
  private page = 1;
  private readonly more$ = new Subject<void>();
  private readonly retry$ = new Subject<{ filters: ListingFilters; page: number }>();

  // A failed, unfiltered first load falls back to the last feed that did load (see
  // ListingService). With filters on, a cached unfiltered list would contradict them.
  readonly showingCache = computed(
    () =>
      this.loadError() &&
      this.results().length === 0 &&
      Object.values(this.filters()).every((value) => value === undefined) &&
      this.listingService.cachedListings().length > 0
  );
  readonly listings = computed(() => (this.showingCache() ? this.listingService.cachedListings() : this.results()));

  protected readonly businessTypeOptions: Signal<BusinessTypeCriteriaOption[]>;

  constructor(
    private readonly listingService: ListingService,
    private readonly brokerageService: BrokerageService,
    private readonly savedSearchService: SavedSearchService,
    private readonly notification: NotificationService,
    protected readonly auth: AuthService,
    protected readonly translation: TranslationService,
    businessTypeCriteriaService: BusinessTypeCriteriaService,
    seo: SeoService
  ) {
    this.businessTypeOptions = businessTypeCriteriaService.options;
    // Prerendering has no API to call: the static page keeps the skeleton, not a load error.
    if (isBrowser()) this.watchSearch();
    this.brokerageService.search().subscribe((names) => this.brokerages.set(names));
    seo.set({
      title: 'Propiedades en venta y renta',
      description: 'Busca casas, departamentos y terrenos en venta y renta en México, filtra por precio, tipo y ubicación.',
      path: this.translation.path('listings'),
      hreflang: this.translation.hreflangPaths('listings')
    });
  }

  loadMore(): void {
    this.more$.next();
  }

  retry(): void {
    this.retry$.next({ filters: this.applied, page: 1 });
  }

  // One stream for filter changes, "load more" and retry, so switchMap drops any response that a
  // newer request has made obsolete.
  private watchSearch(): void {
    let first = true;
    const filterChanges$ = toObservable(this.filters).pipe(
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      // Typing fires a change per keystroke; only the first load skips the wait.
      debounce(() => {
        const wait = first ? of(0) : timer(FILTER_DEBOUNCE_MS);
        first = false;
        return wait;
      }),
      map((filters) => ({ filters, page: 1 }))
    );
    const more$ = this.more$.pipe(map(() => ({ filters: this.applied, page: this.page + 1 })));

    merge(filterChanges$, more$, this.retry$)
      .pipe(
        switchMap(({ filters, page }) => {
          this.applied = filters;
          this.loadError.set(false);
          this.loading.set(page === 1);
          this.loadingMore.set(page > 1);
          return this.listingService.search(filters, page, PAGE_SIZE).pipe(
            map((result) => ({ result, page })),
            catchError(() => of({ result: null, page }))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ result, page }) => {
        this.loading.set(false);
        this.loadingMore.set(false);
        if (!result) {
          this.loadError.set(true);
          // Page 1 failed: what's on screen belongs to the previous filters.
          if (page === 1) {
            this.results.set([]);
            this.totalCount.set(0);
          }
          return;
        }
        this.page = page;
        this.totalCount.set(result.totalCount);
        // A listing published between two pages shifts the offsets; don't show a row twice.
        const seen = new Set(page === 1 ? [] : this.results().map((l) => l.id));
        const fresh = result.items.filter((l) => !seen.has(l.id));
        this.results.set(page === 1 ? fresh : [...this.results(), ...fresh]);
      });
  }

  setTypeFilter(type: ListingType | 'all'): void {
    this.typeFilter.set(type);
  }

  setPropertyTypeFilter(propertyType: PropertyType | 'all'): void {
    this.propertyTypeFilter.set(propertyType);
  }

  setViabilityFilter(key: string): void {
    this.viabilityFilter.set(key);
  }

  setCornerLotFilter(value: 'all' | 'corner' | 'notCorner'): void {
    this.cornerLotFilter.set(value);
  }

  setVialidadFilter(value: VialidadType | 'all'): void {
    this.vialidadFilter.set(value);
  }

  setPavedStreetFilter(value: PavedStreetFilter | 'all'): void {
    this.pavedStreetFilter.set(value);
  }

  setFundingFilter(value: 'all' | 'cash' | 'bankFinancing' | 'infonavitFovissste'): void {
    this.fundingFilter.set(value);
  }

  setMinPrice(target: HTMLInputElement): void {
    const digits = applyCurrencyMask(target);
    this.minPrice.set(digits === '' ? null : Number(digits));
  }

  setMaxPrice(target: HTMLInputElement): void {
    const digits = applyCurrencyMask(target);
    this.maxPrice.set(digits === '' ? null : Number(digits));
  }

  setMinBeds(value: string): void {
    this.minBeds.set(value === 'any' ? 'any' : Number(value));
  }

  setMinBaths(value: string): void {
    this.minBaths.set(value === 'any' ? 'any' : Number(value));
  }

  onSearchChange(term: string): void {
    this.search.set(term);
  }

  setCompanyFilter(term: string): void {
    this.companyFilter.set(term);
  }

  toggleSaveSearchForm(): void {
    this.showSaveSearchForm.update((v) => !v);
  }

  setSaveSearchName(name: string): void {
    this.saveSearchName.set(name);
  }

  saveCurrentSearch(): void {
    const name = this.saveSearchName().trim();
    if (!name) return;

    const type = this.typeFilter();

    this.savedSearchService
      .create({
        name,
        listingType: type === 'all' ? undefined : type
      })
      .subscribe({
        next: () => {
          this.notification.success('savedSearches.saved');
          this.saveSearchName.set('');
          this.showSaveSearchForm.set(false);
        },
        error: () => this.notification.error('savedSearches.saveError')
      });
  }
}
