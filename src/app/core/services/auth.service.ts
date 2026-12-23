import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap, timeout } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthCredentials, RegisterDetails, User, UserRole } from '../models/user.model';
import { isBrowser } from '../utils/platform';

const TOKEN_KEY = 'reapp_token';
const USER_KEY = 'reapp_user';
const REFRESH_TOKEN_KEY = 'reapp_refresh_token';
const REFRESH_TIMEOUT_MS = 30_000;

// The stored session was closed or replaced while a refresh was in flight, so that refresh's
// outcome (success or failure) no longer says anything about the session the visitor has now.
export class SessionChangedError extends Error {}

interface UserDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
}

interface AuthResponseDto {
  token: string;
  expiresAt: string;
  refreshToken: string;
  user: UserDto;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/auth`;
  // No localStorage/session exists during SSR/prerendering — every page is rendered as a
  // logged-out visitor at build time, same as a real anonymous visitor would see pre-hydration.
  private readonly isBrowser = isBrowser();

  private readonly currentUserSignal = signal<User | null>(this.restoreUser());

  readonly currentUser = this.currentUserSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUserSignal() !== null);
  // Shared Admin check — was duplicated identically in listing-detail and viability-report-page
  // (project convention: extract once a pattern repeats across 2+ pages).
  readonly isAdmin = computed(() => this.currentUserSignal()?.roles.includes('Admin') ?? false);

  // Whether the signed-in user owns the resource with this ownerId — a plain method (not a
  // computed) since the id being compared against varies per caller/resource, not a fixed value
  // this service already tracks. Same duplicated-pattern reasoning as isAdmin above.
  isOwnerOf(ownerId: string | null | undefined): boolean {
    const userId = this.currentUserSignal()?.id;
    return userId != null && userId === ownerId;
  }

  // Dedupes concurrent refresh attempts (e.g. several authenticated requests 401ing together
  // right as the access token expires) into a single in-flight HTTP call/rotation instead of
  // each one independently racing to redeem (and thereby revoking) the same refresh token.
  private refreshInProgress$: Observable<User> | null = null;

  get token(): string | null {
    return this.isBrowser ? localStorage.getItem(TOKEN_KEY) : null;
  }

  // No session starts here anymore — the account isn't usable until verifyEmail() succeeds, so
  // this only triggers the backend to create the (unconfirmed) account and email a code.
  register(details: RegisterDetails): Observable<void> {
    return this.http
      .post<void>(`${this.apiUrl}/register`, {
        firstName: details.firstName,
        lastName: details.lastName,
        email: details.email,
        password: details.password,
        role: details.role
      });
  }

  verifyEmail(email: string, code: string): Observable<User> {
    return this.http.post<AuthResponseDto>(`${this.apiUrl}/verify-email`, { email, code }).pipe(
      tap((res) => this.startSession(res)),
      map((res) => this.toUser(res.user))
    );
  }

  // Always resolves, same enumeration-safety reasoning as forgotPassword.
  resendVerificationCode(email: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/resend-verification-code`, { email });
  }

  login(credentials: AuthCredentials): Observable<User> {
    return this.http.post<AuthResponseDto>(`${this.apiUrl}/login`, credentials).pipe(
      tap((res) => this.startSession(res)),
      map((res) => this.toUser(res.user))
    );
  }

  // role is only used the first time this Google email signs in (a brand-new account) — ignored
  // by the backend if the email already has one. Omitted entirely from the Login page's button
  // (a new account from there falls back to Buyer, same as a plain Register with no role picked).
  loginWithGoogle(idToken: string, role?: UserRole): Observable<User> {
    return this.http.post<AuthResponseDto>(`${this.apiUrl}/google`, { idToken, role }).pipe(
      tap((res) => this.startSession(res)),
      map((res) => this.toUser(res.user))
    );
  }

  // Same role semantics as loginWithGoogle — only used the first time this Facebook email signs
  // in, ignored otherwise.
  loginWithFacebook(accessToken: string, role?: UserRole): Observable<User> {
    return this.http.post<AuthResponseDto>(`${this.apiUrl}/facebook`, { accessToken, role }).pipe(
      tap((res) => this.startSession(res)),
      map((res) => this.toUser(res.user))
    );
  }

  // Self-service role upgrade (add-only — never removes a role). Returns a fresh token/session
  // the same way login does, because the token this visitor is already holding has the OLD
  // roles baked in: nothing re-reads roles from the backend afterward, so without replacing the
  // session here, role-gated routes/UI would keep acting on stale permissions until the next
  // manual login.
  addRole(role: UserRole): Observable<User> {
    return this.http.post<AuthResponseDto>(`${this.apiUrl}/role`, { role }).pipe(
      tap((res) => this.startSession(res)),
      map((res) => this.toUser(res.user))
    );
  }

  // Always resolves — the backend returns 204 whether or not the email is registered, so this
  // can't be used to enumerate accounts. Callers should always show the same generic message.
  forgotPassword(email: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/forgot-password`, { email });
  }

  resetPassword(email: string, token: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/reset-password`, { email, token, newPassword });
  }

  // Silently exchanges the stored refresh token for a new access token — this is what keeps a
  // session alive for weeks without ever showing a login screen (see auth.interceptor.ts, the
  // only caller: it triggers this on a 401 from an authenticated request). Errors (refresh token
  // itself expired/invalid/reused) propagate to the caller, which is responsible for the actual
  // logout — this method only handles the happy path. A logout (or a new login) that lands while
  // the call is in flight wins: the response is discarded instead of restoring the old session.
  refresh(): Observable<User> {
    if (this.refreshInProgress$) return this.withRefreshTimeout(this.refreshInProgress$);

    const storedRefreshToken = this.isBrowser ? localStorage.getItem(REFRESH_TOKEN_KEY) : null;
    if (!storedRefreshToken) return throwError(() => new Error('No refresh token stored'));

    const sessionChanged = () => localStorage.getItem(REFRESH_TOKEN_KEY) !== storedRefreshToken;

    this.refreshInProgress$ = this.http
      .post<AuthResponseDto>(`${this.apiUrl}/refresh`, { refreshToken: storedRefreshToken })
      .pipe(
        tap((res) => {
          if (sessionChanged()) throw new SessionChangedError();
          this.startSession(res);
        }),
        catchError((err: unknown) => throwError(() => (sessionChanged() ? new SessionChangedError() : err))),
        map((res) => this.toUser(res.user)),
        // Runs once per shared execution (not once per subscriber) since it sits before
        // shareReplay — clears the cache so the next 401 starts a fresh refresh instead of
        // replaying this one's result/error forever.
        finalize(() => { this.refreshInProgress$ = null; }),
        shareReplay(1)
      );
    return this.withRefreshTimeout(this.refreshInProgress$);
  }

  // Each waiter gives up on its own, but the request itself is left running: the server may still
  // rotate the token, and dropping that response would leave a revoked one in storage.
  private withRefreshTimeout(refresh$: Observable<User>): Observable<User> {
    return refresh$.pipe(timeout({ first: REFRESH_TIMEOUT_MS }));
  }

  logout(): void {
    const storedRefreshToken = this.isBrowser ? localStorage.getItem(REFRESH_TOKEN_KEY) : null;
    if (storedRefreshToken) {
      // Best-effort, self-subscribed here since logout() itself is synchronous void (unlike
      // forgotPassword, which returns its Observable for the caller to subscribe) — an explicit
      // logout should still clear the local session instantly even if this call is slow/offline.
      this.http.post(`${this.apiUrl}/logout`, { refreshToken: storedRefreshToken }).subscribe({ error: () => {} });
    }
    if (this.isBrowser) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
    this.currentUserSignal.set(null);
  }

  private startSession(res: AuthResponseDto): void {
    const user = this.toUser(res.user);
    if (this.isBrowser) {
      localStorage.setItem(TOKEN_KEY, res.token);
      localStorage.setItem(REFRESH_TOKEN_KEY, res.refreshToken);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
    this.currentUserSignal.set(user);
  }

  private toUser(dto: UserDto): User {
    return {
      id: dto.id,
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      roles: dto.roles as UserRole[]
    };
  }

  private restoreUser(): User | null {
    if (!this.isBrowser) return null;
    const raw = localStorage.getItem(USER_KEY);
    if (!raw || !localStorage.getItem(TOKEN_KEY)) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }
}
