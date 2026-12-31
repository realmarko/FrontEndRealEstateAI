import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PagedResult } from '../models/paged-result.model';

export interface BusinessDensity {
  count: number;
  // How many of count were verified by hand (business-density only).
  verifiedCount?: number;
  // places-count only: Google was not asked, so count says nothing.
  notAsked?: boolean;
  // The businesses behind count.
  places?: PoiPlace[];
}

export interface NearbySchool {
  name: string;
  vicinity?: string;
  rating?: number;
  distanceKm: number;
}

// One marker for the map's POI checklist layer — see GeomarketingController.PoiCategory.
export interface PoiPlace {
  name: string;
  lat: number;
  lng: number;
}

// Mirrors the backend's SocioeconomicLevel enum by name — named and exported (rather than left
// inline) so a Record built over it, like SOCIOECONOMIC_LEVEL_LABEL_KEYS in map-view.component.ts,
// gets compile-time exhaustiveness checking if a level is ever added or renamed, the same way
// FundingMethod/PurchaseTimeline already do for FUNDING_METHOD_KEYS/TIMELINE_KEYS.
export type SocioeconomicLevel = 'Bajo' | 'MedioBajo' | 'Medio' | 'MedioAlto' | 'Alto';

export interface PopulationDensity {
  population: number;
  areaSqKm: number;
  densityPerSqKm: number;
  censusYear: number;
  // Proxy estimated from public INEGI Census indicators, not the commercial AMAI NSE
  // classification — see SocioeconomicLevel on the backend. Null when the AGEB has too little
  // source data to estimate.
  socioeconomicScore: number | null;
  estimatedSocioeconomicLevel: SocioeconomicLevel | null;
}

export interface MunicipalityListItem {
  cvegeo: string;
  name: string;
  stateName: string;
}

export interface StateListItem {
  code: string;
  name: string;
}

// Raw GeoJSON Geometry as the backend's GeoJsonWriter produces it — coordinates are [lng, lat]
// pairs per the GeoJSON spec (opposite order from google.maps.LatLngLiteral), one ring deeper for
// MultiPolygon than Polygon. See toLatLngPaths in map-view.component.ts for the conversion.
export interface GeoJsonPolygonGeometry {
  type: 'Polygon';
  coordinates: number[][][];
}
export interface GeoJsonMultiPolygonGeometry {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}
export type GeoJsonGeometry = GeoJsonPolygonGeometry | GeoJsonMultiPolygonGeometry;

export interface MunicipalityBoundary {
  cvegeo: string;
  name: string;
  boundary: GeoJsonGeometry;
}

export interface AgebBoundary {
  cvegeo: string;
  boundary: GeoJsonGeometry;
  estimatedSocioeconomicLevel: SocioeconomicLevel | null;
}

export interface AgebCompetitorDensity {
  cvegeo: string;
  boundary: GeoJsonGeometry;
  // null means the DENUE lookup failed for this one AGEB — distinct from a genuine 0.
  competitorCount: number | null;
}

export interface AppreciationPotential {
  cvegeo: string;
  boundary: GeoJsonGeometry;
  // null means no signal had enough data for this AGEB — distinct from a genuine low score.
  score: number | null;
  // One human-readable line per signal that contributed to score — shown in the info window so
  // the number is never a black box.
  explanations: string[];
}

// One OSM way segment for the "Vialidades principales y secundarias" layer — see
// GeomarketingController.GetRoads / RoadSegmentDto. classification is always one of the two
// Spanish labels used by ViabilityReportPageComponent's own road legend ("Avenida/carretera
// principal" / "Avenida secundaria"), since the backend query only asks Overpass for those two.
export interface RoadSegment {
  name: string | null;
  classification: string;
  geometry: { lat: number; lng: number }[];
}

// The admin-editable knobs behind Puntaje/Huff — see GeomarketingController.OportunidadSettingsDto.
export interface OportunidadSettings {
  vialidadWeight: number;
  huffDistanceDecayExponent: number;
  huffMinDistanceMeters: number;
  updatedAt: string;
}

