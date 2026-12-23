// How the signal-backed list services behave on 500 / timeout / empty / malformed responses.
// `xit` + "BUG:" specs assert the desired behavior and fail against today's code.
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { listingDtoFixture } from '../testing/listing-dto.fixture';
import { InquiryService } from './inquiry.service';
import { ListingService } from './listing.service';
import { PipelineService } from './pipeline.service';

const SERVER_ERROR = { status: 500, statusText: 'Server Error' };
const CACHE_KEY = 'listings_cache_v1';

describe('data services reliability', () => {
  let httpMock: HttpTestingController;
  let errorHandler: jasmine.SpyObj<ErrorHandler>;

  beforeEach(() => {
    localStorage.clear();
    errorHandler = jasmine.createSpyObj<ErrorHandler>('ErrorHandler', ['handleError']);
    TestBed.configureTestingModule({
      rethrowApplicationErrors: false,
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ErrorHandler, useValue: errorHandler }]
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  describe('ListingService', () => {
    const search = () => {
      const service = TestBed.inject(ListingService);
      const outcome = { ids: null as string[] | null, failed: false };
      service.search({}).subscribe({
        next: (res) => (outcome.ids = res.items.map((l) => l.id)),
        error: () => (outcome.failed = true)
      });
      return { service, outcome, request: httpMock.expectOne((r) => r.url === '/api/listings') };
    };

    it('errors on a 500', () => {
      const { outcome, request } = search();
      request.flush(null, SERVER_ERROR);

      expect(outcome.failed).toBeTrue();
    });

    it('errors on an empty 200 body or a payload without items', () => {
      const first = search();
      first.request.flush(null);
      const second = search();
      second.request.flush({ message: 'maintenance' });

      expect(first.outcome.failed).toBeTrue();
      expect(second.outcome.failed).toBeTrue();
    });

    it('keeps the cached list through a network timeout', () => {
      localStorage.setItem(CACHE_KEY, JSON.stringify([{ id: 'cached' }]));
      const { service, request } = search();
      request.error(new ProgressEvent('timeout'));

      expect(service.cachedListings().map((l) => l.id)).toEqual(['cached']);
    });

    it('ignores a cache entry that is valid JSON but not a list', () => {
      localStorage.setItem(CACHE_KEY, '{"unexpected":true}');

      expect(TestBed.inject(ListingService).cachedListings()).toEqual([]);
    });
  });

  describe('InquiryService', () => {
    it('keeps the last good list when a later refresh fails', () => {
      const service = TestBed.inject(InquiryService);
      service.refresh();
      httpMock.expectOne('/api/inquiries/received').flush([{ id: 'i1' }]);
      service.refresh();
      httpMock.expectOne('/api/inquiries/received').flush(null, SERVER_ERROR);

      expect(service.received().length).toBe(1);
      expect(service.loadError()).toBeTrue();
    });
  });

  describe('PipelineService', () => {
    it('reports one error and cancels the sibling requests when one of the three fails', () => {
      const service = TestBed.inject(PipelineService);
      service.refresh();
      const stages = httpMock.expectOne('/api/pipeline-stages');
      const processes = httpMock.expectOne('/api/sale-processes');
      httpMock.expectOne('/api/sale-processes/metrics').flush(null, SERVER_ERROR);

      expect(service.loadError()).toBeTrue();
      expect(service.loading()).toBeFalse();
      expect(stages.cancelled).toBeTrue();
      expect(processes.cancelled).toBeTrue();
    });
  });
});
