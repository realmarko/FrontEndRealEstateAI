// How the signal-backed list services behave on 500 / timeout / empty / malformed responses.
// `xit` + "BUG:" specs assert the desired behavior and fail against today's code.
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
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
    const create = () => {
      const service = TestBed.inject(ListingService);
      const initial: TestRequest = httpMock.expectOne((r) => r.url === '/api/listings');
      return { service, initial };
    };
    const page = (...ids: string[]) => ({ items: ids.map((id) => listingDtoFixture({ id })), totalCount: ids.length });

    it('flags loadError and stops loading on a 500', () => {
      const { service, initial } = create();
      initial.flush(null, SERVER_ERROR);

      expect(service.loading()).toBeFalse();
      expect(service.loadError()).toBeTrue();
    });

    it('falls back to the cached list on a network timeout', () => {
      localStorage.setItem(CACHE_KEY, JSON.stringify([{ id: 'cached' }]));
      const { service, initial } = create();
      initial.error(new ProgressEvent('timeout'));

      expect(service.effectiveListings().map((l) => l.id)).toEqual(['cached']);
    });

    it('treats a genuinely empty page as empty, not as an error', () => {
      const { service, initial } = create();
      initial.flush(page());

      expect(service.effectiveListings()).toEqual([]);
      expect(service.loadError()).toBeFalse();
    });

    it('ignores a stale response that arrives after a newer refresh', () => {
      const { service, initial } = create();
      service.refresh();
      httpMock.expectOne((r) => r.url === '/api/listings').flush(page('new'));
      initial.flush(page('old'));

      expect(service.listings().map((l) => l.id)).toEqual(['new']);
    });

    xit('BUG: flags loadError on an empty 200 body', fakeAsync(() => {
      const { service, initial } = create();
      initial.flush(null);
      tick();

      expect(service.loadError()).toBeTrue();
    }));

    xit('BUG: flags loadError when the payload has no items array', fakeAsync(() => {
      const { service, initial } = create();
      initial.flush({ message: 'maintenance' });
      tick();

      expect(service.loadError()).toBeTrue();
    }));

    xit('BUG: ignores a cache entry that is valid JSON but not a list', () => {
      localStorage.setItem(CACHE_KEY, '{"unexpected":true}');
      const { service, initial } = create();
      initial.flush(null, SERVER_ERROR);

      expect(Array.isArray(service.effectiveListings())).toBeTrue();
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
