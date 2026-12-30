import {
  CardinalOrientationType,
  CmaResult,
  CmaStats,
  ConstructionConditionType,
  Currency,
  Listing,
  ListingDraft,
  ListingInput,
  ListingPriceComparison,
  ListingStatus,
  ListingFilters,
  ListingType,
  LandTenureType,
  LotShapeType,
  PriceHistoryEntry,
  PricePerSqmStat,
  PropertyType,
  RentalYieldEstimate,
  ResidentialAnalysis,
  TopographyType,
  VialidadType,
  ViabilityAnalysis,
  ZonePriceComparison
} from '../models/listing.model';

// Backend enums serialize as numbers when writing (Create/Update) but as
// their .ToString() name when reading (the DTOs use different representations).
// Exported so saved-search-api.adapter.ts can reuse the same mapping instead of
// maintaining a second copy that could silently drift out of sync with this one.
export const LISTING_TYPE_TO_NUMBER: Record<ListingType, number> = { sale: 0, rent: 1 };
export const LISTING_TYPE_FROM_STRING: Record<string, ListingType> = { Sale: 'sale', Rent: 'rent' };
// Read-only — status is changed via ListingService.updateStatus(), not sent through toFormData
// with the rest of a listing's fields, so there's no matching *_TO_NUMBER map.
export const LISTING_STATUS_FROM_STRING: Record<string, ListingStatus> = {
  Active: 'active',
  Pending: 'pending',
  SoldOrRented: 'soldOrRented',
  Removed: 'removed'
};

export const PROPERTY_TYPE_TO_NUMBER: Record<PropertyType, number> = {
  house: 0,
  condoHouse: 2,
  apartment: 1,
  residentialLand: 6,
  ranch: 7,
  office: 8,
  industrialWarehouse: 9,
  commercialLand: 10,
  industrialStorage: 11,
  retailSpace: 12,
  building: 13,
  room: 14,
  commercialStorage: 15,
  industrialLand: 16,
  land: 4,
  commercial: 5,
  shoppingPlaza: 17
};
export const PROPERTY_TYPE_FROM_STRING: Record<string, PropertyType> = {
  House: 'house',
  Apartment: 'apartment',
  Condo: 'condoHouse',
  Townhouse: 'house',
  Land: 'land',
  Commercial: 'commercial',
  ResidentialLand: 'residentialLand',
  Ranch: 'ranch',
  Office: 'office',
  IndustrialWarehouse: 'industrialWarehouse',
  CommercialLand: 'commercialLand',
  IndustrialStorage: 'industrialStorage',
  RetailSpace: 'retailSpace',
  Building: 'building',
  Room: 'room',
  CommercialStorage: 'commercialStorage',
  IndustrialLand: 'industrialLand',
  ShoppingPlaza: 'shoppingPlaza'
};

export const LAND_TENURE_TO_NUMBER: Record<LandTenureType, number> = {
  privado: 0,
  ejidal: 1,
  comunal: 2,
  enRegularizacion: 3
};
export const LAND_TENURE_FROM_STRING: Record<string, LandTenureType> = {
  Privado: 'privado',
  Ejidal: 'ejidal',
  Comunal: 'comunal',
  EnRegularizacion: 'enRegularizacion'
};

export const VIALIDAD_TYPE_TO_NUMBER: Record<VialidadType, number> = {
  avenidaPrincipal: 0,
  calleSecundaria: 1,
  privada: 2
};
export const VIALIDAD_TYPE_FROM_STRING: Record<string, VialidadType> = {
  AvenidaPrincipal: 'avenidaPrincipal',
  CalleSecundaria: 'calleSecundaria',
  Privada: 'privada'
};

export const LOT_SHAPE_TO_NUMBER: Record<LotShapeType, number> = { regular: 0, irregular: 1 };
export const LOT_SHAPE_FROM_STRING: Record<string, LotShapeType> = { Regular: 'regular', Irregular: 'irregular' };

export const TOPOGRAPHY_TO_NUMBER: Record<TopographyType, number> = { plana: 0, inclinada: 1 };
export const TOPOGRAPHY_FROM_STRING: Record<string, TopographyType> = { Plana: 'plana', Inclinada: 'inclinada' };

export const CONSTRUCTION_CONDITION_TO_NUMBER: Record<ConstructionConditionType, number> = {
  nueva: 0,
  usada: 1,
  remodelada: 2,
  enObra: 3
};
export const CONSTRUCTION_CONDITION_FROM_STRING: Record<string, ConstructionConditionType> = {
  Nueva: 'nueva',
  Usada: 'usada',
  Remodelada: 'remodelada',
  EnObra: 'enObra'
};

export const CARDINAL_ORIENTATION_TO_NUMBER: Record<CardinalOrientationType, number> = {
  norte: 0,
  sur: 1,
  este: 2,
  oeste: 3,
  noreste: 4,
  noroeste: 5,
  sureste: 6,
  suroeste: 7
};
export const CARDINAL_ORIENTATION_FROM_STRING: Record<string, CardinalOrientationType> = {
  Norte: 'norte',
  Sur: 'sur',
  Este: 'este',
  Oeste: 'oeste',
  Noreste: 'noreste',
  Noroeste: 'noroeste',
  Sureste: 'sureste',
  Suroeste: 'suroeste'
};

const SQM_PER_SQFT = 0.09290304;

