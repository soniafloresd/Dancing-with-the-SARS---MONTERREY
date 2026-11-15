export const RESERVOIRS = [
  { id: 'cerro-prieto', name: 'Cerro Prieto', region: 'Linares · Nuevo León',
    bbox: [-99.55, 24.80, -99.30, 25.05], point: [-99 - 25 / 60 - 20 / 3600, 24 + 54 / 60 + 58 / 3600] },
  { id: 'la-boca', name: 'La Boca', region: 'Santiago · Nuevo León',
    bbox: [-100.19, 25.38, -100.10, 25.48], point: [-100 - 8 / 60 - 40 / 3600, 25 + 25 / 60 + 57 / 3600] },
  { id: 'el-cuchillo', name: 'El Cuchillo', region: 'China · Nuevo León',
    bbox: [-99.50, 25.55, -99.15, 25.85], point: [-99 - 19 / 60 - 9 / 3600, 25 + 37 / 60 + 58 / 3600] },
].map(reservoir => ({ ...reservoir, pointLabel: 'Punto de referencia del embalse',
  coordinateSource: 'https://archivo.revistas.ucr.ac.cr/index.php/rbt/article/download/19410/24515?inline=1',
  coordinateNote: 'Punto representativo: Tabla 1, coordenadas atribuidas a INEGI (2013). Caja de búsqueda aproximada; no es el perímetro del agua.' }));

export const COLLECTIONS = [
  { id: 'C3622241360-ASF', shortName: 'NISAR_L2_GCOV_V1', maturity: 'validated', title: 'NISAR GCOV · Validated' },
  { id: 'C2854338529-ASF', shortName: 'NISAR_L2_GCOV_PROVISIONAL_V1', maturity: 'provisional', title: 'NISAR GCOV · Provisional' },
  { id: 'C3622214170-ASF', shortName: 'NISAR_L2_GCOV_BETA_V1', maturity: 'beta', title: 'NISAR GCOV · Beta' },
];
