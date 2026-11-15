# AQUA PULSE · Demostración y respaldo

La demostración muestra evidencia histórica con fechas y fuentes explícitas. El respaldo es un video silencioso de 114 segundos, generado directamente con imágenes y registros reales del proyecto; no es una grabación de la interfaz.

## Preparación local

Desde la raíz del proyecto, con Node.js 24 instalado:

```powershell
npm ci
npm start
```

Abrir [AQUA PULSE local](http://localhost:4173/aqua.html). El [explorador NISAR original](http://localhost:4173/index.html) permanece separado. El enlace público de despliegue debe comprobarse antes de compartirlo; esta guía no presupone un despliegue terminado.

Los datos y recortes publicados se sirven localmente. Los fondos NASA GIBS y OpenStreetMap necesitan conexión; si no está disponible, elegir **Solo capas locales** en **Fondo del mapa**. Los recortes Sentinel-2 de las cuatro zonas, las máscaras SAR, las vistas previas NISAR guardadas, las épocas GHSL y los registros oficiales siguen disponibles. No descargar en masa teselas de OpenStreetMap para crear un respaldo.

## Recorrido de tres minutos

| Tiempo | Acción | Mensaje que debe quedar claro |
| --- | --- | --- |
| 0:00–0:25 | Presentar la pregunta y elegir La Boca en **Explorar**. | Tres presas, varias fuentes y una historia que se puede comprobar. |
| 0:25–1:05 | En **Adquisiciones de radar**, recorrer 9 de enero, 20 de julio y 17 de noviembre de 2022. Activar **Radar · Sentinel-1** y alternar **Agua candidata · Sentinel-1**. | El cian es el cuerpo principal conectado de agua candidata. Fechas reales, clasificación experimental; no se interpolan máscaras. |
| 1:05–1:25 | Elegir Cerro Prieto o El Cuchillo en julio de 2022. | No publicar una máscara que falla calidad. La ausencia de área publicable no significa cero agua. |
| 1:25–1:55 | Ir a **Entender** y al registro de junio de 2024. Consultar la fuente de almacenamiento. | Los hm³ son volumen oficial; los km² de radar son otra variable. Los cortes no forman una serie diaria continua. |
| 1:55–2:20 | Volver al mapa, seleccionar **Épocas urbanas**, comparar 1975 y 2020, usar **Vista regional**. | GHSL estima superficie construida dentro del mismo rectángulo: 95.96 y 263.57 km². No es la superficie oficial del AMM ni una atribución de consumo de agua. |
| 2:20–3:00 | Elegir **Vistas NISAR · 2026** en la línea temporal y mostrar **NISAR · vista previa**. Abrir **Método** y el enlace **Catálogo NISAR**. | Catálogo y visualización oficial son evidencia real. La vista previa no produce áreas: píxeles científicos NISAR y predicción quedan pendientes. |

**Antes / después** compara adquisiciones reales. Si una clasificación está rechazada, mantener visible el aviso de calidad y no presentar ese lado como una superficie de agua válida. Las imágenes Sentinel-2 de contexto son de 2026 y no se sincronizan artificialmente con el año del radar.

Las vistas previas **NISAR · vista previa, sin área derivada** son visualizaciones GCOV oficiales en falso color de NASA GIBS/ASF: Cerro Prieto y El Cuchillo corresponden al 30 de octubre de 2026; La Boca, al 6 de noviembre de 2026. El azul no significa necesariamente agua. Su calidad en el proyecto es `visualization_only`; la colección de origen tiene madurez `validated`, lo cual no valida una clasificación de agua. La rejilla de visualización tampoco determina la resolución científica nativa.

En el modo NISAR se desactivan las capas Sentinel-1 para mantener separadas las fechas y los tipos de evidencia. La tarjeta no publica un área para estas vistas RGB.

## Respaldo sin conexión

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

El MP4 actual no incluye imágenes NISAR. Su cierre sobre catálogo comprobado y píxeles científicos pendientes sigue siendo correcto. Las tres vistas previas oficiales están guardadas por separado en `public/data/sar/nisar-browse/` y documentadas en [nisar-browse.json](../public/data/sar/nisar-browse.json).

Para regenerar el video después de una modificación de datos, usar el entorno Python de procesamiento:

```powershell
.venv/Scripts/python processing/media/build_backup.py
```

Las dependencias están descritas en [processing/media/README.md](../processing/media/README.md). La generación falla si el resultado excede 20 MB o queda fuera de 90–120 segundos. El proceso no usa APIs de generación de video ni fabrica imágenes satelitales.

## Datos que sostienen el recorrido

- **SAR:** [índice y procedencia](../public/data/sar/index.json), nueve observaciones de Sentinel-1 RTC, tres fechas de 2022. Siete resultados experimentales y dos rechazos. La máscara publicada estima el cuerpo principal conectado; no debe describirse como toda el agua del embalse.
- **Volumen:** [registros oficiales](../public/data/hydrology/storage.json). El video utiliza los seis valores del [Resumen anual de ciclones tropicales 2024, CONAGUA/SMN, página 12](https://smn.conagua.gob.mx/tools/DATA/Ciclones%20Tropicales/Resumenes/2024.pdf#page=12), verificados directamente en el PDF. Usa el encabezado de la tabla: 25 de junio, aunque el párrafo próximo menciona el día 26.
- **Territorio:** [índice urbano](../public/data/urban/index.json). GHSL R2023A, resolución 100 m, [CC BY 4.0 y metodología JRC](https://human-settlement.emergency.copernicus.eu/GHSLWeGenerateData.php). Fechas anuales, estimaciones históricas y suma de superficie construida dentro de un rectángulo fijo; no una frontera administrativa.
- **Fondo óptico:** Sentinel-2 L2A de [COGs públicos](https://registry.opendata.aws/sentinel-2-l2a-cogs/), con [condiciones de uso Copernicus](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice). Monterrey, La Boca y Cerro Prieto: 4 de noviembre de 2026. El Cuchillo: 20 de septiembre de 2026. Recortes derivados con atribución, sin necesidad de una API de pago.
- **NISAR:** [verificación de catálogo](nisar-verification.md), [índice de vistas previas](../public/data/sar/nisar-browse.json) y [documentación oficial ASF/Worldview](https://nisar-docs.asf.alaska.edu/worldview/). Tres PNG oficiales en falso color, con día de mosaico y hora de adquisición comprobados. Crédito: NASA/JPL-Caltech y ASF. No se extrajeron valores de retrodispersión científica ni áreas a partir de estos RGB. Una huella o un punto cubierto en catálogo tampoco prueba píxeles válidos.

El video y esta guía no anuncian DENUE, Dynamic World ni un predictor como funciones terminadas. Tampoco presentan los registros almacenados como un servicio en tiempo real.

## Accesos pendientes

La demo, las vistas previas NISAR y el video funcionan con los archivos incluidos y no necesitan API keys. Para ampliar el procesamiento de píxeles científicos NISAR hará falta configurar acceso NASA Earthdata según [processing.md](processing.md). Guardar credenciales fuera del repositorio. El acceso futuro no modifica la distinción entre catálogo, vista previa y medición validada.