export interface ListingDto {
  acceptsCashPayment: boolean | null;
  acceptsBankFinancing: boolean | null;
  acceptsInfonavitFovissste: boolean | null;
  accessPointLatitude: number | null;
  accessPointLongitude: number | null;
  id: string;
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  status: string;
  price: number;
  priceOnRequest: boolean;
  currency: string;
  street: string;
  colonia: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  brokerageId: number | null;
  hideAgentContact: boolean;
  ownerContactName: string | null;
  ownerContactPhone: string | null;
  ownerContactEmail: string | null;
  latitude: number;
  longitude: number;
  bedrooms: number;
  bathrooms: number;
  areaSqFt: number;
  yearBuilt: number | null;
  parkingSpaces: number | null;
  parkingIsCovered: boolean | null;
  floors: number | null;
  lotSizeSqm: number | null;
  gardenSizeSqm: number | null;
  hasHeatingCooling: boolean;
  hasRoofGarden: boolean;
  hoaFee: number | null;
  videoTourUrl: string | null;
  constructionCondition: string | null;
  facadeOrientation: string | null;
  hasNaturalGas: boolean | null;
  hasLpGas: boolean | null;
  hasCistern: boolean | null;
  cisternCapacityLiters: number | null;
  hasWell: boolean | null;
  hasKitchen: boolean | null;
  hasLivingRoom: boolean | null;
  hasDiningRoom: boolean | null;
  hasPool: boolean | null;
  hasTerrace: boolean | null;
  hasBalcony: boolean | null;
  hasServiceRoom: boolean | null;
  hasLaundryArea: boolean | null;
  hasStorageRoom: boolean | null;
  hasGym: boolean | null;
  hasSecurity: boolean | null;
  hasElevator: boolean | null;
  hasBbqArea: boolean | null;
  landUseZoning: string | null;
  landUseCategoryId: number | null;
  landTenure: string | null;
  hasEjidalCertificate: boolean | null;
  cosCoefficient: number | null;
  cusCoefficient: number | null;
  maxHeightMeters: number | null;
  isFreeOfLiens: boolean | null;
  hasPropertyTaxDebt: boolean | null;
  hasWaterDebt: boolean | null;
  frontageWidthMeters: number | null;
  frontageDepthMeters: number | null;
  commercialUnitCount: number | null;
  hasApartmentUnit: boolean | null;
  hasPotableWater: boolean | null;
  hasDrainage: boolean | null;
  hasElectricity: boolean | null;
  hasThreePhaseElectricity: boolean | null;
  hasTelecomService: boolean | null;
  hasVehicleAccess: boolean | null;
  hasPavedStreet: boolean | null;
  isDeadEndStreet: boolean | null;
  hasNearbyUTurn: boolean | null;
  isCornerLot: boolean | null;
  streetFrontageCount: number | null;
  primaryVialidadType: string | null;
  lotShape: string | null;
  topography: string | null;
  isFloodRiskZone: boolean | null;
  cadastralValue: number | null;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerCompany: string | null;
  ownerPhotoUrl: string | null;
  createdAt: string;
  imageUrls: string[];
  viewCount: number;
  viableForBusinessTypes: string[];
}

export interface ListingPriceHistoryDto {
  price: number;
  currency: string;
  recordedAt: string;
}

export interface ListingQuotaDto {
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
}

export interface CmaStatsDto {
  count: number;
  minPrice: number | null;
  maxPrice: number | null;
  avgPricePerSqFt: number | null;
  medianPricePerSqFt: number | null;
  avgDaysOnMarket: number | null;
}

export interface CmaResultDto {
  sale: CmaStatsDto;
  rent: CmaStatsDto;
  comparables: ListingDto[];
}

export interface PricePerSqmStatDto {
  state: string;
  city: string;
  colonia: string;
  listingType: string;
  propertyType: string;
  count: number;
  avgPricePerSqm: number;
  medianPricePerSqm: number;
}

export function pricePerSqmStatFromDto(dto: PricePerSqmStatDto): PricePerSqmStat {
  return {
    state: dto.state,
    city: dto.city,
    colonia: dto.colonia,
    listingType: LISTING_TYPE_FROM_STRING[dto.listingType] ?? 'sale',
    propertyType: PROPERTY_TYPE_FROM_STRING[dto.propertyType] ?? 'house',
    count: dto.count,
    avgPricePerSqm: dto.avgPricePerSqm,
    medianPricePerSqm: dto.medianPricePerSqm
  };
}

export interface ZonePriceComparisonDto {
  label: string;
  count: number;
  avgPricePerSqm: number | null;
  medianPricePerSqm: number | null;
  comparison: string | null;
}

export interface ListingPriceComparisonDto {
  subjectPricePerSqm: number | null;
  zipCode: ZonePriceComparisonDto;
  colonia: ZonePriceComparisonDto;
  city: ZonePriceComparisonDto;
  state: ZonePriceComparisonDto;
}

function zonePriceComparisonFromDto(dto: ZonePriceComparisonDto): ZonePriceComparison {
  return {
    label: dto.label,
    count: dto.count,
    avgPricePerSqm: dto.avgPricePerSqm ?? undefined,
    medianPricePerSqm: dto.medianPricePerSqm ?? undefined,
    comparison: dto.comparison === 'above' || dto.comparison === 'below' || dto.comparison === 'equal' ? dto.comparison : null
  };
}

export function listingPriceComparisonFromDto(dto: ListingPriceComparisonDto): ListingPriceComparison {
  return {
    subjectPricePerSqm: dto.subjectPricePerSqm ?? undefined,
    zipCode: zonePriceComparisonFromDto(dto.zipCode),
    colonia: zonePriceComparisonFromDto(dto.colonia),
    city: zonePriceComparisonFromDto(dto.city),
    state: zonePriceComparisonFromDto(dto.state)
  };
}

