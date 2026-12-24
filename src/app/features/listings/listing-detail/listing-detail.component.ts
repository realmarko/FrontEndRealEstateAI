import { Component, DestroyRef, ElementRef, HostListener, Injector, NgZone, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CurrencyPipe, DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { isBrowser } from '../../../core/utils/platform';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { FavoritesService } from '../../../core/services/favorites.service';
import { ListingService } from '../../../core/services/listing.service';
import { InquiryService } from '../../../core/services/inquiry.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ActiveToast } from 'ngx-toastr';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import {
  CardinalOrientationType,
  ConstructionConditionType,
  DEFAULT_LISTING_IMAGE,
  LOW_SAMPLE_PRICE_COUNT_THRESHOLD,
  LandTenureType,
  Listing,
  ListingPriceComparison,
  LotShapeType,
  PriceHistoryEntry,
  ResidentialAnalysis,
  TopographyType,
  ViabilityAnalysis,
  isCommercialViabilityEligiblePropertyType,
  isHouseOrApartmentPropertyType,
  isLandOrCommercialPropertyType,
  isPureLandPropertyType,
  matchingBusinessTypeKey
} from '../../../core/models/listing.model';
import { loadGoogleMaps } from '../../../core/utils/load-google-maps';
import { ContactFormValue, ContactModalComponent } from '../../../shared/components/contact-modal/contact-modal.component';
import { TransferListingModalComponent } from '../../../shared/components/transfer-listing-modal/transfer-listing-modal.component';
import { Agent } from '../../../core/models/agent.model';
import { MortgageCalculatorComponent } from '../../../shared/components/mortgage-calculator/mortgage-calculator.component';
import { ListingGridComponent } from '../../../shared/components/listing-grid/listing-grid.component';
import { QrCodeModalComponent } from '../../../shared/components/qr-code-modal/qr-code-modal.component';
import { WhatsAppButtonComponent } from '../../../shared/components/whatsapp-button/whatsapp-button.component';
import { TooltipDirective } from '../../../shared/directives/tooltip.directive';
import { ScoreDonutComponent } from '../../../shared/components/score-donut/score-donut.component';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { LandUseCategoryService } from '../../../core/services/land-use-category.service';
import { PipelineService } from '../../../core/services/pipeline.service';
import { SaleProcessCreateInput } from '../../../core/models/pipeline.model';
import { NewDealModalComponent } from '../../pipeline/new-deal-modal/new-deal-modal.component';
import { shouldRecordView } from '../../../core/utils/view-dedup';
import { environment } from '../../../../environments/environment';
import { GeomarketingService, NearbySchool } from '../../../core/services/geomarketing.service';

// Tallies a TrafficGenerator[]-shaped list (viability's trafficGenerators, residential's
// nearbyAmenities — both carry a free-text `category` from the backend's own per-report search
// terms, e.g. "Escuela"/"Centro comercial") into category -> count, sorted most-common first so
// the nearby-summary chips read like a highlight reel rather than an arbitrary order.
function groupByCategory(items: { category: string }[]): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
  return [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);
}

// Recognizes youtube.com/watch, youtu.be, and already-an-embed-link youtube.com/embed URLs.
// Returns null for anything else (Matterport, Vimeo, a raw video file, ...), which the
// template treats as "no embeddable preview" and falls back to a plain external link instead.
function getYouTubeVideoId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// Recognizes a facebook.com/fb.watch video link (a page/profile video post, /watch?v=, or a
// /reel/ link) and wraps it in Facebook's public video-plugin iframe — unlike YouTube, there's no
// per-video numeric id to extract and build our own embed URL from, so the plugin takes the
// original share link as-is via its href param. Works for any public video without needing the
// Graph API or an app id; a private/unlisted video still renders as a login prompt inside the
// iframe rather than failing outright, which the template can't distinguish from a real embed.
function getFacebookVideoEmbedUrl(url: string): string | null {
  if (!/(?:facebook\.com\/.+\/videos\/|facebook\.com\/watch\/?\?v=|facebook\.com\/reel\/|fb\.watch\/)/.test(url)) return null;
  return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`;
}

// Agents paste WhatsApp/Maps/social links straight into the free-text description — there's no
// separate field for them — so a plain interpolation left them as unclickable text. Escapes the
// description first (so the text itself can't inject markup, and — quotes included — can't break
// out of the href="..." attribute built below from a URL match that isn't followed by whitespace),
// then wraps only the URL matches in <a> tags; trailing punctuation right after a URL (a period
// ending the sentence, a closing parenthesis, ...) is pulled back out of the link so it doesn't
// look like part of the address.
function linkifyDescription(description: string): string {
  const escaped = description
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  return escaped.replace(/https?:\/\/[^\s<]+/g, (match) => {
    const trailingPunctuation = match.match(/[.,;:!?)\]]+$/)?.[0] ?? '';
    const url = trailingPunctuation ? match.slice(0, -trailingPunctuation.length) : match;
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trailingPunctuation}`;
  });
}

@Component({
  selector: 'app-listing-detail',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink, TranslatePipe, TooltipDirective, ScoreDonutComponent, ContactModalComponent, TransferListingModalComponent, MortgageCalculatorComponent, ListingGridComponent, QrCodeModalComponent, WhatsAppButtonComponent, NewDealModalComponent],
  templateUrl: './listing-detail.component.html',
  styleUrl: './listing-detail.component.css'
})
export class ListingDetailComponent {
  @ViewChild('locationMap') private locationMapEl?: ElementRef<HTMLDivElement>;
  @ViewChild('streetView') private streetViewEl?: ElementRef<HTMLDivElement>;

