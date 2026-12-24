// Shared circular-badge marker icon (category color + a white glyph) used by both /map's own POI
// checklist layer (map-view.component.ts) and the viability-report page's generator/competitor
// markers — one visual language for "this dot is a school/mall/hospital/..." across the app,
// instead of each page inventing its own pin style.
export function createPoiIcon(color: string, glyph: string): google.maps.Icon {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 34 34">` +
    `<circle cx="17" cy="17" r="16" fill="${color}" stroke="#fff" stroke-width="2"/>` +
    glyph +
    `</svg>`;
  return {
    url: `data:image/svg+xml;base64,${btoa(svg)}`,
    scaledSize: { width: 34, height: 34 } as google.maps.Size,
    anchor: { x: 17, y: 17 } as google.maps.Point
  };
}

// A chain's brand colors and initials on the same badge: enough to recognize it at a glance
// without reproducing its trademarked logo.
export function createBrandIcon(background: string, foreground: string, initials: string): google.maps.Icon {
  const size = initials.length > 1 ? 13 : 18;
  return createPoiIcon(
    background,
    `<text x="17" y="17" dy="0.35em" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="${size}" fill="${foreground}">${initials}</text>`
  );
}

// Estimated width of one character of the price pill's bold 12px label, in px — there's no DOM
// (and so no canvas measureText) available where icons are built, since this runs outside any
// component's render cycle; a flat per-character estimate is close enough to size the pill without
// visibly clipping or leaving excess padding for the short strings compact currency formatting
// produces (e.g. "$1.2M", "MX$615K").
const PRICE_PILL_CHAR_WIDTH = 7.2;
const PRICE_PILL_HEIGHT = 22;
const PRICE_PILL_PADDING_X = 10;
const PRICE_PILL_POINTER_HEIGHT = 6;

// A Zillow/Redfin-style price pill for a listing marker (map-view.component.ts) — replaces a
// plain colored dot with the actual price, so a visitor can judge listings at a glance without
// clicking each one. color distinguishes "my listings" from everyone else's, same as the plain
// dots this replaces. Sized dynamically per price string (see PRICE_PILL_CHAR_WIDTH above) since a
// fixed-width pill would either clip "MX$70.0M" or waste space around "$12K".
export function createPriceMarkerIcon(priceText: string, color: string): google.maps.Icon {
  const escaped = priceText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const width = Math.round(priceText.length * PRICE_PILL_CHAR_WIDTH + PRICE_PILL_PADDING_X * 2);
  const height = PRICE_PILL_HEIGHT;
  const radius = height / 2;
  const totalHeight = height + PRICE_PILL_POINTER_HEIGHT;
  const centerX = width / 2;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">` +
    `<path d="M ${centerX - 5} ${height} L ${centerX} ${totalHeight} L ${centerX + 5} ${height} Z" fill="${color}"/>` +
    `<rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" fill="${color}" stroke="#fff" stroke-width="1.5"/>` +
    `<text x="${centerX}" y="${height / 2}" text-anchor="middle" dominant-baseline="central" ` +
    `font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#fff">${escaped}</text>` +
    `</svg>`;

  return {
    url: `data:image/svg+xml;base64,${btoa(svg)}`,
    scaledSize: { width, height: totalHeight } as google.maps.Size,
    anchor: { x: centerX, y: totalHeight } as google.maps.Point
  };
}

export const SCHOOL_GLYPH =
  '<polygon points="17,10 26,14 17,18 8,14" fill="#fff"/>' +
  '<path d="M12,15.5 L12,20.5 Q17,23.5 22,20.5 L22,15.5" fill="none" stroke="#fff" stroke-width="1.6"/>' +
  '<line x1="26" y1="14" x2="26" y2="20" stroke="#fff" stroke-width="1.4"/>';

export const PHARMACY_GLYPH = '<rect x="14" y="8" width="6" height="18" rx="1.5" fill="#fff"/><rect x="8" y="14" width="18" height="6" rx="1.5" fill="#fff"/>';

export const MALL_GLYPH =
  '<path d="M13,14 C13,9.5 21,9.5 21,14" fill="none" stroke="#fff" stroke-width="1.8"/>' +
  '<path d="M11,14 L23,14 L22,26 L12,26 Z" fill="#fff"/>';

export const PARK_GLYPH = '<circle cx="17" cy="13" r="6.2" fill="#fff"/><rect x="15.3" y="18.5" width="3.4" height="7.5" fill="#fff"/>';

export const GYM_GLYPH =
  '<rect x="9" y="15.3" width="16" height="3.4" fill="#fff"/>' +
  '<rect x="6.5" y="11.5" width="4.5" height="11" rx="1.3" fill="#fff"/>' +
  '<rect x="23" y="11.5" width="4.5" height="11" rx="1.3" fill="#fff"/>';

export const CONVENIENCE_STORE_GLYPH =
  '<path d="M8,16 L17,9 L26,16 Z" fill="#fff"/>' +
  '<rect x="9" y="16" width="16" height="9" fill="#fff"/>' +
  '<rect x="14.5" y="19" width="5" height="6" fill="rgba(0,0,0,0.25)"/>';

// New for the viability report's traffic-generator map — a simple cross/plus reads as "hospital"
// at a 34px badge size without needing a more literal (and less legible at that size) icon.
export const HOSPITAL_GLYPH = '<rect x="14.5" y="9" width="5" height="18" rx="1" fill="#fff"/><rect x="8" y="15.5" width="18" height="5" rx="1" fill="#fff"/>';