// "Mapa de oportunidad" v1 — see GeomarketingController.GetOportunidad. puntaje blends a 75%
// within-viewport "habitantes por tienda" percentile (not city-wide — no precomputed table in v1,
// see the backend's own comment on OportunidadService) with vialidadScore's 25% weight when both
// are available, falling back to the demand percentile alone otherwise; confianza is 0-100, lower
// when few neighbor AGEBs had population data or the DENUE lookup for this AGEB failed. puntaje
// and confianza both null together means this AGEB had no neighbor population to rank with at all.
export interface Oportunidad {
  cvegeo: string;
  boundary: GeoJsonGeometry;
  puntaje: number | null;
  // The 75%-weighted demand percentile on its own (pre-blend) — same nullability as puntaje
  // (both come from the same within-viewport ranking). Lets a caller show demand/vialidad as
  // separate numbers instead of only the combined puntaje.
  demandaPercentil: number | null;
  confianza: number | null;
  poblacionVecindad: number | null;
  ofertaVecindad: number | null;
  // Informational only — how many of ofertaVecindad's own competitors fall inside the exact
  // neighborhood polygon rather than just within the radius. Never drives puntaje/confianza/huff.
  // Already folded into the server-built explanation text when it differs from ofertaVecindad, so
  // this exists for completeness, not a UI it currently drives on its own.
  ofertaEnPoligono: number | null;
  // Informational only — how many of ofertaVecindad's own competitors are this giro's own chain
  // (cannibalization, not real competition). Only ever non-null for the handful of giros tied to
  // one specific brand (Oxxo, Tiendas 3B, Neto, Bara, Waldo's). Already folded into the
  // server-built explanation text when greater than 0, so this exists for completeness, not a UI
  // it currently drives on its own.
  sameBrandNearby: number | null;
  // "google_places" when DENUE had nothing registered and Google Places is what actually found
  // ofertaVecindad; null when DENUE itself answered. Already folded into the server-built
  // explanation text, so this exists for completeness, not a UI it currently drives.
  ofertaDataSource: string | null;
  // Huff (1964) gravity-model estimate of how many of poblacionVecindad would realistically pick a
  // NEW store here over the real competitors ofertaVecindad only counts — distance-weighted, not a
  // flat per-competitor split. demandaPercentil is this value ranked into a percentile; this is the
  // raw number behind it. Same nullability as demandaPercentil.
  huffCapturedDemand: number | null;
  // 0/50/100 — real vialidad principal and/or transporte público nearby (OSM/Overpass). Null
  // means the check failed/timed out, not "no vialidad" (see backend's own comment).
  vialidadScore: number | null;
  explanation: string;
}

// One row of "modo prospección" (oportunidadProspeccion) — same fields as Oportunidad minus the
// polygon (a list row never needs it — lat/lng is the AGEB's centroid, enough for a "ver en mapa"
// link) plus municipio, already resolved server-side.
export interface OportunidadProspeccionRow {
  cvegeo: string;
  municipio: string;
  lat: number;
  lng: number;
  puntaje: number | null;
  confianza: number | null;
  demandaPercentil: number | null;
  vialidadScore: number | null;
  poblacionVecindad: number | null;
  ofertaVecindad: number | null;
  ofertaEnPoligono: number | null;
  sameBrandNearby: number | null;
  huffCapturedDemand: number | null;
  explanation: string;
}

