import { isCommercialViabilityEligiblePropertyType as eligible } from './listing.model';

describe('commercial viability eligibility by lot size', () => {
  it('needs at least 200 m² of land for a house or condo', () => {
    for (const type of ['house', 'condoHouse'] as const) {
      expect(eligible(type, '', '', 200)).withContext(type).toBeTrue();
      expect(eligible(type, '', '', 199)).withContext(type).toBeFalse();
      expect(eligible(type, '', '')).withContext(type).toBeFalse();
    }
  });

  it('has no minimum for land', () => {
    expect(eligible('land', '', '', 50)).toBeTrue();
    expect(eligible('land', '', '')).toBeTrue();
  });
});
