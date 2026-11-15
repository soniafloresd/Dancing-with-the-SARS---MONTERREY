# AQUA PULSE V2 · estado de comprobación

Fecha de cierre documental: **15 de noviembre de 2026**. Este registro distingue comprobaciones automatizadas, evidencia de datos y revisión visual. No declara un despliegue público ni una validación científica operativa.

## Datos incluidos

| Conjunto | Evidencia incluida | Límite de interpretación |
| --- | --- | --- |
| Almacenamiento | 123 registros, 41 por presa, seis fuentes: 111 observados y doce estimaciones oficiales. Periodos discontinuos de 2021-10 a 2026-10-12. | Conservar precisión mensual/diaria; no es una serie continua ni volumen en tiempo real. |
| Sentinel-1 RTC | 30 observaciones en diez fechas seleccionadas de 2015 a 2026: 24 áreas experimentales y seis rechazos con `null`. | Cuerpo principal conectado de agua candidata, no volumen ni cartografía validada. |
| GHSL | Seis épocas reales: 1975, 1980, 1985, 1990, 1995 y 2020. | Superficie construida estimada en un rectángulo fijo; no industria, consumo ni límite oficial del AMM. |
| Sentinel-2 | Cuatro recortes de contexto con sus propias fechas de 2026. | No se presentan como imágenes de la fecha histórica solicitada. |
| NISAR | Tres RGB oficiales GIBS/ASF: Cerro Prieto y El Cuchillo 2026-10-30; La Boca 2026-11-06. | `visualization_only`, sin área derivada. La madurez validada de la colección no valida una clasificación del proyecto. |
| ERA5 histórico | 1,836 registros de cuatro variables en periodos de 2022/2024. | Reanálisis modelado de celdas; no estaciones ni promedios de cuenca. |

Fuentes de conteos: [almacenamiento](../public/data/hydrology/storage.json), [SAR](../public/data/sar/index.json), [GHSL](../public/data/urban/ghsl.json) y [NISAR RGB](../public/data/sar/nisar-browse.json). Las nueve observaciones SAR originales de 2022 y sus 45 archivos permanecen estructuralmente y, para los archivos, byte a byte idénticos por SHA-256. El [informe SAR](../processing/sar/ITERATION2.md) conserva fechas, rechazos y diagnóstico óptico.

## Escenarios y consejos implementados

El módulo Pronóstico usa **persistencia y percentiles históricos P25/P75**, no regresión. La base es el último volumen oficial observado anterior al corte. Los escenarios aplican `max(0, base + cambio_mensual × días/30)` a 30/60/90 días, con al menos seis cambios mensuales observados como requisito de implementación. Ese mínimo no acredita suficiencia estadística. Se excluyen estimaciones oficiales y saltos entre meses ausentes.

P25/P75 no son probabilidades futuras, intervalos de confianza ni escenarios meteorológicos. La lluvia no es una entrada del cálculo de volumen. No se modelan extracciones, aportaciones, evaporación, vertidos o capacidad máxima. Por presa existen 29, 26 y 23 pares retrospectivos a uno, dos y tres meses nominales; son pares solapados con día de medición y fecha histórica de publicación desconocidos. Hay **cero pares de validación a 30/60/90 días exactos**.

NOAA GFS vía Open-Meteo aporta un contexto separado del 15–30 de noviembre de 2026, consultado el día 15. La hora de emisión/inicialización no figura en la respuesta y permanece desconocida; no se sustituye por la hora de consulta. ERA5 2015–2024 es una referencia de diez años, no una normal climatológica de treinta años. Ninguna de estas series cambia de fecha al explorar el pasado.

Los perfiles **Ciudadanía** y **Agricultura** muestran reglas educativas con fundamentos CONAGUA, SADM y FAO. Conservan la fecha y antigüedad de la base, el escenario y la ventana meteorológica. No prescriben riegos ni anuncian cortes o restricciones. La lluvia deja de usarse como vigente si su consulta tiene cinco días o más, terminó la ventana o no se puede verificar la antigüedad. Véanse [método de escenarios](../processing/forecast/README.md) y [reglas de consejos](advisory.md).

## Comprobaciones completadas

El integrador informó el siguiente cierre sobre la versión V2:

| Comprobación | Resultado |
| --- | --- |
| `npm test` | **80/80 pruebas aprobadas**. |
| Suite Python | **26/26 pruebas aprobadas**, incluidas las 16 pruebas SAR. |
| `npm run build` | Compilación completada. |
| Comparación GHSL y regreso a una presa | Cubierto por prueba de integración; acción Acercar urbana corregida. |
| Consulta de una fecha libre | Prueba de integración: no crea observaciones. |
| Escenarios → consejos | Prueba de integración: actualiza contexto y conserva el perfil seleccionado. |
| Revisión de archivos de la entrega | 166 archivos, aproximadamente 25 MB revisados: cero coincidencias de patrones de credenciales, cero rásteres crudos/temporales y ningún archivo mayor de 25 MB. |

Las pruebas de unidades, contratos y DOM no verifican apariencia en pantalla ni exactitud científica. La revisión de patrones tampoco equivale a una auditoría de seguridad exhaustiva.

## Lectura de navegador parcial; revisión visual pendiente

Una lectura del árbol de accesibilidad de Chrome confirmó el selector **2025**, el mapa con adquisición SAR del **16 de julio de 2025** y la gráfica con fecha global **2025**. Es evidencia parcial del estado textual de la aplicación.

La captura mediante Computer Use siguió fallando por timeout/geometry, incluso después de que el usuario abriera el navegador. Por ello **no se declara completada la revisión visual V2 de escritorio o móvil**, ni una inspección completa de interacción con teclado o lector de pantalla. El estado de accesibilidad leído no sustituye esa revisión.

## Bloqueos conservados

- **Dynamic World:** catálogo público accesible, API oficial HTTP 401 sin autenticación; ninguna exportación científica de píxeles o métricas fue incorporada. Requiere un proyecto Earth Engine autorizado y una exportación real verificada. [Evidencia de acceso](../public/data/urban/dynamic-world-access.json).
- **DENUE:** constructor desactivado antes de descargar. Falta un manifiesto de edición/publicación verificadas y el SHA-256 exacto del archivo; la URL mutable no permite asignarle automáticamente una edición futura. No hay capas DENUE publicadas.
- **GHSL 2000/2005/2010/2015:** faltan por timeouts y errores HTTP del servidor JRC tras reintentos. El índice enumera los huecos; no se interpolan valores ni imágenes.
- **NISAR científico:** las vistas RGB no sustituyen covarianzas numéricas. El procesamiento científico acotado requiere acceso Earthdata normal, sin extraer credenciales ni descargar HDF5 completos para la demo.
- **Historia SIH completa:** las solicitudes HTTP/FTP al proveedor no permitieron recuperar los CSV completos. Los reportes alternativos no se presentan como una serie diaria continua. Tres anexos se consultaron por texto indexado de documentos oficiales, sin afirmar hash o inspección visual de los PDF bloqueados.

## Respaldo V1 preservado

El MP4 de 114 segundos y sus ocho láminas permanecen como **respaldo V1**, explícitamente rotulado. Contiene nueve observaciones SAR de 2022, dos épocas GHSL y seis cortes de volumen de junio de 2024. No contiene la ampliación V2, escenarios, consejos ni imágenes NISAR, y no es una grabación de la interfaz. La decodificación y el manifiesto del video verifican ese respaldo, no la versión V2. Véanse [DEMO.md](DEMO.md) y [PITCH.md](PITCH.md).
