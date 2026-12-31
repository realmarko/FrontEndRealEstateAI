import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, PLATFORM_ID, Signal, ViewChild, WritableSignal, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { firstValueFrom, of } from 'rxjs';
import { catchError, debounceTime, filter, map, switchMap, tap, timeout } from 'rxjs/operators';
import { ActiveToast } from 'ngx-toastr';
import { MarkerClusterer, Renderer } from '@googlemaps/markerclusterer';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ListingService } from '../../core/services/listing.service';
import { BrokerageService } from '../../core/services/brokerage.service';
import { toSlug } from '../../core/services/brokerage-api.adapter';
import { AgencyMapItem } from '../../core/models/agency.model';
import { SavedSearchService } from '../../core/services/saved-search.service';
import {
  AgebBoundary,
  AgebCompetitorDensity,
  AppreciationPotential,
  AreaDemographics,
  GeoJsonGeometry,
  GeomarketingService,
  MunicipalityListItem,
  Oportunidad,
  PoiPlace,
  PopulationDensity,
  RoadSegment,
  SocioeconomicLevel, BusinessDensity } from '../../core/services/geomarketing.service';
import { NotificationService } from '../../core/services/notification.service';
import { TranslationService } from '../../core/services/translation.service';
import { AuthService } from '../../core/services/auth.service';
import { FavoritesService } from '../../core/services/favorites.service';
import { ComparisonService } from '../../core/services/comparison.service';
import { SeoService } from '../../core/services/seo.service';
import { ListingCardComponent } from '../listings/components/listing-card.component';
import { CmaResult, DEFAULT_LISTING_IMAGE, isLandOrCommercialPropertyType, isPureLandPropertyType, Listing, ListingFilters, ListingType, PROPERTY_TYPE_FILTER_OPTIONS, PropertyType, VialidadType } from '../../core/models/listing.model';
import { BusinessTypeCriteriaDetail, BusinessTypeCriteriaOption, BusinessTypeCriteriaService } from '../../core/services/business-type-criteria.service';
import { FraccionamientoService } from '../../core/services/fraccionamiento.service';
import { InfrastructureProjectService } from '../../core/services/infrastructure-project.service';
import { InfrastructureProjectPublic, InfrastructureProjectStatus, InfrastructureProjectType } from '../../core/models/infrastructure-project.model';
import {
  BANK_GLYPH,
  BUS_GLYPH,
  CHILDCARE_GLYPH,
  CONVENIENCE_STORE_GLYPH,
  FACTORY_GLYPH,
  FLAG_GLYPH,
  GAS_STATION_GLYPH,
  GYM_GLYPH,
  HOSPITAL_GLYPH,
  MALL_GLYPH,
  PARK_GLYPH,
  PHARMACY_GLYPH,
  ROAD_GLYPH,
  SCHOOL_GLYPH,
  SHOPPING_CART_GLYPH,
  SPORTS_CENTER_GLYPH,
  createBrandIcon,
  createPoiIcon,
  createPriceMarkerIcon
} from '../../core/utils/map-icons';
import { describeComputedDate } from '../../core/utils/computed-date';
import { FraccionamientoPublicListItem } from '../../core/models/fraccionamiento.model';
import { applyCurrencyMask, formatCurrencyDisplay } from '../../shared/utils/currency-input';
import { normalizeText } from '../../shared/utils/normalize-text';
import { parseCoordinates } from '../../shared/utils/parse-coordinates';
import { loadGoogleMaps } from '../../core/utils/load-google-maps';
import { TooltipDirective } from '../../shared/directives/tooltip.directive';
import {
  DEFAULT_DOWN_PAYMENT_PERCENT,
  DEFAULT_INTEREST_RATE_PERCENT,
  DEFAULT_TERM_YEARS,
  calculateMonthlyPayment
} from '../../shared/utils/mortgage';

// Stable empty-set reference for searchMatchIds when the search box is empty — avoids handing
// the template a freshly-allocated Set on every recompute for the (most common) no-search case.
const EMPTY_ID_SET: ReadonlySet<string> = new Set();

const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 19.0414, lng: -98.2063 }; // Puebla, MX
// Was 16 (street/building level) — with listings spread across several distant cities/states,
// opening that tight around a single point (the latest listing, or DEFAULT_CENTER when there's no
// listing yet) showed "0 propiedades" almost every time, since nothing else was within a few
// blocks. 13 is a neighborhood/city-wide view — still centered on that one point, but wide enough
// to likely catch other listings in the same metro area instead of just the one pixel it's on.
const DEFAULT_ZOOM = 13;

// Bounds how long the initial load waits on the "latest listing" fetch before giving up and
// opening at DEFAULT_CENTER instead — without this, a slow/unresponsive backend would leave the
// map stuck on its loading overlay indefinitely (the old geolocation-based approach this
// replaced had the same kind of bound for the same reason).
const INITIAL_CENTER_TIMEOUT_MS = 5000;
// Colors for the price-pill marker (see createPriceMarkerIcon) — "my listing" vs. "everyone
// else's" differ only by color, same distinction the plain dots these replaced used. Blue matches
// placeMyLocationMarker's own "you are here" dot; gold is this app's brand accent (--gold token).
const MY_LISTING_PRICE_COLOR = '#4285F4';
const OTHER_LISTING_PRICE_COLOR = '#c6a15b';
// How much a listing marker fades when a search is active and it isn't one of the matches (see
// searchMatchIds) — dimmed, not hidden, since the viewport/list must still show every listing.
const DIMMED_MARKER_OPACITY = 0.3;
// Yellow is otherwise unused by the price-pill colors above or any POI_CATEGORIES color below, and
// reads as "featured/special" — fitting for a whole development rather than a single unit.
const FRACCIONAMIENTO_ICON = 'https://maps.google.com/mapfiles/ms/icons/yellow-dot.png';
const FRACCIONAMIENTO_CLUSTER_COLOR = '#c6a15b';
// Purple is otherwise unused — a brokerage office is a different kind of pin from both a listing
// and a fraccionamiento, so it gets its own unmistakable color.
const BROKERAGE_ICON = 'https://maps.google.com/mapfiles/ms/icons/purple-dot.png';
const BROKERAGE_CLUSTER_COLOR = '#7c3aed';
// Published developments are still few in number at this stage — one fetch covers the realistic
// total without needing map-bounds-driven pagination like listings use. Capped at 100, matching
// GET /api/fraccionamientos/published's own Math.Clamp(pageSize, 1, 100) ceiling — asking for
// more than that wouldn't get more back, just silently look like it did.
const FRACCIONAMIENTOS_MAP_PAGE_SIZE = 100;

// Color still encodes status (so a viewer can tell "already happening" from "just announced" at
// a glance, same reasoning as Fraccionamiento's Stage badge) — but the shape inside the badge now
// encodes the project TYPE (highway, industrial park, transit, hospital, school), reusing the
// same createPoiIcon badge language the POI/traffic-generator layers already use, instead of a
// generic colored dot that looks identical regardless of what kind of project it is.
const INFRASTRUCTURE_PROJECT_STATUS_COLORS: Record<InfrastructureProjectStatus, string> = {
  announced: '#d97706',
  inProgress: '#0284c7',
  completed: '#16a34a',
  cancelled: '#6b7280'
};
const INFRASTRUCTURE_PROJECT_TYPE_GLYPHS: Record<InfrastructureProjectType, string> = {
  highwayExpansion: ROAD_GLYPH,
  newRoad: ROAD_GLYPH,
  industrialPark: FACTORY_GLYPH,
  publicTransit: BUS_GLYPH,
  hospital: HOSPITAL_GLYPH,
  school: SCHOOL_GLYPH,
  other: FLAG_GLYPH
};
function infrastructureProjectIcon(project: InfrastructureProjectPublic): google.maps.Icon {
  return createPoiIcon(INFRASTRUCTURE_PROJECT_STATUS_COLORS[project.status], INFRASTRUCTURE_PROJECT_TYPE_GLYPHS[project.type]);
}
const INFRASTRUCTURE_PROJECT_CLUSTER_COLOR = '#dc6803';
const INFRASTRUCTURE_PROJECT_TYPE_LABELS: Record<string, string> = {
  highwayExpansion: 'Ampliación de carretera',
  newRoad: 'Nueva vialidad',
  industrialPark: 'Parque industrial',
  publicTransit: 'Transporte público',
  hospital: 'Hospital',
  school: 'Escuela',
  other: 'Otro'
};
const INFRASTRUCTURE_PROJECT_STATUS_LABELS: Record<InfrastructureProjectStatus, string> = {
  announced: 'Anunciado',
  inProgress: 'En construcción',
  completed: 'Completado',
  cancelled: 'Cancelado'
};

// The clustering algorithm's default maxZoom (16) stops clustering well before this app's own
// default zoom (16-18, street level) — raised so nearby markers still group up there too.
const CLUSTER_ALGORITHM_OPTIONS = { maxZoom: 20 };

export type PoiCategoryKey =
  | 'schools'
  | 'daycare'
  | 'pharmacies'
  | 'gyms'
  | 'hospitals'
  | 'sportsCenters'
  | 'malls'
  | 'oxxo'
  | 'parks'
  | 'walmart'
  | 'chedraui'
  | 'chedrauiSelecto'
  | 'aurrera'
  | 'aurreraExpress'
  | 'superChe'
  | 'tiendas3b'
  | 'banks'
  | 'gasStations'
  | 'transitStops'
  // Chain layers use their BusinessTypeCriteria key, which is what the backend looks up.
  | 'pharmacy_guadalajara'
  | 'pharmacy_ahorro'
  | 'pharmacy_similares'
  | 'pharmacy_sanpablo'
  | 'autozone'
  | 'coppel'
  | 'elektra'
  | 'tiendas_neto'
  | 'bara'
  | 'waldos'
  | 'supermarket_soriana'
  | 'supermarket_lacomer'
  | 'supermarket_fresko'
  | 'supermarket_citymarket'
  | 'pizzeria_littlecaesars'
  | 'pizzeria_dominos';

// The POI checklist panel renders categories under these section headers instead of one flat
// list — order here is the order the groups render in.
// Google's own hard maximum circle radius for Places' searchText/searchNearby — must match
// GeomarketingController.PoiCategory's own cap exactly (see searchPoiCategory below).
const MAX_POI_CATEGORY_RADIUS_METERS = 50000;

export type PoiGroupKey = 'education' | 'health' | 'services' | 'chains' | 'transport';

export const POI_GROUPS: { key: PoiGroupKey; labelKey: string }[] = [
  { key: 'education', labelKey: 'map.poiGroupEducation' },
  { key: 'health', labelKey: 'map.poiGroupHealth' },
  { key: 'services', labelKey: 'map.poiGroupServices' },
  { key: 'chains', labelKey: 'map.poiGroupChains' },
  { key: 'transport', labelKey: 'map.poiGroupTransport' }
];

// The Google Places "type"/keyword filter each category used to carry here now lives server-side
// (GeomarketingController.PoiCategoryQueries, keyed by this same `key`) — see
// GeomarketingService.poiCategory's own comment for why the lookup moved off a client-side
// google.maps.places.PlacesService call entirely.
interface PoiCategoryConfig {
  key: PoiCategoryKey;
  group: PoiGroupKey;
  labelKey: string;
  icon: google.maps.Icon;
  clusterColor: string;
}


// The layers answered by Google Places (the rest come from DENUE), for registered users only.
// Mirrors GeomarketingController's PoiCategoryTypes and PoiCategoryQueries.
const GOOGLE_POI_KEYS = new Set<string>([
  'schools', 'pharmacies', 'gyms', 'hospitals', 'malls', 'parks', 'banks', 'gasStations', 'transitStops',
  'daycare', 'sportsCenters', 'oxxo', 'walmart', 'chedraui', 'chedrauiSelecto', 'superChe', 'tiendas3b'
]);

// key, group, badge background, badge text color, initials.
const CHAIN_LAYERS: [PoiCategoryKey, PoiGroupKey, string, string, string][] = [
  ['pharmacy_guadalajara', 'health', '#c8102e', '#ffffff', 'FG'],
  ['pharmacy_ahorro', 'health', '#00843d', '#ffffff', 'A'],
  ['pharmacy_similares', 'health', '#ffffff', '#0054a6', 'Si'],
  ['pharmacy_sanpablo', 'health', '#00337f', '#ffffff', 'SP'],
  ['autozone', 'chains', '#d52b1e', '#ff8200', 'AZ'],
  ['coppel', 'chains', '#0047bb', '#ffdd00', 'C'],
  ['elektra', 'chains', '#e2001a', '#ffdd00', 'e'],
  ['tiendas_neto', 'chains', '#ff6a00', '#ffffff', 'N'],
  ['bara', 'chains', '#ffd100', '#c8102e', 'B'],
  ['waldos', 'chains', '#0057a8', '#ffdd00', 'W'],
  ['supermarket_soriana', 'chains', '#d2001f', '#ffffff', 'S'],
  ['supermarket_lacomer', 'chains', '#f26522', '#ffffff', 'LC'],
  ['supermarket_fresko', 'chains', '#5a9e1b', '#ffffff', 'F'],
  ['supermarket_citymarket', 'chains', '#1a1a1a', '#ffffff', 'CM'],
  ['pizzeria_littlecaesars', 'chains', '#f47b20', '#111111', 'LC'],
  ['pizzeria_dominos', 'chains', '#006491', '#ffffff', 'D']
];

// One entry per checklist item on the map page. Each category gets its own marker color and
// cluster color so overlapping categories (e.g. schools + parks) stay visually distinguishable.
const POI_CATEGORIES: PoiCategoryConfig[] = [
  {
    key: 'schools',
    group: 'education',
    labelKey: 'map.poiSchools',
    icon: createPoiIcon('#15803d', SCHOOL_GLYPH),
    clusterColor: '#15803d'
  },
  {
    key: 'daycare',
    group: 'education',
    labelKey: 'map.poiDaycare',
    icon: createPoiIcon('#db2777', CHILDCARE_GLYPH),
    clusterColor: '#db2777'
  },
  {
    key: 'pharmacies',
    group: 'health',
    labelKey: 'map.poiPharmacies',
    // A shade apart from oxxo's red (#dc2626) so the two stay distinguishable when both layers
    // are active at once, rather than sharing one pixel-identical red.
    icon: createPoiIcon('#b91c1c', PHARMACY_GLYPH),
    clusterColor: '#b91c1c'
  },
  {
    key: 'gyms',
    group: 'health',
    labelKey: 'map.poiGyms',
    icon: createPoiIcon('#2563eb', GYM_GLYPH),
    clusterColor: '#2563eb'
  },
  {
    key: 'hospitals',
    group: 'health',
    labelKey: 'map.poiHospitals',
    // A shade apart from pharmacies' red (#b91c1c) and oxxo's (#dc2626).
    icon: createPoiIcon('#be123c', HOSPITAL_GLYPH),
    clusterColor: '#be123c'
  },
  {
    key: 'sportsCenters',
    group: 'health',
    labelKey: 'map.poiSportsCenters',
    icon: createPoiIcon('#0891b2', SPORTS_CENTER_GLYPH),
    clusterColor: '#0891b2'
  },
  {
    key: 'malls',
    group: 'services',
    labelKey: 'map.poiMalls',
    icon: createPoiIcon('#c2410c', MALL_GLYPH),
    clusterColor: '#c2410c'
  },
  {
    key: 'oxxo',
    group: 'services',
    labelKey: 'map.poiOxxo',
    icon: createPoiIcon('#dc2626', CONVENIENCE_STORE_GLYPH),
    clusterColor: '#dc2626'
  },
  {
    key: 'parks',
    group: 'services',
    labelKey: 'map.poiParks',
    // A shade apart from schools' green (#15803d) so the two stay distinguishable when both
    // layers are active at once, rather than sharing one pixel-identical green.
    icon: createPoiIcon('#16a34a', PARK_GLYPH),
    clusterColor: '#16a34a'
  },
  {
    key: 'walmart',
    group: 'services',
    labelKey: 'map.poiWalmart',
    // Reuses the same generic shopping-cart glyph as the other grocery chains below — they're
    // told apart by badge color, not by reproducing each chain's own trademarked logo.
    icon: createPoiIcon('#0369a1', SHOPPING_CART_GLYPH),
    clusterColor: '#0369a1'
  },
  {
    key: 'chedraui',
    group: 'services',
    labelKey: 'map.poiChedraui',
    icon: createPoiIcon('#0d9488', SHOPPING_CART_GLYPH),
    clusterColor: '#0d9488'
  },
  {
    key: 'chedrauiSelecto',
    group: 'services',
    labelKey: 'map.poiChedrauiSelecto',
    // Its own layer, separate from the plain 'chedraui' category above, even though its own
    // search there would already match these locations too — a visitor who wants to tell the
    // premium format apart from a regular Chedraui needs it as its own toggle. Placed directly
    // after 'chedraui' (not alphabetically/by color) so every format of the same chain groups
    // together in the checklist instead of interleaving with unrelated chains.
    // Same teal family as 'chedraui' (#0d9488) since it's a format of that same chain, one shade
    // darker so the two stay distinguishable when both layers are active at once.
    icon: createPoiIcon('#115e59', SHOPPING_CART_GLYPH),
    clusterColor: '#115e59'
  },
  {
    key: 'aurrera',
    group: 'services',
    labelKey: 'map.poiAurrera',
    icon: createPoiIcon('#d97706', SHOPPING_CART_GLYPH),
    clusterColor: '#d97706'
  },
  {
    key: 'aurreraExpress',
    group: 'services',
    labelKey: 'map.poiAurreraExpress',
    // Right after 'aurrera' for the same reason 'chedrauiSelecto' sits right after 'chedraui' —
    // every format of one chain grouped together. Same amber family as 'aurrera' (#d97706), one
    // shade darker.
    icon: createPoiIcon('#92400e', SHOPPING_CART_GLYPH),
    clusterColor: '#92400e'
  },
  {
    key: 'superChe',
    group: 'services',
    labelKey: 'map.poiSuperChe',
    icon: createPoiIcon('#4d7c0f', SHOPPING_CART_GLYPH),
    clusterColor: '#4d7c0f'
  },
  {
    key: 'tiendas3b',
    group: 'services',
    labelKey: 'map.poiTiendas3b',
    icon: createPoiIcon('#9333ea', SHOPPING_CART_GLYPH),
    clusterColor: '#9333ea'
  },
  {
    key: 'banks',
    group: 'services',
    labelKey: 'map.poiBanks',
    icon: createPoiIcon('#475569', BANK_GLYPH),
    clusterColor: '#475569'
  },
  {
    key: 'gasStations',
    group: 'transport',
    labelKey: 'map.poiGasStations',
    icon: createPoiIcon('#ea580c', GAS_STATION_GLYPH),
    clusterColor: '#ea580c'
  },
  {
    key: 'transitStops',
    group: 'transport',
    labelKey: 'map.poiTransitStops',
    icon: createPoiIcon('#4338ca', BUS_GLYPH),
    clusterColor: '#4338ca'
  },
  ...CHAIN_LAYERS.map(([key, group, background, foreground, initials]) => ({
    key,
    group,
    labelKey: `map.poiChain.${key}`,
    icon: createBrandIcon(background, foreground, initials),
    // A white badge would make the cluster's white count unreadable.
    clusterColor: background === '#ffffff' ? foreground : background
  }))
];

interface OpportunityLevel {
  color: string;
  labelKey: string;
}

interface OpportunityAnalysisResult {
  count: number | null; // null: could not be verified
  level: OpportunityLevel;
  source: 'denue' | 'places' | null;
  population: PopulationDensity | null;
}

// One i18n key per SocioeconomicLevel value the backend can send — see PopulationDensity. Keyed
// by the actual union type (like FUNDING_METHOD_KEYS/TIMELINE_KEYS in messages.component.ts) so
// adding or renaming a level without updating this map is a compile error, not a silent runtime gap.
const SOCIOECONOMIC_LEVEL_LABEL_KEYS: Record<SocioeconomicLevel, string> = {
  Bajo: 'map.socioeconomicBajo',
  MedioBajo: 'map.socioeconomicMedioBajo',
  Medio: 'map.socioeconomicMedio',
  MedioAlto: 'map.socioeconomicMedioAlto',
  Alto: 'map.socioeconomicAlto'
};

// Sequential choropleth palette (light -> dark = low -> high) for the AGEB layer — ColorBrewer's
// "Reds", chosen because none of its steps collide with any color already used elsewhere on this
// map (listing clusters navy, municipality polygon gold, POI categories green/red/orange/pink/
// blue). AGEBs with no estimate (INEGI's own data masking) fall back to a neutral grey.
const SOCIOECONOMIC_LEVEL_COLORS: Record<SocioeconomicLevel, string> = {
  Bajo: '#fee5d9',
  MedioBajo: '#fcae91',
  Medio: '#fb6a4a',
  MedioAlto: '#de2d26',
  Alto: '#a50f15'
};
const AGEB_UNSCORED_COLOR = '#9ca3af';

// Continuous low->high scale for the appreciation-potential layer (score 0-100), distinct from
// SOCIOECONOMIC_LEVEL_COLORS' discrete reds since this is a different metric shown as an
// alternative to that layer, never at the same time (see showAppreciationLayer/showAgebLayer
// mutual exclusion in toggleAppreciationLayer). Grey (AGEB_UNSCORED_COLOR) still means "no data".
// Explanations embed admin-entered free text (a Fraccionamiento's Name — see
// AppreciationPotentialService.AddNewDevelopmentSignalAsync) into an HTML string passed to
// infoWindow.setContent, unlike every other dynamic label on this map, which is set via
// .textContent on a real DOM node (see e.g. the POI-name container above). Escaped here instead,
// since building this particular info-window content as DOM nodes would be a bigger restructure
// than the fix warrants right now.
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

function appreciationColor(score: number): string {
  if (score < 20) return '#fef3c7';
  if (score < 40) return '#fde68a';
  if (score < 60) return '#86efac';
  if (score < 80) return '#22c55e';
  return '#15803d';
}

// Single-hue scale (light-to-dark blue) for the "mapa de oportunidad" layer — deliberately NOT a
// red/green semaphore like appreciationColor above (espacial-design-rules #27/29: status is never
// color-only, and here a low/high score isn't "bad/good" the way a traffic-light pair implies —
// it's "already well served" vs "underserved", a single continuous quantity). Grey
// (AGEB_UNSCORED_COLOR) still means "no data", same convention as every other AGEB layer here.
function oportunidadColor(puntaje: number): string {
  if (puntaje < 20) return '#dbeafe';
  if (puntaje < 40) return '#93c5fd';
  if (puntaje < 60) return '#60a5fa';
  if (puntaje < 80) return '#2563eb';
  return '#1e3a8a';
}

// Same two colors as ViabilityReportPageComponent.ROAD_LINE_STYLES — the user explicitly asked
// for this layer to reuse "the colors we already have" for these road classes, so these are
// copied, not derived, and must be kept in sync with that component if either one changes.
const ROAD_CLASSIFICATION_COLORS: Record<string, string> = {
  'Avenida/carretera principal': '#dc2626',
  'Avenida secundaria': '#16a34a'
};
const DEFAULT_ROAD_COLOR = '#6b7280';

export type OpportunityCategoryKey = 'pharmacy' | 'gym' | 'oxxo' | 'gasStation' | 'tiendas3b' | 'autozone' | 'aurrera' | 'aurreraExpress';

