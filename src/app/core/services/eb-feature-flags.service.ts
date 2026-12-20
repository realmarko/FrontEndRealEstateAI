import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

// Mirrors EbFeatureFlagDto on the backend (EbFeatureFlagsController) — a curated allowlist of
// boolean kill switches the backend can flip directly in AWS Elastic Beanstalk, not a free-form
// environment-variable editor (see EbFeatureFlagsService's own doc comment for why).
export interface EbFeatureFlag {
  key: string;
  label: string;
  description: string;
  devValue: boolean;
  prodValue: boolean;
}

export type EbEnvironment = 'dev' | 'prod';

@Injectable({ providedIn: 'root' })
export class EbFeatureFlagsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/admin/eb-feature-flags`;

  getAll(): Observable<EbFeatureFlag[]> {
    return this.http.get<EbFeatureFlag[]>(this.apiUrl);
  }

  // Backend returns 202 Accepted, not the new state — AWS applies the change asynchronously (the
  // environment restarts), so there's nothing final to hand back yet. The caller re-fetches
  // getAll() after a delay if it wants to show when it actually landed.
  setFlag(key: string, environment: EbEnvironment, value: boolean): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/${key}`, { environment, value });
  }
}
