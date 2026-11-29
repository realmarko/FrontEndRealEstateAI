import { Component, inject, signal } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { NavbarComponent } from './shared/components/navbar/navbar.component';
import { CompareBarComponent } from './shared/components/compare-bar/compare-bar.component';
import { WhatsAppFabComponent } from './shared/components/whatsapp-fab/whatsapp-fab.component';
import { PageViewService } from './core/services/page-view.service';
import { isBrowser } from './core/utils/platform';
import { TranslatePipe } from './shared/pipes/translate.pipe';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, CompareBarComponent, WhatsAppFabComponent, TranslatePipe],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  // Fades the outgoing page out, then — once the router has already swapped in the new route's
  // component — fades the new page in, instead of the instant hard cut a bare <router-outlet>
  // gives you. NavigationEnd fires as soon as the route matches, which is before a routed
  // component's own data finishes loading (every page here fetches in its own constructor/
  // ngOnInit and shows its own loading state), so this never waits on page content — just the
  // route swap itself.
  readonly routeFading = signal(false);

  // Hides the WhatsApp FAB on /map(a): Google Maps already renders its own street-view control
  // in that same bottom-right corner (see map-view.component.ts's streetViewControlOptions), and
  // that page already has per-pin WhatsApp contact anyway.
  readonly hideWhatsappFab = signal(false);

  // Every page's hero/first-fold content sits exactly where a fixed bottom-right button would —
  // e.g. the landing hero's "Publicar mi propiedad" CTA sits right under it on a phone-height
  // viewport. So the FAB stays out of the DOM until the visitor actually scrolls past that fold
  // (the listener below) — never shown by a timer regardless of scroll position, since that could
  // still land on top of whatever the first fold happens to show. A page short enough that there's
  // nothing to scroll simply never shows it; those pages (e.g. the dedicated /contacto page) are
  // short precisely because they already put WhatsApp/email front and center.
  readonly showWhatsappFab = signal(false);

  constructor() {
    // No requestAnimationFrame (or any real paint cycle) during SSR/prerendering — and nothing
    // to fade there either, since the server always renders a single route in one pass.
    if (!isBrowser()) return;

    const router = inject(Router);
    const pageViewService = inject(PageViewService);

    // .app-content is the actual scroll container (see app.css — the shell is pinned to 100dvh
    // and only this inner region scrolls). Native 'scroll' events don't bubble, but they DO fire
    // in the capture phase on every ancestor on the way down to the target — so a capture-phase
    // listener on `document` catches it reliably no matter what. A listener attached directly to
    // .app-content itself (even via afterNextRender) proved unreliable in testing: that specific
    // node appears to get swapped out shortly after this SSR+hydrated app's initial render,
    // silently orphaning any listener bound to the pre-swap node. Listening on `document` sidesteps
    // that entirely, since `document` itself is never replaced.
    document.addEventListener(
      'scroll',
      (event) => {
        if ((event.target as HTMLElement)?.scrollTop > 120) this.showWhatsappFab.set(true);
      },
      { passive: true, capture: true }
    );

    router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.routeFading.set(true);
      } else if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
        // Let the new route's DOM paint one frame before fading it in, so there's something to
        // fade in rather than catching the previous frame's content.
        requestAnimationFrame(() => this.routeFading.set(false));
      }

      // Sitewide page-view tracking — every completed navigation, not deduplicated (see
      // PageViewService.record's own doc comment for why this differs from the per-listing/
      // per-agent view counters). A separate `if`, not folded into the `else if` above: that one
      // also covers NavigationCancel/NavigationError for the fade animation, but a cancelled or
      // failed navigation never actually showed the visitor a page, so only NavigationEnd itself
      // should count here.
      if (event instanceof NavigationEnd) {
        let route = router.routerState.snapshot.root;
        while (route.firstChild) route = route.firstChild;
        const pathPattern = route.routeConfig?.path ?? event.urlAfterRedirects;
        pageViewService.record(pathPattern, event.urlAfterRedirects).subscribe({ error: () => {} });

        // Strip the query string first — /mapa is routinely reached with one (lat/lng or
        // listingId, from "ver en mapa" links across fraccionamientos, zone-analysis and
        // listing-detail), and a naive split('/') on the full URL would leave firstSegment as
        // "mapa?lat=...", never matching 'mapa' below.
        const firstSegment = event.urlAfterRedirects.split('?')[0].split('/').filter(Boolean)[0];
        this.hideWhatsappFab.set(firstSegment === 'map' || firstSegment === 'mapa');

        // Re-arm the reveal for the new page: hide immediately (the new route starts scrolled to
        // the top, right over its own hero/first-fold content again) until the listener above
        // sees the visitor scroll past it.
        this.showWhatsappFab.set(false);
      }
    });
  }
}
