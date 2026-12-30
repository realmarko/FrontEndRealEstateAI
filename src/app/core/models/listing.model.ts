export type ListingType = 'sale' | 'rent';
// Pending is unused by the backend today (nothing ever sets it) — kept here only so a stray
// value doesn't silently fall through LISTING_STATUS_FROM_STRING's ?? fallback as 'active'.
export type ListingStatus = 'active' | 'pending' | 'soldOrRented' | 'removed';
export type PropertyType =
  | 'house'
  | 'condoHouse'
  | 'apartment'
  | 'residentialLand'
  | 'ranch'
  | 'office'
  | 'industrialWarehouse'
  | 'commercialLand'
  | 'industrialStorage'
  | 'retailSpace'
  | 'building'
  | 'room'
  | 'commercialStorage'
  | 'industrialLand'
  | 'land'
  | 'commercial'
  | 'shoppingPlaza';
// Single source of truth for the property-type dropdown, shared by the listing form and the
// map filter — each option's label lives at `listingForm.<value>` in the i18n files.
// 'commercial', 'commercialLand', and 'industrialLand' are deliberately excluded: 'commercial'
// duplicated 'commercialLand' ("Terreno comercial") with no distinct meaning of its own, and
// 'commercialLand'/'industrialLand' were removed from the picker by request. Kept out of
// PropertyType's selectable options but not out of the type/i18n/mapping entirely, so any
// pre-existing listing that already has one of these values keeps reading, editing, and
// displaying correctly — only new listings can no longer choose them.
export const PROPERTY_TYPE_OPTIONS: PropertyType[] = [
  'house',
  'condoHouse',
  'apartment',
  'residentialLand',
  'ranch',
  'office',
  'industrialWarehouse',
  'industrialStorage',
  'retailSpace',
  'building',
  'room',
  'commercialStorage',
  'land',
  'shoppingPlaza'
];

// For filtering existing listings (map, search), not creating new ones — unlike
// PROPERTY_TYPE_OPTIONS, this includes 'commercial'/'commercialLand'/'industrialLand' so a
// pre-existing listing with one of those values can still be found by filtering for its exact
// type, not just 'all'.
export const PROPERTY_TYPE_FILTER_OPTIONS: PropertyType[] = [
  ...PROPERTY_TYPE_OPTIONS,
  'commercial',
  'commercialLand',
  'industrialLand'
];

export type Currency = 'MXN' | 'USD';

// PropertyType values with no residential dwelling of their own — raw land, and commercial/
// industrial structures (office, retail, storage, warehouse). These get the land/commercial
// characteristics section and the ROI calculator; bedrooms/bathrooms/garden/HOA (residential-
// dwelling-only concepts) are hidden for all of them. 'commercial' stays in this list (even
// though it's no longer selectable — see PROPERTY_TYPE_OPTIONS) so a pre-existing listing with
// that value still gets the right sections.
export const LAND_OR_COMMERCIAL_PROPERTY_TYPES: PropertyType[] = [
  'land',
  'commercial',
  'residentialLand',
  'commercialLand',
  'industrialLand',
  'office',
  'retailSpace',
  'building',
  'commercialStorage',
  'industrialStorage',
  'industrialWarehouse',
  'shoppingPlaza'
];

// Subset of the above with no structure at all — raw land only. Also hides parking/floors/
// year-built/heating-cooling (structure-only concepts), on top of the residential-dwelling
// fields every LAND_OR_COMMERCIAL_PROPERTY_TYPES member already hides.
export const PURE_LAND_PROPERTY_TYPES: PropertyType[] = ['land', 'residentialLand', 'commercialLand', 'industrialLand'];

// Single source of truth for the gate — used by both the form (which section to show) and
// listing-detail (whether to show the ROI calculator), so the two can't drift out of sync.
export function isLandOrCommercialPropertyType(propertyType: PropertyType | null | undefined): boolean {
  return propertyType != null && LAND_OR_COMMERCIAL_PROPERTY_TYPES.includes(propertyType);
}

export function isPureLandPropertyType(propertyType: PropertyType | null | undefined): boolean {
  return propertyType != null && PURE_LAND_PROPERTY_TYPES.includes(propertyType);
}

