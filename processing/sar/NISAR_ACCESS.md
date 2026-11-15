# NISAR: acceso real, vista previa pública y límite científico

Verificado el 15 de noviembre de 2026. **Sí existen imágenes NISAR reales y públicamente accesibles de las tres presas**, sin API key ni inicio de sesión, mediante NASA GIBS. Se integran exclusivamente como vistas previas oficiales RGB en falso color. No se ha calculado superficie de agua a partir de ellas.

## Entrega y fechas comprobadas

El archivo independiente `public/data/sar/nisar-browse.json` contiene tres capas `role: nisar_browse`, `quality: visualization_only`, fuentes y metadatos. `observations` está vacío. No cambia la serie Sentinel-1 de 2022.

| Presa | Adquisición real de referencia UTC | Granule CMR | Fecha efectiva de GIBS |
|---|---|---|---|
| Cerro Prieto | 2026-10-30 11:58:59 | G4411850071-ASF | 2026-10-30 |
| La Boca | 2026-11-06 12:07:19 | G4405883944-ASF | 2026-11-06 |
| El Cuchillo | 2026-10-30 11:59:33 | G4411845069-ASF | 2026-10-30 |

Las referencias UMM son [Cerro Prieto](https://cmr.earthdata.nasa.gov/search/concepts/G4411850071-ASF.umm_json), [La Boca](https://cmr.earthdata.nasa.gov/search/concepts/G4405883944-ASF.umm_json) y [El Cuchillo](https://cmr.earthdata.nasa.gov/search/concepts/G4411845069-ASF.umm_json). Los tres pertenecen a `NISAR_L2_GCOV_V1`, versión 1, y tienen madurez **validated**. La madurez se obtiene de `CollectionReference.ShortName`, nunca del token `PR` del nombre del archivo. ASF documenta la publicación de colecciones VALIDATED el 6 de noviembre de 2026, para adquisiciones desde el 21 de octubre, con CRID inicial P05036. [Disponibilidad oficial](https://nisar-docs.asf.alaska.edu/availability-overview/).

## Verificación temporal y espacial

Se consulta primero una tesela WMTS de alta resolución situada en cada presa. Sus cabeceras `Layer-Time-Actual` confirman la fecha efectiva, que debe coincidir con el día adquirido en CMR; si falta esa prueba o cambia la fecha, el procesador rechaza la imagen. También se conserva `Layer-Identifier-Actual`, que devolvió `NISAR_L2_Geocoded_Polarimetric_Covariance_v1_STD`.

La imagen final procede del mismo mosaico diario mediante WMS 1.1.1, EPSG:4326, bbox explícito, dimensiones limitadas y fondo transparente. Los PNG conservan los bytes originales del servidor. Sus metadatos registran URL, hash SHA-256, tamaño, límites WGS84, dimensiones y espaciado angular de salida. Las tres imágenes recibidas tienen contenido variable, formato RGBA y cobertura opaca completa; esto **no** equivale a una fracción de validez científica.

Los granules asociados coinciden con la región y el día efectivo del mosaico. GIBS no devuelve en esta respuesta un identificador de granule por píxel. Por ello se conservan todas las coincidencias CMR y sus horas reales, sin inventar una hora única para todos los píxeles. GIBS admite ajustes temporales, por lo que no basta con registrar el parámetro solicitado `TIME`. [API oficial de GIBS](https://nasa-gibs.github.io/gibs-api-docs/access-basics/).

## Resolución e interpretación

La capa oficial se llama `NISAR_L2_Geocoded_Polarimetric_Covariance`. ASF describe un mosaico diario de GCOV en falso color, publicado sobre una rejilla nominal de **15,625 m**. Esa cifra corresponde a la visualización; no se atribuye a la resolución nativa del producto ni al píxel de cada PNG exportado. Los productos de origen tienen diferentes rejillas según frecuencia y modo. [Guía oficial de Worldview](https://nisar-docs.asf.alaska.edu/worldview/).

Los valores RGB representan una transformación visual. El azul puede corresponder a agua tranquila, arena seca o suelo congelado; agua rugosa puede aparecer roja. No es correcto convertir colores en gamma0 ni umbralizar esta imagen para publicar una superficie científica. La etiqueta de interfaz es **«NISAR · vista previa, sin área derivada»**. El modo NISAR debe usar su propia fecha y evitar superponer automáticamente una máscara Sentinel-1 de 2022.

## Reproducción pública

```powershell
.\.venv\Scripts\python.exe processing/sar/check_nisar.py
.\.venv\Scripts\python.exe processing/sar/fetch_nisar_browse.py
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'sar*_test.py' -v
```

No se usan credenciales, cookies, archivos netrc ni espejos alternativos. El servicio público es `https://gibs.earthdata.nasa.gov`. Cada imagen está limitada a menos de cinco megabytes; no se descargan productos HDF5 completos. Los artefactos se encuentran en `public/data/sar/nisar-browse/`.

## Qué falta para un resultado científico NISAR

Las peticiones anónimas a los archivos científicos de las tres observaciones devolvieron HTTP 303 hacia autenticación. Este estado permanece en `nisar-status.json`; la disponibilidad del catálogo y de las vistas previas no lo convierte en un análisis científico terminado.

La vía oficial siguiente es iniciar sesión normalmente en Earthdata Search, seleccionar los granules GCOV y la caja de la presa, y personalizar la descarga con Harmony: escoger las variables científicas necesarias, aplicar recorte espacial y obtener COG. ASF documenta extracción de variables, recorte espacial y reproyección; el servicio exige Earthdata Login. [Harmony para NISAR](https://nisar-docs.asf.alaska.edu/harmony/), [estado de servicios ASF](https://nisar-docs.asf.alaska.edu/roadmap/).

Una vez autorizado ese acceso, hay que inspeccionar unidades, rejilla, máscara de validez, polarización y versión del producto, y construir un método NISAR separado. No se deben reutilizar umbrales de Sentinel-1 directamente. No hacen falta API keys pagadas; sí una sesión Earthdata autorizada para estos productos numéricos.

## Opciones descartadas

La página de [sample data de NASA](https://science.nasa.gov/mission/nisar/sample-data/) conserva una tabla actualizada en septiembre de 2024, anterior al lanzamiento. No se usa para presentar datos simulados previos al vuelo como observaciones reales. Las imágenes de comunicación de NASA son ejemplos auténticos, pero tampoco sustituyen un raster numérico calibrado. La vía GIBS elegida aporta además datos reales de las propias presas y fechas comprobadas.
