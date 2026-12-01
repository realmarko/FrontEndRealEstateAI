import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';

// Just enough of BusinessTypeCriteriaDto to populate a "viable para [giro]" filter — Key is what
// Listing.viableForBusinessTypes stores and what the filter matches against; DisplayName is only
// ever shown to a visitor.
export interface BusinessTypeCriteriaOption {
  key: string;
  displayName: string;
}

@Injectable({ providedIn: 'root' })
export class BusinessTypeCriteriaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/business-type-criteria`;

  // Fetched once (root-scoped, same reasoning as LandUseCategoryService) — both /mapa and
  // /propiedades populate their own "viable para" filter dropdown from this same signal instead
  // of each firing its own request.
  private readonly optionsSignal = signal<BusinessTypeCriteriaOption[]>([]);
  readonly options = this.optionsSignal.asReadonly();

  constructor() {
    this.http
      .get<BusinessTypeCriteriaOption[]>(this.apiUrl)
      // The API returns these in Id/insertion order (whatever order giros were added to the
      // catalog), not a meaningful order for a dropdown a visitor scans alphabetically.
      .subscribe((list) => this.optionsSignal.set([...list].sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'))));
  }
}
