// Vivienda nueva registrada en 2025 por municipio — agregado del Registro Único de Vivienda de
// CONAVI (registro_vivienda_2025_v2.csv, aportado por el usuario). Solo 13 de los 18 municipios de
// ZONE_ANALYSIS_ZONES tienen registros en el dataset (San Andrés Cholula, San Pedro Cholula y
// Atlixco en Puebla, y Chiautempan y Totolac en Tlaxcala, no aparecen) — un municipio sin entrada
// aquí simplemente no tiene datos de CONAVI, no es un error.
export interface ZoneMarketSegment {
  name: string;
  units: number;
}

export interface ZoneMarketData {
  year: number;
  totalUnits: number;
  // Ordenados de mayor a menor por unidades.
  segments: ZoneMarketSegment[];
  horizontalUnits: number;
  verticalUnits: number;
}

export const ZONE_MARKET_DATA: Readonly<Record<string, ZoneMarketData>> = {
  puebla: {
    year: 2025,
    totalUnits: 1779,
    segments: [
      { name: 'Popular hasta 200', units: 841 },
      { name: 'Tradicional', units: 745 },
      { name: 'Media', units: 193 }
    ],
    horizontalUnits: 98,
    verticalUnits: 1681
  },
  cuautlancingo: {
    year: 2025,
    totalUnits: 1003,
    segments: [
      { name: 'Popular hasta 200', units: 546 },
      { name: 'Tradicional', units: 434 },
      { name: 'Media', units: 21 },
      { name: 'Residencial', units: 1 },
      { name: 'Económica', units: 1 }
    ],
    horizontalUnits: 530,
    verticalUnits: 473
  },
  amozoc: {
    year: 2025,
    totalUnits: 8,
    segments: [{ name: 'Tradicional', units: 8 }],
    horizontalUnits: 8,
    verticalUnits: 0
  },
  'san-martin-texmelucan': {
    year: 2025,
    totalUnits: 186,
    segments: [
      { name: 'Económica', units: 120 },
      { name: 'Tradicional', units: 44 },
      { name: 'Popular hasta 200', units: 20 },
      { name: 'Popular hasta 158', units: 2 }
    ],
    horizontalUnits: 66,
    verticalUnits: 120
  },
  huejotzingo: {
    year: 2025,
    totalUnits: 478,
    segments: [
      { name: 'Tradicional', units: 263 },
      { name: 'Media', units: 215 }
    ],
    horizontalUnits: 230,
    verticalUnits: 248
  },
  tlaxcala: {
    year: 2025,
    totalUnits: 196,
    segments: [
      { name: 'Popular hasta 200', units: 188 },
      { name: 'Tradicional', units: 8 }
    ],
    horizontalUnits: 8,
    verticalUnits: 188
  },
  apizaco: {
    year: 2025,
    totalUnits: 13,
    segments: [
      { name: 'Tradicional', units: 6 },
      { name: 'Popular hasta 200', units: 5 },
      { name: 'Media', units: 1 },
      { name: 'Popular hasta 158', units: 1 }
    ],
    horizontalUnits: 13,
    verticalUnits: 0
  },
  huamantla: {
    year: 2025,
    totalUnits: 65,
    segments: [
      { name: 'Popular hasta 158', units: 42 },
      { name: 'Popular hasta 200', units: 10 },
      { name: 'Tradicional', units: 10 },
      { name: 'Media', units: 3 }
    ],
    horizontalUnits: 17,
    verticalUnits: 48
  },
  'tetla-de-la-solidaridad': {
    year: 2025,
    totalUnits: 14,
    segments: [
      { name: 'Tradicional', units: 7 },
      { name: 'Popular hasta 158', units: 6 },
      { name: 'Media', units: 1 }
    ],
    horizontalUnits: 14,
    verticalUnits: 0
  },
  queretaro: {
    year: 2025,
    totalUnits: 1558,
    segments: [
      { name: 'Media', units: 1226 },
      { name: 'Tradicional', units: 190 },
      { name: 'Residencial', units: 92 },
      { name: 'Popular hasta 200', units: 50 }
    ],
    horizontalUnits: 517,
    verticalUnits: 1041
  },
  'san-juan-del-rio': {
    year: 2025,
    totalUnits: 2480,
    segments: [
      { name: 'Popular hasta 200', units: 1945 },
      { name: 'Tradicional', units: 375 },
      { name: 'Media', units: 152 },
      { name: 'Residencial', units: 8 }
    ],
    horizontalUnits: 378,
    verticalUnits: 2102
  },
  corregidora: {
    year: 2025,
    totalUnits: 245,
    segments: [
      { name: 'Residencial', units: 211 },
      { name: 'Media', units: 33 },
      { name: 'Tradicional', units: 1 }
    ],
    horizontalUnits: 245,
    verticalUnits: 0
  },
  'el-marques': {
    year: 2025,
    totalUnits: 3674,
    segments: [
      { name: 'Tradicional', units: 1855 },
      { name: 'Media', units: 1678 },
      { name: 'Residencial', units: 141 }
    ],
    horizontalUnits: 1522,
    verticalUnits: 2152
  }
};

export function findZoneMarketData(slug: string): ZoneMarketData | undefined {
  return ZONE_MARKET_DATA[slug];
}