interface OpportunityCategoryConfig {
  key: OpportunityCategoryKey;
  labelKey: string;
  // The plural noun used in "N {{category}} within {{radiusKm}} km" — kept separate from
  // labelKey (the radio button's own label) since "OXXO"/"gyms" read naturally in that sentence
  // but "Pharmacy" (singular, capitalized) does not.
  pluralLabelKey: string;
  // The icon reuses the exact same createPoiIcon(color, glyph) pair POI_CATEGORIES already
  // defines for the same real-world category (pharmacy/gym/oxxo/gas station both exist in both
  // lists), so the same business type doesn't show two different icons depending on which panel
  // it's picked from — the opportunity tool and the POI checklist are otherwise separate features
  // that don't share category definitions.
  icon: google.maps.Icon;
  // The giro in the commercial-analysis catalog (business_type_criteria) whose
  // competitorExclusionRadiusMeters is this tool's radius — see opportunityRules().
  criteriaKey: string;
  // Competitor count at/below which the area still counts as "good"/"moderate" — above the
  // second threshold it's "saturated". Each category is tuned to its own typical density
  // (a convenience-store chain like OXXO clusters far tighter than pharmacies or gyms do).
  // goodMaxCount/moderateMaxCount apply only when the catalog has no thresholds for the giro.
  goodMaxCount: number;
  moderateMaxCount: number;
  // Shared by both of analyzeOpportunity's parallel lookups — INEGI DENUE's own search (matches
  // business name/street/colonia/economic-activity text) and, since this also doubles as the
  // Google Places query (GeomarketingService.placesCount), must also be a safelisted entry in the
  // backend's own AllowedSearchTerms (GeomarketingController). For OXXO this matches on the
  // chain's actual registered name rather than a generic activity term.
  denueSearchTerm: string;
}

// One entry per business type the opportunity tool can analyze, picked via the radio buttons in
// the opportunity-checklist panel (map-view.component.html). Adding another type means adding an
// entry here (plus its i18n keys and the backend's AllowedSearchTerms), not forking
// analyzeOpportunity/drawOpportunityCircle per type.
const OPPORTUNITY_CATEGORIES: OpportunityCategoryConfig[] = [
  {
    key: 'pharmacy',
    labelKey: 'map.opportunityPharmacy',
    pluralLabelKey: 'map.opportunityPharmacyPlural',
    icon: createPoiIcon('#b91c1c', PHARMACY_GLYPH),
    criteriaKey: 'pharmacy',
    goodMaxCount: 2,
    moderateMaxCount: 5,
    denueSearchTerm: 'farmacia'
  },
  {
    key: 'gym',
    labelKey: 'map.opportunityGym',
    pluralLabelKey: 'map.opportunityGymPlural',
    icon: createPoiIcon('#2563eb', GYM_GLYPH),
    criteriaKey: 'gym',
    goodMaxCount: 2,
    moderateMaxCount: 4,
    denueSearchTerm: 'gimnasio'
  },
  {
    key: 'oxxo',
    labelKey: 'map.opportunityOxxo',
    pluralLabelKey: 'map.opportunityOxxoPlural',
    icon: createPoiIcon('#dc2626', CONVENIENCE_STORE_GLYPH),
    criteriaKey: 'convenience_store',
    goodMaxCount: 1,
    moderateMaxCount: 3,
    denueSearchTerm: 'oxxo'
  },
  {
    key: 'gasStation',
    labelKey: 'map.opportunityGasStation',
    pluralLabelKey: 'map.opportunityGasStationPlural',
    icon: createPoiIcon('#ea580c', GAS_STATION_GLYPH),
    criteriaKey: 'gas_station',
    goodMaxCount: 1,
    moderateMaxCount: 3,
    denueSearchTerm: 'gasolinera'
  },
  {
    key: 'tiendas3b',
    labelKey: 'map.opportunityTiendas3b',
    pluralLabelKey: 'map.opportunityTiendas3bPlural',
    // Mismo glyph/color que POI_CATEGORIES' propio 'tiendas3b' (ver comentario de icon arriba).
    icon: createPoiIcon('#9333ea', SHOPPING_CART_GLYPH),
    // Umbrales propios: la búsqueda solo cuenta otras 3B y el radio es la distancia de
    // canibalización del catálogo, así que una sola ya pesa (0 buena, 1 moderada, 2+ saturada).
    criteriaKey: 'tiendas_3b',
    goodMaxCount: 0,
    moderateMaxCount: 1,
    denueSearchTerm: 'tienda 3b'
  },
  {
    key: 'autozone',
    labelKey: 'map.opportunityAutozone',
    pluralLabelKey: 'map.opportunityAutozonePlural',
    icon: createBrandIcon('#d52b1e', '#ff8200', 'AZ'),
    criteriaKey: 'autozone',
    // Como Tiendas 3B: solo cuenta otras AutoZone dentro de la distancia de canibalización.
    goodMaxCount: 0,
    moderateMaxCount: 1,
    denueSearchTerm: 'autozone'
  },
  {
    key: 'aurrera',
    labelKey: 'map.opportunityAurrera',
    pluralLabelKey: 'map.opportunityAurreraPlural',
    icon: createBrandIcon('#d97706', '#ffffff', 'BA'),
    criteriaKey: 'supermarket_bodega_aurrera',
    // Como Tiendas 3B: solo cuenta tiendas del mismo formato dentro de la distancia de canibalización.
    goodMaxCount: 0,
    moderateMaxCount: 1,
    denueSearchTerm: 'bodega aurrera'
  },
  {
    key: 'aurreraExpress',
    labelKey: 'map.opportunityAurreraExpress',
    pluralLabelKey: 'map.opportunityAurreraExpressPlural',
    icon: createBrandIcon('#92400e', '#ffffff', 'AE'),
    criteriaKey: 'aurrera_express',
    // Como Tiendas 3B: solo cuenta tiendas del mismo formato dentro de la distancia de canibalización.
    goodMaxCount: 0,
    moderateMaxCount: 1,
    denueSearchTerm: 'bodega aurrera express'
  }
];

// Every OpportunityCategoryKey already has a same-business-type entry in POI_CATEGORIES (the POI
// checklist's own list) — this just points each one at the other's key, so
// loadOpportunityCompetitorMarkers can fetch real competitor pins via GeomarketingService.poiCategory
// instead of only ever showing the count from analyzeOpportunity's DENUE/Places lookup.
const OPPORTUNITY_TO_POI_CATEGORY_KEY: Record<OpportunityCategoryKey, PoiCategoryKey> = {
  pharmacy: 'pharmacies',
  gym: 'gyms',
  oxxo: 'oxxo',
  gasStation: 'gasStations',
  tiendas3b: 'tiendas3b',
  autozone: 'autozone',
  aurrera: 'aurrera',
  aurreraExpress: 'aurreraExpress'
};

// Nearby Search returns at most 20 results per page without paginating (each extra page is a
// separate billed call with a mandatory ~2s delay before Google will serve it) — for a traffic
// light this coarse, treating "20 found" the same as "37 found" (both land in the top band) is
// an acceptable approximation, so pagination isn't pursued here.
const UNVERIFIED_LEVEL: OpportunityLevel = { color: '#6b7280', labelKey: 'map.opportunityUnverifiedTitle' };

function opportunityLevel(competitorCount: number, config: { goodMaxCount: number; moderateMaxCount: number }): OpportunityLevel {
  if (competitorCount <= config.goodMaxCount) return { color: '#16a34a', labelKey: 'map.opportunityGood' };
  if (competitorCount <= config.moderateMaxCount) return { color: '#ca8a04', labelKey: 'map.opportunityModerate' };
  return { color: '#dc2626', labelKey: 'map.opportunitySaturated' };
}

// The library's default renderer colors every cluster plain blue (red once it's unusually
// large) regardless of what it's clustering — which would collide with this page's own
// blue/red "My listings"/"Other listings" legend and give a school cluster the same blue as
// "mine". A fixed color per marker type keeps a cluster's color as meaningful as the pins it's standing in for.
function createClusterRenderer(color: string): Renderer {
  return {
    render({ count, position }) {
      const svg =
        `<svg fill="${color}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="50" height="50">` +
        `<circle cx="120" cy="120" opacity=".6" r="70" />` +
        `<circle cx="120" cy="120" opacity=".3" r="90" />` +
        `<circle cx="120" cy="120" opacity=".2" r="110" />` +
        `<text x="50%" y="50%" style="fill:#fff" text-anchor="middle" font-size="50" dominant-baseline="middle" font-family="roboto,arial,sans-serif">${count}</text>` +
        `</svg>`;

      return new google.maps.Marker({
        position,
        zIndex: Number(google.maps.Marker.MAX_ZINDEX) + count,
        title: `Cluster of ${count} markers`,
        icon: {
          url: `data:image/svg+xml;base64,${btoa(svg)}`,
          anchor: new google.maps.Point(25, 25)
        }
      });
    }
  };
}

// The API's own pageSize cap.
const MAP_PAGE_SIZE = 100;

function enclosingBounds(shape: google.maps.Polygon): google.maps.LatLngBounds {
  const enclosing = new google.maps.LatLngBounds();
  shape.getPaths().forEach((path) => path.forEach((point) => enclosing.extend(point)));
  return enclosing;
}

function toQueryBounds(box: google.maps.LatLngBounds): ListingFilters['bounds'] {
  const sw = box.getSouthWest();
  const ne = box.getNorthEast();
  // The API rejects an empty or inverted box.
  if (sw.lat() >= ne.lat() || sw.lng() >= ne.lng()) return undefined;
  return { swLat: sw.lat(), swLng: sw.lng(), neLat: ne.lat(), neLng: ne.lng() };
}

