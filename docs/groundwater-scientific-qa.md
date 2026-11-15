# Revisión científica de agua subterránea e InSAR

Verificación: 15 de noviembre de 2026, 16:41 UTC. Esta revisión no modifica las observaciones de presas ni incorpora mediciones InSAR al mapa.

## Balance oficial del acuífero 1906

El [estudio CONAGUA DR_1906](https://sigagis.conagua.gob.mx/gas1/Edos_Acuiferos_18/nleon/DR_1906.pdf), portada 2024 y sección 8, identifica el acuífero Área Metropolitana de Monterrey. Sus valores coinciden con la [tabla oficial de Nuevo León](https://sigagis.conagua.gob.mx/gas1/sections/Edos/nleon/nleon.html):

| Término | hm³/año |
| --- | ---: |
| Recarga media anual, R | 143.7 |
| Descarga natural comprometida, DNC | 45.8 |
| Volumen de extracción de aguas subterráneas, VEAS | 110.285534 |
| Disponibilidad media anual, DMA | −12.385534 |

La operación `143.7 − 45.8 − 110.285534 = −12.385534` reproduce el balance publicado. La sección 8.3, página impresa 40, señala el corte REPDA del **30 de diciembre de 2022**. El resultado negativo se interpreta en el estudio como ausencia de volumen disponible para nuevas concesiones. No representa volumen total almacenado, profundidad del agua, déficit instantáneo de suministro ni fecha de agotamiento.

El [acuerdo publicado en el DOF el 9 de noviembre de 2023, copia CONAGUA](https://sigagis.conagua.gob.mx/gas1/sections/pdf/DMA_DOF_09112023.pdf), artículo primero y fila 1906, confirma el corte del 30 de diciembre de 2022 y la DMA negativa. Su fecha de publicación, la portada 2024 del estudio y la fecha de consulta 2026 deben conservarse como fechas distintas. El desglose VEAS del DOF suma 110.285535 con los decimales impresos; se conserva el agregado 110.285534 del estudio y la tabla, sin reconstruirlo ni alterar la fuente por esa diferencia de 0.000001 hm³/año.

Texto breve recomendado: “El balance oficial del acuífero es negativo: no hay disponibilidad adicional para nuevas concesiones según este estudio. No indica cuánta agua queda hoy”. Evitar llamar al VEAS una lectura en tiempo real de bombeo o afirmar que el acuífero está vacío.

## Qué observa InSAR

La [explicación de interferometría de NASA](https://science.nasa.gov/mission/nisar/interferometry/) describe el uso de diferencias de fase entre observaciones radar para detectar movimiento superficial. La [ficha de ESA sobre desplazamiento](https://knowledge-hub-gda.esa.int/eo_capability/ground-displacement/) precisa que la medición se refiere a la línea de visión del radar y puede responder a varias causas: tectónica, deslizamientos, consolidación o extracción de fluidos, entre otras. Una imagen de intensidad SAR, por sí sola, no es una medición InSAR de deformación ni una imagen del agua bajo tierra.

La relación con acuíferos es indirecta. [NASA/JPL explica](https://nisar.jpl.nasa.gov/science/water/) que cambios de presión y compactación de ciertos sistemas pueden manifestarse en la superficie. El [informe de aplicaciones NISAR](https://nisar.jpl.nasa.gov/system/presentations/files/2_2014_NISAR_Applications_Workshop_Report1.pdf) advierte que no todos los acuíferos producen deformación superficial al extraer agua. Por ello, ni observar hundimiento demuestra por sí solo la causa hídrica ni no observarlo demuestra ausencia de extracción.

No convertir desplazamiento en recarga, extracción o volumen almacenado sin un modelo hidrogeológico local, datos de pozos y evaluación de incertidumbre. Tampoco transformar automáticamente movimiento en línea de visión en movimiento vertical.

## Producto real localizado sobre Monterrey

La [documentación NASA/JPL OPERA DISP](https://www.jpl.nasa.gov/go/opera/products/disp-product-suite/) identifica productos de desplazamiento obtenidos de series interferométricas Sentinel-1. Se verificó el catálogo público NASA CMR mediante HTTP 200; la búsqueda por el punto de referencia urbano `lon=-100.3161, lat=25.6866` devolvió 1031 gránulos en la colección `C3294057315-ASF`, nombre `OPERA_L3_DISP-S1_V1`.

[Consulta reproducible de metadatos CMR](https://cmr.earthdata.nasa.gov/search/granules.json?collection_concept_id=C3294057315-ASF&point=-100.3161,25.6866&page_size=3&sort_key=-end_date). [Acceso mediante Earthdata Search](https://search.earthdata.nasa.gov/search/granules?p=C3294057315-ASF).

Ejemplo devuelto, ordenado por fecha final descendente:

- Identificador CMR: `G4282091969-ASF`.
- Producto: `OPERA_L3_DISP-S1_IW_F20693_VV_20250721T005035Z_20260117T005029Z_v1.0_20260817T215332Z`.
- Frame: 20693; polarización: VV; versión: 1.0.
- Adquisición de referencia: **2025-07-21T00:50:35Z**.
- Adquisición secundaria: **2026-01-17T00:50:29Z**.
- Fecha de procesamiento indicada en el nombre: **2026-08-17T21:53:32Z**; no es fecha de observación.
- La URL canónica de descarga se obtiene del enlace `.nc` del gránulo CMR. Una solicitud HEAD, siguiendo su redirección, respondió HTTP 200 y tamaño **385875968 bytes**. Sin embargo, el GET parcial solicitado con `Range: bytes=0-1023` devolvió **HTTP 401** sin autenticación. El acceso HEAD no demuestra acceso público al raster. No se guardan enlaces temporales firmados ni se intenta eludir la autenticación Earthdata.

Esto confirma un producto procesado y una huella que incluye ese punto, no la calidad de un píxel de Monterrey ni cobertura válida de todo el acuífero. No se descargó ni inspeccionó el raster de 386 MB, su máscara o una serie local; no se estimó una tasa de hundimiento.

La vista previa `_BROWSE_low-res.png`, enlazada por ese mismo gránulo, sí devolvió HTTP 200 (1237238 bytes) y se inspeccionó visualmente. Es una imagen regional de colores sin leyenda, escala de desplazamiento ni evaluación explícita de calidad local. No basta para publicar mediciones de Monterrey ni para superponerla como capa validada. Se necesita acceso al producto numérico y a sus máscaras.

La [especificación OPERA DISP-S1, versión 1.0.0](https://d2pn8kiwq2w21t.cloudfront.net/documents/OPERA_DISP_S1_Final_Product_Spec.pdf), secciones 2.2–2.4 y 4.2, requiere respetar las fechas y la referencia espacial/temporal. El desplazamiento se expresa en metros en línea de visión, positivo hacia el satélite. El espaciado de 30 m no equivale a resolución efectiva de 30 m: el procesamiento usa vecindarios mayores. Deben revisarse la máscara recomendada, coherencia, componentes conectados y correcciones atmosféricas antes de exponer resultados. No unir épocas distintas sin mantener una referencia compatible.

Estado adecuado para la interfaz: **“Productos InSAR catalogados; capa local no integrada”**. Texto adicional: “Referencia: 21 de julio de 2025–17 de enero de 2026. Falta descargar y validar desplazamiento y máscara de calidad con acceso Earthdata”. No afirmar que no existen productos para Monterrey. Un enlace a NASA permite explorar el método y el catálogo; no se presenta una imagen demostrativa como observación local ni se mezclan fechas InSAR con el balance CONAGUA.

## Criterios de revisión de la interfaz

- Balance oficial en hm³/año, con sus tres fechas diferenciadas y fuente visible.
- Ninguna equivalencia entre disponibilidad anual, reservas de presas y volumen subterráneo actual.
- InSAR presentado como medida indirecta del movimiento del terreno, sin causalidad o recarga calculadas.
- Ausencia de un raster local validado representada como estado informativo, sin superficie o cifras inventadas.
- Recomendaciones educativas sin anunciar restricciones, permisos o garantías de abasto.

## Resultado de la revisión de los archivos integrados

Se revisaron `public/aqua-groundwater.mjs` y los tres archivos finales de `public/data/groundwater`. No se encontraron bloqueadores científicos: la interfaz mantiene las fechas separadas, presenta VEAS como volumen administrativo y evita interpretar el balance como agua almacenada, garantía de abasto o predicción de agotamiento. El contexto óptico tiene fecha propia; el texto InSAR indica que el raster local y su máscara todavía no están integrados ni validados.

Las seis pruebas de `tests/groundwater-data.test.mjs` pasaron con `node --test --test-isolation=none tests/groundwater-data.test.mjs`:

- Los 23 identificadores son únicos y coinciden en los registros, límites, atributos originales y tabla estatal.
- Las 92 cifras coinciden con el DBF y la tabla estatal guardados; los balances cumplen R − DNC − VEAS dentro de 0.000001 hm³/año. El caso 1906 verifica además los cuatro valores oficiales explícitos.
- Todos los valores conservan unidades anuales, fuente y fecha de publicación. No se atribuyen años de estudio o cortes REPDA sin verificación individual.
- Los anillos están cerrados, las coordenadas se mantienen en WGS84 dentro del noreste de México y el límite 1906 contiene el punto de referencia de Monterrey `(-100.3161, 25.6866)`.
- El GeoJSON conserva todas las aristas y coordenadas del origen, permitiendo únicamente invertir la orientación de los anillos.
- Los tamaños y hashes SHA-256 del snapshot y GeoJSON coinciden con el manifiesto. La procedencia de la geometría se conserva aunque falle la carga del índice.

El registro también conserva la nota de uso de la sección 8.2 del metadato oficial; no atribuye una licencia abierta por tratarse de una descarga pública. Estas pruebas verifican los archivos locales y su trazabilidad, no sustituyen una nueva consulta de la fuente ni las pruebas visuales que realiza la integración.