// Houses that can ALSO qualify for the "Reporte de Viabilidad Comercial" — explicit user request,
// 2026-12-13: a house on a corner lot / busy avenue can have real commercial potential, so it
// shouldn't be limited to LAND_OR_COMMERCIAL_PROPERTY_TYPES's own residential-field-hiding gate
// (a house must keep its bedrooms/bathrooms/garden/HOA). No characteristic filter — like land, the
// report itself scores low for a house with no real commercial potential rather than hiding the
// report preemptively. 'apartment' is deliberately excluded (a single unit in a building, not
// something a visitor could repurpose as its own business premises the way a house's lot can be).
export const COMMERCIAL_VIABILITY_HOUSE_PROPERTY_TYPES: PropertyType[] = ['house', 'condoHouse'];

function mentionsFraccionamiento(text: string | null | undefined): boolean {
  return !!text && text.toLowerCase().includes('fraccionamiento');
}

// A house/condo on less land than this (or with none recorded) gets no commercial report. Mirrors
// the backend's Listing.MinHouseLotSizeSqm.
export const MIN_HOUSE_LOT_SIZE_SQM = 200;

// Single source of truth for "does this listing get the commercial-viability report" — a superset
// of isLandOrCommercialPropertyType, used where eligibility for that report/preview/form-section is
// decided (listing-detail, viability-report-page, the listing form, and the backend's own mirrored
// ViabilityEligiblePropertyTypes). isLandOrCommercialPropertyType itself is untouched: it still
// gates the residential-field-hiding behavior, which must never apply to a house.
//
// title/description are checked only for the house/condoHouse branch (explicit user request,
// 2026-12-20): a house whose own listing says "fraccionamiento" sits inside a private gated
// development, with none of the street-frontage commercial potential the corner-lot/busy-avenue
// house case above was meant for — never run or show the report for it. Land keeps being eligible
// even when its own listing mentions "fraccionamiento" (e.g. a lot sold out of one being
// subdivided); this exclusion only narrows the house/condo branch, not isLandOrCommercialPropertyType.
export function isCommercialViabilityEligiblePropertyType(
  propertyType: PropertyType | null | undefined,
  title?: string | null,
  description?: string | null,
  lotSizeSqm?: number | null
): boolean {
  if (isLandOrCommercialPropertyType(propertyType)) return true;
  if (propertyType == null || !COMMERCIAL_VIABILITY_HOUSE_PROPERTY_TYPES.includes(propertyType)) return false;
  if ((lotSizeSqm ?? 0) < MIN_HOUSE_LOT_SIZE_SQM) return false;
  return !mentionsFraccionamiento(title) && !mentionsFraccionamiento(description);
}

// Maps a listing's own PropertyType to the BusinessTypeCriteria.Key it already matches, so the
// viability report can put that giro first instead of whatever else happens to tie it on score —
// a nave industrial being "100% apta para Bodega/nave industrial" is the obvious headline, not
// something a visitor should have to notice buried under "Farmacia" just because both hit 100%.
// Deliberately conservative: a raw-land type (land/residentialLand/commercialLand/industrialLand)
// doesn't declare what it will become, so those are left unmapped and fall back to pure score
// ranking, same as 'building'/'commercialStorage' (too ambiguous to map to one specific giro).
const PROPERTY_TYPE_TO_BUSINESS_TYPE_KEY: Partial<Record<PropertyType, string>> = {
  industrialWarehouse: 'warehouse',
  industrialStorage: 'warehouse',
  office: 'office',
  shoppingPlaza: 'shopping_plaza',
  retailSpace: 'local_comercial'
};

// From this score up a lot counts as fit for a giro.
const FIT_SCORE = 80;

