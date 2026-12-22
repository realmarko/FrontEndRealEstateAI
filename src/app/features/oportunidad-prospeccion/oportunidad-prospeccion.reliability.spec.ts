// Pagination and error states of the prospecting list, against the real GeomarketingService.
// `xit` + "BUG:" specs fail against today's code.
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BusinessTypeCriteriaService } from '../../core/services/business-type-criteria.service';
import { SeoService } from '../../core/services/seo.service';
import { OportunidadProspeccionComponent } from './oportunidad-prospeccion.component';

describe('OportunidadProspeccionComponent reliability', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ giro: 'pharmacy' }) } } },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        { provide: SeoService, useValue: jasmine.createSpyObj<SeoService>('SeoService', ['set']) },
        { provide: BusinessTypeCriteriaService, useValue: { options: signal([]) } }
      ]
    });
    TestBed.overrideComponent(OportunidadProspeccionComponent, { set: { template: '', imports: [] } });
    httpMock = TestBed.inject(HttpTestingController);
  });

  const prospeccion = (): TestRequest[] => httpMock.match((r) => r.url.endsWith('/oportunidad/prospeccion'));
  const result = (totalCount: number, ...cvegeos: string[]) => ({ items: cvegeos.map((cvegeo) => ({ cvegeo })), totalCount });
  const create = () => {
    const fixture = TestBed.createComponent(OportunidadProspeccionComponent);
    TestBed.tick();
    return fixture;
  };

  it('shows loadError on a 500 and recovers on retry()', () => {
    const component = create().componentInstance;
    prospeccion()[0].flush(null, { status: 500, statusText: 'Server Error' });
    expect(component.loadError()).toBeTrue();
    expect(component.loading()).toBeFalse();

    component.retry();
    prospeccion()[0].flush(result(1, 'x'));

    expect(component.loadError()).toBeFalse();
    expect(component.rows().length).toBe(1);
  });

  it('treats a 404 as "giro without data", not as a failure', () => {
    const component = create().componentInstance;
    prospeccion()[0].flush(null, { status: 404, statusText: 'Not Found' });

    expect(component.giroHasNoData()).toBeTrue();
    expect(component.loadError()).toBeFalse();
  });

  it('asks for the same page again after a failed loadMore()', () => {
    const component = create().componentInstance;
    prospeccion()[0].flush(result(2, 'first'));

    component.loadMore();
    TestBed.tick();
    prospeccion()[0].flush(null, { status: 500, statusText: 'Server Error' });
    component.loadMore();
    TestBed.tick();

    const [retried] = prospeccion();
    expect(retried.request.params.get('page')).toBe('2');
    retried.flush(result(2, 'second'));
    expect(component.rows().map((row) => row.cvegeo)).toEqual(['first', 'second']);
  });

  it('drops the previous rows as soon as a filter changes', () => {
    const component = create().componentInstance;
    prospeccion()[0].flush(result(2, 'first'));

    component.selectMinPuntaje(70);
    TestBed.tick();

    expect(component.rows()).toEqual([]);
    expect(component.hasMore()).toBeFalse();
    prospeccion()[0].flush(result(1, 'filtered'));
  });

  it('loadMore() appends page 2', () => {
    const component = create().componentInstance;
    prospeccion()[0].flush(result(2, 'first'));

    component.loadMore();
    TestBed.tick();
    prospeccion().forEach((r) => r.flush(result(2, r.request.params.get('page') === '2' ? 'second' : 'first')));

    expect(component.rows().map((row) => row.cvegeo)).toEqual(['first', 'second']);
  });
});
