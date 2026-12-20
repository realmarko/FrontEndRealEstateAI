import { Component, Signal, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListingGridComponent } from '../../../shared/components/listing-grid/listing-grid.component';
import { BusinessTypeCriteriaPanelComponent } from '../business-type-criteria-panel/business-type-criteria-panel.component';
import { ListingService } from '../../../core/services/listing.service';
import { BusinessTypeCriteriaOption, BusinessTypeCriteriaService } from '../../../core/services/business-type-criteria.service';
import { BrokerageService } from '../../../core/services/brokerage.service';
import { SavedSearchService } from '../../../core/services/saved-search.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { ListingType, PROPERTY_TYPE_FILTER_OPTIONS, PropertyType, VialidadType } from '../../../core/models/listing.model';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { applyCurrencyMask } from '../../../shared/utils/currency-input';

@Component({
  selector: 'app-listing-list',
  standalone: true,
  imports: [RouterLink, ListingGridComponent, BusinessTypeCriteriaPanelComponent, TranslatePipe],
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
  readonly fundingFilter = signal<'all' | 'cash' | 'bankFinancing' | 'infonavitFovissste'>('all');
  // Mirrors /mapa's own minPrice/maxPrice/minBeds/minBaths filters (map-view.component.ts) —
  // client-side only, same as the rest of this component's filters, and none of these depend on
  // the map (no polygon/bounds involved), unlike municipalityFilter which stays map-only.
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

  readonly listings = computed(() => {
    const type = this.typeFilter();
    const propertyType = this.propertyTypeFilter();
    const viability = this.viabilityFilter();
    const cornerLot = this.cornerLotFilter();
    const vialidad = this.vialidadFilter();
    const funding = this.fundingFilter();
    const minP = this.minPrice();
    const maxP = this.maxPrice();
    const minBd = this.minBeds();
    const minBa = this.minBaths();
    const term = this.search().trim().toLowerCase();
    const company = this.companyFilter().trim().toLowerCase();

    return this.listingService.effectiveListings().filter((listing) => {
      const matchesType = type === 'all' || listing.type === type;
      const matchesPropertyType = propertyType === 'all' || listing.propertyType === propertyType;
      const matchesViability = viability === 'all' || listing.viableForBusinessTypes.includes(viability);
      const matchesCornerLot =
        cornerLot === 'all' || (cornerLot === 'corner' ? listing.isCornerLot === true : listing.isCornerLot === false);
      const matchesVialidad = vialidad === 'all' || listing.primaryVialidadType === vialidad;
      const matchesFunding =
        funding === 'all' ||
        (funding === 'cash'
          ? listing.acceptsCashPayment === true
          : funding === 'bankFinancing'
            ? listing.acceptsBankFinancing === true
            : listing.acceptsInfonavitFovissste === true);
      const matchesMinPrice = minP === null || listing.price >= minP;
      const matchesMaxPrice = maxP === null || listing.price <= maxP;
      const matchesBeds = minBd === 'any' || listing.bedrooms >= minBd;
      const matchesBaths = minBa === 'any' || listing.bathrooms >= minBa;
      const matchesTerm =
        !term ||
        listing.title.toLowerCase().includes(term) ||
        listing.address.toLowerCase().includes(term);
      const matchesCompany = !company || (listing.ownerCompany?.toLowerCase().includes(company) ?? false);
      return (
        matchesType &&
        matchesPropertyType &&
        matchesViability &&
        matchesCornerLot &&
        matchesVialidad &&
        matchesFunding &&
        matchesMinPrice &&
        matchesMaxPrice &&
        matchesBeds &&
        matchesBaths &&
        matchesTerm &&
        matchesCompany
      );
    });
  });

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
    this.brokerageService.search().subscribe((names) => this.brokerages.set(names));
    seo.set({
      title: 'Propiedades en venta y renta',
      description: 'Busca casas, departamentos y terrenos en venta y renta en México, filtra por precio, tipo y ubicación.',
      path: this.translation.path('listings'),
      hreflang: this.translation.hreflangPaths('listings')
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