function cmaStatsFromDto(dto: CmaStatsDto): CmaStats {
  return {
    count: dto.count,
    minPrice: dto.minPrice ?? undefined,
    maxPrice: dto.maxPrice ?? undefined,
    avgPricePerSqFt: dto.avgPricePerSqFt ?? undefined,
    medianPricePerSqFt: dto.medianPricePerSqFt ?? undefined,
    avgDaysOnMarket: dto.avgDaysOnMarket ?? undefined
  };
}

export function cmaResultFromDto(dto: CmaResultDto): CmaResult {
  return {
    sale: cmaStatsFromDto(dto.sale),
    rent: cmaStatsFromDto(dto.rent),
    comparables: dto.comparables.map(fromDto)
  };
}

export interface ViabilityCheckDto {
  label: string;
  passed: boolean | null;
  detail: string;
}

export interface NearbyBusinessDto {
  name: string;
  distanceMeters: number;
  lat: number;
  lng: number;
}

export interface TrafficGeneratorDto extends NearbyBusinessDto {
  category: string;
}

// Mirrors the backend's PoiCategoryResultDto — shared with Lead's own poi-proximity report (see
// lead.service.ts's PoiCategoryResult, same shape).
export interface PoiCategoryResultDto {
  key: string;
  displayName: string;
  count500m: number;
  count1000m: number;
  ejemplos: NearbyBusinessDto[];
  disponible: boolean;
}

// Kept as the backend's raw .ToString() strings (Type/Status), same reasoning as
// listingDraftFromDto's enum fields below — not mapped to a camelCase union here since this DTO
// is only ever read, never sent back.
export interface NearbyInfrastructureProjectDto {
  name: string;
  description: string | null;
  type: string;
  status: string;
  distanceMeters: number;
  announcedDate: string;
  expectedCompletionDate: string | null;
  sourceUrl: string | null;
}

export interface NearbyTrafficCountStationDto {
  routeName: string;
  routeKey: string | null;
  state: string;
  tdpa: number;
  period: string;
  distanceMeters: number;
}

export interface NearbyWaterFeatureDto {
  name: string | null;
  fclass: string;
  distanceMeters: number;
}

export interface NearbyRailwayDto {
  name: string | null;
  fclass: string;
  distanceMeters: number;
}

export interface LatLngDto {
  lat: number;
  lng: number;
}

export interface NearbyRoadDto {
  name: string | null;
  classification: string;
  distanceMeters: number;
  lat: number;
  lng: number;
  geometry: LatLngDto[];
}

export interface BusinessViabilityDto {
  key: string;
  displayName: string;
  isChain: boolean;
  competitionUnverified: boolean;
  score: number;
  scoreCapReason: string | null;
  checks: ViabilityCheckDto[];
  nearbyCompetitors: NearbyBusinessDto[];
  // "google_places" when nearbyCompetitors came from the Places fallback (DENUE had nothing
  // registered for this giro/point) instead of DENUE itself; null otherwise.
  competitorsDataSource: string | null;
  oportunidadPuntaje: number | null;
  oportunidadConfianza: number | null;
  oportunidadExplanation: string | null;
  scoreAdjustments: { label: string; delta: number }[];
}

export interface ViabilityAnalysisDto {
  lat: number;
  lng: number;
  populationInRadius: number | null;
  catchmentBarrierFraction: number | null;
  socioeconomicScore: number | null;
  populationDataAvailable: boolean;
  businesses: BusinessViabilityDto[];
  hiddenBusinesses?: number;
  poiProximity: PoiCategoryResultDto[];
  nearbyTransit: TrafficGeneratorDto[];
  transitDataUnavailable: boolean;
  nearbyRoads: NearbyRoadDto[];
  nearbyInfrastructureProjects: NearbyInfrastructureProjectDto[];
  nearbyTrafficCountStation: NearbyTrafficCountStationDto | null;
  nearestWaterFeature: NearbyWaterFeatureDto | null;
  nearestRailway: NearbyRailwayDto | null;
  roadsDataUnavailable: boolean;
  trafficCongestionLevel: 0 | 1 | 2 | null;
  trafficCongestionRoadName: string | null;
  trafficDataUnavailable: boolean;
}

