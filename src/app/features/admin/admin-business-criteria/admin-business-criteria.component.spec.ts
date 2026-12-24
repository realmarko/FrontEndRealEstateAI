import { BusinessTypeCriteriaDetail } from '../../../core/services/business-type-criteria.service';
import { applyDraft } from './admin-business-criteria.component';

const giro = {
  id: 1,
  competitorExclusionRadiusMeters: 500,
  usesGooglePlaces: true,
  requiresThroughTraffic: false,
  saturationGoodMax: 1,
  saturationModerateMax: 3,
  minLotSizeSqm: 200,
  anchorCategoryKeys: 'mercado'
} as BusinessTypeCriteriaDetail;

describe('admin giros applyDraft', () => {
  it('keeps untouched fields and clears an emptied optional one', () => {
    const result = applyDraft(giro, { values: { competitorExclusionRadiusMeters: '' }, usesGooglePlaces: false });

    expect(result).toEqual({ value: { ...giro, competitorExclusionRadiusMeters: null, usesGooglePlaces: false } });
  });

  it('rejects an emptied required field, an out of range radius and inverted thresholds', () => {
    expect(applyDraft(giro, { values: { minLotSizeSqm: ' ' } })).toEqual({ invalid: 'minLotSizeSqm' });
    expect(applyDraft(giro, { values: { competitorExclusionRadiusMeters: '6000' } })).toEqual({ invalid: 'competitorExclusionRadiusMeters' });
    expect(applyDraft(giro, { values: { saturationGoodMax: '4' } })).toEqual({ invalid: 'saturationModerateMax' });
  });
});
