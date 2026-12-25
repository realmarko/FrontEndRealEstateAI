import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ListingService } from './listing.service';
import { ListingDto } from './listing-api.adapter';
import { ListingInput } from '../models/listing.model';

describe('ListingService', () => {
  let service: ListingService;
  let httpMock: HttpTestingController;

  const makeListingDto = (overrides: Partial<ListingDto> = {}): ListingDto => ({
    id: 'l1',
    title: 'Casa en venta',
    description: 'Una casa',
    listingType: 'Sale',
    propertyType: 'House',
    status: 'Active',
    price: 1500000,
    priceOnRequest: false,
    currency: 'MXN',
    street: 'Calle Reforma 123',
    colonia: 'Centro',
    city: 'Puebla',
    state: 'Puebla',
    zipCode: '72000',
    country: 'México',
    brokerageId: null,
    hideAgentContact: false,
    acceptsCashPayment: null,
    acceptsBankFinancing: null,
    acceptsInfonavitFovissste: null,
    accessPointLatitude: null,
    accessPointLongitude: null,
    ownerContactName: null,
    ownerContactPhone: null,
    ownerContactEmail: null,
    latitude: 19.04,
    longitude: -98.2,
    bedrooms: 3,
    bathrooms: 2,
    areaSqFt: 1500,
    yearBuilt: null,
    parkingSpaces: null,
    parkingIsCovered: null,
    floors: null,
    lotSizeSqm: null,
    gardenSizeSqm: null,
    hasHeatingCooling: false,
    hasRoofGarden: false,
    hoaFee: null,
    videoTourUrl: null,
    constructionCondition: null,
    facadeOrientation: null,
    hasNaturalGas: null,
    hasLpGas: null,
    hasCistern: null,
    cisternCapacityLiters: null,
    hasWell: null,
    hasKitchen: null,
    hasLivingRoom: null,
    hasDiningRoom: null,
    hasPool: null,
    hasTerrace: null,
    hasBalcony: null,
    hasServiceRoom: null,
    hasLaundryArea: null,
    hasStorageRoom: null,
    hasGym: null,
    hasSecurity: null,
    hasElevator: null,
    hasBbqArea: null,
    landUseZoning: null,
    landUseCategoryId: null,
    landTenure: null,
    hasEjidalCertificate: null,
    cosCoefficient: null,
    cusCoefficient: null,
    maxHeightMeters: null,
    isFreeOfLiens: null,
    hasPropertyTaxDebt: null,
    hasWaterDebt: null,
    frontageWidthMeters: null,
    frontageDepthMeters: null,
    commercialUnitCount: null,
    hasApartmentUnit: null,
    hasPotableWater: null,
    hasDrainage: null,
    hasElectricity: null,
    hasThreePhaseElectricity: null,
    hasTelecomService: null,
    hasVehicleAccess: null,
    hasPavedStreet: null,
    isDeadEndStreet: null,
    hasNearbyUTurn: null,
    isCornerLot: null,
    streetFrontageCount: null,
    primaryVialidadType: null,
    lotShape: null,
    topography: null,
    isFloodRiskZone: null,
    cadastralValue: null,
    ownerId: 'owner-1',
    ownerName: 'Marco Martinez',
    ownerEmail: 'owner@example.com',
    ownerCompany: null,
    ownerPhotoUrl: null,
    createdAt: '2026-01-01T00:00:00Z',
    imageUrls: [],
    viewCount: 0,
    viableForBusinessTypes: [],
    ...overrides
  });

  const minimalInput: ListingInput = {
    title: 'Casa en venta',
    description: 'Una casa',
    price: 1500000,
    currency: 'MXN',
    type: 'sale',
    propertyType: 'house',
    street: 'Calle Reforma 123',
    colonia: 'Centro',
    city: 'Puebla',
    state: 'Puebla',
    zipCode: '72000',
    country: 'México',
    bedrooms: 3,
    bathrooms: 2,
    areaSqm: 140,
    hasHeatingCooling: false,
    hasRoofGarden: false,
    existingImageUrls: [],
    photos: []
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ListingService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('search() sends the active filters as the API expects them and maps the page', () => {
    let ids: string[] = [];
    let total = 0;
    service
      .search(
        { listingType: 'rent', cornerLot: false, pavedStreet: 'unpaved', funding: 'cash', search: '  centro ', minPrice: 5 },
        2,
        24
      )
      .subscribe((res) => {
        ids = res.items.map((l) => l.id);
        total = res.totalCount;
      });

    const req = httpMock.expectOne((r) => r.url === '/api/listings');
    const sent = Object.fromEntries(req.request.params.keys().map((k) => [k, req.request.params.get(k)]));
    expect(sent).toEqual({
      listingType: '1',
      cornerLot: 'false',
      pavedStreet: 'unpaved',
      acceptsCashPayment: 'true',
      search: 'centro',
      minPrice: '5',
      page: '2',
      pageSize: '24'
    });
    req.flush({ items: [makeListingDto({ id: 'l7' })], page: 2, pageSize: 24, totalCount: 25 });

    expect(ids).toEqual(['l7']);
    expect(total).toBe(25);
  });

  it('caches only the unfiltered first page', () => {
    localStorage.removeItem('listings_cache_v1');
    service.search({ minPrice: 1 }).subscribe();
    httpMock
      .expectOne((r) => r.url === '/api/listings')
      .flush({ items: [makeListingDto({ id: 'filtered' })], page: 1, pageSize: 24, totalCount: 1 });
    expect(localStorage.getItem('listings_cache_v1')).toBeNull();

    service.search({}).subscribe();
    httpMock
      .expectOne((r) => r.url === '/api/listings')
      .flush({ items: [makeListingDto({ id: 'all' })], page: 1, pageSize: 24, totalCount: 1 });

    expect(service.cachedListings().map((l) => l.id)).toEqual(['all']);

    service.search({ bounds: { swLat: 18, swLng: -99, neLat: 20, neLng: -97 } }).subscribe();
    httpMock
      .expectOne((r) => r.url === '/api/listings')
      .flush({ items: [makeListingDto({ id: 'area' })], page: 1, pageSize: 24, totalCount: 1 });
    expect(service.cachedListings().map((l) => l.id)).toEqual(['area']);
    localStorage.removeItem('listings_cache_v1');
  });

  it('fetchById()/getPriceHistory()/getSimilar() hit the expected endpoints and map their DTOs', () => {
    service.fetchById('l7').subscribe((listing) => expect(listing.id).toBe('l7'));
    httpMock.expectOne('/api/listings/l7').flush(makeListingDto({ id: 'l7' }));

    service.getPriceHistory('l7').subscribe((history) => {
      expect(history).toEqual([{ price: 1400000, currency: 'MXN', recordedAt: '2025-01-01T00:00:00Z' }]);
    });
    httpMock
      .expectOne('/api/listings/l7/price-history')
      .flush([{ price: 1400000, currency: 'MXN', recordedAt: '2025-01-01T00:00:00Z' }]);

    service.getSimilar('l7').subscribe((similar) => expect(similar.map((l) => l.id)).toEqual(['l8']));
    httpMock.expectOne('/api/listings/l7/similar').flush([makeListingDto({ id: 'l8' })]);
  });

  it('create() posts multipart form data without a status field', () => {
    service.create(minimalInput).subscribe();

    const req = httpMock.expectOne('/api/listings');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('title')).toBe('Casa en venta');
    expect(body.get('city')).toBe('Puebla');
    expect(body.has('status')).toBe(false);
    req.flush(makeListingDto({ id: 'new-1' }));
  });

  it('update() puts multipart form data with status=0', () => {
    service.update('l7', minimalInput).subscribe();

    const req = httpMock.expectOne('/api/listings/l7');
    expect(req.request.method).toBe('PUT');
    expect((req.request.body as FormData).get('status')).toBe('0');
    req.flush(makeListingDto({ id: 'l7' }));
  });
});
