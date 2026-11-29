import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { DOCUMENT } from '@angular/common';
import { environment } from '../../../environments/environment';
import { isBrowser } from '../utils/platform';

export interface PageSeo {
  title: string;
  description: string;
  // Relative to the site root (e.g. '/listings/abc123'), not an absolute URL — buildCanonical
  // below is the one place that knows the real origin, so every caller can stay environment-
  // agnostic (dev/dev-deploy/prod-deploy all resolve to a different real domain).
  path: string;
  image?: string;
  // 'website' for list/static pages, 'article' for a single entity's own profile/bio-style detail
  // page (agent, agency), 'product' for a single for-sale/for-rent item (a listing) — the Open
  // Graph types that actually describe what each of this site's page shapes is.
  type?: 'website' | 'article' | 'product';
  // The SAME logical page's path in each language — present only for pages built from
  // core/routing/route-slugs.ts's PUBLIC_SLUGS (see TranslationService.path()). Emits
  // <link rel="alternate" hreflang="..."> pairs so search engines treat /listings and /propiedades
  // as translations of each other rather than duplicate content. Omitted for pages with no public
  // language pair (home, every authGuard-only admin/utility page).
  hreflang?: { en: string; es: string };
  // A schema.org JSON-LD object (RealEstateListing, RealEstateAgent, Place, ...) — omitted for
  // every page except the dynamic entity-detail ones, which build and pass their own. Cleared
  // automatically on any set() call that doesn't pass one, so navigating away from a detail page
  // never leaves a stale listing's structured data describing the next page the visitor lands on.
  structuredData?: Record<string, unknown>;
}

// The one production origin — canonical/hreflang must always point here, even when this exact
// code is serving dev.espacial.com.mx, so a QA deploy never competes with prod for the same
// content in search results. (environment.siteUrl differs per deploy target on purpose for
// everything else — QR codes, absolute image URLs — this is the one deliberate exception.)
const PRODUCTION_ORIGIN = 'https://espacial.com.mx';
const SITE_NAME = 'Espacial.com.mx';
const DEFAULT_DESCRIPTION =
  'Encuentra casas, departamentos y terrenos en venta y renta en México. Propiedades verificadas, agentes e inmobiliarias.';
// A raster PNG, not favicon.svg — WhatsApp/Facebook/LinkedIn's link-preview bots don't reliably
// render SVG for og:image, so pages with no own image fell back to a blank preview card.
const DEFAULT_IMAGE = '/og-image.png';
// A search snippet/social preview truncates well past this anyway — capping here means every
// caller can pass a raw free-text field (a listing/agent/agency's own description or bio)
// straight through instead of each remembering to slice it themselves.
const MAX_DESCRIPTION_LENGTH = 160;

// A plain .slice(0, N) on a long free-text field (a listing's own description, an agent's bio)
// cuts mid-word with no indication anything was cut — confirmed in the wild as a meta description
// ending mid-phrase ("...a 5 min de"), which reads as broken rather than merely short. Backs up to
// the last whole word under the budget instead, reserving 1 character for the "…" that signals
// the cut was intentional.
function truncateAtWordBoundary(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut) + '…';
}