// The order giros are shown in, shared by the full report and the listing page's teaser (and kept
// in step with the backend's ViabilityRanking, which orders the PDF): chains the lot is fit for go
// first, since they are who buys it, then everything by score. The giro matching the listing's own
// PropertyType only wins a tie, so it never shows a lower score as the best one of its group.
export function rankBusinesses(businesses: BusinessViability[], propertyType: PropertyType | null | undefined): BusinessViability[] {
  const isFitChain = (b: BusinessViability) => b.isChain && b.score >= FIT_SCORE;
  const ranked = [...businesses].sort((a, b) => Number(isFitChain(b)) - Number(isFitChain(a)) || b.score - a.score);
  const matchKey = matchingBusinessTypeKey(propertyType);
  const matchIndex = matchKey ? ranked.findIndex((b) => b.key === matchKey) : -1;
  if (matchIndex <= 0 || isFitChain(ranked[matchIndex]) !== isFitChain(ranked[0]) || ranked[matchIndex].score !== ranked[0].score) return ranked;
  const [match] = ranked.splice(matchIndex, 1);
  return [match, ...ranked];
}

export function matchingBusinessTypeKey(propertyType: PropertyType | null | undefined): string | null {
  return (propertyType != null && PROPERTY_TYPE_TO_BUSINESS_TYPE_KEY[propertyType]) || null;
}

// Property types with individual living rooms (cocina/sala/comedor) and the amenities section
// below — a single dwelling unit, as opposed to raw land/commercial-industrial structures or a
// single rented room.
export const HOUSE_OR_APARTMENT_PROPERTY_TYPES: PropertyType[] = ['house', 'condoHouse', 'apartment'];

export function isHouseOrApartmentPropertyType(propertyType: PropertyType | null | undefined): boolean {
  return propertyType != null && HOUSE_OR_APARTMENT_PROPERTY_TYPES.includes(propertyType);
}

export type LandTenureType = 'privado' | 'ejidal' | 'comunal' | 'enRegularizacion';
export type VialidadType = 'avenidaPrincipal' | 'calleSecundaria' | 'privada';
export type LotShapeType = 'regular' | 'irregular';
export type TopographyType = 'plana' | 'inclinada';
export type ConstructionConditionType = 'nueva' | 'usada' | 'remodelada' | 'enObra';
export type CardinalOrientationType =
  | 'norte'
  | 'sur'
  | 'este'
  | 'oeste'
  | 'noreste'
  | 'noroeste'
  | 'sureste'
  | 'suroeste';

