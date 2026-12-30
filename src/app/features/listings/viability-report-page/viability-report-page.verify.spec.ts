import { of, Subscription } from 'rxjs';
import { signal } from '@angular/core';
import { ViabilityReportPageComponent } from './viability-report-page.component';

// Verifying one giro swaps in only that giro's result, so the ones verified before keep theirs.
describe('ViabilityReportPageComponent competitor check', () => {
  it('replaces only the giro that was checked', () => {
    const analysis = signal({
      businesses: [
        { key: 'tiendas_3b', score: 80, competitionUnverified: true },
        { key: 'spa', score: 60, competitionUnverified: false }
      ]
    });
    const asked: (string | undefined)[] = [];
    const stub = {
      id: 'listing-1',
      auth: { isAuthenticated: () => true },
      analysis,
      verifyingKey: signal<string | null>(null),
      requests: new Subscription(),
      notification: { error: () => {} },
      listingService: {
        getViabilityPreview: (_id: string, giro?: string) => {
          asked.push(giro);
          return of({
            businesses: [
              { key: 'tiendas_3b', score: 0, competitionUnverified: false },
              { key: 'spa', score: 10, competitionUnverified: true }
            ]
          });
        }
      }
    };

    (ViabilityReportPageComponent.prototype as any).verifyCompetition.call(stub, 'tiendas_3b');

    expect(asked).toEqual(['tiendas_3b']);
    expect(analysis().businesses).toEqual([
      { key: 'tiendas_3b', score: 0, competitionUnverified: false },
      { key: 'spa', score: 60, competitionUnverified: false }
    ]);
    expect(stub.verifyingKey()).toBeNull();
  });
});
