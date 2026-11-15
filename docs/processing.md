# Acceso y siguiente fase de procesamiento

El explorador WaterPulse NL consulta metadatos públicos CMR sin API keys. Las imágenes de vista rápida NISAR también se pudieron obtener sin credenciales. No se ha ejecutado procesamiento numérico de píxeles científicos NISAR ni estimación de agua a partir de NISAR. El MVP AQUA PULSE sí incluye procesamiento experimental Sentinel-1 para 2022, documentado en [processing/sar/README.md](../processing/sar/README.md). Este documento describe exclusivamente el trabajo NISAR pendiente.

## Credenciales para los archivos científicos

ASF documenta que descargar o leer parcialmente los productos NISAR requiere una cuenta gratuita [NASA Earthdata Login](https://urs.earthdata.nasa.gov/). No se necesita contratar un proveedor comercial ni una clave de OpenAI.

1. Crear o utilizar una cuenta Earthdata Login y completar la autorización de acceso indicada por ASF al abrir un archivo.
2. Para acceso manual, abrir el enlace HDF5 del producto seleccionado desde el catálogo. Para Python, utilizar `earthaccess.login()` de forma interactiva en el equipo de procesamiento.
3. Mantener credenciales fuera del código, del navegador de la app, de los archivos JSON exportados y de Git. La app actual no recibe ni almacena contraseñas.
4. Para lectura parcial, seguir el flujo oficial de `earthaccess.open(results)` o HTTPS con `fsspec`, y abrir el resultado con `h5netcdf`/`xarray`. La documentación incluye también acceso S3, restringido a recursos en AWS `us-west-2`; no hace falta configurar AWS para la exploración local por HTTPS.

Referencia: [ASF: búsqueda, autenticación y streaming con earthaccess](https://nisar-docs.asf.alaska.edu/earthaccess/). Un `HEAD` exitoso no demuestra que se hayan leído ni validado los datos; los HDF5 encontrados tienen varios GB. En esta verificación no se descargaron completos.

## Flujo científico propuesto, aún no ejecutado

Se propone empezar por GCOV porque contiene covarianzas geocodificadas y retrodispersión gamma-0 corregida radiométricamente por terreno. Los términos diagonales como `HHHH` y `HVHV` son intensidades reales. Las capas disponibles dependen del modo de adquisición; deben leerse del archivo, no suponerse universales. Para los productos de ejemplo, el nombre indica L-SAR, modo 4005 y polarización DHDH. [Especificación práctica GCOV de ASF](https://nisar-docs.asf.alaska.edu/gcov/).

Pasos de aceptación propuestos para la siguiente fase:

1. Seleccionar producto y registrar colección, ID, CRID, instante UTC, órbita relativa, frame, polarizaciones y URL. Mantener cada madurez separada y deduplicar versiones de una adquisición.
2. Abrir únicamente las capas necesarias, revisar coordenadas, CRS, unidades, valores nulos y atributos. Convertir el área de interés a ese CRS y leer una ventana sobre el embalse.
3. Inspeccionar máscaras y píxeles válidos; documentar qué porcentaje del área de estudio tiene datos utilizables. La huella del catálogo no informa la validez de cada píxel. No interpretar ceros o valores nulos como agua.
4. Definir un polígono verificable del embalse o su máxima extensión histórica. La caja de consulta del prototipo sólo sirve para encontrar escenas.
5. Calibrar una clasificación agua/no agua con datos de referencia independientes. Evaluar errores por vegetación inundada, viento, sombras radar, orillas y resolución. Los umbrales son hipótesis de trabajo hasta su validación local.
6. Comparar fechas del mismo track, frame y configuración. Medir precisión con muestras independientes y acompañar las áreas estimadas con incertidumbre y fracción sin datos.

Como definición de cálculo futura para NISAR, una intensidad gamma-0 positiva puede expresarse en dB mediante `10 * log10(gamma0)`. La superficie se obtendría sumando el área de los píxeles clasificados como agua dentro del polígono y con datos válidos. Estos cálculos no están implementados para NISAR en el explorador actual. Una superficie observada no determina por sí sola el volumen almacenado: harían falta relaciones elevación–área–volumen y/o mediciones hidrológicas adecuadas.

La entrega de esta fase se consideraría comprobada cuando exista al menos un recorte georreferenciado inspeccionado, su máscara de validez, una clasificación evaluada y un registro reproducible del procesamiento. Hasta entonces, la interfaz debe seguir mostrando disponibilidad de productos y no inventar indicadores hidrológicos.