// A simple bus silhouette — front window + body — distinct enough from the other glyphs at 34px.
export const BUS_GLYPH =
  '<rect x="8.5" y="11" width="17" height="13" rx="2.5" fill="#fff"/>' +
  '<rect x="11" y="13.2" width="12" height="4.6" rx="0.8" fill="' + '#000' + '" fill-opacity="0.18"/>' +
  '<circle cx="12.5" cy="24.5" r="1.8" fill="#fff"/><circle cx="21.5" cy="24.5" r="1.8" fill="#fff"/>';

// A fuel pump silhouette — body + nozzle hose — reads as "gas station" at 34px.
export const GAS_STATION_GLYPH =
  '<rect x="9" y="11" width="10" height="15" rx="1.2" fill="#fff"/>' +
  '<rect x="11.5" y="13.5" width="5" height="5" fill="rgba(0,0,0,0.25)"/>' +
  '<path d="M19,15 L22,15 L22,22.5 Q22,24 23.5,24 Q25,24 25,22.5 L25,13" fill="none" stroke="#fff" stroke-width="1.6"/>';

// Three stacked toy blocks of different heights — a generic "kids/childcare" pictogram rather
// than anything tied to a specific daycare brand.
export const CHILDCARE_GLYPH =
  '<rect x="8" y="18" width="6" height="6" rx="1" fill="#fff"/>' +
  '<rect x="15.5" y="12.5" width="6" height="11.5" rx="1" fill="#fff"/>' +
  '<rect x="23" y="16" width="5.5" height="8" rx="1" fill="#fff"/>';

// A trophy silhouette — generic "sports/athletics" pictogram, distinct from GYM_GLYPH's dumbbell
// so a "centro deportivo" (sports complex) reads as its own category rather than a second gym.
export const SPORTS_CENTER_GLYPH =
  '<path d="M12,9 L22,9 L22,14 Q22,19 17,19 Q12,19 12,14 Z" fill="#fff"/>' +
  '<path d="M12,10 Q8,10 8,13.5 Q8,17 12.5,17" fill="none" stroke="#fff" stroke-width="1.4"/>' +
  '<path d="M22,10 Q26,10 26,13.5 Q26,17 21.5,17" fill="none" stroke="#fff" stroke-width="1.4"/>' +
  '<rect x="15.5" y="19" width="3" height="4" fill="#fff"/>' +
  '<rect x="12.5" y="23.5" width="9" height="2" rx="1" fill="#fff"/>';

// A shopping-cart silhouette — shared by every grocery-chain category (Walmart, Chedraui, Bodega
// Aurrera, Tiendas 3B); they're distinguished from each other by badge color alone rather than by
// reproducing each chain's own trademarked logo, same as how OXXO already gets a generic
// convenience-store glyph instead of its real storefront branding.
export const SHOPPING_CART_GLYPH =
  '<path d="M8,9 L11,9 L14,20 L24,20 L26.5,12.5 L12.5,12.5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>' +
  '<circle cx="15.5" cy="24.5" r="1.8" fill="#fff"/><circle cx="22" cy="24.5" r="1.8" fill="#fff"/>';

// A classic bank-building silhouette (pediment + columns) — reads as "bank/ATM" without tying the
// icon to any one institution's branding.
export const BANK_GLYPH =
  '<polygon points="17,8 27,13 7,13" fill="#fff"/>' +
  '<rect x="8.5" y="14" width="2.6" height="10" fill="#fff"/>' +
  '<rect x="13.7" y="14" width="2.6" height="10" fill="#fff"/>' +
  '<rect x="18.9" y="14" width="2.6" height="10" fill="#fff"/>' +
  '<rect x="24.1" y="14" width="2.6" height="10" fill="#fff"/>' +
  '<rect x="7" y="25" width="20" height="2" rx="0.5" fill="#fff"/>';

// A road receding into the distance (converging edges + dashed centerline) — reads as "highway/
// road project" rather than a generic pin, for InfrastructureProjectType HighwayExpansion/NewRoad.
export const ROAD_GLYPH =
  '<polygon points="12,26 22,26 19,8 15,8" fill="#fff"/>' +
  '<line x1="17" y1="11" x2="17" y2="14.5" stroke="#000" stroke-opacity="0.3" stroke-width="1.4"/>' +
  '<line x1="17" y1="17" x2="17" y2="20.5" stroke="#000" stroke-opacity="0.3" stroke-width="1.4"/>' +
  '<line x1="17" y1="23" x2="17" y2="25" stroke="#000" stroke-opacity="0.3" stroke-width="1.4"/>';

// A factory silhouette (sawtooth roofline + smokestack) — InfrastructureProjectType
// IndustrialPark.
export const FACTORY_GLYPH =
  '<rect x="8" y="18" width="18" height="8" fill="#fff"/>' +
  '<polygon points="8,18 12,13 12,18" fill="#fff"/>' +
  '<polygon points="14,18 18,13 18,18" fill="#fff"/>' +
  '<polygon points="20,18 24,13 24,18" fill="#fff"/>' +
  '<rect x="21.5" y="7" width="3" height="7" fill="#fff"/>';

// A plain flag on a pole — InfrastructureProjectType Other, when none of the more specific
// glyphs above fit.
export const FLAG_GLYPH =
  '<line x1="12" y1="8" x2="12" y2="26" stroke="#fff" stroke-width="2"/>' +
  '<path d="M12,9 L24,12.5 L12,16 Z" fill="#fff"/>';

// A plain cross — reads as "church/temple" generically (any denomination) rather than depicting
// one specific building style. Used by the viability report's "Templo" traffic-generator category.
export const TEMPLE_GLYPH =
  '<rect x="15" y="8" width="4" height="18" fill="#fff"/>' +
  '<rect x="9" y="14" width="16" height="4" fill="#fff"/>';
