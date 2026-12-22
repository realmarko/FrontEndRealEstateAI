import { ListingDto } from '../services/listing-api.adapter';

// Only the fields fromDto() reads unconditionally; every optional attribute stays absent.
export function listingDtoFixture(overrides: Partial<ListingDto> = {}): ListingDto {
  const base: Partial<ListingDto> = {
    id: 'l1',
    title: 'Terreno en venta',
    description: '',
    listingType: 'Sale',
    propertyType: 'Land',
    status: 'Active',
    price: 1_000_000,
    priceOnRequest: false,
    currency: 'MXN',
    street: 'Calle 1',
    colonia: 'Centro',
    city: 'Puebla',
    state: 'Puebla',
    zipCode: '72000',
    country: 'México',
    latitude: 0,
    longitude: 0,
    areaSqFt: 1000,
    imageUrls: []
  };
  return { ...base, ...overrides } as ListingDto;
}
