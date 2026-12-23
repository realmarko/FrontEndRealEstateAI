// Integration: real AuthService + real authInterceptor, only the network and UI collaborators faked.
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { TranslationService } from '../services/translation.service';
import { authInterceptor } from './auth.interceptor';

const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };
const SERVER_ERROR = { status: 500, statusText: 'Server Error' };

const freshSession = {
  token: 'jwt-new',
  expiresAt: '2030-01-01T00:00:00Z',
  refreshToken: 'refresh-new',
  user: { id: '1', email: 'a@b.com', firstName: 'A', lastName: 'B', roles: [] as string[] }
};

describe('authInterceptor reliability (with the real AuthService)', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let router: jasmine.SpyObj<Router>;

  const bearer = (req: TestRequest) => req.request.headers.get('Authorization');

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('reapp_token', 'jwt-old');
    localStorage.setItem('reapp_refresh_token', 'refresh-old');
    localStorage.setItem('reapp_user', JSON.stringify(freshSession.user));
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        { provide: NotificationService, useValue: jasmine.createSpyObj<NotificationService>('NotificationService', ['error']) },
        { provide: TranslationService, useValue: jasmine.createSpyObj<TranslationService>('TranslationService', { path: '/login' }) }
      ]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('passes a 500 through once, with no retry and no session change', () => {
    let status: number | undefined;
    http.get('/api/listings').subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });

    httpMock.expectOne('/api/listings').flush(null, SERVER_ERROR);

    expect(status).toBe(500);
    httpMock.expectNone('/api/listings');
    httpMock.expectNone('/api/auth/refresh');
    expect(auth.isAuthenticated()).toBeTrue();
  });

  it('surfaces a network failure / timeout as status 0 without touching the session', () => {
    let status: number | undefined;
    http.get('/api/listings').subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });

    httpMock.expectOne('/api/listings').error(new ProgressEvent('timeout'));

    expect(status).toBe(0);
    expect(auth.isAuthenticated()).toBeTrue();
  });

  it('runs one refresh for N concurrent 401s and replays every request', () => {
    const urls = ['/api/a', '/api/b', '/api/c'];
    const results: unknown[] = [];
    urls.forEach((url) => http.get(url).subscribe((r) => results.push(r)));
    urls.forEach((url) => httpMock.expectOne(url).flush(null, UNAUTHORIZED));

    httpMock.expectOne('/api/auth/refresh').flush(freshSession);

    urls.forEach((url) => {
      const retried = httpMock.expectOne(url);
      expect(bearer(retried)).toBe('Bearer jwt-new');
      retried.flush({ url });
    });
    expect(results.length).toBe(3);
  });

  it('does not loop when the replayed request 401s again', () => {
    let status: number | undefined;
    http.get('/api/a').subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh').flush(freshSession);
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);

    expect(status).toBe(401);
    httpMock.expectNone('/api/auth/refresh');
  });

  it('ends the session when the server rejects the refresh token', () => {
    http.get('/api/a').subscribe({ error: () => {} });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/logout').flush(null);

    expect(auth.isAuthenticated()).toBeFalse();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/login');
  });

  it('starts a new refresh after a failed one instead of replaying the cached error', () => {
    auth.refresh().subscribe({ error: () => {} });
    httpMock.expectOne('/api/auth/refresh').flush(null, SERVER_ERROR);

    auth.refresh().subscribe();
    httpMock.expectOne('/api/auth/refresh').flush(freshSession);

    expect(auth.token).toBe('jwt-new');
  });

  it('keeps the session when the refresh call fails with 500', () => {
    http.get('/api/a').subscribe({ error: () => {} });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh').flush(null, SERVER_ERROR);
    httpMock.match('/api/auth/logout');

    expect(auth.isAuthenticated()).toBeTrue();
    expect(localStorage.getItem('reapp_refresh_token')).toBe('refresh-old');
  });

  it('keeps the session when the refresh call fails because the visitor is offline', () => {
    http.get('/api/a').subscribe({ error: () => {} });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh').error(new ProgressEvent('error'));
    httpMock.match('/api/auth/logout');

    expect(auth.isAuthenticated()).toBeTrue();
  });

  it('does not resurrect the session when logout() happens during a refresh', () => {
    http.get('/api/a').subscribe({ error: () => {} });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    const pendingRefresh = httpMock.expectOne('/api/auth/refresh');

    auth.logout();
    httpMock.expectOne('/api/auth/logout').flush(null);
    if (!pendingRefresh.cancelled) pendingRefresh.flush(freshSession);
    httpMock.match('/api/a');

    expect(auth.isAuthenticated()).toBeFalse();
    expect(localStorage.getItem('reapp_token')).toBeNull();
  });

  it('replays a late 401 (sent with the old token) without rotating the refresh token again', () => {
    http.get('/api/fast').subscribe();
    http.get('/api/slow').subscribe();
    const slow = httpMock.expectOne('/api/slow');
    httpMock.expectOne('/api/fast').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh').flush(freshSession);
    httpMock.expectOne('/api/fast').flush({});

    slow.flush(null, UNAUTHORIZED);

    const secondRefresh = httpMock.match('/api/auth/refresh');
    secondRefresh.forEach((r) => r.flush(freshSession));
    httpMock.expectOne('/api/slow').flush({});
    expect(secondRefresh.length).toBe(0);
  });

  it('does not replay a late 401 under a different account', () => {
    let status: number | undefined;
    http.get('/api/slow').subscribe({ error: (e: HttpErrorResponse) => (status = e.status) });
    const slow = httpMock.expectOne('/api/slow');
    auth.logout();
    httpMock.expectOne('/api/auth/logout').flush(null);
    auth.login({ email: 'c@d.com', password: 'x' }).subscribe();
    httpMock.expectOne('/api/auth/login').flush({ ...freshSession, user: { ...freshSession.user, id: '2' } });

    slow.flush(null, UNAUTHORIZED);

    expect(status).toBe(401);
    httpMock.expectNone('/api/slow');
  });

  it('keeps the session and the rotated token when a slow refresh answers after the timeout', fakeAsync(() => {
    http.get('/api/a').subscribe({ error: () => {} });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    const refresh = httpMock.expectOne('/api/auth/refresh');

    tick(60_000);
    expect(auth.isAuthenticated()).toBeTrue();
    refresh.flush(freshSession);

    expect(auth.token).toBe('jwt-new');
  }));

  it('fails queued requests when the refresh call hangs', fakeAsync(() => {
    let failed = false;
    http.get('/api/a').subscribe({ error: () => (failed = true) });
    httpMock.expectOne('/api/a').flush(null, UNAUTHORIZED);
    httpMock.expectOne('/api/auth/refresh');

    tick(60_000);
    httpMock.match('/api/auth/logout');

    expect(failed).toBeTrue();
  }));
});