export function viabilityAnalysisFromDto(dto: ViabilityAnalysisDto): ViabilityAnalysis {
  return {
    lat: dto.lat,
    lng: dto.lng,
    populationInRadius: dto.populationInRadius,
    catchmentBarrierFraction: dto.catchmentBarrierFraction,
    socioeconomicScore: dto.socioeconomicScore,
    populationDataAvailable: dto.populationDataAvailable,
    hiddenBusinesses: dto.hiddenBusinesses,
    businesses: dto.businesses.map((b) => ({
      key: b.key,
      displayName: b.displayName,
      isChain: b.isChain,
      competitionUnverified: b.competitionUnverified,
      score: b.score,
      scoreCapReason: b.scoreCapReason,
      checks: b.checks.map((c) => ({ label: c.label, passed: c.passed, detail: c.detail })),
      nearbyCompetitors: b.nearbyCompetitors.map((n) => ({ name: n.name, distanceMeters: n.distanceMeters, lat: n.lat, lng: n.lng })),
      competitorsDataSource: b.competitorsDataSource,
      oportunidadPuntaje: b.oportunidadPuntaje,
      oportunidadConfianza: b.oportunidadConfianza,
      oportunidadExplanation: b.oportunidadExplanation,
      scoreAdjustments: b.scoreAdjustments.map((a) => ({ label: a.label, delta: a.delta }))
    })),
    poiProximity: dto.poiProximity.map((c) => ({
      key: c.key,
      displayName: c.displayName,
      count500m: c.count500m,
      count1000m: c.count1000m,
      ejemplos: c.ejemplos.map((e) => ({ name: e.name, distanceMeters: e.distanceMeters, lat: e.lat, lng: e.lng })),
      disponible: c.disponible
    })),
    nearbyTransit: dto.nearbyTransit.map((g) => ({ name: g.name, distanceMeters: g.distanceMeters, category: g.category, lat: g.lat, lng: g.lng })),
    nearbyRoads: dto.nearbyRoads.map((r) => ({
      name: r.name,
      classification: r.classification,
      distanceMeters: r.distanceMeters,
      lat: r.lat,
      lng: r.lng,
      geometry: r.geometry.map((p) => ({ lat: p.lat, lng: p.lng }))
    })),
    nearbyInfrastructureProjects: dto.nearbyInfrastructureProjects.map((p) => ({
      name: p.name,
      description: p.description,
      type: p.type,
      status: p.status,
      distanceMeters: p.distanceMeters,
      announcedDate: p.announcedDate,
      expectedCompletionDate: p.expectedCompletionDate,
      sourceUrl: p.sourceUrl
    })),
    nearbyTrafficCountStation: dto.nearbyTrafficCountStation
      ? {
          routeName: dto.nearbyTrafficCountStation.routeName,
          routeKey: dto.nearbyTrafficCountStation.routeKey,
          state: dto.nearbyTrafficCountStation.state,
          tdpa: dto.nearbyTrafficCountStation.tdpa,
          period: dto.nearbyTrafficCountStation.period,
          distanceMeters: dto.nearbyTrafficCountStation.distanceMeters
        }
      : null,
    nearestWaterFeature: dto.nearestWaterFeature
      ? { name: dto.nearestWaterFeature.name, fclass: dto.nearestWaterFeature.fclass, distanceMeters: dto.nearestWaterFeature.distanceMeters }
      : null,
    nearestRailway: dto.nearestRailway
      ? { name: dto.nearestRailway.name, fclass: dto.nearestRailway.fclass, distanceMeters: dto.nearestRailway.distanceMeters }
      : null,
    roadsDataUnavailable: dto.roadsDataUnavailable,
    transitDataUnavailable: dto.transitDataUnavailable,
    trafficCongestionLevel: dto.trafficCongestionLevel,
    trafficCongestionRoadName: dto.trafficCongestionRoadName,
    trafficDataUnavailable: dto.trafficDataUnavailable
  };
}

export interface RentalYieldEstimateDto {
  nearbyRentCount: number;
  avgMonthlyRent: number;
  estimatedAnnualYieldPct: number;
}

export interface ResidentialAnalysisDto {
  lat: number;
  lng: number;
  comparablesCount: number;
  subjectPricePerSqm: number | null;
  avgPricePerSqm: number | null;
  medianPricePerSqm: number | null;
  percentileVsComparables: number | null;
  comparables: ListingDto[];
  populationDataAvailable: boolean;
  populationInRadius: number | null;
  socioeconomicScore: number | null;
  appreciationScore: number | null;
  appreciationExplanations: string[];
  rentalYield: RentalYieldEstimateDto | null;
  nearbyAmenities: TrafficGeneratorDto[];
  nearbyAmenitiesDataUnavailable: boolean;
  nearbyRoads: NearbyRoadDto[];
  roadsDataUnavailable: boolean;
}

export function residentialAnalysisFromDto(dto: ResidentialAnalysisDto): ResidentialAnalysis {
  return {
    lat: dto.lat,
    lng: dto.lng,
    comparablesCount: dto.comparablesCount,
    subjectPricePerSqm: dto.subjectPricePerSqm,
    avgPricePerSqm: dto.avgPricePerSqm,
    medianPricePerSqm: dto.medianPricePerSqm,
    percentileVsComparables: dto.percentileVsComparables,
    comparables: dto.comparables.map(fromDto),
    populationDataAvailable: dto.populationDataAvailable,
    populationInRadius: dto.populationInRadius,
    socioeconomicScore: dto.socioeconomicScore,
    appreciationScore: dto.appreciationScore,
    appreciationExplanations: dto.appreciationExplanations,
    rentalYield: dto.rentalYield
      ? {
          nearbyRentCount: dto.rentalYield.nearbyRentCount,
          avgMonthlyRent: dto.rentalYield.avgMonthlyRent,
          estimatedAnnualYieldPct: dto.rentalYield.estimatedAnnualYieldPct
        }
      : null,
    nearbyAmenities: dto.nearbyAmenities,
    nearbyAmenitiesDataUnavailable: dto.nearbyAmenitiesDataUnavailable,
    nearbyRoads: dto.nearbyRoads.map((r) => ({
      name: r.name,
      classification: r.classification,
      distanceMeters: r.distanceMeters,
      lat: r.lat,
      lng: r.lng,
      geometry: r.geometry.map((p) => ({ lat: p.lat, lng: p.lng }))
    })),
    roadsDataUnavailable: dto.roadsDataUnavailable
  };
}

// Matches ListingDraftParseResultDto on the backend exactly — string fields hold the enum's
// .ToString() name (e.g. "House", "Sale"), same convention as ListingDto's own ListingType/
// PropertyType, so listingDraftFromDto below reuses the very same *_FROM_STRING maps.
export interface ListingDraftDto {
  title: string | null;
  listingType: string | null;
  propertyType: string | null;
  price: number | null;
  currency: string | null;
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
  constructionCondition: string | null;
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
  lat: number | null;
  lng: number | null;
  mapsLinkResolutionFailed: boolean;
}

