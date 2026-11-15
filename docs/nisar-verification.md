# Verificación NISAR: Cerro Prieto, Nuevo León

Consulta realizada el **14 de noviembre de 2026**. Se confirmó la existencia de productos reales NISAR L2 GCOV en NASA CMR/ASF cuyas huellas incluyen un punto representativo de la presa. **No se descargó ni se evaluó el ráster científico HDF5**; por tanto, todavía no se confirma la calidad de los píxeles del embalse, su superficie de agua ni su volumen.

## Ubicación reproducible

El cuadro 1 de [Galaviz et al. (2016), publicado por la Universidad de Costa Rica](https://archivo.revistas.ucr.ac.cr/index.php/rbt/article/download/19410/24515?inline=1), proporciona coordenadas de los reservorios, atribuidas allí a INEGI (2013):

| Presa | Latitud | Longitud |
|---|---:|---:|
| Cerro Prieto / José López Portillo | 24.9161111111 | -99.4222222222 |
| La Boca / Rodrigo Gómez | 25.4325 | -100.1444444444 |
| El Cuchillo–Solidaridad | 25.6327777778 | -99.3191666667 |

Son puntos de referencia publicados, no centroides geométricos ni límites del agua. Cerro Prieto corresponde a Linares, Nuevo León; no al campo geotérmico de Baja California.

[NOAA HADS](https://hads.ncep.noaa.gov/states/MX_dcps.shtml) corrobora estaciones en la zona: Cerro Prieto PCPL2 (24.938889, -99.400833), Rodrigo Gómez PRGL2 (25.429444, -100.128889) y El Cuchillo PCHL2 (25.711111, -99.277222). Las estaciones y los puntos del artículo tienen ubicaciones distintas y no deben intercambiarse silenciosamente.

## Resultados del catálogo

Consulta puntual CMR: `point=-99.4222222222,24.9161111111`, orden longitud, latitud. Se recuperaron todos los resultados de cada consulta; sus conteos coincidieron con la cabecera `CMR-Hits`.

| Madurez | Colección CMR | Productos | Instantes únicos | Primera–última adquisición UTC |
|---|---|---:|---:|---|
| VALIDATED | `C3622241360-ASF` / `NISAR_L2_GCOV_V1` | 2 | 2 | 2026-10-27–2026-10-30 |
| PROVISIONAL | `C2854338529-ASF` / `NISAR_L2_GCOV_PROVISIONAL_V1` | 20 | 20 | 2026-06-17–2026-10-18 |
| BETA | `C3622214170-ASF` / `NISAR_L2_GCOV_BETA_V1` | 14 | 12 | 2025-11-01–2026-01-15 |

Los productos BETA incluyen dos adquisiciones con versiones de procesamiento diferentes. Contar productos no equivale siempre a contar observaciones independientes. Los mismos conteos se obtuvieron con el punto redondeado (-99.423, 24.916).

Consultas para repetir: [VALIDATED](https://cmr.earthdata.nasa.gov/search/granules.json?collection_concept_id=C3622241360-ASF&point=-99.4222222222,24.9161111111&page_size=2000&sort_key=start_date), [PROVISIONAL](https://cmr.earthdata.nasa.gov/search/granules.json?collection_concept_id=C2854338529-ASF&point=-99.4222222222,24.9161111111&page_size=2000&sort_key=start_date), [BETA](https://cmr.earthdata.nasa.gov/search/granules.json?collection_concept_id=C3622214170-ASF&point=-99.4222222222,24.9161111111&page_size=2000&sort_key=start_date). El catálogo puede crecer después de esta verificación.

### Productos validados concretos

1. `G4409586693-ASF`, adquisición **2026-10-27 01:20:08–01:20:42 UTC**, órbita relativa 041 descendente, frame 076. Nombre:
   `NISAR_L2_PR_GCOV_034_041_D_076_4005_DHDH_A_20261027T012008_20261027T012042_P05036_N_F_J_001`.
   [Metadatos originales CMR](https://cmr.earthdata.nasa.gov/search/concepts/G4409586693-ASF.umm_json).
2. `G4411850071-ASF`, adquisición **2026-10-30 11:58:59–11:59:34 UTC**, órbita relativa 091 ascendente, frame 014. Nombre:
   `NISAR_L2_PR_GCOV_034_091_A_014_4005_DHDH_A_20261030T115859_20261030T115934_P05036_N_F_J_001`.
   [Metadatos originales CMR](https://cmr.earthdata.nasa.gov/search/concepts/G4411850071-ASF.umm_json).

Las huellas están preservadas en el [JSON original VALIDATED](../data/evidence/cerro-prieto-validated-cmr-2026-11-14.json). CMR serializa cada par del campo `polygons` como **latitud longitud**; GeoJSON utiliza **longitud latitud**. El [manifiesto](../data/evidence/cerro-prieto-cmr-manifest-2026-11-14.json) conserva URLs de consulta, fecha UTC, conteos, identificadores, tiempos y huellas para las tres colecciones.

Una búsqueda más amplia, `bounding_box=-99.55,24.80,-99.30,25.05`, encontró 3 VALIDATED, 29 PROVISIONAL y 22 BETA. Incluye escenas del track 113 que intersectan la caja pero no el punto de la presa. Esta diferencia demuestra por qué una intersección con la caja de búsqueda no basta para afirmar cobertura del embalse.

Se comprobó acceso público a la imagen de vista rápida LATLON del 27 de octubre. La [miniatura conservada](../data/evidence/nisar-20261027-latlon-thumbnail.png) procede del enlace `browse` del primer producto. Es una visualización de toda la escena; no es un ráster analítico, una máscara de agua ni una capa lista para superponer sin la georreferenciación correspondiente.

## Qué cambia en el proyecto

La incertidumbre sobre la **existencia en catálogo** queda resuelta. La elección inicial recomendada es GCOV VALIDATED para inspección; antes de medir cambios temporales hacen falta más adquisiciones comparables del mismo track y frame. Los dos validados encontrados pertenecen a geometrías de observación distintas.

ASF publicó los productos VALIDATED el 6 de noviembre de 2026 para adquisiciones desde el 21 de octubre. PROVISIONAL está calibrado y parcialmente validado; BETA es previo a la calibración completa. Hay una interrupción permanente entre `2026-07-27T22:03:25Z` y `2026-08-10T00:55:27Z`. La publicación no implica una serie completa desde el lanzamiento. [Disponibilidad oficial ASF](https://nisar-docs.asf.alaska.edu/availability-overview/).

Las diferencias entre madureces y versiones de procesamiento pueden aparentar cambios del terreno. Deben conservarse como series separadas hasta validar su comparabilidad. [Descripción de productos ASF](https://nisar-docs.asf.alaska.edu/products-overview/).

El prototipo actual verifica metadatos, fechas, madurez y huellas. La inspección de valores, máscaras, cobertura válida y precisión hidrológica continúa pendiente; véase [procesamiento y acceso](processing.md).