export interface Listing {
  id: string;
  title: string;
  description: string;
  status: ListingStatus;
  price: number;
  priceOnRequest?: boolean;
  currency: Currency;
  type: ListingType;
  propertyType?: PropertyType;
  // Structured fields the form edits directly.
  street: string;
  colonia: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  // Derived, read-only display string built by fromDto() (listing-api.adapter.ts) by joining the
  // fields above — never submitted by the form (see ListingInput's Omit list below). Used by the
  // card, the detail page, the map popup, and the free-text search in listing-list/map-view.
  address: string;
  bedrooms: number;
  bathrooms: number;
  areaSqm: number;
  yearBuilt?: number;
  parkingSpaces?: number;
  parkingIsCovered?: boolean;
  floors?: number;
  lotSizeSqm?: number;
  gardenSizeSqm?: number;
  hasHeatingCooling: boolean;
  hasRoofGarden: boolean;
  hoaFee?: number;
  videoTourUrl?: string;
  constructionCondition?: ConstructionConditionType;
  facadeOrientation?: CardinalOrientationType;
  hasNaturalGas?: boolean;
  hasLpGas?: boolean;
  hasCistern?: boolean;
  cisternCapacityLiters?: number;
  hasWell?: boolean;
  hasKitchen?: boolean;
  hasLivingRoom?: boolean;
  hasDiningRoom?: boolean;
  hasPool?: boolean;
  hasTerrace?: boolean;
  hasBalcony?: boolean;
  hasServiceRoom?: boolean;
  hasLaundryArea?: boolean;
  hasStorageRoom?: boolean;
  hasGym?: boolean;
  hasSecurity?: boolean;
  hasElevator?: boolean;
  hasBbqArea?: boolean;
  landUseZoning?: string;
  landUseCategoryId?: number;
  landTenure?: LandTenureType;
  hasEjidalCertificate?: boolean;
  cosCoefficient?: number;
  cusCoefficient?: number;
  maxHeightMeters?: number;
  isFreeOfLiens?: boolean;
  hasPropertyTaxDebt?: boolean;
  hasWaterDebt?: boolean;
  // Financing the seller/agent is open to for this listing — only meaningful for sale listings
  // (see ListingFormComponent.isFundingSectionVisible()), mirrors Inquiry's own FundingMethod
  // options (Cash/BankLoan/InfonavitFovissste) but as 3 independent, non-exclusive flags since a
  // seller can accept more than one.
  acceptsCashPayment?: boolean;
  acceptsBankFinancing?: boolean;
  acceptsInfonavitFovissste?: boolean;
  frontageWidthMeters?: number;
  frontageDepthMeters?: number;
  commercialUnitCount?: number;
  hasApartmentUnit?: boolean;
  hasPotableWater?: boolean;
  hasDrainage?: boolean;
  hasElectricity?: boolean;
  hasThreePhaseElectricity?: boolean;
  hasTelecomService?: boolean;
  hasVehicleAccess?: boolean;
  hasPavedStreet?: boolean;
  isDeadEndStreet?: boolean;
  accessPointLatitude?: number;
  accessPointLongitude?: number;
  hasNearbyUTurn?: boolean;
  isCornerLot?: boolean;
  streetFrontageCount?: number;
  primaryVialidadType?: VialidadType;
  lotShape?: LotShapeType;
  topography?: TopographyType;
  isFloodRiskZone?: boolean;
  cadastralValue?: number;
  // Which of the owning agent's brokerages this listing is published under — null/undefined for
  // an independent agent, or one who hasn't picked one. Editable (see ListingInput); contrast
  // with ownerCompany below, which is a read-only display string.
  brokerageId?: number;
  ownerCompany?: string;
  imageUrls: string[];
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhotoUrl?: string;
  createdAt: string;
  lat?: number;
  lng?: number;
  viewCount: number;
  // BusinessTypeCriteria.Key values this listing cleared 80% viability for — see
  // ListingDto.ViableForBusinessTypes on the backend. Empty for most listings (anything that
  // isn't Land/Commercial, or that hasn't cleared 80% for any giro).
  viableForBusinessTypes: string[];
  // Admin-only override (ListingsController.UpdateOwnerContact) — when true, listing-detail shows
  // ownerContact*'s free-text info instead of the agent card built from ownerName/ownerEmail
  // above. Edited through its own endpoint, not the regular create/update form (see ListingInput's
  // Omit below), since it needs admin authorization regardless of who owns the listing.
  hideAgentContact: boolean;
  ownerContactName?: string;
  ownerContactPhone?: string;
  ownerContactEmail?: string;
}

// The write model splits photos in two: URLs already hosted somewhere (pasted external links,
// or S3 URLs kept from a previous edit) vs. raw File objects the browser just picked, which the
// backend uploads to S3 itself — see ListingsController.BuildImageUrlsAsync.
export type ListingInput = Omit<
  Listing,
  | 'id'
  // Edited through its own endpoint (ListingsController.UpdateStatus / updateStatus() — the
  // "Marcar como vendida/rentada" flow), not the regular create/update form.
  | 'status'
  | 'ownerId'
  | 'ownerName'
  | 'ownerEmail'
  | 'ownerPhotoUrl'
  | 'createdAt'
  | 'imageUrls'
  | 'address'
  | 'viewCount'
  | 'viableForBusinessTypes'
  | 'hideAgentContact'
  | 'ownerContactName'
  | 'ownerContactPhone'
  | 'ownerContactEmail'
> & {
  existingImageUrls: string[];
  photos: File[];
};

// ListingsController.UpdateOwnerContact's own payload shape — admin-only, submitted separately
// from the regular ListingInput update (see listing-form.component.ts).
export interface ListingOwnerContactInput {
  hideAgentContact: boolean;
  ownerContactName?: string;
  ownerContactPhone?: string;
  ownerContactEmail?: string;
}

// Display-only fallback for a listing with zero real photos — never write this into a
// Listing's own imageUrls, or a fake stock photo could round-trip back to the server as if
// it were real (see fromDto in listing-api.adapter.ts).
export const DEFAULT_LISTING_IMAGE = 'https://picsum.photos/640/400';

export interface PriceHistoryEntry {
  price: number;
  currency: Currency;
  recordedAt: string;
}

export interface ListingQuota {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
}

