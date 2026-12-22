// Cancellation and request races on the viability report page. The template is blanked: only the
// component's data flow is under test. `xit` + "BUG:" specs fail against today's code.
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SeoService } from '../../../core/services/seo.service';
import { TranslationService } from '../../../core/services/translation.service';
import { listingDtoFixture } from '../../../core/testing/listing-dto.fixture';
import { ViabilityReportPageComponent } from './viability-report-page.component';

describe('ViabilityReportPageComponent reliability', () => {
  let httpMock: HttpTestingController;
  let params: BehaviorSubject<ParamMap>;
  let seo: jasmine.SpyObj<SeoService>;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ id: 'a' }));
    seo = jasmine.createSpyObj<SeoService>('SeoService', ['set']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: SeoService, useValue: seo },
        { provide: AuthService, useValue: { isAdmin: () => false, isOwnerOf: () => false } },
        { provide: NotificationService, useValue: jasmine.createSpyObj<NotificationService>('NotificationService', ['error', 'loading', 'dismiss']) },
        { provide: TranslationService, useValue: { t: (key: string) => key, path: () => '/x' } }
      ]
    });
    TestBed.overrideComponent(ViabilityReportPageComponent, { set: { template: '', imports: [] } });
    httpMock = TestBed.inject(HttpTestingController);
  });

  // ListingService is root-provided and loads the general feed on construction.
  const create = () => {
    const fixture = TestBed.createComponent(ViabilityReportPageComponent);
    httpMock.expectOne((r) => r.url === '/api/listings').flush({ items: [], totalCount: 0 });
    return fixture;
  };
  const listingRequest = (id: string): TestRequest => httpMock.expectOne(`/api/listings/${id}`);

  it('stops loading when the listing request fails with 500', () => {
    const fixture = create();
    listingRequest('a').flush(null, { status: 500, statusText: 'Server Error' });

    expect(fixture.componentInstance.loading()).toBeFalse();
    expect(fixture.componentInstance.listing()).toBeNull();
  });

  xit('BUG: cancels the listing request when destroyed', () => {
    const fixture = create();
    const pending = listingRequest('a');

    fixture.destroy();

    expect(pending.cancelled).toBeTrue();
  });

  xit('BUG: keeps the newest listing when an older response arrives last', () => {
    const fixture = create();
    const older = listingRequest('a');
    params.next(convertToParamMap({ id: 'b' }));
    const newer = listingRequest('b');

    newer.flush(listingDtoFixture({ id: 'b' }));
    if (!older.cancelled) older.flush(listingDtoFixture({ id: 'a' }));
    httpMock.match((r) => r.url.endsWith('/viability-preview'));

    expect(fixture.componentInstance.listing()?.id).toBe('b');
  });
});
