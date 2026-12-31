import { of } from 'rxjs';
import { MapViewComponent } from './map-view.component';

// The saturation tool's counting rule: DENUE first, Google Places only when DENUE found nothing
// and the giro allows it. analyzeOpportunity only needs a handful of members, so it runs against a
// stub instead of a full component with a real Google map.
describe('MapViewComponent opportunity count source', () => {
  async function analyze(denue: number | null, places: number | null, usesGoogle = true, verified = 0) {
    let result: { count: number | null; source: string | null } | undefined;
    let placesCalls = 0;
    let pinCalls = 0;
    let denuePins = 0;
    const stub = {
      map: {},
      infoWindowGeneration: 0,
      opportunityLoadingToast: null,
      selectedOpportunityCategory: () => 'tiendas3b',
      opportunityRules: () => ({ radiusMeters: 1000, usesGoogle, goodMaxCount: 0, moderateMaxCount: 1 }),
      notification: { loading: () => null, dismiss: () => {}, error: () => {} },
      translation: { t: (key: string) => key },
      zone: { run: (fn: () => void) => fn() },
      searchPlacesCount: () => (placesCalls++, Promise.resolve(places === null ? null : { count: places })),
      searchDenue: () => Promise.resolve({ count: denue, verified, places: Array.from({ length: denue ?? 0 }, () => ({ name: 'x', lat: 19, lng: -98 })) }),
      searchPopulationDensity: () => Promise.resolve(null),
      opportunityResult: { set: (value: { count: number | null; source: string | null }) => (result = value) },
      drawOpportunityCircle: () => {},
      loadOpportunityCompetitorMarkers: () => pinCalls++,
      drawOpportunityCompetitorMarkers: (places: unknown[]) => (denuePins += places.length),
      clearOpportunityCompetitorMarkers: () => {}
    };
    await (MapViewComponent.prototype as any).analyzeOpportunity.call(stub, { lat: () => 19, lng: () => -98 });
    return { count: result!.count, source: result!.source, placesCalls, pinCalls, denuePins };
  }

  it('does not ask Google, for the count or the pins, when DENUE found competitors', async () => {
    expect(await analyze(2, 3)).toEqual({ count: 2, source: 'denue', placesCalls: 0, pinCalls: 0, denuePins: 2 });
  });

  it('falls back to Google when DENUE found nothing', async () => {
    expect(await analyze(0, 3)).toEqual({ count: 3, source: 'places', placesCalls: 1, pinCalls: 1, denuePins: 0 });
  });

  it('reports the area as unverified, rather than 0, when Google could not be asked', async () => {
    expect(await analyze(0, null)).toEqual({ count: null, source: null, placesCalls: 1, pinCalls: 0, denuePins: 0 });
  });

  it('still asks Google when the only stores known were verified by hand', async () => {
    expect(await analyze(1, 2, true, 1)).toEqual({ count: 2, source: 'places', placesCalls: 1, pinCalls: 1, denuePins: 0 });
  });

  it('keeps the verified stores when Google could not be asked', async () => {
    expect(await analyze(1, null, true, 1)).toEqual({ count: 1, source: 'denue', placesCalls: 1, pinCalls: 0, denuePins: 1 });
  });

  it('treats a "not asked" answer from the server as unknown, not as zero', async () => {
    const service = { placesCount: () => of({ count: 0, notAsked: true }) };
    const answer = await (MapViewComponent.prototype as any).searchPlacesCount.call({ geomarketingService: service }, { lat: 19, lng: -98 }, 1000, 'autozone');
    expect(answer).toBeNull();
  });

  it('never asks Google for a giro that does not use it', async () => {
    expect(await analyze(0, 3, false)).toEqual({ count: 0, source: 'denue', placesCalls: 0, pinCalls: 0, denuePins: 0 });
  });
});