export interface CmaStats {
  count: number;
  minPrice?: number;
  maxPrice?: number;
  avgPricePerSqFt?: number;
  medianPricePerSqFt?: number;
  avgDaysOnMarket?: number;
}

export interface CmaResult {
  sale: CmaStats;
  rent: CmaStats;
  comparables: Listing[];
}

// Shared by admin-price-stats and listing-detail's admin-only price-comparison section — below
// this, a bucket's avg/median is one or two listings pretending to be a market figure.
export const LOW_SAMPLE_PRICE_COUNT_THRESHOLD = 3;

// Admin-only roll-up (ListingService.getPricePerSqmStats) — one row per State/City/Colonia/
// ListingType/PropertyType combo. Sample sizes are tiny at current listing volume; never render
// this where a visitor could mistake a 1-listing bucket for a real market average.
export interface PricePerSqmStat {
  state: string;
  city: string;
  colonia: string;
  listingType: ListingType;
  propertyType: PropertyType;
  count: number;
  avgPricePerSqm: number;
  medianPricePerSqm: number;
}

// Admin-only (ListingService.getPricePerSqmComparison) — one listing's own price/m² against
// comparables at increasingly broad zone levels. count === 0 means no comparable exists at that
// level; comparison is null whenever there's nothing to compare against (count === 0) or the
// listing itself has no price/m² (price-on-request, or missing area).
export interface ZonePriceComparison {
  label: string;
  count: number;
  avgPricePerSqm?: number;
  medianPricePerSqm?: number;
  comparison: 'above' | 'below' | 'equal' | null;
}

export interface ListingPriceComparison {
  subjectPricePerSqm?: number;
  zipCode: ZonePriceComparison;
  colonia: ZonePriceComparison;
  city: ZonePriceComparison;
  state: ZonePriceComparison;
}

export interface ViabilityCheck {
  label: string;
  // true = meets the criterion, false = fails it, null = not applicable/not evaluated for this
  // business type (e.g. a population check where no census data covers this point).
  passed: boolean | null;
  detail: string;
}

export interface NearbyBusiness {
  name: string;
  distanceMeters: number;
  lat: number;
  lng: number;
}

export interface TrafficGenerator extends NearbyBusiness {
  category: string;
}

// One "ancla" DENUE category (mercado, iglesia, escuela...) with counts at 500 m/1000 m of the
// point, shared with Lead's own "Qué hay cerca" report (admin captación panel) — see the backend's
// PoiCategoryResultDto.
export interface PoiCategoryResult {
  key: string;
  displayName: string;
  count500m: number;
  count1000m: number;
  // Nearest first, capped at 2 — empty when count1000m is 0.
  ejemplos: NearbyBusiness[];
  // False when this category's own DENUE search failed server-side.
  disponible: boolean;
}

// An admin-captured announced infrastructure project near this point (see
// InfrastructureProject on the backend) — type/status kept as the backend's raw .ToString()
// strings since this is read-only, never sent back.
export interface NearbyInfrastructureProject {
  name: string;
  description: string | null;
  type: string;
  status: string;
  distanceMeters: number;
  announcedDate: string;
  expectedCompletionDate: string | null;
  sourceUrl: string | null;
}

// The nearest SICT federal-highway traffic-count station (see TrafficCountStation on the backend)
// — real measured TDPA (vehicles/day average), shown as informational context only, never a
// pass/fail criterion. null when no station is within reach (most listings aren't near a federal
// highway counting station — that's expected, not a data failure).
export interface NearbyTrafficCountStation {
  routeName: string;
  routeKey: string | null;
  state: string;
  tdpa: number;
  period: string;
  distanceMeters: number;
}

// The nearest mapped river/canal/lake, informational only for the same reason as
// NearbyTrafficCountStation above — CONAGUA's real zona-federal buffer varies by fclass and isn't
// decided yet, so this isn't (yet) a pass/fail criterion. null when nothing is mapped within
// reach, which today also covers any point outside Puebla/Tlaxcala/Querétaro (the only states this
// import covers so far).
export interface NearbyWaterFeature {
  name: string | null;
  fclass: string;
  distanceMeters: number;
}

// The nearest mapped railway track, same informational-only reasoning as NearbyWaterFeature above.
export interface NearbyRailway {
  name: string | null;
  fclass: string;
  distanceMeters: number;
}