export function listingDraftFromDto(dto: ListingDraftDto): ListingDraft {
  return {
    title: dto.title,
    listingType: dto.listingType ? LISTING_TYPE_FROM_STRING[dto.listingType] ?? null : null,
    propertyType: dto.propertyType ? PROPERTY_TYPE_FROM_STRING[dto.propertyType] ?? null : null,
    price: dto.price,
    currency: dto.currency === 'MXN' || dto.currency === 'USD' ? (dto.currency as Currency) : null,
    colonia: dto.colonia,
    city: dto.city,
    state: dto.state,
    bedrooms: dto.bedrooms,
    bathrooms: dto.bathrooms,
    areaSqm: dto.areaSqm,
    lotSizeSqm: dto.lotSizeSqm,
    frontageWidthMeters: dto.frontageWidthMeters,
    frontageDepthMeters: dto.frontageDepthMeters,
    gardenSizeSqm: dto.gardenSizeSqm,
    parkingSpaces: dto.parkingSpaces,
    parkingIsCovered: dto.parkingIsCovered,
    floors: dto.floors,
    yearBuilt: dto.yearBuilt,
    constructionCondition: dto.constructionCondition ? CONSTRUCTION_CONDITION_FROM_STRING[dto.constructionCondition] ?? null : null,
    hasKitchen: dto.hasKitchen,
    hasLivingRoom: dto.hasLivingRoom,
    hasDiningRoom: dto.hasDiningRoom,
    hasPool: dto.hasPool,
    hasRoofGarden: dto.hasRoofGarden,
    hasTerrace: dto.hasTerrace,
    hasBalcony: dto.hasBalcony,
    hasLaundryArea: dto.hasLaundryArea,
    hasCistern: dto.hasCistern,
    cisternCapacityLiters: dto.cisternCapacityLiters,
    hasWell: dto.hasWell,
    hasNaturalGas: dto.hasNaturalGas,
    hasLpGas: dto.hasLpGas,
    hasSecurity: dto.hasSecurity,
    hasElevator: dto.hasElevator,
    hasGym: dto.hasGym,
    hasBbqArea: dto.hasBbqArea,
    hasServiceRoom: dto.hasServiceRoom,
    hasStorageRoom: dto.hasStorageRoom,
    hasPropertyTaxDebt: dto.hasPropertyTaxDebt,
    hasPotableWater: dto.hasPotableWater,
    hasDrainage: dto.hasDrainage,
    hasElectricity: dto.hasElectricity,
    hasPavedStreet: dto.hasPavedStreet,
    isCornerLot: dto.isCornerLot,
    lat: dto.lat,
    lng: dto.lng,
    mapsLinkResolutionFailed: dto.mapsLinkResolutionFailed
  };
}

// Outgoing (frontend -> backend), unlike ListingDraftDto above — see
// GenerateListingDescriptionRequestDto's own comment on the backend for why ListingType is the
// form's own lowercase token while PropertyType/ConstructionCondition are already-translated
// Spanish labels, not enum codes. Every field optional: sent as whatever the form currently has,
// which may be a work in progress.
export interface GenerateListingDescriptionRequestDto {
  listingType?: string | null;
  propertyType?: string | null;
  price?: number | null;
  currency?: string | null;
  colonia?: string | null;
  city?: string | null;
  state?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaSqm?: number | null;
  lotSizeSqm?: number | null;
  parkingSpaces?: number | null;
  floors?: number | null;
  yearBuilt?: number | null;
  constructionCondition?: string | null;
  hasPool?: boolean | null;
  hasRoofGarden?: boolean | null;
  hasTerrace?: boolean | null;
  hasBalcony?: boolean | null;
  hasSecurity?: boolean | null;
  hasElevator?: boolean | null;
  hasGym?: boolean | null;
  hasBbqArea?: boolean | null;
  hasNaturalGas?: boolean | null;
  hasWell?: boolean | null;
  isCornerLot?: boolean | null;
  hasPotableWater?: boolean | null;
  hasDrainage?: boolean | null;
  hasElectricity?: boolean | null;
  hasPavedStreet?: boolean | null;
}

export interface GenerateListingDescriptionResultDto {
  description: string;
}

// Incoming (backend -> frontend): /map's natural-language search box. ListingType/PropertyType
// come back as the C# enum member name (e.g. "Sale", "House"), same convention as
// ListingDraftParseResultDto below — mapSearchParseFromDto reuses the very same *_FROM_STRING maps.
export interface MapSearchParseResultDto {
  listingType: string | null;
  propertyType: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  minBedrooms: number | null;
  minBathrooms: number | null;
  city: string | null;
  interpretation: string | null;
}

export interface MapSearchParseResult {
  listingType: ListingType | null;
  propertyType: PropertyType | null;
  minPrice: number | null;
  maxPrice: number | null;
  minBedrooms: number | null;
  minBathrooms: number | null;
  city: string | null;
  interpretation: string | null;
}

export function mapSearchParseFromDto(dto: MapSearchParseResultDto): MapSearchParseResult {
  return {
    listingType: dto.listingType ? LISTING_TYPE_FROM_STRING[dto.listingType] ?? null : null,
    propertyType: dto.propertyType ? PROPERTY_TYPE_FROM_STRING[dto.propertyType] ?? null : null,
    minPrice: dto.minPrice,
    maxPrice: dto.maxPrice,
    minBedrooms: dto.minBedrooms,
    minBathrooms: dto.minBathrooms,
    city: dto.city,
    interpretation: dto.interpretation
  };
}

export function priceHistoryFromDto(dto: ListingPriceHistoryDto): PriceHistoryEntry {
  return {
    price: dto.price,
    currency: dto.currency as Listing['currency'],
    recordedAt: dto.recordedAt
  };
}

