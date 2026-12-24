import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

// Just enough of BusinessTypeCriteriaDto to populate a "viable para [giro]" filter — Key is what
// Listing.viableForBusinessTypes stores and what the filter matches against; DisplayName is only
// ever shown to a visitor.
export interface BusinessTypeCriteriaOption {
  key: string;
  displayName: string;
}

// Full BusinessTypeCriteriaDto shape, same GET /api/business-type-criteria endpoint as `options`
// above (public, no auth needed) — only the admin-only "Criterios de viabilidad por giro" panel
// on /propiedades reads the extra fields, so it's fetched on demand (fetchDetailed) rather than
// eagerly into a root signal like `options`.
export interface BusinessTypeCriteriaDetail extends BusinessTypeCriteriaOption {
  id: number;
  minFrontageMeters: number;
  minLotSizeSqm: number;
  maxLotSizeSqm: number | null;
  prefersCornerLot: boolean | null;
  prefersPrimaryRoadAccess: boolean;
  requiresPavedStreetAccess: boolean;
  requiresThroughTraffic: boolean;
  prefersHighTraffic: boolean | null;
  populationRadiusKm: number | null;
  minPopulationInRadius: number | null;
  competitorExclusionRadiusMeters: number | null;
  minCusRatio: number | null;
  minBuildingHeightMeters: number | null;
  minParkingSpaces: number | null;
  requiresRegularShape: boolean | null;
  acceptableLandUseCategories: string;
  notes: string;
  usesGooglePlaces: boolean;
  saturationGoodMax: number | null;
  saturationModerateMax: number | null;
  benefitsFromNearbyResidentialGrowth: boolean;
  anchorCategoryKeys: string | null;
  minAnchorsNearby: number | null;
  huffDistanceDecayExponentOverride: number | null;
  ownBrandNames: string | null;
}

@Injectable({ providedIn: 'root' })
export class BusinessTypeCriteriaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/business-type-criteria`;

  fetchDetailed() {
    return this.http.get<BusinessTypeCriteriaDetail[]>(this.apiUrl);
  }

  // The API replaces every field, so callers send the whole giro. The shared list is updated too,
  // so /mapa uses the new radius without a reload.
  update(criterion: BusinessTypeCriteriaDetail) {
    return this.http
      .put<BusinessTypeCriteriaDetail>(`${this.apiUrl}/${criterion.id}`, criterion)
      .pipe(tap((saved) => this.optionsSignal.update((list) => list.map((c) => (c.id === saved.id ? saved : c)))));
  }

  // Fetched once (root-scoped, same reasoning as LandUseCategoryService) — both /mapa and
  // /propiedades populate their own "viable para" filter dropdown from this same signal instead
  // of each firing its own request.
  // Typed as the full detail (the endpoint already returns it) so /mapa can also read each giro's
  // competitorExclusionRadiusMeters without a second request.
  private readonly optionsSignal = signal<BusinessTypeCriteriaDetail[]>([]);
  readonly options = this.optionsSignal.asReadonly();

  constructor() {
    this.http
      .get<BusinessTypeCriteriaDetail[]>(this.apiUrl)
      // The API returns these in Id/insertion order (whatever order giros were added to the
      // catalog), not a meaningful order for a dropdown a visitor scans alphabetically.
      .subscribe((list) => this.optionsSignal.set([...list].sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))));
  }
}