export interface NearbyRoad {
  name: string | null;
  classification: string;
  distanceMeters: number;
  lat: number;
  lng: number;
  // The road's own shape near this point (from OSM), for drawing it highlighted on the map —
  // empty when no geometry came back for it.
  geometry: { lat: number; lng: number }[];
}

export interface BusinessViability {
  key: string;
  // DENUE found no competitor and Google has not been asked about this giro yet.
  competitionUnverified?: boolean;
  displayName: string;
  // A commercial chain's giro, shown first when the lot is fit for it (see rankBusinesses).
  isChain: boolean;
  score: number;
  // Set when a hard-blocker (flood risk, unresolved liens/debts) caps the score below what the
  // passed/applicable ratio alone would give.
  scoreCapReason: string | null;
  checks: ViabilityCheck[];
  nearbyCompetitors: NearbyBusiness[];
  // "google_places" when nearbyCompetitors came from the Places fallback (DENUE had nothing
  // registered for this giro/point) instead of DENUE itself; null otherwise.
  competitorsDataSource: string | null;
  // "Mapa de oportunidad"'s region-wide Puntaje/Confianza for this business type at this point —
  // null together when an admin hasn't run the recompute for this giro yet (see
  // GeomarketingController's own recompute endpoint), not when it genuinely scores low. Never a
  // live, single-point estimate — see the backend's own comment on why.
  oportunidadPuntaje: number | null;
  oportunidadConfianza: number | null;
  oportunidadExplanation: string | null;
  // Graded (non pass/fail) adjustments behind the gap between checks' pass ratio and score —
  // co-tenancy synergy/canibalización and the same-giro direct-competitor penalty. Shown as a
  // transparent legend so a reader can see exactly where each +/- point came from.
  scoreAdjustments: ScoreAdjustment[];
}

export interface ScoreAdjustment {
  label: string;
  delta: number;
}

export interface ViabilityAnalysis {
  lat: number;
  lng: number;
  populationInRadius: number | null;
  socioeconomicScore: number | null;
  populationDataAvailable: boolean;
  businesses: BusinessViability[];
  hiddenBusinesses?: number;
  // "Qué hay cerca" — replaced trafficGenerators (2026-12-01): same DENUE categories, now a
  // 500 m/1000 m count table instead of a capped named list.
  poiProximity: PoiCategoryResult[];
  // Already baked into populationInRadius (see CatchmentBarrierFraction's own backend comment) —
  // set only when a mapped river/canal/railway actually cut the census block's population down.
  // e.g. 0.42 means only ~42% of it counted. Null (not 1.0) when nothing crosses it.
  catchmentBarrierFraction: number | null;
  // Public transit stops near the point (Overpass) — not DENUE-sourced, kept as its own named list.
  nearbyTransit: TrafficGenerator[];
  transitDataUnavailable: boolean;
  nearbyRoads: NearbyRoad[];
  nearbyInfrastructureProjects: NearbyInfrastructureProject[];
  nearbyTrafficCountStation: NearbyTrafficCountStation | null;
  nearestWaterFeature: NearbyWaterFeature | null;
  nearestRailway: NearbyRailway | null;
  // True when the lookup itself failed (e.g. OpenStreetMap/Overpass down) rather than genuinely
  // finding nothing nearby — an empty list looks identical either way otherwise.
  roadsDataUnavailable: boolean;
  // Real-time congestion snapshot (Google Routes API) for the nearest major road — 0/1/2 =
  // Low/Moderate/High (TrafficCongestionLevel's own numeric order on the backend), null when no
  // nearby road had geometry to measure or the lookup failed (see trafficDataUnavailable).
  trafficCongestionLevel: 0 | 1 | 2 | null;
  trafficCongestionRoadName: string | null;
  trafficDataUnavailable: boolean;
}

// House/apartment counterpart to ViabilityAnalysis — comparables-based pricing instead of
// business-type scoring. See ResidentialAnalysisPageComponent / ListingService.getResidentialAnalysisPreview.
export interface RentalYieldEstimate {
  nearbyRentCount: number;
  avgMonthlyRent: number;
  estimatedAnnualYieldPct: number;
}

