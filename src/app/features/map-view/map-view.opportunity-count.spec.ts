import { MapViewComponent, OpportunityCategoryKey } from './map-view.component';

// Which of the two competitor counts (INEGI DENUE / Google Places) the saturation tool shows.
// analyzeOpportunity only needs a handful of members, so it runs against a stub instead of a
// full component with a real Google map.
describe('MapViewComponent opportunity count source', () => {
  async function analyze(category: OpportunityCategoryKey, denue: number | null, places: number | null) {
    let result: { count: number; source: string } | undefined;
    const stub = {
      map: {},
      infoWindowGeneration: 0,
      opportunityLoadingToast: null,
      selectedOpportunityCategory: () => category,
      opportunityRadiusMeters: () => 1000,
      notification: { loading: () => null, dismiss: () => {}, error: () => {} },
      translation: { t: (key: string) => key },
      zone: { run: (fn: () => void) => fn() },
      searchPlacesCount: () => Promise.resolve(places),
      searchDenueCount: () => Promise.resolve(denue),
      searchPopulationDensity: () => Promise.resolve(null),
      opportunityResult: { set: (value: { count: number; source: string }) => (result = value) },
      drawOpportunityCircle: () => {},
      loadOpportunityCompetitorMarkers: () => {}
    };
    await (MapViewComponent.prototype as any).analyzeOpportunity.call(stub, { lat: () => 19, lng: () => -98 });
    return { count: result!.count, source: result!.source };
  }

  it('uses the higher count for Tiendas 3B', async () => {
    expect(await analyze('tiendas3b', 1, 3)).toEqual({ count: 3, source: 'places' });
    expect(await analyze('tiendas3b', 3, 1)).toEqual({ count: 3, source: 'denue' });
    expect(await analyze('tiendas3b', 2, null)).toEqual({ count: 2, source: 'denue' });
  });

  it('keeps preferring DENUE for the other categories', async () => {
    expect(await analyze('oxxo', 1, 3)).toEqual({ count: 1, source: 'denue' });
    expect(await analyze('oxxo', 0, 3)).toEqual({ count: 3, source: 'places' });
    expect(await analyze('oxxo', 0, null)).toEqual({ count: 0, source: 'denue' });
  });
});
