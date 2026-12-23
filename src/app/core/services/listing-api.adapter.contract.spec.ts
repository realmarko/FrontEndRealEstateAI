import { listingDtoFixture } from '../testing/listing-dto.fixture';
import { ListingInput } from '../models/listing.model';
import { fromDto, toFormData } from './listing-api.adapter';

// Fields the form collects and the API stores: they were once dropped in both directions.
describe('listing API contract: payment methods and access point', () => {
  const fields = {
    acceptsCashPayment: true,
    acceptsBankFinancing: false,
    acceptsInfonavitFovissste: true,
    accessPointLatitude: 19.04,
    accessPointLongitude: -98.2
  };

  it('reads them from the API', () => {
    expect(fromDto(listingDtoFixture({ ...fields, viableForBusinessTypes: [] }))).toEqual(jasmine.objectContaining(fields));
  });

  it('sends them to the API', () => {
    const form = toFormData({ type: 'sale', areaSqm: 100, existingImageUrls: [] as string[], photos: [] as File[], ...fields } as ListingInput);

    for (const [name, value] of Object.entries(fields)) expect(form.get(name)).withContext(name).toBe(String(value));
  });
});
