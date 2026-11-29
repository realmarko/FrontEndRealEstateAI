import {
  afterNextRender,
  Component,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { ListingGridComponent } from '../../shared/components/listing-grid/listing-grid.component';
import { StatePanelComponent } from '../../shared/components/state-panel/state-panel.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { AuthService } from '../../core/services/auth.service';
import { SeoService } from '../../core/services/seo.service';
import { TranslationService } from '../../core/services/translation.service';
import { ListingService } from '../../core/services/listing.service';
import { Listing } from '../../core/models/listing.model';
import { loadGoogleMaps } from '../../core/utils/load-google-maps';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink, TranslatePipe, ListingGridComponent, StatePanelComponent, SkeletonLoaderComponent],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css'
})
export class LandingComponent {
  @ViewChild('corridor') private readonly corridorRef?: ElementRef<HTMLElement>;
  @ViewChild('how') private readonly howRef?: ElementRef<HTMLElement>;
  @ViewChild('heroMap') private readonly heroMapRef?: ElementRef<HTMLDivElement>;

  private readonly zone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly listingService = inject(ListingService);
  private readonly router = inject(Router);

  // "Terrenos destacados" — no real "featured" flag exists on Listing (see ListingService.
  // fetchFeatured's own doc comment), so this is just the latest active listings: real data,
  // never placeholders/counts/prices made up for the home page.
  readonly featuredListings = signal<Listing[]>([]);
  readonly featuredLoading = signal(true);
  readonly featuredError = signal(false);

  // The hero's real map preview (replacing the old decorative SVG illustration) degrades to a
  // plain filled box on failure (see buildPreviewMap below, and .hero-map-fallback in the CSS)
  // rather than an alarming error panel — the featured grid further down is already the "list"
  // fallback a real visitor needs; this widget is a teaser, not the site's actual map tool.
  readonly mapPreviewFailed = signal(false);

  constructor(protected readonly auth: AuthService, protected readonly translation: TranslationService, seo: SeoService) {
    seo.set({
      title: 'Casas, departamentos y terrenos en venta y renta',
      description: 'Encuentra tu próxima propiedad en México: casas, departamentos y terrenos en venta y renta, con agentes e inmobiliarias verificadas.',
      path: '/'
    });

    this.loadFeatured();

    // afterNextRender (not AfterViewInit) because this view is server-rendered: AfterViewInit
    // can fire before hydration finishes repairing the DOM. A @ViewChild captured at that
    // point can still go stale moments later: this page's hero reads auth.isAuthenticated(),
    // which the server can't answer the same way the client can (no localStorage), so the
    // mismatch makes Angular redo this component's DOM ~25-60ms after the first render. The
    // 150ms delay — comfortably past that window — plus re-reading the ViewChild at that later
    // point rather than closing over an earlier value, is what actually dodges it.
    afterNextRender(() => {
      setTimeout(() => {
        this.revealOnScroll(this.corridorRef?.nativeElement);
        this.revealOnScroll(this.howRef?.nativeElement);
      }, 150);
    });
  }

  loadFeatured(): void {
    this.featuredLoading.set(true);
    this.featuredError.set(false);
    this.mapPreviewFailed.set(false);
    this.listingService.fetchFeatured(6).subscribe({
      next: (listings) => {
        this.featuredLoading.set(false);
        this.featuredListings.set(listings);
        if (this.isBrowser) this.initPreviewMapOnceReady();
      },
      error: () => {
        this.featuredLoading.set(false);
        this.featuredError.set(true);
      }
    });
  }

  // The hero's map container is static markup (always in the DOM, unlike the old approach where
  // it only appeared once the featured section's own @if flipped to its success branch), but
  // this still waits a frame before touching it: this component's own hero can still get
  // destroyed and rebuilt ~25-60ms after first paint (see the hydration-mismatch comment on
  // afterNextRender above) because the hero also reads auth.isAuthenticated(). Building the map
  // into a container that then gets thrown away would silently orphan it.
  private initPreviewMapOnceReady(): void {
    requestAnimationFrame(() => this.buildPreviewMap());
  }

  private buildPreviewMap(): void {
    const container = this.heroMapRef?.nativeElement;
    const listingsWithCoords = this.featuredListings().filter((l) => l.lat != null && l.lng != null);
    if (!container || listingsWithCoords.length === 0) {
      this.mapPreviewFailed.set(true);
      return;
    }

    loadGoogleMaps()
      .then(() => {
        const center = { lat: listingsWithCoords[0].lat!, lng: listingsWithCoords[0].lng! };
        const map = new google.maps.Map(container, {
          center,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          zoomControl: false,
          // A teaser, not a working tool — gestureHandling 'none' keeps a visitor's page-scroll
          // from accidentally getting captured by the embedded map underneath their cursor.
          gestureHandling: 'none',
          disableDoubleClickZoom: true
        });

        for (const listing of listingsWithCoords) {
          const marker = new google.maps.Marker({
            position: { lat: listing.lat!, lng: listing.lng! },
            map,
            title: listing.title
          });
          marker.addListener('click', () => {
            this.zone.run(() => this.router.navigateByUrl(this.translation.path('listings', listing.id)));
          });
        }
      })
      .catch(() => this.mapPreviewFailed.set(true));
  }

  /**
   * Adds 'in-view' the first time `el` scrolls into the viewport; CSS handles the actual motion.
   * Also reveals unconditionally after 15s no matter what: the content starts hidden
   * (opacity: 0) waiting for this class, so if the observer never fires for any reason — a
   * browser quirk, an extension interfering with it, anything — the section must not stay
   * invisible forever. 15s is deliberately long: it's a last resort for when the observer is
   * truly broken, not a race against how long a real visitor spends reading the hero before
   * scrolling — a shorter fallback (originally 2.5s) was firing before most visitors ever
   * scrolled this far, silently replacing the scroll-triggered reveal with an always-already-
   * visible section.
   */
  private revealOnScroll(el?: HTMLElement): void {
    if (!el) {
      return;
    }
    const reveal = () => el.classList.add('in-view');
    if (typeof IntersectionObserver === 'undefined') {
      reveal();
      return;
    }
    this.zone.runOutsideAngular(() => {
      const fallback = setTimeout(reveal, 15000);
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            clearTimeout(fallback);
            reveal();
            observer.disconnect();
          }
        },
        { threshold: 0.2, rootMargin: '-80px 0px' }
      );
      observer.observe(el);
    });
  }
}