export function fromDto(dto: ListingDto): Listing {
  const hasLocation = dto.latitude !== 0 || dto.longitude !== 0;

  return {
    id: dto.id,
    title: dto.title,
    description: dto.description,
    status: LISTING_STATUS_FROM_STRING[dto.status] ?? 'active',
    price: dto.price,
    priceOnRequest: dto.priceOnRequest,
    currency: dto.currency as Listing['currency'],
    type: LISTING_TYPE_FROM_STRING[dto.listingType] ?? 'rent',
    propertyType: PROPERTY_TYPE_FROM_STRING[dto.propertyType] ?? 'house',
    street: dto.street,
    colonia: dto.colonia,
    city: dto.city,
    state: dto.state,
    zipCode: dto.zipCode,
    country: dto.country,
    brokerageId: dto.brokerageId ?? undefined,
    hideAgentContact: dto.hideAgentContact,
    ownerContactName: dto.ownerContactName ?? undefined,
    ownerContactPhone: dto.ownerContactPhone ?? undefined,
    ownerContactEmail: dto.ownerContactEmail ?? undefined,
    // Short display line: street + colonia + city + state, skipping empty parts (colonia is
    // blank for listings migrated before this field existed) — zip/country aren't shown inline.
    address: [dto.street, dto.colonia, dto.city, dto.state].filter((part) => part.trim().length > 0).join(', '),
    bedrooms: dto.bedrooms,
    bathrooms: dto.bathrooms,
    areaSqm: Math.round(dto.areaSqFt * SQM_PER_SQFT),
    yearBuilt: dto.yearBuilt ?? undefined,
    parkingSpaces: dto.parkingSpaces ?? undefined,
    parkingIsCovered: dto.parkingIsCovered ?? undefined,
    floors: dto.floors ?? undefined,
    lotSizeSqm: dto.lotSizeSqm ?? undefined,
    gardenSizeSqm: dto.gardenSizeSqm ?? undefined,
    hasHeatingCooling: dto.hasHeatingCooling,
    hasRoofGarden: dto.hasRoofGarden,
    hoaFee: dto.hoaFee ?? undefined,
    videoTourUrl: dto.videoTourUrl ?? undefined,
    constructionCondition: dto.constructionCondition ? CONSTRUCTION_CONDITION_FROM_STRING[dto.constructionCondition] : undefined,
    facadeOrientation: dto.facadeOrientation ? CARDINAL_ORIENTATION_FROM_STRING[dto.facadeOrientation] : undefined,
    hasNaturalGas: dto.hasNaturalGas ?? undefined,
    hasLpGas: dto.hasLpGas ?? undefined,
    hasCistern: dto.hasCistern ?? undefined,
    cisternCapacityLiters: dto.cisternCapacityLiters ?? undefined,
    hasWell: dto.hasWell ?? undefined,
    hasKitchen: dto.hasKitchen ?? undefined,
    hasLivingRoom: dto.hasLivingRoom ?? undefined,
    hasDiningRoom: dto.hasDiningRoom ?? undefined,
    hasPool: dto.hasPool ?? undefined,
    hasTerrace: dto.hasTerrace ?? undefined,
    hasBalcony: dto.hasBalcony ?? undefined,
    hasServiceRoom: dto.hasServiceRoom ?? undefined,
    hasLaundryArea: dto.hasLaundryArea ?? undefined,
    hasStorageRoom: dto.hasStorageRoom ?? undefined,
    hasGym: dto.hasGym ?? undefined,
    hasSecurity: dto.hasSecurity ?? undefined,
    hasElevator: dto.hasElevator ?? undefined,
    hasBbqArea: dto.hasBbqArea ?? undefined,
    landUseZoning: dto.landUseZoning ?? undefined,
    landUseCategoryId: dto.landUseCategoryId ?? undefined,
    landTenure: dto.landTenure ? LAND_TENURE_FROM_STRING[dto.landTenure] : undefined,
    hasEjidalCertificate: dto.hasEjidalCertificate ?? undefined,
    cosCoefficient: dto.cosCoefficient ?? undefined,
    cusCoefficient: dto.cusCoefficient ?? undefined,
    maxHeightMeters: dto.maxHeightMeters ?? undefined,
    isFreeOfLiens: dto.isFreeOfLiens ?? undefined,
    hasPropertyTaxDebt: dto.hasPropertyTaxDebt ?? undefined,
    hasWaterDebt: dto.hasWaterDebt ?? undefined,
    frontageWidthMeters: dto.frontageWidthMeters ?? undefined,
    frontageDepthMeters: dto.frontageDepthMeters ?? undefined,
    commercialUnitCount: dto.commercialUnitCount ?? undefined,
    hasApartmentUnit: dto.hasApartmentUnit ?? undefined,
    hasPotableWater: dto.hasPotableWater ?? undefined,
    hasDrainage: dto.hasDrainage ?? undefined,
    hasElectricity: dto.hasElectricity ?? undefined,
    hasThreePhaseElectricity: dto.hasThreePhaseElectricity ?? undefined,
    hasTelecomService: dto.hasTelecomService ?? undefined,
    hasVehicleAccess: dto.hasVehicleAccess ?? undefined,
    hasPavedStreet: dto.hasPavedStreet ?? undefined,
    isDeadEndStreet: dto.isDeadEndStreet ?? undefined,
    acceptsCashPayment: dto.acceptsCashPayment ?? undefined,
    acceptsBankFinancing: dto.acceptsBankFinancing ?? undefined,
    acceptsInfonavitFovissste: dto.acceptsInfonavitFovissste ?? undefined,
    accessPointLatitude: dto.accessPointLatitude ?? undefined,
    accessPointLongitude: dto.accessPointLongitude ?? undefined,
    hasNearbyUTurn: dto.hasNearbyUTurn ?? undefined,
    isCornerLot: dto.isCornerLot ?? undefined,
    streetFrontageCount: dto.streetFrontageCount ?? undefined,
    primaryVialidadType: dto.primaryVialidadType ? VIALIDAD_TYPE_FROM_STRING[dto.primaryVialidadType] : undefined,
    lotShape: dto.lotShape ? LOT_SHAPE_FROM_STRING[dto.lotShape] : undefined,
    topography: dto.topography ? TOPOGRAPHY_FROM_STRING[dto.topography] : undefined,
    isFloodRiskZone: dto.isFloodRiskZone ?? undefined,
    cadastralValue: dto.cadastralValue ?? undefined,
    ownerCompany: dto.ownerCompany ?? undefined,
    // No fallback here on purpose — a listing with zero real photos should stay an empty
    // array. Substituting a stock photo would let it round-trip back to the server as if it
    // were a real, saved image the next time this listing is edited. Consumers that render a
    // single image (the card, the map marker) fall back to DEFAULT_LISTING_IMAGE themselves,
    // for display only.
    imageUrls: dto.imageUrls,
    ownerId: dto.ownerId,
    ownerName: dto.ownerName,
    ownerEmail: dto.ownerEmail,
    ownerPhotoUrl: dto.ownerPhotoUrl ?? undefined,
    createdAt: dto.createdAt,
    lat: hasLocation ? dto.latitude : undefined,
    lng: hasLocation ? dto.longitude : undefined,
    viewCount: dto.viewCount,
    viableForBusinessTypes: dto.viableForBusinessTypes
  };
}

