import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ListingListComponent } from './listing-list.component';
import { ListingService } from '../../../core/services/listing.service';
import { BrokerageService } from '../../../core/services/brokerage.service';
import { SavedSearchService } from '../../../core/services/saved-search.service';
import { SavedSearchDto } from '../../../core/services/saved-search-api.adapter';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { BusinessTypeCriteriaService } from '../../../core/services/business-type-criteria.service';
import { PagedResult } from '../../../core/models/paged-result.model';
import { Listing } from '../../../core/models/listing.model';

describe('ListingListComponent', () => {
  let listingServiceSpy: jasmine.SpyObj<ListingService>;
  let brokerageServiceSpy: jasmine.SpyObj<BrokerageService>;
  let savedSearchServiceSpy: jasmine.SpyObj<SavedSearchService>;
  let notificationSpy: jasmine.SpyObj<NotificationService>;

  const makeListing = (overrides: Partial<Listing> = {}): Listing => ({
    id: 'l1',
    title: 'Casa en venta',
    description: '',
    status: 'active',
    price: 1000000,
    currency: 'MXN',
    type: 'sale',
    propertyType: 'house',
    street: 'Calle 1',
    colonia: 'Centro',
    city: 'Puebla',
    state: 'Puebla',
    zipCode: '72000',
    country: 'México',
    hideAgentContact: false,
    address: 'Calle 1, Centro, Puebla',
    bedrooms: 2,
    bathrooms: 1,
    areaSqm: 100,
    hasHeatingCooling: false,
    hasRoofGarden: false,
    imageUrls: [],
    ownerId: 'owner-1',
    ownerName: 'Owner Name',
    ownerEmail: 'owner@example.com',
    createdAt: '2026-01-01T00:00:00Z',
    viewCount: 0,
    viableForBusinessTypes: [],
    ...overrides
  });

  let fixture: ComponentFixture<ListingListComponent>;
  let cached: Listing[];

  const resultOf = (ids: string[], totalCount = ids.length): PagedResult<Listing> => ({
    items: ids.map((id) => makeListing({ id })),
    page: 1,
    pageSize: 24,
    totalCount
  });

  // Lets toObservable see the signals and the filter debounce elapse.
  const settle = () => {
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
  };

  beforeEach(() => (cached = []));

  function createComponent(search: () => Observable<PagedResult<Listing>> = () => of(resultOf([]))): ListingListComponent {
    listingServiceSpy = jasmine.createSpyObj('ListingService', ['search'], { cachedListings: () => cached });
    listingServiceSpy.search.and.callFake(search);
    brokerageServiceSpy = jasmine.createSpyObj('BrokerageService', ['search']);
    brokerageServiceSpy.search.and.returnValue(of(['Acme Realty']));
    savedSearchServiceSpy = jasmine.createSpyObj('SavedSearchService', ['create']);
    notificationSpy = jasmine.createSpyObj('NotificationService', ['success', 'error']);

    TestBed.configureTestingModule({
      imports: [ListingListComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ListingService, useValue: listingServiceSpy },
        { provide: BrokerageService, useValue: brokerageServiceSpy },
        { provide: SavedSearchService, useValue: savedSearchServiceSpy },
        { provide: NotificationService, useValue: notificationSpy },
        { provide: AuthService, useValue: jasmine.createSpyObj('AuthService', [], { isAuthenticated: () => false, isAdmin: () => false, currentUser: () => null }) },
        { provide: BusinessTypeCriteriaService, useValue: jasmine.createSpyObj('BusinessTypeCriteriaService', [], { options: () => [] }) }
      ]
    });

    fixture = TestBed.createComponent(ListingListComponent);
    return fixture.componentInstance;
  }

  it('loads brokerage names on construction', () => {
    const component = createComponent();
    expect(component.brokerages()).toEqual(['Acme Realty']);
  });

  it('asks the server for page 1 with the active filters, once per pause in typing', fakeAsync(() => {
    const component = createComponent();
    settle();
    listingServiceSpy.search.calls.reset();

    component.setTypeFilter('rent');
    component.onSearchChange('ref');
    component.onSearchChange('reforma');
    component.setCompanyFilter('acme');
    settle();

    expect(listingServiceSpy.search).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ listingType: 'rent', search: 'reforma', company: 'acme' }),
      1,
      24
    );
  }));

  it('appends the next page without repeating a listing', fakeAsync(() => {
    const pages = [resultOf(['a', 'b'], 3), resultOf(['b', 'c'], 3)];
    const component = createComponent(() => of(pages.shift()!));
    settle();
    expect(component.hasMore()).toBeTrue();

    component.loadMore();

    expect(listingServiceSpy.search).toHaveBeenCalledWith(jasmine.anything(), 2, 24);
    expect(component.listings().map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(component.hasMore()).toBeFalse();
  }));

  it('drops a response that a newer filter change made obsolete', fakeAsync(() => {
    const responses: Subject<PagedResult<Listing>>[] = [];
    const component = createComponent(() => {
      responses.push(new Subject());
      return responses[responses.length - 1];
    });
    settle();
    component.setTypeFilter('rent');
    settle();

    responses[1].next(resultOf(['new']));
    responses[0].next(resultOf(['old']));

    expect(component.listings().map((l) => l.id)).toEqual(['new']);
  }));

  it('shows the cached feed when the unfiltered load fails, but not under filters', fakeAsync(() => {
    cached = [makeListing({ id: 'cached' })];
    const component = createComponent(() => throwError(() => new Error('down')));
    settle();
    expect(component.showingCache()).toBeTrue();
    expect(component.listings().map((l) => l.id)).toEqual(['cached']);

    component.setTypeFilter('rent');
    settle();

    expect(component.listings()).toEqual([]);
    expect(component.loadError()).toBeTrue();
  }));

  it('saveCurrentSearch() does nothing when the name is blank', () => {
    const component = createComponent();
    component.setSaveSearchName('   ');

    component.saveCurrentSearch();

    expect(savedSearchServiceSpy.create).not.toHaveBeenCalled();
  });

  it('saveCurrentSearch() creates the search, omitting listingType for "all", then resets the form', () => {
    const component = createComponent();
    savedSearchServiceSpy.create.and.returnValue(of({} as unknown as SavedSearchDto));
    component.setSaveSearchName('My search');
    component.setTypeFilter('all');
    component.toggleSaveSearchForm();

    component.saveCurrentSearch();

    expect(savedSearchServiceSpy.create).toHaveBeenCalledWith({ name: 'My search', listingType: undefined });
    expect(notificationSpy.success).toHaveBeenCalledWith('savedSearches.saved');
    expect(component.saveSearchName()).toBe('');
    expect(component.showSaveSearchForm()).toBe(false);
  });

  it('saveCurrentSearch() includes the active type filter when it is not "all"', () => {
    const component = createComponent();
    savedSearchServiceSpy.create.and.returnValue(of({} as unknown as SavedSearchDto));
    component.setSaveSearchName('Rentals only');
    component.setTypeFilter('rent');

    component.saveCurrentSearch();

    expect(savedSearchServiceSpy.create).toHaveBeenCalledWith({ name: 'Rentals only', listingType: 'rent' });
  });

  it('saveCurrentSearch() shows an error notification on failure and keeps the form open', () => {
    const component = createComponent();
    savedSearchServiceSpy.create.and.returnValue(throwError(() => new Error('boom')));
    component.setSaveSearchName('My search');
    component.toggleSaveSearchForm();

    component.saveCurrentSearch();

    expect(notificationSpy.error).toHaveBeenCalledWith('savedSearches.saveError');
    expect(component.showSaveSearchForm()).toBe(true);
  });
});
