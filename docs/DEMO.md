# AQUA PULSE · Demostración y respaldo

Esta guía describe la versión 2 con el rescate de interfaz: entrada ciudadana, mapa de agua, evolución urbana, escenarios exploratorios y consejos por perfil, siempre con fechas y fuentes explícitas. El respaldo conservado es un **video V1** silencioso de 114 segundos, generado directamente con imágenes y registros reales del proyecto; no es una grabación de la interfaz ni demuestra las funciones añadidas en V2 o el diseño actual.

## Preparación local

Desde la raíz del proyecto, con Node.js 24 instalado:

```powershell
npm ci
npm start
```

Abrir [AQUA PULSE local](http://localhost:4173/aqua.html). El [explorador NISAR original](http://localhost:4173/index.html) permanece separado. El enlace público de despliegue debe comprobarse antes de compartirlo; esta guía no presupone un despliegue terminado.

Los datos y recortes publicados se sirven localmente. Los fondos NASA GIBS y OpenStreetMap necesitan conexión; si no está disponible, abrir **Herramientas avanzadas** y elegir **Solo capas locales** en **Fondo del mapa**. Los recortes Sentinel-2 de las cuatro zonas, las máscaras SAR, las vistas previas NISAR guardadas, las épocas GHSL y los registros oficiales siguen disponibles. No descargar en masa teselas de OpenStreetMap para crear un respaldo.

La entrada inicial muestra **Explorando 2022** y La Boca. El indicador superior es el último volumen oficial disponible hasta el corte, con fecha y calidad propias; no es un nivel medido en tiempo real. **Explorar el mapa** lleva directamente al mapa, también en móvil. **Ver datos recientes** cambia a 2026. Las opciones técnicas están agrupadas en **Herramientas avanzadas**, mientras que las preguntas ciudadanas, el mapa, la gráfica multivariable y los avisos de calidad siguen disponibles en la vista básica.

## Recorrido V2 de cuatro minutos

| Tiempo | Acción | Mensaje que debe quedar claro |
| --- | --- | --- |
| 0:00–0:20 | Partir de 2022 y La Boca, leer la fecha del volumen oficial y pulsar **Explorar el mapa**. | Tres presas, varias fuentes y una historia que se puede comprobar. El indicador conserva la antigüedad del registro. |
| 0:20–0:55 | Abrir **Herramientas avanzadas** y elegir **Adquisiciones de radar**. Recorrer julio de 2022, julio de 2025 y 3 de noviembre de 2026. Abrir **Ver imagen radar original**. | Hay 30 observaciones reales: 24 áreas experimentales y seis rechazos. El mapa muestra el cuerpo principal conectado de agua candidata en cian. El radar original aparece como imagen secundaria y no tapa el contexto geográfico. |
| 0:55–1:10 | Elegir Cerro Prieto en julio de 2022; después solicitar un año sin una adquisición nueva. Abrir **¿De qué fecha es cada dato?**. | Un rechazo no significa cero agua. La fecha solicitada y la fecha real de la evidencia son distintas; no se fabrica una imagen para cada año. |
| 1:10–1:40 | En la exploración multivariable, elegir **Agua y lluvia**, alternar una serie desde la leyenda y consultar un punto. Probar **Unidades originales**. | Una sola gráfica compara hasta cuatro series. El índice 0–100 compara patrones; el eje físico solo reúne unidades compatibles. Los puntos conservan valor, fecha, calidad y fuente. |
| 1:40–2:00 | Pulsar **¿Cómo cambió la ciudad?**, comparar 1975, 1995 y 2020 y observar el estado de carga. | Hay seis épocas GHSL reales; cuatro siguen pendientes. La vista de ciudad se mantiene al cambiar el calendario. Los extremos son 95.96 y 263.57 km² construidos dentro del mismo rectángulo, no el área oficial del AMM. |
| 2:00–2:20 | En herramientas avanzadas, elegir **Vistas NISAR · 2026** y mostrar **NISAR · vista previa**. | Tres RGB oficiales con fechas propias y sin área derivada. La madurez de la colección no valida una clasificación de agua. |
| 2:20–3:15 | Pulsar **Ver datos recientes** y **¿Qué podría pasar?**. Cambiar entre 30/60/90 días y Persistencia/P25/P75; abrir **Supuestos y error histórico**. | Son escenarios exploratorios, no regresión ni predicción operativa. La base oficial conserva su antigüedad; la lluvia no alimenta el cálculo de volumen. No hay validación diaria exacta a esos horizontes. |
| 3:15–4:00 | Ir a **¿Qué puedo hacer?**, alternar Ciudadanía/Agricultura y desplegar el fundamento de una acción. | Consejos educativos con fuentes. La meteorología tiene su propia ventana; no se prescriben riegos ni se anuncian cortes o restricciones. |

**Antes / después** compara adquisiciones reales. Si una clasificación está rechazada, mantener visible el aviso de calidad y no presentar ese lado como una superficie de agua válida. Las imágenes Sentinel-2 de contexto son de 2026 y no se sincronizan artificialmente con el año del radar. Al consultar un día sin adquisición, explicar la antigüedad de la capa conservada; nunca describirla como una observación nueva.

En ciudad, los controles básicos muestran la capa urbana; al volver a una presa muestran el agua candidata. Si GHSL falla, el estado explica el error, anuncia los reintentos automáticos y ofrece **Reintentar capa**. Al cambiar rápidamente de época, una respuesta tardía no debe sustituir la selección actual. Si no existe una época nueva, la interfaz identifica la anterior disponible. La vista de ciudad y el modo del calendario son estados separados.

Los presets **Agua y lluvia**, **Clima y sequía** y **Urbanización y agua** ofrecen puntos de partida para la gráfica. La primera comparación utiliza almacenamiento y lluvia de 2022. Los 123 registros oficiales incluyen doce estimaciones señaladas; los huecos se conservan. La opción de correlación está identificada como análisis avanzado y no demuestra causalidad.

El 3 de noviembre de 2026 las áreas candidatas son 22.2979 km² en Cerro Prieto, 3.8185 km² en La Boca y 89.2227 km² en El Cuchillo. Se muestran redondeadas en la interfaz. Estos valores no se convierten en hm³ ni en porcentajes de llenado.

Las vistas previas **NISAR · vista previa, sin área derivada** son visualizaciones GCOV oficiales en falso color de NASA GIBS/ASF: Cerro Prieto y El Cuchillo corresponden al 30 de octubre de 2026; La Boca, al 6 de noviembre de 2026. El azul no significa necesariamente agua. Su calidad en el proyecto es `visualization_only`; la colección de origen tiene madurez `validated`, lo cual no valida una clasificación de agua. La rejilla de visualización tampoco determina la resolución científica nativa.

En el modo NISAR se desactivan las capas Sentinel-1 para mantener separadas las fechas y los tipos de evidencia. La tarjeta no publica un área para estas vistas RGB.

## Respaldo V1 sin conexión, conservado

Abrir [video local servido](http://localhost:4173/media/aqua-pulse-evidence-backup.mp4) o reproducir directamente `public/media/aqua-pulse-evidence-backup.mp4` con un reproductor local. El archivo es H.264, 1280 × 720, 24 fps, sin audio. El guion oral está en [PITCH.md](PITCH.md). No requiere el servidor cuando se abre desde disco.

| Segundo | Evidencia |
| --- | --- |
| 0 | Presentación y recorte Sentinel-2 de Monterrey. |
| 10 | Tres presas: contexto óptico con sus fechas reales. |
| 22 | Radar y agua candidata del 9 de enero de 2022. |
| 38 | Radar del 20 de julio; dos áreas rechazadas sin máscara ni cifra. |
| 54 | Radar y agua candidata del 17 de noviembre de 2022. |
| 70 | Volúmenes CONAGUA de 16 y 25 de junio de 2024. |
| 86 | GHSL 1975 y 2020 dentro del rectángulo fijo. |
| 102 | Calidad, límites y siguiente paso. |

`public/media/backup-manifest.json` registra duración, dimensiones, conteos de calidad y hashes de los índices utilizados. Las ocho imágenes JPG permiten avanzar manualmente si el reproductor no está disponible. Todas conservan la leyenda **Recorrido de evidencia · respaldo sin conexión**.

El MP4 actual no contiene las funciones V2: ampliación SAR a 2015/2018/2020/2024/2025/2026, cuatro épocas GHSL adicionales, exploración multivariable, escenarios ni consejos. Tampoco incluye imágenes NISAR. Conserva nueve observaciones SAR de 2022, dos épocas GHSL y seis cortes de volumen de junio de 2024. Su cierre sobre catálogo comprobado y píxeles científicos pendientes sigue siendo correcto. Las vistas previas NISAR están guardadas por separado en `public/data/sar/nisar-browse/` y documentadas en [nisar-browse.json](../public/data/sar/nisar-browse.json).

El video no se regeneró para esta entrega. Una futura actualización requiere adaptar y revisar el guion y las láminas; volver a ejecutar el generador por sí solo no demuestra que represente todas las funciones V2. El comando del generador es:

```powershell
.venv/Scripts/python processing/media/build_backup.py
```

Las dependencias están descritas en [processing/media/README.md](../processing/media/README.md). La generación falla si el resultado excede 20 MB o queda fuera de 90–120 segundos. El proceso no usa APIs de generación de video ni fabrica imágenes satelitales.

## Datos que sostienen el recorrido

- **SAR V2:** [índice y procedencia](../public/data/sar/index.json), 30 observaciones Sentinel-1 RTC en diez fechas seleccionadas de 2015 a 2026: 24 experimentales y seis rechazadas. Archivo discontinuo, no promedio anual. [Informe del procesamiento](../processing/sar/ITERATION2.md).
- **Volumen V2:** [123 registros oficiales](../public/data/hydrology/storage.json), 111 observados y doce estimaciones oficiales. El video V1 utiliza únicamente los seis valores del [Resumen anual de ciclones tropicales 2024, CONAGUA/SMN, página 12](https://smn.conagua.gob.mx/tools/DATA/Ciclones%20Tropicales/Resumenes/2024.pdf#page=12), contrastados directamente con el PDF. Se conserva el encabezado de la tabla: 25 de junio, aunque el párrafo próximo menciona el día 26.
- **Territorio V2:** [seis épocas GHSL](../public/data/urban/ghsl.json): 1975, 1980, 1985, 1990, 1995 y 2020. GHSL R2023A, rejilla de 100 m, [CC BY 4.0 y metodología JRC](https://human-settlement.emergency.copernicus.eu/GHSLWeGenerateData.php). Son épocas nominales y estimaciones históricas dentro de un rectángulo fijo, no una frontera administrativa. No se interpolan 2000, 2005, 2010 ni 2015.
- **Fondo óptico:** Sentinel-2 L2A de [COGs públicos](https://registry.opendata.aws/sentinel-2-l2a-cogs/), con [condiciones de uso Copernicus](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice). Monterrey, La Boca y Cerro Prieto: 4 de noviembre de 2026. El Cuchillo: 20 de septiembre de 2026. Su contexto se amplió desde esa misma escena para cubrir todos los recortes SAR de la presa; el archivo y los metadatos originales siguen intactos. No se modificaron las observaciones SAR, hidrológicas ni de escenarios. [Verificación del mapa y del recorte](map-rescue.md). Recortes derivados con atribución, sin necesidad de una API de pago.
- **NISAR:** [verificación de catálogo](nisar-verification.md), [índice de vistas previas](../public/data/sar/nisar-browse.json) y [documentación oficial ASF/Worldview](https://nisar-docs.asf.alaska.edu/worldview/). Tres PNG oficiales en falso color, con día de mosaico y hora de adquisición comprobados. Crédito: NASA/JPL-Caltech y ASF. No se extrajeron valores de retrodispersión científica ni áreas a partir de estos RGB. Una huella o un punto cubierto en catálogo tampoco prueba píxeles válidos.

- **Escenarios:** [método y diagnóstico](../processing/forecast/README.md), persistencia y percentiles históricos P25/P75, sin regresión ni conversión lluvia–volumen. Los errores retrospectivos mensuales no validan horizontes exactos de 30/60/90 días. NOAA GFS vía Open-Meteo aporta contexto meteorológico del 15–30 de noviembre de 2026, consultado el día 15; la hora de emisión del modelo no está disponible. ERA5 2015–2024 es una referencia de diez años, no una normal climatológica de treinta años.
- **Consejos:** [reglas y fuentes](advisory.md), perfiles Ciudadanía y Agricultura. La aplicación mantiene las fechas del contexto y deja de usar la lluvia como vigente si la consulta tiene cinco días o más, su ventana terminó o la antigüedad es desconocida.

## Bloqueos y verificación de interfaz

Dynamic World no tiene exportación científica incorporada: la API oficial respondió 401 sin autenticación. DENUE sigue desactivado hasta verificar edición, publicación y hash del archivo descargado. Cuatro épocas GHSL fallaron por timeouts/errores HTTP de JRC. No se presentan esas capas ni una serie diaria completa de almacenamiento como disponibles.

La revisión anterior mediante Computer Use quedó limitada a una lectura del árbol de accesibilidad por errores de captura. Para este rescate, el usuario autorizó Playwright con un Chrome aislado. La matriz real de navegación, carga fallida, reintento, calendario, gráfica y tamaños de pantalla volvió a pasar después de la corrección del radar secundario y del nuevo contexto óptico; el informe conserva `passed: true` a las **13:02:57 UTC del 15 de noviembre de 2026**. No hubo excepciones de página ni errores de consola o red en operación normal. Los tres HTTP 503 fueron inyectados para verificar la recuperación de GHSL. Los anchos 1440, 1024, 768, 390 y 320 px no tuvieron desbordamiento horizontal del documento.

Consultar [ux-rescue-validation.md](ux-rescue-validation.md) para el detalle y la comparación [antes del mapa](../artifacts/ux-rescue/before-map-desktop.png) / [después del mapa](../artifacts/ux-rescue/after-map-desktop.png), la [gráfica de escritorio](../artifacts/ux-rescue/after-chart-desktop.png), la [entrada móvil](../artifacts/ux-rescue/after-mobile.png) y el [mapa móvil](../artifacts/ux-rescue/after-map-mobile.png). Las capturas finales se actualizaron e inspeccionaron. El cierre confirma **94/94 pruebas Node, 27/27 Python y la compilación aprobados**, incluida la regresión de una carga tardía del radar al elegir 1975 y la conservación de la procedencia del nuevo recorte óptico. La inspección visual no valida científicamente las capas. El video V1 permanece intacto y no se reprocesó agua SAR en este rescate.

## Accesos pendientes

La demo, las vistas previas NISAR y el video funcionan con los archivos incluidos y no necesitan API keys. Para ampliar el procesamiento de píxeles científicos NISAR hará falta configurar acceso NASA Earthdata según [processing.md](processing.md). Guardar credenciales fuera del repositorio. El acceso futuro no modifica la distinción entre catálogo, vista previa y medición validada.
