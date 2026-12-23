import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ErrorReportingService } from './error-reporting.service';
import { PageViewService } from './page-view.service';

describe('telemetry never carries query strings', () => {
  const url = '/restablecer?email=a%40b.com&token=secret';
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: Router, useValue: { url } }]
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('in page views', () => {
    TestBed.inject(PageViewService).record('restablecer', url).subscribe();

    expect(http.expectOne('/api/page-views').request.body).toEqual({ pathPattern: 'restablecer', path: '/restablecer' });
  });

  it('in error reports', () => {
    TestBed.inject(ErrorReportingService).report('boom');

    expect(http.expectOne('/api/errors').request.body.section).toBe('/restablecer');
  });
});