// Single-point counterpart to AppreciationPotential — same score/explanations, no cvegeo/boundary
// (a caller asking about one property's location, like the comparison page, doesn't need the
// AGEB's own id or full polygon).
export interface AppreciationPotentialAtPoint {
  score: number | null;
  explanations: string[];
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

// Result for a freehand-drawn area's population/business-count estimate — see
// GeomarketingController.AreaDemographics. Both counts are null when their own data source has
// nothing for this area (no imported AGEB, or the DENUE lookup itself failed), shown distinct
// from a genuine 0.
export interface AreaDemographics {
  estimatedPopulation: number | null;
  agebCount: number;
  censusYear: number | null;
  // Only within businessRadiusMeters of the drawn shape's centroid, NOT the whole drawn shape —
  // see GeomarketingController.AreaDemographicsBusinessRadiusMeters's own comment for why.
  businessCount: number | null;
  businessRadiusMeters: number;
  areaSqKm: number;
}

@Injectable({ providedIn: 'root' })
export class GeomarketingService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/geomarketing`;

  // Fetched once here (root-scoped service, so this constructor runs once per app load) and
  // cached in a signal — same pattern as LandUseCategoryService.categories. Previously each
  // caller (listing-form, map-view) fetched its own copy in its own constructor, so every
  // navigation to /listings/new or /map re-fetched both lists from the backend despite the
  // comments on listStates/listMunicipalities below claiming callers already cached them — they
  // didn't actually do so until now.
  private readonly statesSignal = signal<StateListItem[]>([]);
  readonly states = this.statesSignal.asReadonly();

  private readonly municipalitiesSignal = signal<MunicipalityListItem[]>([]);
  readonly municipalities = this.municipalitiesSignal.asReadonly();

  // Giro keys (BusinessTypeCriteria.Key) that already have a region-wide OportunidadRecomputeService
  // run behind them — see GeomarketingController.GetAvailableOportunidadGiros. The map's giro
  // picker filters to only these, so a visitor never lands on a giro that would silently fall back
  // to the live, viewport-scoped percentile (see Oportunidad.demandaPercentil's own comment).
  private readonly availableOportunidadGirosSignal = signal<string[]>([]);
  readonly availableOportunidadGiros = this.availableOportunidadGirosSignal.asReadonly();

  private readonly oportunidadComputedDatesSignal = signal<Record<string, string>>({});
  readonly oportunidadComputedDates = this.oportunidadComputedDatesSignal.asReadonly();

  constructor() {
    this.listStates().subscribe((list) => this.statesSignal.set(list));
    this.listMunicipalities().subscribe((list) => this.municipalitiesSignal.set(list));
    this.http
      .get<string[]>(`${this.apiUrl}/oportunidad/available-giros`)
      .subscribe((keys) => this.availableOportunidadGirosSignal.set(keys));
    // Only a caption on the map: if it fails, the date just isn't shown.
    this.http
      .get<Record<string, string>>(`${this.apiUrl}/oportunidad/computed-dates`)
      .subscribe({ next: (dates) => this.oportunidadComputedDatesSignal.set(dates), error: () => {} });
  }

  // Counts INEGI DENUE-registered businesses matching searchTerm within radiusMeters of
  // (lat, lng) — see GeomarketingController.BusinessDensity. Proxied through our own backend
  // (not called directly from here) so INEGI's token never reaches the browser.
  businessDensity(searchTerm: string, lat: number, lng: number, radiusMeters: number): Observable<BusinessDensity> {
    return this.http.get<BusinessDensity>(`${this.apiUrl}/business-density`, {
      params: { searchTerm, lat: String(lat), lng: String(lng), radiusMeters: String(radiusMeters) }
    });
  }

  // Real 2020-census population of the INEGI AGEB containing (lat, lng) — see
  // GeomarketingController.PopulationDensity. 404s where no AGEB has been imported yet (today,
  // outside Puebla state); callers should treat that as "unavailable", not an error.
  // Nearby schools for a listing's own location — see GeomarketingController.NearbySchools.
  // Proxied through our own backend (not called directly from here via the client-side
  // google.maps.places.PlacesService) so the lookup can be cached in Postgres instead of paying
  // for the same search again on every single listing-detail page view.
  nearbySchools(lat: number, lng: number): Observable<NearbySchool[]> {
    return this.http.get<NearbySchool[]>(`${this.apiUrl}/nearby-schools`, {
      params: { lat: String(lat), lng: String(lng) }
    });
  }

  // Google Places count for the opportunity-analysis tool's own fallback/companion source — see
  // GeomarketingController.PlacesCount. Proxied through our own backend (not called directly via
  // a client-side google.maps.places.PlacesService, same reasoning as nearbySchools above) so the
  // same spot only pays for this once in 30 days no matter how many visitors re-check it.
  placesCount(searchTerm: string, lat: number, lng: number, radiusMeters: number): Observable<BusinessDensity> {
    return this.http.get<BusinessDensity>(`${this.apiUrl}/places-count`, {
      params: { searchTerm, lat: String(lat), lng: String(lng), radiusMeters: String(radiusMeters) }
    });
  }

  // Markers for one POI checklist category (schools/pharmacies/OXXO/etc.) within radiusMeters of
  // (lat, lng) — see GeomarketingController.PoiCategory. Same backend-cached proxy reasoning as
  // placesCount above; category is one of PoiCategoryKey's own keys (map-view.component.ts),
  // which the backend maps to its own fixed search text rather than accepting one from the client.
  poiCategory(category: string, lat: number, lng: number, radiusMeters: number): Observable<PoiPlace[]> {
    return this.http.get<PoiPlace[]>(`${this.apiUrl}/poi-category`, {
      params: { category, lat: String(lat), lng: String(lng), radiusMeters: String(radiusMeters) }
    });
  }

  populationDensity(lat: number, lng: number): Observable<PopulationDensity> {
    return this.http.get<PopulationDensity>(`${this.apiUrl}/population-density`, {
      params: { lat: String(lat), lng: String(lng) }
    });
  }

  // Small, near-static list (217 rows for Puebla today). Prefer the `municipalities` signal
  // above, which already holds this — this raw HTTP call exists for that signal's own initial
  // fetch and isn't meant to be called a second time per component.
  listMunicipalities(): Observable<MunicipalityListItem[]> {
    return this.http.get<MunicipalityListItem[]>(`${this.apiUrl}/municipalities`);
  }

  // All 32 Mexican states — static reference data. Prefer the `states` signal above, which
  // already holds this — this raw HTTP call exists for that signal's own initial fetch and isn't
  // meant to be called a second time per component.
  listStates(): Observable<StateListItem[]> {
    return this.http.get<StateListItem[]>(`${this.apiUrl}/states`);
  }

  getMunicipalityBoundary(cvegeo: string): Observable<MunicipalityBoundary> {
    return this.http.get<MunicipalityBoundary>(`${this.apiUrl}/municipalities/${cvegeo}/boundary`);
  }

  // AGEBs intersecting the given viewport — see GeomarketingController.ListAgebsInBounds.
  agebsInBounds(swLat: number, swLng: number, neLat: number, neLng: number): Observable<AgebBoundary[]> {
    return this.http.get<AgebBoundary[]>(`${this.apiUrl}/agebs`, {
      params: { swLat: String(swLat), swLng: String(swLng), neLat: String(neLat), neLng: String(neLng) }
    });
  }

  // Same AGEBs as agebsInBounds, each with a DENUE competitor count at its centroid instead of a
  // socioeconomic level — the opt-in "mapa de color competitivo" layer (see
  // GeomarketingController.GetCompetitorDensity). Caller-triggered, not refetched on every pan —
  // each AGEB's own DENUE count is cached 24h server-side, so re-opening the same area again is
  // effectively free.
  competitorDensity(searchTerm: string, radiusMeters: number, swLat: number, swLng: number, neLat: number, neLng: number): Observable<AgebCompetitorDensity[]> {
    return this.http.get<AgebCompetitorDensity[]>(`${this.apiUrl}/competitor-density`, {
      params: {
        searchTerm,
        radiusMeters: String(radiusMeters),
        swLat: String(swLat),
        swLng: String(swLng),
        neLat: String(neLat),
        neLng: String(neLng)
      }
    });
  }

  // Same AGEBs as agebsInBounds, each scored for 2-year appreciation potential instead of a
  // socioeconomic level — see GeomarketingController.GetAppreciationPotential. Opt-in layer, not
  // refetched on every pan (same reasoning as competitorDensity above).
  appreciationPotential(swLat: number, swLng: number, neLat: number, neLng: number): Observable<AppreciationPotential[]> {
    return this.http.get<AppreciationPotential[]>(`${this.apiUrl}/appreciation-potential`, {
      params: { swLat: String(swLat), swLng: String(swLng), neLat: String(neLat), neLng: String(neLng) }
    });
  }

  // Primary/secondary road segments (OpenStreetMap/Overpass) inside the viewport — the "Vialidades
  // principales y secundarias" layer (GeomarketingController.GetRoads). Opt-in, one-shot like
  // appreciationPotential above (this hits Overpass directly, not an internal DB), with a much
  // smaller viewport cap — a 400 here means "zoom in further", not "too many AGEBs".
  roadsInBounds(swLat: number, swLng: number, neLat: number, neLng: number): Observable<RoadSegment[]> {
    return this.http.get<RoadSegment[]>(`${this.apiUrl}/roads`, {
      params: { swLat: String(swLat), swLng: String(swLng), neLat: String(neLat), neLng: String(neLng) }
    });
  }

  // Same score as appreciationPotential, for a single property's location instead of a map
  // viewport — see GeomarketingController.GetAppreciationPotentialAtPoint. 404s outside imported
  // AGEB coverage (today, outside Puebla/Tlaxcala); callers should treat that as "unavailable".
  appreciationPotentialAtPoint(lat: number, lng: number): Observable<AppreciationPotentialAtPoint> {
    return this.http.get<AppreciationPotentialAtPoint>(`${this.apiUrl}/appreciation-potential-at-point`, {
      params: { lat: String(lat), lng: String(lng) }
    });
  }

  // Same AGEBs as agebsInBounds, each with a "habitantes por tienda del giro" opportunity score
  // instead of a socioeconomic level — see GeomarketingController.GetOportunidad. Opt-in layer,
  // not refetched on every pan (same reasoning as competitorDensity/appreciationPotential above).
  oportunidad(giro: string, swLat: number, swLng: number, neLat: number, neLng: number): Observable<Oportunidad[]> {
    return this.http.get<Oportunidad[]>(`${this.apiUrl}/oportunidad`, {
      params: { giro, swLat: String(swLat), swLng: String(swLng), neLat: String(neLat), neLng: String(neLng) }
    });
  }

  // The tunable knobs behind Puntaje/Huff — see GeomarketingController.GetOportunidadSettings's
  // own comment. Read fresh each call (not cached in a signal like states/municipalities above):
  // only the admin settings page calls these, not every map load, so there's no repeat-fetch cost
  // worth caching against.
  getOportunidadSettings(): Observable<OportunidadSettings> {
    return this.http.get<OportunidadSettings>(`${this.apiUrl}/oportunidad/settings`);
  }

  // updatedAt is server-assigned (read-only) — omitted from the parameter type so a caller can't
  // mistake it for something this PUT reads, the way OportunidadSettingsUpdateDto's own shape
  // (no UpdatedAt field) already makes clear on the backend.
  updateOportunidadSettings(settings: Omit<OportunidadSettings, 'updatedAt'>): Observable<OportunidadSettings> {
    return this.http.put<OportunidadSettings>(`${this.apiUrl}/oportunidad/settings`, settings);
  }

  // A plain GET URL (not an Observable/Blob) — the caller just navigates the browser to it (same
  // pattern viability-report-page's own PDF download already uses), since this is a public,
  // ungated file download, not something that needs an HttpClient round trip through this service.
  oportunidadExportUrl(giro: string): string {
    return `${this.apiUrl}/oportunidad/export?giro=${encodeURIComponent(giro)}`;
  }

  // "Modo prospección" — the same precomputed data as oportunidadExportUrl's CSV, as a ranked,
  // filterable, paginated list instead — see GeomarketingController.GetOportunidadProspeccion.
  // Not cached: filters/page change on every call, unlike the near-static signals above.
  oportunidadProspeccion(
    giro: string,
    options: { municipio?: string; minPuntaje?: number; page: number; pageSize: number }
  ): Observable<PagedResult<OportunidadProspeccionRow>> {
    const params: Record<string, string> = {
      giro,
      page: String(options.page),
      pageSize: String(options.pageSize)
    };
    if (options.municipio) params['municipio'] = options.municipio;
    if (options.minPuntaje !== undefined) params['minPuntaje'] = String(options.minPuntaje);

    return this.http.get<PagedResult<OportunidadProspeccionRow>>(`${this.apiUrl}/oportunidad/prospeccion`, { params });
  }

  // Population + DENUE business-count estimate for a freehand-drawn shape — see
  // GeomarketingController.AreaDemographics. Same drawn-points payload shape as
  // ListingService.getCma, sent as a POST (not a query string) for the same reason: up to 500
  // points would be an unwieldy URL.
  areaDemographics(points: LatLngPoint[]): Observable<AreaDemographics> {
    return this.http.post<AreaDemographics>(`${this.apiUrl}/area-demographics`, { points });
  }
}