  private readonly injector = inject(Injector);
  private readonly zone = inject(NgZone);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly listingService = inject(ListingService);
  protected readonly favorites = inject(FavoritesService);
  protected readonly auth = inject(AuthService);
  private readonly inquiryService = inject(InquiryService);
  private readonly notification = inject(NotificationService);
  protected readonly translation = inject(TranslationService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly seo = inject(SeoService);
  private readonly landUseCategoryService = inject(LandUseCategoryService);
  protected readonly pipeline = inject(PipelineService);
  private readonly geomarketing = inject(GeomarketingService);

  // A signal (not a plain field read once from route.snapshot) because this component instance
  // is reused by Angular's default route-reuse strategy when navigating between two listings on
  // the same route (e.g. clicking a "similar listings" card) — only the :id param changes, so
  // every piece of state keyed on it must be able to react to that, not just read it once.
  private readonly id = signal(this.route.snapshot.paramMap.get('id') ?? '');

  readonly listing = signal<Listing | undefined>(undefined);
  readonly loading = signal(true);
  readonly isFavorite = computed(() => this.favorites.isFavorite(this.id()));
  readonly isOwner = computed(() => this.auth.isOwnerOf(this.listing()?.ownerId));
  readonly isAdmin = this.auth.isAdmin;
  // "Enviar a producción" only makes sense on the dev deployment (sending TO prod) — see
  // environment.isDevEnvironment's own doc comment for why prod-deploy always has this false.
  readonly canSendToProd = computed(() => this.isAdmin() && environment.isDevEnvironment);
  readonly sendingToProd = signal(false);
  readonly isSold = computed(() => this.listing()?.status === 'soldOrRented');
  readonly updatingSoldStatus = signal(false);
  readonly isAgent = computed(() => this.auth.currentUser()?.roles.includes('Agent') ?? false);
  // Only meaningful once pipeline.refresh() has populated processes() — triggered below, in the
  // listing-load success handler, but only for an owner who's also an Agent (the only case the
  // "Add to pipeline" button in the template is shown for).
  readonly inPipeline = computed(() => this.pipeline.processes().some((p) => p.listingId === this.id()));
  readonly showPipelineModal = signal(false);
  readonly savingPipelineDeal = signal(false);

  // Only YouTube and Facebook links get an inline player (see getYouTubeVideoId /
  // getFacebookVideoEmbedUrl) — anything else (Matterport, Vimeo, a raw video file, ...) falls
  // back to a plain "open in new tab" link in the template.
  readonly videoEmbedUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.listing()?.videoTourUrl;
    if (!url) return null;
    const videoId = getYouTubeVideoId(url);
    if (videoId) return this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube.com/embed/${videoId}`);
    const facebookEmbedUrl = getFacebookVideoEmbedUrl(url);
    if (facebookEmbedUrl) return this.sanitizer.bypassSecurityTrustResourceUrl(facebookEmbedUrl);
    return null;
  });
  readonly descriptionHtml = computed<SafeHtml | null>(() => {
    const description = this.listing()?.description;
    return description ? this.sanitizer.bypassSecurityTrustHtml(linkifyDescription(description)) : null;
  });
  readonly activePhotoIndex = signal(0);
  // Holds the photo being replaced for just long enough to crossfade under the new one (see
  // changePhoto below) — null the rest of the time, when only the current photo is rendered.
  readonly previousPhotoUrl = signal<string | null>(null);
  private photoFadeTimeout?: ReturnType<typeof setTimeout>;
  private viabilityLoadingToast: ActiveToast<unknown> | null = null;
  private residentialAnalysisLoadingToast: ActiveToast<unknown> | null = null;
  readonly showContactModal = signal(false);
  readonly sendingContact = signal(false);
  // Which flow the open contact modal feeds into — set by whichever card's button opened it
  // (see openContactModal below), read by the template to route (sent) to the right handler.
  readonly contactingOwner = signal(false);
  readonly showTransferModal = signal(false);
  readonly transferring = signal(false);
  // The "Acciones ▾" dropdown/bottom-sheet in the owner/admin action row (see
  // closeActionsMenuOnOutsideClick below for how it closes).
  readonly actionsMenuOpen = signal(false);
  readonly showQrModal = signal(false);
  readonly priceHistory = signal<PriceHistoryEntry[]>([]);
  readonly similarListings = signal<Listing[]>([]);
  readonly nearbySchools = signal<NearbySchool[]>([]);
  readonly schoolsLoaded = signal(false);
  readonly streetViewAvailable = signal(false);
  readonly streetViewChecked = signal(false);
  protected readonly defaultImage = DEFAULT_LISTING_IMAGE;
  // isBrowser() must run in an injection context — cached as a field (same pattern as
  // AuthService/FavoritesService) so it can be read later from the async listing-load callback.
  private readonly isBrowser = isBrowser();
  readonly isLandOrCommercial = computed(() => isLandOrCommercialPropertyType(this.listing()?.propertyType));
  readonly isHouseOrApartment = computed(() => isHouseOrApartmentPropertyType(this.listing()?.propertyType));
  // Superset of isLandOrCommercial — also true for a house/condoHouse (see
  // COMMERCIAL_VIABILITY_HOUSE_PROPERTY_TYPES), which keeps isLandOrCommercial itself unchanged
  // for the residential-field-hiding behavior it's also used for.
  readonly isCommercialViabilityEligible = computed(() => {
    const l = this.listing();
    return isCommercialViabilityEligiblePropertyType(l?.propertyType, l?.title, l?.description, l?.lotSizeSqm);
  });

  // Chip labels for whichever of the 3 financing options the seller/agent checked when
  // publishing — empty for a rental (acceptsCashPayment/etc. are never set for 'rent', see
  // ListingFormComponent.isFundingSectionVisible()) or when none were checked.
  readonly acceptedFundingLabels = computed(() => {
    const l = this.listing();
    if (!l) return [];
    const labels: string[] = [];
    if (l.acceptsCashPayment) labels.push(this.translation.t('listingDetail.fundingCash'));
    if (l.acceptsBankFinancing) labels.push(this.translation.t('listingDetail.fundingBankFinancing'));
    if (l.acceptsInfonavitFovissste) labels.push(this.translation.t('listingDetail.fundingInfonavitFovissste'));
    return labels;
  });

  // Whether there's anything to show in the "Espacios y amenidades" section below — avoids
  // rendering an empty <dl> for a house/apartment listing published before these fields existed.
  hasAmenityDetails(listing: Listing): boolean {
    return [
      listing.hasKitchen, listing.hasLivingRoom, listing.hasDiningRoom,
      listing.hasPotableWater, listing.hasDrainage, listing.hasElectricity,
      listing.hasPool, listing.hasTerrace, listing.hasBalcony, listing.hasServiceRoom,
      listing.hasLaundryArea, listing.hasStorageRoom, listing.hasGym, listing.hasSecurity,
      listing.hasElevator, listing.hasBbqArea
    ].some((v) => v != null);
  }
  readonly isPureLand = computed(() => isPureLandPropertyType(this.listing()?.propertyType));

  // "Reporte de Viabilidad Comercial" teaser — just the single best-fit business type, loaded
  // right after the listing loads for an eligible property type (see loadViabilityPreview). The
  // full breakdown + the gated PDF request live on their own page
  // (viability-report-page.component.ts, linked from the CTA below) rather than inline here.
  readonly viabilityAnalysis = signal<ViabilityAnalysis | null>(null);
  readonly loadingViability = signal(false);
  readonly viabilityError = signal(false);
  readonly recomputingViability = signal(false);

  // Admin-only price/m² vs. zone comparison (see ListingPriceComparison's doc comment) — loaded
  // only for an admin viewer (loadPriceComparison, called from the constructor below), never for
  // the owner/agent/visitor this same page serves.
  readonly priceComparison = signal<ListingPriceComparison | null>(null);
  readonly loadingPriceComparison = signal(false);
  readonly priceComparisonError = signal(false);
  // Broadest-to-narrowest order in the UI reads zip -> colonia -> city -> state; this is that
  // same order, paired with each row's i18n label key, built once per priceComparison() change
  // instead of as an inline array literal re-created every template check.
  readonly priceComparisonRows = computed(() => {
    const comparison = this.priceComparison();
    if (!comparison) return [];
    return [
      { labelKey: 'listingDetail.priceComparisonZip', zone: comparison.zipCode },
      { labelKey: 'listingDetail.priceComparisonColonia', zone: comparison.colonia },
      { labelKey: 'listingDetail.priceComparisonCity', zone: comparison.city },
      { labelKey: 'listingDetail.priceComparisonState', zone: comparison.state }
    ];
  });
  // Same "the property's own declared type wins ties, never a genuinely higher score" rule as the
  // full report page (viability-report-page's rankedBusinesses) — this teaser must never show a
  // different winner than the full report a click away, and never show a lower-scoring giro where
  // the template reads it as the top pick.
  readonly viabilityTopBusiness = computed(() => {
    const businesses = this.viabilityAnalysis()?.businesses ?? [];
    const best = businesses.reduce<(typeof businesses)[number] | null>((best, b) => (!best || b.score > best.score ? b : best), null);
    if (!best) return null;
    const matchKey = matchingBusinessTypeKey(this.listing()?.propertyType);
    const matched = matchKey ? businesses.find((b) => b.key === matchKey) : undefined;
    return matched && matched.score === best.score ? matched : best;
  });
  // Nearby-summary chips for the commercial/land teaser — each POI category (schools/malls/
  // hospitals/gas stations/...) the same viabilityAnalysis() already carries, pre-grouped by the
  // backend, so this card costs no extra request.
  readonly viabilityNearbyCategories = computed(() =>
    (this.viabilityAnalysis()?.poiProximity ?? [])
      .filter((c) => c.disponible && c.count1000m > 0)
      .map((c) => ({ category: c.displayName, count: c.count1000m }))
      .sort((a, b) => b.count - a.count)
  );

  // House/apartment counterpart to the viability teaser above — same "free, already-fetched
  // preview" shape (getResidentialAnalysisPreview), loaded by loadResidentialAnalysisPreview for
  // an eligible property type. The full breakdown lives on its own page
  // (residential-analysis-page.component.ts, linked from the CTA below).
  readonly residentialAnalysis = signal<ResidentialAnalysis | null>(null);
  readonly loadingResidentialAnalysis = signal(false);
  readonly residentialAnalysisError = signal(false);
  readonly residentialNearbyCategories = computed(() => groupByCategory(this.residentialAnalysis()?.nearbyAmenities ?? []));

  // Points straight at the backend's anonymous PDF endpoint (not the listing-detail page) —
  // scanning the printed QR should hand over the fact sheet immediately, with no detour
  // through the site. Absolute by construction: environment.apiUrl is always a full origin
  // in every deployed environment (only the local default is relative, and this QR is never
  // printed from there).
  readonly qrCodeUrl = computed(() => `${environment.apiUrl}/listings/${this.id()}/fact-sheet.pdf`);

  // Root-scoped LandUseCategoryService fetches this once for the whole app — read its cached
  // signal directly instead of firing a second, redundant request here.
  readonly landUseCategoryName = computed(() => {
    const id = this.listing()?.landUseCategoryId;
    if (id == null) return null;
    return this.landUseCategoryService.categories().find((c) => c.id === id)?.name ?? null;
  });

  // "Ficha técnica" section below — enum value -> i18n key, reusing the exact same labels the
  // publish/edit form's own dropdowns already use (core/i18n/{es,en}.ts), so this never drifts
  // into a second copy of the same wording.
  private static readonly CONDITION_KEYS: Record<ConstructionConditionType, string> = {
    nueva: 'listingForm.conditionNueva',
    usada: 'listingForm.conditionUsada',
    remodelada: 'listingForm.conditionRemodelada',
    enObra: 'listingForm.conditionEnObra'
  };
  private static readonly ORIENTATION_KEYS: Record<CardinalOrientationType, string> = {
    norte: 'listingForm.orientationNorte',
    sur: 'listingForm.orientationSur',
    este: 'listingForm.orientationEste',
    oeste: 'listingForm.orientationOeste',
    noreste: 'listingForm.orientationNoreste',
    noroeste: 'listingForm.orientationNoroeste',
    sureste: 'listingForm.orientationSureste',
    suroeste: 'listingForm.orientationSuroeste'
  };
  private static readonly TENURE_KEYS: Record<LandTenureType, string> = {
    privado: 'listingForm.tenurePrivado',
    ejidal: 'listingForm.tenureEjidal',
    comunal: 'listingForm.tenureComunal',
    enRegularizacion: 'listingForm.tenureEnRegularizacion'
  };
  private static readonly SHAPE_KEYS: Record<LotShapeType, string> = {
    regular: 'listingForm.shapeRegular',
    irregular: 'listingForm.shapeIrregular'
  };
  private static readonly TOPOGRAPHY_KEYS: Record<TopographyType, string> = {
    plana: 'listingForm.topographyPlana',
    inclinada: 'listingForm.topographyInclinada'
  };

  conditionLabelKey(value: ConstructionConditionType | undefined): string | null {
    return value ? ListingDetailComponent.CONDITION_KEYS[value] : null;
  }

  orientationLabelKey(value: CardinalOrientationType | undefined): string | null {
    return value ? ListingDetailComponent.ORIENTATION_KEYS[value] : null;
  }

  tenureLabelKey(value: LandTenureType | undefined): string | null {
    return value ? ListingDetailComponent.TENURE_KEYS[value] : null;
  }

  shapeLabelKey(value: LotShapeType | undefined): string | null {
    return value ? ListingDetailComponent.SHAPE_KEYS[value] : null;
  }

  topographyLabelKey(value: TopographyType | undefined): string | null {
    return value ? ListingDetailComponent.TOPOGRAPHY_KEYS[value] : null;
  }

  // Same field set as FactSheetPdfService.HasLandDetails — whether the "Uso de suelo y
  // servicios" block has anything to show at all. hasPotableWater/hasDrainage/hasElectricity are
  // excluded for a house/apartment (even though this section can now show for a house too — see
  // isCommercialViabilityEligible): those three already appear in the regular amenities list just
  // above for that property type, so counting them here would open this whole section just to
  // repeat them a second time.
  readonly hasLandDetails = computed(() => {
    const l = this.listing();
    if (!l) return false;
    const isHouseOrApartmentType = isHouseOrApartmentPropertyType(l.propertyType);
    return (
      l.commercialUnitCount != null ||
      l.hasApartmentUnit != null ||
      !!l.landUseZoning ||
      !!l.landTenure ||
      l.hasEjidalCertificate != null ||
      (!isHouseOrApartmentType && (l.hasPotableWater != null || l.hasDrainage != null || l.hasElectricity != null)) ||
      l.frontageWidthMeters != null ||
      l.frontageDepthMeters != null ||
      !!l.lotShape ||
      !!l.topography ||
      l.cosCoefficient != null ||
      l.cusCoefficient != null ||
      l.hasTelecomService != null ||
      l.hasPavedStreet != null ||
      l.isDeadEndStreet != null ||
      l.hasPropertyTaxDebt != null ||
      l.hasWaterDebt != null
    );
  });

  // Newest first for display (matches how Redfin/Zillow order their price-history table),
  // with each row's change computed against the entry right before it chronologically —
  // computed from the ascending `priceHistory` signal, then reversed only for display.
  readonly priceHistoryRows = computed(() => {
    const history = this.priceHistory();
    return history
      .map((entry, i) => ({
        entry,
        isFirst: i === 0,
        change: i === 0 ? 0 : entry.price - history[i - 1].price
      }))
      .reverse();
  });

  get contactModalTitle(): string {
    return this.translation.t('listingDetail.contactModalTitle', { title: this.listing()?.title ?? '' });
  }

  get contactInitialName(): string {
    const user = this.auth.currentUser();
    return user ? `${user.firstName} ${user.lastName}`.trim() : '';
  }

  get contactInitialEmail(): string {
    return this.auth.currentUser()?.email ?? '';
  }

  // Fallback avatar when the agent has no photo — same initials rule as AgentCardComponent.
  get agentInitials(): string {
    return (this.listing()?.ownerName ?? '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }

  // Same initials rule as agentInitials above, for the admin-set owner-contact card.
  get ownerContactInitials(): string {
    return (this.listing()?.ownerContactName ?? '')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('');
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.photoFadeTimeout) clearTimeout(this.photoFadeTimeout);
      this.dismissViabilityLoadingToast();
      this.dismissResidentialAnalysisLoadingToast();
    });

    // paramMap (not route.snapshot) so clicking a "similar listings" card — same route, new :id,
    // same reused component instance — reloads this page instead of leaving the old listing up.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id.set(params.get('id') ?? '');
      this.loadListing();
    });
  }

  private loadListing(): void {
    const id = this.id();

    // Clear out the previous listing's state so none of it flashes while the new one loads.
    this.loading.set(true);
    this.listing.set(undefined);
    this.activePhotoIndex.set(0);
    this.priceHistory.set([]);
    this.similarListings.set([]);
    this.nearbySchools.set([]);
    this.schoolsLoaded.set(false);
    this.streetViewAvailable.set(false);
    this.streetViewChecked.set(false);
    this.viabilityAnalysis.set(null);
    this.loadingViability.set(false);
    this.viabilityError.set(false);
    this.dismissViabilityLoadingToast();
    this.residentialAnalysis.set(null);
    this.loadingResidentialAnalysis.set(false);
    this.residentialAnalysisError.set(false);
    this.dismissResidentialAnalysisLoadingToast();
    this.priceComparison.set(null);
    this.loadingPriceComparison.set(false);
    this.priceComparisonError.set(false);

    this.listingService.fetchById(id).subscribe({
      next: (listing) => {
        // The id may have moved on again (another similar-listing click) before this resolved —
        // drop a now-stale response instead of overwriting the listing the user is now viewing.
        if (this.id() !== id) return;

        this.listing.set(listing);

        this.seo.set({
          // listing.title already follows "tipo + dato clave + zona" (e.g. "Terreno de 63 m² en
          // La Vista Norte, San Pablo Xochimehuacán, Puebla") — appending the full address on top
          // used to push the <title> tag past 120 characters for no real benefit.
          title: listing.title,
          description: listing.description
            ? listing.description
            : `${listing.title} en ${listing.type === 'rent' ? 'renta' : 'venta'} en ${listing.address}.`,
          path: this.translation.path('listings', listing.id),
          hreflang: this.translation.hreflangPaths('listings', listing.id),
          image: listing.imageUrls[0],
          // A single for-sale/for-rent item, not an editorial article.
          type: 'product',
          structuredData: this.buildStructuredData(listing)
        });

        this.loading.set(false);

        // Populates pipeline.processes() so inPipeline() above can tell whether this listing
        // already has a deal, before the owner ever opens the "Add to pipeline" modal — only
        // worth the call for an agent viewing their own listing, the one case that button shows.
        if (listing.ownerId === this.auth.currentUser()?.id && this.isAgent()) {
          this.pipeline.refresh();
        }

        if (shouldRecordView(`listing_${id}`)) {
          this.listingService.recordView(id).subscribe({ error: () => {} });
        }

        if (listing.lat != null && listing.lng != null) {
          const lat = listing.lat;
          const lng = listing.lng;
          // The map container only exists once the @if branch renders for this listing;
          // afterNextRender guarantees that render has happened before ViewChild is read,
          // unlike setTimeout(0) which can still fire before Angular updates the query.
          afterNextRender(() => this.initLocationMap(lat, lng), { injector: this.injector });
        }

        // Browser-only: this page is prerendered at build time for every listing
        // (app.routes.server.ts), and the preview fans out to several DENUE calls per listing —
        // doing that during SSR would burn real DENUE quota (and the "viability" rate limit) on
        // every deploy, for a number the visitor never even sees until the page is interactive.
        if (isCommercialViabilityEligiblePropertyType(listing.propertyType, listing.title, listing.description, listing.lotSizeSqm) && this.isBrowser) {
          this.loadViabilityPreview(id);
        }

        if (isHouseOrApartmentPropertyType(listing.propertyType) && this.isBrowser) {
          this.loadResidentialAnalysisPreview(id);
        }

        if (this.isAdmin()) {
          this.loadPriceComparison(id);
        }
      },
      error: () => {
        if (this.id() !== id) return;
        this.listing.set(undefined);
        this.loading.set(false);
      }
    });

    this.listingService.getPriceHistory(id).subscribe((history) => {
      if (this.id() === id) this.priceHistory.set(history);
    });
    this.listingService.getSimilar(id).subscribe((listings) => {
      if (this.id() === id) this.similarListings.set(listings);
    });
  }

  private async initLocationMap(lat: number, lng: number): Promise<void> {
    if (!this.locationMapEl) return;

    await loadGoogleMaps();

    const position = { lat, lng };
    const map = new google.maps.Map(this.locationMapEl.nativeElement, {
      center: position,
      zoom: 15,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: false,
      keyboardShortcuts: false,
      // Just a static-looking preview of where the listing is — no panning, zooming, or
      // dragging the marker.
      gestureHandling: 'none',
      disableDoubleClickZoom: true
    });

    new google.maps.Marker({ position, map });

    this.searchNearbySchools(lat, lng);
    this.initStreetView(position);
  }

  // Street View coverage is spotty (especially off main roads), so we check availability
  // first via StreetViewService instead of always creating a panorama that could come up
  // blank — the container stays hidden until we know there's real imagery to show.
  private initStreetView(position: google.maps.LatLngLiteral): void {
    if (!this.streetViewEl) return;

    const streetViewService = new google.maps.StreetViewService();
    streetViewService.getPanorama({ location: position, radius: 50 }, (data, status) => {
      this.zone.run(() => {
        this.streetViewChecked.set(true);

        if (status !== google.maps.StreetViewStatus.OK || !data?.location?.latLng || !this.streetViewEl) {
          this.streetViewAvailable.set(false);
          return;
        }

        this.streetViewAvailable.set(true);
        new google.maps.StreetViewPanorama(this.streetViewEl.nativeElement, {
          position: data.location.latLng,
          pov: { heading: 0, pitch: 0 },
          addressControl: false,
          fullscreenControl: true,
          motionTracking: false,
          motionTrackingControl: false
        });
      });
    });
  }

  // Proxied through our own backend (GeomarketingService.nearbySchools) instead of calling
  // google.maps.places.PlacesService directly from here — found 2026-12-09: that client-side call
  // ran uncached, in every visitor's own browser, on every single listing-detail page view, which
  // is a billed Google Places API request. The backend caches this in Postgres (24h), so the same
  // listing location only pays for it once a day no matter how many visitors view it. The "rating"
  // shown is Google's own place rating (like any other business), not an academic-quality score
  // (e.g. GreatSchools) — we have no access to that kind of data, so the template must not imply
  // otherwise.
  private searchNearbySchools(lat: number, lng: number): void {
    this.geomarketing.nearbySchools(lat, lng).subscribe({
      next: (schools) => {
        this.schoolsLoaded.set(true);
        this.nearbySchools.set(schools);
      },
      error: () => {
        this.schoolsLoaded.set(true);
        this.nearbySchools.set([]);
      }
    });
  }

  toggleFavorite(): void {
    this.favorites.toggle(this.id());
  }

  viewOnMap(): void {
    const listing = this.listing();
    if (!listing || listing.lat == null || listing.lng == null) return;
    this.router.navigate([this.translation.path('map')], {
      queryParams: { listingId: listing.id, lat: listing.lat, lng: listing.lng }
    });
  }

  // A short, display-friendly stand-in for the listing's real GUID — matches the compact
  // numeric-looking property ID shown on Vivanuncios/Inmuebles24-style fact grids.
  shortId(id: string): string {
    return id.slice(0, 8).toUpperCase();
  }

  async shareListing(): Promise<void> {
    const listing = this.listing();
    if (!listing) return;

    const url = window.location.href;

    if (navigator.share) {
      try {
        await navigator.share({ title: listing.title, url });
      } catch (err) {
        // AbortError means the user dismissed the native share sheet — not an error worth
        // surfacing. Anything else (permission denied, etc.) should still notify the user,
        // same as the clipboard fallback below does on failure.
        if ((err as DOMException)?.name !== 'AbortError') {
          this.notification.error('listingDetail.shareError');
        }
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      this.notification.success('listingDetail.linkCopied');
    } catch {
      this.notification.error('listingDetail.shareError');
    }
  }

  openQrModal(): void {
    this.showQrModal.set(true);
  }

  closeQrModal(): void {
    this.showQrModal.set(false);
  }

  whatsappMessage(): string {
    return this.translation.t('listingDetail.whatsappMessage', { title: this.listing()?.title ?? '' });
  }

  pricePerSqm(listing: Listing): number {
    return listing.areaSqm > 0 ? listing.price / listing.areaSqm : 0;
  }

  isLowSampleCount(count: number): boolean {
    return count > 0 && count < LOW_SAMPLE_PRICE_COUNT_THRESHOLD;
  }

  // schema.org RealEstateListing — the structured-data equivalent of the fact grid already
  // rendered on this page, so a search result can show price/beds/baths as a rich snippet.
  // offers is omitted entirely for a price-on-request listing rather than sent as 0/null, since
  // neither represents a real price and either could render as "Free" in a rich result.
  private buildStructuredData(listing: Listing): Record<string, unknown> {
    return {
      '@type': 'RealEstateListing',
      name: listing.title,
      description: listing.description || undefined,
      url: `${this.seo.origin}${this.translation.path('listings', listing.id)}`,
      image: listing.imageUrls.length ? listing.imageUrls : undefined,
      datePosted: listing.createdAt,
      address: {
        '@type': 'PostalAddress',
        streetAddress: listing.street || undefined,
        addressLocality: listing.city || undefined,
        addressRegion: listing.state || undefined,
        postalCode: listing.zipCode || undefined,
        addressCountry: listing.country || undefined
      },
      geo:
        listing.lat != null && listing.lng != null
          ? { '@type': 'GeoCoordinates', latitude: listing.lat, longitude: listing.lng }
          : undefined,
      offers:
        !listing.priceOnRequest && listing.price > 0
          ? {
              '@type': 'Offer',
              price: listing.price,
              priceCurrency: listing.currency,
              availability: 'https://schema.org/InStock'
            }
          : undefined,
      numberOfBedroomsTotal: listing.bedrooms || undefined,
      numberOfBathroomsTotal: listing.bathrooms || undefined,
      floorSize: listing.areaSqm > 0 ? { '@type': 'QuantitativeValue', value: listing.areaSqm, unitCode: 'MTK' } : undefined
    };
  }

  daysOnMarket(listing: Listing): number {
    const createdAt = new Date(listing.createdAt).getTime();
    // Math.max guards against clock skew between client and server making this negative.
    return Math.max(0, Math.floor((Date.now() - createdAt) / (1000 * 60 * 60 * 24)));
  }

  showPhoto(index: number): void {
    this.changePhoto(index);
  }

  // Fullscreen view, opened by clicking the main photo — shares activePhotoIndex with the main
  // gallery (via nextPhoto/previousPhoto below) so navigating inside the lightbox and closing it
  // leaves the gallery showing whichever photo was last viewed, instead of resetting to the one
  // it was opened on.
  readonly showLightbox = signal(false);

  openLightbox(): void {
    this.showLightbox.set(true);
  }

  closeLightbox(): void {
    this.showLightbox.set(false);
  }

  @HostListener('document:keydown', ['$event'])
  onLightboxKeydown(event: KeyboardEvent): void {
    if (!this.showLightbox()) return;
    if (event.key === 'Escape') {
      this.closeLightbox();
    } else if (event.key === 'ArrowRight') {
      this.nextPhoto();
    } else if (event.key === 'ArrowLeft') {
      this.previousPhoto();
    }
  }

  nextPhoto(): void {
    const count = this.listing()?.imageUrls.length ?? 0;
    if (count < 2) return;
    this.changePhoto((this.activePhotoIndex() + 1) % count);
  }

  previousPhoto(): void {
    const count = this.listing()?.imageUrls.length ?? 0;
    if (count < 2) return;
    this.changePhoto((this.activePhotoIndex() - 1 + count) % count);
  }

  // Debounces trackpad/mouse wheel horizontal scroll so one gesture advances one photo instead
  // of firing on every wheel tick.
  private wheelLocked = false;

  onPhotoWheel(event: WheelEvent): void {
    if (Math.abs(event.deltaX) < Math.abs(event.deltaY) || Math.abs(event.deltaX) < 10) return;
    event.preventDefault();
    if (this.wheelLocked) return;
    this.wheelLocked = true;
    setTimeout(() => (this.wheelLocked = false), 300);
    if (event.deltaX > 0) {
      this.nextPhoto();
    } else {
      this.previousPhoto();
    }
  }

  private touchStartX = 0;
  private touchStartY = 0;

  onPhotoTouchStart(event: TouchEvent): void {
    this.touchStartX = event.touches[0].clientX;
    this.touchStartY = event.touches[0].clientY;
  }

  // Only commits to a photo change once the gesture is clearly a deliberate horizontal swipe
  // (past a small threshold, and more horizontal than vertical) — otherwise a vertical page
  // scroll that happens to start on the photo would flip photos by accident.
  onPhotoTouchEnd(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    const dx = touch.clientX - this.touchStartX;
    const dy = touch.clientY - this.touchStartY;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) {
      this.nextPhoto();
    } else {
      this.previousPhoto();
    }
  }

  // Keeps the outgoing photo rendered (see previousPhotoUrl) just long enough for the incoming
  // one to fade in on top of it, instead of the two swapping instantly. The 220ms timeout mirrors
  // the CSS fade-in duration in listing-detail.component.css — the old photo is only removed once
  // the new one has fully covered it.
  private changePhoto(index: number): void {
    const urls = this.listing()?.imageUrls;
    if (!urls || index === this.activePhotoIndex()) return;
    if (this.photoFadeTimeout) clearTimeout(this.photoFadeTimeout);
    this.previousPhotoUrl.set(urls[this.activePhotoIndex()] ?? this.defaultImage);
    this.activePhotoIndex.set(index);
    this.photoFadeTimeout = setTimeout(() => this.previousPhotoUrl.set(null), 220);
  }

  toggleActionsMenu(): void {
    this.actionsMenuOpen.update((open) => !open);
  }

  closeActionsMenu(): void {
    this.actionsMenuOpen.set(false);
  }

  // Closes the dropdown/bottom-sheet on any click outside it — the trigger and panel both stop
  // propagation (see template) so a click on either of those never reaches here.
  @HostListener('document:click')
  onDocumentClickCloseActionsMenu(): void {
    if (this.actionsMenuOpen()) this.actionsMenuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscapeCloseActionsMenu(): void {
    if (this.actionsMenuOpen()) this.actionsMenuOpen.set(false);
  }

  openTransferModal(): void {
    this.showTransferModal.set(true);
  }

  closeTransferModal(): void {
    if (this.transferring()) return;
    this.showTransferModal.set(false);
  }

  transferListing(agent: Agent): void {
    this.transferring.set(true);
    this.listingService.transfer(this.id(), agent.id).subscribe({
      next: (listing) => {
        this.transferring.set(false);
        this.showTransferModal.set(false);
        this.listing.set(listing);
        this.notification.success('listingDetail.transferSuccess', { name: agent.name });
      },
      error: () => {
        this.transferring.set(false);
        this.notification.error('listingDetail.transferError');
      }
    });
  }

  deleteListing(): void {
    if (!confirm(this.translation.t('listingDetail.deleteConfirm'))) return;
    this.listingService.delete(this.id()).subscribe({
      next: () => {
        this.notification.success('listingDetail.deleteSuccess');
        this.router.navigateByUrl(this.translation.path('listings'));
      },
      error: () => this.notification.error('listingDetail.deleteError')
    });
  }

  // "Marcar como vendida/rentada" / "Reactivar" — toggles the SoldBadge (see isSold above) and,
  // on the backend, whether the listing still shows up in public search/map results.
  toggleSoldStatus(): void {
    const sold = !this.isSold();
    if (!confirm(this.translation.t(sold ? 'listingDetail.markAsSoldConfirm' : 'listingDetail.reactivateConfirm'))) return;

    this.updatingSoldStatus.set(true);
    this.listingService.updateStatus(this.id(), sold).subscribe({
      next: (listing) => {
        this.updatingSoldStatus.set(false);
        this.listing.set(listing);
        this.notification.success(sold ? 'listingDetail.markAsSoldSuccess' : 'listingDetail.reactivateSuccess');
      },
      error: () => {
        this.updatingSoldStatus.set(false);
        this.notification.error(sold ? 'listingDetail.markAsSoldError' : 'listingDetail.reactivateError');
      }
    });
  }

  sendToProd(): void {
    const listing = this.listing();
    if (!listing || this.sendingToProd()) return;
    if (!confirm(this.translation.t('listingDetail.sendToProdConfirm', { title: listing.title }))) return;

    this.sendingToProd.set(true);
    this.listingService.sendToProd(listing.id).subscribe({
      next: ({ alreadyExists }) => {
        this.sendingToProd.set(false);
        this.notification.success(alreadyExists ? 'listingDetail.sendToProdAlreadyExists' : 'listingDetail.sendToProdSuccess');
      },
      error: () => {
        this.sendingToProd.set(false);
        this.notification.error('listingDetail.sendToProdError');
      }
    });
  }

  openPipelineModal(): void {
    this.showPipelineModal.set(true);
  }

  closePipelineModal(): void {
    if (this.savingPipelineDeal()) return;
    this.showPipelineModal.set(false);
  }

  savePipelineDeal(input: SaleProcessCreateInput): void {
    this.savingPipelineDeal.set(true);
    this.pipeline.create(input).subscribe({
      next: () => {
        this.savingPipelineDeal.set(false);
        this.showPipelineModal.set(false);
        this.notification.success('listingDetail.addedToPipeline');
      },
      error: () => {
        this.savingPipelineDeal.set(false);
        this.notification.error('listingDetail.addToPipelineError');
      }
    });
  }

  recomputeViability(): void {
    const id = this.listing()?.id;
    if (!id || this.recomputingViability()) return;

    this.recomputingViability.set(true);
    this.listingService.recomputeViability(id).subscribe({
      next: () => {
        this.recomputingViability.set(false);
        this.notification.success('listingDetail.recomputeViabilitySuccess');
        // The visitor may have moved to another listing while this ran.
        if (this.listing()?.id === id) this.loadViabilityPreview(id);
      },
      error: () => {
        this.recomputingViability.set(false);
        this.notification.error('listingDetail.recomputeViabilityError');
      }
    });
  }

  private loadViabilityPreview(id: string): void {
    this.loadingViability.set(true);
    this.viabilityError.set(false);

    // The inline spinner in the viability-section template sits below the action buttons and
    // contact card — easy to miss without scrolling. This toast mirrors that same loading state
    // but renders on top of the whole page, so there's immediate feedback either way. Dismissed
    // in both branches below (never left up past the request finishing, success or failure); the
    // constructor's own onDestroy also dismisses it as a safety net if the visitor navigates away
    // mid-request — this method runs from inside an async subscribe callback, not synchronously
    // from the constructor, so it can't call inject(DestroyRef) itself.
    this.viabilityLoadingToast = this.notification.loading('listingDetail.viabilityLoading');

    this.listingService.getViabilityPreview(id).subscribe({
      next: (analysis) => {
        this.dismissViabilityLoadingToast();
        if (this.id() !== id) return;
        this.loadingViability.set(false);
        this.viabilityAnalysis.set(analysis);
      },
      error: () => {
        this.dismissViabilityLoadingToast();
        if (this.id() !== id) return;
        this.loadingViability.set(false);
        this.viabilityError.set(true);
        this.notification.error('listingDetail.viabilityError');
      }
    });
  }

  private loadResidentialAnalysisPreview(id: string): void {
    this.loadingResidentialAnalysis.set(true);
    this.residentialAnalysisError.set(false);
    this.residentialAnalysisLoadingToast = this.notification.loading('listingDetail.residentialAnalysisLoading');

    this.listingService.getResidentialAnalysisPreview(id).subscribe({
      next: (analysis) => {
        this.dismissResidentialAnalysisLoadingToast();
        if (this.id() !== id) return;
        this.loadingResidentialAnalysis.set(false);
        this.residentialAnalysis.set(analysis);
      },
      error: () => {
        this.dismissResidentialAnalysisLoadingToast();
        if (this.id() !== id) return;
        this.loadingResidentialAnalysis.set(false);
        this.residentialAnalysisError.set(true);
        this.notification.error('listingDetail.residentialAnalysisError');
      }
    });
  }

  private loadPriceComparison(id: string): void {
    this.loadingPriceComparison.set(true);
    this.priceComparisonError.set(false);

    this.listingService.getPricePerSqmComparison(id).subscribe({
      next: (comparison) => {
        if (this.id() !== id) return;
        this.loadingPriceComparison.set(false);
        this.priceComparison.set(comparison);
      },
      error: () => {
        if (this.id() !== id) return;
        this.loadingPriceComparison.set(false);
        this.priceComparisonError.set(true);
      }
    });
  }

  private dismissViabilityLoadingToast(): void {
    if (!this.viabilityLoadingToast) return;
    this.notification.dismiss(this.viabilityLoadingToast);
    this.viabilityLoadingToast = null;
  }

  private dismissResidentialAnalysisLoadingToast(): void {
    if (!this.residentialAnalysisLoadingToast) return;
    this.notification.dismiss(this.residentialAnalysisLoadingToast);
    this.residentialAnalysisLoadingToast = null;
  }

  openContactModal(contactOwner = false): void {
    this.contactingOwner.set(contactOwner);
    this.showContactModal.set(true);
  }

  // Routes the shared contact-modal's single (sent) output to whichever flow opened it —
  // contactingOwner is set by openContactModal above when the owner-contact card's button
  // (rather than the agent card's) triggered it.
  sendContactMessage(value: ContactFormValue): void {
    if (this.contactingOwner()) {
      this.sendContactOwnerMessage(value);
    } else {
      this.sendContactAgentMessage(value);
    }
  }

  closeContactModal(): void {
    if (this.sendingContact()) return;
    this.showContactModal.set(false);
  }

  sendContactAgentMessage(value: ContactFormValue): void {
    const listing = this.listing();
    const { name, phone, email, message, fundingMethod, timeline, hasAgent } = value;

    if (!listing || !name || !phone || !email || !message || this.sendingContact()) {
      this.notification.error('contactModal.formIncomplete');
      return;
    }

    this.sendingContact.set(true);

    this.submitInquiry(
      { listingId: listing.id, senderName: name, senderEmail: email, senderPhone: phone, message, fundingMethod, timeline, hasAgent },
      {
        successKey: 'listingDetail.contactAgentSuccess',
        errorKey: 'listingDetail.contactAgentError',
        onDone: (ok) => {
          this.sendingContact.set(false);
          if (ok) this.showContactModal.set(false);
        }
      }
    );
  }

  // Direct email to the real property owner (listingService.contactOwner), not an Inquiry row —
  // only reachable when the admin has set listing.hideAgentContact (see the template), since the
  // owner typically has no account/dashboard here to read an Inquiry from.
  sendContactOwnerMessage(value: ContactFormValue): void {
    const listing = this.listing();
    const { name, phone, email, message } = value;

    if (!listing || !name || !phone || !email || !message || this.sendingContact()) {
      this.notification.error('contactModal.formIncomplete');
      return;
    }

    this.sendingContact.set(true);
    this.listingService.contactOwner(listing.id, { name, phone, email, message }).subscribe({
      next: () => {
        this.sendingContact.set(false);
        this.showContactModal.set(false);
        this.notification.success('listingDetail.contactOwnerSuccess');
      },
      error: () => {
        this.sendingContact.set(false);
        this.notification.error('listingDetail.contactOwnerError');
      }
    });
  }

  // Wraps the Inquiry submission side effect (toast + onDone reset) so sendContactAgentMessage
  // doesn't repeat it inline.
  private submitInquiry(
    input: Parameters<InquiryService['create']>[0],
    { successKey, errorKey, onDone }: { successKey: string; errorKey: string; onDone: (ok: boolean) => void }
  ): void {
    this.inquiryService.create(input).subscribe({
      next: () => {
        onDone(true);
        this.notification.success(successKey);
      },
      error: () => {
        onDone(false);
        this.notification.error(errorKey);
      }
    });
  }
}
