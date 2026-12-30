import { TooltipDirective } from '../../../shared/directives/tooltip.directive';
import { Component, DestroyRef, ElementRef, Injector, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ActiveToast } from 'ngx-toastr';
import { Subscription } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService } from '../../../core/services/listing.service';
import { SeoService } from '../../../core/services/seo.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/services/translation.service';
import { BusinessViability, Listing, NearbyRoad, ViabilityAnalysis, ViabilityCheck, isCommercialViabilityEligiblePropertyType, rankBusinesses } from '../../../core/models/listing.model';
import { loadGoogleMaps } from '../../../core/utils/load-google-maps';
import { BUS_GLYPH, GAS_STATION_GLYPH, HOSPITAL_GLYPH, MALL_GLYPH, SCHOOL_GLYPH, SHOPPING_CART_GLYPH, TEMPLE_GLYPH, createPoiIcon } from '../../../core/utils/map-icons';
import { ScoreDonutComponent } from '../../../shared/components/score-donut/score-donut.component';

// The full "Reporte de Viabilidad Comercial" — every business type, every check, not just the
// top-3 teaser shown inline on listing-detail (see its viability-section, which links here).
// Its own route/page rather than a modal or an expandable section: this is meant to be a
// shareable, linkable destination in its own right (the lead magnet's actual landing page), not
// just a detail-page accordion.
@Component({
  selector: 'app-viability-report-page',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TranslatePipe, ScoreDonutComponent, TooltipDirective],
  templateUrl: './viability-report-page.component.html',
  styleUrl: './viability-report-page.component.css'
})
export class ViabilityReportPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly listingService = inject(ListingService);
  protected readonly auth = inject(AuthService);
  private readonly seo = inject(SeoService);
  private readonly notification = inject(NotificationService);
  private readonly injector = inject(Injector);
  protected readonly translation = inject(TranslationService);

  @ViewChild('locationMap') private locationMapEl?: ElementRef<HTMLDivElement>;
  private map?: google.maps.Map;
  private readonly polylines: google.maps.Polyline[] = [];
  // Same circular-badge icon language as /map's own POI checklist layer (core/utils/map-icons),
  // not the generic colored-dot pins — one visual system for "this dot is a school/mall/..."
  // across the app. Built eagerly: createPoiIcon only returns plain data (a data: URL + literal
  // size/anchor objects), so it needs no live `google` global to construct, unlike a real
  // google.maps.Marker. Keyed by PoiCategoryResult.key (stable, backend-defined) rather than the
  // translated DisplayName — several DENUE categories (mercado/panadería/carnicería/...) share the
  // one "Comercio de barrio" shopping-cart icon, same grouping the old TrafficGenerators feature used.
  private static readonly CATEGORY_ICONS: Record<string, google.maps.Icon> = {
    escuela: createPoiIcon('#15803d', SCHOOL_GLYPH),
    centroComercial: createPoiIcon('#c2410c', MALL_GLYPH),
    hospital: createPoiIcon('#b91c1c', HOSPITAL_GLYPH),
    gasolinera: createPoiIcon('#ca8a04', GAS_STATION_GLYPH),
    iglesia: createPoiIcon('#6d28d9', TEMPLE_GLYPH),
    mercado: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    centralAbasto: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    panaderia: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    carniceria: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    verduleria: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    tortilleria: createPoiIcon('#be185d', SHOPPING_CART_GLYPH),
    estetica: createPoiIcon('#be185d', SHOPPING_CART_GLYPH)
  };
  private static readonly TRANSIT_ICON = createPoiIcon('#2563eb', BUS_GLYPH);

  // Autopistas get a bolder, more saturated dashed line than other road classes — the user asked
  // specifically to make the highway stand out more than a plain avenue/secondary street.
  // scale stretches the dash segment itself (its length along the road); weight is the line's
  // actual thickness — both raised across the board so every road reads as a bold dashed line,
  // not a thin one, with autopista still the boldest of the set.
  private static readonly ROAD_LINE_STYLES: Record<string, { color: string; scale: number; weight: number; gap: string }> = {
    Autopista: { color: '#7f1d1d', scale: 5, weight: 5, gap: '14px' },
    'Vía rápida': { color: '#c2410c', scale: 4.2, weight: 4, gap: '14px' },
    'Avenida/carretera principal': { color: '#dc2626', scale: 3.6, weight: 4, gap: '12px' },
    'Avenida secundaria': { color: '#16a34a', scale: 3.6, weight: 4, gap: '12px' }
  };
  private static readonly DEFAULT_ROAD_LINE_STYLE = { color: '#6b7280', scale: 3, weight: 3, gap: '12px' };

  // The map legend — same marker icons/line styles used to actually plot things above, read
  // directly off those definitions so the legend can never drift out of sync with what's drawn.
  protected readonly markerLegend = [
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['escuela'].url, labelKey: 'viabilityPage.legendSchool' },
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['centroComercial'].url, labelKey: 'viabilityPage.legendMall' },
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['hospital'].url, labelKey: 'viabilityPage.legendHospital' },
    { icon: ViabilityReportPageComponent.TRANSIT_ICON.url, labelKey: 'viabilityPage.legendTransit' },
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['gasolinera'].url, labelKey: 'viabilityPage.legendGasStation' },
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['iglesia'].url, labelKey: 'viabilityPage.legendTemple' },
    { icon: ViabilityReportPageComponent.CATEGORY_ICONS['mercado'].url, labelKey: 'viabilityPage.legendNeighborhoodCommerce' }
  ];
  protected readonly roadLegend = [
    { color: ViabilityReportPageComponent.ROAD_LINE_STYLES['Autopista'].color, labelKey: 'viabilityPage.legendHighway' },
    { color: ViabilityReportPageComponent.ROAD_LINE_STYLES['Vía rápida'].color, labelKey: 'viabilityPage.legendExpressway' },
    { color: ViabilityReportPageComponent.ROAD_LINE_STYLES['Avenida/carretera principal'].color, labelKey: 'viabilityPage.legendPrimaryAvenue' },
    { color: ViabilityReportPageComponent.ROAD_LINE_STYLES['Avenida secundaria'].color, labelKey: 'viabilityPage.legendSecondaryAvenue' }
  ];

  // Mirrors TrafficCongestionLevel's own numeric order on the backend (Low/Moderate/High = 0/1/2).
  private static readonly TRAFFIC_LEVEL_KEYS = ['viabilityPage.trafficLow', 'viabilityPage.trafficModerate', 'viabilityPage.trafficHigh'] as const;

  protected trafficLevelLabelKey(level: 0 | 1 | 2 | null): string | null {
    return level === null ? null : ViabilityReportPageComponent.TRAFFIC_LEVEL_KEYS[level];
  }

  // Backend sends the raw .ToString() enum name (see NearbyInfrastructureProjectDto) — mapped to
  // a Spanish label here rather than through the translate pipe, same as TrafficGenerator's own
  // `category` field (e.g. "Centro comercial"), which the backend already sends pre-labeled.
  private static readonly INFRASTRUCTURE_PROJECT_TYPE_LABELS: Record<string, string> = {
    HighwayExpansion: 'Ampliación de carretera',
    NewRoad: 'Nueva vialidad',
    IndustrialPark: 'Parque industrial',
    PublicTransit: 'Transporte público',
    Hospital: 'Hospital',
    School: 'Escuela',
    Other: 'Otro'
  };
  private static readonly INFRASTRUCTURE_PROJECT_STATUS_LABELS: Record<string, string> = {
    Announced: 'Anunciado',
    InProgress: 'En construcción',
    Completed: 'Completado',
    Cancelled: 'Cancelado'
  };

  // Per-giro, not global: the same attribute (e.g. low traffic) can be a strength for one business
  // type and a weakness for another, so a single site-wide "strengths" summary would show
  // contradictory claims side by side. Scoped to each business card instead, reusing checks the
  // report already computed — no new data, just which of them happened to pass for this giro.
  // Backs the card's "Criterios Cumplidos" section.
  protected strengths(business: BusinessViability): ViabilityCheck[] {
    return business.checks.filter((c) => c.passed === true);
  }

  // Backs the card's "Faltantes / Pendientes" section — both genuine failures (passed === false)
  // and checks the backend couldn't evaluate at all (passed === null, e.g. no frontage reported)
  // belong here: either way there's nothing to show in this giro's favor for that check, and
  // surfacing the "no se pudo evaluar" gaps per-item means they no longer need a separate
  // page-wide notice repeating them.
  protected pendingChecks(business: BusinessViability): ViabilityCheck[] {
    return business.checks.filter((c) => c.passed !== true);
  }

  // Accordion: every giro is listed at once (collapsed to just name + score), and each expands
  // independently to show its own passed/pending checks — not mutually exclusive like a tab set,
  // since comparing two open cards side by side is a reasonable thing to want to do.
  private readonly expandedBusinessKeys = signal(new Set<string>());

  protected isExpanded(business: BusinessViability): boolean {
    return this.expandedBusinessKeys().has(business.key);
  }

  protected toggleBusiness(business: BusinessViability): void {
    const next = new Set(this.expandedBusinessKeys());
    if (next.has(business.key)) {
      next.delete(business.key);
    } else {
      next.add(business.key);
    }
    this.expandedBusinessKeys.set(next);
  }

  // The giro being checked against Google, to disable its button meanwhile.
  readonly verifyingKey = signal<string | null>(null);

  // Asks Google about this one giro and swaps in just its result, so giros already verified keep
  // theirs.
  protected verifyCompetition(key: string): void {
    if (this.verifyingKey() || !this.auth.isAuthenticated()) return;
    this.verifyingKey.set(key);

    this.requests.add(this.listingService.getViabilityPreview(this.id, key).subscribe({
      next: (fresh) => {
        this.verifyingKey.set(null);
        const verified = fresh.businesses.find((b) => b.key === key);
        if (!verified) return;
        this.analysis.update((a) => a && { ...a, businesses: a.businesses.map((b) => (b.key === key ? verified : b)) });
        if (verified.competitionUnverified) this.notification.error('viabilityPage.verifyError');
      },
      error: () => {
        this.verifyingKey.set(null);
        this.notification.error('viabilityPage.verifyError');
      }
    }));
  }

  protected infrastructureProjectTypeLabel(type: string): string {
    return ViabilityReportPageComponent.INFRASTRUCTURE_PROJECT_TYPE_LABELS[type] ?? type;
  }

  protected infrastructureProjectStatusLabel(status: string): string {
    return ViabilityReportPageComponent.INFRASTRUCTURE_PROJECT_STATUS_LABELS[status] ?? status;
  }

  // Mutable, not readonly: Angular's default RouteReuseStrategy reuses this component instance
  // across navigations between two URLs matching this same route config (e.g. one listing's
  // report to another's), so the id has to track route.paramMap rather than being read once from
  // the snapshot — otherwise a client-side navigation between two reports would keep showing the
  // first listing's data with no refetch.
  private id = '';
  private lastLoadedId: string | null = null;
  // The current listing's requests, cancelled on leaving or on switching to another listing.
  private requests = new Subscription();

  readonly listing = signal<Listing | null>(null);
  readonly loading = signal(true);
  readonly notEligible = signal(false);

  readonly analysis = signal<ViabilityAnalysis | null>(null);
  readonly loadingAnalysis = signal(false);
  readonly analysisError = signal(false);

  // "Qué hay cerca" rows actually worth showing — a category DENUE couldn't reach (disponible:
  // false) is still shown (as a warning row), but a successfully-checked category with nothing
  // found at all (count1000m: 0) would otherwise render as an empty, pointless row. poiProximity
  // itself is never empty (every category is always present, zero counts included), so this
  // (not poiProximity.length) is what actually gates whether the card is worth showing at all.
  readonly poiProximityRows = computed(() => (this.analysis()?.poiProximity ?? []).filter((c) => !c.disponible || c.count1000m > 0));

  // "Qué hay cerca" also surfaces whether a competitor of the SAME giro already sits nearby —
  // e.g. evaluating this lot for Tienda 3B, is there already one close by? Each business card
  // further down shows its own nearbyCompetitors list already; this is the same data (no extra
  // DENUE call), just pulled up front so a reader scanning the overview doesn't have to open
  // every single card to notice an existing same-type competitor. Purely informational — it does
  // NOT feed the score (that's already handled by each business's own "Competencia directa"
  // check), which is exactly why it lives here instead of changing ScoreBusinessAsync.
  readonly existingCompetitors = computed(() =>
    (this.analysis()?.businesses ?? [])
      .filter((b) => b.nearbyCompetitors.length > 0)
      .map((b) => ({
        displayName: b.displayName,
        nearest: b.nearbyCompetitors[0],
        count: b.nearbyCompetitors.length,
        fromGooglePlaces: b.competitorsDataSource === 'google_places'
      }))
  );

  // Worst-first would bury the point of the report, so the strongest fits come first, chains ahead
  // (see rankBusinesses). The hero KPI badge reads this list's [0] as "Mejor viabilidad".
  readonly rankedBusinesses = computed(() => rankBusinesses(this.analysis()?.businesses ?? [], this.listing()?.propertyType));
  readonly topBusiness = computed(() => this.rankedBusinesses()[0] ?? null);

  // Gates the "complete your listing's data" CTA — this report page is public (anyone evaluating
  // the property can open it), so the prompt to go fill in missing fields only makes sense for
  // whoever can actually act on it: the listing's own owner (an Agent account that listed the
  // property IS that ownerId, there's no separate "managing agent for someone else's listing"
  // concept in this app) or an Admin.
  readonly canEditListing = computed(() => this.auth.isAdmin() || this.auth.isOwnerOf(this.listing()?.ownerId));

  private viabilityLoadingToast: ActiveToast<unknown> | null = null;

  constructor() {
    // Registered synchronously here (an active injection context) rather than inside
    // loadAnalysis(), which runs later from inside an async subscribe callback where inject()
    // would throw — a safety net dismissing the loading toast if the visitor navigates away
    // mid-request, on top of the two branches in loadAnalysis() that already dismiss it.
    inject(DestroyRef).onDestroy(() => {
      this.requests.unsubscribe();
      this.dismissViabilityLoadingToast();
    });

    // paramMap (not the snapshot) so a reused instance re-fetches when only the :id changes; it
    // replays the current params on subscribe, so this also drives the very first load.
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const nextId = params.get('id') ?? '';
      if (nextId === this.lastLoadedId) return;
      this.lastLoadedId = nextId;
      this.loadListing(nextId);
    });
  }

  private loadListing(id: string): void {
    this.id = id;
    this.resetForNewListing();

    this.requests.add(this.listingService.fetchById(id).subscribe({
      next: (listing) => {
        this.listing.set(listing);
        this.loading.set(false);

        if (!isCommercialViabilityEligiblePropertyType(listing.propertyType, listing.title, listing.description, listing.lotSizeSqm)) {
          this.notEligible.set(true);
          return;
        }

        this.seo.set({
          title: `${this.translation.t('viabilityPage.seoTitlePrefix')} ${listing.title}`,
          description: this.translation.t('viabilityPage.seoDescription'),
          path: this.translation.path('listings', listing.id, 'viabilidad-comercial')
        });

        this.loadAnalysis();

        if (listing.lat != null && listing.lng != null) {
          const lat = listing.lat;
          const lng = listing.lng;
          // Same reasoning as listing-detail's own initLocationMap: the map container only
          // exists once this @else branch renders, and afterNextRender guarantees that render
          // has already happened before the ViewChild is read.
          afterNextRender(() => this.initLocationMap(lat, lng), { injector: this.injector });
        }
      },
      error: () => this.loading.set(false)
    }));
  }

  // Clears every piece of per-listing state before fetching the next id, so a reused instance
  // (see loadListing) never shows a stale mix of the previous listing's data while the new one
  // is loading — the old map's markers/polylines disappear too, since initLocationMap replaces
  // the map div's content outright.
  private resetForNewListing(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.dismissViabilityLoadingToast();
    this.listing.set(null);
    this.loading.set(true);
    this.notEligible.set(false);
    this.analysis.set(null);
    this.loadingAnalysis.set(false);
    this.analysisError.set(false);
    this.verifyingKey.set(null);
    this.expandedBusinessKeys.set(new Set());

    for (const polyline of this.polylines) polyline.setMap(null);
    this.polylines.length = 0;
    this.map = undefined;
  }

  private async initLocationMap(lat: number, lng: number): Promise<void> {
    if (!this.locationMapEl) return;

    await loadGoogleMaps();

    const position = { lat, lng };
    // Unlike listing-detail's own static/no-gesture preview map, this one is meant to be explored
    // — it's plotting several points (traffic generators, nearby roads) that can fall outside a
    // tight zoom, so panning/zooming has to work. Starts a bit further out than that detail map's
    // own zoom 15 so there's visible context around the lot even before fitBounds runs.
    this.map = new google.maps.Map(this.locationMapEl.nativeElement, {
      center: position,
      zoom: 13,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false
    });

    new google.maps.Marker({
      position,
      map: this.map,
      title: this.translation.t('viabilityPage.mapListingMarker'),
      zIndex: 999
    });

    this.plotAnalysisMarkers();
  }

  // Called after both the map and the analysis are ready, in whichever order they resolve
  // (independent async operations — a slow Overpass/DENUE round-trip can finish well after the
  // map itself has rendered, or vice versa) — a no-op until both are present.
  private plotAnalysisMarkers(): void {
    const map = this.map;
    const analysis = this.analysis();
    if (!map || !analysis) return;

    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: analysis.lat, lng: analysis.lng });

    for (const categoria of analysis.poiProximity) {
      const icon = ViabilityReportPageComponent.CATEGORY_ICONS[categoria.key];
      for (const ejemplo of categoria.ejemplos) {
        const position = { lat: ejemplo.lat, lng: ejemplo.lng };
        new google.maps.Marker({
          position,
          map,
          title: `${ejemplo.name} (${categoria.displayName})`,
          icon
        });
        bounds.extend(position);
      }
    }

    for (const stop of analysis.nearbyTransit) {
      const position = { lat: stop.lat, lng: stop.lng };
      new google.maps.Marker({
        position,
        map,
        title: `${stop.name} (${stop.category})`,
        icon: ViabilityReportPageComponent.TRANSIT_ICON
      });
      bounds.extend(position);
    }

    for (const road of analysis.nearbyRoads) {
      this.plotRoad(map, road, bounds);
    }

    const hasPois = analysis.poiProximity.some((c) => c.ejemplos.length > 0);
    if (hasPois || analysis.nearbyTransit.length > 0 || analysis.nearbyRoads.length > 0) {
      // Padding so the outermost markers/road points aren't flush against the map edge, and a
      // one-time zoom cap after fitBounds settles — fitBounds can zoom in quite tight when every
      // point happens to sit close together, which reads as "too close" rather than "a bit
      // further out" as asked.
      map.fitBounds(bounds, 32);
      google.maps.event.addListenerOnce(map, 'idle', () => {
        if ((map.getZoom() ?? 0) > 15) map.setZoom(15);
      });
    } else {
      map.setZoom(13);
    }
  }

  // A road is highlighted as a dashed line along its real shape (OSM geometry) rather than a
  // single pin — a highway is a stretch to be aware of driving past the lot, not one point on a
  // map. Falls back to a plain marker for the rare element OSM returned with no geometry.
  private plotRoad(map: google.maps.Map, road: NearbyRoad, bounds: google.maps.LatLngBounds): void {
    if (road.geometry.length < 2) {
      new google.maps.Marker({ position: { lat: road.lat, lng: road.lng }, map, title: road.name ?? road.classification });
      bounds.extend({ lat: road.lat, lng: road.lng });
      return;
    }

    const style = ViabilityReportPageComponent.ROAD_LINE_STYLES[road.classification] ?? ViabilityReportPageComponent.DEFAULT_ROAD_LINE_STYLE;
    const path = road.geometry.map((p) => ({ lat: p.lat, lng: p.lng }));

    // The classic Maps JS dashed-line recipe: a fully transparent solid stroke (required for the
    // line to exist/be clickable at all) plus a short line symbol repeated along it.
    const polyline = new google.maps.Polyline({
      path,
      map,
      strokeOpacity: 0,
      icons: [
        {
          icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: style.color, strokeWeight: style.weight, scale: style.scale },
          offset: '0',
          repeat: style.gap
        }
      ]
    });
    this.polylines.push(polyline);

    for (const point of path) bounds.extend(point);
  }

  private loadAnalysis(): void {
    this.loadingAnalysis.set(true);
    this.analysisError.set(false);

    // The inline "cargando análisis" state sits well down the page (past the KPI row, fact
    // sheet, and map card) — easy to miss without scrolling. This toast mirrors that same loading
    // state but renders on top of the whole page. Dismissed in both branches below, never left up
    // past the request finishing either way.
    this.viabilityLoadingToast = this.notification.loading('listingDetail.viabilityLoading');

    this.requests.add(this.listingService.getViabilityPreview(this.id).subscribe({
      next: (analysis) => {
        this.loadingAnalysis.set(false);
        this.analysis.set(analysis);
        this.plotAnalysisMarkers();
        this.dismissViabilityLoadingToast();
      },
      error: () => {
        this.loadingAnalysis.set(false);
        this.analysisError.set(true);
        this.dismissViabilityLoadingToast();
        this.notification.error('listingDetail.viabilityError');
      }
    }));
  }

  private dismissViabilityLoadingToast(): void {
    if (!this.viabilityLoadingToast) return;
    this.notification.dismiss(this.viabilityLoadingToast);
    this.viabilityLoadingToast = null;
  }

  // Fetched with the session token (a plain navigation carries none), then saved as a file.
  downloadViabilityReportPdf(): void {
    if (!this.auth.isAuthenticated()) return;

    const id = this.id;
    this.requests.add(this.listingService.viabilityReportPdf(id).subscribe({
      next: (pdf) => {
        const url = URL.createObjectURL(pdf);
        const link = document.createElement('a');
        link.href = url;
        link.download = `viabilidad-comercial-${id}.pdf`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.notification.error('listingDetail.viabilityError')
    }));
  }
}
