import { RenderMode, ServerRoute } from '@angular/ssr';
import { environment } from '../environments/environment';
import { slugFor } from './core/routing/route-slugs';

// EN/ES path pair for a dual-registered resource, e.g. ['listings', 'propiedades'].
function bothLangs(key: Parameters<typeof slugFor>[0]): [string, string] {
  return [slugFor(key, 'en'), slugFor(key, 'es')];
}

const PAGE_SIZE = 100;

// Walks a paginated anonymous list endpoint (PagedResult<T> shape: items/totalCount) to collect
// every id, so the build-time prerenderer can generate a static page per real listing/agent/
// owner/agency/fraccionamiento. Runs during `ng build` against the real deployed API (environment
// is swapped to the dev/prod absolute apiUrl by the same build's fileReplacements) for an actual
// deploy build.
//
// ci.yml's plain `ng build` (no fileReplacement, environment.ts's relative '/api') has no origin
// to fetch against at all — that's the ONLY case this degrades quietly to zero dynamic pages for,
// since that smoke-test build is never deployed. Any other failure (unreachable API, a bad
// response mid-pagination, an unexpected body shape) during a REAL dev-deploy/prod-deploy build
// is NOT swallowed — it throws and fails the whole build, same as any other build step. Silently
// shipping a production deploy with some or all of its dynamic pages missing their prerendered
// HTML (and so missing SEO/structured data for crawlers — the entire point of this mechanism)
// would be worse than a loud build failure that gets noticed and retried.
async function collectIds(listPath: string): Promise<{ id: string }[]> {
  if (!/^https?:\/\//.test(environment.apiUrl)) return [];

  const ids: { id: string }[] = [];
  let page = 1;
  let totalCount = Infinity;

  while ((page - 1) * PAGE_SIZE < totalCount) {
    const separator = listPath.includes('?') ? '&' : '?';
    const response = await fetch(`${environment.apiUrl}${listPath}${separator}page=${page}&pageSize=${PAGE_SIZE}`);
    if (!response.ok) {
      throw new Error(`collectIds(${listPath}): page ${page} returned HTTP ${response.status}`);
    }

    const body = (await response.json()) as { items?: { id: string | number }[]; totalCount?: number };
    if (!Array.isArray(body.items) || typeof body.totalCount !== 'number') {
      throw new Error(`collectIds(${listPath}): unexpected response shape on page ${page}`);
    }

    totalCount = body.totalCount;
    for (const item of body.items) {
      ids.push({ id: String(item.id) });
    }
    page++;
  }

  return ids;
}

// Routes guarded by authGuard have no meaningful server-rendered state (no auth session exists
// during a build) — prerendering them would just bake in a logged-out redirect. Render them
// client-side only, same as the two already-dynamic auth-gated edit routes below.
// Single-path (not EN/ES dual-registered) guarded routes — unchanged from before the localization
// pass, since none of them is reachable by an anonymous/SEO-relevant visitor.
const clientOnlyPaths = [
  'favorites',
  'messages',
  'saved-searches',
  'admin/tiendas-verificadas',
  'admin/consultas-de-pago',
  'pipeline',
  'admin/errors',
  'admin/captacion-terrenos',
  'admin/estadisticas',
  'admin/precio-m2',
  'admin/fraccionamientos',
  'admin/inmobiliarias',
  'admin/eb-feature-flags'
];

// Guarded sub-routes nested under a dual-registered public resource (see
// core/routing/localized-route.ts's pairRoutes()) — both language paths exist in app.routes.ts,
// so both need an explicit Client entry here too, or the '**' catch-all would wrongly try to
// prerender them. **Keep this list in sync with every guarded pairRoutes(key, suffix, ...) call in
// app.routes.ts** — there's no automatic link between the two files.
const dualLangGuardedSuffixes: [Parameters<typeof slugFor>[0], string][] = [
  ['listings', 'new'],
  ['agents', 'new'],
  ['agents', 'edit'],
  ['owners', 'new'],
  ['owners', 'edit'],
  ['agencies', 'edit'],
  ['agencies', 'new']
];

export const serverRoutes: ServerRoute[] = [
  ...clientOnlyPaths.map((path): ServerRoute => ({ path, renderMode: RenderMode.Client })),
  ...dualLangGuardedSuffixes.flatMap(([key, suffix]) =>
    bothLangs(key).map((slug): ServerRoute => ({ path: `${slug}/${suffix}`, renderMode: RenderMode.Client }))
  ),
  ...bothLangs('listings').map((slug): ServerRoute => ({ path: `${slug}/:id/edit`, renderMode: RenderMode.Client })),
  // Client-only, not prerendered: unlike the listing page itself, this calls the rate-limited
  // viability-preview endpoint (9 DENUE lookups) on load — prerendering it for every Land/
  // commercial listing at build time would burn that external quota on every deploy for a page
  // that doesn't need search-engine/link-preview treatment the way the listing page does. Both
  // language paths now registered (see app.routes.ts's own pairRoutes call for these two), same
  // reasoning as dualLangGuardedSuffixes above.
  ...bothLangs('listings').flatMap((slug): ServerRoute[] => [
    { path: `${slug}/:id/viabilidad-comercial`, renderMode: RenderMode.Client },
    { path: `${slug}/:id/analisis-residencial`, renderMode: RenderMode.Client }
  ]),
  // Client-only for the same reason as the two routes above: each visit calls
  // businessDensity (DENUE-backed) 3x for the zone's own niche-category counts — prerendering
  // one of these per curated zone on every deploy would burn that quota for no SEO benefit (the
  // hub page above already carries the crawlable copy/links; this route's own static
  // title/description still come from SeoService on first client render).
  ...bothLangs('zoneAnalysis').map((slug): ServerRoute => ({ path: `${slug}/:slug`, renderMode: RenderMode.Client })),
  { path: 'admin/inmobiliarias/:id/edit', renderMode: RenderMode.Client },
  ...bothLangs('listings').map(
    (slug): ServerRoute => ({
      path: `${slug}/:id`,
      renderMode: RenderMode.Prerender,
      getPrerenderParams: () => collectIds('/listings')
    })
  ),
  ...bothLangs('agents').map(
    (slug): ServerRoute => ({
      path: `${slug}/:id`,
      renderMode: RenderMode.Prerender,
      getPrerenderParams: () => collectIds('/agents')
    })
  ),
  ...bothLangs('owners').map(
    (slug): ServerRoute => ({
      path: `${slug}/:id`,
      renderMode: RenderMode.Prerender,
      getPrerenderParams: () => collectIds('/owners')
    })
  ),
  ...bothLangs('agencies').map(
    (slug): ServerRoute => ({
      path: `${slug}/:id`,
      renderMode: RenderMode.Prerender,
      getPrerenderParams: () => collectIds('/brokerages/directory')
    })
  ),
  ...bothLangs('developments').map(
    (slug): ServerRoute => ({
      path: `${slug}/:id`,
      renderMode: RenderMode.Prerender,
      getPrerenderParams: () => collectIds('/fraccionamientos/published')
    })
  ),
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