// Centralizes every page's <title>/meta tag management (Angular's own Title/Meta services, a
// manual <link rel="canonical">, and Open Graph/Twitter Card tags) so each route component
// makes one call instead of repeating this boilerplate — see feedback_seo_every_new_page memory:
// every new route is expected to call this, not just the pages covered in the initial pass.
//
// The 5 dynamic entity-detail routes are prerendered at build time (app.routes.server.ts), so
// WhatsApp/Facebook/Twitter's link-preview bots now see these tags in the raw static HTML too,
// not just Google's own JS-executing crawler.
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isBrowser();

  // In the browser, the real request origin is always correct (and more precise than a
  // hardcoded value — e.g. `ng serve` on a non-default port). During prerendering there's no
  // real request host to read at all (Angular's build-time renderer uses a meaningless internal
  // placeholder), so og:url/canonical/structured-data URLs baked into the static HTML fall back
  // to the environment's own known public origin instead. Public so every other call site that
  // needs an absolute site URL (QR codes, a detail page's own structured-data url) shares this
  // one definition instead of re-deriving it.
  readonly origin: string = this.isBrowser ? this.document.location.origin : environment.siteUrl;

  // Dev-deploy only (never true for environment.ts/prod-deploy) — see setRobots below and the
  // PRODUCTION_ORIGIN comment above for the two halves of "don't let Google index the QA site".
  private readonly isDevEnvironment = environment.isDevEnvironment;
  private readonly canonicalOrigin = this.isDevEnvironment ? PRODUCTION_ORIGIN : this.origin;

  set(page: Partial<PageSeo> & Pick<PageSeo, 'title' | 'description' | 'path'>): void {
    const fullTitle = `${page.title} | ${SITE_NAME}`;
    // Collapse whitespace before truncating, not after — a free-text field's \r\n/leading
    // whitespace would otherwise eat into the length budget with junk instead of real content.
    const normalized = (page.description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim();
    const description = truncateAtWordBoundary(normalized, MAX_DESCRIPTION_LENGTH);
    // canonicalOrigin, not this.origin — on dev-deploy these are shared/indexed externally, so
    // they must point at the real production domain just like setCanonical/setHreflang below do;
    // this.origin stays reserved for same-session things like a QR code, where showing the
    // visitor's actual current page (dev or prod) is the correct behavior instead.
    const url = `${this.canonicalOrigin}${page.path}`;
    const image = page.image ? this.absoluteUrl(page.image) : `${this.canonicalOrigin}${DEFAULT_IMAGE}`;
    const type = page.type ?? 'website';

    this.title.setTitle(fullTitle);
    this.meta.updateTag({ name: 'description', content: description });

    this.meta.updateTag({ property: 'og:title', content: fullTitle });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ property: 'og:image', content: image });
    this.meta.updateTag({ property: 'og:type', content: type });
    this.meta.updateTag({ property: 'og:site_name', content: SITE_NAME });

    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.meta.updateTag({ name: 'twitter:title', content: fullTitle });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    this.meta.updateTag({ name: 'twitter:image', content: image });

    this.setRobots();
    this.setCanonical(`${this.canonicalOrigin}${page.path}`);
    this.setHreflang(page.hreflang);
    this.setStructuredData(page.structuredData ?? null);
  }

  // robots.txt is identical on every deploy target (it ships as a static public/ asset, not
  // environment-specific), so it can't tell dev.espacial.com.mx apart from prod — this meta tag
  // is the only thing that actually can, since it reads environment.isDevEnvironment at runtime.
  private setRobots(): void {
    if (this.isDevEnvironment) {
      this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    } else {
      this.meta.removeTag('name="robots"');
    }
  }

  private absoluteUrl(src: string): string {
    return src.startsWith('http') ? src : `${this.origin}${src}`;
  }

  // Angular's Meta service only manages <meta> tags, not arbitrary <link> tags — canonical has
  // to be done by hand, same approach any Angular app without a router-canonical plugin takes.
  private setCanonical(url: string): void {
    let link = this.document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', url);
  }

  // Re-creates the full set every call (simpler than find-and-update per hreflang value, and this
  // never runs often enough to matter) — cleared entirely when a page has no language pair, so
  // navigating from a dual-registered page to a single-path one doesn't leave stale alternate tags.
  private setHreflang(pair?: { en: string; es: string }): void {
    this.document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
    if (!pair) return;

    // Spanish is the site's default language (see TranslationService) — x-default points there.
    const entries: [string, string][] = [
      ['en', pair.en],
      ['es', pair.es],
      ['x-default', pair.es]
    ];
    for (const [hreflang, path] of entries) {
      const link = this.document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', hreflang);
      link.setAttribute('href', `${this.canonicalOrigin}${path}`);
      this.document.head.appendChild(link);
    }
  }

  // One <script type="application/ld+json"> per page, same find-or-create-then-update approach
  // as setCanonical. Google reads this even though it only exists in the DOM after Angular runs
  // (its crawler executes JS, unlike WhatsApp/Facebook's) — see the class comment above.
  private setStructuredData(data: Record<string, unknown> | null): void {
    const existing = this.document.querySelector<HTMLScriptElement>('script[data-seo-jsonld]');
    if (!data) {
      existing?.remove();
      return;
    }

    const script = existing ?? this.document.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute('data-seo-jsonld', '');
    script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...data });
    if (!existing) this.document.head.appendChild(script);
  }
}