export interface ResidentialAnalysis {
  lat: number;
  lng: number;
  comparablesCount: number;
  subjectPricePerSqm: number | null;
  avgPricePerSqm: number | null;
  medianPricePerSqm: number | null;
  // 0-100: share of comparables priced at or below the subject's price/m². Null when there
  // aren't enough comparables with a known area to rank against.
  percentileVsComparables: number | null;
  comparables: Listing[];
  populationDataAvailable: boolean;
  populationInRadius: number | null;
  socioeconomicScore: number | null;
  appreciationScore: number | null;
  appreciationExplanations: string[];
  // Null (never a fabricated estimate) when too few real nearby rentals exist — see the
  // backend's ResidentialAnalysisService.MinRentListingsForYield.
  rentalYield: RentalYieldEstimate | null;
  nearbyAmenities: TrafficGenerator[];
  nearbyAmenitiesDataUnavailable: boolean;
  nearbyRoads: NearbyRoad[];
  roadsDataUnavailable: boolean;
}

// Best-effort extraction from a pasted classified-ad text (/listings/new's "paste and
// autofill"), used to patchValue() the form — every field nullable/absent by design, since this
// is a draft the owner must still review, not a validated listing. See ListingDraftParsingService
// on the backend for what makes a field confident enough to fill vs. left out.
export interface ListingDraft {
  title: string | null;
  listingType: ListingType | null;
  propertyType: PropertyType | null;
  price: number | null;
  currency: Currency | null;
  colonia: string | null;
  city: string | null;
  state: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqm: number | null;
  lotSizeSqm: number | null;
  frontageWidthMeters: number | null;
  frontageDepthMeters: number | null;
  gardenSizeSqm: number | null;
  parkingSpaces: number | null;
  parkingIsCovered: boolean | null;
  floors: number | null;
  yearBuilt: number | null;
  constructionCondition: ConstructionConditionType | null;
  hasKitchen: boolean | null;
  hasLivingRoom: boolean | null;
  hasDiningRoom: boolean | null;
  hasPool: boolean | null;
  hasRoofGarden: boolean | null;
  hasTerrace: boolean | null;
  hasBalcony: boolean | null;
  hasLaundryArea: boolean | null;
  hasCistern: boolean | null;
  cisternCapacityLiters: number | null;
  hasWell: boolean | null;
  hasNaturalGas: boolean | null;
  hasLpGas: boolean | null;
  hasSecurity: boolean | null;
  hasElevator: boolean | null;
  hasGym: boolean | null;
  hasBbqArea: boolean | null;
  hasServiceRoom: boolean | null;
  hasStorageRoom: boolean | null;
  hasPropertyTaxDebt: boolean | null;
  hasPotableWater: boolean | null;
  hasDrainage: boolean | null;
  hasElectricity: boolean | null;
  hasPavedStreet: boolean | null;
  isCornerLot: boolean | null;
  // Resolved from a Google Maps link in the pasted text (see GoogleMapsLinkResolverService on
  // the backend), not from the ad's own wording — null when no Maps link was found in the text,
  // or the link couldn't be resolved to a real location.
  lat: number | null;
  lng: number | null;
  // True when the text had a Google Maps link that couldn't be turned into coordinates (broken
  // link, unsupported share format, failed lookup) — distinct from lat/lng simply being null
  // because there was no link at all, so the form can warn instead of silently doing nothing.
  mapsLinkResolutionFailed: boolean;
}

export type FundingFilter = 'cash' | 'bankFinancing' | 'infonavitFovissste';

export type PavedStreetFilter = 'paved' | 'unpaved' | 'unspecified';

// What GET /api/listings can filter by. An absent field doesn't filter.
export interface ListingFilters {
  listingType?: ListingType;
  propertyType?: PropertyType;
  viableForBusinessType?: string;
  cornerLot?: boolean;
  vialidadType?: VialidadType;
  pavedStreet?: PavedStreetFilter;
  funding?: FundingFilter;
  minPrice?: number;
  maxPrice?: number;
  minBedrooms?: number;
  minBathrooms?: number;
  search?: string;
  company?: string;
  bounds?: { swLat: number; swLng: number; neLat: number; neLng: number };
}
