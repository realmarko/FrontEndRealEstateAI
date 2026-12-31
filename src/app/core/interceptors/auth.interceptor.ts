import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Router } from '@angular/router';
import { TimeoutError, catchError, switchMap, throwError } from 'rxjs';
import { AuthService, SessionChangedError } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { TranslationService } from '../services/translation.service';

// The statuses that mean the server rejected the refresh token itself. Anything else (500, 429,
// offline) says nothing about the session, so it must survive for a later attempt.
const REFRESH_REJECTED_STATUSES = [400, 401, 403];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const notification = inject(NotificationService);
  const translation = inject(TranslationService);
  const token = auth.token;
  const userId = auth.currentUser()?.id;

  // The API records which page caused each billed lookup. Path only: a query can carry coordinates.
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (router.url && req.url.startsWith(environment.apiUrl)) headers['X-Page'] = router.url.split(/[?#]/)[0];
  const authedReq = req.clone({ setHeaders: headers });

  return next(authedReq).pipe(
    catchError((err: unknown) => {
      // A 401 from /auth/* (e.g. a wrong-password login attempt, or the refresh call below
      // itself) means "bad credentials"/"refresh token is dead", not "silently retry" — only an
      // authenticated non-auth request's 401 (an expired access token) should trigger a refresh.
      // The auth.token check guards against a page firing several authenticated requests in
      // parallel (e.g. agent-detail's profile/reviews/listings calls): once the first 401 starts
      // handling it, auth.token's later checks (here and in the failure branch below) reflect
      // that single shared attempt instead of each request racing its own.
      if (err instanceof HttpErrorResponse && err.status === 401 && !req.url.includes('/auth/') && auth.token) {
        const retry = () => next(req.clone({ setHeaders: { ...headers, Authorization: `Bearer ${auth.token}` } }));
        // Sent with an older token that another request has already rotated: replay it as is,
        // instead of rotating again. Only for the same user, never under a different account.
        if (token !== auth.token) {
          return auth.currentUser()?.id === userId ? retry() : throwError(() => err);
        }
        return auth.refresh().pipe(
          // catchError sits only around auth.refresh() itself, not around the retried request
          // below — a rejected refresh token (expired, or reused/revoked) is the one path that
          // still forces a real re-login. auth.token is checked again
          // here (not just whether refresh failed) so that when two requests 401 together and
          // share one refresh attempt, only the first to resolve actually logs out/redirects.
          catchError((refreshErr: unknown) => {
            if (refreshErr instanceof SessionChangedError || refreshErr instanceof TimeoutError) return throwError(() => err);
            if (refreshErr instanceof HttpErrorResponse && !REFRESH_REJECTED_STATUSES.includes(refreshErr.status)) {
              return throwError(() => refreshErr);
            }
            if (auth.token) {
              auth.logout();
              notification.error('auth.errors.sessionExpired');
              router.navigateByUrl(translation.path('login'));
            }
            return throwError(() => err);
          }),
          // Success: retry the original request with the freshly rotated access token — this is
          // what makes the expiry invisible to the user, Facebook-style, instead of bouncing them
          // to /login just because an hour passed. Deliberately outside the catchError above: if
          // this retry itself fails (e.g. a genuine 500, or a 403-shaped permission problem), that
          // real error should reach the caller, not get silently replaced with the original 401.
          switchMap(retry)
        );
      }
      return throwError(() => err);
    })
  );
};