@Component({
  selector: 'app-map-view',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ListingCardComponent, TooltipDirective],
  templateUrl: './map-view.component.html',
  // Split across two files so each stays under the production build's per-stylesheet budget
  // (angular.json's "anyComponentStyle" — see map-view-mobile.component.css's own header
  // comment): the mobile-only chrome (compact search bar, map/list tabs, full-screen filters
  // page) is substantial enough on its own that combined with the desktop styles it pushed a
  // single file over the 8kB error ceiling.
  styleUrls: ['./map-view.component.css', './map-view-mobile.component.css']
})
export class MapViewComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true }) private readonly mapContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('locateBtn', { static: true }) private readonly locateBtnEl!: ElementRef<HTMLButtonElement>;

  hasError = false;
  // Signal twin of hasError: without a map there are no bounds, so the list loads unscoped.
  private readonly mapFailed = signal(false);
  addMode = false;
  // Admin-only counterpart to addMode — see toggleAddBrokerageMode. Mutually exclusive with
  // every other click-driven tool on this page, same reasoning as addMode/opportunityMode.
  addBrokerageMode = false;
  locatingMe = false;
  // False until buildMap() runs once on initial load — drives the loading overlay so the visitor
  // sees "loading map…" instead of a blank container while resolveInitialCenter is still working.
  mapReady = false;
  // Drives hiding the toolbar (add-property, POI/opportunity pickers, legend) while Street View
  // fills the map pane — those controls interpret map clicks (placing a marker, analyzing
  // opportunity) that don't make sense once the view isn't looking down at the map anymore.
  readonly streetViewActive = signal(false);
  selectedLat: number | null = null;
  selectedLng: number | null = null;

  // True only while the drawing tool is armed and waiting for the visitor to trace a shape —
  // mirrors addMode/opportunityMode's own plain-boolean convention (template-bound via
  // [class.active], always flipped from inside a zone-run click handler).
  freehandMode = false;
  // The completed freehand shape, once drawn — read by visibleListings to scope results to its
  // interior instead of the map's rectangular viewport. Null whenever no shape is active.
  readonly freehandShape = signal<google.maps.Polygon | null>(null);

  opportunityMode = false;
  readonly opportunityResult = signal<OpportunityAnalysisResult | null>(null);
  // Tracks the "analyzing…" toast shown by analyzeOpportunity (see also clearOpportunityOverlay)
  // so it can be dismissed on every exit path, same contract as
  // NotificationService.loading's own doc comment.
  private opportunityLoadingToast: ActiveToast<unknown> | null = null;

  // CMA (comparative market analysis) over the active freehand shape — see openCma below. Null
  // whenever the results panel isn't open.
  readonly loadingCma = signal(false);
  readonly cmaResult = signal<CmaResult | null>(null);

  // Population/business-count estimate over the same freehand shape — see openAreaDemographics
  // below. Independent from the CMA state above: either panel can be open without the other, and
  // opening one doesn't close the other.
  readonly loadingAreaDemographics = signal(false);
  readonly areaDemographicsResult = signal<AreaDemographics | null>(null);

  // Shared by the toolbar's own ng-container/*ngIf chain (around the POI/opportunity toggle
  // buttons) AND each picker panel's own @if (the panels are now siblings of the toolbar inside
  // .map-pane, not DOM descendants of it, so they can no longer just inherit these ancestor
  // conditions — see map-view.component.html). One method, not a computed(): selectedLat/selectedLng
  // are plain class properties, not signals, so a computed() wouldn't re-run when they change.
  pickerPanelsAllowed(): boolean {
    return !this.streetViewActive() && (this.selectedLat === null || this.selectedLng === null) && !this.addMode && !this.addBrokerageMode;
  }

  readonly opportunityCategories = OPPORTUNITY_CATEGORIES;
  readonly showOpportunityChecklist = signal(false);
  // null until the user picks one from the radio buttons — there's no sensible default business
  // type to start "in analyze mode" for before they've chosen one.
  readonly selectedOpportunityCategory = signal<OpportunityCategoryKey | null>(null);

  // The toolbar's icon-only toggles (POI/freehand/fraccionamientos/appreciation/oportunidad/
  // opportunity) collapsed into one dropdown, opened from a single button below "Agregar
  // propiedad" — explicit user request, 2026-12-13: that row of bare icons wasn't self-explanatory,
  // so the dropdown's own items show each one's former tooltip text next to its icon instead.
  readonly showToolsMenu = signal(false);

  toggleToolsMenu(): void {
    this.showToolsMenu.update((open) => !open);
  }

  closeToolsMenu(): void {
    this.showToolsMenu.set(false);
  }

  readonly poiCategories = POI_CATEGORIES;
  readonly poiGroups = POI_GROUPS;
  readonly showPoiChecklist = signal(false);
  readonly checkedPoiCategories = signal<Set<PoiCategoryKey>>(new Set());
  readonly loadingPoiCategories = signal<Set<PoiCategoryKey>>(new Set());

  // Mobile bottom-sheet-only behavior: dragging a finger down on a panel collapses it to just its
  // header (more map visible underneath), dragging up restores it. Shared by both panels since
  // only one is ever open at a time. Desktop ignores this (its sheets are small anchored
  // dropdowns, not a bottom sheet eating screen space), but the signal is harmless there too.
  readonly sheetCollapsed = signal(false);

  readonly search = signal('');
  readonly typeFilter = signal<ListingType | 'all'>('all');
  readonly propertyTypeFilter = signal<PropertyType | 'all'>('all');
  readonly minPrice = signal<number | null>(null);
  readonly maxPrice = signal<number | null>(null);
  readonly minBeds = signal<number | 'any'>('any');
  readonly minBaths = signal<number | 'any'>('any');
  readonly showMoreFilters = signal(false);
  readonly propertyTypeOptions = PROPERTY_TYPE_FILTER_OPTIONS;
  // 'all' = no viability filter; otherwise a BusinessTypeCriteria.Key (see businessTypeOptions).
  readonly viabilityFilter = signal<string>('all');
  readonly businessTypeOptions: Signal<BusinessTypeCriteriaOption[]>;
  private readonly businessTypeCriteria: Signal<BusinessTypeCriteriaDetail[]>;
  // Both fields already existed on Listing (fed into the viability engine's own checks) but had
  // no filter UI anywhere — the cheapest item on the competitor/feature review's own list, since
  // no new data or backend work was needed, just exposing what's already captured.
  readonly cornerLotFilter = signal<'all' | 'corner' | 'notCorner'>('all');
  readonly vialidadFilter = signal<VialidadType | 'all'>('all');
  // Which financing a buyer needs the listing to accept — same single-select-dropdown pattern as
  // cornerLotFilter/vialidadFilter above (client-side only, against whatever's already fetched;
  // no backend query param, same precedent). 'all' = no filter.
  readonly fundingFilter = signal<'all' | 'cash' | 'bankFinancing' | 'infonavitFovissste'>('all');
  readonly vialidadOptions: VialidadType[] = ['avenidaPrincipal', 'calleSecundaria', 'privada'];
  private static readonly VIALIDAD_LABEL_KEYS: Record<VialidadType, string> = {
    avenidaPrincipal: 'listingForm.vialidadAvenidaPrincipal',
    calleSecundaria: 'listingForm.vialidadCalleSecundaria',
    privada: 'listingForm.vialidadPrivada'
  };

  vialidadLabelKey(type: VialidadType): string {
    return MapViewComponent.VIALIDAD_LABEL_KEYS[type];
  }

  readonly companyFilter = signal('');
  readonly brokerages = signal<string[]>([]);
  // Root-scoped GeomarketingService fetches this once for the whole app — assigned in the
  // constructor body (not as a field initializer) because geomarketingService is itself a
  // constructor-injected parameter property: a field initializer referencing it here would run
  // before that assignment happens and read undefined.
  readonly municipalities: Signal<MunicipalityListItem[]>;
  // Empty string = no municipality filter applied (the "todos" option) — not null, so it binds
  // directly to a <select>'s value like every other filter here.
  readonly municipalityFilter = signal('');
  // The live polygon drawn on the map for the selected municipality — read inside
  // filteredListings below via google.maps.geometry.poly.containsLocation. Null exactly when
  // municipalityFilter() is '' (see selectMunicipality).
  private readonly municipalityPolygon = signal<google.maps.Polygon | null>(null);

  // Separate from the dropdown above: set when the main search box's own text exactly matches a
  // municipality name (see syncSearchMunicipality), so filteredListings can widen matchesTerm —
  // not narrow it with an AND like the dropdown's matchesMunicipality does — to also include
  // listings whose free-text address doesn't mention the municipality but which fall inside its
  // shape. Independent state from municipalityFilter/municipalityPolygon so picking one doesn't
  // affect the other.
  private readonly searchMunicipalityPolygon = signal<google.maps.Polygon | null>(null);
  private searchMunicipalityCvegeo: string | null = null;
  private searchMunicipalityRequestId = 0;

  // Off by default: a visitor browsing listings doesn't necessarily want every published
  // development cluttering the map on first load — this is an opt-in layer, same reasoning as
  // showAgebLayer/showAppreciationLayer below, just toggled from the main toolbar instead of the
  // POI sheet since it has no sub-options of its own.
  readonly showFraccionamientos = signal(false);

  // Connectivity — set up in the constructor below. isOffline mirrors navigator.onLine, driving
  // only the "sin conexión" banner; the localStorage cache fallback itself now lives in
  // ListingService.cachedListings() (shared with /propiedades); results already on screen are
  // kept when a later request fails.
  readonly isOffline = signal(false);
  readonly showAgebLayer = signal(false);
  // "Potencial de plusvalía (2 años)" layer — same on-pan refetch behavior as showAgebLayer, but
  // mutually exclusive with it (see toggleAppreciationLayer): both paint AGEB polygons, so
  // showing both at once would just overdraw one with the other.
  readonly showAppreciationLayer = signal(false);
  // True while a one-shot appreciation fetch (including its zoom-retry loop) is in flight, so the
  // template can show a loading overlay over the map instead of leaving the toggle looking inert.
  readonly loadingAppreciation = signal(false);
  // The opt-in "mapa de color competitivo" layer — fetched once per click (not on every pan,
  // unlike showAgebLayer above) for whichever opportunity category is currently selected. See
  // loadCompetitorDensity.
  readonly loadingCompetitorDensity = signal(false);
  readonly competitorDensityActive = signal(false);
  // "Mapa de oportunidad" layer (Fase 1) — same one-shot, caller-triggered shape as
  // showAppreciationLayer (not auto-refetched on pan/zoom: each AGEB triggers a live DENUE call),
  // and mutually exclusive with it and showAgebLayer (see toggleOportunidadLayer) for the same
  // "both paint AGEB polygons over the same area" reason.
  readonly showOportunidadLayer = signal(false);
  readonly loadingOportunidad = signal(false);
  // "Vialidades principales y secundarias" layer — lines, not AGEB polygons, so unlike
  // showAppreciationLayer/showOportunidadLayer above it's additive: it can stay on at the same
  // time as any of those without visually conflicting. Same one-shot, caller-triggered shape
  // (hits Overpass directly), not auto-refetched on pan.
  readonly showRoadsLayer = signal(false);
  readonly loadingRoads = signal(false);
  // "Saturación de competencia" never closes because another panel menu opens, and POI checklist +
  // oportunidad stay open together too (explicit user requests). At most two sheets share the
  // bottom strip, 50/50 (see .map-sheet.split-left/.split-right): these say which side each takes.
  readonly poiSheetSplit = computed(() => this.showPoiChecklist() && (this.showOportunidadLayer() || this.showOpportunityChecklist()));
  readonly oportunidadSheetSplit = computed(() => this.showOportunidadLayer() && (this.showPoiChecklist() || this.showOpportunityChecklist()));
  readonly opportunitySheetCollapsed = signal(false);
  // Its own collapse state, separate from sheetCollapsed below — now that it can be open at the
  // same time as the POI checklist, sharing one signal meant dragging/collapsing either sheet
  // collapsed both of them (found in review 2026-12-08). Saturation has its own too (above); POI and the mobile listing
  // sheet, never open together, keep sharing sheetCollapsed.
  readonly oportunidadSheetCollapsed = signal(false);
  // The full business-type-criteria catalog (same source/order as the "Viable para" filter's own
  // dropdown, listing-list.component.ts) — not a hand-picked subset. Was hardcoded to 3 giros
  // (convenience_store/pharmacy/gas_station) in Fase 1; the user explicitly asked for every giro
  // once they saw how few options that was (2026-12-06).
  readonly selectedOportunidadGiro = signal<string>('convenience_store');
  // Admin only: deciding when a giro needs recomputing is theirs.
  readonly oportunidadComputedDate = computed(() =>
    this.auth.isAdmin()
      ? describeComputedDate(this.geomarketingService.oportunidadComputedDates()[this.selectedOportunidadGiro()])
      : null
  );
  // Only the giros GeomarketingService.availableOportunidadGiros() already has a region-wide
  // recompute for — see its own comment. Narrower than businessTypeOptions on purpose: a giro
  // without a recompute yet would silently fall back to the live, viewport-scoped percentile,
  // which isn't a distinction a visitor picking a radio button could be expected to know about.
  readonly oportunidadGiroOptions = computed(() => {
    const available = this.geomarketingService.availableOportunidadGiros();
    return this.businessTypeOptions().filter((option) => available.includes(option.key));
  });
  // Mobile-only counterpart to the desktop/wide-viewport anchored google.maps.InfoWindow a
  // listing marker click normally opens (openListingInfo) — see isMobileViewport's own comment
  // for why narrow phones get a .map-sheet instead. Holds the clicked listing itself (not just an
  // id) since ListingCardComponent takes the full object anyway and this avoids a lookup.
  readonly mobileListingSheet = signal<Listing | null>(null);
  readonly showSaveSearchForm = signal(false);
  readonly saveSearchName = signal('');

  // Natural-language search box ("Buscar con IA"), same inline-panel pattern as
  // showSaveSearchForm/saveSearchName above — see runAiSearch for the parse-and-apply flow.
  readonly showAiSearchForm = signal(false);
  readonly aiSearchQuery = signal('');
  readonly aiSearchLoading = signal(false);
  // Last successful parse's human-readable summary, shown next to the toggle so the visitor can
  // tell the query actually took effect — cleared whenever a new query is typed (see
  // setAiSearchQuery) so it never lingers once stale.
  readonly aiSearchInterpretation = signal<string | null>(null);

  // Mobile-only: which pane the map/list toggle currently shows (<=860px — see
  // map-view.component.css's own breakpoint). Unused above that width, where map and list
  // render side by side as before.
  readonly mobileView = signal<'map' | 'results'>('map');
  // Mobile-only: the full-screen filters page, reached from the compact search bar's "Filtros"
  // button. Desktop keeps the always-visible inline filter row instead.
  readonly mobileFiltersOpen = signal(false);

  // Drives the badge on the mobile "Filtros" button, same idea as Zillow's filter-count chip —
  // the main search text box doesn't count here, only the fields the filters page actually edits.
  readonly activeFilterCount = computed(() => {
    let count = 0;
    if (this.typeFilter() !== 'all') count++;
    if (this.propertyTypeFilter() !== 'all') count++;
    if (this.viabilityFilter() !== 'all') count++;
    if (this.cornerLotFilter() !== 'all') count++;
    if (this.vialidadFilter() !== 'all') count++;
    if (this.fundingFilter() !== 'all') count++;
    if (this.minPrice() !== null) count++;
    if (this.maxPrice() !== null) count++;
    if (this.minBeds() !== 'any') count++;
    if (this.minBaths() !== 'any') count++;
    if (this.companyFilter().trim()) count++;
    if (this.municipalityFilter()) count++;
    return count;
  });

  // The server's answer for the area on screen and the current filters — see watchAreaListings.
  private readonly areaListings = signal<Listing[]>([]);
  private readonly areaTotal = signal(0);
  private readonly areaError = signal(false);
  // What the last successful request covered; a move that stays inside it needs no new request.
  private lastFetch?: { key: string; bounds?: ListingFilters['bounds']; complete: boolean };
  // True when the area holds more listings than one request returns.
  readonly truncated = computed(() => this.areaTotal() > this.areaListings().length);
  readonly shownCount = computed(() => this.areaListings().length);
  readonly totalInArea = this.areaTotal.asReadonly();

  private readonly effectiveListings = computed(() => {
    const live = this.areaListings();
    return live.length === 0 && this.areaError() ? this.listingService.cachedListings() : live;
  });

  // A drawn shape replaces the viewport, same as in visibleListings. A selected municipality only
  // narrows it, so that zooming in still reaches listings beyond the request's cap. Exact outlines
  // are applied client-side; the server only gets boxes.
  private readonly queryBounds = computed<ListingFilters['bounds']>(() => {
    const viewport = this.mapBounds();
    const freehand = this.freehandShape();
    if (freehand) return toQueryBounds(enclosingBounds(freehand));

    const municipality = this.municipalityPolygon();
    const visible = viewport ? toQueryBounds(viewport) : undefined;
    if (!municipality) return visible;
    const box = toQueryBounds(enclosingBounds(municipality));
    if (!box || !visible) return box ?? visible;
    const overlap = {
      swLat: Math.max(box.swLat, visible.swLat),
      swLng: Math.max(box.swLng, visible.swLng),
      neLat: Math.min(box.neLat, visible.neLat),
      neLng: Math.min(box.neLng, visible.neLng)
    };
    // Panned away from the municipality: ask for the municipality itself.
    return overlap.swLat < overlap.neLat && overlap.swLng < overlap.neLng ? overlap : box;
  });

  private readonly areaQuery = computed(() => {
    const type = this.typeFilter();
    const propertyType = this.propertyTypeFilter();
    const viability = this.viabilityFilter();
    const cornerLot = this.cornerLotFilter();
    const vialidad = this.vialidadFilter();
    const funding = this.fundingFilter();
    const minBeds = this.minBeds();
    const minBaths = this.minBaths();
    const filters: ListingFilters = {
      listingType: type === 'all' ? undefined : type,
      propertyType: propertyType === 'all' ? undefined : propertyType,
      viableForBusinessType: viability === 'all' ? undefined : viability,
      cornerLot: cornerLot === 'all' ? undefined : cornerLot === 'corner',
      vialidadType: vialidad === 'all' ? undefined : vialidad,
      funding: funding === 'all' ? undefined : funding,
      minPrice: this.minPrice() ?? undefined,
      maxPrice: this.maxPrice() ?? undefined,
      minBedrooms: minBeds === 'any' ? undefined : minBeds,
      minBathrooms: minBaths === 'any' ? undefined : minBaths,
      company: this.companyFilter().trim() || undefined
    };
    return { filters, bounds: this.queryBounds(), ready: this.mapBounds() !== null || this.mapFailed() };
  });

  // The free-text search box (map-search) never removes a listing from the viewport/list — it
  // only drives searchMatchIds below, which the list/markers use to highlight a match. Only the
  // "real" filters (type, price, beds, company, municipality dropdown) actually exclude listings
  // here; see searchMatchIds for the text-match logic that used to live in this filter too.
  readonly filteredListings = computed(() => {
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
    const company = this.companyFilter().trim().toLowerCase();
    const polygon = this.municipalityPolygon();

    return this.effectiveListings().filter((listing) => {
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
      const matchesCompany = !company || (listing.ownerCompany?.toLowerCase().includes(company) ?? false);
      const matchesMunicipality =
        !polygon ||
        (listing.lat != null &&
          listing.lng != null &&
          google.maps.geometry.poly.containsLocation(new google.maps.LatLng(listing.lat, listing.lng), polygon));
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
        matchesCompany &&
        matchesMunicipality
      );
    });
  });

  // IDs of listings (among filteredListings, i.e. still respecting the real filters above) whose
  // title/address matches the typed search text, or that fall inside the municipality polygon an
  // exact municipality-name search resolved (see syncSearchMunicipality) — the same condition
  // this.search() used to filter by directly. Empty (not "everything matches") when the box is
  // empty, so the list/map template can tell "no search active" apart from "search active," apart
  // from "nothing matches" in map-view.component.html/renderListingMarkers.
  readonly searchMatchIds = computed<ReadonlySet<string>>(() => {
    const term = this.search().trim().toLowerCase();
    if (!term) return EMPTY_ID_SET;

    const searchShape = this.searchMunicipalityPolygon();
    const ids = new Set<string>();
    for (const listing of this.filteredListings()) {
      const matches =
        listing.title.toLowerCase().includes(term) ||
        listing.address.toLowerCase().includes(term) ||
        (searchShape != null &&
          listing.lat != null &&
          listing.lng != null &&
          google.maps.geometry.poly.containsLocation(new google.maps.LatLng(listing.lat, listing.lng), searchShape));
      if (matches) ids.add(listing.id);
    }
    return ids;
  });

  private readonly mapBounds = signal<google.maps.LatLngBounds | null>(null);

  // Only listings whose marker is currently visible in the map's viewport — mirrors the
  // filtered set further by pan/zoom, the same way Zillow's results list follows the map. When a
  // freehand shape has been drawn, it takes over entirely in place of the rectangular viewport —
  // the visitor drew that shape specifically to define "the area I care about," so a listing just
  // outside it shouldn't reappear just because it's still inside the map's bounding box.
  readonly visibleListings = computed(() => {
    const bounds = this.mapBounds();
    const shape = this.freehandShape();

    return this.filteredListings().filter((listing) => {
      if (listing.lat == null || listing.lng == null) return false;
      if (shape) return google.maps.geometry.poly.containsLocation(new google.maps.LatLng(listing.lat, listing.lng), shape);
      if (!bounds) return true; // map hasn't reported its viewport yet
      return bounds.contains({ lat: listing.lat, lng: listing.lng });
    });
  });

  private map?: google.maps.Map;
  private marker?: google.maps.Marker;
  private myLocationMarker?: google.maps.Marker;
  // Dropped by searchAddress() when the search box resolves to a plain address/coordinate with
  // no listing of its own to show a marker already — cleared the moment the search term changes
  // again (see onSearchChange) so it never lingers once the visitor moves on to a new query.
  private searchResultMarker?: google.maps.Marker;
  private opportunityCircle?: google.maps.Circle;
  private opportunityMarker?: google.maps.Marker;
  // The actual competitors counted inside the circle (see loadOpportunityCompetitorMarkers) —
  // separate from opportunityMarker above, which only marks the clicked center point, not a
  // real business.
  private opportunityCompetitorMarkers: google.maps.Marker[] = [];
  private agebDataLayer?: google.maps.Data;
  private competitorDensityLayer?: google.maps.Data;
  private appreciationDataLayer?: google.maps.Data;
  // Freehand drawing is hand-rolled from the map's own mousedown/mousemove/mouseup events rather
  // than the Maps JS API's old Drawing library — that library (google.maps.drawing.DrawingManager)
  // was removed from the API as of version 3.65 (its type is still shipped, but empty/deprecated;
  // confirmed via node_modules/@types/google.maps — there is no functioning replacement to swap
  // in, so this page implements the same "trace a shape, see what falls inside it" idea directly).
  private readonly freehandListeners: google.maps.MapsEventListener[] = [];
  private freehandDrawing = false;
  private freehandPath: google.maps.LatLng[] = [];
  private freehandPolyline?: google.maps.Polyline;
  // Guards against a slow response overwriting fresher AGEBs after another pan/zoom or an
  // uncheck — same shape as poiRequestIds, one counter since only one AGEB fetch is ever in
  // flight (unlike POI's one-counter-per-category).
  private agebRequestId = 0;
  private appreciationRequestId = 0;
  // Reset to 0 each time the layer is turned on (see toggleAppreciationLayer) — caps the
  // auto-zoom-and-retry loop in loadAppreciationForCurrentBounds's 400 handler.
  private appreciationZoomRetries = 0;
  private static readonly MaxAppreciationZoomRetries = 6;
  private oportunidadDataLayer?: google.maps.Data;
  private oportunidadRequestId = 0;
  private oportunidadZoomRetries = 0;
  private static readonly MaxOportunidadZoomRetries = 6;
  private roadsDataLayer?: google.maps.Data;
  private roadsRequestId = 0;
  private roadsZoomRetries = 0;
  private static readonly MaxRoadsZoomRetries = 6;
  // Separate from roadsZoomRetries above — this one's for a 502 (all 3 free Overpass mirrors
  // failed/rate-limited, same already-known fragility as the viability report's own road lookup),
  // not for "viewport too wide". A short backoff instead of an immediate retry: the mirrors are
  // most often failing from being overloaded, so hammering them again right away just adds to it.
  private roadsFetchRetries = 0;
  private static readonly MaxRoadsFetchRetries = 2;
  private static readonly RoadsFetchRetryDelayMs = 2000;
  // Same auto-zoom-and-retry idea, for loadCompetitorDensity's own "too many zones" 400 — reset
  // to 0 only on a fresh (checkbox-triggered) call, not on the retries themselves.
  private competitorDensityZoomRetries = 0;
  private static readonly MaxCompetitorDensityZoomRetries = 6;
  // Same stale-response guard as appreciationRequestId above, for the same reason: switching
  // opportunity category re-fetches this layer automatically (see selectOpportunityCategory),
  // so a slow response for an earlier category must not overwrite a newer one's render.
  private competitorDensityRequestToken = 0;
  // Bumped by every code path that opens the shared infoWindow (a listing/POI marker click, or
  // this feature's own search) — an async opportunity search checks it against the value it
  // captured when the search started, so a slow response can't steal focus back from a listing
  // or POI popup the user has since opened while it was in flight.
  private infoWindowGeneration = 0;
  // True only while the shared infoWindow is currently showing this feature's own content —
  // read by clearOpportunityOverlay so toggling the mode off doesn't close a listing/POI popup
  // that has since taken the window over.
  private infoWindowShowsOpportunity = false;
  // Set from a /listings/{id} "view on map" link's listingId query param — opened the first time
  // its marker exists in listingMarkers (renderListingMarkers runs async relative to the map's
  // own init), then cleared so a later marker re-render doesn't keep stealing focus back to it.
  private pendingFocusListingId: string | null = null;
  // Set from oportunidad-prospeccion's "ver en mapa" link's oportunidadGiro query param — opened
  // on the map's first 'idle' (bounds guaranteed ready by then, unlike right after construction,
  // see the idle listener in buildMap), then cleared the same way pendingFocusListingId is.
  private pendingOportunidadGiro: string | null = null;
  private readonly listingMarkers = new Map<string, google.maps.Marker>();
  private readonly markerSources = new WeakMap<google.maps.Marker, { listing: Listing; isMine: boolean }>();
  private readonly fraccionamientoMarkers = new Map<string, google.maps.Marker>();
  // Fetched once per map load regardless of showFraccionamientos (cheap, admin-curated list) so
  // toggling the layer on later just re-renders from this cache instead of re-fetching.
  private fraccionamientoItems: FraccionamientoPublicListItem[] = [];
  private fraccionamientosLoaded = false;
  private readonly brokerageMarkers = new Map<number, google.maps.Marker>();
  private readonly infrastructureProjectMarkers = new Map<string, google.maps.Marker>();
  // One clusterer per marker type (listings + fraccionamientos + brokerages + infrastructure
  // projects + one per POI category) so a cluster icon never mixes categories together, keeping
  // each type's color meaningful when markers group up.
  private listingClusterer?: MarkerClusterer;
  private fraccionamientoClusterer?: MarkerClusterer;
  private brokerageClusterer?: MarkerClusterer;
  private infrastructureProjectClusterer?: MarkerClusterer;
  private readonly poiClusterers = new Map<PoiCategoryKey, MarkerClusterer>();
  private readonly poiRequestIds = new Map<PoiCategoryKey, number>();
  private infoWindow?: google.maps.InfoWindow;

  // This page is prerendered (app.routes.server.ts's catch-all), where there's no real
  // navigator/localStorage — every connectivity/cache access below is gated on this, same
  // reasoning as every afterNextRender-guarded browser API elsewhere in the app.
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly handleOnline = () => this.isOffline.set(false);
  private readonly handleOffline = () => this.isOffline.set(true);

  constructor(
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly zone: NgZone,
    private readonly listingService: ListingService,
    private readonly translation: TranslationService,
    private readonly notification: NotificationService,
    protected readonly auth: AuthService,
    protected readonly favorites: FavoritesService,
    protected readonly comparison: ComparisonService,
    private readonly brokerageService: BrokerageService,
    private readonly savedSearchService: SavedSearchService,
    private readonly geomarketingService: GeomarketingService,
    private readonly fraccionamientoService: FraccionamientoService,
    private readonly infrastructureProjectService: InfrastructureProjectService,
    businessTypeCriteriaService: BusinessTypeCriteriaService,
    seo: SeoService
  ) {
    this.businessTypeOptions = businessTypeCriteriaService.options;
    this.businessTypeCriteria = businessTypeCriteriaService.options;
    seo.set({
      title: 'Mapa de propiedades',
      description: 'Explora propiedades en venta y renta en un mapa interactivo, filtra por zona, precio y tipo.',
      path: this.translation.path('map'),
      hreflang: this.translation.hreflangPaths('map')
    });

    this.watchAreaListings();

    // Re-render markers whenever the filtered listings, the logged-in user, or the search-match
    // set change (so "my listings" stay correctly highlighted, a typed search dims non-matches,
    // and the map mirrors the list), without a full reload.
    effect(() => {
      this.filteredListings();
      this.auth.currentUser();
      this.searchMatchIds();
      if (this.map) {
        this.renderListingMarkers();
      }
    });

    this.brokerageService.search().subscribe((names) => this.brokerages.set(names));
    this.municipalities = this.geomarketingService.municipalities;

    // ?action=addBrokerage — the shortcut from /inmobiliarias's admin-only "Agregar inmobiliaria"
    // button, so an admin lands here with the pin tool already armed instead of having to find
    // the toolbar icon themselves. Checked against the role directly (not a route guard) since
    // arriving without the param, or as a non-admin, should just open the map normally rather
    // than redirect/error — this is a convenience shortcut, not a protected route.
    if (this.route.snapshot.queryParamMap.get('action') === 'addBrokerage' && this.auth.isAdmin()) {
      this.toggleAddBrokerageMode();
    }

    this.pendingOportunidadGiro = this.route.snapshot.queryParamMap.get('oportunidadGiro');

    if (this.isBrowser) {
      this.isOffline.set(!navigator.onLine);
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      this.checkSlowConnection();
    }

    // oportunidadGiroOptions() starts empty until two independent HTTP calls resolve
    // (businessTypeOptions / availableOportunidadGiros) — if the layer gets opened in that
    // window, toggleOportunidadLayer's own one-time check runs before either has data. This
    // effect re-corrects the selection (and refetches if the layer is already open) the moment
    // the real list arrives, instead of leaving the picker on an unavailable default forever.
    effect(() => {
      const available = this.oportunidadGiroOptions();
      if (!available.length || available.some((option) => option.key === this.selectedOportunidadGiro())) return;
      this.selectedOportunidadGiro.set(available[0].key);
      if (this.showOportunidadLayer()) this.loadOportunidadForCurrentBounds();
    });
  }

  private watchAreaListings(): void {
    toObservable(this.areaQuery)
      .pipe(
        filter((query) => query.ready),
        debounceTime(300),
        filter((query) => !this.coveredByLastFetch(query)),
        tap(() => (this.lastFetch = undefined)),
        switchMap((query) =>
          this.listingService.search({ ...query.filters, bounds: query.bounds }, 1, MAP_PAGE_SIZE).pipe(
            map((result) => ({ query, result })),
            catchError(() => of({ query, result: null }))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(({ query, result }) => {
        this.areaError.set(result === null);
        if (!result) return;
        this.lastFetch = {
          key: JSON.stringify(query.filters),
          bounds: query.bounds,
          complete: result.totalCount <= result.items.length
        };
        this.areaTotal.set(result.totalCount);
        this.setAreaListings(result.items);
      });
  }

  private coveredByLastFetch(query: { filters: ListingFilters; bounds?: ListingFilters['bounds'] }): boolean {
    const last = this.lastFetch;
    if (!last?.complete || last.key !== JSON.stringify(query.filters)) return false;
    const outer = last.bounds;
    const inner = query.bounds;
    if (!outer) return !inner;
    return (
      !!inner &&
      inner.swLat >= outer.swLat &&
      inner.swLng >= outer.swLng &&
      inner.neLat <= outer.neLat &&
      inner.neLng <= outer.neLng
    );
  }

  // Keeps the same object for an unchanged listing, so renderListingMarkers can leave its marker
  // (and any info window anchored to it) alone when a pan brings back the same results.
  private setAreaListings(items: Listing[]): void {
    const current = this.areaListings();
    const byId = new Map(current.map((l) => [l.id, l]));
    const next = items.map((item) => {
      const old = byId.get(item.id);
      return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
    });
    if (next.length !== current.length || next.some((item, i) => item !== current[i])) {
      this.areaListings.set(next);
    }
  }

  ngAfterViewInit(): void {
    // Not while prerendering: the script can't load there, and the "couldn't load Google Maps"
    // message ended up in the served HTML, covering the map until the app became stable.
    if (this.isBrowser) this.waitForGoogleMaps();
  }

  // Network Information API (Chrome/Android; unsupported in Safari/Firefox, where `connection`
  // is simply undefined and this silently no-ops) — a one-time heads-up, not a persistent
  // banner, since "slow" here is a snapshot at load time, not something this page keeps
  // re-measuring.
  private checkSlowConnection(): void {
    const connection = (navigator as { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
    if (!connection) return;
    if (connection.saveData || connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g') {
      this.notification.info('map.slowConnection');
    }
  }

  // Guards the loadGoogleMaps().then() below: if the visitor navigates away from /map before the
  // (possibly slow) script finishes loading, this component is destroyed but the Promise still
  // resolves later — without this flag, that stale callback would call initMap() on a torn-down
  // instance (building a real google.maps.Map bound to an already-detached DOM node, left running
  // with no way to ever get garbage-collected). The old setInterval-based poll this replaced had
  // the same hazard and guarded it the same way, via ngOnDestroy clearing its interval handle.
  private destroyed = false;

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.isBrowser) {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
    this.detachFreehandListeners();
  }

  // Delegates to the same shared loader every other map-using page already awaits
  // (listing-detail, viability-report-page, agency-create, listing-form) instead of hand-rolling
  // a setInterval poll with its own fixed timeout — that poll previously declared `hasError =
  // true` (and gave up for good, never retrying) whenever the script happened to take longer
  // than its hardcoded 10s window, which real-world network variance hits intermittently. A
  // Promise that resolves on the script's own 'load' event has no such arbitrary ceiling: it
  // waits exactly as long as the script genuinely takes, and only errors if the script itself
  // fails to load (see load-google-maps.ts's onerror).
  private waitForGoogleMaps(): void {
    // Deferred a tick even on the already-loaded path (e.g. navigating back to /map with the
    // script already cached): calling initMap synchronously here runs it inside the same
    // change-detection pass as ngAfterViewInit itself, and initMap eventually sets `mapReady` —
    // a value that pass already rendered — which trips Angular's dev-mode
    // ExpressionChangedAfterItHasBeenCheckedError (NG0100).
    loadGoogleMaps()
      .then(() => {
        if (this.destroyed) return;
        setTimeout(() => {
          if (!this.destroyed) this.initMap();
        });
      })
      .catch(() => {
        if (!this.destroyed) {
          this.hasError = true;
          this.mapFailed.set(true);
        }
      });
  }

  // A /listings/{id} "view on map" link takes priority over the "most recent listing" default
  // below — the visitor came here to see THIS property, not whatever's newest. lat/lng travel as
  // their own query params (not just listingId) so centering never has to wait on this.listings()
  // having loaded that listing yet; listingId alone is used afterward, once markers render, to
  // open its info window (see renderListingMarkers).
  private resolveQueryParamCenter(): google.maps.LatLngLiteral | null {
    const params = this.route.snapshot.queryParamMap;
    const latParam = params.get('lat');
    const lngParam = params.get('lng');
    // Number(null) is 0, not NaN — without the null checks below, plain /map (no query params
    // at all) would silently resolve to {lat:0, lng:0} instead of falling through to the
    // "most recent listing" default.
    if (latParam == null || lngParam == null) return null;

    const lat = Number(latParam);
    const lng = Number(lngParam);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    this.pendingFocusListingId = params.get('listingId');
    return { lat, lng };
  }

  // The most recently added listing is what a visitor almost always actually wants to see first
  // (geolocation previously drove this instead, but that's "where the visitor happens to be,"
  // not "what's new" — the two rarely match for this kind of browsing). Resolves to
  // DEFAULT_CENTER when the fetch fails or there are no listings yet, so a slow/broken request
  // here can never block the map from opening.
  private async resolveInitialCenter(): Promise<google.maps.LatLngLiteral> {
    const queryParamCenter = this.resolveQueryParamCenter();
    if (queryParamCenter) return queryParamCenter;

    try {
      const latest = await firstValueFrom(this.listingService.fetchLatest().pipe(timeout(INITIAL_CENTER_TIMEOUT_MS)));
      if (latest?.lat != null && latest?.lng != null) {
        return { lat: latest.lat, lng: latest.lng };
      }
    } catch {
      // Falls through to DEFAULT_CENTER below.
    }
    return DEFAULT_CENTER;
  }

  private initMap(): void {
    this.resolveInitialCenter().then((center) => {
      this.zone.run(() => {
        this.buildMap(center);
        this.mapReady = true;
      });
    });
  }

  // Shared by the initial load and the late-geolocation/recenter-button paths so "my location"
  // is always drawn the same way instead of three slightly different inline copies of it.
  private placeMyLocationMarker(location: google.maps.LatLngLiteral): void {
    if (this.myLocationMarker) {
      this.myLocationMarker.setPosition(location);
      // Title isn't reactive like the template — refresh it too, in case the user switched
      // language since the marker was first created.
      this.myLocationMarker.setTitle(this.translation.t('map.myLocation'));
    } else {
      this.myLocationMarker = new google.maps.Marker({
        position: location,
        map: this.map,
        title: this.translation.t('map.myLocation'),
        // A plain blue dot (Google's own "current location" convention) instead of a pin icon —
        // reads as "you are here" without competing with the add-property flow's own marker,
        // which uses the map's normal default pin.
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#4285F4',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2
        },
        zIndex: Number(google.maps.Marker.MAX_ZINDEX) + 1
      });
    }
  }

  private buildMap(center: google.maps.LatLngLiteral): void {
    this.map = new google.maps.Map(this.mapContainer.nativeElement, {
      center,
      zoom: DEFAULT_ZOOM,
      mapTypeControl: false,
      streetViewControl: true,
      streetViewControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
      // Left disabled, not re-enabled after removing our own expand button — the real Fullscreen
      // API (and Google's native control, which relies on it) can silently no-op when this page
      // is viewed inside an embedding context with a restrictive permissions policy (confirmed:
      // requestFullscreen() throws there even though document.fullscreenEnabled reports true).
      fullscreenControl: false
    });
    this.infoWindow = new google.maps.InfoWindow();

    // Joins Google's own zoom control in the same corner — pushing into the controls array
    // (rather than absolutely positioning our own button against pixel guesses about where
    // Google's native UI happens to sit) stacks it correctly above zoom regardless of Maps JS
    // version/theme, and matches the look of a native "my location" control.
    this.map.controls[google.maps.ControlPosition.RIGHT_BOTTOM].push(this.locateBtnEl.nativeElement);

    // The pegman opens Street View in the same panorama Google attaches to this map (not a
    // separate view) — listening for its own visible_changed is how the toolbar knows to hide
    // itself, rather than trying to infer "in street view" from the pegman control's own state.
    const streetView = this.map.getStreetView();
    streetView.addListener('visible_changed', () => {
      this.zone.run(() => this.streetViewActive.set(streetView.getVisible()));
    });

    this.listingClusterer = new MarkerClusterer({
      map: this.map,
      algorithmOptions: CLUSTER_ALGORITHM_OPTIONS,
      renderer: createClusterRenderer('#000000')
    });

    this.map.addListener('click', (event: google.maps.MapMouseEvent) => {
      // The info-window's own close button is hidden (see .gm-ui-hover-effect in styles.css),
      // so clicking anywhere else on the map is the only way left to dismiss it. Same for the
      // mobile listing sheet — it has its own close button too, but the map itself should still
      // dismiss it, matching every other picker panel on this page.
      this.infoWindow?.close();
      this.closeMobileListingSheet();

      if (!event.latLng || this.freehandMode) return;
      if (this.addMode || this.addBrokerageMode) {
        this.zone.run(() => this.placeMarker(event.latLng!));
      } else if (this.opportunityMode) {
        this.zone.run(() => this.analyzeOpportunity(event.latLng!));
      }
    });

    // Fires after every pan/zoom settles (and once on initial load) — keeps the results
    // list scoped to whatever's actually visible on the map right now.
    this.map.addListener('idle', () => {
      this.zone.run(() => {
        this.mapBounds.set(this.map!.getBounds() ?? null);
        if (this.pendingOportunidadGiro) {
          const giro = this.pendingOportunidadGiro;
          this.pendingOportunidadGiro = null;
          this.selectedOportunidadGiro.set(giro);
          this.toggleOportunidadLayer(true);
        }
        // Unlike POI markers (a billed Places API call, deliberately searched once per check —
        // see togglePoiCategory), AGEBs are our own indexed Postgres query, cheap enough to
        // refetch on every pan/zoom so the layer actually follows the viewport.
        if (this.showAgebLayer()) this.loadAgebsForCurrentBounds();
        // Appreciation potential does NOT auto-refetch on pan/zoom like the AGEB layer above —
        // unlike that one, each AGEB here can trigger up to 2 live Overpass HTTP calls
        // (AppreciationPotentialService's connectivity signal), so an automatic on-pan layer
        // would repeat that fan-out on every tick of normal map exploration. Same one-shot,
        // caller-triggered shape as loadCompetitorDensity below instead — see
        // toggleAppreciationLayer.
      });
    });

    this.renderListingMarkers();
    this.loadFraccionamientos();
    this.loadBrokerages();
    this.loadInfrastructureProjects();
  }

  // Fetched once per map load, same reasoning as loadBrokerages — admin-curated and small, so
  // every announced project should show regardless of the current viewport.
  private loadInfrastructureProjects(): void {
    this.infrastructureProjectService.listPublished().subscribe({
      next: (items) => this.zone.run(() => this.renderInfrastructureProjectMarkers(items)),
      // Silent failure, same reasoning as loadFraccionamientos/loadBrokerages — an extra layer on
      // top of the map's core purpose, not something that should surface a toast over the page.
      error: () => {}
    });
  }

  private renderInfrastructureProjectMarkers(items: InfrastructureProjectPublic[]): void {
    this.infrastructureProjectClusterer?.clearMarkers();
    this.infrastructureProjectMarkers.clear();

    const markers = items.map((project) => {
      const marker = new google.maps.Marker({
        position: { lat: project.latitude, lng: project.longitude },
        title: project.name,
        icon: infrastructureProjectIcon(project)
      });

      marker.addListener('click', () => {
        this.zone.run(() => this.handleMarkerClick(marker.getPosition(), () => this.openInfrastructureProjectInfo(project, marker)));
      });

      this.infrastructureProjectMarkers.set(project.id, marker);
      return marker;
    });

    if (!this.infrastructureProjectClusterer) {
      this.infrastructureProjectClusterer = new MarkerClusterer({
        map: this.map,
        algorithmOptions: CLUSTER_ALGORITHM_OPTIONS,
        renderer: createClusterRenderer(INFRASTRUCTURE_PROJECT_CLUSTER_COLOR)
      });
    }
    this.infrastructureProjectClusterer.addMarkers(markers);
  }

  private openInfrastructureProjectInfo(project: InfrastructureProjectPublic, marker: google.maps.Marker): void {
    if (!this.infoWindow) return;
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;

    const container = document.createElement('div');
    container.className = 'map-info-card';

    const body = document.createElement('div');
    body.className = 'map-info-body';

    const titleEl = document.createElement('p');
    titleEl.className = 'map-info-title';
    titleEl.textContent = project.name;
    body.appendChild(titleEl);

    const metaEl = document.createElement('p');
    metaEl.className = 'map-info-address';
    const typeLabel = INFRASTRUCTURE_PROJECT_TYPE_LABELS[project.type] ?? project.type;
    const statusLabel = INFRASTRUCTURE_PROJECT_STATUS_LABELS[project.status];
    metaEl.textContent = `${typeLabel} · ${statusLabel}`;
    body.appendChild(metaEl);

    if (project.description) {
      const descEl = document.createElement('p');
      descEl.className = 'map-info-address';
      descEl.textContent = project.description;
      body.appendChild(descEl);
    }

    if (project.sourceUrl) {
      const linkEl = document.createElement('a');
      linkEl.className = 'map-info-address';
      linkEl.href = project.sourceUrl;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.textContent = 'Ver fuente';
      body.appendChild(linkEl);
    }

    container.appendChild(body);

    this.infoWindow.setContent(container);
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  // Fetched once per map load (not bounds-driven like listings) and rendered as their own
  // clustered layer — a visitor should see every published development regardless of the
  // current viewport, same as they'd see it from the /fraccionamientos list page.
  private loadFraccionamientos(): void {
    this.fraccionamientoService.listPublished({ pageSize: FRACCIONAMIENTOS_MAP_PAGE_SIZE }).subscribe({
      next: (result) =>
        this.zone.run(() => {
          this.fraccionamientoItems = result.items;
          this.fraccionamientosLoaded = true;
          if (this.showFraccionamientos()) this.renderFraccionamientoMarkers(result.items);
        }),
      // Silent failure: the map's core purpose (browsing listings) still works without this
      // layer, so a fraccionamientos-fetch error shouldn't surface a toast over the whole page.
      error: () => {}
    });
  }

  // Toolbar toggle (off by default — see showFraccionamientos) — re-renders from the cache above
  // instead of re-fetching when turning the layer back on.
  toggleFraccionamientos(): void {
    this.showFraccionamientos.update((visible) => !visible);
    if (this.showFraccionamientos()) {
      this.renderFraccionamientoMarkers(this.fraccionamientoItems);
      const bounds = this.map?.getBounds();
      // Not before the list arrives (or if it failed): "none here" would be a guess.
      if (this.fraccionamientosLoaded && bounds && !this.fraccionamientoItems.some((f) => bounds.contains({ lat: f.latitude, lng: f.longitude }))) {
        this.notification.info('map.noFraccionamientosHere');
      }
    } else {
      this.fraccionamientoClusterer?.clearMarkers();
      this.fraccionamientoMarkers.clear();
    }
  }

  private renderFraccionamientoMarkers(items: FraccionamientoPublicListItem[]): void {
    this.fraccionamientoClusterer?.clearMarkers();
    this.fraccionamientoMarkers.clear();

    const markers = items.map((frac) => {
      const marker = new google.maps.Marker({
        position: { lat: frac.latitude, lng: frac.longitude },
        title: frac.name,
        icon: FRACCIONAMIENTO_ICON
      });

      marker.addListener('click', () => {
        this.zone.run(() => this.handleMarkerClick(marker.getPosition(), () => this.openFraccionamientoInfo(frac, marker)));
      });

      this.fraccionamientoMarkers.set(frac.id, marker);
      return marker;
    });

    if (!this.fraccionamientoClusterer) {
      this.fraccionamientoClusterer = new MarkerClusterer({
        map: this.map,
        algorithmOptions: CLUSTER_ALGORITHM_OPTIONS,
        renderer: createClusterRenderer(FRACCIONAMIENTO_CLUSTER_COLOR)
      });
    }
    this.fraccionamientoClusterer.addMarkers(markers);
  }

  // Fetched once per map load, same reasoning as loadFraccionamientos — every admin-pinned
  // brokerage should show regardless of viewport, and the row count is small (admin-curated, not
  // every brokerage in the directory).
  private loadBrokerages(): void {
    this.brokerageService.listForMap().subscribe({
      next: (items) => this.zone.run(() => this.renderBrokerageMarkers(items)),
      // Silent failure, same reasoning as loadFraccionamientos — this is an extra layer on top
      // of the map's core purpose, not something that should surface a toast over the whole page.
      error: () => {}
    });
  }

  private renderBrokerageMarkers(items: AgencyMapItem[]): void {
    this.brokerageClusterer?.clearMarkers();
    this.brokerageMarkers.clear();

    const markers = items.map((agency) => {
      const marker = new google.maps.Marker({
        position: { lat: agency.latitude, lng: agency.longitude },
        title: agency.name,
        icon: BROKERAGE_ICON
      });

      marker.addListener('click', () => {
        this.zone.run(() => this.handleMarkerClick(marker.getPosition(), () => this.openBrokerageInfo(agency, marker)));
      });

      this.brokerageMarkers.set(agency.id, marker);
      return marker;
    });

    if (!this.brokerageClusterer) {
      this.brokerageClusterer = new MarkerClusterer({
        map: this.map,
        algorithmOptions: CLUSTER_ALGORITHM_OPTIONS,
        renderer: createClusterRenderer(BROKERAGE_CLUSTER_COLOR)
      });
    }
    this.brokerageClusterer.addMarkers(markers);
  }

  private openBrokerageInfo(agency: AgencyMapItem, marker: google.maps.Marker): void {
    if (!this.infoWindow) return;
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;

    const navigate = (event: Event) => {
      event.preventDefault();
      this.zone.run(() => this.router.navigateByUrl(this.translation.path('agencies', toSlug(agency.name))));
    };

    const container = document.createElement('div');
    container.className = 'map-info-card';

    if (agency.logoUrl) {
      const media = document.createElement('div');
      media.className = 'map-info-media';
      media.style.cursor = 'pointer';
      media.addEventListener('click', navigate);

      const img = document.createElement('img');
      img.src = agency.logoUrl;
      img.alt = agency.name;
      media.appendChild(img);

      container.appendChild(media);
    }

    const body = document.createElement('div');
    body.className = 'map-info-body';

    const titleEl = document.createElement('p');
    titleEl.className = 'map-info-title';
    titleEl.textContent = agency.name;
    titleEl.style.cursor = 'pointer';
    titleEl.addEventListener('click', navigate);
    body.appendChild(titleEl);

    container.appendChild(body);

    this.infoWindow.setContent(container);
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  private openFraccionamientoInfo(frac: FraccionamientoPublicListItem, marker: google.maps.Marker): void {
    if (!this.infoWindow) return;
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;

    const navigate = (event: Event) => {
      event.preventDefault();
      this.zone.run(() => this.router.navigateByUrl(this.translation.path('developments', frac.id)));
    };

    const container = document.createElement('div');
    container.className = 'map-info-card';

    if (frac.masterPlanImageUrl) {
      const media = document.createElement('div');
      media.className = 'map-info-media';
      media.style.cursor = 'pointer';
      media.addEventListener('click', navigate);

      const img = document.createElement('img');
      img.src = frac.masterPlanImageUrl;
      img.alt = frac.name;
      media.appendChild(img);

      if (frac.stage) {
        const badge = document.createElement('span');
        badge.className = 'map-info-badge';
        badge.textContent = frac.stage;
        media.appendChild(badge);
      }

      container.appendChild(media);
    }

    const body = document.createElement('div');
    body.className = 'map-info-body';

    const titleEl = document.createElement('p');
    titleEl.className = 'map-info-title';
    titleEl.textContent = frac.name;
    titleEl.style.cursor = 'pointer';
    titleEl.addEventListener('click', navigate);
    body.appendChild(titleEl);

    if (frac.developerName) {
      const developerEl = document.createElement('p');
      developerEl.className = 'map-info-address';
      developerEl.textContent = frac.developerName;
      body.appendChild(developerEl);
    }

    const locationEl = document.createElement('p');
    locationEl.className = 'map-info-address';
    locationEl.textContent = !frac.masterPlanImageUrl && frac.stage ? `${frac.city}, ${frac.state} · ${frac.stage}` : `${frac.city}, ${frac.state}`;
    body.appendChild(locationEl);

    container.appendChild(body);

    this.infoWindow.setContent(container);
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  // Cached per currency (there are only ever a couple in play — MXN/USD) so renderListingMarkers
  // isn't constructing a fresh Intl.NumberFormat for every single marker on every re-render.
  private readonly compactPriceFormatters = new Map<string, Intl.NumberFormat>();

  // The short price text a marker's pill shows — "$1.2M", "MX$615K" — via Intl's own compact
  // notation rather than hand-rolling K/M suffix math. minimumFractionDigits: 0 drops the
  // otherwise-always-present ".0" compact notation adds for round values (e.g. plain "615K", not
  // "615.0K"); maximumFractionDigits: 1 keeps non-round values to one decimal ("$1.2M").
  private formatMarkerPrice(listing: Listing): string {
    if (listing.priceOnRequest || listing.price <= 0) return this.translation.t('listing.priceOnRequest');

    let formatter = this.compactPriceFormatters.get(listing.currency);
    if (!formatter) {
      formatter = new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: listing.currency,
        notation: 'compact',
        minimumFractionDigits: 0,
        maximumFractionDigits: 1
      });
      this.compactPriceFormatters.set(listing.currency, formatter);
    }
    return formatter.format(listing.price);
  }

  private renderListingMarkers(): void {
    // Only markers whose listing changed are replaced. The one being relocated is never touched:
    // a new marker would snap back to the saved position and "Guardar" would re-save that.
    const editingId = this.editingLocationListingId();

    const listings = this.filteredListings().filter((listing) => listing.lat != null && listing.lng != null);
    const currentUserId = this.auth.currentUser()?.id;
    const markers: google.maps.Marker[] = [];
    // A typed search no longer removes non-matching listings (see searchMatchIds) — it dims their
    // marker instead, so the viewport keeps showing everything while still calling out matches.
    // searchMatchIds is empty (not "match everything") when the box itself is empty, so dimming
    // only kicks in once there's an actual term/municipality search to highlight against.
    const matchIds = this.searchMatchIds();
    const searchActive = this.search().trim().length > 0;

    const stale: google.maps.Marker[] = [];
    const listedIds = new Set(listings.map((l) => l.id));
    for (const [id, marker] of this.listingMarkers) {
      if (!listedIds.has(id) && id !== editingId) {
        stale.push(marker);
        this.listingMarkers.delete(id);
      }
    }

    for (const listing of listings) {
      const isEditing = listing.id === editingId;
      const isMine = listing.ownerId === currentUserId;
      const opacity = searchActive && !matchIds.has(listing.id) ? DIMMED_MARKER_OPACITY : 1;
      const existing = this.listingMarkers.get(listing.id);
      if (existing) {
        const source = this.markerSources.get(existing);
        if (isEditing || (source?.listing === listing && source.isMine === isMine)) {
          existing.setOpacity(opacity);
          continue;
        }
        stale.push(existing);
      }
      const marker = new google.maps.Marker({
        position: { lat: listing.lat!, lng: listing.lng! },
        title: listing.title,
        icon: createPriceMarkerIcon(this.formatMarkerPrice(listing), isMine ? MY_LISTING_PRICE_COLOR : OTHER_LISTING_PRICE_COLOR),
        opacity,
        draggable: isEditing
      });

      marker.addListener('click', () => {
        this.zone.run(() => this.handleMarkerClick(marker.getPosition(), () => this.openListingInfo(listing, marker)));
      });

      // Only ever fires while this marker is draggable (i.e. mid-edit) — keeps the banner's
      // lat/lng inputs mirroring a drag in progress, the same way applyEditingCoordinates keeps
      // the marker mirroring those inputs.
      marker.addListener('drag', () => {
        if (listing.id !== this.editingLocationListingId()) return;
        const pos = marker.getPosition();
        if (!pos) return;
        this.zone.run(() => {
          this.editingLat.set(pos.lat());
          this.editingLng.set(pos.lng());
        });
      });

      this.listingMarkers.set(listing.id, marker);
      this.markerSources.set(marker, { listing, isMine });
      markers.push(marker);
    }

    stale.forEach((marker) => marker.setMap(null));
    this.listingClusterer?.removeMarkers(stale, true);
    this.listingClusterer?.addMarkers(markers, true);
    this.listingClusterer?.render();

    if (this.pendingFocusListingId) {
      const focusMarker = this.listingMarkers.get(this.pendingFocusListingId);
      const focusListing = listings.find((listing) => listing.id === this.pendingFocusListingId);
      if (focusMarker && focusListing) {
        this.openListingInfo(focusListing, focusMarker);
        this.pendingFocusListingId = null;
      }
    }
  }

  // Same breakpoint map-view.component.css/map-view-mobile.component.css already use for every
  // other mobile-vs-desktop layout decision on this page (the mobile_search_bar/toolbar overflow
  // fix, mobile-results-badge, etc.) — matching it here means a listing's info panel switches
  // between popup and sheet at exactly the width everything else on this page already does.
  private isMobileViewport(): boolean {
    return window.matchMedia('(max-width: 860px), (max-width: 1024px) and (max-height: 500px)').matches;
  }

  private openMobileListingSheet(listing: Listing): void {
    this.infoWindow?.close();
    // Same bookkeeping desktop's openListingInfo does before replacing the shared infoWindow's
    // content — this path closes it outright instead, but the invariant (whatever it was last
    // showing isn't "opportunity content" anymore) still needs to hold for clearOpportunityOverlay
    // and friends to know they no longer own it.
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;
    // This sheet shares the same corner as poi/opportunity/oportunidad, so opening it always
    // closes all three outright — unlike poi/oportunidad's own pair, which can stay open together
    // (see poiSheetSplit), a mobile listing sheet replaces them entirely either way.
    if (this.showPoiChecklist()) this.showPoiChecklist.set(false);
    if (this.showOpportunityChecklist()) this.closeOpportunityPicker();
    if (this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
    this.mobileListingSheet.set(listing);
    this.resetSheetCollapse();
  }

  closeMobileListingSheet(): void {
    this.mobileListingSheet.set(null);
  }

  private openListingInfo(listing: Listing, marker: google.maps.Marker): void {
    // On a narrow phone, Google's InfoWindow anchors to the marker's own screen position — which
    // can sit right under the toolbar, covering the layers toggle and most of the map (the design
    // review that flagged this used a nave industrial in Sanctorum as its example). A bottom
    // sheet (same .map-sheet pattern as the poi/opportunity/oportunidad panels) stays in one
    // predictable spot and leaves the toolbar and most of the map visible instead. Desktop has
    // plenty of room for the anchored popup, so it's unchanged below.
    if (this.isMobileViewport()) {
      this.openMobileListingSheet(listing);
      return;
    }

    if (!this.infoWindow) return;
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;

    // Matches ListingCardComponent's formatting exactly (Angular's CurrencyPipe with no
    // digitsInfo override defaults to 2 decimal places) so the same listing never shows a
    // different price on its card vs. its map marker popup. Same priceOnRequest/price<=0 check
    // as the card too — otherwise this would show a misleading "$0".
    const price = listing.priceOnRequest || listing.price <= 0
      ? this.translation.t('listing.priceOnRequest')
      : new Intl.NumberFormat(undefined, { style: 'currency', currency: listing.currency }).format(listing.price);

    const navigate = (event: Event) => {
      event.preventDefault();
      this.zone.run(() => this.router.navigateByUrl(this.translation.path('listings', listing.id)));
    };

    const container = document.createElement('div');
    container.className = 'map-info-card';

    // --- media: photo + property-type badge + for sale/rent tag + favorite toggle ---
    const media = document.createElement('div');
    media.className = 'map-info-media';
    media.style.cursor = 'pointer';
    media.addEventListener('click', navigate);

    const img = document.createElement('img');
    img.src = listing.imageUrls[0] ?? DEFAULT_LISTING_IMAGE;
    img.alt = listing.title;
    media.appendChild(img);

    if (listing.propertyType) {
      const badge = document.createElement('span');
      badge.className = 'map-info-badge';
      badge.textContent = this.translation.t(`listingForm.${listing.propertyType}`);
      media.appendChild(badge);
    }

    const tag = document.createElement('span');
    tag.className = listing.type === 'rent' ? 'map-info-tag rent' : 'map-info-tag';
    tag.textContent = this.translation.t(listing.type === 'rent' ? 'listingForm.forRent' : 'listingForm.forSale');
    media.appendChild(tag);

    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'map-info-fav';
    favBtn.setAttribute('aria-label', this.translation.t('listingDetail.favorite'));
    const syncFavState = () => {
      const active = this.favorites.isFavorite(listing.id);
      // Same heart path as the listing card / listing detail page, so the icon looks
      // identical everywhere rather than relying on the browser's Unicode heart glyph.
      favBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="${active ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" /></svg>`;
      favBtn.setAttribute('aria-pressed', String(active));
      favBtn.classList.toggle('active', active);
    };
    syncFavState();
    favBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.zone.run(() => {
        this.favorites.toggle(listing.id);
        syncFavState();
      });
    });
    media.appendChild(favBtn);

    container.appendChild(media);

    // --- body: price, stats line, title, address ---
    const body = document.createElement('div');
    body.className = 'map-info-body';

    const hasRealPrice = !listing.priceOnRequest && listing.price > 0;
    const priceEl = document.createElement('p');
    priceEl.className = 'map-info-price';
    priceEl.textContent = price + (hasRealPrice && listing.type === 'rent' ? this.translation.t('listing.perMonthSuffix') : '');
    body.appendChild(priceEl);

    if (listing.type === 'sale' && hasRealPrice) {
      const monthlyPayment = calculateMonthlyPayment(
        listing.price,
        DEFAULT_DOWN_PAYMENT_PERCENT,
        DEFAULT_INTEREST_RATE_PERCENT,
        DEFAULT_TERM_YEARS
      );
      const formattedPayment = new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: listing.currency,
        maximumFractionDigits: 0
      }).format(monthlyPayment);

      const mortgageEl = document.createElement('p');
      mortgageEl.className = 'map-info-mortgage';
      mortgageEl.innerHTML =
        `${this.translation.t('listing.estMonthlyPayment')} ${formattedPayment}${this.translation.t('listing.perMonthSuffix')} ` +
        `<span class="map-info-tooltip" title="${this.translation.t('listing.mortgageTooltip')}">` +
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>` +
        `</span>`;
      body.appendChild(mortgageEl);
    }

    // Mirrors listing-detail's own fact grid (listing-detail.component.html) instead of showing
    // raw bedrooms/bathrooms/areaSqm unconditionally: a land/commercial listing (espacial-design-
    // rules #2) never gets bed/bath, and areaSqm (built-construction area, always 0 on pure land —
    // see that file's own comment) is skipped in favor of lotSizeSqm, each labeled so "1,719 m²"
    // here is never mistaken for the "2,578 m²" lotSizeSqm a title might separately state.
    const statParts: string[] = [];
    if (!isLandOrCommercialPropertyType(listing.propertyType)) {
      statParts.push(`<strong>${listing.bedrooms}</strong> ${this.translation.t('listing.bedroomsAbbr')}`);
      statParts.push(`<strong>${listing.bathrooms}</strong> ${this.translation.t('listing.bathroomsAbbr')}`);
    }
    if (!isPureLandPropertyType(listing.propertyType) && listing.areaSqm > 0) {
      statParts.push(`<strong>${listing.areaSqm}</strong> m² ${this.translation.t('listingDetail.builtAreaAbbr')}`);
    }
    if (listing.lotSizeSqm != null && listing.lotSizeSqm > 0) {
      statParts.push(`<strong>${listing.lotSizeSqm}</strong> m² ${this.translation.t('listingDetail.lotAreaAbbr')}`);
    }

    if (statParts.length > 0) {
      const statsEl = document.createElement('p');
      statsEl.className = 'map-info-stats';
      statsEl.innerHTML = statParts.join(' <span class="sep">|</span> ');
      body.appendChild(statsEl);
    }

    const titleEl = document.createElement('p');
    titleEl.className = 'map-info-title';
    titleEl.textContent = listing.title;
    titleEl.style.cursor = 'pointer';
    titleEl.addEventListener('click', navigate);
    body.appendChild(titleEl);

    const addressEl = document.createElement('p');
    addressEl.className = 'map-info-address';
    addressEl.textContent = listing.address;
    body.appendChild(addressEl);

    if (listing.ownerId === this.auth.currentUser()?.id) {
      const editLocationBtn = document.createElement('button');
      editLocationBtn.type = 'button';
      editLocationBtn.className = 'map-info-edit-location';
      editLocationBtn.textContent = this.translation.t('map.editLocation');
      editLocationBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.zone.run(() => this.startEditingLocation(listing));
      });
      body.appendChild(editLocationBtn);
    }

    container.appendChild(body);

    this.infoWindow.setContent(container);
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  // Drives the "arrastra el marcador…" banner (template) while a listing's pin is being
  // repositioned — only ever set for a listing the signed-in user owns (see openListingInfo's
  // "editar ubicación" button, the only place this is set).
  readonly editingLocationListingId = signal<string | null>(null);
  readonly savingLocation = signal(false);
  // The banner's own lat/lng number inputs — the second way to move the pin, alongside
  // dragging. Kept in sync with the marker's actual position in both directions: dragging
  // updates these (see the 'drag' listener wired in renderListingMarkers) and typing into them
  // moves the marker (see onEditingLatChange/onEditingLngChange below).
  readonly editingLat = signal<number | null>(null);
  readonly editingLng = signal<number | null>(null);
  // Captured when editing starts so cancelEditingLocation can snap the marker back if the edit
  // is abandoned, without needing a round-trip to the server.
  private editingLocationOriginalPosition: google.maps.LatLngLiteral | null = null;

  startEditingLocation(listing: Listing): void {
    // Only one pin can be mid-drag at a time — abandon whichever one was already being edited
    // (snapping it back) before letting this one go draggable.
    this.cancelEditingLocation();

    const marker = this.listingMarkers.get(listing.id);
    if (!marker || listing.lat == null || listing.lng == null) return;

    this.infoWindow?.close();
    this.closeMobileListingSheet();
    this.editingLocationOriginalPosition = { lat: listing.lat, lng: listing.lng };
    this.editingLocationListingId.set(listing.id);
    this.editingLat.set(listing.lat);
    this.editingLng.set(listing.lng);
    marker.setDraggable(true);
  }

  cancelEditingLocation(): void {
    const id = this.editingLocationListingId();
    if (!id) return;

    const marker = this.listingMarkers.get(id);
    if (marker && this.editingLocationOriginalPosition) {
      marker.setPosition(this.editingLocationOriginalPosition);
    }
    marker?.setDraggable(false);
    this.editingLocationListingId.set(null);
    this.editingLat.set(null);
    this.editingLng.set(null);
    this.editingLocationOriginalPosition = null;
  }

  saveEditingLocation(): void {
    const id = this.editingLocationListingId();
    const marker = id ? this.listingMarkers.get(id) : undefined;
    const position = marker?.getPosition();
    if (!id || !marker || !position) return;

    this.savingLocation.set(true);
    this.listingService.updateLocation(id, position.lat(), position.lng()).subscribe({
      next: (updated) => {
        this.zone.run(() => {
          this.areaListings.update((list) => list.map((l) => (l.id === id ? updated : l)));
          this.savingLocation.set(false);
          marker.setDraggable(false);
          this.editingLocationListingId.set(null);
          this.editingLat.set(null);
          this.editingLng.set(null);
          this.editingLocationOriginalPosition = null;
          this.notification.success('map.editLocationSaved');
        });
      },
      error: () => {
        this.zone.run(() => {
          this.savingLocation.set(false);
          this.notification.error('map.editLocationError');
        });
      }
    });
  }

  // The manual-coordinates half of the banner — typing a value moves the marker (and recenters
  // the map on it) exactly as a drag would, so saveEditingLocation (which just reads the
  // marker's current position) works unchanged for either input method. Invalid/empty input is
  // ignored rather than moving the pin to NaN,NaN; out-of-range input is clamped rather than
  // rejected outright, matching the backend's own [Range(-90,90)]/[Range(-180,180)] on
  // ListingLocationUpdateDto — otherwise a stray extra digit would round-trip a 400 instead of
  // just landing the pin at the nearest valid coordinate.
  onEditingLatChange(value: string): void {
    const lat = Number(value);
    if (value.trim() === '' || !Number.isFinite(lat)) return;
    this.editingLat.set(Math.min(90, Math.max(-90, lat)));
    this.applyEditingCoordinates();
  }

  onEditingLngChange(value: string): void {
    const lng = Number(value);
    if (value.trim() === '' || !Number.isFinite(lng)) return;
    this.editingLng.set(Math.min(180, Math.max(-180, lng)));
    this.applyEditingCoordinates();
  }

  private applyEditingCoordinates(): void {
    const id = this.editingLocationListingId();
    const marker = id ? this.listingMarkers.get(id) : undefined;
    const lat = this.editingLat();
    const lng = this.editingLng();
    if (!marker || lat == null || lng == null) return;

    marker.setPosition({ lat, lng });
    this.map?.panTo({ lat, lng });
  }

  // Wired to the explicit "recenter" map button (template) — wrapped in zone.run since the
  // geolocation callback isn't guaranteed to run inside Angular's zone, and locatingMe is bound
  // in the template. notifyOnError is on here (an explicit click deserves feedback if it fails),
  // unlike the silent initial-load attempt in resolveInitialCenter.
  centerOnCurrentLocation(notifyOnError = false): void {
    if (!navigator.geolocation) return;

    this.locatingMe = true;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.zone.run(() => {
          this.locatingMe = false;
          const here = { lat: position.coords.latitude, lng: position.coords.longitude };
          this.map?.setCenter(here);
          this.map?.setZoom(DEFAULT_ZOOM);
          this.placeMyLocationMarker(here);
        });
      },
      () => {
        // Denied, unavailable, or timed out: keep wherever the map currently is.
        this.zone.run(() => {
          this.locatingMe = false;
          if (notifyOnError) {
            this.notification.error('map.locationError');
          }
        });
      },
      { timeout: 8000 }
    );
  }

  private placeMarker(latLng: google.maps.LatLng): void {
    this.selectedLat = latLng.lat();
    this.selectedLng = latLng.lng();

    if (this.marker) {
      this.marker.setPosition(latLng);
    } else {
      this.marker = new google.maps.Marker({ position: latLng, map: this.map, draggable: true });
      this.marker.addListener('dragend', (event: google.maps.MapMouseEvent) => {
        if (!event.latLng) return;
        this.zone.run(() => {
          this.selectedLat = event.latLng!.lat();
          this.selectedLng = event.latLng!.lng();
        });
      });
    }
  }

  // Shared by every marker's own click handler (listing, fraccionamiento, brokerage): while the
  // opportunity tool is armed, a click on any of them means "analyze this point," same as a
  // click on open map — not whatever that marker would normally do (open its info window). A
  // marker's own click event never reaches the map's 'click' listener (that's just how Google
  // Maps dispatches these), so without this each marker would silently keep its old behavior
  // and ignore the armed tool entirely.
  private handleMarkerClick(position: google.maps.LatLng | null | undefined, openInfo: () => void): void {
    if (this.opportunityMode && position) {
      this.analyzeOpportunity(position);
      return;
    }
    openInfo();
  }

  // The catalog decides the radius, the thresholds and whether Google may be asked. Null (after a
  // notification) when the giro has no radius, or the catalog hasn't loaded.
  private opportunityRules(config: OpportunityCategoryConfig) {
    const criterion = this.businessTypeCriteria().find((c) => c.key === config.criteriaKey);
    const radiusMeters = criterion?.competitorExclusionRadiusMeters;
    if (!criterion || !radiusMeters) {
      this.notification.error(criterion ? 'map.opportunityNoRadius' : 'map.opportunityError');
      return null;
    }
    return {
      radiusMeters,
      usesGoogle: criterion.usesGooglePlaces,
      goodMaxCount: criterion.saturationGoodMax ?? config.goodMaxCount,
      moderateMaxCount: criterion.saturationModerateMax ?? config.moderateMaxCount
    };
  }

  // Counts nearby competitors of the selected category and draws a traffic-light circle from
  // the count. Two sources are queried in parallel: INEGI DENUE (Mexico's official business
  // registry, proxied through our backend — see GeomarketingService) and Google Places Nearby
  // Search (the same API the POI checklist already uses, just radius-scoped to a clicked point
  // instead of the whole viewport). DENUE is preferred when it succeeds; Places is the fallback
  // (including today, while DenueOptions still holds its CHANGE_ME placeholder token). Adding a
  // new business type means adding an OPPORTUNITY_CATEGORIES entry, not a second version of this
  // method.
  private async analyzeOpportunity(latLng: google.maps.LatLng): Promise<void> {
    if (!this.map) return;

    const categoryKey = this.selectedOpportunityCategory();
    if (!categoryKey) return;
    const config = OPPORTUNITY_CATEGORIES.find((c) => c.key === categoryKey)!;
    const position = { lat: latLng.lat(), lng: latLng.lng() };
    // Resolved once so the counts, the circle and the pins all use the same radius.
    const rules = this.opportunityRules(config);
    if (!rules) return;
    const { radiusMeters, usesGoogle } = rules;
    // Also serves as the "info window generation" this request was started at — see
    // infoWindowGeneration's own comment for why that's what guards against a stale response.
    const requestId = ++this.infoWindowGeneration;
    // Dismiss any still-open toast from a previous call before replacing the reference below —
    // otherwise a category switch fired while an earlier analysis is still in flight (now easy to
    // trigger, since selectOpportunityCategory can call this repeatedly without a map click)
    // orphans that earlier toast: disableTimeOut means it never clears on its own, and once this
    // field points at the new toast nothing can ever dismiss the old one again.
    if (this.opportunityLoadingToast) {
      this.notification.dismiss(this.opportunityLoadingToast);
    }
    this.opportunityLoadingToast = this.notification.loading('map.analyzing');

    const [{ denueCount, denuePlaces, registered, google }, population] = await Promise.all([
      // DENUE first (free); Google (billed) only when DENUE itself registers nothing and the giro
      // allows it. Stores verified by hand add to the count but never stand in for asking Google.
      this.searchDenue(position, radiusMeters, config.denueSearchTerm).then(async ({ count: denueCount, verified, places: denuePlaces }) => {
        const registered = (denueCount ?? 0) - verified;
        return {
          denueCount,
          denuePlaces,
          registered,
          google: usesGoogle && registered <= 0 ? await this.searchPlacesCount(position, radiusMeters, config.denueSearchTerm) : null
        };
      }),
      this.searchPopulationDensity(position)
    ]);

    this.zone.run(() => {
      if (requestId !== this.infoWindowGeneration) return;
      if (this.opportunityLoadingToast) {
        this.notification.dismiss(this.opportunityLoadingToast);
        this.opportunityLoadingToast = null;
      }

      if (google === null && denueCount === null) {
        this.notification.error('map.opportunityError');
        return;
      }

      // DENUE's registry lags real openings (Tiendas 3B above all), so a DENUE 0 doesn't mean there is
      // nothing: the Places count, asked for above only in that case, wins over it. It already
      // includes the verified stores.
      // And when Google couldn't answer and no store is known, the circle is drawn in grey with no
      // count and no rating, rather than a 0 that would read as a good opportunity.
      if (usesGoogle && !denueCount && google === null) {
        const unverified: OpportunityAnalysisResult = { count: null, level: UNVERIFIED_LEVEL, source: null, population };
        this.opportunityResult.set(unverified);
        this.drawOpportunityCircle(position, unverified, radiusMeters, config.icon, this.translation.t(config.pluralLabelKey));
        this.clearOpportunityCompetitorMarkers();
        return;
      }
      const usePlaces = registered <= 0 && google !== null;
      const source: 'denue' | 'places' = usePlaces ? 'places' : 'denue';
      const count = usePlaces ? google!.count : (denueCount ?? 0);
      const level = opportunityLevel(count, rules);
      const result: OpportunityAnalysisResult = { count, level, source, population };
      this.opportunityResult.set(result);
      this.drawOpportunityCircle(position, result, radiusMeters, config.icon, this.translation.t(config.pluralLabelKey));
      // The pins are the businesses behind the count. A giro that doesn't use Google shows only the count.
      if (!usesGoogle) this.clearOpportunityCompetitorMarkers();
      else if (usePlaces && google!.places?.length) this.drawOpportunityCompetitorMarkers(google!.places, config);
      else if (!usePlaces && denuePlaces.length) this.drawOpportunityCompetitorMarkers(denuePlaces, config);
      else this.loadOpportunityCompetitorMarkers(requestId, position, radiusMeters, config);
    });
  }

  // Google's pins for when DENUE found nothing (or couldn't be reached) — reuses the POI
  // checklist's own lookup (GeomarketingService.poiCategory, same cached backend call) via
  // OPPORTUNITY_TO_POI_CATEGORY_KEY rather than adding a second places-fetching endpoint. Its
  // query differs slightly from the count's, so pins and count may not match exactly: these pins
  // are "roughly where", not a second authoritative count.
  private loadOpportunityCompetitorMarkers(requestId: number, position: google.maps.LatLngLiteral, radiusMeters: number, config: OpportunityCategoryConfig): void {
    if (!this.map) return;
    const poiKey = OPPORTUNITY_TO_POI_CATEGORY_KEY[config.key];

    this.geomarketingService.poiCategory(poiKey, position.lat, position.lng, radiusMeters).subscribe({
      next: (places) => {
        // A newer analyzeOpportunity call (new click, or category switched) already took over —
        // drop this response instead of drawing pins for a radius that's no longer shown.
        if (requestId !== this.infoWindowGeneration) return;
        this.drawOpportunityCompetitorMarkers(places, config);
      },
      // Silently leaves no pins (the count badge from analyzeOpportunity still shows) — same
      // "one source down isn't exceptional" treatment as searchPlacesCount/searchDenue.
      error: () => {}
    });
  }

  // Draws the actual competitors analyzeOpportunity's count refers to, so "2 OXXOs en 500 m"
  // isn't just a number.
  private drawOpportunityCompetitorMarkers(places: PoiPlace[], config: OpportunityCategoryConfig): void {
    this.clearOpportunityCompetitorMarkers();
    this.opportunityCompetitorMarkers = places.map((place) => {
      // Pins served from stored IDs and coordinates have no name of their own.
      const name = place.name || this.translation.t(config.labelKey);
      const marker = new google.maps.Marker({ position: { lat: place.lat, lng: place.lng }, map: this.map, title: name, icon: config.icon });
      marker.addListener('click', () => this.zone.run(() => this.openPoiInfo(name, marker)));
      return marker;
    });
  }

  private clearOpportunityCompetitorMarkers(): void {
    for (const marker of this.opportunityCompetitorMarkers) marker.setMap(null);
    this.opportunityCompetitorMarkers = [];
  }

  // Resolves to null (rather than rejecting) on any failure — analyzeOpportunity treats "one
  // source unavailable" as normal, not exceptional, since DENUE in particular is expected to
  // fail until a real token replaces the placeholder in DenueOptions.
  // Proxied through our own backend (GeomarketingService.placesCount) instead of a client-side
  // google.maps.places.PlacesService.nearbySearch call — found 2026-12-13: that ran uncached, in
  // every visitor's own browser, on every single radius-click (billed per request), the same gap
  // already fixed once for nearby-schools (2026-12-09). The backend caches this 30 days
  // (GooglePlacesService), so the same spot only pays for it once no matter how many visitors
  // re-check it.
  private searchPlacesCount(position: google.maps.LatLngLiteral, radiusMeters: number, searchTerm: string): Promise<BusinessDensity | null> {
    return firstValueFrom(this.geomarketingService.placesCount(searchTerm, position.lat, position.lng, radiusMeters))
      .then((result) => (result.notAsked ? null : result))
      .catch(() => null);
  }

  private searchDenue(position: google.maps.LatLngLiteral, radiusMeters: number, searchTerm: string): Promise<{ count: number | null; verified: number; places: PoiPlace[] }> {
    return firstValueFrom(this.geomarketingService.businessDensity(searchTerm, position.lat, position.lng, radiusMeters))
      .then((result) => ({ count: result.count, verified: result.verifiedCount ?? 0, places: result.places ?? [] }))
      .catch(() => ({ count: null, verified: 0, places: [] }));
  }

  // Resolves to null both on error and on the (expected, not exceptional) 404 for a point
  // outside the states whose census data has been imported so far — see PopulationDensityService.
  private searchPopulationDensity(position: google.maps.LatLngLiteral): Promise<PopulationDensity | null> {
    return firstValueFrom(this.geomarketingService.populationDensity(position.lat, position.lng)).catch(() => null);
  }

  // Takes the already-built OpportunityAnalysisResult rather than its fields spread as loose
  // positional parameters — count and radiusMeters (both plain numbers) sat next to each other
  // in the old signature, one silent transposition away from mislabeling the popup or drawing
  // the wrong-radius circle with no compiler error to catch it.
  private drawOpportunityCircle(
    position: google.maps.LatLngLiteral,
    result: OpportunityAnalysisResult,
    radiusMeters: number,
    icon: google.maps.Icon,
    categoryPluralLabel: string
  ): void {
    if (!this.map) return;
    const { level, count, source, population } = result;

    if (this.opportunityCircle) {
      this.opportunityCircle.setOptions({ center: position, radius: radiusMeters, strokeColor: level.color, fillColor: level.color });
    } else {
      this.opportunityCircle = new google.maps.Circle({
        map: this.map,
        center: position,
        radius: radiusMeters,
        strokeColor: level.color,
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: level.color,
        fillOpacity: 0.15,
        clickable: false
      });
    }

    // Zooms in (or out) to frame the whole radius, not just centers on it — a 300 m pharmacy
    // check and a 2 km supermarket check need very different zoom levels, and the visitor
    // shouldn't have to zoom by hand to actually see the circle fitBounds just drew.
    const circleBounds = this.opportunityCircle.getBounds();
    if (circleBounds) this.map.fitBounds(circleBounds);

    if (this.opportunityMarker) {
      // Reusing the marker across analyses now matters: with a single category (pharmacy) every
      // analysis shared the same icon, but switching categories without closing the panel means
      // a reused marker must also pick up the new category's icon, not just move.
      this.opportunityMarker.setPosition(position);
      this.opportunityMarker.setIcon(icon);
    } else {
      this.opportunityMarker = new google.maps.Marker({ position, map: this.map, icon });
    }

    const label = this.translation.t(level.labelKey);
    const countLabel =
      count === null
        ? this.translation.t('map.opportunityUnverified')
        : this.translation.t('map.opportunityCompetitorCount', {
            count,
            category: categoryPluralLabel,
            radiusKm: radiusMeters / 1000
          });
    const sourceLine = source
      ? `<br><span class="opportunity-source">${this.translation.t(source === 'denue' ? 'map.opportunitySourceDenue' : 'map.opportunitySourcePlaces')}</span>`
      : '';
    // Population is INEGI Census 2020 data, imported once for Puebla state only (see
    // AgebPopulation) — null anywhere else, which is expected coverage, not a failure, so it's
    // simply omitted rather than shown as an error line.
    const populationLine = population
      ? `<br>${this.translation.t('map.opportunityPopulationDensity', {
          density: Math.round(population.densityPerSqKm).toLocaleString(),
          year: population.censusYear
        })}`
      : '';
    // Same "only shown when present" rule as populationLine — null covers both an AGEB outside
    // the imported area and one INEGI's own data masking left with too little source data to
    // estimate (see SocioeconomicLevel), neither of which is worth surfacing as an error.
    const socioeconomicLevelKey = population?.estimatedSocioeconomicLevel
      ? SOCIOECONOMIC_LEVEL_LABEL_KEYS[population.estimatedSocioeconomicLevel]
      : null;
    const socioeconomicLine = socioeconomicLevelKey
      ? `<br>${this.translation.t('map.opportunitySocioeconomicLevel', { level: this.translation.t(socioeconomicLevelKey) })}`
      : '';
    this.infoWindow?.setContent(
      `<div class="opportunity-info"><strong>${label}</strong><br>${countLabel}${sourceLine}${populationLine}${socioeconomicLine}</div>`
    );
    this.infoWindow?.setPosition(position);
    this.infoWindow?.open(this.map);
    this.infoWindowShowsOpportunity = true;
  }

  private clearOpportunityOverlay(): void {
    // Invalidates any in-flight analyzeOpportunity request in the same stroke as marking that
    // this feature no longer owns the info window, since both checks read this one counter.
    this.infoWindowGeneration++;
    if (this.opportunityLoadingToast) {
      this.notification.dismiss(this.opportunityLoadingToast);
      this.opportunityLoadingToast = null;
    }
    this.opportunityResult.set(null);
    this.opportunityCircle?.setMap(null);
    this.opportunityCircle = undefined;
    this.opportunityMarker?.setMap(null);
    this.opportunityMarker = undefined;
    this.clearOpportunityCompetitorMarkers();

    // Only close the shared info window if it's still showing this feature's own content — a
    // listing/POI popup opened since (which already reset this flag itself) isn't ours to close.
    if (this.infoWindowShowsOpportunity) {
      this.infoWindow?.close();
      this.infoWindowShowsOpportunity = false;
    }
  }

  // Splits poiCategories by section for the grouped checklist template — a plain array filter,
  // not a signal/computed, since poiCategories itself is static (never reassigned after init).
  poiCategoriesInGroup(group: PoiGroupKey): PoiCategoryConfig[] {
    return this.poiCategories.filter((category) => category.group === group);
  }

  togglePoiChecklist(): void {
    this.showPoiChecklist.update((visible) => !visible);
    if (this.showPoiChecklist()) {
      // Saturation and the oportunidad sheet stay open beside this one, half the width each (see
      // poiSheetSplit). With both already open, oportunidad gives way.
      if (this.showOpportunityChecklist() && this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
      this.closeMobileListingSheet();
      this.resetSheetCollapse();
    } else {
      // Closing clears everything this panel controls, same as its own "Clear" button — a
      // closed panel showing no selected options but still leaving POI markers/AGEB/appreciation
      // layers on the map would be a silent mismatch between what the UI shows and what's drawn.
      this.resetPoiChecklist();
    }
  }

  // Clears every POI category plus the AGEB/appreciation layers — resetPoiChecklist's own
  // worker, split out so it reads as one step rather than inlined there.
  private clearPoiLayers(): void {
    for (const key of Array.from(this.checkedPoiCategories())) {
      this.togglePoiCategory(key, false);
    }
    if (this.showAgebLayer()) this.toggleAgebLayer(false);
    if (this.showAppreciationLayer()) this.toggleAppreciationLayer(false);
  }

  // Shared by togglePoiChecklist's own close path and the panel's explicit "Clear" button — reset
  // to the same empty state either way, not just hide the panel while leaving everything it
  // turned on still active underneath.
  resetPoiChecklist(): void {
    this.clearPoiLayers();
  }

  // Resets the collapse state whenever a panel (re)opens, so it always starts expanded rather
  // than carrying over whatever drag collapsed the previous panel. Defaults to the shared signal
  // every sheet but the oportunidad one uses — pass oportunidadSheetCollapsed explicitly for that
  // one (see its own comment).
  private resetSheetCollapse(target: WritableSignal<boolean> = this.sheetCollapsed): void {
    target.set(false);
  }

  // Drag-based, matching how a native bottom sheet actually behaves: the finger's own direction
  // decides collapse/expand, not whether the list under it happens to scroll (a (scroll)-event
  // version of this — collapsing only once the list content itself scrolled — turned out to do
  // nothing on a real phone: dragging down from the top of an already-at-top list can't scroll
  // past 0, so no scroll event ever fired). Dragging down collapses the sheet to just its header;
  // dragging up restores it. The header (always visible, in every state) carries this for its own
  // surface; the body also gets it, but only once already scrolled to its own top — below that, a
  // downward drag is just the user scrolling through the category list, and must not also
  // collapse the sheet out from under them.
  // Pointer events rather than raw touch events — they unify mouse/touch/pen behind one API, so
  // this works the same way whether it's a finger on a phone or a mouse/trackpad on desktop,
  // without a separate touches[0]/touches.length dance.
  private pointerY = 0;
  // Touch (and some mouse) drags that pass the collapse/expand threshold still fire a trailing
  // `click` once the finger lifts — browsers don't suppress it just because touchmove happened.
  // Without this flag, a successful drag would immediately get undone by onSheetHeaderClick
  // reading it as a fresh tap and toggling back. Set once a drag actually crosses the threshold,
  // cleared by the next click it suppresses (or the next pointerdown, if no click follows).
  private sheetDragged = false;

  onSheetHeaderWheel(event: WheelEvent, target: WritableSignal<boolean> = this.sheetCollapsed): void {
    this.applySheetDragDelta(event.deltaY, target);
  }

  // Belt-and-suspenders alongside the drag gesture above: tapping anywhere on the header other
  // than the close button also toggles collapsed/expanded. A plain click is the most basic,
  // universally reliable interaction there is — this guarantees the sheet is never stuck
  // collapsed (or impossible to collapse) on a device/browser combination where the drag tracking
  // above doesn't behave the way it does here.
  onSheetHeaderClick(event: MouseEvent, target: WritableSignal<boolean> = this.sheetCollapsed): void {
    if (this.sheetDragged) {
      this.sheetDragged = false;
      return;
    }
    // .map-sheet-minimize has its own (click)="toggleSheetCollapse()" — without this exclusion,
    // the click would bubble up to this handler too and immediately toggle back, same reasoning
    // as the .map-sheet-close exclusion below.
    if ((event.target as HTMLElement).closest('.map-sheet-close, .map-sheet-minimize')) {
      return;
    }
    this.toggleSheetCollapse(target);
  }

  // Explicit minimize/maximize button in the header — belt-and-suspenders alongside the
  // drag-to-collapse gesture and the "click anywhere on the header" fallback above: neither of
  // those is discoverable without already knowing the sheet collapses, especially with a mouse on
  // desktop/tablet where there's no native "this is a draggable sheet" convention the way there is
  // on a phone.
  toggleSheetCollapse(target: WritableSignal<boolean> = this.sheetCollapsed): void {
    target.update((collapsed) => !collapsed);
  }

  onSheetPointerDown(event: PointerEvent): void {
    this.pointerY = event.clientY;
    this.sheetDragged = false;
  }

  onSheetHeaderPointerMove(event: PointerEvent, target: WritableSignal<boolean> = this.sheetCollapsed): void {
    if (event.buttons === 0 && event.pointerType === 'mouse') {
      return;
    }
    this.applySheetDragDelta(event.clientY - this.pointerY, target);
    this.pointerY = event.clientY;
  }

  onSheetBodyPointerMove(event: PointerEvent, target: WritableSignal<boolean> = this.sheetCollapsed): void {
    if (event.buttons === 0 && event.pointerType === 'mouse') {
      return;
    }
    const scrollTop = (event.currentTarget as HTMLElement).scrollTop;
    if (scrollTop <= 0) {
      this.applySheetDragDelta(event.clientY - this.pointerY, target);
    }
    this.pointerY = event.clientY;
  }

  // delta > 0: finger moved down since the last sample (collapse). delta < 0: moved up (expand).
  private applySheetDragDelta(delta: number, target: WritableSignal<boolean> = this.sheetCollapsed): void {
    const threshold = 6;
    if (delta > threshold) {
      this.sheetDragged = true;
      target.set(true);
    } else if (delta < -threshold) {
      this.sheetDragged = true;
      target.set(false);
    }
  }

  // Shared by togglePoiChecklist's forced-close and toggleOpportunityChecklist's own close, so
  // both paths cancel click-to-analyze mode the same way — otherwise opening the POI panel would
  // hide the opportunity picker (and its "click to analyze" hint) while leaving the map silently
  // still armed to run an analysis on the next click.
  private closeOpportunityPicker(): void {
    this.showOpportunityChecklist.set(false);
    this.resetOpportunityChecklist();
  }

  // Shared by closeOpportunityPicker above and the panel's own explicit "Clear" button — same
  // reset either way: disarm click-to-analyze, clear any drawn radius/marker/result, drop the
  // selected category, and turn off the competitor-density overlay if it was on. Unconditional
  // (not gated on opportunityMode) since closing the panel after a completed analysis — not just
  // while still armed — should also clear what that analysis drew on the map.
  resetOpportunityChecklist(): void {
    this.opportunityMode = false;
    this.clearOpportunityOverlay();
    this.selectedOpportunityCategory.set(null);
    if (this.competitorDensityActive()) this.clearCompetitorDensity();
  }

  // The panel's own close (X) button — same full reset as closeOpportunityPicker above (panel
  // closes, tool disarms, radius/marker/result clear from the map). Kept as its own method since
  // the template calls it from the panel itself rather than the toolbar toggle button.
  closeOpportunityChecklistPanel(): void {
    this.closeOpportunityPicker();
  }

  // Searches once per check, not on every pan/zoom — each search is a billed Places API call,
  // so refreshing continuously as the map moves would be needlessly expensive. Uncheck/check
  // again (or a future dedicated "refresh" affordance) re-searches the current view.
  protected isPoiLocked(key: PoiCategoryKey): boolean {
    return GOOGLE_POI_KEYS.has(key) && !this.auth.isAuthenticated();
  }

  togglePoiCategory(key: PoiCategoryKey, checked: boolean): void {
    if (checked && this.isPoiLocked(key)) return;

    this.checkedPoiCategories.update((set) => {
      const next = new Set(set);
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });

    if (checked) {
      this.searchPoiCategory(key);
    } else {
      // Bumping the request id invalidates any in-flight search so a late response can't
      // resurrect markers (or the "loading" state) for a category that's no longer checked.
      this.poiRequestIds.set(key, (this.poiRequestIds.get(key) ?? 0) + 1);
      this.loadingPoiCategories.update((set) => {
        const next = new Set(set);
        next.delete(key);
        return next;
      });
      this.clearPoiCategoryMarkers(key);
    }
  }

  // Proxied through our own backend (GeomarketingService.poiCategory) instead of a client-side
  // google.maps.places.PlacesService.nearbySearch call — same gap, same fix, as searchPlacesCount
  // above. The viewport's own rectangle bounds becomes a circle (center + distance to its NE
  // corner) since Places' circle-only locationBias (GooglePlacesService.SearchNearbyAsync) can't
  // take an arbitrary rectangle — a few extra results just outside the visible corners are
  // harmless here, unlike undercounting would be.
  private searchPoiCategory(key: PoiCategoryKey): void {
    const config = POI_CATEGORIES.find((c) => c.key === key);
    const bounds = this.map?.getBounds();
    if (!config || !this.map || !bounds) return;

    this.loadingPoiCategories.update((set) => new Set(set).add(key));
    const requestId = (this.poiRequestIds.get(key) ?? 0) + 1;
    this.poiRequestIds.set(key, requestId);

    const center = bounds.getCenter();
    // Clamped to the backend's own MaxPoiCategoryRadiusMeters (GeomarketingController.PoiCategory)
    // — Google's hard maximum circle radius, not an arbitrary cost cap — so a fully zoomed-out
    // view still returns the POIs around the viewport's center instead of a 400 that would
    // otherwise clear this layer with no explanation.
    const radiusMeters = Math.min(
      Math.round(google.maps.geometry.spherical.computeDistanceBetween(center, bounds.getNorthEast())),
      MAX_POI_CATEGORY_RADIUS_METERS
    );

    const applyResults = (places: { name: string; lat: number; lng: number }[]) => {
      // Ignore responses to superseded searches (e.g. the user unchecked/rechecked, or
      // panned and re-triggered a search, before this one came back) — otherwise a slower
      // request can overwrite fresher markers with results from a stale viewport.
      if (requestId !== this.poiRequestIds.get(key)) return;

      this.loadingPoiCategories.update((set) => {
        const next = new Set(set);
        next.delete(key);
        return next;
      });
      this.clearPoiCategoryMarkers(key);
      if (!places.length) {
        this.notification.info('map.noPoiData', { category: this.translation.t(config.labelKey) });
      }

      const markers: google.maps.Marker[] = [];
      for (const place of places) {
        const marker = new google.maps.Marker({
          position: { lat: place.lat, lng: place.lng },
          // Pins served from stored IDs and coordinates have no name of their own.
          title: place.name || this.translation.t(config.labelKey),
          icon: config.icon
        });
        marker.addListener('click', () => this.zone.run(() => this.openPoiInfo(place.name || this.translation.t(config.labelKey), marker)));
        markers.push(marker);
      }
      this.getPoiClusterer(key).addMarkers(markers);
    };

    this.geomarketingService.poiCategory(key, center.lat(), center.lng(), radiusMeters).subscribe({
      next: (places) => applyResults(places),
      error: () => {
        if (requestId === this.poiRequestIds.get(key)) {
          this.loadingPoiCategories.update((set) => {
            const next = new Set(set);
            next.delete(key);
            return next;
          });
          this.clearPoiCategoryMarkers(key);
          this.notification.error('map.poiLoadError', { category: this.translation.t(config.labelKey) });
        }
      }
    });
  }

  private getPoiClusterer(key: PoiCategoryKey): MarkerClusterer {
    let clusterer = this.poiClusterers.get(key);
    if (!clusterer) {
      const config = POI_CATEGORIES.find((c) => c.key === key)!;
      clusterer = new MarkerClusterer({
        map: this.map,
        algorithmOptions: CLUSTER_ALGORITHM_OPTIONS,
        renderer: createClusterRenderer(config.clusterColor)
      });
      this.poiClusterers.set(key, clusterer);
    }
    return clusterer;
  }

  private openPoiInfo(name: string, marker: google.maps.Marker): void {
    if (!this.infoWindow) return;
    this.infoWindowGeneration++;
    this.infoWindowShowsOpportunity = false;

    // textContent (not innerHTML) — the place name comes from the Places API, not our own data.
    const container = document.createElement('div');
    container.className = 'map-info-poi';
    container.textContent = name;

    this.infoWindow.setContent(container);
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  private clearPoiCategoryMarkers(key: PoiCategoryKey): void {
    this.poiClusterers.get(key)?.clearMarkers();
  }

  toggleAddMode(): void {
    this.addMode = !this.addMode;
    // Mutually exclusive with every other click-driven tool — all interpret a map click
    // differently, so leaving more than one on at once would make a click's effect ambiguous.
    if (this.addMode && this.opportunityMode) {
      this.opportunityMode = false;
      this.clearOpportunityOverlay();
    }
    if (this.addMode && this.freehandMode) {
      this.setFreehandMode(false);
    }
    if (this.addMode && this.addBrokerageMode) {
      this.addBrokerageMode = false;
    }
    // Turning add-mode off while a pin is already placed should drop it too — otherwise a
    // dangling marker (and the confirmation card, which is keyed off selectedLat/Lng) would
    // stick around after the visitor toggled the tool off.
    if (!this.addMode) {
      this.clearPendingLocation();
    }
  }

  // Admin-only counterpart to toggleAddMode — the resulting pin feeds confirmLocation's
  // 'inmobiliarias/new' branch instead of 'listings/new'. Same mutual-exclusivity rules as
  // toggleAddMode, mirrored onto this mode too.
  toggleAddBrokerageMode(): void {
    this.addBrokerageMode = !this.addBrokerageMode;
    if (this.addBrokerageMode && this.opportunityMode) {
      this.opportunityMode = false;
      this.clearOpportunityOverlay();
    }
    if (this.addBrokerageMode && this.freehandMode) {
      this.setFreehandMode(false);
    }
    if (this.addBrokerageMode && this.addMode) {
      this.addMode = false;
    }
    if (!this.addBrokerageMode) {
      this.clearPendingLocation();
    }
  }

  // Arms/disarms freehand-draw mode — mutually exclusive with every other click-driven tool on
  // this page, same reasoning as toggleAddMode's own opportunity-mode check.
  toggleFreehandMode(): void {
    if (this.freehandMode) {
      this.setFreehandMode(false);
      return;
    }
    this.addMode = false;
    this.addBrokerageMode = false;
    this.clearPendingLocation();
    this.closeOpportunityPicker();
    if (this.showPoiChecklist()) {
      this.showPoiChecklist.set(false);
      this.resetPoiChecklist();
    }
    // resetPoiChecklist no longer closes this on its own (see poiSheetSplit) — freehand
    // drawing still needs every other click-driven tool off, oportunidad included.
    if (this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
    this.setFreehandMode(true);
    // Same toast treatment as selectOpportunityCategory's own hint — was a persistent toolbar
    // paragraph before, which (like that hint) only ever needed to say it once.
    this.notification.info('map.freehandHint');
  }

  private setFreehandMode(active: boolean): void {
    this.freehandMode = active;
    if (!this.map) return;

    if (active) {
      this.clearFreehandShape();
      // Panning would otherwise fight with tracing a shape — the map stays fixed while a shape
      // is being drawn, same as how a drawing tool in any other mapping app locks the canvas.
      this.map.setOptions({ draggable: false });
      this.attachFreehandListeners();
    } else {
      this.detachFreehandListeners();
      this.map.setOptions({ draggable: true });
      this.freehandPolyline?.setMap(null);
      this.freehandPolyline = undefined;
      this.freehandPath = [];
    }
  }

  // mousedown/mousemove/mouseup (not drag/dragstart/dragend, which don't fire while the map
  // itself is non-draggable) trace the path for as long as the button/finger stays down — the
  // Maps JS API maps touch gestures onto these same mouse events, so this works on mobile too.
  // Left outside zone.run: these fire continuously while drawing and only touch plain fields plus
  // the overlay's own path, none of which are template-bound, so there's nothing for Angular's
  // change detection to do here on every point — only the final shape (finishFreehandShape) needs
  // zone.run, since that's what flips freehandMode/freehandShape back to a bound state.
  private attachFreehandListeners(): void {
    if (!this.map) return;
    const map = this.map;

    this.freehandListeners.push(
      map.addListener('mousedown', (event: google.maps.MapMouseEvent) => {
        if (!event.latLng) return;
        this.freehandDrawing = true;
        this.freehandPath = [event.latLng];
        this.freehandPolyline?.setMap(null);
        this.freehandPolyline = new google.maps.Polyline({
          map,
          path: this.freehandPath,
          strokeColor: '#000000',
          strokeWeight: 2,
          clickable: false
        });
      }),
      map.addListener('mousemove', (event: google.maps.MapMouseEvent) => {
        if (!this.freehandDrawing || !event.latLng) return;
        this.freehandPath.push(event.latLng);
        this.freehandPolyline?.setPath(this.freehandPath);
      }),
      map.addListener('mouseup', () => {
        if (!this.freehandDrawing) return;
        this.zone.run(() => this.finishFreehandShape());
      })
    );
  }

  private detachFreehandListeners(): void {
    this.freehandListeners.forEach((listener) => listener.remove());
    this.freehandListeners.length = 0;
    this.freehandDrawing = false;
  }

  private finishFreehandShape(): void {
    const path = this.freehandPath;
    this.freehandDrawing = false;
    this.freehandPolyline?.setMap(null);
    this.freehandPolyline = undefined;
    this.freehandPath = [];

    // A stray click (mousedown immediately followed by mouseup, no drag in between) isn't a
    // shape — stay armed so the visitor can just try again instead of silently doing nothing.
    if (path.length < 3) return;

    const polygon = new google.maps.Polygon({
      map: this.map,
      paths: path,
      fillColor: '#000000',
      fillOpacity: 0.12,
      strokeColor: '#000000',
      strokeWeight: 2,
      clickable: false
    });
    this.freehandShape.set(polygon);
    this.setFreehandMode(false);
  }

  // Backs the result badge's "clear" button, shown while a shape is active (see the template).
  clearFreehandShape(): void {
    this.freehandShape()?.setMap(null);
    this.freehandShape.set(null);
    // A CMA/demographics panel open against a shape that's being discarded would otherwise be
    // left pointing at an area that's no longer drawn on the map.
    this.cmaResult.set(null);
    this.areaDemographicsResult.set(null);
  }

  // Backs the freehand result badge's "Market analysis" button — reuses the same drawn shape
  // visibleListings already scopes the card results to, sent to the backend instead of filtered
  // client-side: the list on this page only holds one page of the area's results, so it is
  // listings site-wide (see its own refresh() comment), nowhere near reliable for "every active
  // listing in this specific area."
  openCma(): void {
    const shape = this.freehandShape();
    if (!shape) return;

    const points = shape
      .getPath()
      .getArray()
      .map((latLng) => ({ lat: latLng.lat(), lng: latLng.lng() }));

    this.loadingCma.set(true);
    this.listingService.getCma(points).subscribe({
      next: (result) => {
        this.loadingCma.set(false);
        this.cmaResult.set(result);
      },
      error: () => {
        this.loadingCma.set(false);
        this.notification.error('map.cmaError');
      }
    });
  }

  closeCma(): void {
    this.cmaResult.set(null);
  }

  // Backs the freehand result badge's "Datos demográficos" button — same drawn shape as openCma
  // above, sent to the area-demographics endpoint instead of cma.
  openAreaDemographics(): void {
    const shape = this.freehandShape();
    if (!shape) return;

    const points = shape
      .getPath()
      .getArray()
      .map((latLng) => ({ lat: latLng.lat(), lng: latLng.lng() }));

    this.loadingAreaDemographics.set(true);
    this.geomarketingService.areaDemographics(points).subscribe({
      next: (result) => {
        this.loadingAreaDemographics.set(false);
        this.areaDemographicsResult.set(result);
      },
      error: () => {
        this.loadingAreaDemographics.set(false);
        this.notification.error('map.areaDemographicsError');
      }
    });
  }

  closeAreaDemographics(): void {
    this.areaDemographicsResult.set(null);
  }

  // Backs the floating confirmation card's "Cancelar" button — same cleanup as toggling
  // add-mode off, exposed separately so the card doesn't have to know about that toggle. Covers
  // both addMode and addBrokerageMode since the same confirmation card serves either one.
  cancelAddMode(): void {
    this.addMode = false;
    this.addBrokerageMode = false;
    this.clearPendingLocation();
  }

  private clearPendingLocation(): void {
    this.selectedLat = null;
    this.selectedLng = null;
    this.marker?.setMap(null);
    this.marker = undefined;
  }

  // Toggles the category-picker panel, mirroring togglePoiChecklist. Closing it while a category
  // is active also stops click-to-analyze mode — closing the tool reads as "I'm done with this,"
  // so leaving the map silently still in analyze mode after would be surprising.
  toggleOpportunityChecklist(): void {
    // Saturation can end up asking Google, so it is for registered users.
    if (!this.showOpportunityChecklist() && !this.auth.isAuthenticated()) return;

    if (this.showOpportunityChecklist()) {
      this.closeOpportunityPicker();
      return;
    }
    this.showOpportunityChecklist.set(true);
    // Shares the strip with one other sheet; with two already open, oportunidad gives way.
    if (this.showPoiChecklist() && this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
    this.closeMobileListingSheet();
    this.resetSheetCollapse(this.opportunitySheetCollapsed);
  }

  selectOpportunityCategory(key: OpportunityCategoryKey): void {
    this.selectedOpportunityCategory.set(key);
    this.opportunityMode = true;
    // Mutually exclusive with add-property mode, add-brokerage mode, and freehand drawing — all
    // interpret a map click differently, so leaving more than one on at once would make a
    // click's effect ambiguous.
    this.addMode = false;
    this.addBrokerageMode = false;
    if (this.freehandMode) {
      this.setFreehandMode(false);
    }

    // The competitor-density layer is for one specific business type — left stale otherwise, it
    // would keep showing the previous category's zones (and, worse, color them against the new
    // category's good/moderate thresholds once renderCompetitorDensityLayer's setStyle refresh
    // below is applied) until the visitor manually toggled it off and back on.
    if (this.competitorDensityActive()) {
      this.loadCompetitorDensity();
    }

    // A radius is already on the map (an earlier category was analyzed at some point) — switching
    // categories re-runs the analysis right there instead of asking the visitor to click the map
    // again for the exact same spot. Only when nothing's been analyzed yet does this still need a
    // click, so that's the only time the hint toast below applies.
    const center = this.opportunityCircle?.getCenter();
    if (center) {
      this.analyzeOpportunity(center);
      return;
    }

    // A toast, not a persistent toolbar banner — same instruction either way ("click the map to
    // analyze that spot"), but a toast can't shift any other button's position the way the old
    // inline banner did (see the two fixes for map-opportunity-btn's position above).
    this.notification.info('map.clickToAnalyze');
  }

  confirmLocation(): void {
    if (this.selectedLat === null || this.selectedLng === null) return;

    const destination = this.addBrokerageMode
      ? this.translation.path('agencies', 'new')
      : this.translation.path('listings', 'new');
    this.router.navigate([destination], {
      queryParams: { lat: this.selectedLat, lng: this.selectedLng }
    });
  }

  onSearchChange(term: string): void {
    this.search.set(term);
    this.syncSearchMunicipality(term);
    // Typing again means whatever searchAddress() last found no longer matches this query —
    // drop it rather than leaving a stale pin from the previous search sitting on the map.
    this.searchResultMarker?.setMap(null);
    this.searchResultMarker = undefined;
  }

  // If the typed term exactly matches a municipality name (accent/case-insensitive), fetches its
  // shape so filteredListings' matchesTerm can widen to include listings geometrically inside it
  // — see the comment on searchMunicipalityPolygon. Only fires on an exact match (not on every
  // partial keystroke) so it doesn't flood the backend with lookups, or guess between ambiguous
  // partial matches, while the visitor is still typing.
  private syncSearchMunicipality(term: string): void {
    const normalizedTerm = normalizeText(term);
    const match = normalizedTerm
      ? this.municipalities().find((m) => normalizeText(m.name) === normalizedTerm)
      : undefined;

    if (!match) {
      this.searchMunicipalityRequestId++;
      this.searchMunicipalityCvegeo = null;
      this.searchMunicipalityPolygon()?.setMap(null);
      this.searchMunicipalityPolygon.set(null);
      return;
    }

    if (match.cvegeo === this.searchMunicipalityCvegeo) return; // already have (or are fetching) this one

    const requestId = ++this.searchMunicipalityRequestId;
    this.searchMunicipalityCvegeo = match.cvegeo;

    this.geomarketingService.getMunicipalityBoundary(match.cvegeo).subscribe({
      next: (result) => {
        // The visitor may have kept typing (or cleared the box) while this was in flight — only
        // apply a response that's still for the currently-matched municipality.
        if (requestId !== this.searchMunicipalityRequestId) return;

        const paths = this.geoJsonToPaths(result.boundary);
        this.searchMunicipalityPolygon()?.setMap(null);
        this.searchMunicipalityPolygon.set(this.buildMunicipalityPolygon(paths));
        this.fitBoundsToPaths(paths);
      },
      // Silently give up rather than toast — unlike the dropdown, this fires implicitly while
      // typing, not from a deliberate click, so a failed lookup shouldn't interrupt the visitor.
      // The plain text search (matchesTerm's first three conditions) still applies either way.
      error: () => {
        if (requestId !== this.searchMunicipalityRequestId) return;
        this.searchMunicipalityCvegeo = null;
      }
    });
  }

  // Triggered on Enter (not on every keystroke, unlike onSearchChange/syncSearchMunicipality) —
  // geocoding is a billed Google API call, so it only fires on a deliberate "search" action.
  // Lets the main search box find a real address even when zero listings match it: typed text
  // first filters existing listings client-side (via filteredListings, already live by the time
  // this runs) and, independently, tries to resolve it as an address so the map still moves
  // there. An exact municipality-name match is already handled by syncSearchMunicipality's own
  // panTo, so this skips geocoding in that case rather than re-centering on the same spot twice.
  searchAddress(): void {
    const query = this.search().trim();
    if (!query || this.searchMunicipalityCvegeo || !this.map) return;

    // A typed/pasted coordinate pair (DMS like 20°42'17.7"N 102°26'38.5"W, or plain decimal
    // "lat,lng") already tells us exactly where to go — skip the Geocoder (which doesn't
    // reliably parse the DMS form anyway) and pan straight there.
    const coordinates = parseCoordinates(query);
    if (coordinates) {
      this.map.panTo(coordinates);
      this.map.setZoom(16);
      this.placeSearchResultMarker(coordinates);
      return;
    }

    new google.maps.Geocoder().geocode(
      { address: query, componentRestrictions: { country: 'mx' } },
      (results, status) => {
        // The Maps JS SDK invokes this callback outside Angular's zone — wrapped in zone.run,
        // same as every other Maps callback in this component, so the state changes below
        // actually trigger change detection (the notification toast in particular).
        this.zone.run(() => {
          if (status !== google.maps.GeocoderStatus.OK || !results?.length) {
            // Silent unless the text search also came up empty — a failed geocode for, say, a
            // listing title that isn't a real address shouldn't contradict the results already
            // showing on screen.
            if (this.filteredListings().length === 0) {
              this.notification.error('map.addressNotFoundError');
            }
            return;
          }

          const location = results[0].geometry.location;
          this.map?.panTo(location);
          this.map?.setZoom(16);
          this.placeSearchResultMarker({ lat: location.lat(), lng: location.lng() });
        });
      }
    );
  }

  // Only when nothing already marks this spot: a text search that also matched real listings
  // already shows their own markers (see searchMatchIds/renderListingMarkers) — adding a second,
  // unrelated pin right next to one would just be visual noise. A pure address/coordinate search
  // with zero listing matches has nothing on the map yet, so this is the only thing that tells
  // the visitor where their search actually landed. Checks searchMatchIds, NOT filteredListings
  // (which no longer excludes non-matching listings at all since the search box switched to
  // highlighting matches instead of filtering them out) — filteredListings().length > 0 is true
  // almost any time listings exist in the viewport, regardless of whether any of them match.
  private placeSearchResultMarker(location: google.maps.LatLngLiteral): void {
    if (this.searchMatchIds().size > 0) return;

    if (this.searchResultMarker) {
      this.searchResultMarker.setPosition(location);
    } else {
      this.searchResultMarker = new google.maps.Marker({ position: location, map: this.map });
    }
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

  // The price inputs are deliberately uncontrolled (no [value] binding — see applyCurrencyMask's
  // own in-place-caret reasoning), so setting minPrice/maxPrice from anywhere other than a typed
  // keystroke (here, the AI search's parsed result) never touches what the boxes actually display.
  // Mirrors both the desktop and mobile copies of each field, same dual-markup convention as the
  // rest of this component.
  private syncPriceInputDisplays(): void {
    const minText = this.minPrice() !== null ? formatCurrencyDisplay(String(this.minPrice())) : '';
    const maxText = this.maxPrice() !== null ? formatCurrencyDisplay(String(this.maxPrice())) : '';
    for (const id of ['map-price-min', 'map-price-min-mobile']) {
      const input = document.getElementById(id) as HTMLInputElement | null;
      if (input) input.value = minText;
    }
    for (const id of ['map-price-max', 'map-price-max-mobile']) {
      const input = document.getElementById(id) as HTMLInputElement | null;
      if (input) input.value = maxText;
    }
  }

  setMinBeds(value: string): void {
    this.minBeds.set(value === 'any' ? 'any' : Number(value));
  }

  setMinBaths(value: string): void {
    this.minBaths.set(value === 'any' ? 'any' : Number(value));
  }

  setCompanyFilter(term: string): void {
    this.companyFilter.set(term);
  }

  // GeoJSON coordinates are [lng, lat] pairs (opposite order from LatLngLiteral), one ring deeper
  // for MultiPolygon than Polygon — google.maps.Polygon's `paths` takes an array of rings either
  // way, so both cases flatten to the same shape here (a MultiPolygon's separate polygons are
  // just additional disjoint rings, which is exactly how Polygon already renders multiple rings).
  private geoJsonToPaths(geometry: GeoJsonGeometry): google.maps.LatLngLiteral[][] {
    const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
    return rings.map((ring) => ring.map(([lng, lat]) => ({ lat, lng })));
  }

  // Shared styling for both municipality-boundary overlays (the dropdown's and the search box's)
  // — same gold outline, not clickable (neither is meant to intercept map clicks).
  private buildMunicipalityPolygon(paths: google.maps.LatLngLiteral[][]): google.maps.Polygon {
    return new google.maps.Polygon({
      paths,
      map: this.map,
      strokeColor: FRACCIONAMIENTO_CLUSTER_COLOR,
      strokeWeight: 2,
      fillColor: FRACCIONAMIENTO_CLUSTER_COLOR,
      fillOpacity: 0.08,
      clickable: false
    });
  }

  private fitBoundsToPaths(paths: google.maps.LatLngLiteral[][]): void {
    const bounds = new google.maps.LatLngBounds();
    paths.forEach((ring) => ring.forEach((point) => bounds.extend(point)));
    this.map?.fitBounds(bounds);
  }

  selectMunicipality(cvegeo: string): void {
    this.municipalityFilter.set(cvegeo);

    if (!cvegeo) {
      this.municipalityPolygon()?.setMap(null);
      this.municipalityPolygon.set(null);
      return;
    }

    this.geomarketingService.getMunicipalityBoundary(cvegeo).subscribe({
      next: (result) => {
        // The visitor may have already changed/cleared the selection while this was in flight —
        // only apply a response that's still for the currently-selected municipality.
        if (this.municipalityFilter() !== cvegeo) return;

        const paths = this.geoJsonToPaths(result.boundary);
        this.municipalityPolygon()?.setMap(null);
        this.municipalityPolygon.set(this.buildMunicipalityPolygon(paths));
        this.fitBoundsToPaths(paths);
      },
      error: () => {
        // Same staleness check as `next` — a superseded request's failure shouldn't toast an
        // error for a municipality the visitor already moved away from.
        if (this.municipalityFilter() !== cvegeo) return;
        this.notification.error('map.municipalityLoadError');
      }
    });
  }

  toggleAgebLayer(checked: boolean): void {
    this.showAgebLayer.set(checked);

    if (checked) {
      // All three paint AGEB polygons over the same area — showing more than one at once would
      // just have one overdraw the other, so turning one on clears the others.
      if (this.showAppreciationLayer()) this.toggleAppreciationLayer(false);
      if (this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
      this.loadAgebsForCurrentBounds(true);
      return;
    }

    // Invalidate any in-flight fetch so a late response can't repopulate the layer right after
    // it was turned off, then drop every feature — cheaper than tearing down and recreating the
    // google.maps.Data instance on every toggle.
    this.agebRequestId++;
    this.agebDataLayer?.forEach((feature) => this.agebDataLayer!.remove(feature));
  }

  // announceEmpty only for the click that turns the layer on: it also reloads on every pan.
  private loadAgebsForCurrentBounds(announceEmpty = false): void {
    const bounds = this.map?.getBounds();
    if (!bounds) return;

    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    const requestId = ++this.agebRequestId;

    this.geomarketingService.agebsInBounds(sw.lat(), sw.lng(), ne.lat(), ne.lng()).subscribe({
      next: (agebs) => this.zone.run(() => {
        // A pan/zoom (or the layer being unchecked) while this was in flight already bumped
        // agebRequestId — a stale response repainting the layer would show AGEBs for a viewport
        // the visitor has since scrolled away from.
        if (requestId !== this.agebRequestId) return;
        this.renderAgebLayer(agebs);
        if (announceEmpty) this.notifyIfNoCoverage(agebs);
      }),
      error: () => {
        if (requestId !== this.agebRequestId) return;
        this.notification.error('map.agebLoadError');
      }
    });
  }

  private renderAgebLayer(agebs: AgebBoundary[]): void {
    if (!this.map) return;

    if (!this.agebDataLayer) {
      this.agebDataLayer = new google.maps.Data({ map: this.map });
      this.agebDataLayer.setStyle((feature) => {
        const level = feature.getProperty('estimatedSocioeconomicLevel') as SocioeconomicLevel | null;
        const color = level ? SOCIOECONOMIC_LEVEL_COLORS[level] : AGEB_UNSCORED_COLOR;
        return { fillColor: color, fillOpacity: 0.35, strokeColor: color, strokeWeight: 1 };
      });
      this.agebDataLayer.addListener('click', (event: google.maps.Data.MouseEvent) => {
        this.zone.run(() => (this.opportunityMode && event.latLng ? this.analyzeOpportunity(event.latLng) : this.openAgebInfo(event)));
      });
    }

    this.agebDataLayer.forEach((feature) => this.agebDataLayer!.remove(feature));
    for (const ageb of agebs) {
      this.agebDataLayer.addGeoJson({
        type: 'Feature',
        geometry: ageb.boundary,
        properties: { cvegeo: ageb.cvegeo, estimatedSocioeconomicLevel: ageb.estimatedSocioeconomicLevel }
      });
    }
  }

  // "Potencial de plusvalía (2 años)" layer — one-shot, caller-triggered fetch like
  // loadCompetitorDensity below, NOT auto-refetched on pan/zoom like showAgebLayer: each AGEB can
  // trigger up to 2 live Overpass HTTP calls server-side (AppreciationPotentialService's
  // connectivity signal), so this follows the "opt-in, bounded cost" shape instead.
  toggleAppreciationLayer(checked: boolean): void {
    this.showAppreciationLayer.set(checked);

    if (checked) {
      if (this.showAgebLayer()) this.toggleAgebLayer(false);
      if (this.showOportunidadLayer()) this.toggleOportunidadLayer(false);
      this.notification.info('map.appreciationDisclaimer');
      this.appreciationZoomRetries = 0;
      this.loadAppreciationForCurrentBounds();
      return;
    }

    this.appreciationRequestId++;
    this.loadingAppreciation.set(false);
    this.appreciationDataLayer?.forEach((feature) => this.appreciationDataLayer!.remove(feature));
  }

  private loadAppreciationForCurrentBounds(): void {
    const bounds = this.map?.getBounds();
    if (!bounds) return;

    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    const requestId = ++this.appreciationRequestId;
    this.loadingAppreciation.set(true);

    this.geomarketingService.appreciationPotential(sw.lat(), sw.lng(), ne.lat(), ne.lng()).subscribe({
      next: (agebs) => this.zone.run(() => {
        if (requestId !== this.appreciationRequestId) return;
        this.loadingAppreciation.set(false);
        this.renderAppreciationLayer(agebs);
        this.notifyIfNoCoverage(agebs);
      }),
      error: (err: { status?: number }) => this.zone.run(() => {
        if (requestId !== this.appreciationRequestId) return;

        // A 400 here specifically means the viewport has too many AGEBs for the layer's own cap
        // (GeomarketingController.MaxAppreciationPotentialAgebs). Rather than making the visitor
        // zoom in by hand, zoom in one level toward the map's current center ourselves and retry
        // — same center the visitor was already looking at, just tighter. Bounded by
        // MaxAppreciationZoomRetries so a pathologically AGEB-dense area can't loop forever; that
        // case still falls back to the explicit "zoom in" message below. loadingAppreciation stays
        // true across the retry since it's still the same in-flight analysis from the visitor's POV.
        if (err?.status === 400 && this.map && this.appreciationZoomRetries < MapViewComponent.MaxAppreciationZoomRetries) {
          this.appreciationZoomRetries++;
          this.map.setZoom((this.map.getZoom() ?? 12) + 1);
          this.loadAppreciationForCurrentBounds();
          return;
        }

        this.loadingAppreciation.set(false);
        this.notification.error(err?.status === 400 ? 'map.appreciationTooManyZones' : 'map.appreciationLoadError');
      })
    });
  }

  private renderAppreciationLayer(agebs: AppreciationPotential[]): void {
    if (!this.map) return;

    if (!this.appreciationDataLayer) {
      this.appreciationDataLayer = new google.maps.Data({ map: this.map });
      this.appreciationDataLayer.setStyle((feature) => {
        const score = feature.getProperty('score') as number | null;
        const color = score === null ? AGEB_UNSCORED_COLOR : appreciationColor(score);
        return { fillColor: color, fillOpacity: 0.45, strokeColor: color, strokeWeight: 1 };
      });
      this.appreciationDataLayer.addListener('click', (event: google.maps.Data.MouseEvent) => {
        this.zone.run(() => (this.opportunityMode && event.latLng ? this.analyzeOpportunity(event.latLng) : this.openAppreciationInfo(event)));
      });
    }

    this.appreciationDataLayer.forEach((feature) => this.appreciationDataLayer!.remove(feature));
    for (const ageb of agebs) {
      this.appreciationDataLayer.addGeoJson({
        type: 'Feature',
        geometry: ageb.boundary,
        properties: { cvegeo: ageb.cvegeo, score: ageb.score, explanations: ageb.explanations }
      });
    }
  }

  // "Vialidades principales y secundarias" layer — same one-shot, caller-triggered + zoom-retry
  // shape as toggleAppreciationLayer above (this hits Overpass directly, not an internal DB), but
  // additive rather than mutually exclusive with the AGEB layers: these are lines drawn over the
  // map, not polygons painted over the same AGEBs, so there's nothing to overdraw.
  toggleRoadsLayer(checked: boolean): void {
    this.showRoadsLayer.set(checked);

    if (checked) {
      this.roadsZoomRetries = 0;
      this.roadsFetchRetries = 0;
      this.loadRoadsForCurrentBounds();
      return;
    }

    this.roadsRequestId++;
    this.loadingRoads.set(false);
    this.roadsDataLayer?.forEach((feature) => this.roadsDataLayer!.remove(feature));
  }

  private loadRoadsForCurrentBounds(): void {
    const bounds = this.map?.getBounds();
    if (!bounds) return;

    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    const requestId = ++this.roadsRequestId;
    this.loadingRoads.set(true);

    this.geomarketingService.roadsInBounds(sw.lat(), sw.lng(), ne.lat(), ne.lng()).subscribe({
      next: (roads) => this.zone.run(() => {
        if (requestId !== this.roadsRequestId) return;
        this.loadingRoads.set(false);
        this.renderRoadsLayer(roads);
        this.notifyIfNoCoverage(roads);
      }),
      error: (err: { status?: number }) => this.zone.run(() => {
        if (requestId !== this.roadsRequestId) return;

        // A 400 here means the viewport is wider than IRoadNetworkService.MaxBoundsSpanDegrees —
        // same auto-zoom-and-retry courtesy as loadAppreciationForCurrentBounds's own 400 handler,
        // bounded the same way so a pathological case still falls back to the explicit message.
        if (err?.status === 400 && this.map && this.roadsZoomRetries < MapViewComponent.MaxRoadsZoomRetries) {
          this.roadsZoomRetries++;
          this.map.setZoom((this.map.getZoom() ?? 12) + 1);
          this.loadRoadsForCurrentBounds();
          return;
        }

        if (err?.status !== 400 && this.roadsFetchRetries < MapViewComponent.MaxRoadsFetchRetries) {
          this.roadsFetchRetries++;
          setTimeout(() => {
            if (requestId !== this.roadsRequestId) return;
            this.loadRoadsForCurrentBounds();
          }, MapViewComponent.RoadsFetchRetryDelayMs);
          return;
        }

        this.loadingRoads.set(false);
        this.notification.error(err?.status === 400 ? 'map.roadsTooManyZones' : 'map.roadsLoadError');
      })
    });
  }

  // An empty layer draws nothing, which reads as a broken button unless it says so.
  private notifyIfNoCoverage(items: unknown[]): void {
    if (!items.length) this.notification.info('map.noCoverageData');
  }

  private renderRoadsLayer(roads: RoadSegment[]): void {
    if (!this.map) return;

    if (!this.roadsDataLayer) {
      this.roadsDataLayer = new google.maps.Data({ map: this.map });
      this.roadsDataLayer.setStyle((feature) => {
        const classification = feature.getProperty('classification') as string;
        const color = ROAD_CLASSIFICATION_COLORS[classification] ?? DEFAULT_ROAD_COLOR;
        return { strokeColor: color, strokeWeight: 3 };
      });
    }

    this.roadsDataLayer.forEach((feature) => this.roadsDataLayer!.remove(feature));
    for (const road of roads) {
      if (road.geometry.length < 2) continue;
      this.roadsDataLayer.addGeoJson({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: road.geometry.map((p) => [p.lng, p.lat]) },
        properties: { classification: road.classification }
      });
    }
  }

  // Shows the score + per-signal breakdown (never just the bare number) — the whole point of
  // AppreciationPotentialDto.Explanations is that this heuristic is never a black box.
  private openAppreciationInfo(event: google.maps.Data.MouseEvent): void {
    if (!this.infoWindow || !event.latLng) return;

    const score = event.feature.getProperty('score') as number | null;
    const explanations = (event.feature.getProperty('explanations') as string[] | null) ?? [];

    const scoreLine =
      score === null
        ? this.translation.t('map.appreciationUnavailable')
        : this.translation.t('map.appreciationScore', { score: String(Math.round(score)) });
    const explanationLines = explanations.map((line) => `<li>${escapeHtml(line)}</li>`).join('');

    this.infoWindow.setContent(
      `<div class="appreciation-info"><strong>${scoreLine}</strong>${explanationLines ? `<ul>${explanationLines}</ul>` : ''}</div>`
    );
    this.infoWindow.setPosition(event.latLng);
    this.infoWindow.open(this.map);
  }

  // "Mapa de oportunidad" layer (Fase 1) — same one-shot, caller-triggered + zoom-retry shape as
  // toggleAppreciationLayer above (each AGEB triggers a live DENUE call server-side).
  toggleOportunidadLayer(checked: boolean): void {
    this.showOportunidadLayer.set(checked);

    if (checked) {
      if (this.showAgebLayer()) this.toggleAgebLayer(false);
      if (this.showAppreciationLayer()) this.toggleAppreciationLayer(false);
      // Saturation stays open beside it; a third sheet (POI) gives way. Its own colored zones are
      // turned off, like the other two area layers above, so two choropleths don't stack.
      if (this.showOpportunityChecklist() && this.showPoiChecklist()) {
        this.showPoiChecklist.set(false);
        this.resetPoiChecklist();
      }
      if (this.competitorDensityActive()) this.clearCompetitorDensity();
      this.closeMobileListingSheet();
      // The hardcoded default above can be a giro with no recompute yet (falls back to the live,
      // viewport-scoped percentile) — steer to an available one instead whenever there is one, so
      // opening the layer for the first time doesn't land on a hidden-from-the-picker giro.
      const available = this.oportunidadGiroOptions();
      if (available.length && !available.some((option) => option.key === this.selectedOportunidadGiro())) {
        this.selectedOportunidadGiro.set(available[0].key);
      }
      this.notification.info('map.oportunidadDisclaimer');
      this.oportunidadZoomRetries = 0;
      this.resetSheetCollapse(this.oportunidadSheetCollapsed);
      this.loadOportunidadForCurrentBounds();
      return;
    }

    this.oportunidadRequestId++;
    this.loadingOportunidad.set(false);
    this.oportunidadDataLayer?.forEach((feature) => this.oportunidadDataLayer!.remove(feature));
  }

  // Switching giro while the layer is already on re-fetches for the new giro, same as
  // selectOpportunityCategory does for competitor-density.
  selectOportunidadGiro(key: string): void {
    this.selectedOportunidadGiro.set(key);
    if (this.showOportunidadLayer()) {
      this.oportunidadZoomRetries = 0;
      this.loadOportunidadForCurrentBounds();
    }
  }

  // Direct, ungated download — a plain GET the browser can navigate to on its own, same pattern
  // viability-report-page's downloadViabilityReportPdf already uses.
  exportOportunidadCsv(): void {
    window.open(this.geomarketingService.oportunidadExportUrl(this.selectedOportunidadGiro()), '_blank');
  }

  // "Modo prospección" — the ranked/filterable list view of this same giro, instead of clicking
  // AGEB by AGEB on the map. Own route, not a mode of this component (see its own plan).
  openOportunidadProspeccion(): void {
    this.router.navigate(['/mapa-oportunidad'], { queryParams: { giro: this.selectedOportunidadGiro() } });
  }

  private loadOportunidadForCurrentBounds(): void {
    const bounds = this.map?.getBounds();
    if (!bounds) return;

    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    const requestId = ++this.oportunidadRequestId;
    this.loadingOportunidad.set(true);

    this.geomarketingService.oportunidad(this.selectedOportunidadGiro(), sw.lat(), sw.lng(), ne.lat(), ne.lng()).subscribe({
      next: (agebs) => this.zone.run(() => {
        if (requestId !== this.oportunidadRequestId) return;
        this.loadingOportunidad.set(false);
        this.renderOportunidadLayer(agebs);
        this.notifyIfNoCoverage(agebs);
      }),
      error: (err: { status?: number }) => this.zone.run(() => {
        if (requestId !== this.oportunidadRequestId) return;

        // Same auto-zoom-and-retry handling as loadAppreciationForCurrentBounds's own 400 handler
        // (GeomarketingController.MaxOportunidadAgebs), bounded the same way.
        if (err?.status === 400 && this.map && this.oportunidadZoomRetries < MapViewComponent.MaxOportunidadZoomRetries) {
          this.oportunidadZoomRetries++;
          this.map.setZoom((this.map.getZoom() ?? 12) + 1);
          this.loadOportunidadForCurrentBounds();
          return;
        }

        this.loadingOportunidad.set(false);
        this.notification.error(err?.status === 400 ? 'map.oportunidadTooManyZones' : 'map.oportunidadLoadError');
      })
    });
  }

  private renderOportunidadLayer(agebs: Oportunidad[]): void {
    if (!this.map) return;

    if (!this.oportunidadDataLayer) {
      this.oportunidadDataLayer = new google.maps.Data({ map: this.map });
      this.oportunidadDataLayer.setStyle((feature) => {
        const puntaje = feature.getProperty('puntaje') as number | null;
        const color = puntaje === null ? AGEB_UNSCORED_COLOR : oportunidadColor(puntaje);
        return { fillColor: color, fillOpacity: 0.45, strokeColor: color, strokeWeight: 1 };
      });
      this.oportunidadDataLayer.addListener('click', (event: google.maps.Data.MouseEvent) => {
        this.zone.run(() => (this.opportunityMode && event.latLng ? this.analyzeOpportunity(event.latLng) : this.openOportunidadInfo(event)));
      });
    }

    this.oportunidadDataLayer.forEach((feature) => this.oportunidadDataLayer!.remove(feature));
    for (const ageb of agebs) {
      this.oportunidadDataLayer.addGeoJson({
        type: 'Feature',
        geometry: ageb.boundary,
        properties: {
          cvegeo: ageb.cvegeo,
          puntaje: ageb.puntaje,
          demandaPercentil: ageb.demandaPercentil,
          vialidadScore: ageb.vialidadScore,
          confianza: ageb.confianza,
          explanation: ageb.explanation
        }
      });
    }
  }

  // Shows the combined puntaje, its demanda/vialidad breakdown, and the raw población/oferta
  // behind it (never just the bare number) — same "never a black box" reasoning as
  // openAppreciationInfo above. The breakdown is why puntaje alone — even with the explanation
  // sentence — wasn't enough: a visitor asked to see demanda and vialidad as separate numbers
  // instead of only the already-blended result (2026-12-07).
  // A visual fill bar reinforcing an already-visible "X/100" number — purely decorative, so it's
  // aria-hidden to avoid a screen reader announcing the same value twice (the text right next to
  // it already carries the meaning). Reuses the same look as `.puntaje-bar`/`.puntaje-bar-fill`
  // in oportunidad-prospeccion.component.css, just under the global `.oportunidad-info-*` naming
  // this popup already uses (InfoWindow content is detached from Angular's view encapsulation, so
  // it can't reach that component's scoped styles — see styles.css for the equivalent rule).
  private createOportunidadInfoBar(score: number): HTMLElement {
    const bar = document.createElement('span');
    bar.className = 'oportunidad-info-bar';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.className = 'oportunidad-info-bar-fill';
    fill.style.width = `${Math.max(0, Math.min(100, score))}%`;
    bar.appendChild(fill);
    return bar;
  }

  // Native <details>/<summary> disclosure for a score line — keyboard/screen-reader support
  // (expand/collapse, Enter/Space, native "expanded" state announcement) comes for free, unlike a
  // clickable <span> wired up with manual ARIA. `extraClass` lets the top-level "Oportunidad"
  // line keep reusing its existing `.oportunidad-info-score` CSS (font-size/color); the breakdown
  // lines don't need one, they inherit the <li>'s own styling.
  private createOportunidadScoreDisclosure(extraClass: string | null, summaryText: string, explanationText: string): HTMLDetailsElement {
    const details = document.createElement('details');
    details.className = extraClass ? `oportunidad-info-detail ${extraClass}` : 'oportunidad-info-detail';
    const summary = document.createElement('summary');
    summary.textContent = summaryText;
    details.appendChild(summary);
    const explanation = document.createElement('small');
    explanation.className = 'oportunidad-info-detail-explanation';
    explanation.textContent = explanationText;
    details.appendChild(explanation);
    return details;
  }

  private openOportunidadInfo(event: google.maps.Data.MouseEvent): void {
    if (!this.infoWindow || !event.latLng) return;

    const puntaje = event.feature.getProperty('puntaje') as number | null;
    const demandaPercentil = event.feature.getProperty('demandaPercentil') as number | null;
    const vialidadScore = event.feature.getProperty('vialidadScore') as number | null;
    const confianza = event.feature.getProperty('confianza') as number | null;
    const explanation = (event.feature.getProperty('explanation') as string | null) ?? '';

    // Real DOM nodes (not an HTML string via setContent) — same pattern openListingInfo already
    // uses for its own InfoWindow content — so the close button below can get a real click
    // listener instead of an inline-HTML onclick string. Also gives this content explicit
    // background/text colors (unlike the old bare string), so it renders the same regardless of
    // a visitor's OS/browser forced-dark-mode setting instead of inheriting Google's unstyled
    // (and therefore dark-mode-inverted) default InfoWindow chrome.
    const container = document.createElement('div');
    container.className = 'oportunidad-info';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'oportunidad-info-close';
    closeBtn.setAttribute('aria-label', this.translation.t('map.close'));
    closeBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>';
    // stopPropagation defends against the map's own 'click' listener (map-view.component.ts's
    // initMap, which also runs this.infoWindow?.close() on every map click) double-handling the
    // same event — harmless today since that listener's own opportunityMode branch doesn't apply
    // to this AGEB layer, but it's cheap insurance against two click handlers racing to react to
    // the same tap on an element this small.
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.infoWindow?.close();
    });
    container.appendChild(closeBtn);

    if (puntaje === null) {
      const scoreEl = document.createElement('strong');
      scoreEl.className = 'oportunidad-info-score';
      scoreEl.textContent = this.translation.t('map.oportunidadUnavailable');
      container.appendChild(scoreEl);
    } else {
      container.appendChild(
        this.createOportunidadScoreDisclosure(
          'oportunidad-info-score',
          this.translation.t('map.oportunidadScore', { score: String(Math.round(puntaje)) }),
          this.translation.t('map.oportunidadScoreExplanation')
        )
      );
      container.appendChild(this.createOportunidadInfoBar(puntaje));
    }

    if (confianza !== null) {
      const confidenceEl = document.createElement('small');
      confidenceEl.className = 'oportunidad-info-confidence';
      confidenceEl.textContent = this.translation.t('map.oportunidadConfidence', { confidence: String(Math.round(confianza)) });
      container.appendChild(confidenceEl);
    }

    if (demandaPercentil !== null) {
      const list = document.createElement('ul');
      list.className = 'oportunidad-info-breakdown';

      // Each breakdown's explanation sits behind a native <details>/<summary> disclosure on the
      // percentage itself — a visitor asked for this (2026-12-14) instead of the explanation
      // always showing, which made the popup too long to scan at a glance. The fill bar stays
      // outside the <details> (a sibling), so it's still visible at a glance without expanding —
      // only the TEXT explanation is what's hidden until clicked.
      const demandaLi = document.createElement('li');
      demandaLi.appendChild(
        this.createOportunidadScoreDisclosure(
          null,
          this.translation.t('map.oportunidadDemandaBreakdown', { score: String(Math.round(demandaPercentil)) }),
          this.translation.t('map.oportunidadDemandaExplanation')
        )
      );
      demandaLi.appendChild(this.createOportunidadInfoBar(demandaPercentil));
      list.appendChild(demandaLi);

      const vialidadLi = document.createElement('li');
      if (vialidadScore === null) {
        const vialidadUnavailable = document.createElement('span');
        vialidadUnavailable.textContent = this.translation.t('map.oportunidadVialidadUnavailable');
        vialidadLi.appendChild(vialidadUnavailable);
      } else {
        vialidadLi.appendChild(
          this.createOportunidadScoreDisclosure(
            null,
            this.translation.t('map.oportunidadVialidadBreakdown', { score: String(Math.round(vialidadScore)) }),
            this.translation.t('map.oportunidadVialidadScale')
          )
        );
        vialidadLi.appendChild(this.createOportunidadInfoBar(vialidadScore));
      }
      list.appendChild(vialidadLi);

      container.appendChild(list);
    }

    const explanationEl = document.createElement('p');
    explanationEl.className = 'oportunidad-info-explanation';
    explanationEl.textContent = explanation;
    container.appendChild(explanationEl);

    this.infoWindow.setContent(container);
    this.infoWindow.setPosition(event.latLng);
    this.infoWindow.open(this.map);
  }

  // One-shot, caller-triggered fetch for the opt-in competitor-density layer — unlike
  // showAgebLayer's own loadAgebsForCurrentBounds, this does NOT refetch on every pan/zoom (see
  // GeomarketingController.GetCompetitorDensity's own reasoning: each AGEB costs a DENUE call,
  // so an automatic on-pan layer here would spend that budget far faster than the plain
  // socioeconomic layer does). Requires a selected opportunity category, since the competitor
  // count is always for one specific business type.
  loadCompetitorDensity(): void {
    this.competitorDensityZoomRetries = 0;
    this.fetchCompetitorDensity();
  }

  private fetchCompetitorDensity(): void {
    if (!this.map) return;
    const categoryKey = this.selectedOpportunityCategory();
    if (!categoryKey) return;
    const config = OPPORTUNITY_CATEGORIES.find((c) => c.key === categoryKey)!;
    const bounds = this.map.getBounds();
    if (!bounds) return;
    const rules = this.opportunityRules(config);
    if (!rules) return;
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();

    // Switching categories now re-fetches automatically (see selectOpportunityCategory) instead
    // of requiring the visitor to toggle the layer off and on, so two requests can be in flight
    // at once if they switch again before the first one lands. Without this token, whichever
    // response arrives last wins the render — not necessarily the one for the category currently
    // selected — so a stale response landing after a newer one must be dropped.
    const requestToken = ++this.competitorDensityRequestToken;

    this.loadingCompetitorDensity.set(true);
    this.geomarketingService
      .competitorDensity(config.denueSearchTerm, rules.radiusMeters, sw.lat(), sw.lng(), ne.lat(), ne.lng())
      .subscribe({
        next: (agebs) =>
          this.zone.run(() => {
            if (requestToken !== this.competitorDensityRequestToken) return;
            this.loadingCompetitorDensity.set(false);
            this.competitorDensityActive.set(true);
            this.renderCompetitorDensityLayer(agebs, rules.goodMaxCount, rules.moderateMaxCount);
            this.notifyIfNoCoverage(agebs);
          }),
        error: (err: { status?: number }) =>
          this.zone.run(() => {
            if (requestToken !== this.competitorDensityRequestToken) return;

            // A 400 here specifically means the viewport has too many AGEBs for this layer's own
            // cap (GeomarketingController.MaxCompetitorDensityAgebs) — same fix as the
            // appreciation-potential layer's own 400 handler: zoom in one level toward the map's
            // current center and retry automatically instead of just erroring, bounded by
            // MaxCompetitorDensityZoomRetries so a pathologically AGEB-dense area can't loop
            // forever.
            if (err?.status === 400 && this.map && this.competitorDensityZoomRetries < MapViewComponent.MaxCompetitorDensityZoomRetries) {
              this.competitorDensityZoomRetries++;
              this.map.setZoom((this.map.getZoom() ?? 12) + 1);
              this.fetchCompetitorDensity();
              return;
            }

            this.loadingCompetitorDensity.set(false);
            this.notification.error(err?.status === 400 ? 'map.competitorDensityTooManyZones' : 'map.competitorDensityError');
          })
      });
  }

  clearCompetitorDensity(): void {
    this.competitorDensityActive.set(false);
    this.competitorDensityLayer?.forEach((feature) => this.competitorDensityLayer!.remove(feature));
  }

  private renderCompetitorDensityLayer(agebs: AgebCompetitorDensity[], goodMaxCount: number, moderateMaxCount: number): void {
    if (!this.map) return;

    if (!this.competitorDensityLayer) {
      this.competitorDensityLayer = new google.maps.Data({ map: this.map });
      this.competitorDensityLayer.addListener('click', (event: google.maps.Data.MouseEvent) => {
        this.zone.run(() => {
          if (!this.infoWindow || !event.latLng) return;
          const count = event.feature.getProperty('competitorCount') as number | null;
          const content =
            count === null
              ? this.translation.t('map.competitorDensityUnavailable')
              : this.translation.t('map.competitorDensityCount', { count: String(count) });
          this.infoWindow.setContent(`<div>${content}</div>`);
          this.infoWindow.setPosition(event.latLng);
          this.infoWindow.open(this.map);
        });
      });
    }

    // Re-applied on every render (not just at creation) — each category has its own
    // good/moderate thresholds, so switching categories must re-color the layer against the
    // newly selected one, not keep whichever category first created it.
    this.competitorDensityLayer.setStyle((feature) => {
      const count = feature.getProperty('competitorCount') as number | null;
      const color =
        count === null ? AGEB_UNSCORED_COLOR : count <= goodMaxCount ? '#15803d' : count <= moderateMaxCount ? '#b45309' : '#b91c1c';
      return { fillColor: color, fillOpacity: 0.45, strokeColor: color, strokeWeight: 1 };
    });

    this.competitorDensityLayer.forEach((feature) => this.competitorDensityLayer!.remove(feature));
    for (const ageb of agebs) {
      this.competitorDensityLayer.addGeoJson({
        type: 'Feature',
        geometry: ageb.boundary,
        properties: { cvegeo: ageb.cvegeo, competitorCount: ageb.competitorCount }
      });
    }
  }

  // Reuses the same population-density lookup and popup content shape as the opportunity tool's
  // drawOpportunityCircle (see SOCIOECONOMIC_LEVEL_LABEL_KEYS and the map.opportunity* i18n
  // keys) — an AGEB click is asking the same question ("what's the density/level here?"), just
  // triggered by clicking a shaded zone instead of running a business-count analysis first.
  private openAgebInfo(event: google.maps.Data.MouseEvent): void {
    if (!this.infoWindow || !event.latLng) return;
    const requestId = ++this.infoWindowGeneration;
    this.infoWindowShowsOpportunity = false;

    const position = { lat: event.latLng.lat(), lng: event.latLng.lng() };
    firstValueFrom(this.geomarketingService.populationDensity(position.lat, position.lng))
      .catch(() => null)
      .then((population) => {
        if (!population || requestId !== this.infoWindowGeneration) return;

        const densityLine = this.translation.t('map.opportunityPopulationDensity', {
          density: Math.round(population.densityPerSqKm).toLocaleString(),
          year: population.censusYear
        });
        const levelKey = population.estimatedSocioeconomicLevel
          ? SOCIOECONOMIC_LEVEL_LABEL_KEYS[population.estimatedSocioeconomicLevel]
          : null;
        const levelLine = levelKey
          ? `<br>${this.translation.t('map.opportunitySocioeconomicLevel', { level: this.translation.t(levelKey) })}`
          : '';

        this.infoWindow!.setContent(`<div class="opportunity-info">${densityLine}${levelLine}</div>`);
        this.infoWindow!.setPosition(position);
        this.infoWindow!.open(this.map);
      });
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
    const propertyType = this.propertyTypeFilter();
    const minBd = this.minBeds();
    const minBa = this.minBaths();

    this.savedSearchService
      .create({
        name,
        listingType: type === 'all' ? undefined : type,
        propertyType: propertyType === 'all' ? undefined : propertyType,
        minPrice: this.minPrice() ?? undefined,
        maxPrice: this.maxPrice() ?? undefined,
        minBedrooms: minBd === 'any' ? undefined : minBd,
        minBathrooms: minBa === 'any' ? undefined : minBa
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

  toggleAiSearchForm(): void {
    this.showAiSearchForm.update((v) => !v);
  }

  setAiSearchQuery(value: string): void {
    this.aiSearchQuery.set(value);
    // A new query invalidates whatever the last one's interpretation said — cleared immediately
    // rather than left to look like it still describes the box's current contents.
    this.aiSearchInterpretation.set(null);
  }

  // Natural-language search box: sends the typed query to the backend's AI parser and applies
  // whatever it understood to the map's own existing filters (typeFilter, propertyTypeFilter,
  // minPrice/maxPrice, minBeds/minBaths) plus the plain search box for a mentioned city/colonia —
  // exactly the filters a visitor could already set by hand, never a parallel/separate filter path.
  runAiSearch(): void {
    const query = this.aiSearchQuery().trim();
    if (!query || this.aiSearchLoading()) return;

    this.aiSearchLoading.set(true);
    this.listingService.parseMapSearch(query).subscribe({
      next: (result) => {
        this.aiSearchLoading.set(false);

        if (result.listingType) this.typeFilter.set(result.listingType);
        if (result.propertyType) this.propertyTypeFilter.set(result.propertyType);
        if (result.minPrice !== null) this.minPrice.set(result.minPrice);
        if (result.maxPrice !== null) this.maxPrice.set(result.maxPrice);
        if (result.minPrice !== null || result.maxPrice !== null) this.syncPriceInputDisplays();
        // Clamped to the dropdowns' own highest option (see map-view.component.html) — "6+
        // recámaras" has nowhere else to go, and silently dropping it would ignore a filter the
        // visitor clearly asked for.
        if (result.minBedrooms !== null) this.minBeds.set(Math.min(result.minBedrooms, 4));
        if (result.minBathrooms !== null) this.minBaths.set(Math.min(result.minBathrooms, 3));

        if (result.city) {
          this.onSearchChange(result.city);
          this.searchAddress();
        }

        // "Understood" means ANY filter came back, not just interpretation specifically — the
        // model can in principle fill a filter without also filling interpretation (they're
        // independent optional fields in the tool schema), and that's still a real match the
        // visitor shouldn't see contradicted by an error toast.
        const understood =
          result.listingType ||
          result.propertyType ||
          result.minPrice !== null ||
          result.maxPrice !== null ||
          result.minBedrooms !== null ||
          result.minBathrooms !== null ||
          result.city ||
          result.interpretation;

        if (result.interpretation) {
          this.aiSearchInterpretation.set(result.interpretation);
        } else if (!understood) {
          this.notification.error('map.aiSearchNotUnderstood');
        }
      },
      error: () => {
        this.aiSearchLoading.set(false);
        this.notification.error('map.aiSearchError');
      }
    });
  }

  toggleMoreFilters(): void {
    this.showMoreFilters.update((v) => !v);
  }

  setMobileView(view: 'map' | 'results'): void {
    this.mobileView.set(view);

    // The map pane is toggled with plain CSS display:none (not *ngIf) so the map instance and
    // its markers survive switching tabs — but Google Maps reads its container's size once,
    // when told to, not on every reflow. A container that was display:none (0×0) when the map
    // was first built, or during the time it was hidden, leaves the map stuck at that stale
    // size — visible as grey tiles or a map that doesn't fill its pane — until something tells
    // it to re-measure. google.maps.event.trigger(..., 'resize') is exactly that, and panning
    // back to the last known center after it keeps the viewport from drifting when the resize
    // itself shifts what's visible.
    if (view === 'map' && this.map) {
      const center = this.map.getCenter();
      google.maps.event.trigger(this.map, 'resize');
      if (center) this.map.setCenter(center);
    }
  }

  openMobileFilters(): void {
    this.mobileFiltersOpen.set(true);
  }

  closeMobileFilters(): void {
    this.mobileFiltersOpen.set(false);
  }

  // "Aplicar filtros" on the mobile filters page — the fields already apply live (same signals
  // the desktop inline filters write to), so this just takes the visitor back to their results.
  applyMobileFilters(): void {
    this.mobileFiltersOpen.set(false);
  }

  resetFilters(): void {
    this.typeFilter.set('all');
    this.propertyTypeFilter.set('all');
    this.viabilityFilter.set('all');
    this.cornerLotFilter.set('all');
    this.vialidadFilter.set('all');
    this.fundingFilter.set('all');
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.minBeds.set('any');
    this.minBaths.set('any');
    this.companyFilter.set('');
    this.selectMunicipality('');
    this.clearFreehandShape();

    // The price inputs are deliberately uncontrolled (see applyCurrencyMask's own comment on
    // caret handling), so clearing minPrice/maxPrice above doesn't touch their displayed text —
    // done here directly instead. Both the desktop inline filters and the mobile filters page
    // render their own copy of these fields, so this clears whichever is currently in the DOM.
    document.querySelectorAll<HTMLInputElement>('.price-input').forEach((input) => (input.value = ''));
  }

  toggleFavorite(listingId: string): void {
    this.favorites.toggle(listingId);
  }

  toggleCompare(listingId: string): void {
    this.comparison.toggle(listingId);
  }

  onCardHover(listingId: string): void {
    this.listingMarkers.get(listingId)?.setAnimation(google.maps.Animation.BOUNCE);
  }

  onCardLeave(listingId: string): void {
    this.listingMarkers.get(listingId)?.setAnimation(null);
  }
}