// Builds a multipart FormData body matching [FromForm] ListingCreateDto/ListingUpdateDto —
// existingImageUrls and photos are appended as repeated same-named fields so ASP.NET Core
// binds them back into List<string>/List<IFormFile>. `status` is only set on updates.
export function toFormData(input: ListingInput, status?: number): FormData {
  const form = new FormData();

  form.append('title', input.title);
  form.append('description', input.description);
  form.append('listingType', String(LISTING_TYPE_TO_NUMBER[input.type]));
  form.append('propertyType', String(PROPERTY_TYPE_TO_NUMBER[input.propertyType ?? 'house']));
  form.append('price', String(input.price));
  form.append('priceOnRequest', String(input.priceOnRequest ?? false));
  form.append('currency', input.currency);
  form.append('street', input.street);
  form.append('colonia', input.colonia);
  form.append('city', input.city);
  form.append('state', input.state);
  form.append('zipCode', input.zipCode);
  form.append('country', input.country);
  if (input.brokerageId != null) form.append('brokerageId', String(input.brokerageId));
  form.append('latitude', String(input.lat ?? 0));
  form.append('longitude', String(input.lng ?? 0));
  form.append('bedrooms', String(input.bedrooms));
  form.append('bathrooms', String(input.bathrooms));
  form.append('areaSqFt', String(Math.round(input.areaSqm / SQM_PER_SQFT)));
  if (input.yearBuilt != null) form.append('yearBuilt', String(input.yearBuilt));
  if (input.parkingSpaces != null) form.append('parkingSpaces', String(input.parkingSpaces));
  if (input.parkingIsCovered != null) form.append('parkingIsCovered', String(input.parkingIsCovered));
  if (input.floors != null) form.append('floors', String(input.floors));
  if (input.lotSizeSqm != null) form.append('lotSizeSqm', String(input.lotSizeSqm));
  if (input.gardenSizeSqm != null) form.append('gardenSizeSqm', String(input.gardenSizeSqm));
  form.append('hasHeatingCooling', String(input.hasHeatingCooling));
  form.append('hasRoofGarden', String(input.hasRoofGarden));
  if (input.hoaFee != null) form.append('hoaFee', String(input.hoaFee));
  if (input.videoTourUrl) form.append('videoTourUrl', input.videoTourUrl);
  if (input.constructionCondition != null) form.append('constructionCondition', String(CONSTRUCTION_CONDITION_TO_NUMBER[input.constructionCondition]));
  if (input.facadeOrientation != null) form.append('facadeOrientation', String(CARDINAL_ORIENTATION_TO_NUMBER[input.facadeOrientation]));
  if (input.hasNaturalGas != null) form.append('hasNaturalGas', String(input.hasNaturalGas));
  if (input.hasLpGas != null) form.append('hasLpGas', String(input.hasLpGas));
  if (input.hasCistern != null) form.append('hasCistern', String(input.hasCistern));
  if (input.cisternCapacityLiters != null) form.append('cisternCapacityLiters', String(input.cisternCapacityLiters));
  if (input.hasWell != null) form.append('hasWell', String(input.hasWell));
  if (input.hasKitchen != null) form.append('hasKitchen', String(input.hasKitchen));
  if (input.hasLivingRoom != null) form.append('hasLivingRoom', String(input.hasLivingRoom));
  if (input.hasDiningRoom != null) form.append('hasDiningRoom', String(input.hasDiningRoom));
  if (input.hasPool != null) form.append('hasPool', String(input.hasPool));
  if (input.hasTerrace != null) form.append('hasTerrace', String(input.hasTerrace));
  if (input.hasBalcony != null) form.append('hasBalcony', String(input.hasBalcony));
  if (input.hasServiceRoom != null) form.append('hasServiceRoom', String(input.hasServiceRoom));
  if (input.hasLaundryArea != null) form.append('hasLaundryArea', String(input.hasLaundryArea));
  if (input.hasStorageRoom != null) form.append('hasStorageRoom', String(input.hasStorageRoom));
  if (input.hasGym != null) form.append('hasGym', String(input.hasGym));
  if (input.hasSecurity != null) form.append('hasSecurity', String(input.hasSecurity));
  if (input.hasElevator != null) form.append('hasElevator', String(input.hasElevator));
  if (input.hasBbqArea != null) form.append('hasBbqArea', String(input.hasBbqArea));
  if (input.landUseZoning) form.append('landUseZoning', input.landUseZoning);
  if (input.landUseCategoryId != null) form.append('landUseCategoryId', String(input.landUseCategoryId));
  if (input.landTenure != null) form.append('landTenure', String(LAND_TENURE_TO_NUMBER[input.landTenure]));
  if (input.hasEjidalCertificate != null) form.append('hasEjidalCertificate', String(input.hasEjidalCertificate));
  if (input.cosCoefficient != null) form.append('cosCoefficient', String(input.cosCoefficient));
  if (input.cusCoefficient != null) form.append('cusCoefficient', String(input.cusCoefficient));
  if (input.maxHeightMeters != null) form.append('maxHeightMeters', String(input.maxHeightMeters));
  if (input.isFreeOfLiens != null) form.append('isFreeOfLiens', String(input.isFreeOfLiens));
  if (input.hasPropertyTaxDebt != null) form.append('hasPropertyTaxDebt', String(input.hasPropertyTaxDebt));
  if (input.hasWaterDebt != null) form.append('hasWaterDebt', String(input.hasWaterDebt));
  if (input.frontageWidthMeters != null) form.append('frontageWidthMeters', String(input.frontageWidthMeters));
  if (input.frontageDepthMeters != null) form.append('frontageDepthMeters', String(input.frontageDepthMeters));
  if (input.commercialUnitCount != null) form.append('commercialUnitCount', String(input.commercialUnitCount));
  if (input.hasApartmentUnit != null) form.append('hasApartmentUnit', String(input.hasApartmentUnit));
  if (input.hasPotableWater != null) form.append('hasPotableWater', String(input.hasPotableWater));
  if (input.hasDrainage != null) form.append('hasDrainage', String(input.hasDrainage));
  if (input.hasElectricity != null) form.append('hasElectricity', String(input.hasElectricity));
  if (input.hasThreePhaseElectricity != null) form.append('hasThreePhaseElectricity', String(input.hasThreePhaseElectricity));
  if (input.hasTelecomService != null) form.append('hasTelecomService', String(input.hasTelecomService));
  if (input.hasVehicleAccess != null) form.append('hasVehicleAccess', String(input.hasVehicleAccess));
  if (input.hasPavedStreet != null) form.append('hasPavedStreet', String(input.hasPavedStreet));
  if (input.isDeadEndStreet != null) form.append('isDeadEndStreet', String(input.isDeadEndStreet));
  if (input.acceptsCashPayment != null) form.append('acceptsCashPayment', String(input.acceptsCashPayment));
  if (input.acceptsBankFinancing != null) form.append('acceptsBankFinancing', String(input.acceptsBankFinancing));
  if (input.acceptsInfonavitFovissste != null) form.append('acceptsInfonavitFovissste', String(input.acceptsInfonavitFovissste));
  if (input.accessPointLatitude != null) form.append('accessPointLatitude', String(input.accessPointLatitude));
  if (input.accessPointLongitude != null) form.append('accessPointLongitude', String(input.accessPointLongitude));
  if (input.hasNearbyUTurn != null) form.append('hasNearbyUTurn', String(input.hasNearbyUTurn));
  if (input.isCornerLot != null) form.append('isCornerLot', String(input.isCornerLot));
  if (input.streetFrontageCount != null) form.append('streetFrontageCount', String(input.streetFrontageCount));
  if (input.primaryVialidadType != null) form.append('primaryVialidadType', String(VIALIDAD_TYPE_TO_NUMBER[input.primaryVialidadType]));
  if (input.lotShape != null) form.append('lotShape', String(LOT_SHAPE_TO_NUMBER[input.lotShape]));
  if (input.topography != null) form.append('topography', String(TOPOGRAPHY_TO_NUMBER[input.topography]));
  if (input.isFloodRiskZone != null) form.append('isFloodRiskZone', String(input.isFloodRiskZone));
  if (input.cadastralValue != null) form.append('cadastralValue', String(input.cadastralValue));
  if (status !== undefined) form.append('status', String(status));

  input.existingImageUrls.forEach((url) => form.append('existingImageUrls', url));
  input.photos.forEach((file) => form.append('photos', file, file.name));

  return form;
}

export function listingFiltersToParams(filters: ListingFilters): Record<string, string | number | boolean> {
  const { listingType, propertyType, vialidadType, funding, bounds, search, company, ...rest } = filters;
  const params: Record<string, string | number | boolean | undefined> = {
    ...rest,
    ...bounds,
    listingType: listingType && LISTING_TYPE_TO_NUMBER[listingType],
    propertyType: propertyType && PROPERTY_TYPE_TO_NUMBER[propertyType],
    vialidadType: vialidadType && VIALIDAD_TYPE_TO_NUMBER[vialidadType],
    acceptsCashPayment: funding === 'cash' || undefined,
    acceptsBankFinancing: funding === 'bankFinancing' || undefined,
    acceptsInfonavitFovissste: funding === 'infonavitFovissste' || undefined,
    search: search?.trim() || undefined,
    company: company?.trim() || undefined
  };
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined)
  ) as Record<string, string | number | boolean>;
}
